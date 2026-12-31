/**
 * 입시 테크트리 (전구판) 화면 — WONSUMMER STUDIO
 * - 모든 계산은 js/core/lampTree.js 와 data/lamp-tree.json 에만 의존한다.
 * - 입력값은 메모리에만 두고 저장소(localStorage)나 주소(URL)에 넣지 않는다.
 * - 인라인 style 속성 0개, 외부 CDN 0개, 출력 문자열 전체 escapeHtml 적용.
 */

import {
  to9,
  to5,
  QUAL,
  FIELD,
  EDGE,
  SUNEUNG,
  board,
  subjectStat,
  advice,
  need,
} from "../core/lampTree.js";
import { escapeHtml } from "../icons.js";
import { STEP, gradeOf, card } from "../core/lampProcess.js";
import { CHOOSE_TIMINGS, getChooseDemoData, renderChooseTab } from "./lampChooseSection.js";
import {
  createEmptyProcessState,
  getProcessDemoData,
  buildProcessRec,
  buildProcessCopyText,
  renderProcessTab,
} from "./lampProcessSection.js";

const DISCLAIMER_LINE = "켜진 불은 2026학년도 합격선 안쪽이라는 뜻이고, 합격한다는 뜻이 아닙니다.";
const SOURCE_LINE =
  "합격선: 2026학년도, 입시코치 자료와 대입정보포털 어디가, 권장과목과 수능최저: 대교협 2028학년도 자료집(github.com/kaoruko-dot/univ-2028 정리본). 9등급제와 5등급제 변환: 대진대 2028 환산표, 공식 표 아님.";
const SUPPORT_NOTE = "안 들어도 지원은 됩니다(2028 권장과목 자료집 기준)";
const COMPREHENSIVE_NOTICE = "종합은 서류와 면접으로 뽑습니다. 내신 불은 참고만 하세요.";
const MEMORY_NOTE = "입력값은 메모리에만 남고 저장되지 않습니다. 새로 고치면 지워집니다.";
const BRAND_NAME = "WONSUMMER STUDIO";

const KIND_OPTIONS = [
  { id: 0, label: "교과", fullLabel: "학생부교과", slug: "gyogwa" },
  { id: 1, label: "종합", fullLabel: "학생부종합", slug: "jonghap" },
  { id: 2, label: "정시", fullLabel: "정시 수능", slug: "jeongsi" },
];

const FIELD_KEYS = Object.keys(FIELD);
const SUNEUNG_SET = new Set(SUNEUNG);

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

const CSAT_FIELDS = [
  { key: "kor", label: "국어" },
  { key: "math", label: "수학" },
  { key: "eng", label: "영어" },
  { key: "soc", label: "통합사회" },
  { key: "sci", label: "통합과학" },
];

const CSAT_HIST_FIELD = { key: "hist", label: "한국사 (선택)" };

const GROUP_DEFS = [
  { id: "math", label: "수학", rootIndex: 7, range: [7, 14], extras: [42, 43, 44] },
  { id: "sci", label: "과학", rootIndex: 15, range: [15, 27], extras: [] },
  { id: "soc", label: "사회", rootIndex: 28, range: [28, 41], extras: [] },
  { id: "kor", label: "국어", rootIndex: 0, range: [0, 3], extras: [] },
  { id: "eng", label: "영어", rootIndex: 4, range: [4, 6], extras: [] },
];

const SWITCH_TEXT = {
  on: "켜짐",
  near: "거의",
  off: "꺼짐",
  "?": "확인",
};

const LAMP_TEXT = {
  on: "켜짐",
  near: "거의",
  off: "꺼짐",
};

const NEED_LABEL = {
  all: "핵심",
  pick: "택1",
  rec: "권장",
};

