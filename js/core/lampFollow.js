// 따라 하기 (순수 함수). 한 번에 하나만 묻고, 모르는 것은 넘어가도 답이 나온다.
// 판정은 lampChoose.js 것을 그대로 쓴다. 대학이 적은 과목은 권장이고, 안 들었다고 지원이 막히지는 않는다.
import { SUNEUNG, EDGE, need } from "./lampTree.js";
import { choose } from "./lampChoose.js";
import { subjects, asksRank } from "./lampGuide.js";
import { readAsk } from "./lampAsk.js";
import { tokenizeQuery } from "./search.js";

export const STEP_LABEL = { year: "학년", goal: "가고 싶은 학과", grade: "지금 성적", answer: "답", avg: "평균", subject: "과목 성적", mock: "모의고사", result: "결과" };
// 과목 고르기에서 묻는 차례. 예비 고1은 고등학교 성적이 없고, 고3과 졸업생은 과목 신청이 끝났다
export function subjectSteps(year) {
  if (year === "중3") return ["year", "goal", "answer"];
  if (year === "고3" || year === "졸업") return ["year", "answer"];
  return ["year", "goal", "grade", "answer"];
}
export const scoreSteps = ["year", "avg", "subject", "mock", "result"];
// 성적을 적을 학기. 지금 학년에서 이미 끝났거나 보고 있는 학기까지만
export function termsFor(year, today) {
  const all = ["1-1", "1-2", "2-1", "2-2", "3-1"], m = today.getMonth() + 1, k = { 고1: 0, 고2: 1, 고3: 2 }[year];
  if (year === "중3") return ["1-1"];
  if (k == null) return all; // 졸업생과 학년을 안 고른 사람
  const second = m < 3 || m >= 8;
  return all.slice(0, k * 2 + (second ? 2 : 1));
}
// 성적 줄 → {rank: 상위 %, grade: 등급}. 같은 과목이 두 학기에 있으면 나중 학기를 쓴다. 석차와 수강자 수가 있으면 등급보다 먼저 쓴다
export function known(finRows) {
  const rank = {}, grade = {};
  for (const t of Object.keys(finRows || {}).sort()) for (const x of finRows[t] || []) {
    const r = Number(x.rank), n = Number(x.n), g = Number(x.g), name = String(x.name || "").trim();
    if (!name) continue;
    if (r > 0 && n > 0 && r <= n) { rank[name] = +((r / n) * 100).toFixed(1); delete grade[name]; }
    else if (Number.isInteger(g) && g >= 1 && g <= 5) { grade[name] = g; delete rank[name]; }
  }
  return { rank, grade };
}
export const univName = (row, D) => D.univ[row[0]][0] + (row[9] ? ` ${row[9]}` : "");

// 학과 찾아 담기. "간호", "가천대 컴퓨터", "경기 간호" 처럼 적는다. 대학과 학과마다 한 줄, 모집인원이 많은 순
// row 는 담을 때 쓸 줄(교과, 종합, 정시 차례로 자격 제한 없는 첫 줄)
export function findDept(text, { D, U, match }, max = 20) {
  const a = readAsk(text, U), toks = tokenizeQuery(a.dept), M = new Map();
  if (!toks.length && !a.univIds) return { total: 0, list: [] };
  for (const r of D.row) {
    if ((a.region && D.univ[r[0]][1] !== a.region) || !match(r, toks, a.univIds)) continue;
    const k = r[0] + "|" + r[9] + "|" + r[3], w = (D.track[r[2]][1] ? 3 : 0) + r[1], o = M.get(k), n = r[1] === 2 ? 0 : Number(r[4]) || 0;
    if (!o) M.set(k, { row: r, w, n }); else { o.n += n; if (w < o.w) { o.row = r; o.w = w; } }
  }
  const L = [...M.values()].sort((x, y) => y.n - x.n || x.row[0] - y.row[0]);
  return { total: L.length, list: L.slice(0, max).map(({ row }) => ({ row, name: univName(row, D), dept: row[3], region: D.univ[row[0]][1] })) };
}

const SAID = { all: "핵심", pick: "골라 듣기", rec: "권장" };
const BASIC = ["공통국어", "공통영어", "공통수학", "통합과학", "통합사회"];
const SN = SUNEUNG.filter((n) => !BASIC.includes(n));
export const QUESTIONS = ["과목 신청 기간이 언제인가요?", "이 과목들을 우리 학교에서 여나요? 안 열면 공동교육과정으로 들을 수 있나요?", "신청한 뒤에 언제까지 바꿀 수 있나요?"];

