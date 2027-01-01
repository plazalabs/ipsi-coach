/**
 * 하나씩 따라 하기 (#follow): 과목 고르기 / 내 성적 단계별 화면
 * - 계산은 순수 함수 js/core/lampFollow.js, js/core/lampGuide.js, js/core/lampTree.js 를 그대로 쓴다.
 * - 아무것도 입력하지 않고 "몰라요, 넘어가기"만 눌러도 끝까지 가서 답이 나온다.
 */

import { escapeHtml } from "../icons.js";
import { to5, to9 } from "../core/lampTree.js";
import { rankToGrades } from "../core/converter.js";
import { YEARS, YEAR_LABEL, GRADE1, yearSub, when } from "../core/lampGuide.js";
import {
  STEP_LABEL,
  subjectSteps,
  scoreSteps,
  termsFor,
  known,
  univName,
  findDept,
  answer,
} from "../core/lampFollow.js";
import {
  store,
  ensureStoreInitialized,
  getRowTileKey,
  getFinRowByName,
  upsertFinRowByName,
  getEffectiveG5,
  getScoreSourceInfo,
  getValidSnFromStore,
  toggleGoalRow,
  removeGoalByKey,
  saveRememberedStateIfEnabled,
} from "../core/lampStore.js";
import { getAskMatchFn } from "./askView.js";
import { renderV2FooterStrip, updateScoreStripDom } from "./v2Shell.js";

const FOLLOW_YEARS = YEARS.filter((y) => y !== "모름");
const FOLLOW_FIELDS = ["공학", "자연", "의약", "인문", "상경"];
const GRADE1_RANK_NAMES = GRADE1.filter((x) => x.rank).map((x) => x.name);
const MOCK_FIELDS = [
  { key: "kor", label: "국어" },
  { key: "math", label: "수학" },
  { key: "eng", label: "영어" },
  { key: "soc", label: "사회" },
  { key: "sci", label: "과학" },
  { key: "hist", label: "한국사" },
];

// 2~3학년 "과목 더하기"로 추가했지만 아직 등급을 누르지 않은 빈 줄을 화면에 유지하기 위한 메모리 목록
const addedSubjectsByTerm = { "2-1": [], "2-2": [], "3-1": [] };
// 과목 고르기 3단계에서 "석차도 알아요"를 눌렀는지 (세션 메모리)
let showRankInSubjectFlow = false;
// 평균 단계에서 고른 등급제 ("5" | "9" | null)
let avgScaleChoice = null;
// 평균 입력 오류 메시지
let avgErrorMsg = "";

function ensureFollowState() {
  if (!store.follow || typeof store.follow !== "object") {
    store.follow = { kind: "subject", step: "year", term: null, query: "", known: null };
  }
  const kind = store.follow.kind === "score" ? "score" : "subject";
  store.follow.kind = kind;
  const steps = kind === "score" ? scoreSteps : subjectSteps(store.guideYear);
  if (!steps.includes(store.follow.step)) {
    store.follow.step = steps[0];
  }
  return { kind, steps, step: store.follow.step };
}

function formatTermLabel(term) {
  const [y, s] = String(term || "1-1").split("-");
  return `${y}학년 ${s}학기`;
}

// 석차와 수강자 수가 맞게 들어 있으면 내 성적 화면과 같은 방법으로 5등급제 등급을 낸다. {g} 또는 {err} 또는 null
function rankGrade(row) {
  const has = (v) => v !== "" && v != null;
  if (!row || !has(row.rank) || !has(row.n)) return null;
  const c = rankToGrades(row.rank, row.n, { tieCount: has(row.tie) ? row.tie : 1, gradeSystem: "5" });
  return c && c.status === "calculated" ? { g: c.grade5 } : { err: true };
}

// 성적표가 9등급제인 학년(졸업생과 2024년까지 고1이 된 학생)은 등급 숫자를 그대로 누르면 틀리므로 석차로 넣는다
function isNineScale(today) {
  return store.guideYear === "졸업" || when(store.guideYear, today).scale === "9";
}

function rankNoteText(row) {
  const r = rankGrade(row);
  if (!r) return "";
  return r.err ? "석차와 수강자 수를 다시 확인해 주세요." : `석차로 계산하면 5등급제 ${r.g}등급입니다.`;
}

function resolveActiveTerm(today) {
  const terms = termsFor(store.guideYear, today);
  if (!store.follow.term || !terms.includes(store.follow.term)) {
    store.follow.term = terms[terms.length - 1] || "1-1";
  }
  return { terms, term: store.follow.term };
}

function renderStepBulbSvg(state) {
  if (state === "past") {
    return `
      <svg class="v2-follow-step-svg" viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
        <circle cx="14" cy="14" r="11.5" fill="#1E1B16" stroke="#F4B936" stroke-width="2" />
        <path d="M9 14.3L12.5 17.8L19.2 10.6" fill="none" stroke="#F4B936" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>`;
  }
  if (state === "now") {
    return `
      <svg class="v2-follow-step-svg" viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
        <circle cx="14" cy="14" r="13" fill="#F4B936" fill-opacity="0.22" />
        <circle cx="14" cy="14" r="10.5" fill="#F4B936" />
        <circle cx="14" cy="13" r="4" fill="#151310" />
      </svg>`;
  }
  return `
    <svg class="v2-follow-step-svg" viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
      <circle cx="14" cy="14" r="11.5" fill="#1A1713" stroke="#4A453D" stroke-width="2" />
      <circle cx="14" cy="14" r="3.5" fill="none" stroke="#8C8375" stroke-width="1.6" />
    </svg>`;
}

function renderStepBar(kind, steps, curStep) {
  const curIdx = steps.indexOf(curStep);
  const itemsHtml = steps
    .map((st, idx) => {
      const label = STEP_LABEL[st] || st;
      if (idx < curIdx) {
        return `
          <button type="button" class="v2-follow-step is-past" data-follow-jump="${escapeHtml(st)}">
            ${renderStepBulbSvg("past")}
            <span class="v2-follow-step-label">${escapeHtml(label)}</span>
          </button>`;
      }
      if (idx === curIdx) {
        return `
          <span class="v2-follow-step is-now" aria-current="step">
            ${renderStepBulbSvg("now")}
            <span class="v2-follow-step-label">${escapeHtml(label)}</span>
          </span>`;
      }
      return `
        <span class="v2-follow-step is-next">
          ${renderStepBulbSvg("next")}
          <span class="v2-follow-step-label">${escapeHtml(label)}</span>
        </span>`;
    })
    .join('<span class="v2-follow-step-wire" aria-hidden="true"></span>');

  return `
    <header class="v2-follow-top">
      <nav class="v2-follow-steps" aria-label="진행 단계">
        ${itemsHtml}
      </nav>
      <button type="button" class="lt-action-btn v2-follow-all-btn" data-follow-all="true">한 번에 보기</button>
    </header>
  `;
}

