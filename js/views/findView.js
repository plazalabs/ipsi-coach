/**
 * 대학 찾기 (#find) — APP100.md §3B, §3D + LAYOUT2.md (62% 표 / 38% 상세 · 전체 폭 · 내부 스크롤 · 가상 스크롤)
 * - 모든 수시(교과·종합)·정시 계산은 js/core/lampTree.js, js/core/myScore.js 와 data/lamp-tree.json 에만 의존한다.
 * - 논술만 data/susi-chunks/nonsul.json 을 쓴다.
 * - 검색은 기존 js/core/search.js (tokenizeQuery, expandTargetSearchBlob, matchIndexedBlob)의 줄임말·초성 규칙을 그대로 쓴다.
 * - 재작년 선은 기존 collectMultiYearHistory 에 다년 이력이 있을 때만 표시하고, 없으면 칸을 만들지 않는다.
 * - 인라인 style 0개, 외부 CDN 0개, 출력 문자열 전체 escapeHtml 적용.
 */

import { to5, to9, lampRow, advice, QUAL } from "../core/lampTree.js";
import { gap } from "../core/myScore.js";
import {
  tokenizeQuery,
  expandTargetSearchBlob,
  matchIndexedBlob,
  getOrBuildRowSearchIndex,
} from "../core/search.js";
import { collectMultiYearHistory } from "../core/compare.js";
import {
  FACT_NAMES_2027,
  NO_AUTO_LINK_POLICY,
  getOfficial2027ForMajor,
} from "../core/officialRequirements2027.js";
import { evaluateCsatMinimum2027 } from "../core/aiJudge.js";
import { evaluateRecommendationClause } from "../core/bottomup.js";
import { findHolisticReviewByUnivId } from "../core/holisticReview.js";
import { renderSafeExternalLink } from "../core/security.js";
import {
  store,
  ensureStoreInitialized,
  getRowGoalKey,
  getRowTileKey,
  fmtUnivCampus,
  getEffectiveG5,
  getValidSnFromStore,
  toggleGoalRow,
  toggleConsultLampRow,
  toggleConsultNonsulRow,
} from "../core/lampStore.js";
import { renderV2FooterStrip, updateScoreStripDom } from "./v2Shell.js";
import { escapeHtml } from "../icons.js";

const ROW_HEIGHT = 44;
const VS_OVERSCAN = 12;
const SPACER_POWERS = [8192, 4096, 2048, 1024, 512, 256, 128, 64, 32, 16, 8, 4, 2, 1];
const MOBILE_PAGE_SIZE = 60;

const KIND_TABS = [
  { id: "gyogwa", label: "교과", lampKind: 0 },
  { id: "jonghap", label: "종합", lampKind: 1 },
  { id: "nonsul", label: "논술", lampKind: null },
  { id: "jeongsi", label: "정시", lampKind: 2 },
];

const REGION_ORDER = [
  "서울",
  "경기·인천",
  "대전·세종·충청",
  "부산·울산·경남",
  "대구·경북",
  "광주·전라",
  "강원",
  "제주",
];

const REGION_ALIAS_NONSUL = {
  "대전·세종·충남": "대전·세종·충청",
  충북: "대전·세종·충청",
  "광주·전남": "광주·전라",
  전북: "광주·전라",
};

const SWITCH_TEXT = {
  on: "켜짐",
  near: "거의",
  off: "꺼짐",
  "?": "확인",
};

const LAMP_INDEX_CACHE = new WeakMap();
let cachedUnivNameIdMap = null;
let cachedUnivSource = null;

export function buildUnivIdMap(universities) {
  if (!Array.isArray(universities)) return new Map();
  if (cachedUnivSource === universities && cachedUnivNameIdMap) return cachedUnivNameIdMap;
  const map = new Map();
  for (const u of universities) {
    if (!u || !u.name || !u.id) continue;
    const full = String(u.name).trim();
    const short1 = full.replace(/대학교/g, "대");
    const short2 = full.replace(/여자대학교/g, "여대").replace(/대학교/g, "대");
    const short3 = short2.replace(/교육대/g, "교대");
    const base = short2.replace(/\s*\([^)]*\)\s*$/, "").trim();
    const camp = String(u.campus || "본교").trim();
    const variants = Array.from(new Set([full, short1, short2, short3, base].filter(Boolean)));
    for (const v of variants) {
      map.set(`${v}|${camp}`, u.id);
      if (camp === "본교") {
        map.set(`${v}|`, u.id);
        map.set(v, u.id);
      } else {
        const k = `${v} ${camp}`.trim();
        if (!map.has(k)) map.set(k, u.id);
        if (!map.has(v)) map.set(v, u.id);
      }
    }
  }
  cachedUnivSource = universities;
  cachedUnivNameIdMap = map;
  return map;
}

export function resolveLampUnivId(uName, campus, uidMap) {
  if (!uidMap || uidMap.size === 0) return "";
  const camp = String(campus || "").trim();
  const baseName = String(uName || "").trim();
  return (
    uidMap.get(`${baseName}|${camp}`) ||
    (camp ? uidMap.get(`${baseName} ${camp}`) : "") ||
    uidMap.get(`${baseName}|본교`) ||
    uidMap.get(baseName) ||
    ""
  );
}

function getLampKindEntries(D, lampKind, universities) {
  let cache = LAMP_INDEX_CACHE.get(D);
  if (!cache) {
    cache = { byKind: [null, null, null] };
    LAMP_INDEX_CACHE.set(D, cache);
  }
  if (cache.byKind[lampKind]) return cache.byKind[lampKind];

  const uidMap = buildUnivIdMap(universities);
  const list = [];
  for (let i = 0; i < D.row.length; i++) {
    const r = D.row[i];
    if (r[1] !== lampKind) continue;
    const u = D.univ[r[0]];
    const uName = u[0];
    const campus = r[9] || "";
    const univDisplay = campus ? `${uName} ${campus}` : uName;
    const trackName = D.track[r[2]][0];
    const gun = r[1] === 2 && r[10] ? ` ${r[10]}` : "";
    const uid = resolveLampUnivId(uName, campus, uidMap);
    const blob = expandTargetSearchBlob(
      `${uName} ${campus} ${u[1]} ${r[3]} ${trackName}${gun}`,
      uid
    );
    list.push({
      rowIdx: i,
      key: `lamp|${getRowGoalKey(r)}`,
      r,
      uid,
      uName,
      univDisplay,
      region: u[1],
      trackName,
      blob,
    });
  }
  cache.byKind[lampKind] = list;
  return list;
}

function normalizeNonsulRegion(region) {
  const s = String(region || "").trim();
  return REGION_ALIAS_NONSUL[s] || s;
}

function getNonsulKey(nr) {
  return `nonsul|${nr.univId || nr.univName}|${nr.dept}|${nr.admissionName}`;
}

function fmt9(v) {
  return Number(v).toFixed(2);
}

