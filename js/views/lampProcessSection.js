/**
 * 판단 순서 탭 렌더링 — WONSUMMER STUDIO
 * - 모든 계산은 js/core/lampProcess.js 와 data/lamp-tree.json 에만 의존한다.
 * - 그 시점까지 나온 성적만 본다(뒤 시점 성적을 앞 시점 카드에 섞지 않는다).
 * - 입력값은 메모리에만 두고 저장소나 주소에 넣지 않는다.
 * - 인라인 style 속성 0개, 출력 문자열 전체 escapeHtml 적용.
 */

import { to9 } from "../core/lampTree.js";
import { STEP, gradeOf, card, score } from "../core/lampProcess.js";
import { renderGoalSlotsHtml } from "./lampChooseSection.js";
import { escapeHtml } from "../icons.js";

const PROCESS_ESTIMATE_NOTICE =
  "작년 70%선은 2026학년도 숫자이고, 대학마다 내신을 세는 방법이 달라 어림입니다.";
const PROCESS_JONGHAP_NOTICE =
  "종합은 서류와 면접으로 뽑습니다. 내신 숫자는 참고만 하세요.";
const PROCESS_WIN_NOTICE =
  "선에서 가까운 과목을 고르는 폭(10등, 적은 과목은 인원의 10%, 큰 학교는 5%)은 학생 한 명의 성적으로 정한 기준입니다.";
const PROCESS_PICK_DATE_NOTICE =
  "수강신청 날짜는 학교마다 다릅니다. 학교 일정을 확인하세요.";
const PROCESS_PAST_NOTICE = "이때까지 나온 성적만 본 판단입니다";

export const STEP_DECIDE_TEXT = {
  "1-1 중간": "등급 선에서 가까운 과목 두 개를 골라 기말에 힘을 모읍니다.",
  "1-1 성적": "목표 대학 세 곳을 정하고, 그 학교가 보는 과목부터 2학년 과목을 고릅니다.",
  "1-2 중간": "1학기 성적과 함께 보고, 기말에 지킬 과목과 잡을 과목을 두 개만 고릅니다.",
  "1-2 성적": "1학년 성적이 다 나왔습니다. 2학년 1학기 과목을 다시 확인합니다.",
  "2-1 중간": "고른 과목 중 등급 선에서 가까운 두 개를 고릅니다.",
  "2-1 성적": "2학년 2학기와 3학년 과목을 고릅니다. 어려운 수학과 과학이 한 학기에 몰리지 않게 봅니다.",
  "2-2 중간": "등급 선에서 가까운 두 과목에 힘을 모읍니다.",
  "2-2 성적": "남은 내신으로 목표에 닿는지 보고, 힘을 내신, 논술, 면접, 수능 중 어디에 둘지 정합니다.",
  "3-1 봄 모의": "수능최저에 맞출 과목을 정합니다.",
  "3-1 중간": "마지막 내신입니다. 가까운 두 과목만 고릅니다.",
  "3-1 6월 모의": "수능최저가 되는지 다시 보고, 수시에서 쓸 전형을 좁힙니다.",
  "3-1 성적": "내신이 끝났습니다. 확정된 숫자로 수시 후보를 정합니다.",
  "3-2 마지막 모의": "수능최저를 마지막으로 보고 원서를 정합니다.",
};

const PICK_TIMING_STEPS = new Set(["1-1 성적", "1-2 성적", "2-1 성적"]);

const MOCK_2027_DATES = {
  "3-1 봄 모의": "2027년 3월 24일",
  "3-1 6월 모의": "2027년 6월 3일",
  "3-2 마지막 모의": "2027년 8월 25일",
};

const MOCK_SHORT_DATES = {
  "3-1 봄 모의": "3월 24일",
  "3-1 6월 모의": "6월 3일",
  "3-2 마지막 모의": "8월 25일",
};

const NEXT_PLAN_TERM = {
  "1-1": "2-1",
  "1-2": "2-1",
  "2-1": "2-2",
  "2-2": "3-1",
};

const MOCK_FIELDS = [
  { key: "kor", label: "국어" },
  { key: "math", label: "수학" },
  { key: "eng", label: "영어" },
  { key: "soc", label: "통합사회" },
  { key: "sci", label: "통합과학" },
  { key: "hist", label: "한국사 (선택)" },
];

