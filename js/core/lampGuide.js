// 잘 모르는 사람용 길잡이 (순수 함수). 질문 세 개, 전부 '모름'이어도 답이 나온다.
// 합격 여부를 말하지 않는다. 성향, 형편, 건강은 묻지 않는다.
import { FIELD, SUNEUNG, EDGE, to5, to9 } from "./lampTree.js";
const r2 = (x) => Math.round(x * 100) / 100;
export const YEARS = ["중3", "고1", "고2", "고3", "졸업", "모름"];
// 과목 등수로 묻는 칸. 5등급제 석차 비율 누적 10/34/66/90% 를 그대로 쓴다. lo~hi 는 그 등급을 가운데 둔 평균 범위
export const BANDS = [
  { id: "1", label: "100명 중 10등 안", lo: 1, hi: 1.5 }, { id: "2", label: "11등에서 34등", lo: 1.5, hi: 2.5 },
  { id: "3", label: "35등에서 66등", lo: 2.5, hi: 3.5 }, { id: "4", label: "67등에서 90등", lo: 3.5, hi: 4.5 },
  { id: "5", label: "91등부터", lo: 4.5, hi: 5 }, { id: "?", label: "모름", lo: null, hi: null } ];
export const FIELDS = ["공학", "자연", "의약", "인문", "상경", "모름"];
// 1학년 과목. sn=수능 과목, rank=석차등급이 나오는지
export const GRADE1 = [ { name: "공통국어", rank: true }, { name: "공통수학", rank: true }, { name: "공통영어", rank: true }, { name: "한국사", rank: true }, { name: "통합사회", rank: true }, { name: "통합과학", rank: true }, { name: "과학탐구실험", rank: false } ];
export const nextOf = (name) => EDGE.filter((e) => e[0] === name).map((e) => e[1]);
// 오늘 날짜와 학년으로 대입 학년도와 등급제를 정한다. 학년은 3월에 바뀐다. 2025년 3월 뒤에 고1이 된 학생부터 5등급제
export function when(year, today) { const y = today.getMonth() >= 2 ? today.getFullYear() : today.getFullYear() - 1, k = { 중3: 0, 고1: 1, 고2: 2, 고3: 3 }[year]; if (k == null) return { exam: null, scale: year === "졸업" ? null : "5" }; const start = y - k + 1; return { exam: start + 3, scale: start >= 2025 ? "5" : "9" }; }
const MIXED = /수학|과학|물리|화학|생물|생명|지구|환경|컴퓨터|기술|간호|보건/; // 인문 쪽 낱말에 걸리지만 이과 과목을 찾는 학과(수학교육 등)
const inField = (f, d) => f === "이과" ? ["공학", "자연", "의약"].some((x) => FIELD[x].test(d)) : f === "문과" ? inField("인문", d) || inField("상경", d) : !f || (FIELD[f].test(d) && !((f === "인문" || f === "상경") && MIXED.test(d)));
// 내신 g 로 작년 70%선 안쪽 학과가 한 곳이라도 있는 대학 수(교과, 자격 제한 없는 전형)
export function open(g, f, D) { const on = new Set(), all = new Set(); for (const r of D.row) { if (r[1] !== 0 || D.track[r[2]][1] || !inField(f, r[3])) continue; const k = r[0] + "|" + r[9]; all.add(k); if (g != null && g <= to5(r[6]) + 1e-9) on.add(k); } return { on: on.size, all: all.size }; }
// 그 쪽 학과가 이름을 적은 과목. n = 적은 대학 수, of = 과목 자료가 있는 대학 수. 대학 넷 중 하나보다 적게 적은 과목은 빼고 말하지 않는다
export function subjects(f, D) { const c = {}, U = new Set(); for (const r of D.row) { if (r[7] < 0 || !inField(f, r[3])) continue; U.add(r[0]); const R = D.rule[r[7]], S = new Set([...R[0], ...R[1]]); if (R[0].length >= 8) continue; for (const i of S) (c[D.subj[i]] ??= new Set()).add(r[0]); }
  return { of: U.size, list: Object.entries(c).map(([name, u]) => ({ name, n: u.size, sn: SUNEUNG.includes(name) })).filter((x) => x.n >= U.size / 4).sort((a, b) => b.n - a.n) }; }
