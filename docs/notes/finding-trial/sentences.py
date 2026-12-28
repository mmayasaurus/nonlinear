from judge import *
SHOP=[p for p in LIB if p["page"].startswith("shop/")]; ids={p["id"] for p in SHOP}
A=[q for q in Q if q["right"] and any(is_right(LIB,q,i) for i in ids)]
OPEN={"Latn":-9,"Jpan":-9}
W=Words(LIB,title)
print("only the shop's pages,", len(A), "questions; any word right:", sum(0<place(P,q,W.anew(q["ask"],False,ids))<=5 for q in A), "| as today:", sum(0<place(P,q,W.anew(q["ask"],True,ids))<=5 for q in A))
for name in ("lib","sentences"):
    M=Meaning(LIB,name)
    for m in M.of:
        keep=[i for i,x in enumerate(M.of[m]) if x in ids]; M.of[m]=M.of[m][keep]; M.pieces[m]=[M.pieces[m][i] for i in keep]
    print(name,{w:sum(0<place(P,q,turns(M.both(q,w,OPEN)))<=5 for q in A) for w in WAYS})
M=Meaning(LIB,"sentences"); SB=[q for q in BAR if not q["right"] or any(is_right(LIB,q,i) for i in ids)]; NO=[q for q in Q if not q["right"]]
good=lambda q,l:0<place(P,q,l)<=5
rank={w:sum(good(q,turns(M.both(q,w,OPEN))) for q in SB if q["right"]) for w in WAYS}; print("by the bar questions:",rank)
way=max(rank,key=rank.get); bars={}
for m in ("Latn","Jpan"):
    v=[]
    for q in SB:
        if q["right"] and not any(M.lang[i]==m and is_right(LIB,q,i) for i in ids): continue
        l=M.list(q,m,way); v.append((l[0][1],next((s for p,s in l[:5] if is_right(LIB,q,p)),None),bool(q["right"])))
    bars[m]=bar(v)
print("way",way,bars)
for all_ in (True,False):
    w={q["id"]:W.anew(q["ask"],all_,ids,share=0 if all_ else .69) for q in Q}
    for b,name in ((OPEN,"no bar"),(bars,"with bar")):
        j={q["id"]:join(P,q,w[q["id"]],M.both(q,way,b)) for q in Q}
        print("as today" if all_ else "any word",name,"| words",sum(good(q,w[q["id"]]) for q in A),"| together",sum(good(q,j[q["id"]]) for q in A),"of",len(A),"| won",[q["id"] for q in A if good(q,j[q["id"]]) and not good(q,w[q["id"]])],"lost",[q["id"] for q in A if not good(q,j[q["id"]]) and good(q,w[q["id"]])],"| nothing fits",sum(not j[q["id"]] for q in NO))
