"""Year built for every home in the metros with property records, added to the age map's building tiles -> OUT/bl"""
from pack import dots; import numpy as np,pandas as pd,gzip,struct,glob,json,os,shutil,sys,math,gc
SRC="../bl"; OUT=sys.argv[1]+"/bl"; NAME={"sd":("San Diego","SANDAG parcels"),"md":("Baltimore and the Maryland suburbs of Washington","Maryland Department of Planning and SDAT"),"ffx":("Fairfax County","Fairfax County"),"king":("Seattle (King County)","King County Assessor"),"pdx":("Portland","Multnomah County via PortlandMaps"),"msp":("Minneapolis–St. Paul","Metropolitan Council"),"den":("Denver","City and County of Denver"),"nj":("northern and central New Jersey","NJ Office of GIS (MOD-IV)"),"ma":("Boston","MassGIS"),"jax":("Jacksonville","Florida Department of Revenue"),"orl":("Orlando","Florida Department of Revenue"),"tpa":("Tampa","Florida Department of Revenue"),"mia":("Fort Lauderdale and Palm Beach","Florida Department of Revenue"),"ck":("Chicago's Cook County suburbs","Cook County Assessor"),"clt":("Charlotte","Mecklenburg County"),"ral":("Raleigh","Wake County"),"pit":("Pittsburgh","Allegheny County"),"col":("Columbus","Franklin County Auditor"),"mont":("Philadelphia's northern suburbs","Montgomery County, PA"),"det":("Detroit","Detroit Office of the Assessor"),"ct":("Connecticut","Connecticut CAMA and parcel layer"),"mar":None,"nyc":None,"dc":None}
CVN={"dal":("Dallas County","Dallas Central Appraisal District"),"bex":("San Antonio","Bexar Appraisal District"),"trav":("Austin","Travis Central Appraisal District"),"slc":("Salt Lake City","Utah parcels (Salt Lake County)"),"stl":("St. Louis County","St. Louis County"),"nys":("Long Island, Westchester and Rockland","NYS tax parcel points"),"fbc":("Fort Bend County","Fort Bend Central Appraisal District"),"tar":None,"col2":None,"dent":None}
M=json.load(open(SRC+"/meta.json")); G=1/400 # cells of about 250 m: one that already has buildings on the map keeps them
B={}; have=set(); cell=lambda x,y:(np.floor(x/G).astype(np.int64)*100000+np.floor(y/G).astype(np.int64))
for f in glob.glob(SRC+"/10_*.wasm"):
    b=gzip.open(f).read(); w,s,e,n,m=struct.unpack_from("<4dI",b); q=np.frombuffer(b,"<u2",2*m,36); B[os.path.basename(f)[3:-5]]=(w,s,e,n,m,b); u,c=np.unique(cell(w+q[:m]*((e-w)/65535),s+q[m:]*((n-s)/65535)),return_counts=True); have.update(u[c>=3].tolist())
have=np.array(sorted(have)); print("cells with buildings",len(have)); P=[]
def add(k,H,nm):
    H=H[H.yb.between(1650,2026)&H.lon.notna()]; H=H.assign(v=H.yb.astype(float)); 
    if "st" not in H: H["st"]=np.nan
    D=dots(H[["lon","lat","v","typ","sq","st"]]); D=D[~np.isin(cell(D.lon.values,D.lat.values),have)]
    if len(D)<500: print(k,"covered already"); return
    P.append(D[["lon","lat","v","r"]].astype({"v":"u2"})); print(k,len(H),"->",len(D),flush=True)
    if nm: M["metros"].append([nm[0],round(float(D.lon.median()),3),round(float(D.lat.median()),3),len(D),nm[1]])
for k,nm in NAME.items(): add(k,pd.read_parquet(f"tab2/{k}.est.parquet",columns=["lon","lat","typ","sq","yb"]),nm); gc.collect()
CV=pd.read_parquet("tab2/cv.parquet",columns=["src","lon","lat","typ","sq","yb"])
for k,nm in CVN.items(): add(k,CV[CV.src==k],nm)
D=pd.concat(P,ignore_index=True); N=1024; la=lambda t:math.degrees(math.atan(math.sinh(math.pi*(1-2*t/N)))); X=((D.lon.values+180)/360*N).astype(int); Y=((1-np.arcsinh(np.tan(np.radians(D.lat.values)))/np.pi)/2*N).astype(int); grp=D.groupby([X,Y]).indices; shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT); tot=0; most=0; T=M["tiles"]
for key in set(B)|{f"{a}_{b}" for a,b in grp}:
    a,b=map(int,key.split("_")); w,e,n,s=a/N*360-180,(a+1)/N*360-180,la(b),la(b+1); x=y=np.empty(0); v=np.empty(0,"u2"); r=np.empty(0,"u1")
    if key in B: w0,s0,e0,n0,m,raw=B[key]; q=np.frombuffer(raw,"<u2",3*m,36); x=w0+q[:m]*((e0-w0)/65535); y=s0+q[m:2*m]*((n0-s0)/65535); v=q[2*m:]; r=np.frombuffer(raw,"u1",m,36+6*m)
    if (a,b) in grp: d=D.iloc[grp[(a,b)]]; x=np.append(x,d.lon.values); y=np.append(y,d.lat.values); v=np.append(v,d.v.values); r=np.append(r,d.r.values)
    # existing tiles may reach a little past their edges
    w,e,s,n=min(w,x.min()),max(e,x.max()),min(s,y.min()),max(n,y.max()); o=np.argsort(x,kind="stable"); z=gzip.compress(struct.pack("<4dI",w,s,e,n,len(o))+np.round((x[o]-w)/(e-w)*65535).astype("<u2").tobytes()+np.round((y[o]-s)/(n-s)*65535).astype("<u2").tobytes()+v[o].astype("<u2").tobytes()+r[o].astype("u1").tobytes(),9,mtime=0); open(f"{OUT}/10_{key}.wasm","wb").write(z); T[key]=len(o); tot+=len(z); most=max(most,len(o))
M["n"]=int(sum(T.values())); json.dump(M,open(OUT+"/meta.json","w"),separators=(",",":")); print("buildings",M["n"],"tiles",len(T),round(tot/1e6,1),"MB, most",most)
