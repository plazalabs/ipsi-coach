// 검토에서 고친 것 되돌아가지 않게 지키는 시험. 실행: node qa/easyfix.mjs .
import fs from "node:fs";
import path from "node:path";
const B = path.resolve(process.argv[2] || ".") + "/";
const J = (p) => JSON.parse(fs.readFileSync(B + p, "utf8"));
const F = await import(B + "js/views/findView.js");
const L = await import(B + "js/core/lampStore.js");
const data = {
  lampTree: J("data/lamp-tree.json"),
  universities: J("data/universities.json"),
  officialRequirements2027: J("data/official-requirements-2027.json"),
  officialRequirements2027Index: J("data/official-requirements-2027-index.json"),
};
if (!Array.isArray(data.universities)) data.universities = Object.values(data.universities);
let bad = 0;
let n = 0;
const ok = (c, t) => { n++; if (!c) { bad++; console.log("틀림", t); } };
const names = (q, k = 99) => F.findNoCutMajors(q, data, k).map((x) => `${x.univName} ${x.dept}`);
ok(names("가천대").length === 3, "가천대 합격선 없는 학과 " + names("가천대"));
ok(names("가천대 인공지능시스템 2.5").length === 1, "등급을 같이 적어도 찾음");
ok(names("가천대 빅데이터").length === 0, "합격선이 있는 학과를 없다고 적지 않음");
ok(!names("간호").some((x) => /남서울|우송|가천/.test(x)), "간호학과가 있는 대학");
ok(names("").length === 0, "빈 검색어");
// 망가진 저장값
const mem = {};
globalThis.window = { localStorage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } } };
mem[L.REMEMBER_STORAGE_KEY] = '{"v":1,"finRows":{"1-1":[null,{"name":"공통국어","g":2}],"9-9":[{}]},"midRows":"x","goals":[1],"consults":[null,{"key":1},"lamp|9999|0|x|0|0"]}';
ok(L.loadRememberedStateIfPresent() === true, "불러오기");
L.ensureStoreInitialized(data.lampTree);
ok(L.getEffectiveG5() === 2, "성적 살아 있음");
ok(L.store.goals.length === 0 && L.store.consults.length === 0, "없는 학과는 버림");
const r = data.lampTree.row.find((x) => x[1] === 1);
L.toggleConsultLampRow(r);
L.toggleGoalRow(r);
const snap = JSON.parse(mem[L.REMEMBER_STORAGE_KEY]);
ok(snap.consults.length === 1 && snap.goals.length === 1, "담은 학과와 목표도 남음");
console.log(bad ? `틀린 것 ${bad}개 / ${n}` : `모두 통과 ${n}`);
process.exit(bad ? 1 : 0);
