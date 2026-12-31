// 한 줄로 묻기 (순수 함수). "가천대 2.5", "경기 간호 3등급", "부산대 백분위 85" 를 바로 답으로 바꾼다.
// 숫자는 lamp-tree.json 밖에서 만들지 않는다. 화면 글자는 이 파일이 준 값만 쓴다.
import { to5, to9, gradeLamp, minLamp } from "./lampTree.js";
import { parseNaturalQuery, tokenizeQuery } from "./search.js";
const REG = { "대전·세종·충남": "대전·세종·충청", 충북: "대전·세종·충청", "광주·전남": "광주·전라", 전북: "광주·전라" };
const r2 = (x) => Math.round(x * 100) / 100;
// 등급제를 안 적으면 base("5" 또는 "9")로 읽고 assumed=true 를 돌려준다. 화면은 "5등급제로 읽었습니다"와 바꾸기 단추를 꼭 보여 준다.
export function readAsk(text, U, base = "5") {
  let q = String(text || "").normalize("NFC").replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/([가-힣])(\d\.\d)/g, "$1 $2").trim();
  const sc = q.match(/([59])\s*(?:등급제|제(?=\s|$))/), said = sc ? sc[1] : null; if (sc) q = q.replace(sc[0], " ");
  const kind = /정시|수능|백분위|\d\s*%/.test(q) ? 2 : /학종|종합/.test(q) ? 1 : /교과/.test(q) ? 0 : null;
  q = q.replace(/학생부|교과전형|교과|학종|종합전형|종합/g, " ");
  const p0 = parseNaturalQuery(q, U);
  let g = p0.gpa, pct = p0.pct, scale = said, bad = null, rest = q;
  if (g == null && pct == null) {
    const m = q.match(/(?:^|\s)(\d{1,3}(?:\.\d+)?)(?=\s|$|점|등)/);
    if (m) { const v = Number(m[1]); if (kind === 2) { if (v <= 100) pct = v; else bad = m[1]; } else if (v >= 1 && v <= 9) g = r2(v); else bad = m[1]; rest = q.replace(m[0], " "); }
  }
  const p = rest === q ? p0 : parseNaturalQuery(rest, U);
  const assumed = g != null && scale == null;
  if (assumed) scale = g > 5 ? "9" : base;
  if (g != null && scale === "5" && g > 5) { bad = String(g); g = null; }
  const g5 = g == null ? null : scale === "9" ? to5(g) : g;
  const camp = p.univs?.length && p.univs.length < 99 ? new Set(p.univs.map((u) => u.id)) : null;
  return { g5, g9: g == null ? null : scale === "9" ? g : to9(g), pct, scale: g == null ? null : scale, assumed, kind: kind ?? (pct != null ? 2 : 0), kindSaid: kind != null || pct != null, region: p.region ? REG[p.region] || p.region : null, univ: p.univ ? p.univQuery : "", univIds: camp, dept: p.dept || "", bad };
}
// match(row, tokens, univIds) 는 화면 쪽 검색 색인을 쓰는 함수. s = {g5, pct, sn, quals}
// 자격 제한 전형(농어촌, 특성화고, 기회균형, 장애·특수교육, 특별, 지역인재, 실기)은 숨기고 몇 줄인지만 알린다. 학교 추천(7)은 보여 주고 표시를 붙인다.
const REC = 7;
export function ask(text, o) {
  const a = readAsk(text, o.U, o.base || "5"), R = [0, 1, 2].map((k) => (a.kindSaid && k !== a.kind ? null : one({ ...a, kind: k }, o))), k = a.kindSaid ? a.kind : [0, 1, 2].find((i) => R[i].total) ?? 0;
  return { ...R[k], switched: !a.kindSaid && k !== 0, others: a.kindSaid ? [] : [0, 1, 2].filter((i) => i !== k && R[i].total).map((i) => ({ kind: i, total: R[i].total })),
    nodata: a.univ && !a.dept ? [0, 1, 2].filter((i) => R[i] && !R[i].total && !R[i].hidden) : [] }; // 화면 문구: "교과·정시는 합격선 자료가 없거나 뽑지 않습니다"
}
function one(a, { D, s, match }) {
  const g5 = a.g5 ?? s.g5 ?? null, pct = a.pct ?? s.pct ?? null, me = { ...s, g5, pct };
  const toks = tokenizeQuery(a.dept), has = a.kind === 2 ? pct != null : g5 != null, M = new Map(), hid = {}; let hidden = 0;
  for (const r of D.row) {
    if (r[1] !== a.kind || (a.region && D.univ[r[0]][1] !== a.region) || !match(r, toks, a.univIds)) continue;
    if (/(^|\s)교대(\s|$)/.test(a.dept) && !/교육대|교대/.test(D.univ[r[0]][0].replace(/기술교육대/, ""))) continue; // "교대"가 한국기술교육대에 걸리지 않게
    const q = D.track[r[2]][1]; if (q && q !== REC && !s.quals.has(q)) { hidden++; hid[q] = (hid[q] || 0) + 1; continue; }
    const lamp = has ? gradeLamp(r, me) : "?", gap = !has ? null : a.kind === 2 ? r2(pct - r[6]) : r2(to5(r[6]) - g5); // 양수 = 작년 70%선 안쪽
    const o = { row: r, rec: q === REC, lamp, gap, cut5: a.kind === 2 ? null : to5(r[6]), cut: r[6], min: minLamp(r, me, D) }, k = r[0] + "|" + r[9] + "|" + r[3], b = M.get(k);
    if (!b) M.set(k, { ...o, more: 0 }); else { const better = has ? o.gap > b.gap : a.kind === 2 ? o.cut < b.cut : o.cut > b.cut; M.set(k, { ...(better ? o : b), more: b.more + 1 }); }
  }
  const L = [...M.values()], n = { on: 0, near: 0, off: 0, "?": 0 }; L.forEach((x) => n[x.lamp]++);
  L.sort(has ? (x, y) => Math.abs(x.gap) - Math.abs(y.gap) : (x, y) => (a.kind === 2 ? y.cut - x.cut : x.cut - y.cut));
  return { ask: a, me: { g5, g9: g5 == null ? null : a.g5 != null ? a.g9 : to9(g5), pct }, has, total: L.length, n, hidden, hid, top: L.slice(0, 10), rest: L.slice(10) };
}
