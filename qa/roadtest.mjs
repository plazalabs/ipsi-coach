// 길 지도와 따라 하기 계산 시험: node qa/roadtest.mjs
import fs from "node:fs";
import { STOPS, ZONES, nowStop, road, firstOpen, stopById } from "../js/core/lampRoad.js";
import { subjectSteps, scoreSteps, termsFor, known, findDept, answer, univName } from "../js/core/lampFollow.js";
import { choose } from "../js/core/lampChoose.js";
import { SUNEUNG, need } from "../js/core/lampTree.js";
const D = JSON.parse(fs.readFileSync(new URL("../data/lamp-tree.json", import.meta.url)));
let ok = 0, bad = 0; const t = (n, c) => { if (c) ok++; else { bad++; console.log("FAIL", n); } };
const day = (m, d = 15) => new Date(2027, m - 1, d);
// 길 지도
t("정거장 12개", STOPS.length === 12 && STOPS.every((s, i) => s.id === i + 1));
t("학년 줄", ZONES.map((z) => STOPS.filter((s) => s.zone === z).length).join() === "1,3,3,5");
for (const s of STOPS) t(`빈칸 ${s.id}`, [s.name, s.when, s.why, s.todo, s.parent, s.open.label, s.open.go].every((x) => x && x.length) && !/합격 ?가능|안정|확률|—|–/.test(JSON.stringify(s)));
const want = { 고1: [4, 4, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4], 고2: [7, 7, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7], 고3: [12, 12, 8, 9, 9, 9, 9, 10, 10, 11, 11, 12] };
for (const y of Object.keys(want)) for (let m = 1; m <= 12; m++) { const n = nowStop(y, day(m)).id; t(`${y} ${m}월`, n === want[y][m - 1] && stopById(n).zone === y); }
t("예비 고1", nowStop("중3", day(1)).id === 1); t("모름", nowStop("모름", day(1)).id === null && nowStop("모름", day(1)).note.includes("학년을 고르면")); t("졸업생", nowStop("졸업", day(1)).id === null && firstOpen("졸업", day(1)) === 10 && firstOpen("모름", day(1)) === 1);
const R = road("고2", day(1)), all = R.zones.flatMap((z) => z.stops); t("지금은 하나", all.filter((s) => s.st === "now").length === 1 && all.filter((s) => s.st === "past").length === 6 && all.filter((s) => s.st === "next").length === 5);
t("모르면 불 없음", road("모름", day(1)).zones.flatMap((z) => z.stops).every((s) => s.st === "next"));
// 걸음과 학기
t("걸음", subjectSteps("고1").join() === "year,goal,grade,answer" && subjectSteps("중3").join() === "year,goal,answer" && subjectSteps("고3").join() === "year,answer" && subjectSteps("모름").length === 4 && scoreSteps.join() === "year,avg,subject,mock,result");
t("학기", termsFor("고1", day(1)).join() === "1-1,1-2" && termsFor("고1", day(5)).join() === "1-1" && termsFor("고2", day(1)).join() === "1-1,1-2,2-1,2-2" && termsFor("고3", day(6)).join() === "1-1,1-2,2-1,2-2,3-1" && termsFor("고3", day(10)).length === 5 && termsFor("중3", day(1)).join() === "1-1" && termsFor("모름", day(1)).length === 5 && termsFor("졸업", day(1)).length === 5);
// 성적 읽기
const K = known({ "1-2": [{ name: "공통수학", g: "4" }], "1-1": [{ name: "공통수학", rank: "30", n: "300" }, { name: "통합과학", rank: "400", n: "300", g: "2" }, { name: "", g: "1" }] });
t("나중 학기", K.grade.공통수학 === 4 && K.rank.공통수학 === undefined && K.grade.통합과학 === 2 && Object.keys(K.grade).length === 2);
// 판정: 등급을 안 넣으면 예전과 같다
t("등급만 알 때", choose("기하", { rank: {}, grade: { 공통수학: 4 }, goals: [] }, D).v === "피하기" && choose("기하", { rank: {}, goals: [] }, D).v === "고민");
t("목표 없을 때 글", choose("기하", { rank: {}, goals: [] }, D).why.startsWith("목표를 담으면")); t("목표 있을 때 글", D.row.some((r) => choose("정치", { rank: {}, goals: [r] }, D).why.startsWith("목표 대학이 따로 적지 않음")));
// 답: 모든 학과 줄에서 빠짐과 겹침이 없는지
const sn = SUNEUNG.filter((n) => !["통합과학", "통합사회"].includes(n)), seen = new Set(); let n = 0;
for (const r of D.row) { const k = r[0] + "|" + r[9] + "|" + r[3]; if (seen.has(k)) continue; seen.add(k); n++;
  const A = answer({ year: "고1", goals: [r], finRows: { "1-1": [{ name: "공통수학", g: "4" }] } }, D), L = [...A.first, ...A.seen, ...A.think].map((x) => x.name), W = D.subj.filter((s, i) => need(r, i, D) && !["공통국어", "공통영어", "공통수학", "통합과학", "통합사회"].includes(s));
  const good = new Set(L).size === L.length && sn.every((s) => L.includes(s)) && W.every((s) => L.includes(s)) && L.every((s) => sn.includes(s) || W.includes(s)) && (r[7] >= 0 || A.notes.some((x) => x.includes("과목 자료가 없습니다") && x.startsWith(univName(r, D))));
  if (!good) { t(`답 ${univName(r, D)} ${r[3]}`, false); } else ok++; }
t("학과 수", n > 6000);
for (const f of ["공학", "자연", "의약", "인문", "상경", "모름"]) { const A = answer({ year: "중3", field: f, goals: [] }, D); t(`계열 ${f}`, A.first.length === 8 && (A.seen.length > 0 || A.notes.length > 0) && !A.closed); }
const T = answer({ year: "고1", goals: [], field: "공학", finRows: { "1-1": [{ name: "공통수학", g: "4" }, { name: "대수", g: "2" }] } }, D); t("들은 과목은 뺌", T.taken.includes("대수") && !T.first.some((x) => x.name === "대수")); const W4 = answer({ year: "고1", goals: [], field: "공학", finRows: { "1-1": [{ name: "공통수학", g: "4" }] } }, D); t("약한 과목은 따로", W4.think.some((x) => x.name === "기하") && W4.seen.some((x) => x.name === "물리학"));
t("고3", answer({ year: "고3" }, D).closed && answer({ year: "졸업" }, D).closed);
// 학과 찾기
const U = [], match = (r, toks) => toks.every((x) => (D.univ[r[0]][0] + r[3]).includes(x.raw ?? x)); const F = findDept("간호", { D, U, match }); t("간호 찾기", F.total > 50 && F.list.length === 20 && F.list.every((x) => x.dept.includes("간호")) && new Set(F.list.map((x) => x.name + x.dept)).size === 20); t("빈 글", findDept("", { D, U, match }).total === 0);
console.log(`길 지도와 따라 하기 시험: ${ok} 통과, ${bad} 실패`); process.exit(bad ? 1 : 0);
