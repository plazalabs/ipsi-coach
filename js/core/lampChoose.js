// 과목 고르기 판정 (순수 함수). engine.mjs는 고치지 않고 옆에 붙인다.
// 판정은 대학 합격과 무관하고, 과목을 막지 않는다. 듣기 / 고민 / 피하기 와 이유 한 줄만 준다.
import {EDGE,SUNEUNG,need,gradeLamp} from './lampTree.js';
export const CUT=[10,34,66,90]; // 5등급제 석차 비율 누적: 1등급 10%, 2등급 34%, 3등급 66%, 4등급 90%
export const AREA={국어:['화법과 언어','독서와 작문','문학'],영어:['영어Ⅰ','영어Ⅱ'],수학:['대수','미적분Ⅰ','확률과 통계','미적분Ⅱ','기하','인공지능 수학','경제 수학'],
 과학:['물리학','화학','생명과학','지구과학','역학과 에너지','전자기와 양자','물질과 에너지','화학 반응의 세계','세포와 물질대사','생물의 유전','지구시스템과학','행성우주과학'],
 사회:['사회와 문화','현대사회와 윤리','세계사','세계시민과 지리','경제','정치','법과 사회','윤리와 사상','한국지리 탐구','도시의 미래 탐구','동아시아 역사 기행','국제 관계의 이해','인문학과 윤리']};
export const HARD=['미적분Ⅰ','확률과 통계','미적분Ⅱ','기하','역학과 에너지','전자기와 양자','물질과 에너지','화학 반응의 세계','세포와 물질대사','생물의 유전','지구시스템과학','행성우주과학'];
// 실력: 바로 앞 선택과목의 석차 비율(상위 %). 앞이 고1 공통과목뿐이면 같은 교과에서 지금까지 들은 과목의 평균을 쓴다. rank = {과목 이름: 상위 %}
const BASE={국어:'공통국어',영어:'공통영어',수학:'공통수학',과학:'통합과학',사회:'통합사회'};
// grade = {과목 이름: 1~5}. 석차를 모르고 등급만 아는 과목은 그 등급의 가운데로 어림한다. grade 를 안 넣으면 예전과 똑같다
const MID={1:5,2:22,3:50,4:78,5:95};
export function skill(name,rank,grade){const st=p=>p<=CUT[1]?'good':p<=CUT[2]?'mid':'weak',e=EDGE.find(x=>x[1]===name),G=grade||{},val=n=>rank[n]!=null?rank[n]:MID[G[n]]??null,byG=n=>rank[n]==null;
 const one=n=>({from:n,pct:val(n),st:st(val(n)),...(byG(n)?{txt:`${n} ${G[n]}등급`}:{})});
 if(e&&!Object.values(BASE).includes(e[0])&&val(e[0])!=null)return one(e[0]);
 const ar=Object.keys(AREA).find(a=>AREA[a].includes(name));if(!ar)return null;const L=[BASE[ar],...AREA[ar]].filter(n=>n!==name&&val(n)!=null);if(!L.length)return null;if(L.length===1)return one(L[0]);
 const p=+(L.reduce((a,n)=>a+val(n),0)/L.length).toFixed(1);return{from:ar+' 과목 평균',pct:p,st:st(p),...(L.some(byG)?{txt:`${ar} 과목 평균 약 ${CUT.findIndex(c=>p<=c)+1||5}등급`}:{})}}
// 목표: goals = tree.json의 row 배열(최대 3). 가장 센 요구를 돌려준다.
export function goalNeed(name,goals,D){const id=D.subj.indexOf(name),ar=Object.keys(AREA).find(a=>AREA[a].includes(name)),R=['all','pick','rec','area'];let b=null;const who=[];
 for(const r of goals){let k=id<0?null:need(r,id,D);if(!k&&r[7]>=0&&ar&&[...D.rule[r[7]][2],...D.rule[r[7]][3]].includes(ar))k='area';if(k){who.push([D.univ[r[0]][0],k]);if(b===null||R.indexOf(k)<R.indexOf(b))b=k}}
 return{st:b,who:who.filter(w=>w[1]===b).map(w=>w[0]),nodata:goals.filter(r=>r[7]<0).map(r=>D.univ[r[0]][0])}}
const T={all:'핵심으로 적음',pick:'골라 듣기로 적음',rec:'권장으로 적음',area:'교과만 적음'};
// me = engine의 상태(g5, pct). 넣으면 '권장'은 내신이 닿는 목표의 것만 힘을 갖는다
export function choose(name,{rank,goals,me,grade},D){const s=skill(name,rank,grade),g=goalNeed(name,goals,D),near=!me||goals.some(r=>gradeLamp(r,me)!=='off'&&g.who.includes(D.univ[r[0]][0])),sn=SUNEUNG.includes(name),k=s?s.st:null;let v;
 if(sn||g.st==='all')v=k==='weak'?'듣기(미리 준비)':'듣기';
 else if(g.st==='pick'||g.st==='rec')v=k==='good'?'듣기':near?(k==='weak'?'고민':'듣기'):(k==='weak'?'피하기':'고민');
 else v=k==='good'?'듣기':k==='weak'?'피하기':'고민';
 const why=[g.st?`${g.who.join(', ')}가 ${T[g.st]}${near?'':'(지금 내신으로는 멂)'}`:goals.length?'목표 대학이 따로 적지 않음':'목표를 담으면 그 대학이 보는지 알려 드립니다',s?s.txt||`${s.from} 상위 ${s.pct}%`:'앞 과목 성적 없음',sn?'수능 범위':'수능 범위 아님'];
 if(g.nodata.length)why.push(`${g.nodata.join(', ')}은 과목 자료 없음`);return{name,v,g:g.st,s,sn,why:why.join(' · ')}}
// 한 학기 몰림: 어려운 수학·과학이 셋 이상이면 뺄 후보를 하나 짚는다(수능 과목과 목표 핵심은 짚지 않는다)
export function load(term,c,D){const h=term.filter(n=>HARD.includes(n));if(h.length<3)return{n:h.length,drop:null};const W={all:3,pick:2,rec:2,area:1};
 const q=h.map(n=>choose(n,c,D)).filter(x=>!x.sn&&x.g!=='all').sort((a,b)=>(W[a.g]||0)-(W[b.g]||0)||(b.s?b.s.pct:50)-(a.s?a.s.pct:50));return{n:h.length,drop:q[0]?q[0].name:null}}
