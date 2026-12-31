// 판단 순서 (순수 함수). engine.mjs, choose.mjs 옆에 붙이고 그 둘은 고치지 않는다.
// 원칙: 카드는 그 시점까지 나온 성적만 본다. 뒤에 나온 성적을 넣어도 지난 카드는 한 글자도 바뀌지 않는다(결과론 막기).
import {SUNEUNG,to5,to9,minLamp} from './lampTree.js';
import {CUT,choose,load,goalNeed} from './lampChoose.js';
// 시점 순서. do = 그때 하는 판단
export const STEP=[['1-1 중간','focus'],['1-1 성적','pick'],['1-2 중간','focus'],['1-2 성적','pick'],['2-1 중간','focus'],['2-1 성적','pick'],['2-2 중간','focus'],['2-2 성적','shift'],['3-1 봄 모의','mock'],['3-1 중간','focus'],['3-1 6월 모의','mock'],['3-1 성적','shift'],['3-2 마지막 모의','mock']];
const at=t=>{const i=STEP.findIndex(s=>s[0]===t);if(i<0)throw'없는 시점 '+t;return i};
export const cutRank=(g,n)=>g>=5?n:Math.round(n*CUT[g-1]/100);           // g등급 끝 등수
export const gradeOf=(rank,n)=>[1,2,3,4,5].find(g=>rank<=cutRank(g,n));
export const win=n=>Math.max(1,Math.round(Math.min(n*.10,Math.max(10,n*.05)))); // 등급 선에서 '가깝다'고 보는 폭: 10등, 적은 과목은 인원의 10%까지, 큰 학교는 5%
// 1. 중간고사 뒤: 등급 선에 붙은 과목. mid=[{name,rank,n,c(학점, 없으면 1)}]
export function focus(mid){const L=mid.filter(m=>m.rank&&m.n).map(m=>{const g=gradeOf(m.rank,m.n),w=win(m.n),up=g>1?m.rank-cutRank(g-1,m.n):null,down=g<5?cutRank(g,m.n)-m.rank:null;
  const a=up!=null&&up<=w?{k:'잡기',goal:g-1,d:up}:null,b=down!=null&&down<=w?{k:'지키기',goal:g,d:down}:null,x=a&&b?(a.d<=b.d?a:b):a||b;
  return x&&{name:m.name,g,...x,pct:+(x.d/m.n*100).toFixed(1),c:m.c||1,why:x.k==='잡기'?`${x.goal}등급 끝까지 ${x.d}등`:`${x.goal}등급 끝에서 ${x.d}등 안쪽`}}).filter(Boolean);
 L.sort((a,b)=>a.goal-b.goal||b.c-a.c||a.pct-b.pct);return{pick:L.slice(0,2),more:L.slice(2)}} // 높은 등급 선, 큰 학점, 가까운 순서
// 2. 과목 고를 때: 목표가 같이 찾는 과목, 그리고 바꿀 만한 짝
export function common(goals,D){return D.subj.map(n=>[n,goals.filter(r=>['all','pick','rec'].includes(goalNeed(n,[r],D).st)).length]).filter(x=>x[1]>=2).sort((a,b)=>b[1]-a[1])}
const V={'피하기':0,'고민':1,'듣기(미리 준비)':2,'듣기':3};
export function swap(plan,open,c,D){const used=new Set(plan),out=[];for(const n of plan){const x=choose(n,c,D);if(x.sn||x.g==='all'||V[x.v]>1)continue;
  const y=open.filter(o=>!used.has(o)).map(o=>choose(o,c,D)).filter(y=>V[y.v]>V[x.v]&&y.s).sort((a,b)=>V[b.v]-V[a.v]||a.s.pct-b.s.pct)[0];if(y){used.add(y.name);out.push({from:n,to:y.name,why:`${n}: ${x.why} / ${y.name}: ${y.why}`})}}return out}
// 3. 내신이 움직일 폭과 목표까지 필요한 평균. fin=[{g,c}], left=남은 등급 과목의 학점 합(과목 수만 알면 과목 수)
const avg=L=>L.reduce((a,x)=>a+x.g*(x.c||1),0)/L.reduce((a,x)=>a+(x.c||1),0);
export function range(terms,left){const all=terms.flat(),W=all.reduce((a,x)=>a+(x.c||1),0),S=all.reduce((a,x)=>a+x.g*(x.c||1),0),A=terms.filter(t=>t.length).map(avg),mix=g=>+((S+g*left)/(W+left)).toFixed(2);
 return{now:+(S/W).toFixed(2),best:mix(1),worst:mix(5),top:Math.min(...A),low:Math.max(...A),likely:[mix(Math.min(...A)),mix(Math.max(...A))],S,W,left}}
export function reach(row,r){if(row[1]===2)return null;const cut=to5(row[6]);if(!r.left)return{st:r.S/r.W<=cut+1e-9?'안쪽':'못 닿음',cut,need:null};
 const need=+((cut*(r.W+r.left)-r.S)/r.left).toFixed(2);return{cut,need,st:need<1?'못 닿음':need<r.top-1e-9?'최고 학기보다 잘해야':r.S/r.W<=cut+1e-9?'안쪽':'닿을 수 있음'}}
