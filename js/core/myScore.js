// 내 성적 계산(화면과 분리). 성적은 메모리에만 둔다. 숫자를 짓지 않는다: 값이 없으면 null.
import {to5,to9,gradeLamp} from './lampTree.js';import {gradeOf} from './lampProcess.js';
const R=x=>+x.toFixed(2);
// 과목 줄 {name,rank,n} 또는 {name,g}, 학점 c는 없어도 된다. 하나라도 학점이 비면 모두 같은 무게로 센다.
export const gradeOfRow=x=>x.g>=1&&x.g<=5?+x.g:x.rank>=1&&x.n>=x.rank?gradeOf(+x.rank,+x.n):null;
export function average(rows){const L=rows.map(x=>[gradeOfRow(x),x.c]).filter(x=>x[0]!=null);if(!L.length)return null;const w=L.every(x=>x[1]>0),W=L.reduce((p,x)=>p+(w?+x[1]:1),0),S=L.reduce((p,x)=>p+x[0]*(w?+x[1]:1),0);return{g5:R(S/W),g9:to9(S/W),count:L.length,weighted:w}}
// 영어 과목을 모두 한 등급 올렸을 때(1등급은 그대로)
export function englishUp(rows){const now=average(rows);if(!now)return null;const e=rows.filter(x=>/영어/.test(x.name)&&gradeOfRow(x)!=null);if(!e.length)return{count:0,now,then:now,gain:0};
 const then=average(rows.map(x=>/영어/.test(x.name)&&gradeOfRow(x)!=null?{name:x.name,g:Math.max(1,gradeOfRow(x)-1),c:x.c}:x));return{count:e.length,now,then,gain:R(now.g5-then.g5)}}
// 작년 70%선과의 차이. 내신은 5등급제로 잰다. 더하기 쪽이 작년 선 안쪽. 정시는 백분위.
export function gap(row,s){const word={on:'작년 선 안쪽',near:'거의',off:'멂','?':'자료 확인'};if(row[1]===2){const d=s.pct==null?null:+(s.pct-row[6]).toFixed(1);return{cut:row[6],unit:'백분위',d,st:d==null?'?':gradeLamp(row,s),word:d==null?'백분위 넣기':word[gradeLamp(row,s)]}}
 const c5=to5(row[6]),d=s.g5==null?null:R(c5-s.g5),st=d==null?'?':gradeLamp(row,s);return{cut5:c5,cut9:row[6],unit:'등급',d,st,word:d==null?'내신 넣기':word[st]}}
