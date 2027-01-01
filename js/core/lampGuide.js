// 잘 모르는 사람용 길잡이 (순수 함수). 질문 세 개, 전부 '모름'이어도 답이 나온다.
// 합격 여부를 말하지 않는다. 성향, 형편, 건강은 묻지 않는다.
import { FIELD, SUNEUNG, EDGE, to5, to9 } from "./lampTree.js";
const r2 = (x) => Math.round(x * 100) / 100;
export const YEARS = ["중3", "고1", "고2", "고3", "졸업", "모름"];
// 화면에 보이는 이름. 안쪽 값은 저장된 것과 맞추려고 그대로 둔다
export const YEAR_LABEL = { 중3: "예비 고1", 고1: "고1", 고2: "고2", 고3: "고3", 졸업: "졸업생", 모름: "모름" };
// 학년이 바뀌기 직전(1, 2월)에는 학부모마다 학년을 다르게 말하므로 단추 밑에 적는다
export function yearSub(year, today) { const winter = today.getMonth() < 2, w = when(year, today); if (year === "중3") return `${w.exam - 3}년 3월에 입학`; if (year === "졸업") return "다시 준비하는 학생"; if (!w.exam) return ""; if (winter) return { 고1: "3월에 고2", 고2: "3월에 고3", 고3: "이번에 졸업" }[year]; return `${w.exam}학년도 대입`; }
// 등수를 묻는 학년인지. 예비 고1은 고등학교 성적이 없고, 1월과 2월의 고3은 수시가 끝났다
export const asksRank = (year, today) => !(year === "중3" || (year === "고3" && today.getMonth() < 2));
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
// 대학 크기. 자료에 적힌 모집인원을 캠퍼스마다 더한 값이고, 보여 줄 순서를 정할 때만 쓴다
const SIZE = new WeakMap();
const sizeOf = (D) => { let m = SIZE.get(D); if (!m) { m = new Map(); for (const r of D.row) { if (r[1] === 2) continue; const k = r[0] + "|" + r[9]; m.set(k, (m.get(k) || 0) + (Number(r[4]) || 0)); } SIZE.set(D, m); } return m; };
const IN = 0.4, UP = 0.3; // 5등급제로 이만큼 안에 있는 학과 가운데 모집인원이 많은 대학부터. 모자라면 가까운 순으로 채운다
// 지금 성적 가까이에 있는 학과 보기: 안쪽 셋, 조금 위 둘. 대학은 겹치지 않게
export function near(g, f, D, regions) { const best = new Map(), Z = sizeOf(D); for (const r of D.row) { if (r[1] !== 0 || D.track[r[2]][1] || !inField(f, r[3]) || r[12] || (regions?.size && !regions.has(D.univ[r[0]][1]))) continue; const k = r[0] + "|" + r[9], d = r2(to5(r[6]) - g), side = d >= 0 ? "in" : "up", kk = k + side, b = best.get(kk); if (!b || Math.abs(d) < Math.abs(b.d)) best.set(kk, { row: r, d, side, cut5: to5(r[6]), cut9: r[6], size: Z.get(k) || 0 }); }
  const ok = (x) => Math.abs(x.d) <= (x.side === "in" ? IN : UP) + 1e-9, L = [...best.values()].sort((a, b) => ok(b) - ok(a) || (ok(a) ? b.size - a.size : 0) || Math.abs(a.d) - Math.abs(b.d) || a.row[0] - b.row[0]), used = new Set(), pick = (s, n) => L.filter((x) => x.side === s && !used.has(x.row[0] + "|" + x.row[9])).slice(0, n).map((x) => (used.add(x.row[0] + "|" + x.row[9]), x)); const a = pick("in", 3); return { inside: a, above: pick("up", 2) }; }
