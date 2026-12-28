"""Reported incidents, Dec 2025 to Nov 2026 -> OUT/n/8_x_y.wasm (zoom-8 tiles). Offense type, month and block-level location only.
Tile: header, x, y (uint16 x n), type (uint8 x n: 0 homicide 1 robbery 2 aggravated assault 3 burglary 4 theft 5 vehicle theft), month (uint8 x n, 0 = Dec 2025)."""
from cs import *; import sys,re,json,gzip,struct,os,shutil,time,urllib.parse as U,urllib.request as UR,numpy as np,pandas as pd,math
from concurrent.futures import ThreadPoolExecutor as TP
for k in("Fort Worth","Tucson"): SRC.pop(k)
s=list(SRC["Tampa"]); s[3]="nibrsdesc"; SRC["Tampa"]=tuple(s); s=list(SRC["Cleveland"]); s[3]="StatDesc"; SRC["Cleveland"]=tuple(s); SRC["Los Angeles"]=("soda","data.lacity.org/resource/k7nn-b2ep","date_occ","nibr_code","hndrdth_lat","hndrdth_lon","caseno")
def J(u,p,t=150):
    for i in range(6):
        try:
            r=json.load(UR.urlopen(UR.Request(u,U.urlencode(p).encode() if "arcgis" in u or "FeatureServer" in u or "MapServer" in u else None,{"User-Agent":"Mozilla/5.0"}) if ("Server" in u) else UR.Request(u+"?"+U.urlencode(p),headers={"User-Agent":"Mozilla/5.0"}),timeout=t))
            if isinstance(r,dict) and r.get("error"): raise RuntimeError(str(r["error"])[:120])
            return r
        except Exception as e: err=e; time.sleep(2+4*i)
    raise err
def typ(c,city):
    c=str(c or "").strip().upper()
    if city=="Chicago": return {"01A":0,"03":1,"04A":2,"04B":2,"05":3,"06":4,"07":5}.get(c,-1)
    if city=="Buffalo" and c=="ASSAULT": return 2 # its feed uses the FBI's name for aggravated assault
    if city=="Los Angeles": return {"09A":0,"120":1,"13A":2,"220":3,"240":5}.get(c,4 if c[:2]=="23" else -1)
    if re.search(r"JUSTIF|NEGLIGENT-VEH|HOMICIDE-NEGL|IDENTITY|ID THEFT|FRAUD|CREDIT|SERVICES|POSSESS|STOLEN PROP|RECOVER|TOOLS|SEX|SIMPLE|EMBEZZ|POSTAL|SUBSET|THREAT|MENAC|FAIL-RETURN|OTHER OFFENSES RELATED",c): return -1
    if re.search(r"HOMICIDE|MURDER|MANSLAUGHTER",c): return 0
    if "ROBBERY" in c: return 1
    if re.search(r"AGG|FELONY ASSAULT|DANGEROUS WEAPON|DEADLY",c) and re.search("ASSAULT|AGGR",c) and "BURG" not in c: return 2
    if re.search(r"BURGLARY ?- ?MOTOR VEH|BURGLARY OF VEH",c): return 4
    if re.search(r"BURG|BREAK",c) and "AUTO-THEFT" not in c: return 3
    if re.search(r"MOTOR VEHICLE THEFT|^THEFT \(MOTOR VEHICLE|^AUTO THEFT|STOLEN VEHICLE|^VEH(ICLE)? THEFT|THEFT-OF-MOTOR-VEHICLE|LARCENY OF MOTOR VEHICLE$|BURG-AUTO-THEFT|UNAUTHORIZED USE OF (A )?VEH",c) and "PART" not in c: return 5
    if re.search(r"THEFT|LARC|SHOPLIFT",c): return 4
    return -1
def arc(city,u,d,c):
    m=J(u,{"f":"json"}); oid=m.get("objectIdField") or next(x["name"] for x in m["fields"] if x["type"]=="esriFieldTypeOID"); w=f"{d}>=DATE '{D0}' AND {d}<DATE '{D1}'"; ids=[]
    while True:
        a=sorted(J(u+"/query",{"f":"json","where":f"({w}) AND {oid}>{ids[-1] if ids else -1}","returnIdsOnly":"true","orderByFields":oid}).get("objectIds") or []); ids+=a
        if len(a)<100: break
    P=min(m.get("maxRecordCount") or 1000,2000); ch=[ids[i:i+P] for i in range(0,len(ids),P)]
    def one(q): r=J(u+"/query",{"f":"json","where":f"({w}) AND {oid}>={q[0]} AND {oid}<={q[-1]}","outFields":f"{d},{c}","returnGeometry":"true","outSR":4326,"geometryPrecision":5}); return [(x["attributes"][c],pd.Timestamp(x["attributes"][d],unit="ms"),(x.get("geometry") or {}).get("x"),(x.get("geometry") or {}).get("y")) for x in r["features"]]
    with TP(5) as ex: return [z for a in ex.map(one,ch) for z in a]