// 메모리 전용 상태 (localStorage·URL 미저장)
const ui = {
  initialized: false,
  activeTab: "board",
  kind: 0,
  g5: 2.5,
  pct: 75,
  dept: "",
  field: null,
  regions: new Set(),
  quals: new Set(),
  taken: new Set(),
  snInputs: { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" },
  moreOpen: false,
  mobileFiltersOpen: false,
  selectedKey: null,
  mobileDetailOpen: false,
  expandedSubjIds: new Set(),
  openGroups: new Set(["math", "sci"]),
  limit: 60,
  mobileTab: "board",
  // 공통 목표 전구 (최대 3개) 및 학기별 담은 과목
  goals: [],
  termPlan: { "2-1": [], "2-2": [], "3-1": [] },
  // 과목 고르기 탭 상태
  chooseTiming: "1-1",
  chooseActiveTerm: "2-1",
  chooseArea: "전체",
  chooseRanks: [],
  chooseRanksOpen: false,
  chooseDemo: false,
  // 판단 순서 탭 상태
  proc: createEmptyProcessState(),
};

let cachedGraph = null;
let cachedRegions = null;
let activeResizeObserver = null;
let activeBeforePrint = null;

function ensureInitialized(D) {
  if (!D) return;
  if (!ui.initialized) {
    // 처음 상태: 2028 수능 수학 3과목(대수, 미적분Ⅰ, 3번째 수학 과목)만 켜짐
    const initialNames = SUNEUNG.slice(5, 8);
    ui.taken = new Set();
    for (const name of initialNames) {
      const idx = D.subj.indexOf(name);
      if (idx >= 0) ui.taken.add(idx);
    }
    ui.initialized = true;
  }
  if (!cachedGraph || cachedGraph.D !== D) {
    cachedGraph = buildSubjectGraph(D);
  }
  if (!cachedRegions || cachedRegions.D !== D) {
    const rawSet = new Set(D.univ.map((u) => u[1]).filter(Boolean));
    const ordered = REGION_ORDER.filter((r) => rawSet.has(r));
    for (const r of rawSet) {
      if (!ordered.includes(r)) ordered.push(r);
    }
    cachedRegions = { D, list: ordered };
  }
}

function buildSubjectGraph(D) {
  const nameToId = new Map();
  D.subj.forEach((name, idx) => nameToId.set(name, idx));

  const parentsOf = new Map();
  const childrenOf = new Map();
  const edgePairs = [];

  for (const [fromName, toName] of EDGE) {
    const fromId = nameToId.get(fromName);
    const toId = nameToId.get(toName);
    if (fromId == null || toId == null) continue;
    edgePairs.push([fromId, toId]);
    if (!parentsOf.has(toId)) parentsOf.set(toId, []);
    parentsOf.get(toId).push(fromId);
    if (!childrenOf.has(fromId)) childrenOf.set(fromId, []);
    childrenOf.get(fromId).push(toId);
  }

  const groupsById = new Map();

  for (const def of GROUP_DEFS) {
    const members = [];
    for (let i = def.range[0]; i <= def.range[1]; i++) {
      if (i < D.subj.length) members.push(i);
    }
    for (const ex of def.extras) {
      if (ex < D.subj.length && !members.includes(ex)) members.push(ex);
    }
    const memberSet = new Set(members);

    // BFS로 각 과목의 깊이(위에서 아래로) 계산
    const depthOf = new Map();
    const queue = [def.rootIndex];
    depthOf.set(def.rootIndex, 0);
    while (queue.length > 0) {
      const cur = queue.shift();
      const d = depthOf.get(cur);
      const kids = childrenOf.get(cur) || [];
      for (const k of kids) {
        if (!memberSet.has(k)) continue;
        if (!depthOf.has(k) || depthOf.get(k) < d + 1) {
          depthOf.set(k, d + 1);
          queue.push(k);
        }
      }
    }

    const tiersMap = new Map();
    const extras = [];
    for (const sid of members) {
      if (depthOf.has(sid)) {
        const d = depthOf.get(sid);
        if (!tiersMap.has(d)) tiersMap.set(d, []);
        tiersMap.get(d).push(sid);
      } else {
        extras.push(sid);
      }
    }

    const tiers = [...tiersMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([depth, ids]) => ({ depth, ids }));

    // 모바일 한 줄 트리용 DFS 순서
    const dfsList = [];
    const visited = new Set();
    function walk(sid, depth) {
      if (visited.has(sid) || !memberSet.has(sid)) return;
      visited.add(sid);
      dfsList.push({ sid, depth });
      const kids = childrenOf.get(sid) || [];
      for (const k of kids) {
        walk(k, depth + 1);
      }
    }
    walk(def.rootIndex, 0);
    for (const ex of extras) {
      dfsList.push({ sid: ex, depth: 1 });
    }

    const groupEdges = edgePairs.filter(([a, b]) => memberSet.has(a) && memberSet.has(b));

    groupsById.set(def.id, {
      ...def,
      members,
      memberSet,
      tiers,
      extras,
      dfsList,
      edges: groupEdges,
    });
  }

  return { D, nameToId, parentsOf, childrenOf, edgePairs, groupsById };
}

function getOrderedGroupIds(field) {
  if (field === "인문" || field === "상경") {
    return ["kor", "soc", "math", "eng", "sci"];
  }
  return ["math", "sci", "soc", "kor", "eng"];
}

function getDefaultOpenGroups(field) {
  if (field === "인문" || field === "상경") {
    return new Set(["kor", "soc", "math"]);
  }
  return new Set(["math", "sci"]);
}

function getValidSn() {
  const out = {};
  for (const { key } of CSAT_FIELDS) {
    const v = Number(ui.snInputs[key]);
    if (!Number.isInteger(v) || v < 1 || v > 9) return null;
    out[key] = v;
  }
  if (ui.snInputs.hist !== "") {
    const hv = Number(ui.snInputs.hist);
    if (Number.isInteger(hv) && hv >= 1 && hv <= 9) {
      out.hist = hv;
    }
  }
  return out;
}

function getSnHintText(snComplete, snFilledCount) {
  if (snComplete) {
    return ui.snInputs.hist !== ""
      ? "수능 5과목·한국사 입력 완료 — 최저 계산 반영 중"
      : "다섯 칸 입력 완료 — 최저 계산 반영 중 (한국사는 선택)";
  }
  return `다섯 칸을 모두 넣어야 최저를 계산합니다 (${snFilledCount}/5 · 한국사는 선택)`;
}

function hasAnySnInput() {
  return [...CSAT_FIELDS, CSAT_HIST_FIELD].some(({ key }) => ui.snInputs[key] !== "");
}

function buildEngineState() {
  return {
    g5: ui.g5,
    kind: ui.kind,
    pct: ui.pct,
    dept: ui.dept.trim(),
    field: ui.field,
    regions: ui.regions,
    quals: ui.quals,
    taken: ui.taken,
    sn: getValidSn(),
  };
}

function getTileKey(tile) {
  const r = tile.best.row;
  return `${r[0]}|${r[9]}|${r[3]}`;
}

function getGoalKey(r) {
  return `${r[0]}|${r[9]}|${r[3]}|${r[1]}|${r[2]}`;
}

function fmtUnivName(row, D) {
  const base = D.univ[row[0]][0];
  return row[9] ? `${base} ${row[9]}` : base;
}

function fmt9(val) {
  if (val == null || val === 0 || !Number.isFinite(Number(val))) return null;
  return Number(val).toFixed(2);
}

function fmtPct(val) {
  if (val == null || val === 0 || !Number.isFinite(Number(val))) return null;
  const n = Number(val);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function fmtDualCutoff(val, kind) {
  if (val == null || val === 0 || !Number.isFinite(Number(val))) {
    return "자료 없음";
  }
  if (kind === 2) {
    return `백분위 ${fmtPct(val)}`;
  }
  return `5등급제 ${to5(val).toFixed(2)} (9등급제 ${fmt9(val)})`;
}

function fmtAltCutoff(v1, v2, kind) {
  if (!v2) return "";
  if (kind === 2) {
    return `자료 둘: 백분위 ${fmtPct(v1)} / ${fmtPct(v2)}`;
  }
  return `자료 둘: ${fmt9(v1)} / ${fmt9(v2)} (5등급제 ${to5(v1).toFixed(2)} / ${to5(v2).toFixed(2)})`;
}

function computeSnapshot(D) {
  const s = buildEngineState();
  const tiles = board(s, D);
  const counts = { on: 0, near: 0, off: 0 };
  let selectedTile = null;

  for (const t of tiles) {
    counts[t.best.st] = (counts[t.best.st] || 0) + 1;
    if (ui.selectedKey && getTileKey(t) === ui.selectedKey) {
      selectedTile = t;
    }
  }

  if (ui.selectedKey && !selectedTile) {
    ui.selectedKey = null;
    ui.mobileDetailOpen = false;
  }

  return { s, tiles, counts, selectedTile };
}

function renderGradeReadoutHtml() {
  if (ui.kind === 2) {
    return `
      <span class="lt-grade-primary" id="lt-grade-primary">${escapeHtml(fmtPct(ui.pct) || "0")}</span>
      <span class="lt-grade-sub" id="lt-grade-sub">정시 백분위</span>
    `;
  }
  return `
    <span class="lt-grade-primary" id="lt-grade-primary">${escapeHtml(ui.g5.toFixed(2))}</span>
    <span class="lt-grade-sub" id="lt-grade-sub">9등급제 약 ${escapeHtml(to9(ui.g5).toFixed(2))}</span>
  `;
}

function renderCountsHtml(counts) {
  return `
    <span class="lt-cnt lt-cnt--on">켜짐 <strong>${counts.on}</strong></span>
    <span class="lt-cnt-sep" aria-hidden="true">·</span>
    <span class="lt-cnt lt-cnt--near">거의 <strong>${counts.near}</strong></span>
    <span class="lt-cnt-sep" aria-hidden="true">·</span>
    <span class="lt-cnt lt-cnt--off">꺼짐 <strong>${counts.off}</strong></span>
  `;
}

function renderFilterConditionSummary() {
  const parts = [];
  const kindObj = KIND_OPTIONS.find((k) => k.id === ui.kind) || KIND_OPTIONS[0];
  parts.push(kindObj.label);
  if (ui.dept.trim()) parts.push(ui.dept.trim());
  else if (ui.field) parts.push(`${ui.field} 계열`);
  if (ui.regions.size > 0) parts.push(`지역 ${ui.regions.size}`);
  if (ui.quals.size > 0) parts.push(`자격 ${ui.quals.size}`);
  if (getValidSn()) parts.push("수능 입력됨");
  return parts.join(" · ");
}

function renderTopBar(D, counts) {
  const regions = cachedRegions ? cachedRegions.list : [];
  const snComplete = Boolean(getValidSn());
  const snFilledCount = CSAT_FIELDS.filter(({ key }) => ui.snInputs[key] !== "").length;
  const moreBadgeCount = ui.quals.size + (snComplete ? 1 : 0);

  const sliderAttrs =
    ui.kind === 2
      ? `min="0" max="100" step="1" value="${escapeHtml(String(ui.pct))}" aria-label="정시 백분위 슬라이더"`
      : `min="1" max="5" step="0.05" value="${escapeHtml(ui.g5.toFixed(2))}" aria-label="5등급제 내신 슬라이더"`;

  const kindBtns = KIND_OPTIONS.map(
    (k) => `
      <button type="button" class="lt-seg-btn${ui.kind === k.id ? " is-active" : ""}" data-lt-kind="${k.id}" aria-pressed="${ui.kind === k.id ? "true" : "false"}">
        ${escapeHtml(k.label)}
      </button>`
  ).join("");

  const fieldBtns = FIELD_KEYS.map(
    (fk) => `
      <button type="button" class="lt-chip${ui.field === fk ? " is-active" : ""}" data-lt-field="${escapeHtml(fk)}" aria-pressed="${ui.field === fk ? "true" : "false"}">
        ${escapeHtml(fk)}
      </button>`
  ).join("");

  const regionBtns = regions
    .map(
      (reg) => `
      <button type="button" class="lt-chip${ui.regions.has(reg) ? " is-active" : ""}" data-lt-region="${escapeHtml(reg)}" aria-pressed="${ui.regions.has(reg) ? "true" : "false"}">
        ${escapeHtml(reg)}
      </button>`
    )
    .join("");

  const qualBtns = QUAL.slice(1)
    .map((qFull, idx) => {
      const qId = idx + 1;
      const active = ui.quals.has(qId);
      return `
        <button type="button" class="lt-chip${active ? " is-active" : ""}" data-lt-qual="${qId}" aria-pressed="${active ? "true" : "false"}">
          ${escapeHtml(qFull)}
        </button>`;
    })
    .join("");

  const allCsatFields = [...CSAT_FIELDS, CSAT_HIST_FIELD];
  const csatSelects = allCsatFields.map(({ key, label }) => {
    const val = ui.snInputs[key];
    const opts = [`<option value="">${key === "hist" ? "안 넣음" : "미입력"}</option>`];
    for (let g = 1; g <= 9; g++) {
      opts.push(`<option value="${g}"${val === String(g) ? " selected" : ""}>${g}등급</option>`);
    }
    return `
      <label class="lt-csat-field">
        <span class="lt-csat-label">${escapeHtml(label)}</span>
        <select class="lt-csat-select" data-lt-sn="${escapeHtml(key)}" aria-label="수능 ${escapeHtml(label)} 등급">
          ${opts.join("")}
        </select>
      </label>`;
  }).join("");

  const anySnFilled = hasAnySnInput();

  return `
    <section class="lt-topbar" aria-label="조건 조종판">
      <div class="lt-bar-main">
        <div class="lt-kind-group lt-desktop-only-ctrl" role="group" aria-label="전형 선택">
          ${kindBtns}
        </div>

        <div class="lt-slider-box">
          <div class="lt-slider-track-wrap">
            <label class="sr-only" for="lt-score-slider">${ui.kind === 2 ? "정시 백분위" : "5등급제 내신"}</label>
            <input type="range" id="lt-score-slider" class="lt-slider" data-lt-slider="true" ${sliderAttrs} />
          </div>
          <div class="lt-grade-readout" id="lt-grade-readout">
            ${renderGradeReadoutHtml()}
          </div>
        </div>

        <div class="lt-search-box lt-desktop-only-ctrl">
          <label class="sr-only" for="lt-dept-input">학과 찾기</label>
          <input
            type="search"
            id="lt-dept-input"
            class="lt-search-input"
            data-lt-dept="true"
            value="${escapeHtml(ui.dept)}"
            placeholder="학과 (예: 신소재, 간호, 경영)"
            autocomplete="off"
          />
          <button type="button" class="lt-search-clear" data-lt-dept-clear="true" aria-label="학과 검색어 지우기"${ui.dept ? "" : " hidden"}>×</button>
        </div>

        <div class="lt-bar-row2-mobile">
          <div class="lt-counts" id="lt-counts" aria-live="polite" aria-atomic="true">
            ${renderCountsHtml(counts)}
          </div>

          <div class="lt-bar-actions">
            <button
              type="button"
              class="lt-action-btn lt-mobile-cond-btn${ui.mobileFiltersOpen ? " is-active" : ""}"
              data-lt-toggle-mobile-filters="true"
              aria-expanded="${ui.mobileFiltersOpen ? "true" : "false"}"
              aria-controls="lt-filter-drawer"
            >
              조건${ui.mobileFiltersOpen ? " ▴" : " ▾"}
            </button>
            <button
              type="button"
              class="lt-action-btn lt-desktop-more-btn${ui.moreOpen ? " is-active" : ""}"
              data-lt-toggle-more="true"
              aria-expanded="${ui.moreOpen ? "true" : "false"}"
              aria-controls="lt-more-panel"
            >
              더 넣기${moreBadgeCount > 0 ? ` (${moreBadgeCount})` : ""}
            </button>
            <button type="button" class="lt-action-btn lt-action-btn--save lt-desktop-save-btn" data-lt-save-png="true">
              그림으로 저장
            </button>
          </div>
        </div>
      </div>

      <div class="lt-filter-drawer${ui.mobileFiltersOpen ? " is-open" : ""}" id="lt-filter-drawer">
        <div class="lt-mobile-only-ctrl lt-drawer-row">
          <button type="button" class="lt-action-btn lt-action-btn--save lt-mobile-save-btn" data-lt-save-png="true">
            그림으로 저장 (밝은 공유 PNG)
          </button>
        </div>
        <div class="lt-mobile-only-ctrl lt-drawer-row">
          <span class="lt-strip-label">전형</span>
          <div class="lt-kind-group" role="group" aria-label="전형 선택(모바일)">
            ${kindBtns}
          </div>
        </div>

        <div class="lt-mobile-only-ctrl lt-drawer-row">
          <label class="lt-strip-label" for="lt-dept-input-mobile">학과</label>
          <div class="lt-search-box lt-search-box--full">
            <input
              type="search"
              id="lt-dept-input-mobile"
              class="lt-search-input"
              data-lt-dept="true"
              value="${escapeHtml(ui.dept)}"
              placeholder="학과 찾기 (예: 신소재, 간호, 경영)"
              autocomplete="off"
            />
            <button type="button" class="lt-search-clear" data-lt-dept-clear="true" aria-label="학과 검색어 지우기"${ui.dept ? "" : " hidden"}>×</button>
          </div>
        </div>

        <div class="lt-bar-filters">
          <div class="lt-filter-group" role="group" aria-label="계열 선택">
            <span class="lt-strip-label">계열</span>
            ${fieldBtns}
          </div>
          <div class="lt-filter-group" role="group" aria-label="지역 선택">
            <span class="lt-strip-label">지역</span>
            ${regionBtns}
          </div>
        </div>

        <div class="lt-more-panel${ui.moreOpen ? " is-open" : ""}" id="lt-more-panel">
          <div class="lt-more-section">
            <span class="lt-strip-label">자격</span>
            <div class="lt-chip-row" role="group" aria-label="지원 자격 선택">
              ${qualBtns}
            </div>
          </div>
          <div class="lt-more-section lt-csat-section">
            <div class="lt-csat-head">
              <span class="lt-strip-label">수능 등급</span>
              <span class="lt-csat-hint" id="lt-csat-hint">
                ${escapeHtml(getSnHintText(snComplete, snFilledCount))}
              </span>
              <button type="button" class="lt-text-btn" data-lt-sn-clear="true"${anySnFilled ? "" : " hidden"}>수능 지우기</button>
            </div>
            <div class="lt-csat-grid">
              ${csatSelects}
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderSubjectCard(sid, D, tiles, selectedTile, graph, depthClass) {
  const name = D.subj[sid];
  const isTaken = ui.taken.has(sid);
  const isSuneung = SUNEUNG_SET.has(name);
  const stat = subjectStat(tiles, sid, D);
  const parents = graph.parentsOf.get(sid) || [];
  const missingParent = parents.find((pid) => !ui.taken.has(pid));

  let needKind = null;
  let pickRawText = "";
  if (selectedTile) {
    const row = selectedTile.best.row;
    needKind = need(row, sid, D);
    if (needKind === "pick" && row[7] >= 0) {
      pickRawText = D.rule[row[7]][6] || "";
    }
  }

  const cardClasses = ["lt-subj-card"];
  if (depthClass) cardClasses.push(depthClass);
  if (isTaken) cardClasses.push("is-taken");
  if (selectedTile) {
    if (needKind === "all") cardClasses.push("lt-subj--need-all");
    else if (needKind === "pick") cardClasses.push("lt-subj--need-pick");
    else if (needKind === "rec") cardClasses.push("lt-subj--need-rec");
    else cardClasses.push("lt-subj--dimmed");
  }
  if (parents.length > 0 && parents.some((pid) => ui.taken.has(pid) && isTaken)) {
    cardClasses.push("is-edge-lit");
  }

  const statText =
    stat.all.length === 0
      ? "이 조건에서 찾는 대학 없음"
      : `찾는 대학 ${stat.all.length}곳, 닿는 곳 ${stat.lit.length}곳`;

  const isExpanded = ui.expandedSubjIds.has(sid);
  const litSet = new Set(stat.lit);

  let expandedHtml = "";
  if (isExpanded) {
    if (stat.all.length === 0) {
      expandedHtml = `
        <div class="lt-subj-univs">
          <p class="lt-subj-univs-empty">이 조건에서 찾는 대학이 없습니다.</p>
        </div>`;
    } else {
      const renderChips = (uIds) =>
        uIds
          .map((uId) => {
            const uName = D.univ[uId][0];
            const lit = litSet.has(uId);
            return `<span class="lt-univ-pill${lit ? " is-lit" : ""}">${escapeHtml(uName)}</span>`;
          })
          .join("");

      expandedHtml = `
        <div class="lt-subj-univs">
          ${
            stat.core.length > 0
              ? `<div class="lt-subj-univs-block">
                  <span class="lt-subj-univs-label">핵심 (${stat.core.length})</span>
                  <div class="lt-univ-pill-list">${renderChips(stat.core)}</div>
                </div>`
              : ""
          }
          ${
            stat.rec.length > 0
              ? `<div class="lt-subj-univs-block">
                  <span class="lt-subj-univs-label">권장 (${stat.rec.length})</span>
                  <div class="lt-univ-pill-list">${renderChips(stat.rec)}</div>
                </div>`
              : ""
          }
        </div>`;
    }
  }

  return `
    <div class="${cardClasses.join(" ")}" data-subj-id="${sid}">
      <div class="lt-subj-row">
        <button
          type="button"
          class="lt-subj-main"
          data-lt-subj-toggle="${sid}"
          aria-pressed="${isTaken ? "true" : "false"}"
        >
          <span class="lt-subj-top">
            <span class="lt-subj-name">${escapeHtml(name)}</span>
            ${isSuneung ? `<span class="lt-suneung-badge">수능</span>` : ""}
            ${needKind ? `<span class="lt-need-badge lt-need-badge--${needKind}">${escapeHtml(NEED_LABEL[needKind])}</span>` : ""}
          </span>
          <span class="lt-subj-stat">${escapeHtml(statText)}</span>
          ${missingParent != null ? `<span class="lt-subj-prereq">먼저 ${escapeHtml(D.subj[missingParent])}</span>` : ""}
        </button>
        <button
          type="button"
          class="lt-subj-expand${isExpanded ? " is-open" : ""}"
          data-lt-subj-expand="${sid}"
          aria-expanded="${isExpanded ? "true" : "false"}"
          aria-label="${escapeHtml(name)} 찾는 대학 목록 ${isExpanded ? "접기" : "펼치기"}"
        >▾</button>
      </div>
      ${
        needKind === "pick" && pickRawText
          ? `<div class="lt-pick-raw">원문: ${escapeHtml(pickRawText)}</div>`
          : ""
      }
      ${expandedHtml}
    </div>
  `;
}

function renderTreeColumn(D, tiles, selectedTile) {
  const graph = cachedGraph;
  const orderedIds = getOrderedGroupIds(ui.field);

  // 선택된 대학이 필요로 하는 과목이 있는 묶음과 택1 원문 파악
  let selectedPickRaw = "";
  let selectedBannerHtml = "";
  const neededGroups = new Set();

  if (selectedTile) {
    const row = selectedTile.best.row;
    const uName = fmtUnivName(row, D);
    const rIdx = row[7];
    let hasPick = false;
    for (const gid of orderedIds) {
      const grp = graph.groupsById.get(gid);
      for (const sid of grp.members) {
        const nk = need(row, sid, D);
        if (nk) {
          neededGroups.add(gid);
          if (nk === "pick") hasPick = true;
        }
      }
    }
    if (hasPick && rIdx >= 0) {
      selectedPickRaw = D.rule[rIdx][6] || "";
    }
    selectedBannerHtml = `
      <div class="lt-tree-focus-banner">
        <div class="lt-tree-focus-head">
          <span><strong>${escapeHtml(uName)} ${escapeHtml(row[3])}</strong> 과목 불빛 표시 중</span>
          <button type="button" class="lt-text-btn" data-lt-clear-select="true">고정 해제</button>
        </div>
        ${
          selectedPickRaw
            ? `<p class="lt-tree-pick-raw">택1 원문: ${escapeHtml(selectedPickRaw)}</p>`
            : rIdx < 0
              ? `<p class="lt-tree-focus-note">${escapeHtml(selectedTile.best.sub.why)}</p>`
              : ""
        }
      </div>
    `;
  }

  const groupsHtml = orderedIds
    .map((gid) => {
      const grp = graph.groupsById.get(gid);
      const isOpen = ui.openGroups.has(gid) || neededGroups.has(gid);
      const takenCount = grp.members.filter((sid) => ui.taken.has(sid)).length;

      let bodyHtml = "";
      if (isOpen) {
        const renderDesktopSubtree = (sid) => {
          const kids = (graph.childrenOf.get(sid) || []).filter((k) => grp.memberSet.has(k));
          const cardHtml = renderSubjectCard(sid, D, tiles, selectedTile, graph, "");
          if (kids.length === 0) return cardHtml;
          return `
            <div class="lt-branch">
              ${cardHtml}
              <div class="lt-branch-kids">
                ${kids.map((k) => renderDesktopSubtree(k)).join("")}
              </div>
            </div>
          `;
        };

        const rootKids = (graph.childrenOf.get(grp.rootIndex) || []).filter((k) => grp.memberSet.has(k));
        const desktopTreeHtml = `
          <div class="lt-tree-root-row">
            ${renderSubjectCard(grp.rootIndex, D, tiles, selectedTile, graph, "")}
          </div>
          ${
            rootKids.length > 0
              ? `<div class="lt-branch-grid">
                  ${rootKids.map((k) => renderDesktopSubtree(k)).join("")}
                </div>`
              : ""
          }
        `;

        const extrasDesktop =
          grp.extras.length > 0
            ? `<div class="lt-tier lt-tier--extra">
                ${grp.extras.map((sid) => renderSubjectCard(sid, D, tiles, selectedTile, graph, "")).join("")}
              </div>`
            : "";

        const mobileList = grp.dfsList
          .map(({ sid, depth }) => {
            const capped = Math.min(depth, 3);
            return renderSubjectCard(sid, D, tiles, selectedTile, graph, `lt-depth-${capped}`);
          })
          .join("");

        bodyHtml = `
          <div class="lt-group-body" data-lt-group-body="${gid}">
            <svg class="lt-edge-svg" data-lt-svg="${gid}" aria-hidden="true"></svg>
            <div class="lt-tree-desktop">
              ${desktopTreeHtml}
              ${extrasDesktop}
            </div>
            <div class="lt-tree-mobile">
              ${mobileList}
            </div>
          </div>
        `;
      }

      return `
        <section class="lt-group${isOpen ? " is-open" : ""}" data-lt-group="${gid}">
          <button
            type="button"
            class="lt-group-head"
            data-lt-group-toggle="${gid}"
            aria-expanded="${isOpen ? "true" : "false"}"
          >
            <span class="lt-group-title">${escapeHtml(grp.label)}</span>
            <span class="lt-group-meta">들음 ${takenCount}/${grp.members.length}${neededGroups.has(gid) ? " · 필요 과목" : ""}</span>
            <span class="lt-group-caret" aria-hidden="true">${isOpen ? "▴" : "▾"}</span>
          </button>
          ${bodyHtml}
        </section>
      `;
    })
    .join("");

  return `
    <div class="lt-tree-header">
      <div class="lt-legend" aria-label="과목 표시 안내">
        <span class="lt-legend-item"><span class="lt-legend-swatch lt-legend-swatch--all" aria-hidden="true"></span>핵심(필수 적음)</span>
        <span class="lt-legend-item"><span class="lt-legend-swatch lt-legend-swatch--pick" aria-hidden="true"></span>택1(골라 듣기)</span>
        <span class="lt-legend-item"><span class="lt-legend-swatch lt-legend-swatch--rec" aria-hidden="true"></span>권장</span>
      </div>
      <p class="lt-support-note">${escapeHtml(SUPPORT_NOTE)}</p>
      ${selectedBannerHtml}
    </div>
    <div class="lt-groups-list">
      ${groupsHtml}
    </div>
  `;
}

function renderSwitchCell(label, status) {
  const cls = status === "?" ? "q" : status;
  const text = SWITCH_TEXT[status] || "확인";
  return `
    <span class="lt-sw lt-sw--${cls}">
      <span class="lt-sw-name">${escapeHtml(label)}</span>
      <span class="lt-sw-state">${status === "?" ? "? " : ""}${escapeHtml(text)}</span>
    </span>
  `;
}

function buildGradeDetailWhy(L, s) {
  const r = L.row;
  if (r[1] === 2) {
    if (L.g === "?" && r[12]) {
      return `두 자료의 70%선(백분위 ${fmtPct(r[6])} / ${fmtPct(r[12])}) 기준 불이 갈려 확인이 필요합니다.`;
    }
    return `작년 70%선 백분위 ${fmtPct(r[6])} 기준 (입력 백분위 ${fmtPct(s.pct)})`;
  }
  if (L.g === "?" && r[12]) {
    return `두 자료의 70%선(5등급제 ${to5(r[6]).toFixed(2)} / ${to5(r[12]).toFixed(2)}, 9등급제 ${fmt9(r[6])} / ${fmt9(r[12])}) 기준 불이 갈려 입학처 확인이 필요합니다.`;
  }
  return `작년 70%선 ${fmtDualCutoff(r[6], r[1])} 기준 (입력 5등급제 ${s.g5.toFixed(2)}, 9등급제 약 ${to9(s.g5).toFixed(2)})`;
}

function renderDetailPanel(tile, s, D) {
  if (!tile) return "";
  const L = tile.best;
  const r = L.row;
  const uName = fmtUnivName(r, D);
  const uRegion = D.univ[r[0]][1];
  const trackName = D.track[r[2]][0];
  const srcName = D.src[r[13]] || "자료 없음";
  const gunTag = r[1] === 2 && r[10] ? ` · ${r[10]}` : "";
  const quotaText = r[4] ? `${r[4]}명` : "자료 없음";
  const cut50 = r[5] ? fmtDualCutoff(r[5], r[1]) : "자료 없음";
  const cut70 = r[6] ? fmtDualCutoff(r[6], r[1]) : "자료 없음";
  const altLine = r[12] ? fmtAltCutoff(r[6], r[12], r[1]) : "";
  const adv = advice(L, s, D);
  const rule = r[7] >= 0 ? D.rule[r[7]] : null;

  const otherTracksHtml =
    tile.all.length > 1
      ? `
        <div class="lt-detail-tracks">
          <h4 class="lt-detail-subhead">같은 학과의 다른 전형 (${tile.all.length}개)</h4>
          <ul class="lt-track-list">
            ${tile.all
              .map((item) => {
                const ir = item.row;
                const tName = D.track[ir[2]][0];
                const qTxt = ir[4] ? `모집 ${ir[4]}명` : "모집 자료 없음";
                const c70 = fmtDualCutoff(ir[6], ir[1]);
                const c50 = ir[5] ? fmtDualCutoff(ir[5], ir[1]) : "자료 없음";
                const isBest = item === L;
                return `
                  <li class="lt-track-item${isBest ? " is-best" : ""}">
                    <div class="lt-track-top">
                      <span class="lt-track-name">${escapeHtml(tName)}${isBest ? " (대표)" : ""}</span>
                      <span class="lt-status-pill lt-status-pill--${item.st}">${escapeHtml(LAMP_TEXT[item.st])}</span>
                    </div>
                    <div class="lt-track-meta">
                      <span>${escapeHtml(qTxt)}</span>
                      <span>70%선 ${escapeHtml(c70)}</span>
                      <span>50%선 ${escapeHtml(c50)}</span>
                    </div>
                    <div class="lt-switches lt-switches--compact">
                      ${renderSwitchCell("내신", item.g)}
                      ${renderSwitchCell("과목", item.sub.st)}
                      ${renderSwitchCell("최저", item.mn.st)}
                      ${renderSwitchCell("자격", item.q.st)}
                    </div>
                  </li>`;
              })
              .join("")}
          </ul>
        </div>`
      : "";

  const goalKey = getGoalKey(r);
  const isGoal = ui.goals.some((g) => g.key === goalKey);
  const goalFull = !isGoal && ui.goals.length >= 3;
  const goalBtnLabel = isGoal
    ? `목표에서 빼기 (${ui.goals.length}/3)`
    : goalFull
      ? "목표 가득 참 (3/3)"
      : `목표로 담기 (${ui.goals.length}/3)`;

  return `
    <aside class="lt-detail${ui.mobileDetailOpen ? " is-mobile-open" : ""}" id="lt-detail-panel" aria-label="선택한 대학 상세 정보">
      <div class="lt-detail-head">
        <div class="lt-detail-title-wrap">
          <div class="lt-detail-univ-line">
            <h3 class="lt-detail-title">${escapeHtml(uName)} ${escapeHtml(r[3])}</h3>
            <span class="lt-status-pill lt-status-pill--${L.st}">${escapeHtml(LAMP_TEXT[L.st])}</span>
          </div>
          <p class="lt-detail-sub">${escapeHtml(uRegion)}${escapeHtml(gunTag)} · ${escapeHtml(trackName)} · 모집 ${escapeHtml(quotaText)}</p>
        </div>
        <div class="lt-detail-head-actions">
          <button
            type="button"
            class="lt-action-btn lt-goal-pick-btn${isGoal ? " is-active" : ""}"
            data-lt-goal-toggle="true"
            aria-pressed="${isGoal ? "true" : "false"}"
            ${goalFull ? "disabled" : ""}
          >${escapeHtml(goalBtnLabel)}</button>
          <button type="button" class="lt-action-btn lt-mobile-see-subj" data-lt-see-subjects="true">필요한 과목 보기</button>
          <button type="button" class="lt-close-btn" data-lt-clear-select="true" aria-label="상세 닫기">닫기</button>
        </div>
      </div>

      <p class="lt-detail-advice">${escapeHtml(adv)}</p>

      <div class="lt-detail-cutoffs">
        <div class="lt-cutoff-item">
          <span class="lt-cutoff-label">작년 50%선</span>
          <strong class="lt-cutoff-val">${escapeHtml(cut50)}</strong>
        </div>
        <div class="lt-cutoff-item">
          <span class="lt-cutoff-label">작년 70%선</span>
          <strong class="lt-cutoff-val">${escapeHtml(cut70)}</strong>
        </div>
        ${
          altLine
            ? `<div class="lt-cutoff-item lt-cutoff-item--wide">
                <span class="lt-cutoff-label">자료 비교</span>
                <strong class="lt-cutoff-val">${escapeHtml(altLine)}</strong>
              </div>`
            : ""
        }
        <div class="lt-cutoff-item lt-cutoff-item--wide">
          <span class="lt-cutoff-label">자료 연도·출처</span>
          <span class="lt-cutoff-src">2026학년도 · ${escapeHtml(srcName)}</span>
        </div>
      </div>

      <dl class="lt-why-list">
        <div class="lt-why-row">
          <dt>${renderSwitchCell("내신", L.g)}</dt>
          <dd>${escapeHtml(buildGradeDetailWhy(L, s))}</dd>
        </div>
        <div class="lt-why-row">
          <dt>${renderSwitchCell("과목", L.sub.st)}</dt>
          <dd>
            <span>${escapeHtml(L.sub.why)}</span>
            ${r[11] === 1 ? `<span class="lt-inferred-tag">공과대학 줄로 봄</span>` : ""}
            ${rule && rule[6] ? `<div class="lt-raw-rule">핵심 원문: ${escapeHtml(rule[6])}</div>` : ""}
            ${rule && rule[7] ? `<div class="lt-raw-rule">권장 원문: ${escapeHtml(rule[7])}</div>` : ""}
            ${rule && rule[8] ? `<div class="lt-raw-rule">비고: ${escapeHtml(rule[8])}</div>` : ""}
          </dd>
        </div>
        <div class="lt-why-row">
          <dt>${renderSwitchCell("최저", L.mn.st)}</dt>
          <dd>${escapeHtml(L.mn.why)}</dd>
        </div>
        <div class="lt-why-row">
          <dt>${renderSwitchCell("자격", L.q.st)}</dt>
          <dd>${escapeHtml(L.q.why)}</dd>
        </div>
      </dl>

      ${otherTracksHtml}
    </aside>
  `;
}

function renderLampCard(tile, D) {
  const L = tile.best;
  const r = L.row;
  const key = getTileKey(tile);
  const selected = ui.selectedKey === key;
  const uName = fmtUnivName(r, D);
  const trackName = D.track[r[2]][0];
  const gunTag = r[1] === 2 && r[10] ? ` · ${r[10]}` : "";
  const quotaText = r[4] ? `모집 ${r[4]}명` : "모집 자료 없음";
  const cut70 = fmtDualCutoff(r[6], r[1]);
  const altLine = r[12] ? fmtAltCutoff(r[6], r[12], r[1]) : "";

  return `
    <article class="lt-lamp-card lt-lamp--${L.st}${selected ? " is-selected" : ""}">
      <button
        type="button"
        class="lt-lamp-btn"
        data-lt-tile-key="${escapeHtml(key)}"
        aria-pressed="${selected ? "true" : "false"}"
      >
        <div class="lt-lamp-head">
          <div class="lt-lamp-names">
            <span class="lt-lamp-univ">${escapeHtml(uName)}</span>
            <span class="lt-lamp-dept">${escapeHtml(r[3])}</span>
          </div>
          <span class="lt-status-pill lt-status-pill--${L.st}">${escapeHtml(LAMP_TEXT[L.st])}</span>
        </div>

        <div class="lt-lamp-cutoff">
          <span class="lt-lamp-cut-label">작년 70%선</span>
          <strong class="lt-lamp-cut-val">${escapeHtml(cut70)}</strong>
        </div>

        ${altLine ? `<div class="lt-lamp-alt">${escapeHtml(altLine)}</div>` : ""}

        <div class="lt-lamp-meta">
          <span>${escapeHtml(trackName)}${escapeHtml(gunTag)}</span>
          <span>${escapeHtml(quotaText)}</span>
          ${r[11] === 1 ? `<span class="lt-inferred-tag">공과대학 줄로 봄</span>` : ""}
        </div>

        <div class="lt-switches">
          ${renderSwitchCell("내신", L.g)}
          ${renderSwitchCell("과목", L.sub.st)}
          ${renderSwitchCell("최저", L.mn.st)}
          ${renderSwitchCell("자격", L.q.st)}
        </div>

        ${
          L.st === "on" && L.check > 0
            ? `<div class="lt-check-note">확인할 것 ${L.check}개</div>`
            : ""
        }
      </button>
    </article>
  `;
}

function renderBoardColumn(D, s, tiles, selectedTile) {
  const noticeHtml =
    ui.kind === 1
      ? `<div class="lt-jonghap-banner" role="note">${escapeHtml(COMPREHENSIVE_NOTICE)}</div>`
      : "";

  const detailHtml = renderDetailPanel(selectedTile, s, D);

  if (tiles.length === 0) {
    return `
      ${noticeHtml}
      <div class="lt-empty-board">
        <p class="lt-empty-title">현재 조건에 맞는 대학·학과가 없습니다.</p>
        <p class="lt-empty-sub">학과 검색어나 지역·자격 조건을 넓혀 보세요.</p>
      </div>
    `;
  }

  const visible = tiles.slice(0, ui.limit);
  const remaining = tiles.length - visible.length;

  return `
    ${noticeHtml}
    ${detailHtml}
    <div class="lt-lamp-grid">
      ${visible.map((t) => renderLampCard(t, D)).join("")}
    </div>
    ${
      remaining > 0
        ? `<div class="lt-more-wrap">
            <button type="button" class="lt-more-btn" data-lt-load-more="true">
              더 보기 (${Math.min(60, remaining)}개 더 · 남은 ${remaining}곳)
            </button>
          </div>`
        : ""
    }
  `;
}

function renderBottomAdviceText(selectedTile, s, D, counts) {
  if (selectedTile) {
    return advice(selectedTile.best, s, D);
  }
  return `지금 켜진 곳은 ${counts.on}곳입니다. 전구를 누르면 필요한 과목에 불이 들어옵니다.`;
}

function getShareTitle() {
  const kindObj = KIND_OPTIONS.find((k) => k.id === ui.kind) || KIND_OPTIONS[0];
  const target = ui.dept.trim()
    ? ui.dept.trim()
    : ui.field
      ? `${ui.field} 계열`
      : "전체 학과";
  return `${target} · ${kindObj.fullLabel}`;
}

function getSelectedNeedGroups(selectedTile, D) {
  if (!selectedTile) return null;
  const r = selectedTile.best.row;
  const all = [];
  const pick = [];
  const rec = [];
  for (let sid = 0; sid < D.subj.length; sid++) {
    const nk = need(r, sid, D);
    if (nk === "all") all.push(D.subj[sid]);
    else if (nk === "pick") pick.push(D.subj[sid]);
    else if (nk === "rec") rec.push(D.subj[sid]);
  }
  const pickRaw = pick.length > 0 && r[7] >= 0 ? D.rule[r[7]][6] || "" : "";
  return {
    univ: fmtUnivName(r, D),
    dept: r[3],
    all,
    pick,
    rec,
    pickRaw,
  };
}

function renderPrintSheetHtml(D, tiles, counts, selectedTile) {
  const title = getShareTitle();
  const top12 = tiles.filter((t) => t.best.st === "on" || t.best.st === "near").slice(0, 12);
  const needInfo = getSelectedNeedGroups(selectedTile, D);

  const regionLine =
    ui.regions.size > 0 ? `지역: ${[...ui.regions].join(", ")}` : "지역: 전국";

  const rowsHtml =
    top12.length > 0
      ? top12
          .map((t) => {
            const r = t.best.row;
            const uName = fmtUnivName(r, D);
            const cut = fmtDualCutoff(r[6], r[1]);
            const stText = LAMP_TEXT[t.best.st];
            return `
              <li class="lt-print-item">
                <span class="lt-print-u">${escapeHtml(uName)} ${escapeHtml(r[3])}</span>
                <span class="lt-print-cut">${escapeHtml(cut)}</span>
                <span class="lt-print-st lt-print-st--${t.best.st}">${escapeHtml(stText)}</span>
              </li>`;
          })
          .join("")
      : `<li class="lt-print-empty">현재 조건에서 켜짐 또는 거의 상태인 대학이 없습니다.</li>`;

  let needHtml = "";
  if (needInfo && (needInfo.all.length || needInfo.pick.length || needInfo.rec.length)) {
    const chips = [
      ...needInfo.all.map((n) => `<span class="lt-print-chip lt-print-chip--all">핵심 · ${escapeHtml(n)}</span>`),
      ...needInfo.pick.map((n) => `<span class="lt-print-chip lt-print-chip--pick">택1 · ${escapeHtml(n)}</span>`),
      ...needInfo.rec.map((n) => `<span class="lt-print-chip lt-print-chip--rec">권장 · ${escapeHtml(n)}</span>`),
    ].join("");
    needHtml = `
      <div class="lt-print-need">
        <h3 class="lt-print-subhead">${escapeHtml(needInfo.univ)} ${escapeHtml(needInfo.dept)} 필요 과목</h3>
        <div class="lt-print-chips">${chips}</div>
        ${needInfo.pickRaw ? `<p class="lt-print-raw">택1 원문: ${escapeHtml(needInfo.pickRaw)}</p>` : ""}
      </div>
    `;
  }

  return `
    <div class="lt-print-card">
      <div class="lt-print-head">
        <span class="lt-print-brand">${BRAND_NAME}</span>
        <h2 class="lt-print-title">입시 테크트리 · ${escapeHtml(title)}</h2>
        <p class="lt-print-meta">${escapeHtml(regionLine)}</p>
      </div>
      <div class="lt-print-counts">
        <span>켜짐 <strong>${counts.on}</strong></span>
        <span>·</span>
        <span>거의 <strong>${counts.near}</strong></span>
        <span>·</span>
        <span>꺼짐 <strong>${counts.off}</strong></span>
      </div>
      ${needHtml}
      <div class="lt-print-list-wrap">
        <h3 class="lt-print-subhead">켜짐·거의 대학 (최대 12곳)</h3>
        <ul class="lt-print-list">
          ${rowsHtml}
        </ul>
      </div>
      <div class="lt-print-foot">
        <p class="lt-print-disc">${escapeHtml(DISCLAIMER_LINE)}</p>
        <p class="lt-print-src">${escapeHtml(SOURCE_LINE)}</p>
        <p class="lt-print-mark">${BRAND_NAME}</p>
      </div>
    </div>
  `;
}

// ============================================================
// 밝은 공유 PNG 한 장 (1080 × 1350) — Canvas 직접 그리기
// 내신 숫자·수능 등급·이름·학교 미포함
// ============================================================
function fitText(ctx, text, maxWidth) {
  const s = String(text || "");
  if (ctx.measureText(s).width <= maxWidth) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(s.slice(0, mid) + "…").width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return s.slice(0, Math.max(1, lo)) + "…";
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const chars = Array.from(String(text || ""));
  const lines = [];
  let cur = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = cur + ch;
    if (ctx.measureText(next).width > maxWidth && cur) {
      if (lines.length + 1 >= maxLines) {
        lines.push(fitText(ctx, cur + chars.slice(i).join(""), maxWidth));
        return lines;
      }
      lines.push(cur);
      cur = ch === " " ? "" : ch;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function buildSharePngDataUrl(D) {
  ensureInitialized(D);
  const { tiles, counts, selectedTile } = computeSnapshot(D);
  const W = 1080;
  const H = 1350;
  const PAD = 56;
  const INNER_W = W - PAD * 2;
  const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // 1. 밝은 종이 바탕 (#FFF8F5)
  ctx.fillStyle = "#FFF8F5";
  ctx.fillRect(0, 0, W, H);

  // 바깥 여백 테두리
  ctx.strokeStyle = "#E2D8D2";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 20);
  ctx.stroke();

  // 2. 상단 헤더
  let y = 64;
  ctx.fillStyle = "#143529";
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText(`${BRAND_NAME} · 입시 테크트리`, PAD, y);

  y += 48;
  ctx.fillStyle = "#1F1B17";
  ctx.font = `800 38px ${FONT}`;
  ctx.fillText(fitText(ctx, getShareTitle(), INNER_W), PAD, y);

  if (ui.regions.size > 0) {
    y += 30;
    ctx.fillStyle = "#5A5248";
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText(fitText(ctx, `선택 지역: ${[...ui.regions].join(", ")}`, INNER_W), PAD, y);
  }

  // 3. 숫자 세 개 배지
  y += 28;
  const badges = [
    { label: `켜짐 ${counts.on}`, bg: "#FFF1CE", border: "#D49412", text: "#5C3C00" },
    { label: `거의 ${counts.near}`, bg: "#FFF8EB", border: "#D8B36A", text: "#6E4D08" },
    { label: `꺼짐 ${counts.off}`, bg: "#F2ECE6", border: "#CFC5BC", text: "#554D45" },
  ];
  let bx = PAD;
  for (const b of badges) {
    ctx.font = `700 24px ${FONT}`;
    const bw = Math.max(150, Math.ceil(ctx.measureText(b.label).width) + 44);
    drawRoundedRect(ctx, bx, y, bw, 50, 12);
    ctx.fillStyle = b.bg;
    ctx.fill();
    ctx.strokeStyle = b.border;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = b.text;
    ctx.fillText(b.label, bx + 22, y + 33);
    bx += bw + 14;
  }
  y += 74;

  // 4. 고른 대학이 있으면 필요한 과목 상자
  const needInfo = getSelectedNeedGroups(selectedTile, D);
  if (needInfo && (needInfo.all.length || needInfo.pick.length || needInfo.rec.length)) {
    const items = [
      ...needInfo.all.map((n) => ({ kind: "all", text: `핵심 · ${n}` })),
      ...needInfo.pick.map((n) => ({ kind: "pick", text: `택1 · ${n}` })),
      ...needInfo.rec.map((n) => ({ kind: "rec", text: `권장 · ${n}` })),
    ].slice(0, 10);

    const rawLines = needInfo.pickRaw
      ? wrapLines(ctx, `택1 원문: ${needInfo.pickRaw}`, INNER_W - 40, 2)
      : [];

    // 칩 줄 수 계산
    ctx.font = `600 20px ${FONT}`;
    let chipRows = 1;
    let cx = 0;
    for (const it of items) {
      const cw = Math.ceil(ctx.measureText(it.text).width) + 28;
      if (cx + cw > INNER_W - 40 && cx > 0) {
        chipRows += 1;
        cx = 0;
      }
      cx += cw + 10;
    }
    const boxH = 54 + chipRows * 42 + (rawLines.length ? rawLines.length * 26 + 12 : 0) + 14;

    drawRoundedRect(ctx, PAD, y, INNER_W, boxH, 14);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = "#D9CEC3";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#1F1B17";
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText(
      fitText(ctx, `${needInfo.univ} ${needInfo.dept} 필요 과목`, INNER_W - 40),
      PAD + 20,
      y + 34
    );

    let drawX = PAD + 20;
    let drawY = y + 50;
    ctx.font = `600 19px ${FONT}`;
    for (const it of items) {
      const cw = Math.ceil(ctx.measureText(it.text).width) + 26;
      if (drawX + cw > PAD + INNER_W - 20 && drawX > PAD + 20) {
        drawX = PAD + 20;
        drawY += 42;
      }
      drawRoundedRect(ctx, drawX, drawY, cw, 34, 8);
      if (it.kind === "all") {
        ctx.fillStyle = "#FFF3D1";
        ctx.fill();
        ctx.setLineDash([]);
        ctx.strokeStyle = "#B87A00";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = "#4D3200";
      } else if (it.kind === "pick") {
        ctx.fillStyle = "#EAF8F0";
        ctx.fill();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = "#1F7A4D";
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#144D30";
      } else {
        ctx.fillStyle = "#FBF6EC";
        ctx.fill();
        ctx.setLineDash([]);
        ctx.strokeStyle = "#C9A45C";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#5B4620";
      }
      ctx.fillText(it.text, drawX + 13, drawY + 23);
      drawX += cw + 10;
    }

    if (rawLines.length > 0) {
      let ry = drawY + 56;
      ctx.fillStyle = "#2E4F3D";
      ctx.font = `500 18px ${FONT}`;
      for (const ln of rawLines) {
        ctx.fillText(ln, PAD + 20, ry);
        ry += 24;
      }
    }

    y += boxH + 22;
  }

  // 5. 켜짐 + 거의 대학 최대 12곳 (2열 카드 그리드)
  const FOOTER_Y = 1170;
  ctx.fillStyle = "#1F1B17";
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText("켜짐·거의 대학 (최대 12곳)", PAD, y + 4);
  y += 22;

  const top12 = tiles.filter((t) => t.best.st === "on" || t.best.st === "near").slice(0, 12);

  if (top12.length === 0) {
    drawRoundedRect(ctx, PAD, y, INNER_W, 110, 14);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = "#E2D8D2";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#5A5248";
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText("현재 조건에서 켜짐 또는 거의 상태인 대학이 없습니다.", PAD + 24, y + 62);
  } else {
    const colGap = 18;
    const rowGap = 12;
    const cardW = Math.floor((INNER_W - colGap) / 2);
    const numRows = Math.ceil(top12.length / 2);
    const availH = FOOTER_Y - 24 - y;
    const cardH = Math.min(118, Math.max(82, Math.floor((availH - rowGap * (numRows - 1)) / numRows)));

    for (let i = 0; i < top12.length; i++) {
      const t = top12[i];
      const r = t.best.row;
      const col = i % 2;
      const rowIdx = Math.floor(i / 2);
      const cx = PAD + col * (cardW + colGap);
      const cy = y + rowIdx * (cardH + rowGap);
      const isOn = t.best.st === "on";

      drawRoundedRect(ctx, cx, cy, cardW, cardH, 12);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = isOn ? "#D49412" : "#D6C4A0";
      ctx.lineWidth = isOn ? 2.2 : 1.5;
      ctx.stroke();

      // 상태 배지
      const stLabel = LAMP_TEXT[t.best.st];
      const pillW = 62;
      drawRoundedRect(ctx, cx + cardW - pillW - 14, cy + 12, pillW, 28, 8);
      ctx.fillStyle = isOn ? "#FFF1CE" : "#F8F1E3";
      ctx.fill();
      ctx.fillStyle = isOn ? "#5C3C00" : "#6E4D08";
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(stLabel, cx + cardW - pillW - 14 + 15, cy + 32);

      // 대학 이름
      ctx.fillStyle = "#1F1B17";
      ctx.font = `700 21px ${FONT}`;
      ctx.fillText(fitText(ctx, fmtUnivName(r, D), cardW - pillW - 36), cx + 16, cy + 34);

      // 학과 이름
      ctx.fillStyle = "#414844";
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(fitText(ctx, r[3], cardW - 32), cx + 16, cy + 59);

      // 두 등급제 합격선
      const cutStr = fmtDualCutoff(r[6], r[1]);
      ctx.fillStyle = "#143529";
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(fitText(ctx, `70%선 ${cutStr}`, cardW - 32), cx + 16, cy + cardH - 14);
    }
  }

  // 6. 하단 푸터 (출처 · 안내 문장 · WONSUMMER STUDIO)
  ctx.strokeStyle = "#DDD2C7";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, FOOTER_Y);
  ctx.lineTo(W - PAD, FOOTER_Y);
  ctx.stroke();

  let fy = FOOTER_Y + 34;
  ctx.fillStyle = "#1F1B17";
  ctx.font = `700 21px ${FONT}`;
  ctx.fillText(fitText(ctx, DISCLAIMER_LINE, INNER_W), PAD, fy);

  fy += 30;
  ctx.fillStyle = "#5A5248";
  ctx.font = `500 17px ${FONT}`;
  const srcLines = wrapLines(ctx, SOURCE_LINE, INNER_W, 2);
  for (const ln of srcLines) {
    ctx.fillText(ln, PAD, fy);
    fy += 24;
  }

  ctx.fillStyle = "#143529";
  ctx.font = `800 20px ${FONT}`;
  ctx.fillText(BRAND_NAME, PAD, H - 46);

  return canvas.toDataURL("image/png");
}

// ============================================================
// SVG 연결선 그리기 (CSS 클래스만 사용, 인라인 style 0개)
// ============================================================
function drawAllGroupEdges(rootEl) {
  if (!cachedGraph) return;
  const groupBodies = rootEl.querySelectorAll("[data-lt-group-body]");
  for (const bodyEl of groupBodies) {
    const gid = bodyEl.getAttribute("data-lt-group-body");
    const svg = bodyEl.querySelector(`[data-lt-svg="${gid}"]`);
    const grp = cachedGraph.groupsById.get(gid);
    if (!svg || !grp) continue;

    // 모바일에서는 SVG 숨김 상태이므로 그리지 않음
    const desktopEl = bodyEl.querySelector(".lt-tree-desktop");
    if (!desktopEl || desktopEl.offsetParent === null) {
      svg.textContent = "";
      continue;
    }

    const bodyRect = bodyEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(bodyRect.width));
    const h = Math.max(1, Math.round(bodyRect.height));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));

    const frag = document.createDocumentFragment();
    for (const [fromId, toId] of grp.edges) {
      const fromEl = desktopEl.querySelector(`[data-subj-id="${fromId}"]`);
      const toEl = desktopEl.querySelector(`[data-subj-id="${toId}"]`);
      if (!fromEl || !toEl) continue;

      const r1 = fromEl.getBoundingClientRect();
      const r2 = toEl.getBoundingClientRect();
      const x1 = r1.left - bodyRect.left + r1.width / 2;
      const y1 = r1.bottom - bodyRect.top;
      const x2 = r2.left - bodyRect.left + r2.width / 2;
      const y2 = r2.top - bodyRect.top;
      const midY = (y1 + y2) / 2;

      const lit = ui.taken.has(fromId) && ui.taken.has(toId);
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute(
        "d",
        `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
      );
      path.setAttribute("class", lit ? "lt-edge lt-edge--lit" : "lt-edge lt-edge--dim");
      frag.appendChild(path);
    }

    svg.textContent = "";
    svg.appendChild(frag);
  }
}