// a = {year, goals: [row], field, finRows, me}
// first=먼저 챙길 과목, seen=학과가 보는 과목, think=한 번 더 생각할 과목. 이미 들은 과목은 taken 으로 뺀다
export function answer(a, D) {
  if (a.year === "고3" || a.year === "졸업") return { closed: true, first: [], seen: [], think: [], taken: [], notes: ["과목 신청은 끝났습니다. 이제 들은 과목으로 갈 수 있는 곳을 봅니다."], questions: [] };
  const goals = a.goals || [], field = a.field && a.field !== "모름" ? a.field : null, K = known(a.finRows), c = { rank: K.rank, grade: K.grade, goals, me: a.me };
  const had = new Set(Object.keys({ ...K.rank, ...K.grade })), first = [], seen = [], think = [], notes = [];
  const grade = (v) => (v.s ? `${v.s.txt || `${v.s.from} 상위 ${v.s.pct}%`}` : "");
  const after = (n) => { const p = EDGE.find((e) => e[1] === n)?.[0]; return p && !BASIC.includes(p) && !had.has(p) ? p : null; };
  const item = (name, who, n) => { const v = choose(name, c, D); return { name, who, n, v: v.v, weak: v.s?.st === "weak", grade: grade(v), after: after(name) }; };
  for (const n of SN) first.push({ ...item(n, "수능에 나오는 과목", 0), sn: true });
  let of = 0;
  if (goals.length) {
    D.subj.forEach((name, id) => {
      const w = goals.map((r) => [univName(r, D), need(r, id, D)]).filter((x) => x[1]); if (!w.length || BASIC.includes(name)) return;
      const by = new Map(); for (const [u, k] of w) if (!by.has(k)) by.set(k, [u]); else if (!by.get(k).includes(u)) by.get(k).push(u);
      const said = ["all", "pick", "rec"].filter((k) => by.has(k)).map((k) => `${by.get(k).join(", ")} ${SAID[k]}`).join(" · "), sn = first.find((x) => x.name === name);
      if (sn) { sn.who = `수능에 나오는 과목 · ${said}`; sn.n = w.length; sn.all = by.has("all"); return; }
      const x = { ...item(name, said, w.length), all: by.has("all") };
      // 대학이 멀어서가 아니라 과목 성적이 약할 때만 think 에 둔다
      if (by.has("all")) first.push(x); else if (x.weak) think.push(x); else seen.push(x);
    });
    for (const r of goals) {
      const u = univName(r, D), R = r[7] >= 0 ? D.rule[r[7]] : null;
      if (!R) notes.push(`${u} ${r[3]}: 과목 자료가 없습니다. 대학 입학처에서 확인하세요.`);
      else if (!R[0].length && !R[1].length) { const ar = [...new Set([...R[2], ...R[3]])]; notes.push(ar.length ? `${u} ${r[3]}: 과목 이름 없이 ${ar.join(", ")} 교과만 적었습니다.` : `${u} ${r[3]}: 따로 적은 과목이 없습니다.`); }
    }
  } else {
    const add = (f, label) => { const S = subjects(f, D); of = S.of; let k = 0; for (const s of S.list) { if (s.sn || BASIC.includes(s.name) || k >= 5) continue; k++; const x = { ...item(s.name, `${label} 대학 ${S.of}곳 중 ${s.n}곳이 적음`, s.n), side: label }; (x.weak ? think : seen).push(x); } if (!k) notes.push(`${label}은 대학 넷 중 한 곳 넘게 적은 과목이 없습니다. 좋아하고 등급이 잘 나올 과목을 고르면 됩니다.`); };
    if (field) add(field, `${field} 쪽`); else { add("이과", "이과 쪽"); add("문과", "문과 쪽"); }
  }
  const ord = (L) => L.sort((x, y) => y.n - x.n), cut = (L) => L.filter((x) => !had.has(x.name));
  const taken = [...first, ...seen, ...think].filter((x) => had.has(x.name)).map((x) => x.name);
  if (!had.size && a.year !== "중3") notes.push("성적을 넣으면 어려울 수 있는 과목을 따로 알려 드립니다.");
  if (a.year === "고2" && !["2-1", "2-2"].some((t) => (a.finRows?.[t] || []).length)) notes.push("2학년에서 이미 들었거나 신청한 과목은 빼고 보세요.");
  return { closed: false, first: cut([...first.filter((x) => x.all), ...first.filter((x) => x.n && !x.all), ...first.filter((x) => !x.n)]), seen: ord(cut(seen)), think: ord(cut(think)), taken, notes, questions: QUESTIONS, byGoal: goals.length > 0, field };
}
