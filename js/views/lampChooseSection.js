/**
 * 과목 고르기 탭 렌더링 (LAYOUT2.md 전체 폭 50/50 · 내부 스크롤) — WONSUMMER STUDIO
 * - 모든 계산은 js/core/lampChoose.js 와 data/lamp-tree.json 에만 의존한다.
 * - 입력값은 메모리에만 두고 저장소나 주소에 넣지 않는다.
 * - 인라인 style 속성 0개, 출력 문자열 전체 escapeHtml 적용.
 */

import { known } from "../core/lampFollow.js";
import { to9, SUNEUNG } from "../core/lampTree.js";
import { AREA, choose, load } from "../core/lampChoose.js";
import { GRADE1, nextOf } from "../core/lampGuide.js";
import { getEffectiveG5, getFinRowByName } from "../core/lampStore.js";
import { escapeHtml } from "../icons.js";

const CHOOSE_NOTICE =
  "과목 판정은 참고입니다. 34%와 66%는 5등급제 2등급, 3등급 선이고, 학교가 여는 과목과 신청 기간은 학교에서 확인하세요.";

export const CHOOSE_GRADES = [
  { id: "고1", label: "고1", collapsed: [] },
  { id: "고2", label: "고2", collapsed: ["1-1", "1-2"] },
  { id: "고3", label: "고3", collapsed: ["1-1", "1-2", "2-1", "2-2"] },
];

export const CHOOSE_TIMINGS = [
  { id: "1-1", label: "고1 1학기 뒤", defaultTerm: "2-1" },
  { id: "1-2", label: "고1 2학기 뒤", defaultTerm: "2-1" },
  { id: "2-1", label: "고2 1학기 뒤", defaultTerm: "2-2" },
];

export const GRADE1_TERMS = [
  { id: "1-1", label: "1-1 학기" },
  { id: "1-2", label: "1-2 학기" },
];

export const PLAN_TERMS = [
  { id: "2-1", label: "2-1 학기" },
  { id: "2-2", label: "2-2 학기" },
  { id: "3-1", label: "3-1 학기" },
];

const BASE_COMMON = new Set(["공통국어", "공통영어", "공통수학", "통합과학", "통합사회"]);
const SUNEUNG_SET = new Set(SUNEUNG);
const KIND_SHORT = ["교과", "종합", "정시"];

const VERDICT_ORDER = {
  "듣기": 0,
  "듣기(미리 준비)": 1,
  "고민": 2,
  "피하기": 3,
};

const AREA_FILTER_KEYS = ["전체", "수학", "과학", "사회", "국어", "영어", "정보"];

function fmtUnivWithCampus(row, D) {
  const base = D.univ[row[0]][0];
  return row[9] ? `${base} ${row[9]}` : base;
}

export function buildRankMapFromRows(rows) {
  const map = {};
  for (const item of rows || []) {
    if (!item.name) continue;
    const r = Number(item.rank);
    const n = Number(item.n);
    if (Number.isFinite(r) && Number.isFinite(n) && r > 0 && n > 0 && r <= n) {
      map[item.name] = +((r / n) * 100).toFixed(1);
    }
  }
  return map;
}

export function getChooseDemoData(D, timingId) {
  const g1 = D.row.find((r) => r[1] === 1 && r[3] === "정보융합학부");
  const g2 = D.row.find(
    (r) => r[1] === 1 && r[3] === "산업경영공학과" && D.univ[r[0]][1] === "대전·세종·충청" && r[7] >= 0
  );
  const g3 = D.row.find(
    (r) => r[1] === 1 && r[3] === "산업경영공학과" && D.univ[r[0]][1] === "부산·울산·경남" && r[7] >= 0
  );
  const goalRows = [g1, g2, g3].filter(Boolean);

  const t1 = {
    공통국어: 45,
    공통수학: 50,
    공통영어: 40,
    통합사회: 55,
    통합과학: 35,
  };
  const t2 = {
    공통국어: 40,
    공통수학: 35,
    공통영어: 30,
    통합사회: 50,
    통합과학: 45,
    문학: 50,
    대수: 45,
    "인공지능 수학": 60,
    "영어Ⅰ": 32,
    물리학: 55,
    화학: 70,
    지구과학: 25,
  };

  const src = timingId === "1-1" ? t1 : t2;
  const rankRows = Object.entries(src).map(([name, pct]) => ({
    name,
    rank: String(pct),
    n: "100",
  }));

  return {
    timing: timingId || "2-1",
    g5: 2.7,
    goalRows,
    rankRows,
    termPlan: {
      "2-1": ["대수", "물리학", "화학", "지구과학"],
      "2-2": ["미적분Ⅰ", "기하", "역학과 에너지", "물질과 에너지"],
      "3-1": ["미적분Ⅱ", "확률과 통계", "전자기와 양자"],
    },
  };
}