// ============================================================
// 전체 렌더 및 부분 갱신
// ============================================================
function renderModeTabs() {
  const tabs = [
    { id: "board", label: "전구판" },
    { id: "choose", label: "과목 고르기" },
    { id: "process", label: "판단 순서" },
  ];
  const btns = tabs
    .map(
      (t) => `
      <button
        type="button"
        role="tab"
        class="lt-mode-tab${ui.activeTab === t.id ? " is-active" : ""}"
        data-lt-mode="${escapeHtml(t.id)}"
        aria-selected="${ui.activeTab === t.id ? "true" : "false"}"
      >${escapeHtml(t.label)}</button>`
    )
    .join("");

  return `
    <div class="lt-mode-bar" id="lt-mode-bar">
      <div class="lt-mode-tabs" role="tablist" aria-label="입시 테크트리 기능 전환">
        ${btns}
      </div>
      <p class="lt-memory-note">${escapeHtml(MEMORY_NOTE)}</p>
    </div>
  `;
}

function renderBoardTabBody(D) {
  const { s, tiles, counts, selectedTile } = computeSnapshot(D);
  return `
    ${renderTopBar(D, counts)}

    <div class="lt-mobile-tabs" role="tablist" aria-label="모바일 화면 전환">
      <button
        type="button"
        role="tab"
        class="lt-tab-btn${ui.mobileTab === "board" ? " is-active" : ""}"
        data-lt-tab="board"
        aria-selected="${ui.mobileTab === "board" ? "true" : "false"}"
      >대학 불 (${tiles.length})</button>
      <button
        type="button"
        role="tab"
        class="lt-tab-btn${ui.mobileTab === "tree" ? " is-active" : ""}"
        data-lt-tab="tree"
        aria-selected="${ui.mobileTab === "tree" ? "true" : "false"}"
      >과목 나무</button>
    </div>

    <div class="lt-workspace lt-tab--${ui.mobileTab}">
      <div class="lt-tree-col" id="lt-tree-col" aria-label="과목 나무">
        ${renderTreeColumn(D, tiles, selectedTile)}
      </div>
      <div class="lt-board-col" id="lt-board-col" aria-label="대학 전구판">
        ${renderBoardColumn(D, s, tiles, selectedTile)}
      </div>
    </div>

    <footer class="lt-bottom-bar" aria-label="안내 및 출처">
      <p class="lt-bottom-advice" id="lt-bottom-advice">${escapeHtml(renderBottomAdviceText(selectedTile, s, D, counts))}</p>
      <p class="lt-bottom-disc">${escapeHtml(DISCLAIMER_LINE)}</p>
      <p class="lt-bottom-src">${escapeHtml(SOURCE_LINE)} · ${BRAND_NAME}</p>
    </footer>

    <section class="lt-print-sheet" id="lt-print-sheet" aria-hidden="true">
      ${renderPrintSheetHtml(D, tiles, counts, selectedTile)}
    </section>
  `;
}