function renderSampleReportCard(highlightCol) {
  const rows = [
    { subj: "공통국어", raw: "82", ach: "B", grade: "2", rank: "61(2)/248" },
    { subj: "공통수학", raw: "71", ach: "C", grade: "3", rank: "118/248" },
    { subj: "통합과학", raw: "90", ach: "A", grade: "1", rank: "19/248" },
  ];
  const hlGrade = highlightCol === "grade";
  const hlRank = highlightCol === "rank";

  return `
    <div class="v2-sample-paper" aria-label="성적통지표 견본">
      <div class="v2-sample-paper-head">
        <strong class="v2-sample-paper-title">성적통지표 (견본)</strong>
        <span class="v2-sample-look-badge">여기를 보세요</span>
      </div>
      <div class="v2-sample-table-wrap">
        <table class="v2-sample-table">
          <thead>
            <tr>
              <th scope="col">과목</th>
              <th scope="col">원점수</th>
              <th scope="col">성취도</th>
              <th scope="col" class="${hlGrade ? "is-hl-col" : ""}">석차등급</th>
              <th scope="col" class="${hlRank ? "is-hl-col" : ""}">석차(동석차수)/수강자수</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
              <tr>
                <td>${escapeHtml(r.subj)}</td>
                <td>${escapeHtml(r.raw)}</td>
                <td>${escapeHtml(r.ach)}</td>
                <td class="${hlGrade ? "is-hl-cell" : ""}">${hlGrade ? `<span class="v2-sample-ring">${escapeHtml(r.grade)}</span>` : escapeHtml(r.grade)}</td>
                <td class="${hlRank ? "is-hl-cell" : ""}">${hlRank ? `<span class="v2-sample-ring">${escapeHtml(r.rank)}</span>` : escapeHtml(r.rank)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      <p class="v2-sample-paper-foot">지어낸 견본입니다. 학교마다 모양이 조금 다릅니다.</p>
    </div>
  `;
}

function renderHelpPane({ what, where, unsure, sampleCol = null }) {
  return `
    <aside class="v2-follow-help-pane" aria-label="도움말">
      ${sampleCol ? renderSampleReportCard(sampleCol) : ""}
      <div class="v2-follow-help-card">
        <h2 class="v2-follow-help-title">이게 뭐예요</h2>
        <p class="v2-follow-help-text">${escapeHtml(what)}</p>
      </div>
      <div class="v2-follow-help-card">
        <h2 class="v2-follow-help-title">어디서 찾아요</h2>
        <p class="v2-follow-help-text">${escapeHtml(where)}</p>
      </div>
      <div class="v2-follow-help-card">
        <h2 class="v2-follow-help-title">모르면</h2>
        <p class="v2-follow-help-text">${escapeHtml(unsure)}</p>
      </div>
    </aside>
  `;
}

function getGoalMatchInStore(row) {
  const tk = getRowTileKey(row);
  return store.goals.find((g) => getRowTileKey(g.row) === tk) || null;
}

function renderGoalChipsHtml(D) {
  if (!store.goals.length) return "";
  return `
    <div class="v2-follow-chips" aria-label="담은 학과">
      ${store.goals
        .map((g) => {
          const label = `${univName(g.row, D)} ${g.row[3]}`;
          return `
            <button type="button" class="v2-follow-chip" data-follow-remove-goal="${escapeHtml(g.key)}">
              <span>${escapeHtml(label)}</span>
              <span class="v2-follow-chip-x" aria-hidden="true">×</span>
              <span class="sr-only">빼기</span>
            </button>`;
        })
        .join("")}
    </div>
  `;
}

function renderDeptResultsHtml(data) {
  const D = data?.lampTree;
  if (!D) return "";
  const q = String(store.follow.query || "").trim();
  const full = store.goals.length >= 3;
  const fullNotice = full
    ? `<p class="v2-follow-limit-note" role="status">세 곳을 모두 담았습니다. 하나를 빼면 담을 수 있습니다.</p>`
    : "";

  if (!q) {
    return `${fullNotice}`;
  }

  const match = getAskMatchFn(data);
  const res = findDept(q, { D, U: data.universities || [], match }, 20);
  if (res.total === 0) {
    return `
      ${fullNotice}
      <p class="v2-follow-empty-note" role="status">찾는 학과가 없습니다. 띄어 쓰거나 짧게 적어 보세요. 예: 컴퓨터, 간호</p>
    `;
  }

  const countNote =
    res.total > 20
      ? `<p class="v2-follow-count-note">${res.total}곳 중 20곳입니다. 대학이나 지역을 같이 적으면 줄어듭니다.</p>`
      : "";

  const listHtml = res.list
    .map((item, idx) => {
      const existing = getGoalMatchInStore(item.row);
      const isAdded = Boolean(existing);
      const disabled = !isAdded && full;
      return `
        <div class="v2-follow-dept-row">
          <div class="v2-follow-dept-info">
            <strong class="v2-follow-dept-name">${escapeHtml(item.dept)}</strong>
            <span class="v2-follow-dept-meta">${escapeHtml(item.name)} · ${escapeHtml(item.region)}</span>
          </div>
          <button
            type="button"
            class="v2-follow-dept-btn${isAdded ? " is-added" : ""}"
            data-follow-toggle-dept="${idx}"
            ${disabled ? "disabled" : ""}
          >${isAdded ? "빼기" : "담기"}</button>
        </div>`;
    })
    .join("");

  return `
    ${fullNotice}
    ${countNote}
    <div class="v2-follow-dept-list">${listHtml}</div>
  `;
}

function renderYearStep(today) {
  return `
    <div class="v2-follow-single">
      <div class="v2-follow-q-wrap">
        <h1 class="v2-follow-q" tabindex="-1">지금 몇 학년인가요?</h1>
        <p class="v2-follow-sub">학년을 고르면 바로 다음 걸음으로 넘어갑니다.</p>
      </div>
      <div class="v2-follow-year-grid" role="group" aria-label="학년 고르기">
        ${FOLLOW_YEARS.map((y) => {
          const active = store.guideYear === y;
          return `
            <button
              type="button"
              class="v2-follow-year-btn${active ? " is-active" : ""}"
              data-follow-year="${escapeHtml(y)}"
              aria-pressed="${active ? "true" : "false"}"
            >
              <strong>${escapeHtml(YEAR_LABEL[y])}</strong>
              <span>${escapeHtml(yearSub(y, today))}</span>
            </button>`;
        }).join("")}
      </div>
    </div>
  `;
}