function getSubjectAreaLabel(name) {
  for (const [ar, list] of Object.entries(AREA)) {
    if (list.includes(name)) return ar;
  }
  return "정보";
}

function renderVerdictBadge(verdict) {
  if (verdict === "듣기" || verdict === "듣기(미리 준비)") {
    const cls = verdict === "듣기" ? "lt-verdict--take" : "lt-verdict--prep";
    return `
      <span class="lt-verdict ${cls}">
        <svg class="lt-verdict-ico" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M10 2.5a5 5 0 0 0-3 9v1.5h6v-1.5a5 5 0 0 0-3-9Zm-2 12.5h4v1.5H8V15Zm1 2.5h2v1H9v-1Z" fill="currentColor"/>
        </svg>
        <span>${escapeHtml(verdict)}</span>
      </span>`;
  }
  if (verdict === "고민") {
    return `
      <span class="lt-verdict lt-verdict--think">
        <svg class="lt-verdict-ico" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/>
          <path d="M7.8 7.8a2.2 2.2 0 1 1 3.3 1.9c-.7.4-1.1.9-1.1 1.8v.4m0 2.4h.01" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
        <span>고민</span>
      </span>`;
  }
  return `
    <span class="lt-verdict lt-verdict--avoid">
      <svg class="lt-verdict-ico" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
        <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/>
        <line x1="4.8" y1="4.8" x2="15.2" y2="15.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
      <span>피하기</span>
    </span>`;
}

export function renderGoalSlotsHtml(goals, D) {
  const slots = [];
  for (let i = 0; i < 3; i++) {
    const g = goals[i];
    if (g) {
      const r = g.row;
      const uName = fmtUnivWithCampus(r, D);
      const kindLabel = KIND_SHORT[r[1]] || "";
      slots.push(`
        <div class="lt-goal-slot is-filled">
          <div class="lt-goal-slot-body">
            <span class="lt-goal-slot-univ">${escapeHtml(uName)}</span>
            <span class="lt-goal-slot-dept">${escapeHtml(r[3])} · ${escapeHtml(kindLabel)}</span>
          </div>
          <button
            type="button"
            class="lt-goal-remove"
            data-lt-goal-remove="${escapeHtml(g.key)}"
            aria-label="${escapeHtml(uName)} ${escapeHtml(r[3])} 목표에서 빼기"
          >×</button>
        </div>
      `);
    } else {
      slots.push(`
        <button type="button" class="lt-goal-slot is-empty" data-lt-go-board="true">
          <span class="lt-goal-slot-empty-txt">+ 전구판에서 담기</span>
        </button>
      `);
    }
  }
  return `<div class="lt-goal-slots" aria-label="목표 전구 최대 3개">${slots.join("")}</div>`;
}

export function renderChooseControlsHtml(ui) {
  const gradeBtns = CHOOSE_GRADES.map(
    (g) => `
      <button
        type="button"
        class="lt-seg-btn${(ui.chooseGradeView || "고1") === g.id ? " is-active" : ""}"
        data-lt-choose-grade="${escapeHtml(g.id)}"
        aria-pressed="${(ui.chooseGradeView || "고1") === g.id ? "true" : "false"}"
      >${escapeHtml(g.label)}</button>`
  ).join("");

  const hasAnyData =
    ui.chooseDemo ||
    ui.chooseRanks.some((r) => r.name || r.rank || r.n) ||
    PLAN_TERMS.some((t) => (ui.termPlan[t.id] || []).length > 0) ||
    ui.goals.length > 0;

  return `
    <div class="lt-ctrl-inline">
      <div class="lt-kind-group" role="group" aria-label="현재 학년">${gradeBtns}</div>
      <button type="button" class="lt-action-btn" data-lt-rank-toggle="true" aria-expanded="${ui.chooseRanksOpen ? "true" : "false"}">
        석차 비율 (${Object.keys(buildRankMapFromRows(ui.chooseRanks)).length})${ui.chooseRanksOpen ? " ▴" : " ▾"}
      </button>
      <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-choose-demo="true">예시 넣어 보기</button>
      ${hasAnyData ? `<button type="button" class="lt-action-btn" data-lt-choose-clear="true">모두 지우기</button>` : ""}
    </div>
  `;
}

