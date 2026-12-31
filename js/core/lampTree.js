// 입시 테크트리 계산기 (화면과 분리된 순수 함수). 숫자는 tree.json 밖에서 만들지 않는다.
export const CONV=[[1,1],[1.5,2.34],[1.75,2.79],[2.05,3.33],[2.25,3.68],[2.5,4.11],[2.62,4.33],[2.75,4.54],[3,4.94],[3.25,5.37],[3.5,5.8],[3.75,6.2],[4,6.65],[4.1,6.84],[5,9]]; // 대진대 2028 환산표, 양 끝(1.5 아래, 4.1 위)은 직선으로 이은 어림
const lerp=(x,a,b)=>{const T=CONV;let i=1;while(i<T.length-1&&x>T[i][a])i++;const p=T[i-1],q=T[i];return p[b]+(x-p[a])*(q[b]-p[b])/(q[a]-p[a])};
export const to9=g=>+lerp(g,0,1).toFixed(2), to5=g=>+lerp(g,1,0).toFixed(2);
export const QUAL=['일반','농어촌','특성화고','기회균형','장애·특수교육','특별(재직·만학·군사 등)','지역인재','추천'];
export const NEAR5=0.15, NEARP=3; // '거의 켜짐' 폭: 5등급제 0.15, 백분위 3
export const FIELD={공학:/공학|공과|소재|재료|기계|전기|전자|컴퓨터|소프트웨어|인공지능|반도체|건축|토목|로봇|모빌리티/,자연:/수학|통계|물리|화학|생명|생물|지구|환경|천문|식품|농|산림|해양|자연/,의약:/의예|의학|치의|한의|수의|약학|간호|보건|물리치료|방사선|임상병리|치위생|작업치료|응급/,인문:/국어|국문|영어|영문|사학|역사|철학|어문|언어|문예|문화|교육|심리|사회|행정|정치|법|미디어|신문|복지/,상경:/경영|경제|회계|무역|금융|세무|통상|마케팅|물류|관광|호텔/};
// 과목 순서 그림(보통 듣는 순서. 학교마다 다를 수 있음)
export const EDGE=[['공통수학','대수'],['대수','미적분Ⅰ'],['미적분Ⅰ','미적분Ⅱ'],['공통수학','확률과 통계'],['공통수학','기하'],['공통수학','인공지능 수학'],['공통수학','경제 수학'],['통합과학','물리학'],['통합과학','화학'],['통합과학','생명과학'],['통합과학','지구과학'],['물리학','역학과 에너지'],['물리학','전자기와 양자'],['화학','물질과 에너지'],['화학','화학 반응의 세계'],['생명과학','세포와 물질대사'],['생명과학','생물의 유전'],['지구과학','지구시스템과학'],['지구과학','행성우주과학'],['통합사회','사회와 문화'],['통합사회','경제'],['통합사회','정치'],['통합사회','법과 사회'],['통합사회','세계사'],['통합사회','세계시민과 지리'],['통합사회','현대사회와 윤리'],['현대사회와 윤리','윤리와 사상'],['공통국어','화법과 언어'],['공통국어','독서와 작문'],['공통국어','문학'],['공통영어','영어Ⅰ'],['영어Ⅰ','영어Ⅱ']];
export const SUNEUNG=['공통국어','공통영어','화법과 언어','독서와 작문','문학','영어Ⅰ','영어Ⅱ','대수','미적분Ⅰ','확률과 통계','통합과학','통합사회'].slice(2); // 2028 수능 출제 과목. 물리학·화학·생명과학·지구과학·미적분Ⅱ·기하는 수능에 안 나온다
const SCI=['물리학','화학','생명과학','지구과학'];
const one=(v,s,k)=>{if(k===2)return s.pct>=v?'on':s.pct>=v-NEARP?'near':'off';const c=to5(v);return s.g5<=c+1e-9?'on':s.g5<=c+NEAR5+1e-9?'near':'off'};
// 등급은 숫자가 작을수록 좋다. 내 내신이 합격선 숫자보다 작거나 같으면 켜짐. 백분위는 반대로 크거나 같으면 켜짐.
// row[12]는 다른 자료에 적힌 값. 두 값으로 본 불이 다르면 '?'(자료 확인)로 둔다.
export function gradeLamp(row,s){if(row[1]===2&&s.pct==null)return'?';const a=one(row[6],s,row[1]);return row[12]&&one(row[12],s,row[1])!==a?'?':a}
export function subjLamp(row,s,D){const i=row[7];if(i<0)return{st:'?',why:i===-2?'단과대 묶음으로만 적혀 있어 원문 확인':'이 대학 권장과목 자료 없음',miss:[]};
 const [core,rec,ca,,need,choice,t1,t2]=D.rule[i],has=x=>s.taken.has(x),id=n=>D.subj.indexOf(n);
 const area=ca.every(a=>a==='수학'?has(id('대수'))&&has(id('미적분Ⅰ')):a==='과학'?SCI.some(n=>has(id(n))):a==='물리'?has(id('물리학')):true);
 if(core.length>=8){const got=core.filter(has).length;return{st:got>=3?'on':'near',why:'골라 듣는 목록: '+t1,miss:[]}} // 거의 모든 과목을 늘어놓은 줄(예: 영남대)은 필수가 아니라 목록이다
 if(core.length){const miss=core.filter(x=>!has(x)),got=core.length-miss.length;
  if(need)return got>=need?{st:'on',why:t1,miss:[]}:{st:got?'near':'off',why:`${need}과목 이상 필요`,miss};
  if(!miss.length&&area)return{st:'on',why:t1,miss:[]};
  if(choice)return{st:got?'near':'off',why:'골라 듣는 조건, 원문 확인: '+t1,miss};
  return{st:miss.length<=1?'near':'off',why:t1,miss}}
 if(ca.length)return{st:area?'on':'near',why:t1,miss:[]};
 if(rec.length){const miss=rec.filter(x=>!has(x));return{st:miss.length?'near':'on',why:'권장: '+t2,miss}}
 return{st:'on',why:(t1||t2||'지정 과목 없음'),miss:[]}}