function renderGoalStep(data) {
  const D = data?.lampTree;
  const hasGoals = store.goals.length > 0;
  return `
    <div class="v2-follow-split">
      <div class="v2-follow-main">
        <h1 class="v2-follow-q" tabindex="-1">가고 싶은 학과가 있나요?</h1>
        <p class="v2-follow-sub">세 곳까지 담습니다. 나중에 바꿔도 됩니다.</p>

        <div id="v2-follow-goal-chips">${renderGoalChipsHtml(D)}</div>

        <div class="v2-follow-search-box">
          <label for="v2-follow-dept-q" class="sr-only">학과나 대학 이름 검색</label>
          <input
            type="search"
            id="v2-follow-dept-q"
            class="v2-input v2-follow-search-input"
            value="${escapeHtml(store.follow.query || "")}"
            placeholder="예: 컴퓨터, 간호, 경기 컴퓨터"
            autocomplete="off"
          />
        </div>

        <div id="v2-follow-dept-results" class="v2-follow-dept-results">
          ${renderDeptResultsHtml(data)}
        </div>

        <div class="v2-follow-field-box">
          <div class="v2-follow-field-head">
            <p class="v2-follow-field-title">아직 몰라요. 끌리는 쪽만 고를게요</p>
            <span id="v2-follow-field-note" class="v2-follow-field-note">${hasGoals ? "담은 학과로 봅니다" : ""}</span>
          </div>
          <div class="v2-follow-field-grid" role="group" aria-label="끌리는 쪽 고르기">
            ${FOLLOW_FIELDS.map((f) => {
              const active = store.guideField === f;
              return `
                <button
                  type="button"
                  class="v2-follow-field-btn${active ? " is-active" : ""}"
                  data-follow-field="${escapeHtml(f)}"
                  aria-pressed="${active ? "true" : "false"}"
                >${escapeHtml(f)}</button>`;
            }).join("")}
          </div>
        </div>
      </div>

      ${renderHelpPane({
        what: "가고 싶은 대학과 학과입니다. 대학마다 보고 싶어 하는 과목이 다릅니다.",
        where: "학과 이름만 적어도 대학이 나옵니다. 예: 간호, 경기 컴퓨터",
        unsure: "끌리는 쪽 하나만 고르거나 그냥 넘어가도 됩니다.",
      })}
    </div>
  `;
}

function getSubjectsForTerm(term) {
  const existing = (store.proc.finRows[term] || [])
    .map((r) => String(r.name || "").trim())
    .filter(Boolean);
  const out = [];
  const seen = new Set();
  const push = (n) => {
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push(n);
  };
  if (term.startsWith("1-")) {
    for (const n of GRADE1_RANK_NAMES) push(n);
  }
  for (const n of existing) push(n);
  for (const n of addedSubjectsByTerm[term] || []) push(n);
  return out;
}

function renderGradeEditorStep(data, { isScoreFlow, today }) {
  const D = data?.lampTree;
  const { terms, term } = resolveActiveTerm(today);
  const subjNames = getSubjectsForTerm(term);
  const isUpperTerm = !term.startsWith("1-");
  const hasAnyRankInTerm = (store.proc.finRows[term] || []).some(
    (r) => (r.rank !== "" && r.rank != null) || (r.n !== "" && r.n != null)
  );
  const nine = isNineScale(today);
  const showRank = nine || isScoreFlow || showRankInSubjectFlow || hasAnyRankInTerm;

  const termBtnsHtml = terms
    .map((t) => {
      const active = t === term;
      return `
        <button
          type="button"
          class="v2-follow-term-btn${active ? " is-active" : ""}"
          data-follow-term="${escapeHtml(t)}"
          aria-pressed="${active ? "true" : "false"}"
        >${escapeHtml(formatTermLabel(t))}</button>`;
    })
    .join("");

  const rowsHtml =
    subjNames.length > 0
      ? subjNames
          .map((name) => {
            const row = getFinRowByName(term, name);
            const calc = rankGrade(row);
            const curG = calc ? String(calc.g ?? "") : row && row.g !== "" && row.g != null ? String(row.g) : "";
            const curRank = row && row.rank != null ? String(row.rank) : "";
            const curN = row && row.n != null ? String(row.n) : "";
            return `
              <div class="v2-follow-grade-row" data-follow-subj-row="${escapeHtml(name)}">
                <div class="v2-follow-grade-top">
                  <span class="v2-follow-subj-name">${escapeHtml(name)}</span>
                  ${nine ? "" : `<div class="v2-follow-g-btns" role="group" aria-label="${escapeHtml(name)} 등급">
                    ${[1, 2, 3, 4, 5]
                      .map((g) => {
                        const active = curG === String(g);
                        return `
                          <button
                            type="button"
                            class="v2-follow-g-btn${active ? " is-active" : ""}"
                            data-follow-grade-name="${escapeHtml(name)}"
                            data-follow-grade-val="${g}"
                            aria-label="${escapeHtml(name)} ${g}등급"
                            aria-pressed="${active ? "true" : "false"}"
                            ${calc ? "disabled" : ""}
                          >${g}</button>`;
                      })
                      .join("")}
                  </div>`}
                </div>
                ${
                  showRank
                    ? `
                  <div class="v2-follow-rank-row">
                    <label class="v2-follow-rank-field">
                      <span>석차</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        inputmode="numeric"
                        class="v2-input v2-follow-rank-input"
                        data-follow-rank-name="${escapeHtml(name)}"
                        data-follow-rank-field="rank"
                        value="${escapeHtml(curRank)}"
                        placeholder="예: 61"
                      />
                    </label>
                    <label class="v2-follow-rank-field">
                      <span>수강자 수</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        inputmode="numeric"
                        class="v2-input v2-follow-rank-input"
                        data-follow-rank-name="${escapeHtml(name)}"
                        data-follow-rank-field="n"
                        value="${escapeHtml(curN)}"
                        placeholder="예: 248"
                      />
                    </label>
                    <p class="v2-follow-rank-note" data-follow-rank-note="true" role="status">${escapeHtml(rankNoteText(row))}</p>
                  </div>`
                    : ""
                }
              </div>`;
          })
          .join("")
      : `<p class="v2-follow-empty-note">아래에서 들은 과목을 더해 주세요.</p>`;

  const availableToAdd = D
    ? D.subj.filter((s) => !subjNames.includes(s))
    : [];

  const addSubjHtml = isUpperTerm
    ? `
      <div class="v2-follow-add-subj">
        <label for="v2-follow-add-select" class="sr-only">과목 더하기</label>
        <select id="v2-follow-add-select" class="v2-input v2-follow-add-select">
          <option value="">과목 고르기</option>
          ${availableToAdd.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
        </select>
        <button type="button" class="lt-action-btn v2-follow-add-btn" data-follow-add-subj="true">과목 더하기</button>
      </div>`
    : "";

  const rankToggleHtml =
    !isScoreFlow && !showRank
      ? `
        <div class="v2-follow-rank-toggle-wrap">
          <button type="button" class="lt-action-btn v2-follow-rank-toggle" data-follow-show-rank="true">석차도 알아요</button>
        </div>`
      : "";

  const helpContent = isScoreFlow
    ? {
        what: "석차는 그 과목에서 몇 등인지, 수강자 수는 그 과목을 들은 학생 수입니다.",
        where: "성적통지표에서 '석차(동석차수)/수강자수'라고 적힌 칸입니다.",
        unsure: nine ? "모르는 과목은 비워 두고 넘어가도 됩니다." : "석차등급만 눌러도 됩니다.",
        sampleCol: "rank",
      }
    : {
        what: "학교 시험과 수행평가를 합쳐 나온 과목별 등급입니다. 1등급이 가장 좋습니다.",
        where: "학교에서 준 성적통지표의 '석차등급' 칸입니다.",
        unsure: "넘어가세요. 성적 없이 학과가 보는 과목만 알려 드립니다.",
        sampleCol: "grade",
      };

  return `
    <div class="v2-follow-split">
      <div class="v2-follow-main">
        <h1 class="v2-follow-q" tabindex="-1">${nine ? "지금까지 받은 석차를 넣어 주세요" : "지금까지 받은 등급을 넣어 주세요"}</h1>
        ${nine ? `<p class="v2-follow-sub">이 학년의 성적표는 9등급제입니다. 석차와 수강자 수를 넣으면 5등급제로 계산합니다.</p>` : ""}
        <div class="v2-follow-terms" role="group" aria-label="학기 고르기">
          ${termBtnsHtml}
        </div>
        <div class="v2-follow-grade-list">
          ${rowsHtml}
        </div>
        ${addSubjHtml}
        ${rankToggleHtml}
      </div>

      ${renderHelpPane(helpContent)}
    </div>
  `;
}

