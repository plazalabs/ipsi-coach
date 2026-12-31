/**
 * 과목 고르기 탭 렌더링 — WONSUMMER STUDIO
 * - 모든 계산은 js/core/lampChoose.js 와 data/lamp-tree.json 에만 의존한다.
 * - 입력값은 메모리에만 두고 저장소나 주소에 넣지 않는다.
 * - 인라인 style 속성 0개, 출력 문자열 전체 escapeHtml 적용.
 */

import { to9, SUNEUNG } from "../core/lampTree.js";
import { AREA, choose, load } from "../core/lampChoose.js";
import { escapeHtml } from "../icons.js";

const CHOOSE_NOTICE =
  "과목 판정은 참고입니다. 34%와 66%는 5등급제 2등급, 3등급 선이고, 학교가 여는 과목과 신청 기간은 학교에서 확인하세요.";
const CHOOSE_MISSING_NOTE =
  "제2외국어와 융합선택 과목은 현재 45과목 자료에 포함되어 있지 않습니다.";

export const CHOOSE_TIMINGS = [
  { id: "1-1", label: "고1 1학기 뒤", defaultTerm: "2-1" },
  { id: "1-2", label: "고1 2학기 뒤", defaultTerm: "2-1" },
  { id: "2-1", label: "고2 1학기 뒤", defaultTerm: "2-2" },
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
  // choosetest.mjs의 지어낸 예시 성적(실제 학생 것이 아님)과 동적 목표 조회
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

export function renderChooseTab(ui, D) {
  const goalRows = ui.goals.map((g) => g.row);
  const rankMap = buildRankMapFromRows(ui.chooseRanks);
  const me = { g5: ui.g5, pct: ui.kind === 2 ? ui.pct : null };
  const ctx = { rank: rankMap, goals: goalRows, me };

  const timingBtns = CHOOSE_TIMINGS.map(
    (t) => `
      <button
        type="button"
        class="lt-seg-btn${ui.chooseTiming === t.id ? " is-active" : ""}"
        data-lt-choose-timing="${escapeHtml(t.id)}"
        aria-pressed="${ui.chooseTiming === t.id ? "true" : "false"}"
      >${escapeHtml(t.label)}</button>`
  ).join("");

  const hasAnyData =
    ui.chooseDemo ||
    ui.chooseRanks.some((r) => r.name || r.rank || r.n) ||
    PLAN_TERMS.some((t) => (ui.termPlan[t.id] || []).length > 0) ||
    ui.goals.length > 0;

  // 들은 과목 석차 비율 입력 표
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
      : `<p class="lt-rank-empty">들은 과목의 석차와 수강자 수를 넣으면 상위 %로 자동 계산합니다. 등급만 알면 비워 두세요.</p>`;

  // 과목 판정 목록 (고1 공통과목 제외 40과목)
  const areaBtns = AREA_FILTER_KEYS.map(
    (ak) => `
      <button
        type="button"
        class="lt-chip${ui.chooseArea === ak ? " is-active" : ""}"
        data-lt-choose-area="${escapeHtml(ak)}"
        aria-pressed="${ui.chooseArea === ak ? "true" : "false"}"
      >${escapeHtml(ak)}</button>`
  ).join("");

  const selectableSubjects = D.subj.filter((name) => !BASE_COMMON.has(name));
  const evaluated = selectableSubjects
    .filter((name) => ui.chooseArea === "전체" || getSubjectAreaLabel(name) === ui.chooseArea)
    .map((name) => choose(name, ctx, D))
    .sort((a, b) => (VERDICT_ORDER[a.v] ?? 9) - (VERDICT_ORDER[b.v] ?? 9));

  const activeTermList = ui.termPlan[ui.chooseActiveTerm] || [];
  const activeTermSet = new Set(activeTermList);

  const cardsHtml = evaluated
    .map((item) => {
      const inActiveTerm = activeTermSet.has(item.name);
      const isSun = SUNEUNG_SET.has(item.name);
      const toneCls =
        item.v === "듣기" || item.v === "듣기(미리 준비)"
          ? "is-take"
          : item.v === "고민"
            ? "is-think"
            : "is-avoid";
      return `
        <button
          type="button"
          class="lt-choose-card ${toneCls}${inActiveTerm ? " is-in-plan" : ""}"
          data-lt-choose-add="${escapeHtml(item.name)}"
          aria-pressed="${inActiveTerm ? "true" : "false"}"
        >
          <span class="lt-choose-card-main">
            <span class="lt-choose-card-top">
              <span class="lt-choose-card-name">${escapeHtml(item.name)}</span>
              ${isSun ? `<span class="lt-suneung-badge">수능</span>` : ""}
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

  // 오른쪽 학기 칸 셋 (2-1, 2-2, 3-1)
  const termBoxesHtml = PLAN_TERMS.map((term) => {
    const list = ui.termPlan[term.id] || [];
    const loadRes = load(list, ctx, D);
    const isOver = loadRes.n >= 3;
    const isActive = ui.chooseActiveTerm === term.id;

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
      <section class="lt-term-box${isActive ? " is-active" : ""}${isOver ? " is-overloaded" : ""}" aria-label="${escapeHtml(term.label)} 과목 칸">
        <div class="lt-term-head">
          <button
            type="button"
            class="lt-term-select-btn"
            data-lt-choose-term="${escapeHtml(term.id)}"
            aria-pressed="${isActive ? "true" : "false"}"
          >
            <span class="lt-term-title">${escapeHtml(term.label)}</span>
            <span class="lt-term-count">${list.length}과목${isActive ? " · 여기에 담는 중" : ""}</span>
          </button>
        </div>
        <div class="lt-plan-chips">
          ${chipsHtml}
        </div>
        ${loadWarnHtml}
      </section>`;
  }).join("");

  return `
    <div class="lt-choose-view" id="lt-choose-view">
      ${
        ui.chooseDemo
          ? `<div class="lt-demo-banner" role="status">
              <span><strong>지어낸 예시입니다.</strong> 실제 학생의 성적이 아니며, 숫자 확인용입니다.</span>
              <button type="button" class="lt-text-btn" data-lt-choose-clear="true">모두 지우기</button>
            </div>`
          : ""
      }

      <section class="lt-choose-top" aria-label="시기와 목표 전구">
        <div class="lt-choose-top-left">
          <span class="lt-strip-label">지금 시기</span>
          <div class="lt-kind-group" role="group" aria-label="지금 시기 선택">
            ${timingBtns}
          </div>
          <div class="lt-choose-demo-actions">
            <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-choose-demo="true">예시 넣어 보기</button>
            ${hasAnyData ? `<button type="button" class="lt-action-btn" data-lt-choose-clear="true">모두 지우기</button>` : ""}
          </div>
        </div>
        <div class="lt-choose-top-right">
          <span class="lt-strip-label">목표 전구 (최대 3개 · 전구판과 공유)</span>
          ${renderGoalSlotsHtml(ui.goals, D)}
        </div>
      </section>

      <section class="lt-rank-section" aria-label="들은 과목 석차 비율">
        <div class="lt-rank-head">
          <div>
            <h2 class="lt-sub-title">들은 과목 석차 비율 (선택)</h2>
            <p class="lt-sub-desc">현재 내신 기준: 5등급제 ${escapeHtml(ui.g5.toFixed(2))} (9등급제 약 ${escapeHtml(to9(ui.g5).toFixed(2))}) · 석차와 수강자 수를 넣으면 상위 %를 계산합니다.</p>
          </div>
          <div class="lt-rank-head-actions">
            <button type="button" class="lt-action-btn" data-lt-rank-toggle="true" aria-expanded="${ui.chooseRanksOpen ? "true" : "false"}">
              ${ui.chooseRanksOpen ? "석차 칸 접기 ▴" : `석차 칸 열기 (${Object.keys(rankMap).length}개) ▾`}
            </button>
            ${ui.chooseRanksOpen ? `<button type="button" class="lt-action-btn lt-action-btn--save" data-lt-rank-add="true">+ 과목 추가</button>` : ""}
          </div>
        </div>
        ${ui.chooseRanksOpen ? `<div class="lt-rank-list">${rankRowsHtml}</div>` : ""}
      </section>

      <div class="lt-choose-workspace">
        <div class="lt-choose-list-col" aria-label="과목 판정 목록">
          <div class="lt-choose-list-head">
            <h2 class="lt-sub-title">과목 판정 (${evaluated.length}과목)</h2>
            <div class="lt-chip-row" role="group" aria-label="교과 걸러보기">
              ${areaBtns}
            </div>
          </div>
          <div class="lt-choose-cards">
            ${cardsHtml}
          </div>
        </div>

        <aside class="lt-choose-plan-col" aria-label="학기별 과목 담기">
          <h2 class="lt-sub-title">학기별 담은 과목</h2>
          <p class="lt-sub-desc">학기 칸을 고른 뒤 왼쪽 과목 카드를 누르면 담깁니다. 판정이 피하기여도 담기를 막지 않습니다.</p>
          <div class="lt-term-boxes">
            ${termBoxesHtml}
          </div>
        </aside>
      </div>

      <footer class="lt-bottom-bar" aria-label="과목 고르기 안내">
        <p class="lt-bottom-disc">${escapeHtml(CHOOSE_NOTICE)}</p>
        <p class="lt-bottom-src">${escapeHtml(CHOOSE_MISSING_NOTE)} · WONSUMMER STUDIO</p>
      </footer>
    </div>
  `;
}