function fmtPct(v) {
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function fmtDualCut(v9) {
  if (v9 == null || !Number.isFinite(Number(v9)) || Number(v9) <= 0) return "요강 확인";
  const n = Number(v9);
  return `5등급제 ${to5(n).toFixed(2)} (9등급제 ${fmt9(n)})`;
}

function fmtShortMin(r, D) {
  const i = r[8];
  if (i === -3) return "수능 선발";
  if (i === -1) return "최저 없음";
  if (i < 0) return "요강 확인";
  const txt = String(D.min[i]?.[0] || "").trim();
  if (!txt || txt.startsWith("이 학과는 확인 필요")) return "요강 확인";
  return txt.length > 18 ? `${txt.slice(0, 17)}…` : txt;
}

function fmtFullMin(r, D) {
  const i = r[8];
  if (i === -3) return "정시는 수능으로 뽑습니다.";
  if (i === -1) return "2028 자료집 기준 수능최저 없음";
  if (i < 0) return "요강 확인";
  return String(D.min[i]?.[0] || "요강 확인");
}

function fmtSigned(d, isPct) {
  if (d == null || !Number.isFinite(d)) return "";
  const abs = isPct ? Math.abs(d).toFixed(1) : Math.abs(d).toFixed(2);
  if (d > 0) return `+${abs}`;
  if (d < 0) return `-${abs}`;
  return isPct ? "0.0" : "0.00";
}

function getCurrentScoreInput() {
  return {
    g5: getEffectiveG5(),
    pct: store.pct,
    taken: store.taken,
    quals: store.quals,
    sn: getValidSnFromStore(),
  };
}

function renderSpacerHtml(count) {
  if (count <= 0) return "";
  let rem = count;
  let out = "";
  for (const p of SPACER_POWERS) {
    while (rem >= p) {
      out += `<div class="lt-sp lt-sp-${p}" aria-hidden="true"></div>`;
      rem -= p;
    }
  }
  return out;
}

function computeFilteredItems(data) {
  const kindId = store.findKind || "gyogwa";
  const tokens = tokenizeQuery(store.findQuery || "");
  const regSet = store.findRegions;
  const s = getCurrentScoreInput();

  if (kindId === "nonsul") {
    const rawRows = Array.isArray(data?.nonsulRows) ? data.nonsulRows : [];
    const blobs = getOrBuildRowSearchIndex(rawRows);
    const items = [];
    for (let i = 0; i < rawRows.length; i++) {
      const nr = rawRows[i];
      const normReg = normalizeNonsulRegion(nr.region);
      if (regSet.size > 0 && !regSet.has(normReg) && !regSet.has(nr.region)) continue;
      if (tokens.length > 0 && !matchIndexedBlob(blobs[i], tokens)) continue;
      items.push({
        kind: "nonsul",
        key: getNonsulKey(nr),
        nr,
        univDisplay: nr.campus && nr.campus !== "본교" ? `${nr.univName} ${nr.campus}` : nr.univName,
        region: normReg,
      });
    }
    const dir = store.findSortDir === "desc" ? -1 : 1;
    const sk = store.findSortKey === "gap" ? "comp" : store.findSortKey || "comp";
    items.sort((a, b) => {
      if (sk === "univ") {
        return dir * `${a.univDisplay} ${a.nr.dept}`.localeCompare(`${b.univDisplay} ${b.nr.dept}`, "ko");
      }
      if (sk === "track") {
        return dir * String(a.nr.admissionName || "").localeCompare(String(b.nr.admissionName || ""), "ko");
      }
      if (sk === "cut") {
        const av = a.nr.cut70 != null ? Number(a.nr.cut70) : 999;
        const bv = b.nr.cut70 != null ? Number(b.nr.cut70) : 999;
        return dir * (av - bv);
      }
      if (sk === "quota") {
        const av = a.nr.quota != null ? Number(a.nr.quota) : -1;
        const bv = b.nr.quota != null ? Number(b.nr.quota) : -1;
        return dir * (av - bv);
      }
      const ac = a.nr.competitionRate != null ? Number(a.nr.competitionRate) : 9999;
      const bc = b.nr.competitionRate != null ? Number(b.nr.competitionRate) : 9999;
      return dir * (ac - bc) || a.univDisplay.localeCompare(b.univDisplay, "ko");
    });
    return { kindId, items, s };
  }

  const D = data?.lampTree;
  if (!D) return { kindId, items: [], s };
  const tab = KIND_TABS.find((t) => t.id === kindId) || KIND_TABS[0];
  const entries = getLampKindEntries(D, tab.lampKind, data?.universities);
  const items = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (regSet.size > 0 && !regSet.has(e.region)) continue;
    if (tokens.length > 0 && !matchIndexedBlob(e.blob, tokens)) continue;
    const gInfo = gap(e.r, s);
    items.push({
      kind: "lamp",
      key: e.key,
      entry: e,
      r: e.r,
      gInfo,
    });
  }

  const isJeongsi = tab.lampKind === 2;
  const hasScore = isJeongsi ? s.pct != null : s.g5 != null;
  const sk = store.findSortKey || "gap";
  const dir = store.findSortDir === "desc" ? -1 : 1;

  items.sort((a, b) => {
    if (sk === "univ") {
      return dir * `${a.entry.univDisplay} ${a.r[3]}`.localeCompare(`${b.entry.univDisplay} ${b.r[3]}`, "ko");
    }
    if (sk === "track") {
      return dir * a.entry.trackName.localeCompare(b.entry.trackName, "ko");
    }
    if (sk === "cut") {
      const av = isJeongsi ? -a.r[6] : a.r[6];
      const bv = isJeongsi ? -b.r[6] : b.r[6];
      return dir * (av - bv);
    }
    if (sk === "min") {
      const am = fmtShortMin(a.r, D);
      const bm = fmtShortMin(b.r, D);
      return dir * am.localeCompare(bm, "ko");
    }
    if (sk === "quota") {
      const av = a.r[4] || 0;
      const bv = b.r[4] || 0;
      return dir * (av - bv);
    }
    // 기본: 내 성적과의 차이 절댓값이 0에 가까운 것부터
    if (hasScore) {
      const ad = a.gInfo.d != null ? Math.abs(a.gInfo.d) : 9999;
      const bd = b.gInfo.d != null ? Math.abs(b.gInfo.d) : 9999;
      if (ad !== bd) return dir * (ad - bd);
      // 동률이면 작년 선 안쪽(+) 우선
      const asgn = a.gInfo.d != null ? a.gInfo.d : -9999;
      const bsgn = b.gInfo.d != null ? b.gInfo.d : -9999;
      if (asgn !== bsgn) return bsgn - asgn;
    }
    const ac = isJeongsi ? -a.r[6] : a.r[6];
    const bc = isJeongsi ? -b.r[6] : b.r[6];
    return dir * (ac - bc);
  });

  return { kindId, items, s };
}

function renderDesktopRowHtml(item, selectedKey, D) {
  const sel = item.key === selectedKey;
  if (item.kind === "nonsul") {
    const nr = item.nr;
    const cutText = nr.cut70 != null ? fmtDualCut(nr.cut70) : "요강 확인";
    const compText = nr.competitionRate != null ? `${Number(nr.competitionRate).toFixed(2)}:1` : "요강 확인";
    const quotaText = nr.quota != null ? `${nr.quota}명` : "요강 확인";
    return `
      <button
        type="button"
        class="v2-find-row${sel ? " is-selected" : ""}"
        data-v2-find-select="${escapeHtml(item.key)}"
        aria-pressed="${sel ? "true" : "false"}"
      >
        <span class="v2-fc-univ" title="${escapeHtml(`${item.univDisplay} ${nr.dept}`)}">
          <strong class="v2-fc-u">${escapeHtml(item.univDisplay)}</strong>
          <span class="v2-fc-d">${escapeHtml(nr.dept)}</span>
        </span>
        <span class="v2-fc-track" title="${escapeHtml(nr.admissionName || "")}">${escapeHtml(nr.admissionName || "논술")}</span>
        <span class="v2-fc-cut" title="${escapeHtml(cutText)}">${escapeHtml(cutText)}</span>
        <span class="v2-fc-gap"><span class="v2-gap-chip is-q">${escapeHtml(compText)}</span></span>
        <span class="v2-fc-min">요강 확인</span>
        <span class="v2-fc-quota">${escapeHtml(quotaText)}</span>
      </button>`;
  }

  const r = item.r;
  const gInfo = item.gInfo;
  const isJeongsi = r[1] === 2;
  const cutText = isJeongsi
    ? `백분위 ${fmtPct(r[6])}`
    : `5등급제 ${gInfo.cut5.toFixed(2)} (9등급제 ${fmt9(r[6])})`;
  const diffStr = fmtSigned(gInfo.d, isJeongsi);
  const gapLabel = diffStr ? `${gInfo.word} ${diffStr}` : gInfo.word;
  const stCls = gInfo.st === "on" ? "is-on" : gInfo.st === "near" ? "is-near" : gInfo.st === "off" ? "is-off" : "is-q";
  const rowTone = gInfo.st === "on" ? " is-row-on" : gInfo.st === "near" ? " is-row-near" : "";
  const trackLabel = isJeongsi && r[10] ? `${item.entry.trackName} · ${r[10]}` : item.entry.trackName;
  const shortMin = fmtShortMin(r, D);
  const fullMin = fmtFullMin(r, D);
  const quotaText = r[4] ? `${r[4]}명` : "요강 확인";

  return `
    <button
      type="button"
      class="v2-find-row${rowTone}${sel ? " is-selected" : ""}"
      data-v2-find-select="${escapeHtml(item.key)}"
      data-find-row-idx="${item.entry.rowIdx}"
      data-find-st="${escapeHtml(gInfo.st)}"
      aria-pressed="${sel ? "true" : "false"}"
    >
      <span class="v2-fc-univ" title="${escapeHtml(`${item.entry.univDisplay} ${r[3]}`)}">
        <strong class="v2-fc-u">${escapeHtml(item.entry.univDisplay)}</strong>
        <span class="v2-fc-d">${escapeHtml(r[3])}</span>
      </span>
      <span class="v2-fc-track" title="${escapeHtml(trackLabel)}">${escapeHtml(trackLabel)}</span>
      <span class="v2-fc-cut" title="${escapeHtml(cutText)}">${escapeHtml(cutText)}</span>
      <span class="v2-fc-gap"><span class="v2-gap-chip ${stCls}">${escapeHtml(gapLabel)}</span></span>
      <span class="v2-fc-min" title="${escapeHtml(fullMin)}">${escapeHtml(shortMin)}</span>
      <span class="v2-fc-quota">${escapeHtml(quotaText)}</span>
    </button>`;
}