function renderGrade1TermBox(term, ui) {
  const isCollapsed = ui.chooseCollapsedTerms?.has?.(term.id) || false;
  const customList = ui.chooseCustomGrade1?.[term.id] || [];
  const rows = [
    ...GRADE1.map((item) => ({ ...item, custom: false })),
    ...customList.map((name) => ({ name, rank: true, custom: true })),
  ];

  const rowsHtml = rows
    .map((item) => {
      const saved = getFinRowByName(term.id, item.name);
      const isParentActive = ui.chooseActiveParent === item.name;
      const nextList = nextOf(item.name);
      const gOpts = [`<option value="">등급</option>`];
      for (let g = 1; g <= 5; g++) {
        gOpts.push(`<option value="${g}"${saved && String(saved.g) === String(g) ? " selected" : ""}>${g}등급</option>`);
      }

      const controlsHtml = !item.rank
        ? `<span class="lt-g1-norank">등급 안 나옴</span>`
        : `
          <div class="lt-g1-inputs">
            <select
              class="lt-tbl-select lt-g1-sel"
              data-lt-g1-term="${escapeHtml(term.id)}"
              data-lt-g1-name="${escapeHtml(item.name)}"
              data-lt-g1-field="g"
              aria-label="${escapeHtml(term.label)} ${escapeHtml(item.name)} 등급"
            >${gOpts.join("")}</select>
            <input
              type="number"
              min="1"
              step="1"
              class="lt-tbl-input lt-g1-num"
              data-lt-g1-term="${escapeHtml(term.id)}"
              data-lt-g1-name="${escapeHtml(item.name)}"
              data-lt-g1-field="rank"
              value="${escapeHtml(saved?.rank ?? "")}"
              placeholder="석차"
              aria-label="${escapeHtml(term.label)} ${escapeHtml(item.name)} 석차"
            />
            <input
              type="number"
              min="1"
              step="1"
              class="lt-tbl-input lt-g1-num"
              data-lt-g1-term="${escapeHtml(term.id)}"
              data-lt-g1-name="${escapeHtml(item.name)}"
              data-lt-g1-field="n"
              value="${escapeHtml(saved?.n ?? "")}"
              placeholder="수강자"
              aria-label="${escapeHtml(term.label)} ${escapeHtml(item.name)} 수강자 수"
            />
            ${
              item.custom
                ? `<button type="button" class="lt-row-del-btn" data-lt-g1-custom-del="${escapeHtml(term.id)}" data-lt-g1-custom-name="${escapeHtml(item.name)}" aria-label="${escapeHtml(item.name)} 삭제">×</button>`
                : ""
            }
          </div>`;

      return `
        <div class="lt-g1-row${isParentActive ? " is-active-parent" : ""}">
          <button
            type="button"
            class="lt-g1-name-btn"
            data-lt-g1-parent="${escapeHtml(item.name)}"
            aria-pressed="${isParentActive ? "true" : "false"}"
            title="${nextList.length > 0 ? `누르면 이어지는 과목(${nextList.join(", ")})이 왼쪽에서 밝아집니다` : item.name}"
          >${escapeHtml(item.name)}</button>
          ${controlsHtml}
        </div>`;
    })
    .join("");

  return `
    <section class="lt-term-box lt-term-box--grade1${isCollapsed ? " is-collapsed" : ""}" aria-label="${escapeHtml(term.label)} 공통 과목 칸">
      <div class="lt-term-head">
        <button
          type="button"
          class="lt-term-select-btn"
          data-lt-term-fold="${escapeHtml(term.id)}"
          aria-expanded="${isCollapsed ? "false" : "true"}"
        >
          <span class="lt-term-title">${escapeHtml(term.label)} <span class="lt-g1-badge">공통, 이미 정해짐</span></span>
          <span class="lt-term-count">${isCollapsed ? "펼치기 ▾" : "접기 ▴"}</span>
        </button>
      </div>
      ${
        isCollapsed
          ? ""
          : `
        <div class="lt-g1-list">${rowsHtml}</div>
        <div class="lt-g1-custom-bar">
          <input
            type="text"
            class="lt-tbl-input lt-g1-custom-in"
            data-lt-g1-custom-input="${escapeHtml(term.id)}"
            placeholder="추가 과목명 (예: 정보)"
            aria-label="${escapeHtml(term.label)} 우리 학교 다른 과목 이름"
          />
          <button type="button" class="lt-action-btn" data-lt-g1-custom-add="${escapeHtml(term.id)}">우리 학교는 달라요 (+ 과목 더하기)</button>
        </div>`
      }
    </section>
  `;
}