function renderSubjectListItems(items, badge = true) {
  const hasSides = items.some((x) => x.side);
  if (!hasSides) {
    return items.map((x) => renderSingleSubjectItem(x, badge)).join("");
  }
  const groups = [];
  const bySide = new Map();
  for (const x of items) {
    const key = x.side || "";
    if (!bySide.has(key)) {
      bySide.set(key, []);
      groups.push(key);
    }
    bySide.get(key).push(x);
  }
  return groups
    .map(
      (side) => `
      <div class="v2-follow-side-group">
        ${side ? `<h3 class="v2-follow-side-title">${escapeHtml(side)}</h3>` : ""}
        ${bySide.get(side).map((x) => renderSingleSubjectItem(x, badge)).join("")}
      </div>`
    )
    .join("");
}

// 학과가 적었거나 미리 준비할 과목은 한 줄씩, 수능에 나오기만 하는 과목은 한 칸에 모은다
function renderFirstItems(items) {
  const own = items.filter((x) => x.n > 0 || x.weak);
  const rest = items.filter((x) => !own.includes(x));
  const order = rest.filter((x) => x.after).map((x) => `${x.after} 다음 ${x.name}`).join(", ");
  return `
    ${own.map((x) => renderSingleSubjectItem(x)).join("")}
    ${
      rest.length
        ? `
      <div class="v2-follow-subj-item">
        <div class="v2-follow-subj-head"><span class="v2-follow-subj-title">${own.length ? "그 밖에 수능에 나오는 과목" : "수능에 나오는 과목"}</span></div>
        <ul class="v2-follow-sn-list">${rest.map((x) => `<li>${escapeHtml(x.name)}</li>`).join("")}</ul>
        ${order ? `<p class="v2-follow-subj-after">보통 듣는 순서: ${escapeHtml(order)}</p>` : ""}
      </div>`
        : ""
    }
  `;
}

function renderSingleSubjectItem(x, badge = true) {
  return `
    <div class="v2-follow-subj-item${x.weak ? " is-weak" : ""}">
      <div class="v2-follow-subj-head">
        <span class="v2-follow-subj-title">${escapeHtml(x.name)}</span>
        ${x.weak && badge ? `<span class="v2-follow-weak-badge">미리 준비</span>` : ""}
      </div>
      <p class="v2-follow-subj-who">${escapeHtml(x.who)}</p>
      ${x.grade ? `<p class="v2-follow-subj-grade">${escapeHtml(x.grade)}</p>` : ""}
      ${x.after ? `<p class="v2-follow-subj-after">먼저 들을 과목: ${escapeHtml(x.after)}</p>` : ""}
    </div>
  `;
}

function renderAnswerStep(data) {
  const D = data?.lampTree;
  const effG5 = getEffectiveG5();
  const me = effG5 != null ? { g5: effG5, pct: store.pct } : undefined;
  const res = answer(
    {
      year: store.guideYear,
      goals: store.goals.map((g) => g.row),
      field: store.guideField,
      finRows: store.proc.finRows,
      me,
    },
    D
  );

  if (res.closed) {
    return `
      <div class="v2-follow-single v2-follow-answer-wrap">
        <div class="v2-follow-q-wrap">
          <h1 class="v2-follow-q" tabindex="-1">이렇게 고르면 됩니다</h1>
          <p class="v2-follow-sub">대학이 적은 과목은 권장입니다. 안 들었다고 지원이 막히지는 않습니다.</p>
        </div>
        <div class="v2-follow-closed-box">
          ${res.notes.map((n) => `<p class="v2-follow-closed-note">${escapeHtml(n)}</p>`).join("")}
          <div class="v2-follow-closed-actions">
            <button type="button" class="lt-action-btn lt-action-btn--save" data-follow-to-find="true">대학 찾기로</button>
            <button type="button" class="lt-action-btn" data-follow-to-road="true">길 지도로</button>
          </div>
        </div>
      </div>
    `;
  }

  const K = known(store.proc.finRows);
  const hasAnyScore =
    Object.keys(K.rank).length > 0 || Object.keys(K.grade).length > 0 || effG5 != null;

  return `
    <div class="v2-follow-answer-wrap">
      <div class="v2-follow-answer-head">
        <h1 class="v2-follow-q" tabindex="-1">이렇게 고르면 됩니다</h1>
        <p class="v2-follow-sub">대학이 적은 과목은 권장입니다. 안 들었다고 지원이 막히지는 않습니다.</p>
      </div>

      <div class="v2-follow-cols">
        <section class="v2-follow-col" aria-label="먼저 챙길 과목">
          <div class="v2-follow-col-head">
            <h2 class="v2-follow-col-title">먼저 챙길 과목</h2>
            <p class="v2-follow-col-sub">수능에 나오거나 학과가 핵심으로 적은 과목</p>
          </div>
          <div class="v2-follow-col-body">
            ${res.first.length ? renderFirstItems(res.first) : `<p class="v2-follow-empty-note">없습니다</p>`}
          </div>
        </section>

        <section class="v2-follow-col" aria-label="학과가 보는 과목">
          <div class="v2-follow-col-head">
            <h2 class="v2-follow-col-title">학과가 보는 과목</h2>
            <p class="v2-follow-col-sub">대학이 권장하거나 골라 듣기로 적은 과목</p>
          </div>
          <div class="v2-follow-col-body">
            ${res.seen.length ? renderSubjectListItems(res.seen) : `<p class="v2-follow-empty-note">${res.think.length || res.first.some((x) => x.n > 0) ? "옆 칸에 있는 과목이 전부입니다" : "따로 적은 과목이 없습니다"}</p>`}
          </div>
        </section>

        <section class="v2-follow-col" aria-label="한 번 더 생각할 과목">
          <div class="v2-follow-col-head">
            <h2 class="v2-follow-col-title">한 번 더 생각할 과목</h2>
            <p class="v2-follow-col-sub">학과가 적었지만 지금 성적으로는 어려울 수 있는 과목</p>
          </div>
          <div class="v2-follow-col-body">
            ${
              res.think.length
                ? renderSubjectListItems(res.think, false)
                : `<p class="v2-follow-empty-note">${hasAnyScore ? "없습니다" : "성적을 넣으면 여기에 알려 드립니다"}</p>`
            }
          </div>
        </section>
      </div>

      <div class="v2-follow-answer-extras">
        ${
          res.notes.length || res.taken.length
            ? `
          <div class="v2-follow-notes-box">
            ${res.notes.map((n) => `<p class="v2-follow-note-line">${escapeHtml(n)}</p>`).join("")}
            ${res.taken.length ? `<p class="v2-follow-note-line">이미 들어서 뺀 과목: ${escapeHtml(res.taken.join(", "))}</p>` : ""}
          </div>`
            : ""
        }

        <div class="v2-follow-questions-box">
          <div class="v2-follow-questions-head">
            <h2 class="v2-follow-questions-title">학교에 물어볼 것 세 가지</h2>
            <button type="button" class="lt-action-btn v2-follow-copy-btn" data-follow-copy-qs="true">복사</button>
          </div>
          <ol class="v2-follow-questions-list">
            ${res.questions.map((q) => `<li>${escapeHtml(q)}</li>`).join("")}
          </ol>
        </div>
      </div>
    </div>
  `;
}