function renderActiveTabPanel(D) {
  if (ui.activeTab === "choose") {
    return renderChooseTab(ui, D);
  }
  if (ui.activeTab === "process") {
    return renderProcessTab(ui, D);
  }
  return renderBoardTabBody(D);
}

function observeTreeColumn(rootEl) {
  if (activeResizeObserver) {
    activeResizeObserver.disconnect();
    activeResizeObserver = null;
  }
  if (typeof ResizeObserver === "function") {
    const treeCol = rootEl.querySelector("#lt-tree-col");
    if (treeCol) {
      activeResizeObserver = new ResizeObserver(() => {
        drawAllGroupEdges(rootEl);
      });
      activeResizeObserver.observe(treeCol);
    }
  }
}

function rerenderTabPanel(rootEl, D) {
  rootEl.querySelectorAll("[data-lt-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-lt-mode") === ui.activeTab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  const panel = rootEl.querySelector("#lt-tab-panel");
  if (panel) {
    panel.innerHTML = renderActiveTabPanel(D);
  }
  if (ui.activeTab === "board") {
    observeTreeColumn(rootEl);
    window.requestAnimationFrame(() => drawAllGroupEdges(rootEl));
  } else if (activeResizeObserver) {
    activeResizeObserver.disconnect();
    activeResizeObserver = null;
  }
}