export function createEmptyProcessState() {
  return {
    stepIdx: 0,
    midRows: {}, // { '1-1': [{ name, rank, n, c }] }
    finRows: {}, // { '1-1': [{ name, rank, n, g, c }] }
    left: {}, // { '1-1': '25' }
    open: {}, // { '2-2': ['정보', '지구시스템과학'] }
    mock: {}, // { '3-1 봄 모의': { kor, math, eng, soc, sci, hist } }
    demo: false,
    copiedStep: null,
  };
}

export function getProcessDemoData(D) {
  // processtest.mjs의 지어낸 예시 성적(실제 학생 것이 아님)과 동적 목표 조회
  const X = (L, n) =>
    L.map(([name, rank, k]) => ({
      name,
      rank: String(rank),
      n: String(k || n),
      g: "",
      c: "",
    }));

  const ok = (r) =>
    r[8] >= 0 &&
    D.min[r[8]][1]?.op === "or" &&
    !D.min[r[8]][1].p &&
    D.min[r[8]][1].c[0].s === 6 &&
    !D.track[r[2]][1];

  const goalRows = [
    D.row.find((r) => r[1] === 0 && ok(r) && /산업/.test(r[3])) ||
      D.row.find((r) => r[1] === 0 && ok(r)),
    D.row.find((r) => r[1] === 0 && r[3] === "산업경영공학과"),
    D.row.find((r) => r[1] === 1 && r[3] === "산업경영공학과"),
  ].filter(Boolean);

  return {
    goalRows,
    midRows: {
      "1-1": X(
        [
          ["공통국어", 70],
          ["공통수학", 62],
          ["공통영어", 90],
          ["통합사회", 120],
          ["통합과학", 50],
          ["한국사", 100],
        ],
        200
      ),
      "1-2": X(
        [
          ["공통국어", 88],
          ["공통수학", 90],
          ["공통영어", 60],
          ["통합사회", 99],
          ["통합과학", 45],
          ["한국사", 140],
        ],
        200
      ),
      "2-1": X(
        [
          ["문학", 101],
          ["대수", 74],
          ["영어Ⅰ", 64],
          ["물리학", 40, 80],
          ["화학", 58, 75],
          ["지구과학", 11, 50],
        ],
        200
      ),
      "2-2": X(
        [
          ["영어Ⅱ", 72],
          ["미적분Ⅰ", 99],
        ],
        200
      ),
    },
    finRows: {
      "1-1": X(
        [
          ["공통국어", 72],
          ["공통수학", 75],
          ["공통영어", 66],
          ["통합사회", 118],
          ["통합과학", 58],
          ["한국사", 95],
        ],
        200
      ),
      "1-2": X(
        [
          ["공통국어", 80],
          ["공통수학", 84],
          ["공통영어", 55],
          ["통합사회", 92],
          ["통합과학", 40],
          ["한국사", 130],
        ],
        200
      ),
      "2-1": X(
        [
          ["문학", 95],
          ["대수", 80],
          ["영어Ⅰ", 61],
          ["물리학", 44, 80],
          ["화학", 55, 75],
          ["지구과학", 9, 50],
        ],
        200
      ),
      "2-2": X(
        [
          ["영어Ⅱ", 66],
          ["미적분Ⅰ", 90],
        ],
        200
      ),
    },
    plan: {
      "2-1": ["대수", "물리학", "화학", "지구과학"],
      "2-2": ["미적분Ⅰ", "기하", "역학과 에너지", "물질과 에너지"],
      "3-1": [],
    },
    open: {
      "2-2": ["정보", "지구시스템과학"],
    },
    left: {
      "1-1": "25",
      "1-2": "19",
      "2-1": "13",
      "2-2": "5",
    },
    mock: {
      "3-1 봄 모의": { kor: "4", math: "4", eng: "4", soc: "5", sci: "4", hist: "" },
    },
  };
}

function parseValidMidRows(rows) {
  const out = [];
  for (const r of rows || []) {
    const name = String(r.name || "").trim();
    const rank = Number(r.rank);
    const n = Number(r.n);
    const c = Number(r.c);
    if (name && Number.isFinite(rank) && Number.isFinite(n) && rank > 0 && n > 0 && rank <= n) {
      const item = { name, rank, n };
      if (Number.isFinite(c) && c > 0) item.c = c;
      out.push(item);
    }
  }
  return out;
}