export function minLamp(row,s,D){const i=row[8];if(i===-3)return{st:'on',why:'정시는 수능으로 뽑음'};if(i===-1)return{st:'on',why:'2028 자료집에 최저 없음'};if(i<0)return{st:'?',why:'2028 최저는 요강 확인'};
 const [txt,p]=D.min[i];if(!s.sn)return{st:'?',why:txt};if(!p)return{st:'?',why:txt};
 const [n,sum,m]=p; if(/영어[^,]{0,14}1등급으로|모두 1등급/.test(txt))return{st:'?',why:txt+' (영어 계산이 특별해 원문 확인)'};
 const calc=t=>{const a={국:s.sn.kor,수:s.sn.math,영:s.sn.eng,탐:t},v=Object.entries(a),low=(x,k)=>x.map(y=>y[1]).sort((p,q)=>p-q).slice(0,k).reduce((p,q)=>p+q,0);
  return m?a.수+low(v.filter(x=>x[0]!=='수'),n-1):low(v,n)};
 const f=t=>t<=sum?'on':t<=sum+1?'near':'off',A=calc(Math.min(s.sn.soc,s.sn.sci)),B=calc((s.sn.soc+s.sn.sci)/2);
 if(f(A)!==f(B))return{st:'?',why:`${txt} (탐구를 하나만 보면 합 ${A}, 두 과목 평균이면 ${B}라 원문 확인)`};
 return{st:f(A),why:`${txt} (지금 합 ${A})`}}
export function qualLamp(row,s,D){const q=D.track[row[2]][1];return q===0?{st:'on',why:'자격 제한 없음'}:s.quals.has(q)?{st:'on',why:QUAL[q]+' 자격 있음'}:{st:'off',why:QUAL[q]+' 자격 필요'}}
const W={on:3,'?':2,near:1,off:0};
export function lampRow(row,s,D){const g=gradeLamp(row,s),sub=subjLamp(row,s,D),mn=minLamp(row,s,D),q=qualLamp(row,s,D),a=[g,sub.st,mn.st,q.st];
 const hard=[g,mn.st,q.st];const st=hard.includes('off')?'off':(g==='?'||hard.includes('near')||sub.st==='near'||sub.st==='off')?'near':'on'; // 과목은 의무로 막는 대학이 없으므로(권장) 꺼져도 전구를 '거의'까지만 낮춘다
 return{st,check:a.filter(x=>x==='?').length,g,sub,mn,q,row}}
