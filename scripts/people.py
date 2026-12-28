"""Household, worker and home dots -> p/ : counts from the Census survey (ACS 2020-2024) by block group, spread over the block
group's 2020 Census blocks by population. The page makes the dots itself when zoomed in; far out it loads ready-made ones.
p/b/KEY.wasm (same tiles as the race view's d/b): u32 number of block groups G, then G x (u32 people, 16 + 6 + 10 u16 counts), then
one u16 per block: its block group. p/{i,c,h}0.wasm and p/{i,c,h}1/x_y.wasm: ready-made dots, 1 per 500 and per 100."""
import numpy as np,pandas as pd,shapely,shapefile,gzip,glob,struct,json,os,shutil,sys
SRC=".."; OUT=sys.argv[1]; rng=np.random.default_rng(4)
def bg(t,cols):
    d=pd.read_csv(f"geo/{t}.dat",sep="|",usecols=["GEO_ID"]+[f"{t.upper()}_E{c:03d}" for c in cols],dtype={"GEO_ID":str}); d=d[d.GEO_ID.str.startswith("1500000US")]; return pd.DataFrame(np.nan_to_num(d.iloc[:,1:].apply(pd.to_numeric,errors="coerce").values).clip(0),index=d.GEO_ID.str[9:])
r=shapefile.Reader("geo/cb_2024_us_bg_500k"); k=[];g=[]
for s in r.iterShapeRecords(): k.append(s.record["GEOID"]); g.append(shapely.geometry.shape(s.shape.__geo_interface__))
k=np.array(k); tree=shapely.STRtree(g)
I=bg("b19001",range(2,18)).reindex(k).fillna(0).values; q=bg("b08301",[3,4,10,16,17,18,19,20,21]).reindex(k).fillna(0).values; C=np.column_stack([q[:,0],q[:,1],q[:,2],q[:,5]+q[:,6],q[:,8],q[:,3]+q[:,4]+q[:,7]]); H=bg("b25034",range(2,12)).reindex(k).fillna(0).values[:,::-1]  # oldest first
print("households",I.sum(),"workers",C.sum(),"homes",H.sum())
F=sorted(glob.glob(SRC+"/d/b/*.wasm")); T=[]; pop=np.zeros(len(k))
for f in F:
    b=gzip.open(f).read(); w,s,e,n,m=struct.unpack_from("<4dI",b); xy=np.frombuffer(b,"<u2",2*m,36); x=w+xy[:m]*((e-w)/65535); y=s+xy[m:]*((n-s)/65535); h=np.frombuffer(b,"<u2",2*m,36+4*m); an=np.frombuffer(b,"u1",m,36+8*m); po=np.frombuffer(b,"<u2",8*m,36+9*m).reshape(8,m).sum(0).astype(float)
    P=shapely.points(x,y); a=tree.query(P,predicate="intersects"); own=np.full(m,-1); own[a[0]]=a[1]; lost=np.nonzero(own<0)[0]
    if len(lost): own[lost]=tree.nearest(P[lost])
    np.add.at(pop,own,po); T.append((os.path.basename(f),x,y,h[:m],h[m:],an,po,own))
from scipy.spatial import cKDTree
bx=[];by=[]
for f in glob.glob(OUT+"/bl/10_*.wasm"): b=gzip.open(f).read(); w,s,e,n,m=struct.unpack_from("<4dI",b); q=np.frombuffer(b,"<u2",2*m,36); bx.append((w+q[:m]*((e-w)/65535))[::3]); by.append((s+q[m:]*((n-s)/65535))[::3])
bx=np.concatenate(bx); by=np.concatenate(by); BT=cKDTree(np.column_stack([bx*85000,by*111000])); print("buildings (1 in 3)",len(bx))
print("tiles",len(T),"block groups with homes but no blocks",int(((pop==0)&(I.sum(1)>0)).sum()))
shutil.rmtree(OUT+"/p",ignore_errors=True); os.makedirs(OUT+"/p/b"); tot=0
for nm,x,y,ha,hb,an,po,own in T:
    u,inv=np.unique(own,return_inverse=True); assert len(u)<65536; rec=np.zeros(len(u),dtype=[("p","<u4"),("c","<u2",32)]); rec["p"]=pop[u]; rec["c"]=np.column_stack([I[u],C[u],H[u]]).clip(0,65535); z=gzip.compress(struct.pack("<I",len(u))+rec["p"].tobytes()+rec["c"].T.tobytes()+inv.astype("<u2").tobytes()+(BT.query(np.column_stack([x*85000,y*111000]),distance_upper_bound=1500)[0]<np.clip(np.hypot(ha,hb),180,1500)).astype("u1").tobytes(),9,mtime=0); open(f"{OUT}/p/b/{nm}","wb").write(z); tot+=len(z)