function parseValidFinRows(rows) {
  const out = [];
  for (const r of rows || []) {
    const name = String(r.name || "").trim();
    if (!name) continue;
    const rank = Number(r.rank);
    const n = Number(r.n);
    const g = Number(r.g);
    const c = Number(r.c);
    let item = null;
    if (Number.isFinite(rank) && Number.isFinite(n) && rank > 0 && n > 0 && rank <= n) {
      item = { name, rank, n };
    } else if (Number.isInteger(g) && g >= 1 && g <= 5) {
      item = { name, g };
    }
    if (item) {
      if (Number.isFinite(c) && c > 0) item.c = c;
      out.push(item);
    }
  }
  return out;
}

function parseValidMock(obj) {
  if (!obj) return null;
  const out = {};
  for (const k of ["kor", "math", "eng", "soc", "sci"]) {
    const v = Number(obj[k]);
    if (!Number.isInteger(v) || v < 1 || v > 9) return null;
    out[k] = v;
  }
  if (obj.hist !== "" && obj.hist != null) {
    const hv = Number(obj.hist);
    if (Number.isInteger(hv) && hv >= 1 && hv <= 9) out.hist = hv;
  }
  return out;
}

export function buildProcessRec(ui) {
  const proc = ui.proc;
  const rec = { term: {}, plan: {}, open: {}, left: {}, mock: {} };

  const allTerms = new Set([...Object.keys(proc.midRows), ...Object.keys(proc.finRows)]);
  for (const t of allTerms) {
    const mid = parseValidMidRows(proc.midRows[t]);
    const fin = parseValidFinRows(proc.finRows[t]);
    if (mid.length || fin.length) {
      rec.term[t] = {};
      if (mid.length) rec.term[t].mid = mid;
      if (fin.length) rec.term[t].fin = fin;
    }
  }

  for (const [termId, list] of Object.entries(ui.termPlan || {})) {
    if (Array.isArray(list) && list.length > 0) {
      rec.plan[termId] = [...list];
    }
  }

  for (const [termId, list] of Object.entries(proc.open || {})) {
    if (Array.isArray(list) && list.length > 0) {
      rec.open[termId] = [...list];
    }
  }

  for (const [termId, val] of Object.entries(proc.left || {})) {
    if (val !== "" && val != null) {
      const num = Number(val);
      if (Number.isFinite(num) && num >= 0) {
        rec.left[termId] = num;
      }
    }
  }

  for (const [stepName, obj] of Object.entries(proc.mock || {})) {
    const parsed = parseValidMock(obj);
    if (parsed) rec.mock[stepName] = parsed;
  }

  return rec;
}

function stepHasData(stepName, kind, rec) {
  const term = stepName.slice(0, 3);
  if (kind === "focus") return Boolean(rec.term[term]?.mid?.length);
  if (kind === "pick" || kind === "shift") return Boolean(rec.term[term]?.fin?.length);
  if (kind === "mock") return Boolean(rec.mock[stepName]);
  return false;
}

function buildRecUpToStep(rec, stepIdx) {
  const seen = new Set(STEP.slice(0, stepIdx + 1).map((s) => s[0]));
  const scoped = { term: {} };
  for (const [t, obj] of Object.entries(rec.term || {})) {
    const entry = {};
    if (obj.mid && seen.has(`${t} 중간`)) entry.mid = obj.mid;
    if (obj.fin && seen.has(`${t} 성적`)) entry.fin = obj.fin;
    if (entry.mid || entry.fin) scoped.term[t] = entry;
  }
  return scoped;
}

export function buildProcessCopyText(stepName, cardData) {
  const lines = [`[${stepName}]`];
  if (cardData.todo.length > 0) {
    lines.push("판단:");
    for (const item of cardData.todo) {
      lines.push(`- ${item}`);
    }
  } else if (cardData.miss.length > 0) {
    lines.push(`넣을 것: ${cardData.miss.join(", ")}`);
  }
  lines.push(`다음에 볼 때: ${cardData.next}`);
  return lines.join("\n");
}

function renderBulbSvg(stateCls) {
  return `
    <svg class="lt-tl-bulb-svg ${stateCls}" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0-3.6 10.8V16h7.2v-2.2A6 6 0 0 0 12 3Z" class="lt-tl-bulb-glass"/>
      <rect x="9.2" y="17.5" width="5.6" height="1.8" rx="0.9" fill="currentColor"/>
      <rect x="10.2" y="20.1" width="3.6" height="1.5" rx="0.75" fill="currentColor"/>
    </svg>`;
}