// 지금 성적 가까이에 있는 학과 보기: 안쪽 셋, 조금 위 둘. 대학은 겹치지 않게
export function near(g, f, D, regions) { const best = new Map(); for (const r of D.row) { if (r[1] !== 0 || D.track[r[2]][1] || !inField(f, r[3]) || r[12] || (regions?.size && !regions.has(D.univ[r[0]][1]))) continue; const k = r[0] + "|" + r[9], d = r2(to5(r[6]) - g), side = d >= 0 ? "in" : "up", kk = k + side, b = best.get(kk); if (!b || Math.abs(d) < Math.abs(b.d)) best.set(kk, { row: r, d, side, cut5: to5(r[6]), cut9: r[6] }); }
  const L = [...best.values()].sort((a, b) => Math.abs(a.d) - Math.abs(b.d) || a.row[0] - b.row[0]), used = new Set(), pick = (s, n) => L.filter((x) => x.side === s && !used.has(x.row[0] + "|" + x.row[9])).slice(0, n).map((x) => (used.add(x.row[0] + "|" + x.row[9]), x)); const a = pick("in", 3); return { inside: a, above: pick("up", 2) }; }
const TODO = {
  중3: ["고1 과목은 거의 모두 공통입니다. 과목을 고르는 때는 고1 도중이니 지금은 외울 것이 없습니다.", "고1 첫 중간고사가 대학 성적에 들어갑니다. 국어, 수학, 영어부터 고등학교 범위를 봅니다.", "갈 학교의 '학교 교육과정 편성표'에서 2학년에 여는 과목을 봅니다."],
  고1: ["성적표에서 과목마다 '석차'와 '수강자 수'를 찾아 적습니다. 평균보다 이 두 숫자가 중요합니다.", "등급 선에 가장 가까운 과목 두 개를 다음 시험 목표로 정합니다.", "학교에 2학년 과목 신청 기간을 물어보고, 그 전에 추천 과목을 확인합니다."],
  고2: ["지금까지 나온 과목의 석차와 수강자 수를 적어 평균을 확인합니다.", "가고 싶은 학과를 세 곳만 정합니다. 바꿔도 됩니다.", "3학년 과목 신청 기간을 확인합니다. 끝났으면 남은 과목의 등급을 지킵니다."],
  고3: ["모의고사 등급을 넣어 목표 대학의 수능최저가 맞는지 봅니다.", "수시 여섯 곳을 상담 요약에 담아 봅니다.", "담은 대학의 모집요강에서 마감 날짜와 낼 서류를 확인합니다."],
  졸업: ["졸업생을 받는 전형인지 모집요강에서 먼저 확인합니다.", "졸업생은 3학년 2학기 성적까지 넣는 대학이 있습니다. 요강에서 확인합니다.", "모의고사 백분위를 넣어 정시 위치를 봅니다."],
  모름: ["학교에서 받은 성적표 한 장을 준비합니다.", "과목마다 '석차'와 '수강자 수'를 적습니다.", "학년을 고르면 지금 할 일이 그 학년에 맞게 바뀝니다."] };
// a = {year, g5(숫자를 아는 사람) 또는 band, field, regions}
export function guide(a, D, today) { const f = a.field && a.field !== "모름" ? a.field : null, b = BANDS.find((x) => x.id === a.band), w = when(a.year, today), lo = a.g5 ?? b?.lo ?? null, hi = a.g5 ?? b?.hi ?? null, mid = lo == null ? null : r2((lo + hi) / 2);
  const pos = lo == null ? null : { lo, hi, lo9: to9(lo), hi9: to9(hi), openLo: open(lo, f, D), openHi: open(hi, f, D), near: near(mid, f, D, a.regions), exact: a.g5 != null };
  const S = subjects(f || "이과", D), M = f ? null : subjects("문과", D), sn = S.list.filter((x) => x.sn), etc = S.list.filter((x) => !x.sn).slice(0, 4), choosing = !["고3", "졸업"].includes(a.year);
  return { year: a.year || "모름", exam: w.exam, scale: w.scale, pos, todo: TODO[a.year] || TODO.모름, subj: choosing ? { suneung: ["대수", "미적분Ⅰ", "확률과 통계"], etc, of: S.of, few: etc.length === 0, undecided: !f, mun: M && { of: M.of, etc: M.list.filter((x) => !x.sn).slice(0, 4) } } : null, field: f, grade1: ["중3", "고1"].includes(a.year) ? GRADE1.map((x) => ({ ...x, next: nextOf(x.name) })) : null, dataNote: w.exam && w.exam > 2028 ? `${w.exam}학년도 요강은 아직 다 나오지 않아 2028학년도 자료로 봅니다.` : "", sn }; }