function getAvgScaleHelpText(today) {
  const year = store.guideYear;
  if (!year || year === "모름") {
    return "학교 상담 때 받은 종이나 선생님께 물어보면 됩니다. 2025년 3월 뒤에 고1이 된 학생은 5등급제입니다.";
  }
  const sc = when(year, today).scale;
  if (sc === "5") {
    return "학교 상담 때 받은 종이나 선생님께 물어보면 됩니다. 지금 학년은 5등급제입니다.";
  }
  if (sc === "9") {
    return "학교 상담 때 받은 종이나 선생님께 물어보면 됩니다. 지금 학년은 9등급제입니다.";
  }
  return "학교 상담 때 받은 종이나 선생님께 물어보면 됩니다. 졸업생은 9등급제입니다.";
}

function getEffectiveAvgScale(today) {
  if (avgScaleChoice === "5" || avgScaleChoice === "9") return avgScaleChoice;
  const year = store.guideYear;
  if (year && year !== "모름") {
    const sc = when(year, today).scale;
    if (sc === "9" || sc == null) return "9";
  }
  return "5";
}

function renderAvgPreviewHtml() {
  if (avgErrorMsg) {
    return `<p class="v2-follow-err" role="alert">${escapeHtml(avgErrorMsg)}</p>`;
  }
  if (store.manualG5 != null) {
    const g5 = store.manualG5.toFixed(2);
    const g9 = to9(store.manualG5).toFixed(2);
    return `<p class="v2-follow-avg-preview">5등급제 <strong>${escapeHtml(g5)}</strong> (9등급제 약 <strong>${escapeHtml(g9)}</strong>)</p>`;
  }
  return "";
}

function renderAvgStep(today) {
  const knownVal = store.follow.known;
  const scale = getEffectiveAvgScale(today);
  const inputVal = scale === "9" ? store.manualInput9 : store.manualInput5;
  const maxVal = scale === "9" ? "9" : "5";
  const placeholder = scale === "9" ? "예: 4.11" : "예: 2.50";

  return `
    <div class="v2-follow-split">
      <div class="v2-follow-main">
        <h1 class="v2-follow-q" tabindex="-1">평균 등급을 알고 있나요?</h1>

        <div class="v2-follow-yesno" role="group" aria-label="평균 등급 알고 있는지 고르기">
          <button
            type="button"
            class="v2-follow-choice-btn${knownVal === true ? " is-active" : ""}"
            data-follow-avg-known="yes"
            aria-pressed="${knownVal === true ? "true" : "false"}"
          >네, 알아요</button>
          <button
            type="button"
            class="v2-follow-choice-btn${knownVal === false ? " is-active" : ""}"
            data-follow-avg-known="no"
            aria-pressed="${knownVal === false ? "true" : "false"}"
          >아니요, 과목으로 넣을게요</button>
        </div>

        ${
          knownVal === true
            ? `
          <div class="v2-follow-avg-box">
            <div class="v2-follow-scale-group" role="group" aria-label="등급제 고르기">
              <button
                type="button"
                class="v2-follow-scale-btn${scale === "5" ? " is-active" : ""}"
                data-follow-avg-scale="5"
                aria-pressed="${scale === "5" ? "true" : "false"}"
              >5등급제</button>
              <button
                type="button"
                class="v2-follow-scale-btn${scale === "9" ? " is-active" : ""}"
                data-follow-avg-scale="9"
                aria-pressed="${scale === "9" ? "true" : "false"}"
              >9등급제</button>
            </div>

            <label class="v2-field v2-follow-avg-field">
              <span class="v2-field-label">${scale === "9" ? "9등급제 평균 (1.00 ~ 9.00)" : "5등급제 평균 (1.00 ~ 5.00)"}</span>
              <input
                type="number"
                id="v2-follow-avg-input"
                min="1"
                max="${maxVal}"
                step="0.01"
                inputmode="decimal"
                class="v2-input v2-input--lg"
                data-follow-avg-input="${scale}"
                value="${escapeHtml(inputVal)}"
                placeholder="${placeholder}"
              />
            </label>
            <div id="v2-follow-avg-feedback">${renderAvgPreviewHtml()}</div>
          </div>`
            : ""
        }
      </div>

      ${renderHelpPane({
        what: "과목 등급을 모두 더해 나눈 숫자입니다. 작을수록 좋습니다.",
        where: getAvgScaleHelpText(today),
        unsure: "아니요를 누르세요. 과목 등급을 넣으면 대신 계산해 드립니다.",
      })}
    </div>
  `;
}