function renderStepNumbersSummary(stepName, kind, rec, cardData) {
  const term = stepName.slice(0, 3);
  if (kind === "focus") {
    const mid = rec.term[term]?.mid;
    if (!mid || mid.length === 0) {
      return `<p class="lt-proc-muted">넣은 성적이 없습니다.</p>`;
    }
    const pills = mid
      .map((m) => {
        const g = gradeOf(m.rank, m.n);
        return `<span class="lt-num-pill">${escapeHtml(m.name)} ${escapeHtml(String(m.rank))}/${escapeHtml(String(m.n))} (${escapeHtml(String(g))}등급)</span>`;
      })
      .join("");
    return `<div class="lt-num-pills">${pills}</div>`;
  }

  if (kind === "pick" || kind === "shift") {
    const fin = rec.term[term]?.fin;
    const parts = [];
    if (cardData.range) {
      const r = cardData.range;
      parts.push(
        `<p class="lt-proc-gpa-line">누적 내신 <strong>5등급제 ${escapeHtml(r.now.toFixed(2))} (9등급제 약 ${escapeHtml(to9(r.now).toFixed(2))})</strong> · 남은 등급 과목(학점) ${escapeHtml(String(r.left))}</p>`
      );
    }
    if (fin && fin.length > 0) {
      const pills = fin
        .map((m) => {
          const g = m.g ?? gradeOf(m.rank, m.n);
          const extra = m.rank && m.n ? ` (${m.rank}/${m.n})` : "";
          return `<span class="lt-num-pill">${escapeHtml(m.name)} ${escapeHtml(String(g))}등급${escapeHtml(extra)}</span>`;
        })
        .join("");
      parts.push(`<div class="lt-num-pills">${pills}</div>`);
    }
    if (parts.length === 0) {
      return `<p class="lt-proc-muted">넣은 성적이 없습니다.</p>`;
    }
    return parts.join("");
  }

  // mock
  const sn = rec.mock[stepName];
  if (!sn) {
    return `<p class="lt-proc-muted">넣은 모의고사 등급이 없습니다.</p>`;
  }
  const labels = [
    ["국어", sn.kor],
    ["수학", sn.math],
    ["영어", sn.eng],
    ["통합사회", sn.soc],
    ["통합과학", sn.sci],
  ];
  if (sn.hist != null) labels.push(["한국사", sn.hist]);
  return `<div class="lt-num-pills">${labels
    .map(([l, v]) => `<span class="lt-num-pill">${escapeHtml(l)} ${escapeHtml(String(v))}등급</span>`)
    .join("")}</div>`;
}