export function renderLampTreeView(data) {
  if (!data?.lampTree) {
    if (data?.lampTreeStatus === "error") {
      return `
        <section class="lt-root lt-state-box" aria-label="입시 테크트리">
          <h1 class="lt-title">입시 테크트리</h1>
          <p class="lt-state-msg">자료 파일을 불러오지 못했습니다.</p>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-retry="true">다시 불러오기</button>
        </section>
      `;
    }
    return `
      <section class="lt-root lt-state-box" aria-label="입시 테크트리">
        <h1 class="lt-title">입시 테크트리</h1>
        <p class="lt-state-msg">테크트리 자료를 불러오고 있습니다…</p>
      </section>
    `;
  }

  const D = data.lampTree;
  ensureInitialized(D);

  return `
    <section class="lt-root" id="lt-root" aria-label="입시 테크트리">
      <h1 class="sr-only">입시 테크트리</h1>
      ${renderModeTabs()}
      <div class="lt-tab-panel" id="lt-tab-panel">
        ${renderActiveTabPanel(D)}
      </div>
    </section>
  `;
}

function updateDynamic(rootEl, D, opts = {}) {
  const { s, tiles, counts, selectedTile } = computeSnapshot(D);

  const readoutEl = rootEl.querySelector("#lt-grade-readout");
  if (readoutEl) readoutEl.innerHTML = renderGradeReadoutHtml();

  const countsEl = rootEl.querySelector("#lt-counts");
  if (countsEl) countsEl.innerHTML = renderCountsHtml(counts);

  const condStrip = rootEl.querySelector("#lt-mobile-cond-strip");
  if (condStrip) condStrip.textContent = renderFilterConditionSummary();

  const boardTabBtn = rootEl.querySelector('[data-lt-tab="board"]');
  if (boardTabBtn) boardTabBtn.textContent = `대학 불 (${tiles.length})`;

  const treeCol = rootEl.querySelector("#lt-tree-col");
  if (treeCol) treeCol.innerHTML = renderTreeColumn(D, tiles, selectedTile);

  const boardCol = rootEl.querySelector("#lt-board-col");
  if (boardCol) boardCol.innerHTML = renderBoardColumn(D, s, tiles, selectedTile);

  const advEl = rootEl.querySelector("#lt-bottom-advice");
  if (advEl) advEl.textContent = renderBottomAdviceText(selectedTile, s, D, counts);

  if (!opts.skipPrint) {
    const printEl = rootEl.querySelector("#lt-print-sheet");
    if (printEl) printEl.innerHTML = renderPrintSheetHtml(D, tiles, counts, selectedTile);
  }

  window.requestAnimationFrame(() => drawAllGroupEdges(rootEl));
}