function renderMobileCardHtml(item, selectedKey, D) {
  const sel = item.key === selectedKey;
  if (item.kind === "nonsul") {
    const nr = item.nr;
    const cutText = nr.cut70 != null ? fmtDualCut(nr.cut70) : "요강 확인";
    const compText = nr.competitionRate != null ? `경쟁률 ${Number(nr.competitionRate).toFixed(1)}:1` : "요강 확인";
    return `
      <button
        type="button"
        class="v2-find-mcard${sel ? " is-selected" : ""}"
        data-v2-find-select="${escapeHtml(item.key)}"
        aria-pressed="${sel ? "true" : "false"}"
      >
        <span class="v2-find-mc-line1">
          <strong class="v2-find-mc-title">${escapeHtml(item.univDisplay)} ${escapeHtml(nr.dept)}</strong>
          <span class="v2-gap-chip is-q">${escapeHtml(compText)}</span>
        </span>
        <span class="v2-find-mc-line2">
          <span>${escapeHtml(nr.admissionName || "논술")}</span>
          <span>· ${escapeHtml(cutText)}</span>
        </span>
      </button>`;
  }

  const r = item.r;
  const gInfo = item.gInfo;
  const isJeongsi = r[1] === 2;
  const cutText = isJeongsi
    ? `백분위 ${fmtPct(r[6])}`
    : `5등급제 ${gInfo.cut5.toFixed(2)} (9등급제 ${fmt9(r[6])})`;
  const diffStr = fmtSigned(gInfo.d, isJeongsi);
  const gapLabel = diffStr ? `${gInfo.word} ${diffStr}` : gInfo.word;
  const stCls = gInfo.st === "on" ? "is-on" : gInfo.st === "near" ? "is-near" : gInfo.st === "off" ? "is-off" : "is-q";
  const shortMin = fmtShortMin(r, D);
  const trackLabel = isJeongsi && r[10] ? `${item.entry.trackName} ${r[10]}` : item.entry.trackName;

  return `
    <button
      type="button"
      class="v2-find-mcard${sel ? " is-selected" : ""}"
      data-v2-find-select="${escapeHtml(item.key)}"
      data-find-row-idx="${item.entry.rowIdx}"
      aria-pressed="${sel ? "true" : "false"}"
    >
      <span class="v2-find-mc-line1">
        <strong class="v2-find-mc-title">${escapeHtml(item.entry.univDisplay)} ${escapeHtml(r[3])}</strong>
        <span class="v2-gap-chip ${stCls}">${escapeHtml(gapLabel)}</span>
      </span>
      <span class="v2-find-mc-line2">
        <span>${escapeHtml(trackLabel)}</span>
        <span>· ${escapeHtml(cutText)}</span>
        <span>· ${escapeHtml(shortMin)}</span>
      </span>
    </button>`;
}

function parseMockGradesFor2027() {
  const p = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 9 ? n : null;
  };
  const sn = store.snInputs || {};
  return {
    kor: p(sn.kor),
    math: p(sn.math),
    eng: p(sn.eng),
    inq1: p(sn.soc),
    inq2: p(sn.sci),
    hist: p(sn.hist),
  };
}

export function findMultiYearHistoryForItem(item, data) {
  if (!item) return null;
  if (item.kind === "nonsul") {
    const pool =
      Array.isArray(data?.susi) && data.susi.length > 0
        ? data.susi
        : Array.isArray(data?.nonsulRows)
          ? data.nonsulRows
          : [];
    if (pool.length === 0) return null;
    const h = collectMultiYearHistory(item.nr, pool);
    return h.rows.length > 0 ? h : null;
  }
  const r = item.r;
  const isJeongsi = r[1] === 2;
  const pool = isJeongsi ? data?.jeongsi : data?.susi;
  if (!Array.isArray(pool) || pool.length === 0) return null;
  const uid = item.entry.uid;
  const admType = r[1] === 0 ? "교과" : r[1] === 1 ? "학종" : "";
  const trackName = item.entry.trackName;
  const normShort = (s) =>
    String(s || "")
      .replace(/여자대학교/g, "여대")
      .replace(/대학교/g, "대")
      .trim();
  const uShort = normShort(item.entry.uName);

  const isSameUniv = (x) =>
    (uid && x.univId === uid) ||
    (!uid && normShort(x.univName).startsWith(uShort));

  // 전형 이름이 표기만 다른 줄은 2026 70%선이 표와 같을 때만 같은 전형으로 본다(다른 전형 숫자 금지)
  const tol = isJeongsi ? 0.51 : 0.011;
  const sameCut = (x) =>
    Number(x.year) === 2026 &&
    x.cut70 != null &&
    [r[6], r[12]].some((v) => v && Math.abs(v - x.cut70) <= tol);
  const cands = pool.filter(
    (x) =>
      x && isSameUniv(x) && x.dept === r[3] && (isJeongsi || x.admissionType === admType) && sameCut(x)
  );
  const match = cands.find((x) => x.admissionName === trackName) || (cands.length === 1 ? cands[0] : null);
  if (!match) return null;
  const h = collectMultiYearHistory(match, pool);
  h.rows = h.rows.filter((x) => Number(x.year) !== 2026 || x === match);
  return h.rows.length > 0 ? h : null;
}