function renderMockStep() {
  return `
    <div class="v2-follow-split">
      <div class="v2-follow-main">
        <h1 class="v2-follow-q" tabindex="-1">모의고사를 본 적이 있나요?</h1>
        <p class="v2-follow-sub">아는 과목만 적어도 됩니다. 1부터 9 사이 숫자를 넣습니다.</p>

        <div class="v2-follow-mock-grid">
          ${MOCK_FIELDS.map(
            (m) => `
            <label class="v2-field v2-follow-mock-field">
              <span class="v2-field-label">${escapeHtml(m.label)} 등급 (1~9)</span>
              <input
                type="number"
                min="1"
                max="9"
                step="1"
                inputmode="numeric"
                class="v2-input v2-follow-mock-input"
                data-follow-sn="${escapeHtml(m.key)}"
                value="${escapeHtml(store.snInputs[m.key] || "")}"
                placeholder="1~9"
              />
            </label>`
          ).join("")}
        </div>

        <div class="v2-follow-pct-wrap">
          <label class="v2-field">
            <span class="v2-field-label">백분위 평균 (0 ~ 100 · 선택)</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              inputmode="decimal"
              class="v2-input v2-follow-pct-input"
              data-follow-pct="true"
              value="${escapeHtml(store.pct != null ? String(store.pct) : "")}"
              placeholder="예: 78"
            />
          </label>
        </div>
      </div>

      ${renderHelpPane({
        what: "수능과 같은 방식으로 보는 시험입니다. 내신과 달리 1등급부터 9등급까지 있습니다.",
        where: "학교에서 준 모의고사 성적표의 '등급' 칸입니다.",
        unsure: "넘어가세요. 수능최저 칸만 나중에 채우면 됩니다.",
      })}
    </div>
  `;
}