print("p/b",round(tot/1e6,1),"MB"); X,Y,HA,HB,AN,PO,OW=(np.concatenate([t[i] for t in T]) for i in range(1,8)); o=np.argsort(OW,kind="stable"); X,Y,HA,HB,AN,PO,OW=(z[o] for z in(X,Y,HA,HB,AN,PO,OW)); cum=np.concatenate([[0],np.cumsum(PO)]); st=np.searchsorted(OW,np.arange(len(k)+1)); meta={"sets":{}}
for c,M in(("i",I),("c",C),("h",H)):
    M=M*(pop>0)[:,None]; G=M.shape[1]; N=int(M.sum()/100); flat=np.cumsum(M.ravel()); u=(np.arange(N)+rng.random(N))/N*flat[-1]; j=np.searchsorted(flat,u,side="right"); b,gr=j//G,(j%G).astype("u1");
    if c in "ih": # a dot for many households shows their middle income (or age): the central 30% of the block group's spread
        cs=np.cumsum(M,1); w=cs[b,-1]*(.5+(rng.random(N)-.5)*.3); gr=(cs[b]<w[:,None]).sum(1).clip(0,G-1).astype("u1")
    r1=cum[st[b]]+rng.random(N)*(cum[st[b+1]]-cum[st[b]]); s=np.clip(np.searchsorted(cum,r1,side="right")-1,st[b],st[b+1]-1)
    ang=AN[s]*np.pi/256; q1=(rng.random(N)*2-1)*HA[s]; q2=(rng.random(N)*2-1)*HB[s]; my=1/111320; mx=my/np.cos(np.radians(Y[s])); lo=X[s]+(q1*np.cos(ang)-q2*np.sin(ang))*mx; la=Y[s]+(q1*np.sin(ang)+q2*np.cos(ang))*my; p=rng.permutation(N); lo,la,gr=lo[p],la[p],gr[p]
    def write(sel,z,wh):
        n=2**z; tx=np.clip(np.floor((lo[sel]+180)/360*n),0,n-1).astype(int); ty=np.floor((1-np.arcsinh(np.tan(np.radians(la[sel])))/np.pi)/2*n).astype(int); K=tx*1000+ty; o=np.argsort(K,kind="stable"); u,ss=np.unique(K[o],return_index=True); out={}; t=0
        for kk,a,b in zip(u,ss,[*ss[1:],len(o)]):
            i=sel[o[a:b]]; i=i[np.argsort(lo[i])]; w,e,s_,n_=lo[i].min(),lo[i].max()+1e-9,la[i].min(),la[i].max()+1e-9; Q=lambda a,l,h:np.round((a-l)/(h-l)*65535).astype("<u2"); r=gzip.compress(struct.pack("<4dI",w,s_,e,n_,len(i))+Q(lo[i],w,e).tobytes()+Q(la[i],s_,n_).tobytes()+gr[i].tobytes(),9,mtime=0); nm=f"{kk//1000}_{kk%1000}"; open(wh(nm),"wb").write(r); out[nm]=len(i); t+=len(r)
        print(c,z,len(sel),"dots",round(t/1e6,1),"MB in",len(out)); return out
    os.makedirs(f"{OUT}/p/{c}1"); write(np.arange(N//5),0,lambda z:f"{OUT}/p/{c}0.wasm"); meta["sets"][c]={"tiles":write(np.arange(N),4,lambda z:f"{OUT}/p/{c}1/{z}.wasm"),"totals":[int(v) for v in M.sum(0)]}
json.dump(meta,open(OUT+"/p/meta.json","w"),separators=(",",":"))