def soda(city,b,d,c,la,lo,*x):
    o=[]; n=0
    while True:
        r=J(f"https://{b}.json",{"$select":",".join([c,d,la,lo,*x]),"$where":f"{d}>='{D0}' and {d}<'{D1}' and {la} is not null","$limit":50000,"$offset":n,"$order":":id"}); o+=[(q.get(c),pd.Timestamp(q[d]),q.get(lo),q.get(la),*[q.get(k) for k in x]) for q in r]; n+=50000
        if len(r)<50000: return o
def carto(): r=J("https://phl.carto.com/api/v2/sql",{"q":f"select text_general_code c,dispatch_date d,point_x x,point_y y from incidents_part1_part2 where dispatch_date>='{D0}' and dispatch_date<'{D1}' and point_x is not null"},300)["rows"]; return [(q["c"],pd.Timestamp(q["d"]),q["x"],q["y"]) for q in r]
if __name__=="__main__":
    OUT=sys.argv[1]; os.makedirs("inc",exist_ok=True); A=[]
    for city,s in SRC.items():
        f=f"inc/{city.replace(' ','_').replace(',','')}.parquet"
        try:
            if not os.path.exists(f):
                r=arc(city,*s[1:4]) if s[0]=="arc" else soda(city,*s[1:]) if s[0]=="soda" else carto(); D=pd.DataFrame(r); D=D.rename(columns={0:"c",1:"d",2:"x",3:"y"}); 
                if 4 in D: D=D.drop_duplicates([4,"c"]).drop(columns=4)
                D["t"]=[typ(v,city) for v in D.c]; D=D[D.t>=0]; D["x"]=pd.to_numeric(D.x,errors="coerce"); D["y"]=pd.to_numeric(D.y,errors="coerce"); k=len(D); D=D[D.x.between(-125,-66)&D.y.between(24,50)]; mx,my=D.x.median(),D.y.median(); D=D[(D.x-mx).abs().lt(.8)&(D.y-my).abs().lt(.6)]; D["m"]=(D.d.dt.year-2025)*12+D.d.dt.month-12; D[["t","m","x","y"]].to_parquet(f); print(f"{city:22s}",len(D),"placed",round(len(D)/max(k,1),2),D.t.value_counts().sort_index().to_dict(),"months",D.m.min(),D.m.max(),flush=True)
            D=pd.read_parquet(f); D["city"]=city; A.append(D)
        except Exception as e: print(city,"FAILED",str(e)[:200],flush=True)
    A=pd.concat(A,ignore_index=True); n=256; tx=((A.x+180)/360*n).astype(int).values; ty=((1-np.arcsinh(np.tan(np.radians(A.y.values)))/np.pi)/2*n).astype(int); shutil.rmtree(OUT+"/n",ignore_errors=True); os.makedirs(OUT+"/n"); la=lambda t:math.degrees(math.atan(math.sinh(math.pi*(1-2*t/n)))); T={}; tot=0
    for (X,Y),i in A.groupby([tx,ty]).indices.items():
        w,e,N,S=X/n*360-180,(X+1)/n*360-180,la(Y),la(Y+1); q=A.iloc[i].sort_values("x"); r=gzip.compress(struct.pack("<4dI",w,S,e,N,len(q))+np.clip((q.x.values-w)/(e-w)*65535,0,65535).astype("<u2").tobytes()+np.clip((q.y.values-S)/(N-S)*65535,0,65535).astype("<u2").tobytes()+q.t.values.astype("u1").tobytes()+q.m.values.astype("u1").tobytes(),9,mtime=0); open(f"{OUT}/n/8_{X}_{Y}.wasm","wb").write(r); T[f"{X}_{Y}"]=len(q); tot+=len(r)
    C=[[c,round(float(g.x.median()),3),round(float(g.y.median()),3),len(g),int(g.m.max())] for c,g in A.groupby("city")]; json.dump({"z":8,"from":D0,"to":D1,"tiles":T,"cities":C,"n":len(A)},open(OUT+"/n/meta.json","w"),separators=(",",":")); print("tiles",len(T),len(A),round(tot/1e6,1),"MB")