export function renderChooseTab(ui, D) {
  const goalRows = ui.goals.map((g) => g.row);
  // 1-1, 1-2 finRows에 입력한 석차/수강자 수도 과목 판정 rankMap에 자동 합산
  const g1Known = known({ "1-1": ui.proc?.finRows?.["1-1"] || [], "1-2": ui.proc?.finRows?.["1-2"] || [] });
  const rankMap = { ...g1Known.rank, ...buildRankMapFromRows(ui.chooseRanks) };
  const effG5 = getEffectiveG5();
  const me = effG5 != null ? { g5: effG5, pct: ui.pct } : undefined;
  const ctx = { rank: rankMap, grade: g1Known.grade, goals: goalRows, me };

  const subjOptions = (selected) => {
    const opts = [`<option value="">과목 선택</option>`];
    for (const sName of D.subj) {
      opts.push(`<option value="${escapeHtml(sName)}"${selected === sName ? " selected" : ""}>${escapeHtml(sName)}</option>`);
    }
    return opts.join("");
  };

  const rankRowsHtml =
    ui.chooseRanks.length > 0
      ? ui.chooseRanks
          .map((row, idx) => {
            const rv = Number(row.rank);
            const nv = Number(row.n);
            const pctText =
              Number.isFinite(rv) && Number.isFinite(nv) && rv > 0 && nv > 0 && rv <= nv
                ? `상위 ${((rv / nv) * 100).toFixed(1)}%`
                : "미계산";
            return `
              <div class="lt-rank-row" data-lt-rank-row="${idx}">
                <select class="lt-rank-select" data-lt-rank-field="name" data-lt-rank-idx="${idx}" aria-label="들은 과목 ${idx + 1}">
                  ${subjOptions(row.name)}
                </select>
                <input
                  type="number"
                  min="1"
                  step="1"
                  class="lt-rank-input"
                  data-lt-rank-field="rank"
                  data-lt-rank-idx="${idx}"
                  value="${escapeHtml(row.rank)}"
                  placeholder="석차"
                  aria-label="과목 ${idx + 1} 석차"
                />
                <input
                  type="number"
                  min="1"
                  step="1"
                  class="lt-rank-input"
                  data-lt-rank-field="n"
                  data-lt-rank-idx="${idx}"
                  value="${escapeHtml(row.n)}"
                  placeholder="수강자 수"
                  aria-label="과목 ${idx + 1} 수강자 수"
                />
                <span class="lt-rank-pct">${escapeHtml(pctText)}</span>
                <button type="button" class="lt-row-del-btn" data-lt-rank-del="${idx}" aria-label="과목 줄 삭제">×</button>
              </div>`;
          })
          .join("")
      : `<p class="lt-rank-empty">들은 과목의 석차와 수강자 수를 넣으면 상위 %를 계산합니다. 등급만 알면 비워 두세요.</p>`;

  const areaBtns = AREA_FILTER_KEYS.map(
    (ak) => `
      <button
        type="button"
        class="lt-chip${ui.chooseArea === ak ? " is-active" : ""}"
        data-lt-choose-area="${escapeHtml(ak)}"
        aria-pressed="${ui.chooseArea === ak ? "true" : "false"}"
      >${escapeHtml(ak)}</button>`
  ).join("");

  const highlightedNext = new Set(ui.chooseActiveParent ? nextOf(ui.chooseActiveParent) : []);
  const selectableSubjects = D.subj.filter((name) => !BASE_COMMON.has(name));
  const evaluated = selectableSubjects
    .filter((name) => ui.chooseArea === "전체" || getSubjectAreaLabel(name) === ui.chooseArea)
    .map((name) => choose(name, ctx, D))
    .sort((a, b) => {
      const ha = highlightedNext.has(a.name) ? 0 : 1;
      const hb = highlightedNext.has(b.name) ? 0 : 1;
      if (ha !== hb) return ha - hb;
      return (VERDICT_ORDER[a.v] ?? 9) - (VERDICT_ORDER[b.v] ?? 9);
    });

  const activeTermList = ui.termPlan[ui.chooseActiveTerm] || [];
  const activeTermSet = new Set(activeTermList);

  const cardsHtml = evaluated
    .map((item) => {
      const inActiveTerm = activeTermSet.has(item.name);
      const isSun = SUNEUNG_SET.has(item.name);
      const isNext = highlightedNext.has(item.name);
      const toneCls =
        item.v === "듣기" || item.v === "듣기(미리 준비)"
          ? "is-take"
          : item.v === "고민"
            ? "is-think"
            : "is-avoid";
      return `
        <button
          type="button"
          class="lt-choose-card ${toneCls}${inActiveTerm ? " is-in-plan" : ""}${isNext ? " is-next-highlight" : ""}"
          data-lt-choose-add="${escapeHtml(item.name)}"
          aria-pressed="${inActiveTerm ? "true" : "false"}"
        >
          <span class="lt-choose-card-main">
            <span class="lt-choose-card-top">
              <span class="lt-choose-card-name">${escapeHtml(item.name)}</span>
              ${isSun ? `<span class="lt-suneung-badge">수능</span>` : ""}
              ${isNext ? `<span class="lt-next-tag">${escapeHtml(ui.chooseActiveParent)} 이어짐</span>` : ""}
              ${inActiveTerm ? `<span class="lt-in-term-tag">${escapeHtml(ui.chooseActiveTerm)} 담김</span>` : ""}
            </span>
            <span class="lt-choose-card-why">${escapeHtml(item.why)}</span>
          </span>
          <span class="lt-choose-card-side">
            ${renderVerdictBadge(item.v)}
          </span>
        </button>`;
    })
    .join("");

  const grade1BoxesHtml = GRADE1_TERMS.map((t) => renderGrade1TermBox(t, ui)).join("");

  const termBoxesHtml = PLAN_TERMS.map((term) => {
    const list = ui.termPlan[term.id] || [];
    const loadRes = load(list, ctx, D);
    const isOver = loadRes.n >= 3;
    const isActive = ui.chooseActiveTerm === term.id;
    const isCollapsed = ui.chooseCollapsedTerms?.has?.(term.id) || false;

    const chipsHtml =
      list.length > 0
        ? list
            .map(
              (sName) => `
                <span class="lt-plan-chip">
                  <span>${escapeHtml(sName)}</span>
                  <button
                    type="button"
                    class="lt-plan-chip-del"
                    data-lt-plan-remove-term="${escapeHtml(term.id)}"
                    data-lt-plan-remove-subj="${escapeHtml(sName)}"
                    aria-label="${escapeHtml(term.label)}에서 ${escapeHtml(sName)} 빼기"
                  >×</button>
                </span>`
            )
            .join("")
        : `<span class="lt-plan-empty">왼쪽 과목 카드를 눌러 담으세요.</span>`;

    let loadWarnHtml = "";
    if (isOver) {
      const msg = loadRes.drop
        ? `이 학기에 몰렸습니다. 뺀다면 ${loadRes.drop}부터 보세요.`
        : `이 학기에 어려운 수학·과학이 ${loadRes.n}과목 몰렸습니다.`;
      loadWarnHtml = `<p class="lt-load-warn" role="status">${escapeHtml(msg)}</p>`;
    }

    return `
      <section class="lt-term-box${isActive ? " is-active" : ""}${isOver ? " is-overloaded" : ""}${isCollapsed ? " is-collapsed" : ""}" aria-label="${escapeHtml(term.label)} 과목 칸">
        <div class="lt-term-head">
          <button
            type="button"
            class="lt-term-select-btn"
            data-lt-choose-term="${escapeHtml(term.id)}"
            aria-pressed="${isActive ? "true" : "false"}"
          >
            <span class="lt-term-title">${escapeHtml(term.label)}</span>
            <span class="lt-term-count">${list.length}과목${isActive ? " · 담는 중" : ""}</span>
          </button>
          <button
            type="button"
            class="lt-text-btn"
            data-lt-term-fold="${escapeHtml(term.id)}"
            aria-expanded="${isCollapsed ? "false" : "true"}"
          >${isCollapsed ? "펼치기" : "접기"}</button>
        </div>
        ${
          isCollapsed
            ? ""
            : `
          <div class="lt-plan-chips">${chipsHtml}</div>
          ${loadWarnHtml}`
        }
      </section>`;
  }).join("");

  const g5Label =
    effG5 != null
      ? `내신 5등급제 ${effG5.toFixed(2)} (9등급제 약 ${to9(effG5).toFixed(2)})`
      : "내신 미입력 (권장 판정은 내신 없이 계산)";

  return `
    <div class="lt-choose-view lt-pane-shell" id="lt-choose-view">
      <div class="lt-choose-workspace lt-choose-workspace--v2">
        <div class="lt-pane lt-choose-list-col" aria-label="과목 판정 목록">
          ${
            ui.chooseDemo
              ? `<div class="lt-demo-banner" role="status">
                  <span><strong>지어낸 예시입니다.</strong> 실제 학생의 성적이 아닙니다.</span>
                  <button type="button" class="lt-text-btn" data-lt-choose-clear="true">모두 지우기</button>
                </div>`
              : ""
          }
          <div class="lt-choose-list-head">
            <div class="lt-pane-head-row">
              <h2 class="lt-sub-title">과목 판정 (${evaluated.length}과목)</h2>
              <span class="lt-sub-desc">${escapeHtml(g5Label)}</span>
            </div>
            ${
              ui.chooseActiveParent
                ? `<div class="lt-next-banner">
                    <span><strong>${escapeHtml(ui.chooseActiveParent)}</strong>에서 이어지는 과목(${highlightedNext.size}개)이 밝게 표시 중입니다.</span>
                    <button type="button" class="lt-text-btn" data-lt-g1-parent="">해제</button>
                  </div>`
                : ""
            }
            <div class="lt-chip-row" role="group" aria-label="교과 걸러보기">
              ${areaBtns}
            </div>
          </div>
          <div class="lt-choose-cards">
            ${cardsHtml}
          </div>
        </div>

        <aside class="lt-pane lt-choose-plan-col" aria-label="목표 전구와 학기별 과목 담기">
          <div class="lt-choose-goals-wrap">
            <span class="lt-strip-label">목표 전구 (최대 3개 · 전구판과 공유)</span>
            ${renderGoalSlotsHtml(ui.goals, D)}
          </div>

          ${
            ui.chooseRanksOpen
              ? `<section class="lt-rank-section" aria-label="들은 과목 석차 비율">
                  <div class="lt-rank-head">
                    <h2 class="lt-sub-title">들은 과목 석차 비율 (선택)</h2>
                    <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-rank-add="true">+ 과목 추가</button>
                  </div>
                  <div class="lt-rank-list">${rankRowsHtml}</div>
                </section>`
              : ""
          }

          <div class="lt-choose-terms-head">
            <h2 class="lt-sub-title">학기별 과목 (1-1 · 1-2 · 2-1 · 2-2 · 3-1)</h2>
            <p class="lt-sub-desc">${escapeHtml(CHOOSE_NOTICE)}</p>
          </div>
          <div class="lt-term-boxes">
            ${grade1BoxesHtml}
            ${termBoxesHtml}
          </div>
        </aside>
      </div>
    </div>
  `;
}