export function board(s,D){const f=s.field&&FIELD[s.field],m=new Map();
 for(const r of D.row){if(r[1]!==s.kind)continue;if(s.dept&&!r[3].includes(s.dept))continue;if(f&&!f.test(r[3]))continue;const u=D.univ[r[0]];if(s.regions&&s.regions.size&&!s.regions.has(u[1]))continue;
  if(D.track[r[2]][1]&&!s.quals.has(D.track[r[2]][1]))continue; // 자격 없는 전형은 아예 안 보여 준다(자격을 켜면 나타남)
  const L=lampRow(r,s,D),k=r[0]+'|'+r[3],o=m.get(k);if(!o)m.set(k,{best:L,all:[L]});else{o.all.push(L);if(W[L.st]>W[o.best.st]||(W[L.st]===W[o.best.st]&&W[L.g]>W[o.best.g])||(L.st===o.best.st&&L.g===o.best.g&&(r[4]||0)>(o.best.row[4]||0)))o.best=L}}
 const t=[...m.values()],ord={on:0,near:1,off:2};const cut=x=>x.best.row[6]*(s.kind===2?-1:1);t.sort((a,b)=>ord[a.best.st]-ord[b.best.st]||cut(a)-cut(b));return t}
// 과목 하나를 찾는 대학: core=핵심으로 적은 곳, rec=권장이나 목록으로 적은 곳, lit=그중 내신(정시는 백분위) 칸이 켜진 곳
export function subjectStat(tiles,sid,D){const core=new Set(),rec=new Set(),lit=new Set();for(const t of tiles){const r=t.best.row,i=r[7];if(i<0)continue;const R=D.rule[i],c=R[0].includes(sid),e=R[1].includes(sid);if(!c&&!e)continue;(c&&R[0].length<8?core:rec).add(r[0]);if(t.best.g==='on')lit.add(r[0])}
 core.forEach(u=>rec.delete(u));return{core:[...core],rec:[...rec],all:[...core,...rec],lit:[...lit]}}
export function advice(L,s,D){const r=L.row;if(L.st==='on')return L.check?`작년 합격선 안쪽입니다. 확인할 것 ${L.check}개가 남았습니다.`:'네 스위치가 모두 켜졌습니다.';
 const o=[];if(L.g==='?')o.push(`두 자료의 합격선이 다릅니다(${r[6]}, ${r[12]}). 대학 입학처에서 확인하세요`);
 else if(L.g!=='on'){const need=r[1]===2?+(r[6]-s.pct).toFixed(1):+(s.g5-to5(r[6])).toFixed(2);if(need>0)o.push(r[1]===2?`백분위를 ${need} 올리면 수능 칸이 켜집니다`:`내신을 5등급제로 ${need.toFixed(2)} 올리면 내신 칸이 켜집니다`)}
 if(L.sub.st==='near'||L.sub.st==='off')o.push(L.sub.miss.length?'더 들으면 좋은 과목: '+L.sub.miss.slice(0,4).map(i=>D.subj[i]).join(', '):'과목은 원문 확인: '+L.sub.why);
 if(L.mn.st==='off'||L.mn.st==='near')o.push('수능최저가 모자랍니다: '+L.mn.why);if(L.q.st==='off')o.push(L.q.why);return o.join(' · ')}
// 고른 대학이 과목을 찾는 방식. all=핵심으로 적음(굵은 실선), pick=골라 듣기(점선), rec=권장이나 목록(가는 선)
export function need(row,sid,D){const i=row[7];if(i<0)return null;const R=D.rule[i];if(R[0].includes(sid))return R[0].length>=8?'rec':(R[4]||R[5])?'pick':'all';return R[1].includes(sid)?'rec':null}