function syncTopBarControls(rootEl) {
  // 전형 단추
  rootEl.querySelectorAll("[data-lt-kind]").forEach((btn) => {
    const active = Number(btn.getAttribute("data-lt-kind")) === ui.kind;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  // 슬라이더 범위·값 동기화
  const slider = rootEl.querySelector("[data-lt-slider]");
  if (slider) {
    if (ui.kind === 2) {
      slider.min = "0";
      slider.max = "100";
      slider.step = "1";
      slider.value = String(ui.pct);
      slider.setAttribute("aria-label", "정시 백분위 슬라이더");
    } else {
      slider.min = "1";
      slider.max = "5";
      slider.step = "0.05";
      slider.value = ui.g5.toFixed(2);
      slider.setAttribute("aria-label", "5등급제 내신 슬라이더");
    }
  }

  // 학과 입력창 동기화 (포커스 없는 입력창 포함)
  rootEl.querySelectorAll("[data-lt-dept]").forEach((inp) => {
    if (document.activeElement !== inp && inp.value !== ui.dept) {
      inp.value = ui.dept;
    }
  });
  rootEl.querySelectorAll("[data-lt-dept-clear]").forEach((btn) => {
    btn.hidden = !ui.dept;
  });

  // 계열 단추
  rootEl.querySelectorAll("[data-lt-field]").forEach((btn) => {
    const active = btn.getAttribute("data-lt-field") === ui.field;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  // 지역 단추
  rootEl.querySelectorAll("[data-lt-region]").forEach((btn) => {
    const active = ui.regions.has(btn.getAttribute("data-lt-region"));
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  // 자격 단추
  rootEl.querySelectorAll("[data-lt-qual]").forEach((btn) => {
    const active = ui.quals.has(Number(btn.getAttribute("data-lt-qual")));
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  // 수능 5칸 + 한국사(선택) 상태
  const snComplete = Boolean(getValidSn());
  const snFilled = CSAT_FIELDS.filter(({ key }) => ui.snInputs[key] !== "").length;
  const snHint = rootEl.querySelector("#lt-csat-hint");
  if (snHint) {
    snHint.textContent = getSnHintText(snComplete, snFilled);
  }
  const snClear = rootEl.querySelector("[data-lt-sn-clear]");
  if (snClear) snClear.hidden = !hasAnySnInput();

  // 더 넣기 패널
  const moreBadgeCount = ui.quals.size + (snComplete ? 1 : 0);
  const moreBtn = rootEl.querySelector("[data-lt-toggle-more]");
  const morePanel = rootEl.querySelector("#lt-more-panel");
  if (moreBtn) {
    moreBtn.classList.toggle("is-active", ui.moreOpen);
    moreBtn.setAttribute("aria-expanded", ui.moreOpen ? "true" : "false");
    moreBtn.textContent = `더 넣기${moreBadgeCount > 0 ? ` (${moreBadgeCount})` : ""}`;
  }
  if (morePanel) morePanel.classList.toggle("is-open", ui.moreOpen);

  // 모바일 조건 서랍
  const mobBtn = rootEl.querySelector("[data-lt-toggle-mobile-filters]");
  const drawer = rootEl.querySelector("#lt-filter-drawer");
  if (mobBtn) {
    mobBtn.classList.toggle("is-active", ui.mobileFiltersOpen);
    mobBtn.setAttribute("aria-expanded", ui.mobileFiltersOpen ? "true" : "false");
    mobBtn.textContent = ui.mobileFiltersOpen ? "조건 ▴" : "조건 ▾";
  }
  if (drawer) drawer.classList.toggle("is-open", ui.mobileFiltersOpen);

  // 모바일 탭
  const ws = rootEl.querySelector(".lt-workspace");
  if (ws) {
    ws.classList.toggle("lt-tab--board", ui.mobileTab === "board");
    ws.classList.toggle("lt-tab--tree", ui.mobileTab === "tree");
  }
  rootEl.querySelectorAll("[data-lt-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-lt-tab") === ui.mobileTab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
}

export function mountLampTreeView(container, data, callbacks = {}) {
  const rootEl = container.querySelector(".lt-root");
  if (!rootEl) return;

  // 이전 관찰자·리스너 정리
  if (activeResizeObserver) {
    activeResizeObserver.disconnect();
    activeResizeObserver = null;
  }
  if (activeBeforePrint) {
    window.removeEventListener("beforeprint", activeBeforePrint);
    activeBeforePrint = null;
  }

  // 재시도 버튼만 있는 오류 화면
  const retryBtn = rootEl.querySelector("[data-lt-retry]");
  if (retryBtn) {
    retryBtn.addEventListener("click", () => {
      if (typeof callbacks.onRetry === "function") callbacks.onRetry();
    });
    return;
  }

  const D = data?.lampTree;
  if (!D) return;
  ensureInitialized(D);

  let composing = false;

  rootEl.addEventListener("compositionstart", () => {
    composing = true;
  });

  rootEl.addEventListener("compositionend", (e) => {
    composing = false;
    const deptInput = e.target?.closest?.("[data-lt-dept]");
    if (deptInput) {
      ui.dept = deptInput.value;
      if (ui.dept.trim()) ui.field = null;
      ui.limit = 60;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
    }
  });

  rootEl.addEventListener("input", (e) => {
    const midInp = e.target?.closest?.("[data-lt-proc-mid]");
    if (midInp) {
      const term = midInp.getAttribute("data-lt-proc-term");
      const idx = Number(midInp.getAttribute("data-lt-proc-idx"));
      const field = midInp.getAttribute("data-lt-proc-mid");
      if (ui.proc.midRows[term]?.[idx]) {
        ui.proc.midRows[term][idx][field] = midInp.value;
        const tr = midInp.closest("tr");
        const gCell = tr?.querySelector(".lt-tbl-grade");
        if (gCell) {
          const r = Number(ui.proc.midRows[term][idx].rank);
          const n = Number(ui.proc.midRows[term][idx].n);
          gCell.textContent =
            Number.isFinite(r) && Number.isFinite(n) && r > 0 && n > 0 && r <= n
              ? `${gradeOf(r, n)}등급`
              : "—";
        }
      }
      return;
    }

    const finInp = e.target?.closest?.("[data-lt-proc-fin]");
    if (finInp && finInp.tagName === "INPUT") {
      const term = finInp.getAttribute("data-lt-proc-term");
      const idx = Number(finInp.getAttribute("data-lt-proc-idx"));
      const field = finInp.getAttribute("data-lt-proc-fin");
      if (ui.proc.finRows[term]?.[idx]) {
        ui.proc.finRows[term][idx][field] = finInp.value;
      }
      return;
    }

    const leftInp = e.target?.closest?.("[data-lt-proc-left]");
    if (leftInp) {
      const term = leftInp.getAttribute("data-lt-proc-left");
      ui.proc.left[term] = leftInp.value;
      return;
    }

    const rankInp = e.target?.closest?.("[data-lt-rank-field]");
    if (rankInp && rankInp.tagName === "INPUT") {
      const idx = Number(rankInp.getAttribute("data-lt-rank-idx"));
      const field = rankInp.getAttribute("data-lt-rank-field");
      if (ui.chooseRanks[idx]) {
        ui.chooseRanks[idx][field] = rankInp.value;
        const rowEl = rankInp.closest("[data-lt-rank-row]");
        const pctEl = rowEl?.querySelector(".lt-rank-pct");
        if (pctEl) {
          const rv = Number(ui.chooseRanks[idx].rank);
          const nv = Number(ui.chooseRanks[idx].n);
          pctEl.textContent =
            Number.isFinite(rv) && Number.isFinite(nv) && rv > 0 && nv > 0 && rv <= nv
              ? `상위 ${((rv / nv) * 100).toFixed(1)}%`
              : "미계산";
        }
      }
      return;
    }

    const slider = e.target?.closest?.("[data-lt-slider]");
    if (slider) {
      const val = Number(slider.value);
      if (ui.kind === 2) ui.pct = Math.max(0, Math.min(100, val));
      else ui.g5 = Math.max(1, Math.min(5, Math.round(val * 100) / 100));
      updateDynamic(rootEl, D, { skipPrint: true });
      return;
    }

    if (composing) return;
    const deptInput = e.target?.closest?.("[data-lt-dept]");
    if (deptInput) {
      ui.dept = deptInput.value;
      if (ui.dept.trim()) ui.field = null;
      ui.limit = 60;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
    }
  });

  rootEl.addEventListener("change", (e) => {
    const midEl = e.target?.closest?.("[data-lt-proc-mid]");
    if (midEl) {
      const term = midEl.getAttribute("data-lt-proc-term");
      const idx = Number(midEl.getAttribute("data-lt-proc-idx"));
      const field = midEl.getAttribute("data-lt-proc-mid");
      if (ui.proc.midRows[term]?.[idx]) {
        ui.proc.midRows[term][idx][field] = midEl.value;
        ui.proc.copiedStep = null;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    const finEl = e.target?.closest?.("[data-lt-proc-fin]");
    if (finEl) {
      const term = finEl.getAttribute("data-lt-proc-term");
      const idx = Number(finEl.getAttribute("data-lt-proc-idx"));
      const field = finEl.getAttribute("data-lt-proc-fin");
      if (ui.proc.finRows[term]?.[idx]) {
        ui.proc.finRows[term][idx][field] = finEl.value;
        ui.proc.copiedStep = null;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    const leftEl = e.target?.closest?.("[data-lt-proc-left]");
    if (leftEl) {
      const term = leftEl.getAttribute("data-lt-proc-left");
      ui.proc.left[term] = leftEl.value;
      ui.proc.copiedStep = null;
      rerenderTabPanel(rootEl, D);
      return;
    }

    const mockEl = e.target?.closest?.("[data-lt-proc-mock]");
    if (mockEl) {
      const key = mockEl.getAttribute("data-lt-proc-mock");
      const stepName = mockEl.getAttribute("data-lt-proc-step");
      if (!ui.proc.mock[stepName]) {
        ui.proc.mock[stepName] = { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" };
      }
      ui.proc.mock[stepName][key] = mockEl.value;
      ui.proc.copiedStep = null;
      rerenderTabPanel(rootEl, D);
      return;
    }

    const rankField = e.target?.closest?.("[data-lt-rank-field]");
    if (rankField) {
      const idx = Number(rankField.getAttribute("data-lt-rank-idx"));
      const field = rankField.getAttribute("data-lt-rank-field");
      if (ui.chooseRanks[idx]) {
        ui.chooseRanks[idx][field] = rankField.value;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    const slider = e.target?.closest?.("[data-lt-slider]");
    if (slider) {
      // 슬라이더를 놓았을 때 인쇄용 시트도 최신화
      const { tiles, counts, selectedTile } = computeSnapshot(D);
      const printEl = rootEl.querySelector("#lt-print-sheet");
      if (printEl) printEl.innerHTML = renderPrintSheetHtml(D, tiles, counts, selectedTile);
      return;
    }

    const snSelect = e.target?.closest?.("[data-lt-sn]");
    if (snSelect) {
      const key = snSelect.getAttribute("data-lt-sn");
      ui.snInputs[key] = snSelect.value;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
    }
  });

  rootEl.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("button");
    if (!btn) return;

    if (btn.hasAttribute("data-lt-mode")) {
      const nextMode = btn.getAttribute("data-lt-mode");
      if (nextMode && ui.activeTab !== nextMode) {
        ui.activeTab = nextMode;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-go-board")) {
      ui.activeTab = "board";
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-goal-toggle")) {
      const { selectedTile } = computeSnapshot(D);
      if (selectedTile) {
        const r = selectedTile.best.row;
        const gk = getGoalKey(r);
        const existingIdx = ui.goals.findIndex((g) => g.key === gk);
        if (existingIdx >= 0) {
          ui.goals.splice(existingIdx, 1);
        } else if (ui.goals.length < 3) {
          ui.goals.push({ key: gk, tileKey: getTileKey(selectedTile), row: r });
        }
        updateDynamic(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-goal-remove")) {
      const gk = btn.getAttribute("data-lt-goal-remove");
      ui.goals = ui.goals.filter((g) => g.key !== gk);
      rerenderTabPanel(rootEl, D);
      return;
    }

    // 판단 순서 탭 이벤트
    if (btn.hasAttribute("data-lt-proc-step-idx")) {
      const idx = Number(btn.getAttribute("data-lt-proc-step-idx"));
      if (Number.isInteger(idx) && idx >= 0 && idx < STEP.length) {
        ui.proc.stepIdx = idx;
        ui.proc.copiedStep = null;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-mid-add")) {
      const term = btn.getAttribute("data-lt-proc-mid-add");
      if (!ui.proc.midRows[term]) ui.proc.midRows[term] = [];
      ui.proc.midRows[term].push({ name: "", rank: "", n: "", c: "" });
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-mid-del")) {
      const term = btn.getAttribute("data-lt-proc-term");
      const idx = Number(btn.getAttribute("data-lt-proc-mid-del"));
      if (ui.proc.midRows[term] && Number.isInteger(idx)) {
        ui.proc.midRows[term].splice(idx, 1);
        ui.proc.copiedStep = null;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-fin-add")) {
      const term = btn.getAttribute("data-lt-proc-fin-add");
      if (!ui.proc.finRows[term]) ui.proc.finRows[term] = [];
      ui.proc.finRows[term].push({ name: "", rank: "", n: "", g: "", c: "" });
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-fin-del")) {
      const term = btn.getAttribute("data-lt-proc-term");
      const idx = Number(btn.getAttribute("data-lt-proc-fin-del"));
      if (ui.proc.finRows[term] && Number.isInteger(idx)) {
        ui.proc.finRows[term].splice(idx, 1);
        ui.proc.copiedStep = null;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-plan-add")) {
      const nx = btn.getAttribute("data-lt-proc-plan-add");
      const sel = rootEl.querySelector("#lt-proc-plan-add-sel");
      const val = sel?.value;
      if (nx && val && ui.termPlan[nx] && !ui.termPlan[nx].includes(val)) {
        ui.termPlan[nx].push(val);
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-open-add")) {
      const nx = btn.getAttribute("data-lt-proc-open-add");
      const sel = rootEl.querySelector("#lt-proc-open-add-sel");
      const val = sel?.value;
      if (nx && val) {
        if (!ui.proc.open[nx]) ui.proc.open[nx] = [];
        if (!ui.proc.open[nx].includes(val)) {
          ui.proc.open[nx].push(val);
          rerenderTabPanel(rootEl, D);
        }
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-open-del-term")) {
      const nx = btn.getAttribute("data-lt-proc-open-del-term");
      const subj = btn.getAttribute("data-lt-proc-open-del-subj");
      if (nx && ui.proc.open[nx]) {
        ui.proc.open[nx] = ui.proc.open[nx].filter((x) => x !== subj);
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-demo")) {
      const demo = getProcessDemoData(D);
      ui.proc = createEmptyProcessState();
      ui.proc.midRows = demo.midRows;
      ui.proc.finRows = demo.finRows;
      ui.proc.left = demo.left;
      ui.proc.open = demo.open;
      ui.proc.mock = demo.mock;
      ui.proc.demo = true;
      ui.termPlan = {
        "2-1": [...demo.plan["2-1"]],
        "2-2": [...demo.plan["2-2"]],
        "3-1": [...demo.plan["3-1"]],
      };
      ui.goals = demo.goalRows.slice(0, 3).map((r) => ({
        key: getGoalKey(r),
        tileKey: `${r[0]}|${r[9]}|${r[3]}`,
        row: r,
      }));
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-clear")) {
      ui.proc = createEmptyProcessState();
      ui.goals = [];
      ui.termPlan = { "2-1": [], "2-2": [], "3-1": [] };
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-copy")) {
      const curIdx = Math.max(0, Math.min(STEP.length - 1, ui.proc.stepIdx || 0));
      const [stepName] = STEP[curIdx];
      const rec = buildProcessRec(ui);
      const goalRows = ui.goals.map((g) => g.row);
      const cardData = card(stepName, rec, goalRows, D);
      const text = buildProcessCopyText(stepName, cardData);
      const markCopied = () => {
        ui.proc.copiedStep = stepName;
        rerenderTabPanel(rootEl, D);
      };
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(markCopied, () => {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.className = "sr-only";
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand("copy"); } catch { /* ignore */ }
          ta.remove();
          markCopied();
        });
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.className = "sr-only";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch { /* ignore */ }
        ta.remove();
        markCopied();
      }
      return;
    }

    if (btn.hasAttribute("data-lt-choose-timing")) {
      const tid = btn.getAttribute("data-lt-choose-timing");
      const found = CHOOSE_TIMINGS.find((t) => t.id === tid);
      if (found) {
        ui.chooseTiming = found.id;
        ui.chooseActiveTerm = found.defaultTerm;
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-choose-area")) {
      ui.chooseArea = btn.getAttribute("data-lt-choose-area") || "전체";
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-choose-term")) {
      ui.chooseActiveTerm = btn.getAttribute("data-lt-choose-term") || "2-1";
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-choose-add")) {
      const sName = btn.getAttribute("data-lt-choose-add");
      const term = ui.chooseActiveTerm;
      if (sName && ui.termPlan[term]) {
        const idx = ui.termPlan[term].indexOf(sName);
        if (idx >= 0) ui.termPlan[term].splice(idx, 1);
        else ui.termPlan[term].push(sName);
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-plan-remove-term")) {
      const term = btn.getAttribute("data-lt-plan-remove-term");
      const sName = btn.getAttribute("data-lt-plan-remove-subj");
      if (term && ui.termPlan[term]) {
        ui.termPlan[term] = ui.termPlan[term].filter((x) => x !== sName);
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-rank-toggle")) {
      ui.chooseRanksOpen = !ui.chooseRanksOpen;
      if (ui.chooseRanksOpen && ui.chooseRanks.length === 0) {
        ui.chooseRanks.push({ name: "", rank: "", n: "" });
      }
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-rank-add")) {
      ui.chooseRanksOpen = true;
      ui.chooseRanks.push({ name: "", rank: "", n: "" });
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-rank-del")) {
      const idx = Number(btn.getAttribute("data-lt-rank-del"));
      if (Number.isInteger(idx) && idx >= 0) {
        ui.chooseRanks.splice(idx, 1);
        rerenderTabPanel(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-choose-demo")) {
      const demo = getChooseDemoData(D, "2-1");
      ui.chooseTiming = demo.timing;
      ui.chooseActiveTerm = "2-2";
      ui.g5 = demo.g5;
      ui.goals = demo.goalRows.slice(0, 3).map((r) => ({
        key: getGoalKey(r),
        tileKey: `${r[0]}|${r[9]}|${r[3]}`,
        row: r,
      }));
      ui.chooseRanks = demo.rankRows.map((x) => ({ ...x }));
      ui.chooseRanksOpen = true;
      ui.termPlan = {
        "2-1": [...demo.termPlan["2-1"]],
        "2-2": [...demo.termPlan["2-2"]],
        "3-1": [...demo.termPlan["3-1"]],
      };
      ui.chooseDemo = true;
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-choose-clear")) {
      ui.chooseDemo = false;
      ui.chooseRanks = [];
      ui.chooseRanksOpen = false;
      ui.termPlan = { "2-1": [], "2-2": [], "3-1": [] };
      ui.goals = [];
      rerenderTabPanel(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-kind")) {
      const nextKind = Number(btn.getAttribute("data-lt-kind"));
      if (ui.kind !== nextKind) {
        ui.kind = nextKind;
        ui.limit = 60;
        ui.selectedKey = null;
        ui.mobileDetailOpen = false;
        syncTopBarControls(rootEl);
        updateDynamic(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-dept-clear")) {
      ui.dept = "";
      ui.limit = 60;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
      const deskInp = rootEl.querySelector("#lt-dept-input");
      if (deskInp && deskInp.offsetParent !== null) deskInp.focus();
      return;
    }

    if (btn.hasAttribute("data-lt-field")) {
      const f = btn.getAttribute("data-lt-field");
      ui.field = ui.field === f ? null : f;
      if (ui.field) ui.dept = "";
      ui.openGroups = getDefaultOpenGroups(ui.field);
      ui.limit = 60;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-region")) {
      const reg = btn.getAttribute("data-lt-region");
      if (ui.regions.has(reg)) ui.regions.delete(reg);
      else ui.regions.add(reg);
      ui.limit = 60;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-qual")) {
      const qId = Number(btn.getAttribute("data-lt-qual"));
      if (ui.quals.has(qId)) ui.quals.delete(qId);
      else ui.quals.add(qId);
      ui.limit = 60;
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-sn-clear")) {
      ui.snInputs = { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" };
      rootEl.querySelectorAll("[data-lt-sn]").forEach((sel) => {
        sel.value = "";
      });
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-toggle-more")) {
      ui.moreOpen = !ui.moreOpen;
      syncTopBarControls(rootEl);
      return;
    }

    if (btn.hasAttribute("data-lt-toggle-mobile-filters")) {
      ui.mobileFiltersOpen = !ui.mobileFiltersOpen;
      if (ui.mobileFiltersOpen) ui.moreOpen = true;
      syncTopBarControls(rootEl);
      return;
    }

    if (btn.hasAttribute("data-lt-tab")) {
      const nextTab = btn.getAttribute("data-lt-tab") === "tree" ? "tree" : "board";
      ui.mobileTab = nextTab;
      syncTopBarControls(rootEl);
      if (nextTab === "tree") {
        window.requestAnimationFrame(() => drawAllGroupEdges(rootEl));
      }
      return;
    }

    if (btn.hasAttribute("data-lt-group-toggle")) {
      const gid = btn.getAttribute("data-lt-group-toggle");
      if (ui.openGroups.has(gid)) ui.openGroups.delete(gid);
      else ui.openGroups.add(gid);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-subj-toggle")) {
      const sid = Number(btn.getAttribute("data-lt-subj-toggle"));
      if (ui.taken.has(sid)) ui.taken.delete(sid);
      else ui.taken.add(sid);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-subj-expand")) {
      const sid = Number(btn.getAttribute("data-lt-subj-expand"));
      if (ui.expandedSubjIds.has(sid)) ui.expandedSubjIds.delete(sid);
      else ui.expandedSubjIds.add(sid);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-tile-key")) {
      const key = btn.getAttribute("data-lt-tile-key");
      if (ui.selectedKey === key) {
        ui.selectedKey = null;
        ui.mobileDetailOpen = false;
      } else {
        ui.selectedKey = key;
        ui.mobileDetailOpen = true;
      }
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-clear-select")) {
      ui.selectedKey = null;
      ui.mobileDetailOpen = false;
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-see-subjects")) {
      ui.mobileDetailOpen = false;
      ui.mobileTab = "tree";
      syncTopBarControls(rootEl);
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-load-more")) {
      ui.limit += 60;
      updateDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-save-png")) {
      const dataUrl = buildSharePngDataUrl(D);
      const kindObj = KIND_OPTIONS.find((k) => k.id === ui.kind) || KIND_OPTIONS[0];
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `ipsi-techtree-${kindObj.slug}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  });

  // 인쇄 직전 밝은 한 장 최신화
  activeBeforePrint = () => {
    const { tiles, counts, selectedTile } = computeSnapshot(D);
    const printEl = rootEl.querySelector("#lt-print-sheet");
    if (printEl) printEl.innerHTML = renderPrintSheetHtml(D, tiles, counts, selectedTile);
  };
  window.addEventListener("beforeprint", activeBeforePrint);

  // SVG 연결선 초기 렌더 및 창 크기 변화 대응
  if (ui.activeTab === "board") {
    window.requestAnimationFrame(() => drawAllGroupEdges(rootEl));
    observeTreeColumn(rootEl);
  }
}
