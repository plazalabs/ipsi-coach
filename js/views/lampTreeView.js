/**
 * 입시 테크트리 (전구판 · 과목 고르기 · 판단 순서) — LAYOUT2.md 전체 폭 · 내부 스크롤 · 가상 스크롤
 * - 모든 계산은 js/core/lampTree.js, lampChoose.js, lampProcess.js 와 data/lamp-tree.json 에만 의존한다.
 * - 입력값은 js/core/lampStore.js 메모리에만 두고 저장소(localStorage)나 주소(URL)에 넣지 않는다.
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
import { STEP, gradeOf, card } from "../core/lampProcess.js";
import {
  estimateUpgradedGpa,
  estimateJeongsiGainFromQuestions,
} from "../core/techtree.js";
import {
  store,
  ensureStoreInitialized,
  getRowGoalKey,
  getRowTileKey,
  fmtUnivCampus,
  getEffectiveG5,
  getValidSnFromStore,
  toggleGoalRow,
  removeGoalByKey,
  toggleConsultLampRow,
  upsertFinRowByName,
  saveRememberedStateIfEnabled,
} from "../core/lampStore.js";
import { escapeHtml } from "../icons.js";
import {
  CHOOSE_GRADES,
  CHOOSE_TIMINGS,
  getChooseDemoData,
  renderChooseControlsHtml,
  renderChooseTab,
} from "./lampChooseSection.js";
import {
  createEmptyProcessState,
  getProcessDemoData,
  buildProcessRec,
  buildProcessCopyText,
  renderProcessControlsHtml,
  renderProcessTab,
} from "./lampProcessSection.js";
import {
  V2_DISCLAIMER_LINE,
  renderV2FooterStrip,
  updateScoreStripDom,
} from "./v2Shell.js";

const SOURCE_LINE =
  "합격선: 2026학년도, 입시코치 자료와 대입정보포털 어디가, 권장과목과 수능최저: 대교협 2028학년도 자료집(github.com/kaoruko-dot/univ-2028 정리본). 9등급제와 5등급제 변환: 대진대 2028 환산표, 공식 표 아님.";
const SUPPORT_NOTE = "안 들어도 지원은 됩니다(2028 권장과목 자료집 기준)";
const COMPREHENSIVE_NOTICE = "종합은 서류와 면접으로 뽑습니다. 내신 불은 참고만 하세요.";
const BRAND_NAME = "WONSUMMER STUDIO";

const ROW_HEIGHT = 44;
const VS_OVERSCAN = 10;
const SPACER_POWERS = [4096, 2048, 1024, 512, 256, 128, 64, 32, 16, 8, 4, 2, 1];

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
  { id: "math", label: "수학", range: [7, 14], extras: [42, 43, 44] },
  { id: "sci", label: "과학", range: [15, 27], extras: [] },
  { id: "soc", label: "사회", range: [28, 41], extras: [] },
  { id: "kor", label: "국어", range: [0, 3], extras: [] },
  { id: "eng", label: "영어", range: [4, 6], extras: [] },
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

let cachedGraph = null;
let cachedRegions = null;
let activeBeforePrint = null;
let lastSnapshot = null;
let lastVScrollRange = { start: -1, end: -1, total: -1 };
let lastFilterSig = "";

function ensureGraph(D) {
  if (!D) return;
  ensureStoreInitialized(D);
  if (!cachedGraph || cachedGraph.D !== D) {
    const nameToId = new Map();
    D.subj.forEach((name, idx) => nameToId.set(name, idx));
    const parentsOf = new Map();
    for (const [fromName, toName] of EDGE) {
      const fromId = nameToId.get(fromName);
      const toId = nameToId.get(toName);
      if (fromId == null || toId == null) continue;
      if (!parentsOf.has(toId)) parentsOf.set(toId, []);
      parentsOf.get(toId).push(fromId);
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
      groupsById.set(def.id, { ...def, members });
    }
    cachedGraph = { D, nameToId, parentsOf, groupsById };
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

function getLampG5() {
  const eff = getEffectiveG5();
  return eff != null ? eff : 2.5;
}

function getLampPct() {
  return store.pct != null ? store.pct : 75;
}

function getSnHintText(snComplete, snFilledCount) {
  if (snComplete) {
    return store.snInputs.hist !== ""
      ? "수능 5과목·한국사 입력 완료 — 최저 계산 반영 중"
      : "다섯 칸 입력 완료 — 최저 계산 반영 중 (한국사는 선택)";
  }
  return `다섯 칸을 모두 넣어야 최저를 계산합니다 (${snFilledCount}/5 · 한국사는 선택)`;
}

function hasAnySnInput() {
  return [...CSAT_FIELDS, CSAT_HIST_FIELD].some(({ key }) => store.snInputs[key] !== "");
}

function buildEngineState() {
  return {
    g5: getLampG5(),
    kind: store.kind,
    pct: getLampPct(),
    dept: store.dept.trim(),
    field: store.field,
    regions: store.regions,
    quals: store.quals,
    taken: store.taken,
    sn: getValidSnFromStore(),
  };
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

function fmtCompactCutoff(val, kind) {
  if (val == null || val === 0 || !Number.isFinite(Number(val))) return "자료 없음";
  if (kind === 2) return `백분위 ${fmtPct(val)}`;
  return `${to5(val).toFixed(2)} (${fmt9(val)})`;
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
  let explicitTile = null;

  for (const t of tiles) {
    counts[t.best.st] = (counts[t.best.st] || 0) + 1;
    if (store.selectedKey && getRowTileKey(t.best.row) === store.selectedKey) {
      explicitTile = t;
    }
  }

  if (store.selectedKey && !explicitTile) {
    store.selectedKey = null;
    store.drawerDetailOpen = false;
    store.mobileDetailOpen = false;
  }

  const filteredTiles =
    store.statusFilter === "all"
      ? tiles
      : tiles.filter((t) => t.best.st === store.statusFilter);

  // 1600px 이상 3단에서 아무것도 안 골랐으면 목록 첫 줄을 상세에 표시 (LAYOUT2.md)
  const detailTile = explicitTile || filteredTiles[0] || tiles[0] || null;

  return { s, tiles, filteredTiles, counts, explicitTile, detailTile };
}

function renderBinarySpacers(rowCount) {
  let rem = Math.max(0, Math.floor(rowCount));
  if (rem === 0) return "";
  let html = "";
  for (const p of SPACER_POWERS) {
    while (rem >= p) {
      html += `<div class="lt-sp lt-sp-${p}" aria-hidden="true"></div>`;
      rem -= p;
    }
  }
  return html;
}

function renderGradeReadoutHtml() {
  if (store.kind === 2) {
    return `
      <span class="lt-grade-primary" id="lt-grade-primary">${escapeHtml(fmtPct(getLampPct()) || "0")}</span>
      <span class="lt-grade-sub" id="lt-grade-sub">백분위</span>
    `;
  }
  const g5 = getLampG5();
  return `
    <span class="lt-grade-primary" id="lt-grade-primary">${escapeHtml(g5.toFixed(2))}</span>
    <span class="lt-grade-sub" id="lt-grade-sub">9등급 약 ${escapeHtml(to9(g5).toFixed(2))}</span>
  `;
}

function renderStatusFilterHtml(counts, total) {
  const mk = (id, label, n, cls) => `
    <button
      type="button"
      class="lt-st-pill ${cls}${store.statusFilter === id ? " is-active" : ""}"
      data-lt-status-filter="${id}"
      aria-pressed="${store.statusFilter === id ? "true" : "false"}"
    >${escapeHtml(label)} <strong>${n}</strong></button>`;
  return `
    <div class="lt-st-filters" id="lt-counts" aria-live="polite" aria-atomic="true">
      ${mk("all", "전체", total, "lt-st-pill--all")}
      ${mk("on", "켜짐", counts.on, "lt-st-pill--on")}
      ${mk("near", "거의", counts.near, "lt-st-pill--near")}
      ${mk("off", "꺼짐", counts.off, "lt-st-pill--off")}
    </div>
  `;
}

function renderControlsBar(D) {
  const tabs = [
    { id: "board", label: "전구판" },
    { id: "choose", label: "과목 고르기" },
    { id: "process", label: "판단 순서" },
  ];
  const modeTabsHtml = tabs
    .map(
      (t) => `
      <button
        type="button"
        role="tab"
        class="lt-mode-tab${store.activeTab === t.id ? " is-active" : ""}"
        data-lt-mode="${escapeHtml(t.id)}"
        aria-selected="${store.activeTab === t.id ? "true" : "false"}"
      >${escapeHtml(t.label)}</button>`
    )
    .join("");

  let rightControlsHtml = "";
  let popoverHtml = "";

  if (store.activeTab === "board") {
    const regions = cachedRegions ? cachedRegions.list : [];
    const snComplete = Boolean(getValidSnFromStore());
    const snFilledCount = CSAT_FIELDS.filter(({ key }) => store.snInputs[key] !== "").length;
    const moreBadgeCount =
      (store.field ? 1 : 0) + store.regions.size + store.quals.size + (snComplete ? 1 : 0);

    const sliderAttrs =
      store.kind === 2
        ? `min="0" max="100" step="1" value="${escapeHtml(String(getLampPct()))}" aria-label="정시 백분위 슬라이더"`
        : `min="1" max="5" step="0.05" value="${escapeHtml(getLampG5().toFixed(2))}" aria-label="5등급제 내신 슬라이더"`;

    const kindBtns = KIND_OPTIONS.map(
      (k) => `
        <button type="button" class="lt-seg-btn${store.kind === k.id ? " is-active" : ""}" data-lt-kind="${k.id}" aria-pressed="${store.kind === k.id ? "true" : "false"}">
          ${escapeHtml(k.label)}
        </button>`
    ).join("");

    const fieldBtns = FIELD_KEYS.map(
      (fk) => `
        <button type="button" class="lt-chip${store.field === fk ? " is-active" : ""}" data-lt-field="${escapeHtml(fk)}" aria-pressed="${store.field === fk ? "true" : "false"}">
          ${escapeHtml(fk)}
        </button>`
    ).join("");

    const regionBtns = regions
      .map(
        (reg) => `
        <button type="button" class="lt-chip${store.regions.has(reg) ? " is-active" : ""}" data-lt-region="${escapeHtml(reg)}" aria-pressed="${store.regions.has(reg) ? "true" : "false"}">
          ${escapeHtml(reg)}
        </button>`
      )
      .join("");

    const qualBtns = QUAL.slice(1)
      .map((qFull, idx) => {
        const qId = idx + 1;
        const active = store.quals.has(qId);
        return `
          <button type="button" class="lt-chip${active ? " is-active" : ""}" data-lt-qual="${qId}" aria-pressed="${active ? "true" : "false"}">
            ${escapeHtml(qFull)}
          </button>`;
      })
      .join("");

    const allCsatFields = [...CSAT_FIELDS, CSAT_HIST_FIELD];
    const csatSelects = allCsatFields
      .map(({ key, label }) => {
        const val = store.snInputs[key];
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
      })
      .join("");

    const anySnFilled = hasAnySnInput();

    rightControlsHtml = `
      <div class="lt-board-ctrls">
        <div class="lt-kind-group" role="group" aria-label="전형 선택">${kindBtns}</div>

        <div class="lt-slider-box lt-slider-box--compact">
          <div class="lt-slider-track-wrap">
            <label class="sr-only" for="lt-score-slider">${store.kind === 2 ? "정시 백분위" : "5등급제 내신"}</label>
            <input type="range" id="lt-score-slider" class="lt-slider" data-lt-slider="true" ${sliderAttrs} />
          </div>
          <div class="lt-grade-readout lt-grade-readout--compact" id="lt-grade-readout">
            ${renderGradeReadoutHtml()}
          </div>
        </div>

        <div class="lt-search-box lt-search-box--compact">
          <label class="sr-only" for="lt-dept-input">학과 찾기</label>
          <input
            type="search"
            id="lt-dept-input"
            class="lt-search-input"
            data-lt-dept="true"
            value="${escapeHtml(store.dept)}"
            placeholder="학과 (신소재, 간호, 경영)"
            autocomplete="off"
          />
          <button type="button" class="lt-search-clear" data-lt-dept-clear="true" aria-label="학과 검색어 지우기"${store.dept ? "" : " hidden"}>×</button>
        </div>

        <div class="lt-ctrl-btns">
          <button
            type="button"
            class="lt-action-btn${store.ltSimOpen ? " is-active" : ""}"
            data-lt-toggle-sim="true"
            aria-expanded="${store.ltSimOpen ? "true" : "false"}"
            aria-controls="lt-sim-popover"
          >올려 보기 ${store.ltSimOpen ? "▴" : "▾"}</button>
          <button
            type="button"
            class="lt-action-btn${store.moreOpen ? " is-active" : ""}"
            data-lt-toggle-more="true"
            aria-expanded="${store.moreOpen ? "true" : "false"}"
            aria-controls="lt-cond-popover"
          >조건${moreBadgeCount > 0 ? ` (${moreBadgeCount})` : ""} ${store.moreOpen ? "▴" : "▾"}</button>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-save-png="true">그림 저장</button>
        </div>
      </div>
    `;

    let simInnerHtml = "";
    if (store.ltSimOpen) {
      const baseSnap = computeSnapshot(D);
      const baseOn = baseSnap.counts.on;
      if (store.kind === 2) {
        const curPct = getLampPct();
        const sim = estimateJeongsiGainFromQuestions(curPct, store.ltSimQKor, store.ltSimQMath);
        const simTiles = board({ ...baseSnap.s, pct: sim.upgradedPct }, D);
        const simOn = simTiles.filter((t) => t.best.st === "on").length;
        const diffOn = Math.max(0, simOn - baseOn);
        const qOpts = (key, cur) =>
          [0, 1, 2, 3, 4, 5, 6]
            .map(
              (v) =>
                `<button type="button" class="lt-chip${cur === v ? " is-active" : ""}" data-lt-sim-key="${key}" data-lt-sim-val="${v}" aria-pressed="${cur === v ? "true" : "false"}">${v === 0 ? "유지" : `+${v}문항`}</button>`
            )
            .join("");
        simInnerHtml = `
          <div class="lt-sim-body">
            <div class="lt-sim-head">
              <strong>정시 문항 올려 보기 (가상 어림)</strong>
              <span class="lt-sim-result">백분위 ${sim.currentPct.toFixed(1)} → <strong>${sim.upgradedPct.toFixed(1)}</strong> (+${sim.gainPct.toFixed(1)}%p) · 새로 켜지는 학과 <strong>+${diffOn}곳</strong> (켜진 학과 ${simOn}곳)</span>
              <button type="button" class="lt-text-btn" data-lt-sim-reset="true">초기화</button>
            </div>
            <div class="lt-sim-rows">
              <div class="lt-sim-row"><span class="lt-strip-label">국어 더 맞히기</span><div class="lt-chip-row">${qOpts("ltSimQKor", store.ltSimQKor)}</div></div>
              <div class="lt-sim-row"><span class="lt-strip-label">수학 더 맞히기</span><div class="lt-chip-row">${qOpts("ltSimQMath", store.ltSimQMath)}</div></div>
            </div>
            <p class="v2-card-sub">${store.pct == null ? "아직 백분위를 넣지 않아 처음 값으로 계산했습니다. " : ""}${escapeHtml(sim.disclaimer)}</p>
          </div>`;
      } else {
        const curG5 = getLampG5();
        const sim = estimateUpgradedGpa(curG5, "5", {
          kor: store.ltSimKor,
          math: store.ltSimMath,
          eng: store.ltSimEng,
        });
        const simTiles = board({ ...baseSnap.s, g5: sim.upgradedGpa }, D);
        const simOn = simTiles.filter((t) => t.best.st === "on").length;
        const diffOn = Math.max(0, simOn - baseOn);
        const sOpts = (key, cur) =>
          [0, 1, 2]
            .map(
              (v) =>
                `<button type="button" class="lt-chip${cur === v ? " is-active" : ""}" data-lt-sim-key="${key}" data-lt-sim-val="${v}" aria-pressed="${cur === v ? "true" : "false"}">${v === 0 ? "유지" : `+${v}등급`}</button>`
            )
            .join("");
        simInnerHtml = `
          <div class="lt-sim-body">
            <div class="lt-sim-head">
              <strong>수시 과목별 올려 보기 (가상 어림)</strong>
              <span class="lt-sim-result">5등급제 ${sim.currentGpa.toFixed(2)}(9등급제 약 ${to9(sim.currentGpa).toFixed(2)}) → <strong>5등급제 ${sim.upgradedGpa.toFixed(2)}</strong>(9등급제 약 ${to9(sim.upgradedGpa).toFixed(2)}) · 새로 켜지는 학과 <strong>+${diffOn}곳</strong> (켜진 학과 ${simOn}곳)</span>
              <button type="button" class="lt-text-btn" data-lt-sim-reset="true">초기화</button>
            </div>
            <div class="lt-sim-rows">
              <div class="lt-sim-row"><span class="lt-strip-label">국어 올리기</span><div class="lt-chip-row">${sOpts("ltSimKor", store.ltSimKor)}</div></div>
              <div class="lt-sim-row"><span class="lt-strip-label">수학 올리기</span><div class="lt-chip-row">${sOpts("ltSimMath", store.ltSimMath)}</div></div>
              <div class="lt-sim-row"><span class="lt-strip-label">영어 올리기</span><div class="lt-chip-row">${sOpts("ltSimEng", store.ltSimEng)}</div></div>
            </div>
            <p class="v2-card-sub">${getEffectiveG5() == null ? "아직 성적을 넣지 않아 5등급제 2.50(9등급제 약 4.11)으로 계산했습니다. " : ""}${escapeHtml(sim.disclaimer)}</p>
          </div>`;
      }
    }

    popoverHtml = `
      <div class="lt-cond-popover${store.ltSimOpen ? " is-open" : ""}" id="lt-sim-popover" role="region" aria-label="과목별·문항 올려 보기">
        ${simInnerHtml}
      </div>
      <div class="lt-cond-popover${store.moreOpen ? " is-open" : ""}" id="lt-cond-popover" role="region" aria-label="계열·지역·자격·수능 조건">
        <div class="lt-cond-grid">
          <div class="lt-cond-block">
            <span class="lt-strip-label">계열</span>
            <div class="lt-chip-row" role="group" aria-label="계열 선택">${fieldBtns}</div>
          </div>
          <div class="lt-cond-block">
            <span class="lt-strip-label">지역</span>
            <div class="lt-chip-row" role="group" aria-label="지역 선택">${regionBtns}</div>
          </div>
          <div class="lt-cond-block">
            <span class="lt-strip-label">자격</span>
            <div class="lt-chip-row" role="group" aria-label="지원 자격 선택">${qualBtns}</div>
          </div>
          <div class="lt-cond-block lt-cond-block--full">
            <div class="lt-csat-head">
              <span class="lt-strip-label">수능 등급</span>
              <span class="lt-csat-hint" id="lt-csat-hint">${escapeHtml(getSnHintText(snComplete, snFilledCount))}</span>
              <button type="button" class="lt-text-btn" data-lt-sn-clear="true"${anySnFilled ? "" : " hidden"}>수능 지우기</button>
            </div>
            <div class="lt-csat-grid">${csatSelects}</div>
          </div>
        </div>
      </div>
    `;
  } else if (store.activeTab === "choose") {
    rightControlsHtml = renderChooseControlsHtml(store);
  } else if (store.activeTab === "process") {
    rightControlsHtml = renderProcessControlsHtml(store);
  }

  return `
    <div class="lt-ctrl-bar" id="lt-ctrl-bar">
      <div class="lt-ctrl-row">
        <div class="lt-mode-tabs" role="tablist" aria-label="테크트리 탭">
          ${modeTabsHtml}
        </div>
        ${rightControlsHtml}
      </div>
      ${popoverHtml}
    </div>
  `;
}

// ============================================================
// 과목 나무 (LAYOUT2.md: 묶음 아래 3~4열, 48px 한 줄 칸, 전구+이름+작은 숫자 둘)
// ============================================================
function renderMiniBulb(lit) {
  return `<span class="lt-mbulb${lit ? " is-lit" : ""}" aria-hidden="true"></span>`;
}

// 전선 자리: 과목 이름 → [열, 줄, 전선]. 전선 s=왼쪽에서 곧게, r1~r3=윗줄 부모에서 꺾여 내려옴,
// u=왼쪽 형제 아래로 돌아 같은 부모에서, d=바로 위 칸에서, 빈칸=앞 과목 없음 (1024px 이상에서만 씀)
const WIRE_POS = {
  공통수학: [1, 1, ""], 대수: [2, 1, "s"], 미적분Ⅰ: [3, 1, "s"], 미적분Ⅱ: [4, 1, "s"],
  "확률과 통계": [2, 2, "r1"], 기하: [3, 2, "u"], "경제 수학": [4, 2, "u"], "인공지능 수학": [2, 3, "r2"],
  정보: [2, 4, ""], "인공지능 기초": [3, 4, ""], "데이터 과학": [4, 4, ""],
  통합과학: [1, 1, ""], 물리학: [2, 1, "s"], "역학과 에너지": [3, 1, "s"], "전자기와 양자": [4, 1, "u"],
  화학: [2, 2, "r1"], "물질과 에너지": [3, 2, "s"], "화학 반응의 세계": [4, 2, "u"],
  생명과학: [2, 3, "r2"], "세포와 물질대사": [3, 3, "s"], "생물의 유전": [4, 3, "u"],
  지구과학: [2, 4, "r3"], 지구시스템과학: [3, 4, "s"], 행성우주과학: [4, 4, "u"],
  통합사회: [1, 1, ""], "현대사회와 윤리": [2, 1, "s"], "윤리와 사상": [3, 1, "s"], "인문학과 윤리": [4, 1, ""],
  "사회와 문화": [2, 2, "r1"], 경제: [3, 2, "u"], 정치: [4, 2, "u"],
  "법과 사회": [2, 3, "r2"], 세계사: [3, 3, "u"], "세계시민과 지리": [4, 3, "u"],
  "한국지리 탐구": [1, 4, ""], "도시의 미래 탐구": [2, 4, ""], "동아시아 역사 기행": [3, 4, ""], "국제 관계의 이해": [4, 4, ""],
  공통국어: [1, 1, ""], "화법과 언어": [2, 1, "s"], "독서와 작문": [2, 2, "r1"], 문학: [2, 3, "r2"],
  공통영어: [1, 1, ""], 영어Ⅰ: [2, 1, "s"], 영어Ⅱ: [2, 2, "d"],
};

function renderCompactSubjectTile(sid, D, tiles, focusTile, graph) {
  const name = D.subj[sid];
  const isTaken = store.taken.has(sid);
  const isSuneung = SUNEUNG_SET.has(name);
  const stat = subjectStat(tiles, sid, D);
  const parents = graph.parentsOf.get(sid) || [];
  const hasPrereqEdge = parents.length > 0;
  const edgeLit = hasPrereqEdge && parents.some((pid) => store.taken.has(pid)) && isTaken;

  let needKind = null;
  if (focusTile) {
    needKind = need(focusTile.best.row, sid, D);
  }

  const cls = ["lt-sc"];
  if (isTaken) cls.push("is-taken");
  if (hasPrereqEdge) cls.push("has-edge");
  if (edgeLit) cls.push("is-edge-lit");
  if (isSuneung) cls.push("is-suneung");
  const wire = WIRE_POS[name];
  if (wire) {
    cls.push(`lt-wc${wire[0]}`, `lt-wr${wire[1]}`);
    if (wire[2]) cls.push(`lt-w-${wire[2]}`);
  }
  if (focusTile) {
    if (needKind === "all") cls.push("lt-sc--all");
    else if (needKind === "pick") cls.push("lt-sc--pick");
    else if (needKind === "rec") cls.push("lt-sc--rec");
    else cls.push("lt-sc--dim");
  }

  const statLabel =
    stat.all.length === 0
      ? "이 조건에서 찾는 대학 없음"
      : `찾는 대학 ${stat.all.length}곳, 닿는 곳 ${stat.lit.length}곳`;
  const isExpanded = store.expandedSubjIds.has(sid);

  return `
    <div class="${cls.join(" ")}" data-subj-id="${sid}">
      <button
        type="button"
        class="lt-sc-main"
        data-lt-subj-toggle="${sid}"
        aria-pressed="${isTaken ? "true" : "false"}"
        title="${escapeHtml(name)} — ${escapeHtml(statLabel)}"
      >
        ${renderMiniBulb(isTaken)}
        <span class="lt-sc-name">${escapeHtml(name)}</span>
        ${isSuneung ? `<span class="lt-sc-sun">수능</span>` : ""}
        ${needKind ? `<span class="lt-sc-need lt-sc-need--${needKind}">${escapeHtml(NEED_LABEL[needKind])}</span>` : ""}
      </button>
      <button
        type="button"
        class="lt-sc-cnt${isExpanded ? " is-open" : ""}"
        data-lt-subj-expand="${sid}"
        aria-expanded="${isExpanded ? "true" : "false"}"
        aria-label="${escapeHtml(name)} ${escapeHtml(statLabel)}"
        title="${escapeHtml(statLabel)}"
      >${stat.all.length}/${stat.lit.length}</button>
    </div>
  `;
}

function renderExpandedSubjectDrawer(D, tiles) {
  if (store.expandedSubjIds.size === 0) return "";
  const sid = [...store.expandedSubjIds][store.expandedSubjIds.size - 1];
  const name = D.subj[sid];
  if (!name) return "";
  const stat = subjectStat(tiles, sid, D);
  const litSet = new Set(stat.lit);

  const renderPills = (ids) =>
    ids
      .map((uId) => `<span class="lt-univ-pill${litSet.has(uId) ? " is-lit" : ""}">${escapeHtml(D.univ[uId][0])}</span>`)
      .join("");

  return `
    <div class="lt-subj-pop" role="region" aria-label="${escapeHtml(name)} 찾는 대학 목록">
      <div class="lt-subj-pop-head">
        <strong>${escapeHtml(name)}</strong>
        <span>${stat.all.length === 0 ? "이 조건에서 찾는 대학 없음" : `찾는 대학 ${stat.all.length}곳, 닿는 곳 ${stat.lit.length}곳`}</span>
        <button type="button" class="lt-text-btn" data-lt-subj-expand-close="true">닫기</button>
      </div>
      ${
        stat.core.length > 0
          ? `<div class="lt-subj-univs-block"><span class="lt-subj-univs-label">핵심 (${stat.core.length})</span><div class="lt-univ-pill-list">${renderPills(stat.core)}</div></div>`
          : ""
      }
      ${
        stat.rec.length > 0
          ? `<div class="lt-subj-univs-block"><span class="lt-subj-univs-label">권장 (${stat.rec.length})</span><div class="lt-univ-pill-list">${renderPills(stat.rec)}</div></div>`
          : ""
      }
    </div>
  `;
}

function renderTreePane(D, tiles, focusTile) {
  const graph = cachedGraph;
  const renderGroupBlock = (gid, extraCls = "") => {
    const grp = graph.groupsById.get(gid);
    const takenCount = grp.members.filter((sid) => store.taken.has(sid)).length;
    return `
      <section class="lt-tg ${extraCls}" data-lt-group="${gid}">
        <div class="lt-tg-head">
          <span class="lt-tg-title">${escapeHtml(grp.label)}</span>
          <span class="lt-tg-cnt">${takenCount}/${grp.members.length}</span>
        </div>
        <div class="lt-tg-grid">
          ${grp.members.map((sid) => renderCompactSubjectTile(sid, D, tiles, tileFocus, graph)).join("")}
        </div>
      </section>
    `;
  };

  // 고른 대학이 과목을 하나도 적지 않았으면 나무를 어둡게 하지 않고 그렇다고 적는다
  const focusHasNeed = focusTile ? D.subj.some((_, sid) => need(focusTile.best.row, sid, D)) : false;
  const tileFocus = focusHasNeed ? focusTile : null;

  let focusBannerHtml = "";
  if (focusTile) {
    const row = focusTile.best.row;
    const uName = fmtUnivCampus(row, D);
    const rIdx = row[7];
    let hasPick = false;
    for (let sid = 0; sid < D.subj.length; sid++) {
      if (need(row, sid, D) === "pick") {
        hasPick = true;
        break;
      }
    }
    const pickRaw = hasPick && rIdx >= 0 ? D.rule[rIdx][6] || "" : "";
    focusBannerHtml = `
      <div class="lt-tree-focus-strip">
        <span class="lt-tree-focus-name"><strong>${escapeHtml(uName)} ${escapeHtml(row[3])}</strong> ${focusHasNeed ? "과목 불빛" : "따로 적은 과목이 없거나 자료 없음"}</span>
        ${store.selectedKey ? `<button type="button" class="lt-link-btn" data-lt-clear-select="true">해제</button>` : ""}
        ${pickRaw ? `<span class="lt-tree-pick-inline">택1: ${escapeHtml(pickRaw)}</span>` : ""}
      </div>
    `;
  }

  return `
    <div class="lt-tree-top-meta">
      <div class="lt-legend lt-legend--compact" aria-label="과목 표시 안내">
        <span class="lt-legend-item"><span class="lt-legend-swatch lt-legend-swatch--all" aria-hidden="true"></span>핵심</span>
        <span class="lt-legend-item"><span class="lt-legend-swatch lt-legend-swatch--pick" aria-hidden="true"></span>택1</span>
        <span class="lt-legend-item"><span class="lt-legend-swatch lt-legend-swatch--rec" aria-hidden="true"></span>권장</span>
        <span class="lt-legend-item lt-legend-item--sun"><span class="lt-legend-sun">가</span>수능 범위</span>
        <span class="lt-support-inline">${escapeHtml(SUPPORT_NOTE)}</span>
      </div>
      ${focusBannerHtml}
    </div>
    ${renderExpandedSubjectDrawer(D, tiles)}
    <div class="lt-tg-stack">
      ${renderGroupBlock("math")}
      ${renderGroupBlock("sci")}
      ${renderGroupBlock("soc")}
      <div class="lt-tg-pair">
        ${renderGroupBlock("kor", "lt-tg--half")}
        ${renderGroupBlock("eng", "lt-tg--half")}
      </div>
    </div>
  `;
}

// ============================================================
// 대학 목록 (한 줄 44px · 가상 스크롤 · 켜짐/거의/꺼짐 필터)
// ============================================================
function renderMiniSwitchDot(name, status, why) {
  const cls = status === "?" ? "q" : status;
  const stTxt = SWITCH_TEXT[status] || "확인";
  const sym = status === "on" ? "●" : status === "near" ? "◐" : status === "off" ? "○" : "?";
  const tip = `${name}: ${stTxt}${why ? ` — ${why}` : ""}`;
  return `<span class="lt-dot lt-dot--${cls}" tabindex="0" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">${sym}</span>`;
}

function renderUniversityRow(tile, D, isSelected) {
  const L = tile.best;
  const r = L.row;
  const key = getRowTileKey(r);
  const uName = fmtUnivCampus(r, D);
  const trackName = D.track[r[2]][0];
  const cutText = fmtCompactCutoff(r[6], r[1]);
  const quotaText = r[4] ? `${r[4]}명` : "—";
  const stLabel = LAMP_TEXT[L.st];
  const rowBulbSym = L.st === "on" ? "●" : L.st === "near" ? "◐" : "○";
  const altMark = r[12] ? " *" : "";

  return `
    <button
      type="button"
      class="lt-urow lt-urow--${L.st}${isSelected ? " is-selected" : ""}"
      data-lt-tile-key="${escapeHtml(key)}"
      aria-pressed="${isSelected ? "true" : "false"}"
    >
      <span class="lt-uc-st" title="${escapeHtml(stLabel)}" aria-label="${escapeHtml(stLabel)}">
        <span class="lt-row-bulb lt-row-bulb--${L.st}" aria-hidden="true">${rowBulbSym}</span>
      </span>
      <span class="lt-uc-name">
        <span class="lt-urow-univ">${escapeHtml(uName)}</span>
        <span class="lt-urow-dept">${escapeHtml(r[3])}</span>
      </span>
      <span class="lt-uc-track">${escapeHtml(trackName)}</span>
      <span class="lt-uc-cut" title="${escapeHtml(fmtDualCutoff(r[6], r[1]))}">${escapeHtml(cutText)}${altMark}</span>
      <span class="lt-uc-dots">
        ${renderMiniSwitchDot("내신", L.g, "")}
        ${renderMiniSwitchDot("과목", L.sub.st, L.sub.why)}
        ${renderMiniSwitchDot("최저", L.mn.st, L.mn.why)}
        ${renderMiniSwitchDot("자격", L.q.st, L.q.why)}
      </span>
      <span class="lt-uc-quota">${escapeHtml(quotaText)}</span>
    </button>
  `;
}

function renderVirtualRowsHtml(filteredTiles, D, activeKey, startIdx, endIdx) {
  if (filteredTiles.length === 0) {
    return `
      <div class="lt-empty-board">
        <p class="lt-empty-title">현재 조건에 맞는 대학·학과가 없습니다.</p>
        <p class="lt-empty-sub">학과 검색어나 조건을 넓혀 보세요.</p>
      </div>
    `;
  }
  const s = Math.max(0, Math.min(filteredTiles.length, startIdx));
  const e = Math.max(s, Math.min(filteredTiles.length, endIdx));
  const topSpacers = renderBinarySpacers(s);
  const bottomSpacers = renderBinarySpacers(filteredTiles.length - e);
  let rowsHtml = "";
  for (let i = s; i < e; i++) {
    const t = filteredTiles[i];
    const isSel = activeKey != null && getRowTileKey(t.best.row) === activeKey;
    rowsHtml += renderUniversityRow(t, D, isSel);
  }
  return `${topSpacers}${rowsHtml}${bottomSpacers}`;
}

function cutHeadText() {
  return store.kind === 2 ? "작년 70% 백분위" : "작년 70%선";
}

function renderListPane(D, snapshot) {
  const { tiles, filteredTiles, counts, detailTile } = snapshot;
  const activeKey = detailTile ? getRowTileKey(detailTile.best.row) : null;
  const initialEnd = Math.min(filteredTiles.length, 48);

  return `
    <div class="lt-list-top">
      ${renderStatusFilterHtml(counts, tiles.length)}
      <span class="lt-jonghap-inline" id="lt-jonghap-note"${store.kind === 1 ? "" : " hidden"}>${escapeHtml(COMPREHENSIVE_NOTICE)}</span>
    </div>
    <div class="lt-list-head" aria-hidden="true">
      <span>불</span>
      <span>대학 · 학과</span>
      <span>전형</span>
      <span id="lt-cut-head">${cutHeadText()}</span>
      <span>내·과·최·자</span>
      <span>모집</span>
    </div>
    <div class="lt-vscroll-body" id="lt-vscroll-body" role="region" aria-label="대학 전구 목록">
      ${renderVirtualRowsHtml(filteredTiles, D, activeKey, 0, initialEnd)}
    </div>
  `;
}

// ============================================================
// 상세 칸 (1600px+: 오른쪽 26% 고정, 1024~1599px: 우측 슬라이드 드로어)
// ============================================================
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

function renderDetailPaneContent(tile, s, D) {
  if (!tile) {
    return `<div class="lt-detail-empty"><p>조건에 맞는 대학이 없습니다.</p></div>`;
  }
  const L = tile.best;
  const r = L.row;
  const uName = fmtUnivCampus(r, D);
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

  const goalKey = getRowGoalKey(r);
  const isGoal = store.goals.some((g) => g.key === goalKey);
  const goalFull = !isGoal && store.goals.length >= 3;
  const goalBtnLabel = isGoal
    ? `목표에서 빼기 (${store.goals.length}/3)`
    : goalFull
      ? "목표 가득 참 (3/3)"
      : `목표로 담기 (${store.goals.length}/3)`;

  const consultKey = `lamp|${goalKey}`;
  const isConsult = store.consults.some((c) => c.key === consultKey);
  const consultFull = !isConsult && store.consults.length >= 6;
  const consultLabel = isConsult
    ? `상담에서 빼기 (${store.consults.length}/6)`
    : consultFull
      ? "상담 가득 참 (6/6)"
      : `상담에 담기 (${store.consults.length}/6)`;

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
                  </li>`;
              })
              .join("")}
          </ul>
        </div>`
      : "";

  return `
    <div class="lt-detail-head">
      <div class="lt-detail-title-wrap">
        <div class="lt-detail-univ-line">
          <h3 class="lt-detail-title">${escapeHtml(uName)} ${escapeHtml(r[3])}</h3>
          <span class="lt-status-pill lt-status-pill--${L.st}">${escapeHtml(LAMP_TEXT[L.st])}</span>
        </div>
        <p class="lt-detail-sub">${escapeHtml(uRegion)}${escapeHtml(gunTag)} · ${escapeHtml(trackName)} · 모집 ${escapeHtml(quotaText)}</p>
      </div>
      <button type="button" class="lt-close-btn lt-drawer-close" data-lt-close-drawer="true" aria-label="상세 닫기">닫기</button>
    </div>

    <div class="lt-detail-cta-row">
      <button
        type="button"
        class="lt-action-btn lt-goal-pick-btn${isGoal ? " is-active" : ""}"
        data-lt-goal-toggle="true"
        aria-pressed="${isGoal ? "true" : "false"}"
        ${goalFull ? "disabled" : ""}
      >${escapeHtml(goalBtnLabel)}</button>
      <button
        type="button"
        class="lt-action-btn lt-goal-pick-btn${isConsult ? " is-active" : ""}"
        data-lt-consult-toggle="true"
        aria-pressed="${isConsult ? "true" : "false"}"
        ${consultFull ? "disabled" : ""}
      >${escapeHtml(consultLabel)}</button>
      <button type="button" class="lt-action-btn lt-mobile-see-subj" data-lt-see-subjects="true">필요 과목</button>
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
  `;
}

// ============================================================
// 밝은 공유 PNG 한 장 (1080 × 1350) & 인쇄용 시트
// ============================================================
function getShareTitle() {
  const kindObj = KIND_OPTIONS.find((k) => k.id === store.kind) || KIND_OPTIONS[0];
  const target = store.dept.trim()
    ? store.dept.trim()
    : store.field
      ? `${store.field} 계열`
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
    univ: fmtUnivCampus(r, D),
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
    store.regions.size > 0 ? `지역: ${[...store.regions].join(", ")}` : "지역: 전국";

  const rowsHtml =
    top12.length > 0
      ? top12
          .map((t) => {
            const r = t.best.row;
            const uName = fmtUnivCampus(r, D);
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
        <ul class="lt-print-list">${rowsHtml}</ul>
      </div>
      <div class="lt-print-foot">
        <p class="lt-print-disc">${escapeHtml(V2_DISCLAIMER_LINE)}</p>
        <p class="lt-print-src">${escapeHtml(SOURCE_LINE)}</p>
        <p class="lt-print-mark">${BRAND_NAME}</p>
      </div>
    </div>
  `;
}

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
  ensureGraph(D);
  const { tiles, counts, explicitTile } = computeSnapshot(D);
  const W = 1080;
  const H = 1350;
  const PAD = 56;
  const INNER_W = W - PAD * 2;
  const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#FFF8F5";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#E2D8D2";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 20);
  ctx.stroke();

  let y = 64;
  ctx.fillStyle = "#143529";
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText(`${BRAND_NAME} · 입시 테크트리`, PAD, y);

  y += 48;
  ctx.fillStyle = "#1F1B17";
  ctx.font = `800 38px ${FONT}`;
  ctx.fillText(fitText(ctx, getShareTitle(), INNER_W), PAD, y);

  if (store.regions.size > 0) {
    y += 30;
    ctx.fillStyle = "#5A5248";
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText(fitText(ctx, `선택 지역: ${[...store.regions].join(", ")}`, INNER_W), PAD, y);
  }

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

  const needInfo = getSelectedNeedGroups(explicitTile, D);
  if (needInfo && (needInfo.all.length || needInfo.pick.length || needInfo.rec.length)) {
    const items = [
      ...needInfo.all.map((n) => ({ kind: "all", text: `핵심 · ${n}` })),
      ...needInfo.pick.map((n) => ({ kind: "pick", text: `택1 · ${n}` })),
      ...needInfo.rec.map((n) => ({ kind: "rec", text: `권장 · ${n}` })),
    ].slice(0, 10);

    const rawLines = needInfo.pickRaw
      ? wrapLines(ctx, `택1 원문: ${needInfo.pickRaw}`, INNER_W - 40, 2)
      : [];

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
    ctx.fillText(fitText(ctx, `${needInfo.univ} ${needInfo.dept} 필요 과목`, INNER_W - 40), PAD + 20, y + 34);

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

      const stLabel = LAMP_TEXT[t.best.st];
      const pillW = 62;
      drawRoundedRect(ctx, cx + cardW - pillW - 14, cy + 12, pillW, 28, 8);
      ctx.fillStyle = isOn ? "#FFF1CE" : "#F8F1E3";
      ctx.fill();
      ctx.fillStyle = isOn ? "#5C3C00" : "#6E4D08";
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(stLabel, cx + cardW - pillW - 14 + 15, cy + 32);

      ctx.fillStyle = "#1F1B17";
      ctx.font = `700 21px ${FONT}`;
      ctx.fillText(fitText(ctx, fmtUnivCampus(r, D), cardW - pillW - 36), cx + 16, cy + 34);

      ctx.fillStyle = "#414844";
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(fitText(ctx, r[3], cardW - 32), cx + 16, cy + 59);

      const cutStr = fmtDualCutoff(r[6], r[1]);
      ctx.fillStyle = "#143529";
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(fitText(ctx, `70%선 ${cutStr}`, cardW - 32), cx + 16, cy + cardH - 14);
    }
  }

  ctx.strokeStyle = "#DDD2C7";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, FOOTER_Y);
  ctx.lineTo(W - PAD, FOOTER_Y);
  ctx.stroke();

  let fy = FOOTER_Y + 34;
  ctx.fillStyle = "#1F1B17";
  ctx.font = `700 21px ${FONT}`;
  ctx.fillText(fitText(ctx, V2_DISCLAIMER_LINE, INNER_W), PAD, fy);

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
// 전체 렌더 · 가상 스크롤 갱신 · 부분 갱신
// ============================================================
function renderBoardBody(D) {
  const snap = computeSnapshot(D);
  lastSnapshot = snap;
  lastVScrollRange = { start: 0, end: Math.min(snap.filteredTiles.length, 48), total: snap.filteredTiles.length };

  const drawerOpen = Boolean(store.drawerDetailOpen && store.selectedKey);

  return `
    <div class="lt-mobile-tabs" role="tablist" aria-label="모바일 화면 전환">
      <button
        type="button"
        role="tab"
        class="lt-tab-btn${store.mobileTab === "board" ? " is-active" : ""}"
        data-lt-tab="board"
        aria-selected="${store.mobileTab === "board" ? "true" : "false"}"
      >대학 불 (${snap.tiles.length})</button>
      <button
        type="button"
        role="tab"
        class="lt-tab-btn${store.mobileTab === "tree" ? " is-active" : ""}"
        data-lt-tab="tree"
        aria-selected="${store.mobileTab === "tree" ? "true" : "false"}"
      >과목 나무</button>
    </div>

    <div class="lt-board-3pane lt-tab--${store.mobileTab}${drawerOpen ? " has-drawer" : ""}" id="lt-board-3pane">
      <section class="lt-pane lt-pane--tree" id="lt-tree-col" aria-label="과목 나무">
        ${renderTreePane(D, snap.tiles, snap.explicitTile)}
      </section>

      <section class="lt-pane lt-pane--list" id="lt-board-col" aria-label="대학 목록">
        ${renderListPane(D, snap)}
      </section>

      <aside class="lt-pane lt-pane--detail${drawerOpen ? " is-open" : ""}" id="lt-detail-pane" aria-label="선택한 대학 상세">
        ${renderDetailPaneContent(snap.detailTile, snap.s, D)}
      </aside>
    </div>

    <section class="lt-print-sheet" id="lt-print-sheet" aria-hidden="true">
      ${renderPrintSheetHtml(D, snap.tiles, snap.counts, snap.explicitTile)}
    </section>
  `;
}

function renderActiveTabPanel(D) {
  if (store.activeTab === "choose") {
    return `
      <div class="v2-follow-entry-bar">
        <button type="button" class="lt-action-btn lt-action-btn--save v2-follow-entry-btn" data-lt-open-follow-subject="true">처음이면 하나씩 따라 하기</button>
      </div>
      ${renderChooseTab(store, D)}
    `;
  }
  if (store.activeTab === "process") {
    return renderProcessTab(store, D);
  }
  return renderBoardBody(D);
}

export function renderLampTreeView(data) {
  if (!data?.lampTree) {
    if (data?.lampTreeStatus === "error") {
      return `
        <section class="lt-root lt-root--v2 lt-state-box" aria-label="입시 테크트리">
          <h1 class="lt-title">입시 테크트리</h1>
          <p class="lt-state-msg">자료 파일을 불러오지 못했습니다.</p>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-retry="true">다시 불러오기</button>
        </section>
      `;
    }
    return `
      <section class="lt-root lt-root--v2 lt-state-box" aria-label="입시 테크트리">
        <h1 class="lt-title">입시 테크트리</h1>
        <p class="lt-state-msg">테크트리 자료를 불러오고 있습니다…</p>
      </section>
    `;
  }

  const D = data.lampTree;
  ensureGraph(D);

  return `
    <section class="lt-root lt-root--v2" id="lt-root" aria-label="입시 테크트리">
      <h1 class="sr-only">입시 테크트리</h1>
      ${renderControlsBar(D)}
      <div class="lt-tab-panel lt-tab-panel--v2" id="lt-tab-panel">
        ${renderActiveTabPanel(D)}
      </div>
      ${renderV2FooterStrip()}
    </section>
  `;
}

function syncVirtualRows(rootEl, D, force = false) {
  const scroller = rootEl.querySelector("#lt-vscroll-body");
  if (!scroller || !lastSnapshot) return;
  const list = lastSnapshot.filteredTiles;
  const total = list.length;
  const scrollTop = scroller.scrollTop;
  const viewH = scroller.clientHeight || 800;
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - VS_OVERSCAN);
  const end = Math.min(total, Math.ceil((scrollTop + viewH) / ROW_HEIGHT) + VS_OVERSCAN);

  if (
    !force &&
    lastVScrollRange.total === total &&
    Math.abs(start - lastVScrollRange.start) < 4 &&
    Math.abs(end - lastVScrollRange.end) < 4 &&
    start >= lastVScrollRange.start &&
    end <= lastVScrollRange.end
  ) {
    return;
  }

  lastVScrollRange = { start, end, total };
  const activeKey = lastSnapshot.detailTile ? getRowTileKey(lastSnapshot.detailTile.best.row) : null;
  scroller.innerHTML = renderVirtualRowsHtml(list, D, activeKey, start, end);
}

function updateBoardDynamic(rootEl, D, opts = {}) {
  const snap = computeSnapshot(D);
  lastSnapshot = snap;

  const filterSig = `${store.kind}|${store.dept}|${store.field}|${[...store.regions].join(",")}|${[...store.quals].join(",")}|${store.statusFilter}`;
  const filterChanged = filterSig !== lastFilterSig;
  lastFilterSig = filterSig;

  const readoutEl = rootEl.querySelector("#lt-grade-readout");
  if (readoutEl) readoutEl.innerHTML = renderGradeReadoutHtml();

  const countsEl = rootEl.querySelector("#lt-counts");
  if (countsEl) {
    countsEl.outerHTML = renderStatusFilterHtml(snap.counts, snap.tiles.length);
  }

  const cutHead = rootEl.querySelector("#lt-cut-head");
  if (cutHead) cutHead.textContent = cutHeadText();
  const jonghapNote = rootEl.querySelector("#lt-jonghap-note");
  if (jonghapNote) jonghapNote.hidden = store.kind !== 1;

  const boardTabBtn = rootEl.querySelector('[data-lt-tab="board"]');
  if (boardTabBtn) boardTabBtn.textContent = `대학 불 (${snap.tiles.length})`;

  const treeCol = rootEl.querySelector("#lt-tree-col");
  if (treeCol) treeCol.innerHTML = renderTreePane(D, snap.tiles, snap.explicitTile);

  const scroller = rootEl.querySelector("#lt-vscroll-body");
  if (scroller) {
    if (filterChanged) scroller.scrollTop = 0;
    syncVirtualRows(rootEl, D, true);
  }

  const detailPane = rootEl.querySelector("#lt-detail-pane");
  const pane3 = rootEl.querySelector("#lt-board-3pane");
  const drawerOpen = Boolean(store.drawerDetailOpen && store.selectedKey);
  if (detailPane) {
    detailPane.innerHTML = renderDetailPaneContent(snap.detailTile, snap.s, D);
    detailPane.classList.toggle("is-open", drawerOpen);
  }
  if (pane3) {
    pane3.classList.toggle("has-drawer", drawerOpen);
  }

  if (!opts.skipPrint) {
    const printEl = rootEl.querySelector("#lt-print-sheet");
    if (printEl) printEl.innerHTML = renderPrintSheetHtml(D, snap.tiles, snap.counts, snap.explicitTile);
  }

  updateScoreStripDom();
}

function rerenderWholeTab(rootEl, D) {
  const ctrl = rootEl.querySelector("#lt-ctrl-bar");
  if (ctrl) ctrl.outerHTML = renderControlsBar(D);
  const panel = rootEl.querySelector("#lt-tab-panel");
  if (panel) panel.innerHTML = renderActiveTabPanel(D);
  bindVScrollListener(rootEl, D);
  updateScoreStripDom();
}

function syncBoardCtrlStates(rootEl) {
  rootEl.querySelectorAll("[data-lt-kind]").forEach((btn) => {
    const active = Number(btn.getAttribute("data-lt-kind")) === store.kind;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  const slider = rootEl.querySelector("[data-lt-slider]");
  if (slider) {
    if (store.kind === 2) {
      slider.min = "0";
      slider.max = "100";
      slider.step = "1";
      slider.value = String(getLampPct());
      slider.setAttribute("aria-label", "정시 백분위 슬라이더");
    } else {
      slider.min = "1";
      slider.max = "5";
      slider.step = "0.05";
      slider.value = getLampG5().toFixed(2);
      slider.setAttribute("aria-label", "5등급제 내신 슬라이더");
    }
  }

  const deptInp = rootEl.querySelector("#lt-dept-input");
  if (deptInp && document.activeElement !== deptInp && deptInp.value !== store.dept) {
    deptInp.value = store.dept;
  }
  rootEl.querySelectorAll("[data-lt-dept-clear]").forEach((btn) => {
    btn.hidden = !store.dept;
  });

  rootEl.querySelectorAll("[data-lt-field]").forEach((btn) => {
    const active = btn.getAttribute("data-lt-field") === store.field;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  rootEl.querySelectorAll("[data-lt-region]").forEach((btn) => {
    const active = store.regions.has(btn.getAttribute("data-lt-region"));
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  rootEl.querySelectorAll("[data-lt-qual]").forEach((btn) => {
    const active = store.quals.has(Number(btn.getAttribute("data-lt-qual")));
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });

  const snComplete = Boolean(getValidSnFromStore());
  const snFilled = CSAT_FIELDS.filter(({ key }) => store.snInputs[key] !== "").length;
  const snHint = rootEl.querySelector("#lt-csat-hint");
  if (snHint) snHint.textContent = getSnHintText(snComplete, snFilled);
  const snClear = rootEl.querySelector("[data-lt-sn-clear]");
  if (snClear) snClear.hidden = !hasAnySnInput();

  const moreBadge =
    (store.field ? 1 : 0) + store.regions.size + store.quals.size + (snComplete ? 1 : 0);
  const moreBtn = rootEl.querySelector("[data-lt-toggle-more]");
  const popover = rootEl.querySelector("#lt-cond-popover");
  if (moreBtn) {
    moreBtn.classList.toggle("is-active", store.moreOpen);
    moreBtn.setAttribute("aria-expanded", store.moreOpen ? "true" : "false");
    moreBtn.textContent = `조건${moreBadge > 0 ? ` (${moreBadge})` : ""} ${store.moreOpen ? "▴" : "▾"}`;
  }
  if (popover) popover.classList.toggle("is-open", store.moreOpen);

  const pane3 = rootEl.querySelector("#lt-board-3pane");
  if (pane3) {
    pane3.classList.toggle("lt-tab--board", store.mobileTab === "board");
    pane3.classList.toggle("lt-tab--tree", store.mobileTab === "tree");
  }
  rootEl.querySelectorAll("[data-lt-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-lt-tab") === store.mobileTab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
}

function bindVScrollListener(rootEl, D) {
  const scroller = rootEl.querySelector("#lt-vscroll-body");
  if (!scroller || scroller.dataset.vsBound) return;
  scroller.dataset.vsBound = "1";
  scroller.addEventListener("scroll", () => {
    syncVirtualRows(rootEl, D, false);
  });
}

export function mountLampTreeView(container, data, callbacks = {}) {
  const rootEl = container.querySelector(".lt-root");
  if (!rootEl) return;

  if (activeBeforePrint) {
    window.removeEventListener("beforeprint", activeBeforePrint);
    activeBeforePrint = null;
  }

  const retryBtn = rootEl.querySelector("[data-lt-retry]");
  if (retryBtn) {
    retryBtn.addEventListener("click", () => {
      if (typeof callbacks.onRetry === "function") callbacks.onRetry();
    });
    return;
  }

  const D = data?.lampTree;
  if (!D) return;
  ensureGraph(D);
  bindVScrollListener(rootEl, D);

  let composing = false;

  rootEl.addEventListener("compositionstart", () => {
    composing = true;
  });

  rootEl.addEventListener("compositionend", (e) => {
    composing = false;
    const deptInput = e.target?.closest?.("[data-lt-dept]");
    if (deptInput) {
      store.dept = deptInput.value;
      if (store.dept.trim()) store.field = null;
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
    }
  });

  rootEl.addEventListener("input", (e) => {
    const midInp = e.target?.closest?.("[data-lt-proc-mid]");
    if (midInp) {
      const term = midInp.getAttribute("data-lt-proc-term");
      const idx = Number(midInp.getAttribute("data-lt-proc-idx"));
      const field = midInp.getAttribute("data-lt-proc-mid");
      if (store.proc.midRows[term]?.[idx]) {
        store.proc.midRows[term][idx][field] = midInp.value;
        const tr = midInp.closest("tr");
        const gCell = tr?.querySelector(".lt-tbl-grade");
        if (gCell) {
          const r = Number(store.proc.midRows[term][idx].rank);
          const n = Number(store.proc.midRows[term][idx].n);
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
      if (store.proc.finRows[term]?.[idx]) {
        store.proc.finRows[term][idx][field] = finInp.value;
      }
      return;
    }

    const leftInp = e.target?.closest?.("[data-lt-proc-left]");
    if (leftInp) {
      store.proc.left[leftInp.getAttribute("data-lt-proc-left")] = leftInp.value;
      return;
    }

    const rankInp = e.target?.closest?.("[data-lt-rank-field]");
    if (rankInp && rankInp.tagName === "INPUT") {
      const idx = Number(rankInp.getAttribute("data-lt-rank-idx"));
      const field = rankInp.getAttribute("data-lt-rank-field");
      if (store.chooseRanks[idx]) {
        store.chooseRanks[idx][field] = rankInp.value;
        const rowEl = rankInp.closest("[data-lt-rank-row]");
        const pctEl = rowEl?.querySelector(".lt-rank-pct");
        if (pctEl) {
          const rv = Number(store.chooseRanks[idx].rank);
          const nv = Number(store.chooseRanks[idx].n);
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
      if (store.kind === 2) {
        store.pct = Math.max(0, Math.min(100, val));
      } else {
        const g5 = Math.max(1, Math.min(5, Math.round(val * 100) / 100));
        store.manualG5 = g5;
        store.manualInput5 = g5.toFixed(2);
        store.manualInput9 = to9(g5).toFixed(2);
      }
      updateBoardDynamic(rootEl, D, { skipPrint: true });
      return;
    }

    const g1InEl = e.target?.closest?.("[data-lt-g1-field]");
    if (g1InEl && g1InEl.tagName === "INPUT") {
      const term = g1InEl.getAttribute("data-lt-g1-term");
      const name = g1InEl.getAttribute("data-lt-g1-name");
      const field = g1InEl.getAttribute("data-lt-g1-field");
      if (term && name && field) {
        const patch = { [field]: g1InEl.value };
        if (field === "rank" || field === "n") patch.g = "";
        upsertFinRowByName(term, name, patch);
        updateScoreStripDom();
      }
      return;
    }

    if (composing) return;
    const deptInput = e.target?.closest?.("[data-lt-dept]");
    if (deptInput) {
      store.dept = deptInput.value;
      if (store.dept.trim()) store.field = null;
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
    }
  });

  rootEl.addEventListener("change", (e) => {
    const g1FieldEl = e.target?.closest?.("[data-lt-g1-field]");
    if (g1FieldEl) {
      const term = g1FieldEl.getAttribute("data-lt-g1-term");
      const name = g1FieldEl.getAttribute("data-lt-g1-name");
      const field = g1FieldEl.getAttribute("data-lt-g1-field");
      if (term && name && field) {
        const patch = { [field]: g1FieldEl.value };
        if (field === "rank" || field === "n") patch.g = "";
        upsertFinRowByName(term, name, patch);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    const midEl = e.target?.closest?.("[data-lt-proc-mid]");
    if (midEl) {
      const term = midEl.getAttribute("data-lt-proc-term");
      const idx = Number(midEl.getAttribute("data-lt-proc-idx"));
      const field = midEl.getAttribute("data-lt-proc-mid");
      if (store.proc.midRows[term]?.[idx]) {
        store.proc.midRows[term][idx][field] = midEl.value;
        store.proc.copiedStep = null;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    const finEl = e.target?.closest?.("[data-lt-proc-fin]");
    if (finEl) {
      const term = finEl.getAttribute("data-lt-proc-term");
      const idx = Number(finEl.getAttribute("data-lt-proc-idx"));
      const field = finEl.getAttribute("data-lt-proc-fin");
      if (store.proc.finRows[term]?.[idx]) {
        store.proc.finRows[term][idx][field] = finEl.value;
        store.proc.copiedStep = null;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    const leftEl = e.target?.closest?.("[data-lt-proc-left]");
    if (leftEl) {
      store.proc.left[leftEl.getAttribute("data-lt-proc-left")] = leftEl.value;
      store.proc.copiedStep = null;
      rerenderWholeTab(rootEl, D);
      return;
    }

    const mockEl = e.target?.closest?.("[data-lt-proc-mock]");
    if (mockEl) {
      const key = mockEl.getAttribute("data-lt-proc-mock");
      const stepName = mockEl.getAttribute("data-lt-proc-step");
      if (!store.proc.mock[stepName]) {
        store.proc.mock[stepName] = { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" };
      }
      store.proc.mock[stepName][key] = mockEl.value;
      store.proc.copiedStep = null;
      rerenderWholeTab(rootEl, D);
      return;
    }

    const rankField = e.target?.closest?.("[data-lt-rank-field]");
    if (rankField) {
      const idx = Number(rankField.getAttribute("data-lt-rank-idx"));
      const field = rankField.getAttribute("data-lt-rank-field");
      if (store.chooseRanks[idx]) {
        store.chooseRanks[idx][field] = rankField.value;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    const slider = e.target?.closest?.("[data-lt-slider]");
    if (slider) {
      const snap = computeSnapshot(D);
      const printEl = rootEl.querySelector("#lt-print-sheet");
      if (printEl) printEl.innerHTML = renderPrintSheetHtml(D, snap.tiles, snap.counts, snap.explicitTile);
      return;
    }

    const snSelect = e.target?.closest?.("[data-lt-sn]");
    if (snSelect) {
      store.snInputs[snSelect.getAttribute("data-lt-sn")] = snSelect.value;
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
    }
  });

  rootEl.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("button");
    if (!btn) return;

    if (btn.hasAttribute("data-lt-open-follow-subject")) {
      store.follow = { kind: "subject", step: "year", term: null, query: "", known: null };
      callbacks.onNavigate?.("follow");
      return;
    }

    if (btn.hasAttribute("data-lt-mode")) {
      const nextMode = btn.getAttribute("data-lt-mode");
      if (nextMode && store.activeTab !== nextMode) {
        store.activeTab = nextMode;
        store.moreOpen = false;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-go-board")) {
      store.activeTab = "board";
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-goal-toggle")) {
      const snap = lastSnapshot || computeSnapshot(D);
      if (snap.detailTile) {
        toggleGoalRow(snap.detailTile.best.row);
        updateBoardDynamic(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-consult-toggle")) {
      const snap = lastSnapshot || computeSnapshot(D);
      if (snap.detailTile) {
        toggleConsultLampRow(snap.detailTile.best.row);
        updateBoardDynamic(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-goal-remove")) {
      removeGoalByKey(btn.getAttribute("data-lt-goal-remove"));
      rerenderWholeTab(rootEl, D);
      return;
    }

    // 판단 순서 탭
    if (btn.hasAttribute("data-lt-proc-step-idx")) {
      const idx = Number(btn.getAttribute("data-lt-proc-step-idx"));
      if (Number.isInteger(idx) && idx >= 0 && idx < STEP.length) {
        store.proc.stepIdx = idx;
        store.proc.copiedStep = null;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-mid-add")) {
      const term = btn.getAttribute("data-lt-proc-mid-add");
      if (!store.proc.midRows[term]) store.proc.midRows[term] = [];
      store.proc.midRows[term].push({ name: "", rank: "", n: "", c: "" });
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-mid-del")) {
      const term = btn.getAttribute("data-lt-proc-term");
      const idx = Number(btn.getAttribute("data-lt-proc-mid-del"));
      if (store.proc.midRows[term] && Number.isInteger(idx)) {
        store.proc.midRows[term].splice(idx, 1);
        store.proc.copiedStep = null;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-fin-add")) {
      const term = btn.getAttribute("data-lt-proc-fin-add");
      if (!store.proc.finRows[term]) store.proc.finRows[term] = [];
      store.proc.finRows[term].push({ name: "", rank: "", n: "", g: "", c: "" });
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-fin-del")) {
      const term = btn.getAttribute("data-lt-proc-term");
      const idx = Number(btn.getAttribute("data-lt-proc-fin-del"));
      if (store.proc.finRows[term] && Number.isInteger(idx)) {
        store.proc.finRows[term].splice(idx, 1);
        store.proc.copiedStep = null;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-plan-add")) {
      const nx = btn.getAttribute("data-lt-proc-plan-add");
      const val = rootEl.querySelector("#lt-proc-plan-add-sel")?.value;
      if (nx && val && store.termPlan[nx] && !store.termPlan[nx].includes(val)) {
        store.termPlan[nx].push(val);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-open-add")) {
      const nx = btn.getAttribute("data-lt-proc-open-add");
      const val = rootEl.querySelector("#lt-proc-open-add-sel")?.value;
      if (nx && val) {
        if (!store.proc.open[nx]) store.proc.open[nx] = [];
        if (!store.proc.open[nx].includes(val)) {
          store.proc.open[nx].push(val);
          rerenderWholeTab(rootEl, D);
        }
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-open-del-term")) {
      const nx = btn.getAttribute("data-lt-proc-open-del-term");
      const subj = btn.getAttribute("data-lt-proc-open-del-subj");
      if (nx && store.proc.open[nx]) {
        store.proc.open[nx] = store.proc.open[nx].filter((x) => x !== subj);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-proc-demo")) {
      const demo = getProcessDemoData(D);
      store.proc = createEmptyProcessState();
      store.proc.midRows = demo.midRows;
      store.proc.finRows = demo.finRows;
      store.proc.left = demo.left;
      store.proc.open = demo.open;
      store.proc.mock = demo.mock;
      store.proc.demo = true;
      store.termPlan = {
        "2-1": [...demo.plan["2-1"]],
        "2-2": [...demo.plan["2-2"]],
        "3-1": [...demo.plan["3-1"]],
      };
      store.goals = demo.goalRows.slice(0, 3).map((r) => ({
        key: getRowGoalKey(r),
        tileKey: getRowTileKey(r),
        row: r,
      }));
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-clear")) {
      store.proc = createEmptyProcessState();
      store.goals = [];
      store.termPlan = { "2-1": [], "2-2": [], "3-1": [] };
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-proc-copy")) {
      const curIdx = Math.max(0, Math.min(STEP.length - 1, store.proc.stepIdx || 0));
      const [stepName] = STEP[curIdx];
      const rec = buildProcessRec(store);
      const goalRows = store.goals.map((g) => g.row);
      const cardData = card(stepName, rec, goalRows, D);
      const text = buildProcessCopyText(stepName, cardData);
      const markCopied = () => {
        store.proc.copiedStep = stepName;
        rerenderWholeTab(rootEl, D);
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
        markCopied();
      }
      return;
    }

    // 과목 고르기 탭
    if (btn.hasAttribute("data-lt-choose-grade")) {
      const gid = btn.getAttribute("data-lt-choose-grade");
      const found = CHOOSE_GRADES.find((g) => g.id === gid);
      if (found) {
        store.chooseGradeView = found.id;
        store.chooseCollapsedTerms = new Set(found.collapsed);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-term-fold")) {
      const tid = btn.getAttribute("data-lt-term-fold");
      if (tid) {
        if (!store.chooseCollapsedTerms) store.chooseCollapsedTerms = new Set();
        if (store.chooseCollapsedTerms.has(tid)) store.chooseCollapsedTerms.delete(tid);
        else store.chooseCollapsedTerms.add(tid);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-g1-parent")) {
      const pName = btn.getAttribute("data-lt-g1-parent") || "";
      store.chooseActiveParent = store.chooseActiveParent === pName ? "" : pName;
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-g1-custom-add")) {
      const tid = btn.getAttribute("data-lt-g1-custom-add");
      const inp = rootEl.querySelector(`[data-lt-g1-custom-input="${tid}"]`);
      const name = String(inp?.value || "").trim().slice(0, 30);
      if (tid && name) {
        if (!store.chooseCustomGrade1[tid]) store.chooseCustomGrade1[tid] = [];
        if (!store.chooseCustomGrade1[tid].includes(name)) {
          store.chooseCustomGrade1[tid].push(name);
          saveRememberedStateIfEnabled();
        }
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-g1-custom-del")) {
      const tid = btn.getAttribute("data-lt-g1-custom-del");
      const name = btn.getAttribute("data-lt-g1-custom-name");
      if (tid && name && store.chooseCustomGrade1[tid]) {
        store.chooseCustomGrade1[tid] = store.chooseCustomGrade1[tid].filter((x) => x !== name);
        upsertFinRowByName(tid, name, { g: "", rank: "", n: "", tie: "", c: "" });
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-choose-timing")) {
      const found = CHOOSE_TIMINGS.find((t) => t.id === btn.getAttribute("data-lt-choose-timing"));
      if (found) {
        store.chooseTiming = found.id;
        store.chooseActiveTerm = found.defaultTerm;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-choose-area")) {
      store.chooseArea = btn.getAttribute("data-lt-choose-area") || "전체";
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-choose-term")) {
      store.chooseActiveTerm = btn.getAttribute("data-lt-choose-term") || "2-1";
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-choose-add")) {
      const sName = btn.getAttribute("data-lt-choose-add");
      const term = store.chooseActiveTerm;
      if (sName && store.termPlan[term]) {
        const idx = store.termPlan[term].indexOf(sName);
        if (idx >= 0) store.termPlan[term].splice(idx, 1);
        else store.termPlan[term].push(sName);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-plan-remove-term")) {
      const term = btn.getAttribute("data-lt-plan-remove-term");
      const sName = btn.getAttribute("data-lt-plan-remove-subj");
      if (term && store.termPlan[term]) {
        store.termPlan[term] = store.termPlan[term].filter((x) => x !== sName);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-rank-toggle")) {
      store.chooseRanksOpen = !store.chooseRanksOpen;
      if (store.chooseRanksOpen && store.chooseRanks.length === 0) {
        store.chooseRanks.push({ name: "", rank: "", n: "" });
      }
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-rank-add")) {
      store.chooseRanksOpen = true;
      store.chooseRanks.push({ name: "", rank: "", n: "" });
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-rank-del")) {
      const idx = Number(btn.getAttribute("data-lt-rank-del"));
      if (Number.isInteger(idx) && idx >= 0) {
        store.chooseRanks.splice(idx, 1);
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-choose-demo")) {
      const demo = getChooseDemoData(D, "2-1");
      store.chooseTiming = demo.timing;
      store.chooseActiveTerm = "2-2";
      store.manualG5 = demo.g5;
      store.manualInput5 = demo.g5.toFixed(2);
      store.manualInput9 = to9(demo.g5).toFixed(2);
      store.goals = demo.goalRows.slice(0, 3).map((r) => ({
        key: getRowGoalKey(r),
        tileKey: getRowTileKey(r),
        row: r,
      }));
      store.chooseRanks = demo.rankRows.map((x) => ({ ...x }));
      store.chooseRanksOpen = true;
      store.termPlan = {
        "2-1": [...demo.termPlan["2-1"]],
        "2-2": [...demo.termPlan["2-2"]],
        "3-1": [...demo.termPlan["3-1"]],
      };
      store.chooseDemo = true;
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-choose-clear")) {
      store.chooseDemo = false;
      store.chooseRanks = [];
      store.chooseRanksOpen = false;
      store.termPlan = { "2-1": [], "2-2": [], "3-1": [] };
      store.goals = [];
      rerenderWholeTab(rootEl, D);
      return;
    }

    // 전구판 탭
    if (btn.hasAttribute("data-lt-kind")) {
      const nextKind = Number(btn.getAttribute("data-lt-kind"));
      if (store.kind !== nextKind) {
        store.kind = nextKind;
        store.selectedKey = null;
        store.drawerDetailOpen = false;
        store.mobileDetailOpen = false;
        syncBoardCtrlStates(rootEl);
        updateBoardDynamic(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-status-filter")) {
      const st = btn.getAttribute("data-lt-status-filter") || "all";
      store.statusFilter = store.statusFilter === st && st !== "all" ? "all" : st;
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-dept-clear")) {
      store.dept = "";
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
      rootEl.querySelector("#lt-dept-input")?.focus();
      return;
    }

    if (btn.hasAttribute("data-lt-field")) {
      const f = btn.getAttribute("data-lt-field");
      store.field = store.field === f ? null : f;
      if (store.field) store.dept = "";
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-region")) {
      const reg = btn.getAttribute("data-lt-region");
      if (store.regions.has(reg)) store.regions.delete(reg);
      else store.regions.add(reg);
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-qual")) {
      const qId = Number(btn.getAttribute("data-lt-qual"));
      if (store.quals.has(qId)) store.quals.delete(qId);
      else store.quals.add(qId);
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-sn-clear")) {
      store.snInputs = { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" };
      rootEl.querySelectorAll("[data-lt-sn]").forEach((sel) => {
        sel.value = "";
      });
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-toggle-sim")) {
      store.ltSimOpen = !store.ltSimOpen;
      if (store.ltSimOpen) store.moreOpen = false;
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-sim-key")) {
      const k = btn.getAttribute("data-lt-sim-key");
      const v = Number(btn.getAttribute("data-lt-sim-val"));
      if (k && Number.isFinite(v) && k in store) {
        store[k] = v;
        rerenderWholeTab(rootEl, D);
      }
      return;
    }

    if (btn.hasAttribute("data-lt-sim-reset")) {
      store.ltSimKor = 0;
      store.ltSimMath = 0;
      store.ltSimEng = 0;
      store.ltSimQKor = 0;
      store.ltSimQMath = 0;
      rerenderWholeTab(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-toggle-more")) {
      store.moreOpen = !store.moreOpen;
      if (store.moreOpen) store.ltSimOpen = false;
      syncBoardCtrlStates(rootEl);
      return;
    }

    if (btn.hasAttribute("data-lt-tab")) {
      store.mobileTab = btn.getAttribute("data-lt-tab") === "tree" ? "tree" : "board";
      syncBoardCtrlStates(rootEl);
      return;
    }

    if (btn.hasAttribute("data-lt-subj-toggle")) {
      const sid = Number(btn.getAttribute("data-lt-subj-toggle"));
      if (store.taken.has(sid)) store.taken.delete(sid);
      else store.taken.add(sid);
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-subj-expand")) {
      const sid = Number(btn.getAttribute("data-lt-subj-expand"));
      if (store.expandedSubjIds.has(sid)) store.expandedSubjIds.clear();
      else {
        store.expandedSubjIds.clear();
        store.expandedSubjIds.add(sid);
      }
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-subj-expand-close")) {
      store.expandedSubjIds.clear();
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-tile-key")) {
      const key = btn.getAttribute("data-lt-tile-key");
      if (store.selectedKey === key && store.drawerDetailOpen) {
        store.selectedKey = null;
        store.drawerDetailOpen = false;
        store.mobileDetailOpen = false;
      } else {
        store.selectedKey = key;
        store.drawerDetailOpen = true;
        store.mobileDetailOpen = true;
      }
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-clear-select") || btn.hasAttribute("data-lt-close-drawer")) {
      store.selectedKey = null;
      store.drawerDetailOpen = false;
      store.mobileDetailOpen = false;
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-see-subjects")) {
      store.drawerDetailOpen = false;
      store.mobileDetailOpen = false;
      store.mobileTab = "tree";
      syncBoardCtrlStates(rootEl);
      updateBoardDynamic(rootEl, D);
      return;
    }

    if (btn.hasAttribute("data-lt-save-png")) {
      const dataUrl = buildSharePngDataUrl(D);
      const kindObj = KIND_OPTIONS.find((k) => k.id === store.kind) || KIND_OPTIONS[0];
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `ipsi-techtree-${kindObj.slug}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  });

  activeBeforePrint = () => {
    const snap = computeSnapshot(D);
    const printEl = rootEl.querySelector("#lt-print-sheet");
    if (printEl) printEl.innerHTML = renderPrintSheetHtml(D, snap.tiles, snap.counts, snap.explicitTile);
  };
  window.addEventListener("beforeprint", activeBeforePrint);
}