// 달에 맞는 할 일. 첫 줄이 '지금 할 일 하나'이고 why 는 그 까닭, 뒤의 두 줄은 그다음 할 일이다
const RANKS = "성적표에서 과목마다 '석차'와 '수강자 수'를 찾아 적습니다.", EDGE2 = "등급 선에 가장 가까운 과목 두 개를 다음 시험 목표로 정합니다.", MAJOR = "가고 싶은 학과를 세 곳만 정합니다. 바꿔도 됩니다.", EDGEWHY = "몇 등만 올려도 등급이 바뀌는 과목입니다.", RANKWHY = "다음 등급까지 몇 등이 남았는지 알 수 있습니다.";
const T = (why, ...todo) => ({ why, todo });
const SEASON = ["겨울", "겨울", "봄", "봄", "초여름", "초여름", "초여름", "여름", "가을", "가을", "연말", "연말"];
const JEONGSI = { 2027: [4, 7], 2028: [3, 6] }; // 정시 원서접수(1월). 대학입학전형기본사항, data/calendar-schedule.json 과 같은 날짜
const PLAN = {
  중3: { 늘: T("고1 첫 시험부터 대학에 내는 성적에 들어갑니다.", "고1 국어, 수학, 영어의 첫 단원을 미리 봅니다.", "갈 학교의 '학교 교육과정 편성표'에서 2학년에 여는 과목을 봅니다.", "고1 과목은 거의 모두 공통입니다. 과목 고민은 입학한 뒤에 합니다.") },
  고1: {
    겨울: T("2학년 과목은 1학년 과목에서 이어집니다. 3월 전에 메울 수 있습니다.", "1학년 성적표에서 등급 선을 아깝게 놓친 과목 하나를 찾습니다.", "2학년 1학기에 들을 과목 이름을 확인합니다.", MAJOR),
    봄: T("대학에 내는 첫 성적입니다.", "첫 중간고사 범위를 확인하고 국어, 수학, 영어부터 시작합니다.", "수행평가 날짜를 달력에 적습니다.", "'학교 교육과정 편성표'에서 2학년에 여는 과목을 봅니다."),
    초여름: T(EDGEWHY, EDGE2, "학교에 2학년 과목 신청 기간을 물어봅니다.", RANKS),
    여름: T(RANKWHY, RANKS, EDGE2, "학교에 2학년 과목 신청 기간을 물어봅니다."),
    가을: T("2학년 과목은 학과와 이어지고, 신청이 끝나면 바꾸기 어렵습니다.", "학교에 2학년 과목 신청 기간을 물어보고, 그 전에 추천 과목을 확인합니다.", EDGE2, MAJOR),
    연말: T(EDGEWHY, EDGE2, "신청한 2학년 과목 이름을 확인합니다.", RANKS) },
  고2: {
    겨울: T("수시에 들어가는 내신은 이제 3학년 1학기 하나 남았습니다.", "지금까지 나온 과목의 석차와 수강자 수를 적어 평균을 확인합니다.", MAJOR, "그 학과에 수능최저가 있는지 봅니다."),
    봄: T("2학년부터는 직접 고른 과목의 등급이 들어갑니다.", "첫 중간고사에서 꼭 지킬 과목 두 개를 정합니다.", MAJOR, RANKS),
    초여름: T(EDGEWHY, EDGE2, "학교에 3학년 과목 신청 기간을 물어봅니다.", MAJOR),
    여름: T("수시에 들어가는 다섯 학기 가운데 세 학기가 끝났습니다.", "지금까지 나온 과목의 석차와 수강자 수를 적어 평균을 확인합니다.", MAJOR, "학교에 3학년 과목 신청 기간을 물어봅니다."),
    가을: T("신청이 끝나면 과목을 바꾸기 어렵습니다.", "학교에 3학년 과목 신청 기간을 물어보고, 그 전에 추천 과목을 확인합니다.", EDGE2, MAJOR),
    연말: T(EDGEWHY, EDGE2, "지금까지 나온 과목의 평균을 확인합니다.", MAJOR) },
  고3: {
    겨울: T("날짜를 놓치면 붙어도 등록할 수 없습니다.", "지원한 대학의 발표 날짜와 등록 날짜를 입학처에서 확인합니다.", "추가합격 전화를 받을 번호가 맞는지 확인합니다.", "추가모집은 2월 하순에 있습니다. 대학 입학처 공지를 봅니다."),
    봄: T("최저가 있는 곳은 내신이 좋아도 최저를 못 맞추면 떨어집니다.", "모의고사 등급을 넣어 목표 대학의 수능최저가 맞는지 봅니다.", "3학년 1학기 중간고사 범위를 확인합니다.", "수시에 쓸 여섯 곳 후보를 적어 봅니다."),
    초여름: T("재학생이 수시에 내는 마지막 내신입니다.", "3학년 1학기 기말고사를 먼저 챙깁니다.", "6월 모의평가 등급으로 수능최저를 다시 봅니다.", "수시 여섯 곳을 상담 요약에 담아 봅니다."),
    여름: T("수시 원서는 9월에 냅니다.", "수시 여섯 곳을 상담 요약에 담아 봅니다.", "담은 대학의 모집요강에서 마감 날짜와 낼 서류를 확인합니다.", "모의고사 등급으로 수능최저가 맞는지 봅니다."),
    가을: T("마감 시간은 대학마다 다릅니다.", "담은 대학의 모집요강에서 마감 날짜와 낼 서류를 확인합니다.", "수능최저에 쓸 과목부터 공부합니다.", "논술과 면접 날짜가 겹치지 않는지 봅니다."),
    연말: T("정시는 수능 백분위나 표준점수로 뽑습니다.", "수능이 끝나면 백분위를 넣어 정시 위치를 봅니다.", "논술과 면접 날짜가 겹치지 않는지 봅니다.", "수시 합격자 발표 날짜를 확인합니다.") },
  졸업: { 늘: T("대학마다 졸업생을 받는 전형이 다릅니다.", "졸업생을 받는 전형인지 모집요강에서 먼저 확인합니다.", "졸업생은 3학년 2학기 성적까지 넣는 대학이 있습니다. 요강에서 확인합니다.", "모의고사 백분위를 넣어 정시 위치를 봅니다.") },
  모름: { 늘: T("이 두 숫자만 있으면 지금 위치를 알 수 있습니다.", RANKS, "과목 이름 옆의 등급도 같이 적습니다.", "학년을 고르면 할 일이 그 학년에 맞게 바뀝니다.") } };