function renderThreeYearTableSection(history, isJeongsi) {
  if (!history || !Array.isArray(history.rows) || history.rows.length === 0) return "";
  const allowedYears = new Set([2026, 2025, 2024]);
  const byYear = new Map();
  for (const hr of history.rows) {
    const y = Number(hr?.year);
    if (!allowedYears.has(y)) continue;
    if (hr.cut70 == null && hr.cut50 == null) continue;
    if (!byYear.has(y)) byYear.set(y, hr);
  }
  const yearRows = [2026, 2025, 2024].map((y) => byYear.get(y)).filter(Boolean);
  if (yearRows.length < 2) return ""; // 2026 한 해뿐이면 위 '작년 70%선'과 같은 말이라 접는다

  const yearsLabel = yearRows.map((hr) => `${hr.year}`).join("·");
  const fmtVal = (v) => {
    if (v == null || !Number.isFinite(Number(v))) return "요강 확인";
    return isJeongsi ? `백분위 ${fmtPct(v)}` : fmtDualCut(v);
  };

  return `
    <details class="v2-detail-fold" data-v2-find-years="true" open>
      <summary class="v2-detail-fold-sum">지난 선 (${escapeHtml(yearsLabel)}학년도)</summary>
      <div class="v2-detail-fold-body">
        <div class="v2-year-table-wrap">
          <table class="v2-year-table">
            <thead>
              <tr>
                <th scope="col">학년도</th>
                <th scope="col">70%선</th>
                <th scope="col">50%선</th>
              </tr>
            </thead>
            <tbody>
              ${yearRows
                .map(
                  (hr) => `
                <tr>
                  <td class="v2-yt-year">${escapeHtml(String(hr.year))}학년도</td>
                  <td>${escapeHtml(fmtVal(hr.cut70))}</td>
                  <td>${escapeHtml(fmtVal(hr.cut50))}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
        <p class="v2-card-sub">${escapeHtml(history.note)}</p>
      </div>
    </details>`;
}

const CSAT_BADGE_TONE = {
  met: "is-on",
  not_applicable: "is-on",
  not_met: "is-off",
  manual_check: "is-q",
  need_input: "is-near",
  unknown: "is-q",
};

export function renderOfficial2027FoldSection(uid, dept, univDisplay, data) {
  if (!uid || !dept) return "";
  const majorId = `${uid}||${dept}`;
  const off = getOfficial2027ForMajor(majorId, data);
  if (!off || off.status === "not_covered") {
    return `
      <details class="v2-detail-fold" data-v2-find-req2027="true">
        <summary class="v2-detail-fold-sum">2027 지원 요건 (요강 확인)</summary>
        <div class="v2-detail-fold-body">
          <p class="v2-card-sub">이 학과의 2027 공식 전형 요건이 수록되지 않았습니다. 대학 입학처 최신 모집요강을 확인하세요.</p>
        </div>
      </details>`;
  }
  if (off.status === "chunk_pending") {
    return `
      <details class="v2-detail-fold" data-v2-find-req2027="true">
        <summary class="v2-detail-fold-sum">2027 지원 요건 (${off.totalCount}개 전형 · 불러오는 중)</summary>
        <div class="v2-detail-fold-body">
          <p class="v2-card-sub">2027 모집요강 원문 자료를 불러오고 있습니다…</p>
        </div>
      </details>`;
  }

  const csatGrades = parseMockGradesFor2027();
  const hasAnyRec = off.items.some((it) => it.requiresRecommendation);
  const firstRecItem = off.items.find((it) => it.requiresRecommendation);
  const recEval = hasAnyRec
    ? evaluateRecommendationClause(store.findRecChoice, {
        univName: univDisplay,
        trackName: firstRecItem?.key?.trackId || "추천형",
        recommendationLimit: firstRecItem?.recommendationLimit || "",
      })
    : null;

  const tracksHtml = off.items
    .map((it) => {
      const seasonLabel = it.key.season === "jeongsi" ? `정시${it.key.group ? ` ${it.key.group}군` : ""}` : "수시";
      const csatEval = evaluateCsatMinimum2027(it.facts.csatMinimum, csatGrades);
      const csatTone = CSAT_BADGE_TONE[csatEval.status] || "is-q";

      const factRowsHtml = FACT_NAMES_2027.map((fn) => {
        const fact = it.facts[fn];
        if (!fact) return "";
        const lines = Array.isArray(fact.summaryLines) ? fact.summaryLines : [];
        const srcList = Array.isArray(fact.sources) ? fact.sources : [];
        const locParts = [];
        for (const sr of srcList) {
          if (sr.locatorText && !locParts.includes(sr.locatorText)) locParts.push(sr.locatorText);
        }
        const firstSrc = srcList[0];
        const srcLink =
          firstSrc?.officialUrl
            ? renderSafeExternalLink(firstSrc.officialUrl, `${firstSrc.title || "요강 원문"} ↗`, {
                className: "v2-req-src-link",
              })
            : firstSrc?.title
              ? escapeHtml(firstSrc.title)
              : "";
        return `
          <div class="v2-req-fact-row">
            <dt>${escapeHtml(fact.label)}</dt>
            <dd>
              ${lines.map((l) => `<p class="v2-req-fact-line">${escapeHtml(l)}</p>`).join("")}
              ${
                locParts.length > 0 || srcLink
                  ? `<p class="v2-req-fact-src">${
                      locParts.length > 0 ? `<span>${escapeHtml(locParts.join(" · "))}</span>` : ""
                    }${locParts.length > 0 && srcLink ? " · " : ""}${srcLink}</p>`
                  : ""
              }
            </dd>
          </div>`;
      }).join("");

      const primarySrc = it.primarySource;
      const primarySrcHtml = primarySrc
        ? `<p class="v2-req-primary-src">출처: ${escapeHtml(primarySrc.publisher || "")}${
            primarySrc.publisher && primarySrc.title ? " · " : ""
          }${
            primarySrc.officialUrl
              ? renderSafeExternalLink(primarySrc.officialUrl, `${primarySrc.title || "2027 모집요강"} ↗`, {
                  className: "v2-req-src-link",
                })
              : escapeHtml(primarySrc.title || "대학 입학처")
          }</p>`
        : "";

      return `
        <article class="v2-req2027-card" data-req2027-track="${escapeHtml(it.key.trackId)}">
          <div class="v2-req2027-head">
            <strong>${escapeHtml(it.key.trackId)}</strong>
            <span class="v2-req2027-meta">${escapeHtml(seasonLabel)} · ${escapeHtml(it.catalogStatusMeta.badge)}</span>
          </div>
          <div class="v2-req2027-csat" data-csat-status="${escapeHtml(csatEval.status)}">
            <span class="v2-sw-badge ${csatTone}">내 모의 최저 · ${escapeHtml(csatEval.label)}</span>
            <span class="v2-req2027-csat-detail">${escapeHtml(csatEval.detail || csatEval.reason || "")}</span>
          </div>
          <dl class="v2-req-fact-dl">${factRowsHtml}</dl>
          ${primarySrcHtml}
        </article>`;
    })
    .join("");

  const recCheckHtml = recEval
    ? `
      <div class="v2-rec-check" aria-label="학교장 추천 조항 확인">
        <div class="v2-rec-check-row">
          <span class="v2-rec-check-label">학교장 추천 가능 여부</span>
          <div class="lt-chip-row">
            ${[
              ["yes", "가능"],
              ["no", "불가"],
              ["unknown", "모름"],
            ]
              .map(
                ([val, lbl]) => `
              <button type="button" class="lt-chip${store.findRecChoice === val ? " is-active" : ""}" data-v2-find-rec="${val}" aria-pressed="${store.findRecChoice === val ? "true" : "false"}">${lbl}</button>`
              )
              .join("")}
          </div>
        </div>
        <p class="v2-card-sub"><strong>${escapeHtml(recEval.badge)}:</strong> ${escapeHtml(recEval.message)}</p>
      </div>`
    : "";

  return `
    <details class="v2-detail-fold" data-v2-find-req2027="true">
      <summary class="v2-detail-fold-sum">2027 지원 요건 (${off.totalCount}개 전형 · 내 모의 최저)</summary>
      <div class="v2-detail-fold-body">
        <p class="v2-card-sub">${escapeHtml(NO_AUTO_LINK_POLICY)}</p>
        ${recCheckHtml}
        <div class="v2-req2027-list">${tracksHtml}</div>
      </div>
    </details>`;
}

export function renderHolisticReviewFoldSection(uid, data) {
  if (!uid) return "";
  const holistic = findHolisticReviewByUnivId(data?.holisticReview, uid);
  if (!holistic) return "";

  const srcHtml =
    holistic.sourceLinkStatus === "reverify_needed"
      ? `<p class="v2-card-sub">${escapeHtml(holistic.sourceLinkNote || "대학 입학처에서 최신 평가요소를 확인하세요.")}${
          holistic.admissionPortalUrl
            ? ` · ${renderSafeExternalLink(holistic.admissionPortalUrl, "입학처 바로가기 ↗", { className: "v2-req-src-link" })}`
            : ""
        }</p>`
      : holistic.sourceUrl
        ? `<p class="v2-card-sub">출처: ${renderSafeExternalLink(holistic.sourceUrl, `${holistic.univLabel} 공식 안내 ↗`, { className: "v2-req-src-link" })}</p>`
        : "";

  return `
    <details class="v2-detail-fold" data-v2-find-holistic="true">
      <summary class="v2-detail-fold-sum">학종에서 보는 것 (${escapeHtml(holistic.univLabel)} · ${holistic.trackCount}개 전형)</summary>
      <div class="v2-detail-fold-body">
        ${!holistic.hasNumericRatio ? `<p class="v2-card-sub">평가 비율을 공개하지 않은 전형은 비율 칸을 비워 두었습니다.</p>` : ""}
        <div class="v2-year-table-wrap">
          <table class="v2-year-table v2-holistic-table">
            <thead>
              <tr>
                <th scope="col">전형</th>
                <th scope="col">평가 요소</th>
                <th scope="col">비율</th>
              </tr>
            </thead>
            <tbody>
              ${holistic.tracks
                .map((t) =>
                  t.elements
                    .map(
                      (el, eIdx) => `
                  <tr>
                    ${eIdx === 0 ? `<td rowspan="${t.elements.length}" class="v2-ht-track">${escapeHtml(t.trackName)}</td>` : ""}
                    <td>${escapeHtml(el.element)}</td>
                    <td class="v2-ht-ratio">${el.ratio !== null ? escapeHtml(el.ratioText) : ""}</td>
                  </tr>`
                    )
                    .join("")
                )
                .join("")}
            </tbody>
          </table>
        </div>
        ${holistic.note ? `<p class="v2-card-sub">${escapeHtml(holistic.note)}</p>` : ""}
        ${srcHtml}
      </div>
    </details>`;
}

export function renderDetailBodyHtml(item, s, data, isMobileSheet) {
  if (!item) {
    return `
      <div class="v2-detail-empty">
        <p>왼쪽 표에서 대학·학과를 고르면 전구 4개와 작년 70%·50%선, 권장과목, 수능최저 원문이 여기에 표시됩니다.</p>
      </div>`;
  }

  const closeBtn = isMobileSheet
    ? `<button type="button" class="lt-action-btn" data-v2-find-close-sheet="true">닫기</button>`
    : "";

  if (item.kind === "nonsul") {
    const nr = item.nr;
    const inConsult = store.consults.some((c) => c.key === item.key);
    const consultFull = !inConsult && store.consults.length >= 6;
    const compText = nr.competitionRate != null ? `${Number(nr.competitionRate).toFixed(2)}:1` : "요강 확인";
    const quotaText = nr.quota != null ? `${nr.quota}명` : "요강 확인";
    const cut70 = nr.cut70 != null ? fmtDualCut(nr.cut70) : "요강 확인";
    const cut50 = nr.cut50 != null ? fmtDualCut(nr.cut50) : "요강 확인";
    const history = findMultiYearHistoryForItem(item, data);
    const threeYearHtml = renderThreeYearTableSection(history, false);
    const req2027Html = renderOfficial2027FoldSection(nr.univId, nr.dept, item.univDisplay, data);

    return `
      <div class="v2-detail-card">
        <div class="v2-detail-head">
          <div>
            <p class="v2-detail-meta">${escapeHtml(item.region)} · 논술 · 모집 ${escapeHtml(quotaText)}</p>
            <h2 class="v2-detail-title">${escapeHtml(item.univDisplay)} ${escapeHtml(nr.dept)}</h2>
            <p class="v2-detail-track">${escapeHtml(nr.admissionName || "논술전형")}</p>
          </div>
          ${closeBtn}
        </div>

        <div class="v2-detail-actions">
          <button
            type="button"
            class="lt-action-btn${inConsult ? " is-active" : " lt-action-btn--save"}"
            data-v2-find-consult="${escapeHtml(item.key)}"
            ${consultFull ? "disabled" : ""}
          >${inConsult ? "상담에서 빼기" : consultFull ? "상담 6곳 가득 참" : "상담에 담기"}</button>
        </div>

        <p class="v2-detail-notice">논술은 시험으로 뽑습니다. 경쟁률은 2026학년도입니다.</p>

        <dl class="v2-detail-dl">
          <div><dt>2026 경쟁률</dt><dd><strong>${escapeHtml(compText)}</strong></dd></div>
          <div><dt>작년 70%선</dt><dd>${escapeHtml(cut70)}</dd></div>
          <div><dt>작년 50%선</dt><dd>${escapeHtml(cut50)}</dd></div>
          <div><dt>모집인원</dt><dd>${escapeHtml(quotaText)}</dd></div>
          <div><dt>출처</dt><dd>${escapeHtml(nr.source || "요강 확인")}</dd></div>
          ${nr.note ? `<div><dt>안내</dt><dd>${escapeHtml(nr.note)}</dd></div>` : ""}
        </dl>

        ${threeYearHtml}
        ${req2027Html}
      </div>`;
  }

  const D = data?.lampTree;
  const r = item.r;
  const gInfo = item.gInfo;
  const isJeongsi = r[1] === 2;
  const isJonghap = r[1] === 1;
  const hasScore = isJeongsi ? s.pct != null : s.g5 != null;
  const L = hasScore ? lampRow(r, s, D) : lampRow(r, { ...s, g5: 5, pct: 0 }, D);
  const gSt = hasScore ? L.g : "?";
  const overallSt = hasScore ? L.st : "?";
  const adviceText = hasScore
    ? advice(L, s, D)
    : isJeongsi
      ? "내 성적에서 정시 백분위를 넣으면 수능 전구가 켜집니다."
      : "내 성적에서 내신 등급을 넣으면 네 전구가 켜집니다.";

  const gWhy = !hasScore
    ? isJeongsi
      ? "백분위 미입력 — 내 성적에서 백분위를 넣으세요."
      : "내신 미입력 — 내 성적에서 내신 등급을 넣으세요."
    : isJeongsi
      ? gSt === "?" && r[12]
        ? `두 자료 70%선(백분위 ${fmtPct(r[6])} / ${fmtPct(r[12])}) 결과가 달라 입학처 확인 필요`
        : `작년 70%선 백분위 ${fmtPct(r[6])} 기준 (내 백분위 ${fmtPct(s.pct)})`
      : gSt === "?" && r[12]
        ? `두 자료 70%선(${fmtDualCut(r[6])} / ${fmtDualCut(r[12])}) 결과가 달라 입학처 확인 필요`
        : `작년 70%선 ${fmtDualCut(r[6])} 기준 (내 내신 5등급제 ${s.g5.toFixed(2)}, 9등급제 약 ${to9(s.g5).toFixed(2)})`;

  const goalKey = getRowGoalKey(r);
  const inGoal = store.goals.some((g) => g.key === goalKey);
  const goalFull = !inGoal && store.goals.length >= 3;
  const inConsult = store.consults.some((c) => c.key === item.key);
  const consultFull = !inConsult && store.consults.length >= 6;

  const trackLabel = isJeongsi && r[10] ? `${item.entry.trackName} · ${r[10]}` : item.entry.trackName;
  const quotaText = r[4] ? `${r[4]}명` : "요강 확인";
  const cut70 = isJeongsi ? `백분위 ${fmtPct(r[6])}` : fmtDualCut(r[6]);
  const cut50 = r[5] ? (isJeongsi ? `백분위 ${fmtPct(r[5])}` : fmtDualCut(r[5])) : "요강 확인";
  const altCut70 = r[12] ? (isJeongsi ? `백분위 ${fmtPct(r[12])}` : fmtDualCut(r[12])) : "";
  const srcName = D.src[r[13]] || "요강 확인";
  const diffStr = fmtSigned(gInfo.d, isJeongsi);
  const gapSummary = diffStr ? `${gInfo.word} (${diffStr})` : gInfo.word;

  const rule = r[7] >= 0 ? D.rule[r[7]] : null;
  const coreNames = rule && rule[0].length > 0 ? rule[0].map((id) => D.subj[id]).join(", ") : "";
  const recNames = rule && rule[1].length > 0 ? rule[1].map((id) => D.subj[id]).join(", ") : "";
  const t1 = rule?.[6] || "";
  const t2 = rule?.[7] || "";
  const minRaw = fmtFullMin(r, D);
  const history = findMultiYearHistoryForItem(item, data);
  const threeYearHtml = renderThreeYearTableSection(history, isJeongsi);
  const req2027Html = renderOfficial2027FoldSection(item.entry.uid, r[3], item.entry.univDisplay, data);
  const holisticHtml = isJonghap ? renderHolisticReviewFoldSection(item.entry.uid, data) : "";

  const switches = [
    { label: isJeongsi ? "수능" : "내신", st: gSt, why: gWhy },
    { label: "과목", st: L.sub.st, why: L.sub.why },
    { label: "최저", st: L.mn.st, why: L.mn.why },
    { label: "자격", st: L.q.st, why: L.q.why },
  ];

  return `
    <div class="v2-detail-card">
      <div class="v2-detail-head">
        <div>
          <p class="v2-detail-meta">${escapeHtml(item.entry.region)} · 모집 ${escapeHtml(quotaText)}</p>
          <h2 class="v2-detail-title">${escapeHtml(item.entry.univDisplay)} ${escapeHtml(r[3])}</h2>
          <p class="v2-detail-track">${escapeHtml(trackLabel)}</p>
        </div>
        ${closeBtn}
      </div>

      <div class="v2-detail-actions">
        <button
          type="button"
          class="lt-action-btn${inGoal ? " is-active" : ""}"
          data-v2-find-goal="${escapeHtml(item.key)}"
          ${goalFull ? "disabled" : ""}
        >${inGoal ? "목표에서 빼기" : goalFull ? "목표 3곳 가득 참" : "목표로 담기"}</button>
        <button
          type="button"
          class="lt-action-btn${inConsult ? " is-active" : " lt-action-btn--save"}"
          data-v2-find-consult="${escapeHtml(item.key)}"
          ${consultFull ? "disabled" : ""}
        >${inConsult ? "상담에서 빼기" : consultFull ? "상담 6곳 가득 참" : "상담에 담기"}</button>
        <button
          type="button"
          class="lt-action-btn"
          data-v2-find-to-tree="${escapeHtml(item.key)}"
        >테크트리에서 보기</button>
      </div>

      <div class="v2-detail-advice is-${overallSt === "?" ? "q" : overallSt}">
        <p>${escapeHtml(adviceText)}</p>
      </div>

      <div class="v2-detail-switches" aria-label="전구 4개 상태">
        ${switches
          .map(
            (sw) => `
          <div class="v2-sw-row">
            <span class="v2-sw-badge is-${sw.st === "?" ? "q" : sw.st}">${escapeHtml(sw.label)} · ${escapeHtml(SWITCH_TEXT[sw.st] || "확인")}</span>
            <span class="v2-sw-why">${escapeHtml(sw.why)}</span>
          </div>`
          )
          .join("")}
      </div>

      <dl class="v2-detail-dl">
        <div><dt>작년 70%선</dt><dd><strong>${escapeHtml(cut70)}</strong></dd></div>
        <div><dt>내 성적과 차이</dt><dd>${escapeHtml(gapSummary)}</dd></div>
        <div><dt>작년 50%선</dt><dd>${escapeHtml(cut50)}</dd></div>
        ${
          altCut70
            ? `<div><dt>다른 자료 70%선</dt><dd>${escapeHtml(altCut70)} (두 자료 다름 · 입학처 확인)</dd></div>`
            : ""
        }
        <div><dt>출처</dt><dd>${escapeHtml(srcName)}</dd></div>
      </dl>

      <div class="v2-detail-sec">
        <h3>핵심·권장 과목 원문</h3>
        ${
          rule
            ? `
          ${coreNames ? `<p><strong>핵심:</strong> ${escapeHtml(coreNames)}</p>` : ""}
          ${recNames ? `<p><strong>권장:</strong> ${escapeHtml(recNames)}</p>` : ""}
          ${t1 ? `<p class="v2-card-sub">${escapeHtml(t1)}</p>` : ""}
          ${t2 ? `<p class="v2-card-sub">${escapeHtml(t2)}</p>` : ""}
          ${!coreNames && !recNames && !t1 && !t2 ? `<p class="v2-card-sub">지정 과목 없음</p>` : ""}
        `
            : `<p class="v2-card-sub">${escapeHtml(L.sub.why)}</p>`
        }
        ${r[11] === 1 ? `<p class="v2-card-sub">※ 단과대(공과대학) 묶음 기준을 학과에 적용했습니다.</p>` : ""}
      </div>

      <div class="v2-detail-sec">
        <h3>수능최저 원문</h3>
        <p class="v2-card-sub">${escapeHtml(minRaw)}</p>
        ${D.track[r[2]][1] > 0 ? `<p class="v2-card-sub">지원자격: ${escapeHtml(QUAL[D.track[r[2]][1]])}</p>` : ""}
      </div>

      ${threeYearHtml}
      ${req2027Html}
      ${holisticHtml}
    </div>`;
}

function renderTableHeadHtml(kindId) {
  const sk = store.findSortKey || "gap";
  const dir = store.findSortDir === "desc" ? "desc" : "asc";
  const arrow = (k) => (sk === k ? (dir === "asc" ? " ▲" : " ▼") : "");
  const isNonsul = kindId === "nonsul";
  const cols = [
    { k: "univ", label: "대학·학과", cls: "v2-fc-univ" },
    { k: "track", label: "전형", cls: "v2-fc-track" },
    { k: "cut", label: kindId === "jeongsi" ? "작년 70%선(백분위)" : "작년 70%선", cls: "v2-fc-cut" },
    { k: isNonsul ? "comp" : "gap", label: isNonsul ? "경쟁률" : "내 성적과 차이", cls: "v2-fc-gap" },
    { k: "min", label: "수능최저", cls: "v2-fc-min" },
    { k: "quota", label: "모집", cls: "v2-fc-quota" },
  ];
  return cols
    .map(
      (c) => `
    <button
      type="button"
      class="v2-find-th ${c.cls}${sk === c.k ? " is-sorted" : ""}"
      data-v2-find-sort="${c.k}"
      aria-label="${escapeHtml(c.label)} 정렬"
    >${escapeHtml(c.label)}${arrow(c.k)}</button>`
    )
    .join("");
}

export function renderFindView(data) {
  const D = data?.lampTree;
  if (D) ensureStoreInitialized(D);

  const kindId = store.findKind || "gyogwa";
  const isLoading = !D && data?.lampTreeStatus !== "error";
  const isError = !D && data?.lampTreeStatus === "error";
  const regCount = store.findRegions.size;

  const regionChipsHtml = REGION_ORDER.map((reg) => {
    const act = store.findRegions.has(reg);
    return `<button type="button" class="lt-chip${act ? " is-active" : ""}" data-v2-find-region="${escapeHtml(reg)}" aria-pressed="${act ? "true" : "false"}">${escapeHtml(reg)}</button>`;
  }).join("");

  const noticeText =
    kindId === "jonghap"
      ? "종합은 서류와 면접으로 뽑습니다. 내신 숫자는 참고만 하세요."
      : kindId === "nonsul"
        ? "논술은 시험으로 뽑습니다. 경쟁률은 2026학년도입니다."
        : "";

  return `
    <section class="v2-view" id="v2-find-root" aria-label="대학 찾기">
      <h1 class="sr-only">대학 찾기</h1>
      <div class="lt-ctrl-bar" id="v2-find-ctrl-bar">
        <div class="lt-ctrl-row v2-find-ctrl-row">
          <div class="v2-find-search-wrap">
            <label for="v2-find-q" class="sr-only">대학, 학과, 줄임말, 초성 검색</label>
            <input
              type="search"
              id="v2-find-q"
              class="v2-input v2-find-search"
              value="${escapeHtml(store.findQuery || "")}"
              placeholder="대학, 학과, 줄임말·초성 (예: 서울대 컴공, 연대 의대, ㄱㅎㄷ)"
              autocomplete="off"
            />
            <button type="button" class="v2-find-q-clear${store.findQuery ? "" : " is-hidden"}" data-v2-find-q-clear="true" aria-label="검색어 지우기">×</button>
          </div>

          <div class="lt-kind-group" role="group" aria-label="전형 유형">
            ${KIND_TABS.map(
              (t) => `
              <button
                type="button"
                class="lt-seg-btn${kindId === t.id ? " is-active" : ""}"
                data-v2-find-kind="${t.id}"
                aria-pressed="${kindId === t.id ? "true" : "false"}"
              >${escapeHtml(t.label)}</button>`
            ).join("")}
          </div>

          <div class="v2-find-reg-wrap">
            <button
              type="button"
              class="lt-action-btn${regCount > 0 ? " is-active" : ""}"
              id="v2-find-reg-btn"
              data-v2-find-reg-toggle="true"
              aria-expanded="false"
            >${regCount > 0 ? `지역 (${regCount}) ▾` : "지역 ▾"}</button>
            <div class="v2-find-reg-pop" id="v2-find-reg-pop" hidden>
              <div class="v2-find-reg-head">
                <span>지역 고르기</span>
                <button type="button" class="lt-action-btn" data-v2-find-reg-clear="true">전체</button>
              </div>
              <div class="lt-chip-row">${regionChipsHtml}</div>
            </div>
          </div>

          <span class="v2-find-count" id="v2-find-count" aria-live="polite">0건</span>
        </div>
      </div>

      ${
        isLoading
          ? `<div class="v2-stub-body"><p>입시 자료를 불러오고 있습니다…</p></div>`
          : isError
            ? `<div class="v2-stub-body"><p>자료를 불러오지 못했습니다.</p><button type="button" class="lt-action-btn lt-action-btn--save" data-v2-find-retry="true">다시 불러오기</button></div>`
            : `
      <div class="v2-find-workspace">
        <div class="lt-pane v2-find-left" id="v2-find-left">
          <div class="v2-find-notice${noticeText ? "" : " is-hidden"}" id="v2-find-notice" role="status">${escapeHtml(noticeText)}</div>
          <div class="v2-find-thead" id="v2-find-thead" role="row">${renderTableHeadHtml(kindId)}</div>
          <div class="v2-find-scroll" id="v2-find-scroll" tabindex="0" aria-label="대학 목록">
            <div class="v2-find-tbody" id="v2-find-tbody"></div>
          </div>
          <p class="v2-find-footnote">작년 선은 2026학년도 숫자이고 대학마다 내신을 세는 방법이 달라 어림입니다.</p>
        </div>

        <aside class="lt-pane v2-find-right" id="v2-find-right" aria-label="고른 학과 상세"></aside>
      </div>

      <div class="v2-find-sheet" id="v2-find-sheet" hidden role="dialog" aria-modal="true" aria-label="학과 상세">
        <div class="v2-find-sheet-backdrop" data-v2-find-close-sheet="true"></div>
        <div class="v2-find-sheet-panel" id="v2-find-sheet-panel"></div>
      </div>`
      }

      ${renderV2FooterStrip()}
    </section>
  `;
}

export function mountFindView(container, data, callbacks = {}) {
  const root = container.querySelector("#v2-find-root");
  if (!root) return;
  const D = data?.lampTree;
  if (!D) {
    root.addEventListener("click", (e) => {
      if (e.target?.closest?.("[data-v2-find-retry]")) {
        callbacks?.onRetry?.();
      }
    });
    return;
  }

  const scrollEl = root.querySelector("#v2-find-scroll");
  const tbodyEl = root.querySelector("#v2-find-tbody");
  const theadEl = root.querySelector("#v2-find-thead");
  const rightEl = root.querySelector("#v2-find-right");
  const countEl = root.querySelector("#v2-find-count");
  const noticeEl = root.querySelector("#v2-find-notice");
  const qInput = root.querySelector("#v2-find-q");
  const qClear = root.querySelector("[data-v2-find-q-clear]");
  const regBtn = root.querySelector("#v2-find-reg-btn");
  const regPop = root.querySelector("#v2-find-reg-pop");
  const sheetEl = root.querySelector("#v2-find-sheet");
  const sheetPanel = root.querySelector("#v2-find-sheet-panel");

  let current = { kindId: store.findKind, items: [], s: getCurrentScoreInput() };
  let itemMap = new Map();
  let lastRange = { start: -1, end: -1, total: -1, sel: "" };
  let mobileLimit = MOBILE_PAGE_SIZE;
  let lastMobileMode = window.innerWidth < 1024;

  const isMobile = () => window.innerWidth < 1024;

  const getSelectedItem = () => {
    if (store.findSelectedKey && itemMap.has(store.findSelectedKey)) {
      return itemMap.get(store.findSelectedKey);
    }
    return current.items[0] || null;
  };

  let pendingCampusLoads = new Set();
  const maybeEnsureDetailData = (selItem) => {
    if (!selItem) return;
    const uid = selItem.kind === "nonsul" ? selItem.nr?.univId : selItem.entry?.uid;
    const dept = selItem.kind === "nonsul" ? selItem.nr?.dept : selItem.r?.[3];
    if (uid && dept && callbacks?.onEnsureOfficialCampus) {
      const off = getOfficial2027ForMajor(`${uid}||${dept}`, data);
      if (off?.status === "chunk_pending" && !pendingCampusLoads.has(uid)) {
        pendingCampusLoads.add(uid);
        Promise.resolve(callbacks.onEnsureOfficialCampus(uid))
          .then(() => {
            pendingCampusLoads.delete(uid);
            if (document.body.contains(root)) renderDetail();
          })
          .catch(() => {
            pendingCampusLoads.delete(uid);
          });
      }
    }
    if (callbacks?.onEnsureHistoryPool) {
      const poolType = store.findKind === "jeongsi" ? "jeongsi" : store.findKind === "gyogwa" ? "교과" : store.findKind === "jonghap" ? "학종" : "논술";
      Promise.resolve(callbacks.onEnsureHistoryPool(poolType))
        .then((didLoad) => {
          if (didLoad && document.body.contains(root)) renderDetail();
        })
        .catch(() => {});
    }
  };

  const renderDetail = (preserveReqOpen = false) => {
    const selItem = getSelectedItem();
    if (selItem && !store.findSelectedKey) {
      store.findSelectedKey = selItem.key;
    }
    const wasReqOpen =
      preserveReqOpen ||
      Boolean(rightEl?.querySelector("[data-v2-find-req2027]")?.open) ||
      Boolean(sheetPanel?.querySelector("[data-v2-find-req2027]")?.open);
    const wasHolOpen =
      Boolean(rightEl?.querySelector("[data-v2-find-holistic]")?.open) ||
      Boolean(sheetPanel?.querySelector("[data-v2-find-holistic]")?.open);
    if (rightEl) {
      rightEl.innerHTML = renderDetailBodyHtml(selItem, current.s, data, false);
      if (wasReqOpen) {
        const el = rightEl.querySelector("[data-v2-find-req2027]");
        if (el) el.open = true;
      }
      if (wasHolOpen) {
        const el = rightEl.querySelector("[data-v2-find-holistic]");
        if (el) el.open = true;
      }
    }
    if (sheetEl && sheetPanel) {
      if (isMobile() && store.findMobileDetailOpen && selItem) {
        sheetPanel.innerHTML = renderDetailBodyHtml(selItem, current.s, data, true);
        if (wasReqOpen) {
          const el = sheetPanel.querySelector("[data-v2-find-req2027]");
          if (el) el.open = true;
        }
        if (wasHolOpen) {
          const el = sheetPanel.querySelector("[data-v2-find-holistic]");
          if (el) el.open = true;
        }
        sheetEl.hidden = false;
      } else {
        sheetEl.hidden = true;
      }
    }
    maybeEnsureDetailData(selItem);
  };

  const renderListWindow = (force = false) => {
    if (!tbodyEl || !scrollEl) return;
    const items = current.items;
    const total = items.length;
    const selKey = getSelectedItem()?.key || "";

    if (total === 0) {
      tbodyEl.innerHTML = `<div class="v2-find-empty"><p>${
        store.findKind === "nonsul" && data?.nonsulStatus === "loading"
          ? "논술 자료를 불러오고 있습니다…"
          : "조건에 맞는 학과가 없습니다. 검색어나 지역을 넓혀 보세요."
      }</p></div>`;
      lastRange = { start: 0, end: 0, total: 0, sel: selKey };
      return;
    }

    if (isMobile()) {
      const end = Math.min(total, mobileLimit);
      let html = "";
      for (let i = 0; i < end; i++) {
        html += renderMobileCardHtml(items[i], selKey, D);
      }
      if (end < total) {
        html += `<button type="button" class="lt-action-btn v2-find-more-mob" data-v2-find-more-mob="true">60곳 더 보기 (남은 ${(total - end).toLocaleString()}곳)</button>`;
      }
      tbodyEl.innerHTML = html;
      lastRange = { start: 0, end, total, sel: selKey };
      return;
    }

    const viewH = scrollEl.clientHeight || 600;
    const scrollTop = scrollEl.scrollTop || 0;
    const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - VS_OVERSCAN);
    const visCount = Math.ceil(viewH / ROW_HEIGHT) + VS_OVERSCAN * 2;
    const end = Math.min(total, start + visCount);

    if (
      !force &&
      lastRange.start === start &&
      lastRange.end === end &&
      lastRange.total === total &&
      lastRange.sel === selKey
    ) {
      return;
    }

    let rowsHtml = renderSpacerHtml(start);
    for (let i = start; i < end; i++) {
      rowsHtml += renderDesktopRowHtml(items[i], selKey, D);
    }
    rowsHtml += renderSpacerHtml(total - end);
    tbodyEl.innerHTML = rowsHtml;
    lastRange = { start, end, total, sel: selKey };
  };

  const recomputeAndRender = (resetScroll = false) => {
    current = computeFilteredItems(data);
    itemMap = new Map();
    for (const it of current.items) itemMap.set(it.key, it);

    if (store.findSelectedKey && !itemMap.has(store.findSelectedKey)) {
      store.findSelectedKey = current.items[0]?.key || null;
      store.findMobileDetailOpen = false;
      store.findRecChoice = null;
    } else if (!store.findSelectedKey && current.items.length > 0) {
      store.findSelectedKey = current.items[0].key;
    }

    if (countEl) {
      countEl.textContent = `${current.items.length.toLocaleString()}건`;
    }
    if (noticeEl) {
      const nTxt =
        store.findKind === "jonghap"
          ? "종합은 서류와 면접으로 뽑습니다. 내신 숫자는 참고만 하세요."
          : store.findKind === "nonsul"
            ? "논술은 시험으로 뽑습니다. 경쟁률은 2026학년도입니다."
            : "";
      noticeEl.textContent = nTxt;
      noticeEl.classList.toggle("is-hidden", !nTxt);
    }
    if (theadEl) {
      theadEl.innerHTML = renderTableHeadHtml(store.findKind);
    }
    if (resetScroll && scrollEl) {
      scrollEl.scrollTop = 0;
      mobileLimit = MOBILE_PAGE_SIZE;
    }

    renderListWindow(true);
    renderDetail();
  };

  // 초기 렌더
  recomputeAndRender(false);

  // 가상 스크롤 리스너
  let rafId = 0;
  scrollEl?.addEventListener(
    "scroll",
    () => {
      if (isMobile()) return;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        renderListWindow(false);
      });
    },
    { passive: true }
  );

  // 반응형 전환 (중복 리스너 방지)
  if (mountFindView._resizeHandler) {
    window.removeEventListener("resize", mountFindView._resizeHandler);
  }
  const onResize = () => {
    if (!document.body.contains(root)) {
      window.removeEventListener("resize", onResize);
      return;
    }
    const mob = isMobile();
    if (mob !== lastMobileMode) {
      lastMobileMode = mob;
      renderListWindow(true);
      renderDetail();
    } else if (!mob) {
      renderListWindow(false);
    }
  };
  mountFindView._resizeHandler = onResize;
  window.addEventListener("resize", onResize);

  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (regPop && !regPop.hidden) {
        regPop.hidden = true;
        regBtn?.setAttribute("aria-expanded", "false");
      } else if (store.findMobileDetailOpen) {
        store.findMobileDetailOpen = false;
        renderDetail();
      }
    }
  });

  // 검색 입력 (즉시 반응, < 100ms)
  qInput?.addEventListener("input", () => {
    store.findQuery = qInput.value;
    qClear?.classList.toggle("is-hidden", !store.findQuery);
    recomputeAndRender(true);
  });

  // 클릭 이벤트 위임
  root.addEventListener("click", (e) => {
    const closeSheet = e.target?.closest?.("[data-v2-find-close-sheet]");
    if (closeSheet) {
      store.findMobileDetailOpen = false;
      renderDetail();
      return;
    }

    const btn = e.target?.closest?.("button");
    if (!btn) {
      if (regPop && !regPop.hidden && !e.target?.closest?.(".v2-find-reg-wrap")) {
        regPop.hidden = true;
        regBtn?.setAttribute("aria-expanded", "false");
      }
      return;
    }

    if (btn.hasAttribute("data-v2-find-q-clear")) {
      store.findQuery = "";
      if (qInput) {
        qInput.value = "";
        qInput.focus();
      }
      qClear?.classList.add("is-hidden");
      recomputeAndRender(true);
      return;
    }

    if (btn.hasAttribute("data-v2-find-kind")) {
      const nextKind = btn.getAttribute("data-v2-find-kind") || "gyogwa";
      if (store.findKind !== nextKind) {
        store.findKind = nextKind;
        store.findSortKey = nextKind === "nonsul" ? "comp" : "gap";
        store.findSortDir = "asc";
        store.findSelectedKey = null;
        store.findMobileDetailOpen = false;
        store.findRecChoice = null;
        root.querySelectorAll("[data-v2-find-kind]").forEach((b) => {
          const act = b.getAttribute("data-v2-find-kind") === nextKind;
          b.classList.toggle("is-active", act);
          b.setAttribute("aria-pressed", act ? "true" : "false");
        });
        recomputeAndRender(true);
      }
      return;
    }

    if (btn.hasAttribute("data-v2-find-reg-toggle")) {
      if (regPop) {
        const nextOpen = regPop.hidden;
        regPop.hidden = !nextOpen;
        btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      }
      return;
    }

    if (btn.hasAttribute("data-v2-find-region")) {
      const reg = btn.getAttribute("data-v2-find-region");
      if (store.findRegions.has(reg)) store.findRegions.delete(reg);
      else store.findRegions.add(reg);
      const act = store.findRegions.has(reg);
      btn.classList.toggle("is-active", act);
      btn.setAttribute("aria-pressed", act ? "true" : "false");
      if (regBtn) {
        const cnt = store.findRegions.size;
        regBtn.textContent = cnt > 0 ? `지역 (${cnt}) ▾` : "지역 ▾";
        regBtn.classList.toggle("is-active", cnt > 0);
      }
      recomputeAndRender(true);
      return;
    }

    if (btn.hasAttribute("data-v2-find-reg-clear")) {
      store.findRegions.clear();
      root.querySelectorAll("[data-v2-find-region]").forEach((b) => {
        b.classList.remove("is-active");
        b.setAttribute("aria-pressed", "false");
      });
      if (regBtn) {
        regBtn.textContent = "지역 ▾";
        regBtn.classList.remove("is-active");
      }
      recomputeAndRender(true);
      return;
    }

    if (btn.hasAttribute("data-v2-find-sort")) {
      const nextKey = btn.getAttribute("data-v2-find-sort");
      if (store.findSortKey === nextKey) {
        store.findSortDir = store.findSortDir === "asc" ? "desc" : "asc";
      } else {
        store.findSortKey = nextKey;
        store.findSortDir = "asc";
      }
      recomputeAndRender(true);
      return;
    }

    if (btn.hasAttribute("data-v2-find-select")) {
      const key = btn.getAttribute("data-v2-find-select");
      store.findSelectedKey = key;
      store.findRecChoice = null;
      if (isMobile()) store.findMobileDetailOpen = true;
      renderListWindow(true);
      renderDetail();
      return;
    }

    if (btn.hasAttribute("data-v2-find-rec")) {
      const val = btn.getAttribute("data-v2-find-rec");
      store.findRecChoice = store.findRecChoice === val ? null : val;
      renderDetail(true);
      return;
    }

    if (btn.hasAttribute("data-v2-find-more-mob")) {
      mobileLimit += MOBILE_PAGE_SIZE;
      renderListWindow(true);
      return;
    }

    if (btn.hasAttribute("data-v2-find-goal")) {
      const key = btn.getAttribute("data-v2-find-goal");
      const item = itemMap.get(key);
      if (item && item.kind === "lamp") {
        toggleGoalRow(item.r);
        updateScoreStripDom();
        renderDetail();
      }
      return;
    }

    if (btn.hasAttribute("data-v2-find-consult")) {
      const key = btn.getAttribute("data-v2-find-consult");
      const item = itemMap.get(key);
      if (item) {
        if (item.kind === "lamp") toggleConsultLampRow(item.r);
        else toggleConsultNonsulRow(item.nr);
        updateScoreStripDom();
        renderDetail();
      }
      return;
    }

    if (btn.hasAttribute("data-v2-find-to-tree")) {
      const key = btn.getAttribute("data-v2-find-to-tree");
      const item = itemMap.get(key);
      if (item && item.kind === "lamp") {
        store.activeTab = "board";
        store.kind = item.r[1];
        store.dept = item.r[3];
        store.field = null;
        store.regions.clear();
        store.statusFilter = "all";
        store.selectedKey = getRowTileKey(item.r);
        store.drawerDetailOpen = true;
        if (callbacks?.onNavigate) callbacks.onNavigate("lamptree");
        else window.location.hash = "#lamptree";
      }
    }
  });
}