function renderResultStep() {
  const info = getScoreSourceInfo();
  const sn = getValidSnFromStore();
  const hasG5 = info.g5 != null;

  return `
    <div class="v2-follow-single v2-follow-result-wrap">
      <h1 class="v2-follow-q" tabindex="-1">성적 정리가 끝났습니다</h1>

      <div class="v2-follow-result-card">
        ${
          hasG5
            ? `<p class="v2-follow-result-big">내 평균 5등급제 <strong>${escapeHtml(info.g5.toFixed(2))}</strong> <span class="v2-follow-result-sub">(9등급제 약 ${escapeHtml(info.g9.toFixed(2))})</span></p>`
            : `<p class="v2-follow-result-empty">아직 성적이 없습니다. 괜찮습니다. 나중에 넣어도 됩니다.</p>`
        }
        ${
          sn || store.pct != null
            ? `
          <p class="v2-follow-result-extra">
            ${sn ? `모의고사 국${sn.kor} · 수${sn.math} · 영${sn.eng} · 사${sn.soc} · 과${sn.sci}${sn.hist ? ` · 한${sn.hist}` : ""}` : ""}
            ${sn && store.pct != null ? " · " : ""}
            ${store.pct != null ? `백분위 평균 ${escapeHtml(String(store.pct))}` : ""}
          </p>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderBottomBar(kind, steps, curStep) {
  const curIdx = steps.indexOf(curStep);
  const isFirst = curIdx === 0;
  const isLast = curIdx === steps.length - 1;

  if (isLast && kind === "subject") {
    return `
      <div class="v2-follow-foot">
        <button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-prev="true">이전</button>
        <button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-all="true">한 번에 보기</button>
        <button type="button" class="lt-action-btn lt-action-btn--save v2-follow-foot-btn" data-follow-to-road="true">길 지도로 돌아가기</button>
      </div>
    `;
  }

  if (isLast && kind === "score") {
    return `
      <div class="v2-follow-foot v2-follow-foot--result">
        <button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-prev="true">이전</button>
        <button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-to-find="true">대학 찾기로</button>
        <button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-to-subject="true">과목 고르기 따라 하기</button>
        <button type="button" class="lt-action-btn lt-action-btn--save v2-follow-foot-btn" data-follow-to-road="true">길 지도로 돌아가기</button>
      </div>
    `;
  }

  return `
    <div class="v2-follow-foot">
      ${
        isFirst
          ? `<button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-to-road="true">길 지도로</button>`
          : `<button type="button" class="lt-action-btn v2-follow-foot-btn" data-follow-prev="true">이전</button>`
      }
      <button type="button" class="lt-action-btn v2-follow-skip-btn" data-follow-skip="true">몰라요, 넘어가기</button>
      <button type="button" class="lt-action-btn lt-action-btn--save v2-follow-next-btn" data-follow-next="true">다음</button>
    </div>
  `;
}

export function renderFollowView(data) {
  const D = data?.lampTree;
  if (D) ensureStoreInitialized(D);

  const { kind, steps, step } = ensureFollowState();
  const today = new Date();
  const needsData = step === "goal" || step === "grade" || step === "subject" || step === "answer";

  let bodyHtml = "";
  if (needsData && !D) {
    if (data?.lampTreeStatus === "error") {
      bodyHtml = `
        <div class="v2-stub-body">
          <h1 class="v2-follow-q" tabindex="-1">자료를 불러오지 못했습니다</h1>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-follow-retry="true">다시 불러오기</button>
        </div>`;
    } else {
      bodyHtml = `
        <div class="v2-stub-body">
          <h1 class="v2-follow-q" tabindex="-1">입시 자료를 불러오고 있습니다…</h1>
        </div>`;
    }
  } else if (step === "year") {
    bodyHtml = renderYearStep(today);
  } else if (step === "goal") {
    bodyHtml = renderGoalStep(data);
  } else if (step === "grade") {
    bodyHtml = renderGradeEditorStep(data, { isScoreFlow: false, today });
  } else if (step === "answer") {
    bodyHtml = renderAnswerStep(data);
  } else if (step === "avg") {
    bodyHtml = renderAvgStep(today);
  } else if (step === "subject") {
    bodyHtml = renderGradeEditorStep(data, { isScoreFlow: true, today });
  } else if (step === "mock") {
    bodyHtml = renderMockStep();
  } else {
    bodyHtml = renderResultStep();
  }

  return `
    <section class="v2-view v2-follow-view" id="v2-follow-root" aria-label="하나씩 따라 하기">
      ${renderStepBar(kind, steps, step)}
      <div class="v2-follow-body">
        ${bodyHtml}
      </div>
      ${renderBottomBar(kind, steps, step)}
      ${renderV2FooterStrip("", kind === "score" ? "넣은 성적은 이 화면에서 계산할 때만 쓰고 어디로도 보내지 않습니다." : "과목은 대학들이 낸 2028학년도 권장과목 자료로 봅니다. 여는 과목은 학교에서 확인하세요.")}
    </section>
  `;
}

export function mountFollowView(container, data, callbacks = {}) {
  const root = container.querySelector("#v2-follow-root");
  if (!root) return;

  const rerender = (focusQuestion = false) => {
    container.innerHTML = renderFollowView(data);
    mountFollowView(container, data, callbacks);
    if (focusQuestion) {
      const q = container.querySelector(".v2-follow-q");
      if (q && typeof q.focus === "function") {
        q.focus({ preventScroll: false });
      }
    }
  };

  const goToStep = (nextStep) => {
    store.follow.step = nextStep;
    avgErrorMsg = "";
    rerender(true);
  };

  const refreshGoalDomOnly = () => {
    const D = data?.lampTree;
    if (!D) return;
    const chipsEl = root.querySelector("#v2-follow-goal-chips");
    if (chipsEl) chipsEl.innerHTML = renderGoalChipsHtml(D);
    const resEl = root.querySelector("#v2-follow-dept-results");
    if (resEl) resEl.innerHTML = renderDeptResultsHtml(data);
    const fieldNote = root.querySelector("#v2-follow-field-note");
    if (fieldNote) fieldNote.textContent = store.goals.length > 0 ? "담은 학과로 봅니다" : "";
    updateScoreStripDom();
  };

  let composing = false;
  root.addEventListener("compositionstart", () => {
    composing = true;
  });
  root.addEventListener("compositionend", (e) => {
    composing = false;
    if (e.target?.id === "v2-follow-dept-q") {
      store.follow.query = e.target.value;
      const resEl = root.querySelector("#v2-follow-dept-results");
      if (resEl) resEl.innerHTML = renderDeptResultsHtml(data);
    }
  });

  root.addEventListener("input", (e) => {
    const target = e.target;
    if (!target) return;

    if (target.id === "v2-follow-dept-q") {
      store.follow.query = target.value;
      if (!composing) {
        const resEl = root.querySelector("#v2-follow-dept-results");
        if (resEl) resEl.innerHTML = renderDeptResultsHtml(data);
      }
      return;
    }

    const rankInput = target.closest?.("[data-follow-rank-name]");
    if (rankInput) {
      const name = rankInput.getAttribute("data-follow-rank-name");
      const field = rankInput.getAttribute("data-follow-rank-field");
      const { term } = resolveActiveTerm(new Date());
      if (name && (field === "rank" || field === "n")) {
        upsertFinRowByName(term, name, { [field]: rankInput.value.trim() });
        const rowEl = rankInput.closest(".v2-follow-grade-row");
        const saved = getFinRowByName(term, name);
        const calc = rankGrade(saved);
        const shown = calc ? String(calc.g ?? "") : String(saved?.g ?? "");
        const noteEl = rowEl?.querySelector("[data-follow-rank-note]");
        if (noteEl) noteEl.textContent = rankNoteText(saved);
        rowEl?.querySelectorAll("[data-follow-grade-val]").forEach((b) => {
          const active = shown !== "" && b.getAttribute("data-follow-grade-val") === shown;
          b.disabled = Boolean(calc);
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", active ? "true" : "false");
        });
        updateScoreStripDom();
      }
      return;
    }

    const avgInput = target.closest?.("[data-follow-avg-input]");
    if (avgInput) {
      const scale = avgInput.getAttribute("data-follow-avg-input");
      const raw = avgInput.value.trim();
      avgErrorMsg = "";
      if (raw === "") {
        store.manualG5 = null;
        store.manualInput5 = "";
        store.manualInput9 = "";
      } else {
        const num = Number(raw);
        if (scale === "5") {
          if (Number.isFinite(num) && num >= 1 && num <= 5) {
            store.manualG5 = +num.toFixed(2);
            store.manualInput5 = raw;
            store.manualInput9 = to9(store.manualG5).toFixed(2);
          } else {
            avgErrorMsg = "1부터 5 사이로 적어 주세요";
          }
        } else if (scale === "9") {
          if (Number.isFinite(num) && num >= 1 && num <= 9) {
            store.manualG5 = to5(num);
            store.manualInput9 = raw;
            store.manualInput5 = store.manualG5.toFixed(2);
          } else {
            avgErrorMsg = "1부터 9 사이로 적어 주세요";
          }
        }
      }
      saveRememberedStateIfEnabled();
      updateScoreStripDom();
      const fb = root.querySelector("#v2-follow-avg-feedback");
      if (fb) fb.innerHTML = renderAvgPreviewHtml();
      return;
    }

    const snInput = target.closest?.("[data-follow-sn]");
    if (snInput) {
      const key = snInput.getAttribute("data-follow-sn");
      if (key && key in store.snInputs) {
        const raw = snInput.value.trim();
        if (raw === "") {
          store.snInputs[key] = "";
        } else {
          const num = Number(raw);
          if (Number.isInteger(num) && num >= 1 && num <= 9) {
            store.snInputs[key] = String(num);
          }
        }
        saveRememberedStateIfEnabled();
        updateScoreStripDom();
      }
      return;
    }

    const pctInput = target.closest?.("[data-follow-pct]");
    if (pctInput) {
      const raw = pctInput.value.trim();
      if (raw === "") {
        store.pct = null;
      } else {
        const num = Number(raw);
        if (Number.isFinite(num) && num >= 0 && num <= 100) {
          store.pct = num;
        }
      }
      saveRememberedStateIfEnabled();
      updateScoreStripDom();
    }
  });

  // 1부터 9 밖이거나 숫자가 아닌 값은 저장되지 않으므로 칸도 저장된 값으로 되돌린다
  root.addEventListener("change", (e) => {
    const sn = e.target?.closest?.("[data-follow-sn]");
    if (sn && sn.value.trim() !== (store.snInputs[sn.getAttribute("data-follow-sn")] || "")) {
      sn.value = store.snInputs[sn.getAttribute("data-follow-sn")] || "";
      callbacks.onToast?.("1부터 9 사이 숫자만 넣을 수 있습니다");
    }
    const pct = e.target?.closest?.("[data-follow-pct]");
    if (pct && pct.value.trim() !== "" && Number(pct.value) !== store.pct) {
      pct.value = store.pct != null ? String(store.pct) : "";
      callbacks.onToast?.("0부터 100 사이 숫자만 넣을 수 있습니다");
    }
  });

  root.addEventListener("click", (e) => {
    const retryBtn = e.target?.closest?.("[data-follow-retry]");
    if (retryBtn) {
      callbacks.onRetry?.();
      return;
    }

    const allBtn = e.target?.closest?.("[data-follow-all]");
    if (allBtn) {
      const { kind } = ensureFollowState();
      if (kind === "subject") {
        store.activeTab = "choose";
        callbacks.onNavigate?.("lamptree");
      } else {
        callbacks.onNavigate?.("my");
      }
      return;
    }

    const toRoadBtn = e.target?.closest?.("[data-follow-to-road]");
    if (toRoadBtn) {
      callbacks.onNavigate?.("road");
      return;
    }

    const toFindBtn = e.target?.closest?.("[data-follow-to-find]");
    if (toFindBtn) {
      callbacks.onNavigate?.("find");
      return;
    }

    const toSubjFollow = e.target?.closest?.("[data-follow-to-subject]");
    if (toSubjFollow) {
      store.follow = { kind: "subject", step: "year", term: null, query: "", known: null };
      rerender(true);
      return;
    }

    const jumpBtn = e.target?.closest?.("[data-follow-jump]");
    if (jumpBtn) {
      const st = jumpBtn.getAttribute("data-follow-jump");
      if (st) goToStep(st);
      return;
    }

    const prevBtn = e.target?.closest?.("[data-follow-prev]");
    if (prevBtn) {
      const { kind, steps, step } = ensureFollowState();
      const idx = steps.indexOf(step);
      if (kind === "score" && step === "mock" && store.follow.known === true) {
        goToStep("avg");
      } else if (idx > 0) {
        goToStep(steps[idx - 1]);
      }
      return;
    }

    const skipBtn = e.target?.closest?.("[data-follow-skip]");
    if (skipBtn) {
      const { steps, step } = ensureFollowState();
      const idx = steps.indexOf(step);
      if (idx >= 0 && idx < steps.length - 1) {
        goToStep(steps[idx + 1]);
      }
      return;
    }

    const nextBtn = e.target?.closest?.("[data-follow-next]");
    if (nextBtn) {
      const { kind, steps, step } = ensureFollowState();
      const idx = steps.indexOf(step);
      if (kind === "score" && step === "avg") {
        goToStep(store.follow.known === true ? "mock" : "subject");
        return;
      }
      if (idx >= 0 && idx < steps.length - 1) {
        goToStep(steps[idx + 1]);
      }
      return;
    }

    const yearBtn = e.target?.closest?.("[data-follow-year]");
    if (yearBtn) {
      const y = yearBtn.getAttribute("data-follow-year") || "모름";
      store.guideYear = y;
      store.roadOpen = null;
      store.follow.term = null;
      const nextSteps = ensureFollowState().steps;
      goToStep(nextSteps[1] || "answer");
      return;
    }

    const removeGoalBtn = e.target?.closest?.("[data-follow-remove-goal]");
    if (removeGoalBtn) {
      const key = removeGoalBtn.getAttribute("data-follow-remove-goal");
      if (key) {
        removeGoalByKey(key);
        refreshGoalDomOnly();
      }
      return;
    }

    const toggleDeptBtn = e.target?.closest?.("[data-follow-toggle-dept]");
    if (toggleDeptBtn && !toggleDeptBtn.disabled && data?.lampTree) {
      const idx = Number(toggleDeptBtn.getAttribute("data-follow-toggle-dept"));
      const match = getAskMatchFn(data);
      const res = findDept(store.follow.query || "", { D: data.lampTree, U: data.universities || [], match }, 20);
      const item = res.list[idx];
      if (item) {
        const existing = getGoalMatchInStore(item.row);
        if (existing) {
          toggleGoalRow(existing.row);
        } else {
          toggleGoalRow(item.row);
        }
        refreshGoalDomOnly();
      }
      return;
    }

    const fieldBtn = e.target?.closest?.("[data-follow-field]");
    if (fieldBtn) {
      const f = fieldBtn.getAttribute("data-follow-field") || "모름";
      store.guideField = store.guideField === f ? "모름" : f;
      root.querySelectorAll("[data-follow-field]").forEach((btn) => {
        const active = btn.getAttribute("data-follow-field") === store.guideField;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
      return;
    }

    const termBtn = e.target?.closest?.("[data-follow-term]");
    if (termBtn) {
      const t = termBtn.getAttribute("data-follow-term");
      if (t) {
        store.follow.term = t;
        rerender(false);
      }
      return;
    }

    const gradeBtn = e.target?.closest?.("[data-follow-grade-name]");
    if (gradeBtn) {
      const name = gradeBtn.getAttribute("data-follow-grade-name");
      const val = gradeBtn.getAttribute("data-follow-grade-val");
      const { term } = resolveActiveTerm(new Date());
      if (name && val) {
        const existing = getFinRowByName(term, name);
        const nextVal = existing && String(existing.g || "") === String(val) ? "" : String(val);
        upsertFinRowByName(term, name, { g: nextVal });
        updateScoreStripDom();
        const rowEl = gradeBtn.closest(".v2-follow-grade-row");
        if (rowEl) {
          rowEl.querySelectorAll("[data-follow-grade-val]").forEach((b) => {
            const active = nextVal !== "" && b.getAttribute("data-follow-grade-val") === nextVal;
            b.classList.toggle("is-active", active);
            b.setAttribute("aria-pressed", active ? "true" : "false");
          });
        }
      }
      return;
    }

    const addSubjBtn = e.target?.closest?.("[data-follow-add-subj]");
    if (addSubjBtn) {
      const sel = root.querySelector("#v2-follow-add-select");
      const name = sel ? String(sel.value || "").trim() : "";
      const { term } = resolveActiveTerm(new Date());
      if (name) {
        if (!addedSubjectsByTerm[term]) addedSubjectsByTerm[term] = [];
        if (!addedSubjectsByTerm[term].includes(name)) {
          addedSubjectsByTerm[term].push(name);
        }
        rerender(false);
      }
      return;
    }

    const showRankBtn = e.target?.closest?.("[data-follow-show-rank]");
    if (showRankBtn) {
      showRankInSubjectFlow = true;
      rerender(false);
      return;
    }

    const copyQsBtn = e.target?.closest?.("[data-follow-copy-qs]");
    if (copyQsBtn && data?.lampTree) {
      const effG5 = getEffectiveG5();
      const me = effG5 != null ? { g5: effG5, pct: store.pct } : undefined;
      const res = answer(
        {
          year: store.guideYear,
          goals: store.goals.map((g) => g.row),
          field: store.guideField,
          finRows: store.proc.finRows,
          me,
        },
        data.lampTree
      );
      const txt = (res.questions || []).join("\n");
      if (txt && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
      callbacks.onToast?.("복사했습니다");
      return;
    }

    const avgKnownBtn = e.target?.closest?.("[data-follow-avg-known]");
    if (avgKnownBtn) {
      const v = avgKnownBtn.getAttribute("data-follow-avg-known");
      if (v === "yes") {
        store.follow.known = true;
        avgErrorMsg = "";
        rerender(false);
      } else {
        store.follow.known = false;
        avgErrorMsg = "";
        goToStep("subject");
      }
      return;
    }

    const avgScaleBtn = e.target?.closest?.("[data-follow-avg-scale]");
    if (avgScaleBtn) {
      const sc = avgScaleBtn.getAttribute("data-follow-avg-scale");
      if (sc === "5" || sc === "9") {
        avgScaleChoice = sc;
        avgErrorMsg = "";
        rerender(false);
      }
    }
  });
}