// 4. 모의고사 뒤: 목표의 최저가 지금 맞는지, 한 과목만 올려서 맞추려면 어디까지인지. sn=engine의 수능 등급
const NM={kor:'국어',math:'수학',eng:'영어',soc:'통합사회',sci:'통합과학'};
export function lift(row,sn,D){const now=minLamp(row,{sn},D);const o={st:now.st,why:now.why,by:[]};if(now.st==='on'||now.st==='?')return o;
 for(const k of Object.keys(NM))for(let g=sn[k]-1;g>=1;g--)if(minLamp(row,{sn:{...sn,[k]:g}},D).st==='on'){o.by.push([NM[k],sn[k],g]);break}return o.by.sort((a,b)=>(a[1]-a[2])-(b[1]-b[2])),o}
// 카드 한 장. rec={term:{'1-1':{mid,fin}},plan:{'2-1':[..]},open:{'2-1':[..]},left:{'2-2':5},mock:{'3-1 봄 모의':sn}} , goals=tree.json 줄 최대 3개
const avgRank=(rec,i)=>{const m={};for(const[t,x]of Object.entries(rec.term||{}))if(STEP.some((s,j)=>j<=i&&s[0]===t+' 성적'))for(const s of x.fin||[])if(s.rank)(m[s.name]??=[]).push(s.rank/s.n*100);return Object.fromEntries(Object.entries(m).map(([k,v])=>[k,+(v.reduce((a,b)=>a+b)/v.length).toFixed(1)]))};
export function card(t,rec,goals,D){const i=at(t),kind=STEP[i][1],term=t.slice(0,3),o={t,kind,todo:[],miss:[],next:STEP[i+1]?STEP[i+1][0]:'원서 쓰기'},U=r=>D.univ[r[0]][0]+' '+r[3],two=g=>`${g.toFixed(2)}(9등급제 약 ${to9(g).toFixed(2)})`;
 if(kind==='focus'){const m=rec.term?.[term]?.mid;if(!m)o.miss.push(term+' 중간 석차');else{const f=focus(m);o.focus=f;f.pick.forEach(p=>o.todo.push(`${p.name} ${p.goal}등급 ${p.k}: ${p.why}`));if(!f.pick.length)o.todo.push('등급 선에 붙은 과목이 없습니다. 수능 과목부터 봅니다.')}}
 if(kind==='pick'||kind==='shift'){const T=STEP.slice(0,i+1).filter(s=>s[0].endsWith('성적')).map(s=>(rec.term?.[s[0].slice(0,3)]?.fin||[]).map(x=>({g:x.g??gradeOf(x.rank,x.n),c:x.c}))),L=rec.left?.[term];
  if(!T[T.length-1].length)o.miss.push(term+' 성적');else if(L==null)o.miss.push('남은 등급 과목 수');else{const r=o.range=range(T,L);o.todo.push(L?`내신 ${two(r.now)}, 남은 과목이 지금까지 학기만큼 나오면 ${two(r.likely[0])}${r.likely[0]===r.likely[1]?'':'에서 '+two(r.likely[1])}`:`내신 ${two(r.now)}에서 끝`);
   o.goal=goals.map(g=>({name:U(g),two:!!g[12],...reach(g,r)}));o.goal.forEach(g=>g.cut&&o.todo.push(`${g.name}: ${g.st}, 작년 70%선 ${two(g.cut)}${g.two?'(자료 둘, 원문 확인)':''}${g.need>=1&&g.st!=='안쪽'?`, 남은 과목 평균 ${g.need.toFixed(2)} 필요`:''}`));
   if(kind==='shift'&&o.goal.length&&o.goal.every(g=>g.st==='못 닿음'||g.st==='최고 학기보다 잘해야'))o.todo.push('내신은 지키고, 힘은 논술·면접·수능 중 목표가 보는 것으로 옮깁니다.')}
  const nx={'1-1':'2-1','1-2':'2-1','2-1':'2-2','2-2':'3-1'}[term],P=rec.plan?.[nx];if(P){const c={rank:avgRank(rec,i),goals,me:o.range?{g5:o.range.now,pct:null}:undefined};o.pick=P.map(n=>choose(n,c,D));o.load=load(P,c,D);o.swap=swap(P,rec.open?.[nx]||[],c,D);o.swap.forEach(s=>o.todo.push(`${nx} ${s.from} 대신 ${s.to} 보기`));if(o.load.drop)o.todo.push(`${nx}에 어려운 수학·과학 ${o.load.n}개, 뺀다면 ${o.load.drop}부터`)}
  if(term==='1-1')o.common=common(goals,D)}
 if(kind==='mock'){const sn=rec.mock?.[t];if(!sn)o.miss.push(t+' 등급');else{o.min=goals.map(g=>({name:U(g),...lift(g,sn,D)}));o.min.forEach(m=>o.todo.push(m.st==='on'?`${m.name}: 최저 맞음 또는 없음`:m.st==='?'?`${m.name}: 최저 원문 확인`:m.by.length?`${m.name}: ${m.by.slice(0,2).map(b=>`${b[0]} ${b[1]}→${b[2]}등급`).join(' 또는 ')}이면 최저 맞음`:`${m.name}: 한 과목으로는 최저가 안 맞음`))}}
 return o}
// 규칙 채점: 중간 뒤에 고른 과목이 학기 끝에 그 등급이 됐는지. 학생이 쌓이면 폭(win)을 고칠 근거가 된다
export function score(rec){const o=[];for(const[t,x]of Object.entries(rec.term||{}))if(x.mid&&x.fin)for(const p of focus(x.mid).pick){const f=x.fin.find(s=>s.name===p.name);if(f)o.push({t,name:p.name,k:p.k,goal:p.goal,end:f.g??gradeOf(f.rank,f.n),ok:(f.g??gradeOf(f.rank,f.n))<=p.goal})}return o}