export function plan(year, today) { const p = PLAN[year] || PLAN.모름, y = today.getFullYear(), d = JEONGSI[y];
  if (year === "고3" && today.getMonth() === 0 && d && today.getDate() <= d[1]) return T("정시는 가군, 나군, 다군에 한 곳씩 세 곳까지 쓸 수 있습니다.", `정시 원서에 쓸 세 곳을 정합니다. 접수는 1월 ${d[0]}일부터 ${d[1]}일까지입니다.`, "수능 백분위를 넣어 정시 위치를 봅니다.", "마감 시간은 대학마다 다르니 모집요강에서 확인합니다.");
  return p.늘 || p[SEASON[today.getMonth()]]; }
// 맨 위 한 줄. 합격을 말하지 않고 작년 선 안쪽인 대학 수만 말한다
export function headline(year, pos, today) { if (!pos) return year === "중3" ? "아직 고등학교 성적이 없으니 준비할 때입니다" : !asksRank(year, today) ? "수시는 끝났고, 지금은 정시와 등록을 챙길 때입니다" : "성적을 몰라도 괜찮습니다";
  const lo = pos.openHi.on, hi = pos.openLo.on, all = pos.openLo.all; return `작년 합격선 안에 드는 대학이 ${all}곳 중 ${lo === hi ? `${lo}곳` : lo === 0 ? `많으면 ${hi}곳` : `${lo}곳에서 ${hi}곳`}입니다`; }
// a = {year, g5(숫자를 아는 사람) 또는 band, field, regions}
export function guide(a, D, today) { const f = a.field && a.field !== "모름" ? a.field : null, rank = asksRank(a.year, today), b = rank ? BANDS.find((x) => x.id === a.band) : null, g5 = rank ? a.g5 : null, w = when(a.year, today), lo = g5 ?? b?.lo ?? null, hi = g5 ?? b?.hi ?? null, mid = lo == null ? null : r2((lo + hi) / 2);
  const pos = lo == null ? null : { lo, hi, lo9: to9(lo), hi9: to9(hi), openLo: open(lo, f, D), openHi: open(hi, f, D), near: near(mid, f, D, a.regions), exact: g5 != null };
  const P = plan(a.year, today), S = subjects(f || "이과", D), M = f ? null : subjects("문과", D), sn = S.list.filter((x) => x.sn), etc = S.list.filter((x) => !x.sn).slice(0, 4), choosing = !["고3", "졸업"].includes(a.year);
  return { year: a.year || "모름", label: YEAR_LABEL[a.year] || "모름", head: headline(a.year, pos, today), why: P.why, exam: w.exam, scale: w.scale, pos, todo: P.todo, subj: choosing ? { suneung: ["대수", "미적분Ⅰ", "확률과 통계"], etc, of: S.of, few: etc.length === 0, undecided: !f, mun: M && { of: M.of, etc: M.list.filter((x) => !x.sn).slice(0, 4) } } : null, field: f, grade1: ["중3", "고1"].includes(a.year) ? GRADE1.map((x) => ({ ...x, next: nextOf(x.name) })) : null, dataNote: w.exam && w.exam > 2028 ? `${w.exam}학년도 요강은 아직 다 나오지 않아 2028학년도 자료로 봅니다.` : "", sn }; }