function renderInputPanel(ui, stepName, kind, D) {
  const proc = ui.proc;
  const term = stepName.slice(0, 3);
  const datalistOpts = [...D.subj, "한국사"]
    .map((s) => `<option value="${escapeHtml(s)}"></option>`)
    .join("");

  if (kind === "focus") {
    const rows = proc.midRows[term] || [];
    const rowsHtml =
      rows.length > 0
        ? rows
            .map((row, idx) => {
              const r = Number(row.rank);
              const n = Number(row.n);
              const g =
                Number.isFinite(r) && Number.isFinite(n) && r > 0 && n > 0 && r <= n
                  ? `${gradeOf(r, n)}등급`
                  : "—";
              return `
                <tr data-lt-proc-row="${idx}">
                  <td>
                    <input
                      type="text"
                      list="lt-proc-subj-list"
                      class="lt-tbl-input"
                      data-lt-proc-mid="name"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.name)}"
                      placeholder="과목명"
                      aria-label="${escapeHtml(term)} 중간 과목 ${idx + 1}"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      class="lt-tbl-input"
                      data-lt-proc-mid="rank"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.rank)}"
                      placeholder="석차"
                      aria-label="${escapeHtml(term)} 중간 과목 ${idx + 1} 석차"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      class="lt-tbl-input"
                      data-lt-proc-mid="n"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.n)}"
                      placeholder="인원"
                      aria-label="${escapeHtml(term)} 중간 과목 ${idx + 1} 수강자 수"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      class="lt-tbl-input"
                      data-lt-proc-mid="c"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.c || "")}"
                      placeholder="선택"
                      aria-label="${escapeHtml(term)} 중간 과목 ${idx + 1} 학점"
                    />
                  </td>
                  <td class="lt-tbl-grade">${escapeHtml(g)}</td>
                  <td>
                    <button
                      type="button"
                      class="lt-row-del-btn"
                      data-lt-proc-mid-del="${idx}"
                      data-lt-proc-term="${escapeHtml(term)}"
                      aria-label="과목 줄 삭제"
                    >×</button>
                  </td>
                </tr>`;
            })
            .join("")
        : `<tr><td colspan="6" class="lt-tbl-empty">줄을 더해 과목별 석차와 수강자 수를 넣으세요.</td></tr>`;

    return `
      <section class="lt-proc-input-box" aria-label="${escapeHtml(stepName)} 성적 입력">
        <div class="lt-proc-input-head">
          <h2 class="lt-sub-title">${escapeHtml(stepName)} 입력 표</h2>
          <button
            type="button"
            class="lt-action-btn lt-action-btn--save"
            data-lt-proc-mid-add="${escapeHtml(term)}"
          >+ 과목 추가</button>
        </div>
        <div class="lt-tbl-wrap">
          <table class="lt-proc-table">
            <thead>
              <tr>
                <th scope="col">과목</th>
                <th scope="col">석차</th>
                <th scope="col">수강자 수</th>
                <th scope="col">학점</th>
                <th scope="col">등급</th>
                <th scope="col"><span class="sr-only">삭제</span></th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <datalist id="lt-proc-subj-list">${datalistOpts}</datalist>
      </section>`;
  }

  if (kind === "pick" || kind === "shift") {
    const rows = proc.finRows[term] || [];
    const rowsHtml =
      rows.length > 0
        ? rows
            .map((row, idx) => {
              const r = Number(row.rank);
              const n = Number(row.n);
              const hasRank = Number.isFinite(r) && Number.isFinite(n) && r > 0 && n > 0 && r <= n;
              const autoGrade = hasRank ? gradeOf(r, n) : null;
              const gradeOpts = [`<option value="">선택</option>`];
              for (let g = 1; g <= 5; g++) {
                gradeOpts.push(
                  `<option value="${g}"${String(row.g) === String(g) ? " selected" : ""}>${g}등급</option>`
                );
              }
              return `
                <tr data-lt-proc-row="${idx}">
                  <td>
                    <input
                      type="text"
                      list="lt-proc-subj-list"
                      class="lt-tbl-input"
                      data-lt-proc-fin="name"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.name)}"
                      placeholder="과목명"
                      aria-label="${escapeHtml(term)} 성적 과목 ${idx + 1}"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      class="lt-tbl-input"
                      data-lt-proc-fin="rank"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.rank)}"
                      placeholder="석차"
                      aria-label="${escapeHtml(term)} 성적 과목 ${idx + 1} 석차"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      class="lt-tbl-input"
                      data-lt-proc-fin="n"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.n)}"
                      placeholder="인원"
                      aria-label="${escapeHtml(term)} 성적 과목 ${idx + 1} 수강자 수"
                    />
                  </td>
                  <td class="lt-tbl-grade">
                    ${
                      autoGrade != null
                        ? `${escapeHtml(String(autoGrade))}등급`
                        : `<select class="lt-tbl-select" data-lt-proc-fin="g" data-lt-proc-term="${escapeHtml(term)}" data-lt-proc-idx="${idx}" aria-label="${escapeHtml(term)} 성적 과목 ${idx + 1} 등급">${gradeOpts.join("")}</select>`
                    }
                  </td>
                  <td>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      class="lt-tbl-input"
                      data-lt-proc-fin="c"
                      data-lt-proc-term="${escapeHtml(term)}"
                      data-lt-proc-idx="${idx}"
                      value="${escapeHtml(row.c || "")}"
                      placeholder="선택"
                      aria-label="${escapeHtml(term)} 성적 과목 ${idx + 1} 학점"
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      class="lt-row-del-btn"
                      data-lt-proc-fin-del="${idx}"
                      data-lt-proc-term="${escapeHtml(term)}"
                      aria-label="과목 줄 삭제"
                    >×</button>
                  </td>
                </tr>`;
            })
            .join("")
        : `<tr><td colspan="6" class="lt-tbl-empty">줄을 더해 학기 성적(석차·인원 또는 등급)을 넣으세요.</td></tr>`;

    const leftVal = proc.left[term] ?? "";
    const nx = NEXT_PLAN_TERM[term];
    let planBlockHtml = "";
    if (nx) {
      const planList = ui.termPlan[nx] || [];
      const openList = proc.open[nx] || [];
      const subjOpts = [`<option value="">과목 고르기</option>`]
        .concat(D.subj.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`))
        .join("");

      planBlockHtml = `
        <div class="lt-proc-sub-block">
          <span class="lt-strip-label">다음 학기(${escapeHtml(nx)}) 담은 과목 (과목 고르기 탭과 공유)</span>
          <div class="lt-plan-chips">
            ${
              planList.length > 0
                ? planList
                    .map(
                      (s) => `
                        <span class="lt-plan-chip">
                          <span>${escapeHtml(s)}</span>
                          <button
                            type="button"
                            class="lt-plan-chip-del"
                            data-lt-plan-remove-term="${escapeHtml(nx)}"
                            data-lt-plan-remove-subj="${escapeHtml(s)}"
                            aria-label="${escapeHtml(nx)} 담은 과목에서 ${escapeHtml(s)} 빼기"
                          >×</button>
                        </span>`
                    )
                    .join("")
                : `<span class="lt-plan-empty">담은 과목 없음</span>`
            }
          </div>
          <div class="lt-inline-add-row">
            <select class="lt-rank-select" id="lt-proc-plan-add-sel" aria-label="${escapeHtml(nx)} 담은 과목 추가 선택">${subjOpts}</select>
            <button type="button" class="lt-action-btn" data-lt-proc-plan-add="${escapeHtml(nx)}">+ 담기</button>
          </div>
        </div>

        <div class="lt-proc-sub-block">
          <span class="lt-strip-label">${escapeHtml(nx)} 학교가 여는 과목 (바꿀 과목 찾기용 · 선택)</span>
          <div class="lt-plan-chips">
            ${
              openList.length > 0
                ? openList
                    .map(
                      (s) => `
                        <span class="lt-plan-chip">
                          <span>${escapeHtml(s)}</span>
                          <button
                            type="button"
                            class="lt-plan-chip-del"
                            data-lt-proc-open-del-term="${escapeHtml(nx)}"
                            data-lt-proc-open-del-subj="${escapeHtml(s)}"
                            aria-label="${escapeHtml(nx)} 학교 개설 과목에서 ${escapeHtml(s)} 빼기"
                          >×</button>
                        </span>`
                    )
                    .join("")
                : `<span class="lt-plan-empty">추가한 과목 없음</span>`
            }
          </div>
          <div class="lt-inline-add-row">
            <select class="lt-rank-select" id="lt-proc-open-add-sel" aria-label="${escapeHtml(nx)} 학교가 여는 과목 추가 선택">${subjOpts}</select>
            <button type="button" class="lt-action-btn" data-lt-proc-open-add="${escapeHtml(nx)}">+ 추가</button>
          </div>
        </div>
      `;
    }

    return `
      <section class="lt-proc-input-box" aria-label="${escapeHtml(stepName)} 성적 입력">
        <div class="lt-proc-input-head">
          <h2 class="lt-sub-title">${escapeHtml(stepName)} 입력 표</h2>
          <button
            type="button"
            class="lt-action-btn lt-action-btn--save"
            data-lt-proc-fin-add="${escapeHtml(term)}"
          >+ 과목 추가</button>
        </div>
        <div class="lt-tbl-wrap">
          <table class="lt-proc-table">
            <thead>
              <tr>
                <th scope="col">과목</th>
                <th scope="col">석차</th>
                <th scope="col">수강자 수</th>
                <th scope="col">등급</th>
                <th scope="col">학점</th>
                <th scope="col"><span class="sr-only">삭제</span></th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>

        <label class="lt-left-field">
          <span class="lt-strip-label">앞으로 남은 등급 과목 수 (학점을 넣었으면 남은 학점 합)</span>
          <input
            type="number"
            min="0"
            step="1"
            class="lt-rank-input"
            data-lt-proc-left="${escapeHtml(term)}"
            value="${escapeHtml(String(leftVal))}"
            placeholder="예: 13 (3-1 성적이면 0)"
          />
        </label>

        ${planBlockHtml}
        <datalist id="lt-proc-subj-list">${datalistOpts}</datalist>
      </section>`;
  }

  // mock
  const mObj = proc.mock[stepName] || { kor: "", math: "", eng: "", soc: "", sci: "", hist: "" };
  const selects = MOCK_FIELDS.map(({ key, label }) => {
    const val = mObj[key] ?? "";
    const opts = [`<option value="">${key === "hist" ? "안 넣음" : "미입력"}</option>`];
    for (let g = 1; g <= 9; g++) {
      opts.push(`<option value="${g}"${String(val) === String(g) ? " selected" : ""}>${g}등급</option>`);
    }
    return `
      <label class="lt-csat-field">
        <span class="lt-csat-label">${escapeHtml(label)}</span>
        <select
          class="lt-csat-select"
          data-lt-proc-mock="${escapeHtml(key)}"
          data-lt-proc-step="${escapeHtml(stepName)}"
          aria-label="${escapeHtml(stepName)} ${escapeHtml(label)} 등급"
        >${opts.join("")}</select>
      </label>`;
  }).join("");

  return `
    <section class="lt-proc-input-box" aria-label="${escapeHtml(stepName)} 모의고사 등급 입력">
      <div class="lt-proc-input-head">
        <h2 class="lt-sub-title">${escapeHtml(stepName)} 등급 입력</h2>
      </div>
      <p class="lt-sub-desc">국어·수학·영어·통합사회·통합과학 다섯 칸을 모두 넣으면 목표 대학 수능최저를 계산합니다.</p>
      <div class="lt-proc-mock-grid">${selects}</div>
    </section>`;
}

export function renderProcessTab(ui, D) {
  const proc = ui.proc;
  const curIdx = Math.max(0, Math.min(STEP.length - 1, proc.stepIdx || 0));
  const [stepName, kind] = STEP[curIdx];

  const rec = buildProcessRec(ui);
  const goalRows = ui.goals.map((g) => g.row);
  const cardData = card(stepName, rec, goalRows, D);

  // 현재 시점까지 끝난 학기만 채점 (뒤 시점 성적이 앞 카드에 섞이지 않도록 차단)
  const scopedScoreRec = buildRecUpToStep(rec, curIdx);
  const scored = score(scopedScoreRec);
  const scoredOk = scored.filter((x) => x.ok).length;

  const hasAnyProcessData =
    proc.demo ||
    Object.keys(rec.term).length > 0 ||
    Object.keys(rec.mock).length > 0 ||
    Object.keys(rec.left).length > 0 ||
    ui.goals.length > 0;

  const hasJonghapGoal = goalRows.some((r) => r[1] === 1);
  const isPickStep = PICK_TIMING_STEPS.has(stepName);
  const dateText = MOCK_2027_DATES[stepName] || "학교 일정 확인";

  // 13개 전구 타임라인 (고1: 4칸, 고2: 4칸, 고3: 5칸 — 동일 13열 그리드로 폭 정확 일치)
  const bulbsHtml = STEP.map(([tName, tKind], idx) => {
    const isNow = idx === curIdx;
    const isPast = idx < curIdx;
    const hasData = stepHasData(tName, tKind, rec);

    let stateText = "다음";
    let stateCls = "is-future";
    if (isNow) {
      stateText = "지금";
      stateCls = "is-now";
    } else if (isPast) {
      stateText = hasData ? "지남" : "비어 있음";
      stateCls = hasData ? "is-past" : "is-empty";
    }

    const pickTag = PICK_TIMING_STEPS.has(tName)
      ? `<span class="lt-tl-pick-tag">과목 정하는 때</span>`
      : "";
    const shortDate = MOCK_SHORT_DATES[tName]
      ? `<span class="lt-tl-date">${escapeHtml(MOCK_SHORT_DATES[tName])}</span>`
      : "";

    return `
      <button
        type="button"
        class="lt-tl-step ${stateCls}"
        data-lt-proc-step-idx="${idx}"
        aria-current="${isNow ? "step" : "false"}"
      >
        <span class="lt-tl-bulb-wrap">${renderBulbSvg(stateCls)}</span>
        <span class="lt-tl-name">${escapeHtml(tName)}</span>
        <span class="lt-tl-state">${escapeHtml(stateText)}</span>
        ${shortDate}
        ${pickTag}
      </button>`;
  }).join("");

  const todoHtml =
    cardData.todo.length > 0
      ? `<ul class="lt-proc-todo-list">${cardData.todo
          .map((line) => `<li>${escapeHtml(line)}</li>`)
          .join("")}</ul>`
      : `<p class="lt-proc-todo-empty">성적을 넣으면 판단이 나옵니다.</p>`;

  const missHtml =
    cardData.miss.length > 0
      ? `<p class="lt-proc-miss-text">${escapeHtml(cardData.miss.join(", "))}</p>`
      : `<p class="lt-proc-muted">필요한 숫자가 모두 들어갔습니다.</p>`;

  return `
    <div class="lt-process-view" id="lt-process-view">
      ${
        proc.demo
          ? `<div class="lt-demo-banner" role="status">
              <span><strong>지어낸 예시입니다.</strong> 실제 학생의 성적이 아니며, 시점별 카드 확인용입니다.</span>
              <button type="button" class="lt-text-btn" data-lt-proc-clear="true">모두 지우기</button>
            </div>`
          : ""
      }

      <section class="lt-proc-top" aria-label="목표 전구와 예시">
        <div class="lt-proc-top-actions">
          <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-proc-demo="true">예시 넣어 보기</button>
          ${hasAnyProcessData ? `<button type="button" class="lt-action-btn" data-lt-proc-clear="true">모두 지우기</button>` : ""}
        </div>
        <div class="lt-proc-top-goals">
          <span class="lt-strip-label">목표 전구 (최대 3개 · 전구판·과목 고르기와 공유)</span>
          ${renderGoalSlotsHtml(ui.goals, D)}
        </div>
      </section>

      <section class="lt-timeline-wrap" aria-label="고1 첫 중간고사부터 원서까지 13시점">
        <div class="lt-timeline-grid">
          <div class="lt-tl-group lt-tl-group--g1">고1</div>
          <div class="lt-tl-group lt-tl-group--g2">고2</div>
          <div class="lt-tl-group lt-tl-group--g3">고3</div>
          <div class="lt-tl-wire" aria-hidden="true"></div>
          ${bulbsHtml}
        </div>
      </section>

      <section class="lt-decide-bar" aria-label="이때 정할 것">
        <div class="lt-decide-main">
          <span class="lt-decide-badge">이때 정할 것</span>
          <p class="lt-decide-text">${escapeHtml(STEP_DECIDE_TEXT[stepName] || "")}</p>
        </div>
        ${
          isPickStep
            ? `<p class="lt-decide-sub">${escapeHtml(PROCESS_PICK_DATE_NOTICE)}</p>`
            : ""
        }
      </section>

      <div class="lt-proc-workspace">
        <div class="lt-proc-left">
          ${renderInputPanel(ui, stepName, kind, D)}
        </div>

        <article class="lt-proc-card" id="lt-proc-card" aria-label="${escapeHtml(stepName)} 판단 카드">
          <div class="lt-proc-card-head">
            <div>
              <p class="lt-proc-past-note">${escapeHtml(PROCESS_PAST_NOTICE)}</p>
              <h2 class="lt-proc-card-title">${escapeHtml(stepName)}</h2>
            </div>
            <span class="lt-proc-date-pill">${escapeHtml(dateText)}</span>
          </div>

          <div class="lt-proc-section">
            <h3 class="lt-proc-sec-label">지금 본 숫자</h3>
            ${renderStepNumbersSummary(stepName, kind, rec, cardData)}
          </div>

          <div class="lt-proc-section lt-proc-section--todo">
            <h3 class="lt-proc-sec-label lt-proc-sec-label--dark">판단</h3>
            ${todoHtml}
          </div>

          <div class="lt-proc-section">
            <h3 class="lt-proc-sec-label">넣을 것</h3>
            ${missHtml}
          </div>

          <div class="lt-proc-section">
            <h3 class="lt-proc-sec-label">다음에 볼 때</h3>
            <p class="lt-proc-next-text">${escapeHtml(cardData.next)}</p>
          </div>

          ${
            scored.length > 0
              ? `<p class="lt-proc-score-line">고른 ${scored.length}과목 중 ${scoredOk}과목이 그 등급으로 끝났습니다.</p>`
              : ""
          }

          ${
            kind === "focus"
              ? `<p class="lt-proc-win-note">${escapeHtml(PROCESS_WIN_NOTICE)}</p>`
              : ""
          }

          <div class="lt-proc-card-foot">
            <button type="button" class="lt-action-btn lt-action-btn--save" data-lt-proc-copy="true">
              ${proc.copiedStep === stepName ? "복사했습니다 ✓" : "판단 기록 복사"}
            </button>
          </div>
        </article>
      </div>

      <footer class="lt-bottom-bar" aria-label="판단 순서 안내">
        <p class="lt-bottom-disc">${escapeHtml(PROCESS_ESTIMATE_NOTICE)}</p>
        ${hasJonghapGoal ? `<p class="lt-bottom-advice">${escapeHtml(PROCESS_JONGHAP_NOTICE)}</p>` : ""}
        <p class="lt-bottom-src">이름·학교·석차는 복사나 저장에 들어가지 않습니다. · WONSUMMER STUDIO</p>
      </footer>
    </div>
  `;
}
