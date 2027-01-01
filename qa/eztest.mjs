// 새 계산 두 개의 시험. 실행: node eztest.mjs <저장소 폴더>
import fs from 'fs';import path from 'path';const B=path.resolve(process.argv[2]||'.')+'/';const J=p=>JSON.parse(fs.readFileSync(B+p));
const {ask}=await import(B+'js/core/lampAsk.js'),G=await import(B+'js/core/lampGuide.js'),S=await import(B+'js/core/search.js'),F=await import(B+'js/views/findView.js'),T=await import(B+'js/core/lampTree.js');
const D=J('data/lamp-tree.json');let U=J('data/universities.json');U=U.universities||Object.values(U);const ids=F.buildUnivIdMap(U),C=new Map();
const match=(r,t,u)=>{let v=C.get(r);if(!v){const n=D.univ[r[0]][0],id=F.resolveLampUnivId(n,r[9],ids);v={id,b:S.expandTargetSearchBlob(n+' '+(r[9]||'')+' '+r[3],id)};C.set(r,v)}return(!u||u.has(v.id))&&(!t.length||S.matchIndexedBlob(v.b,t))};
const s={g5:null,pct:null,sn:null,quals:new Set()},A=(q,o={})=>ask(q,{D,U,s:{...s,...o},match,base:o.base});let bad=0,n=0;const ok=(c,t)=>{n++;if(!c){bad++;console.log('틀림',t)}};
let x=A('안양대 2.5');ok(x.total===33&&x.n.on===12&&x.n.near===3&&x.n.off===18&&x.ask.assumed&&x.me.g9===4.11,'안양대 2.5 '+JSON.stringify([x.total,x.n]));
ok(x.top.length===10&&x.rest.length===23,'열 줄');ok(x.hidden===33,'숨긴 줄 '+x.hidden);
x=A('안양대 9등급제 2.5');ok(x.total===33&&x.n.on===33&&!x.ask.assumed&&x.me.g5===1.59,'9등급제');
for(const q of ['안양대2.5','안양대 2.5등급','안양대 내신 2.5','안양대학교 2.5'])ok(A(q).n.on===12&&A(q).total===33,q);
ok(A('안양대 2.5',{base:'9'}).me.g5===1.59,'9등급제로 바꾸기');
x=A('안양대 12');ok(x.ask.bad==='12'&&!x.has,'없는 등급');x=A('안양대 5등급제 6');ok(x.ask.bad==='6'&&!x.has,'5등급제 6');
x=A('국민대 경영학부 6.2');ok(x.ask.scale==='9'&&x.me.g9===6.2,'5보다 크면 9등급제');
x=A('서울대 컴공');ok(x.switched&&x.ask.kind===1&&x.total===1,'교과가 없으면 종합으로');
x=A('고려대 신소재 1.4');ok(x.top.some(t=>D.univ[t.row[0]][0]==='고려대'&&t.rec),'추천 표시');
x=A('가천대 2.5');ok(x.ask.kind===1&&x.switched&&x.total===47&&x.n.on===5&&x.n.near===13&&x.hidden===12&&x.nodata.join()==='0,2','가천대 '+JSON.stringify([x.total,x.n,x.nodata]));
ok(A('없는대 2.5').total===0,'없는 대학');ok(A('부산대 백분위 85').ask.kind===2,'백분위는 정시');ok(A('간호').has===false&&A('간호').total>50,'성적 없이도 나옴');
ok(A('간호',{g5:3}).has,'저장된 성적을 씀');ok(A('교대 2').top.every(t=>!/기술교육/.test(D.univ[t.row[0]][0])),'교대');ok(A('').total===4923||A('').total>0,'빈칸');
for(const q of ['안양대 2.5','경기 간호 3','강원 3','2.5'])for(const t of A(q).top){ok(t.gap===Math.round((T.to5(t.row[6])-A(q).me.g5)*100)/100,'차이 '+q);const k=D.track[t.row[2]][1];ok(k===0||k===7,'자격 전형이 보임 '+q)}
const d=new Date(2026,11,31),m=new Date(2027,2,2);
ok(G.when('고2',d).exam===2028&&G.when('고2',d).scale==='5'&&G.when('고3',d).scale==='9'&&G.when('고3',m).scale==='5'&&G.when('고3',m).exam===2028,'학년도');
for(const year of [undefined,...G.YEARS])for(const b of [undefined,...G.BANDS.map(z=>z.id)])for(const field of [undefined,...G.FIELDS]){const g=G.guide({year,band:b,field},D,d);ok(g.todo.length===3,'할 일 셋');if(year==='중3')ok(g.pos===null,'예비 고1은 등수를 안 물음');else if(b&&b!=='?')ok(g.pos.openLo.on>=g.pos.openHi.on&&g.pos.openLo.on<=g.pos.openLo.all,'범위');ok(!/NaN|undefined/.test(JSON.stringify(g)),'빈 값');ok(!/합격 가능|안정|적정|소신|상향|확률(?!과)/.test(JSON.stringify(g.todo)),'금지말')}
let g=G.guide({year:'고1',band:'3'},D,d);ok(g.pos.openLo.on===128&&g.pos.openHi.on===75&&g.pos.openLo.all===156,'고1 3등급대');ok(g.grade1.length===7&&g.grade1[1].next.includes('대수')&&g.grade1.filter(z=>z.rank).length===6,'1학년 과목');
ok(G.guide({field:'인문'},D,d).subj.few===true,'인문은 과학을 권하지 않음');
console.log(bad?`틀린 것 ${bad}개 / ${n}`:`모두 통과 ${n}`);
