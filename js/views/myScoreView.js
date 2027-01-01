/**
 * 내 성적 (#my) — APP100.md §3A + LAYOUT2.md (60% 입력 / 40% 결과 · 내부 스크롤)
 * - 모든 계산은 js/core/myScore.js, js/core/lampTree.js, js/core/lampProcess.js 에만 의존한다.
 * - 과목별 성적은 판단 순서 탭(store.proc.finRows / midRows)과 같은 자료를 공유한다.
 * - 저장하지 않고 주소에도 넣지 않는다. 이름·학교 칸 없음. 인라인 style 0개.
 */

import { to5, to9 } from "../core/lampTree.js";
import { englishUp } from "../core/myScore.js";
import { rankToGrades, convert5To9Range } from "../core/converter.js";
import { evaluateUniversityEnglishImpact } from "../core/englishImpact.js";
import {
  store,
  ensureStoreInitialized,
  getAllFinalSubjectRows,
  getScoreSourceInfo,
  getValidSnFromStore,
  resetAllScoresAndPlans,
  setRememberOnDevice,
  saveRememberedStateIfEnabled,
} from "../core/lampStore.js";
import { renderV2FooterStrip, updateScoreStripDom } from "./v2Shell.js";
import { escapeHtml } from "../icons.js";

const TERMS = ["1-1", "1-2", "2-1", "2-2", "3-1"];
const MOCK_FIELDS = [
  { key: "kor", label: "국어" },
  { key: "math", label: "수학" },
  { key: "eng", label: "영어" },
  { key: "soc", label: "통합사회" },
  { key: "sci", label: "통합과학" },
  { key: "hist", label: "한국사 (선택)" },
];

function getRowsList(term, examType) {
  const map = examType === "mid" ? store.proc.midRows : store.proc.finRows;
  if (!map[term]) map[term] = [];
  return map[term];
}

export function inferSubjectArea(name) {
  const s = String(name || "").trim();
  if (!s) return "기타";
  if (/영어|영미/.test(s)) return "영어";
  if (/정보|데이터|인공지능 기초|소프트웨어/.test(s)) return "기타";
  if (/수학|대수|미적분|기하|확률과/.test(s)) return "수학";
  if (/과학|물리|화학|생명|지구|역학|전자기|에너지|물질|생물|기후변화/.test(s)) return "과학";
  if (/사회|역사|한국사|지리|윤리|정치|경제|세계사|동아시아|도시의 미래|국제 관계|여행/.test(s)) return "사회";
  if (/국어|문학|화법|독서|언어|작문|매체|글쓰기/.test(s)) return "국어";
  return "기타";
}

export function buildEnglishImpactCourses(finRows) {
  const valid = finRows.filter((r) => r.g >= 1 && r.g <= 5);
  if (valid.length === 0) return [];
  const allHaveCredits = valid.every((r) => r.c != null && Number(r.c) > 0);
  return valid.map((r, i) => ({
    area: inferSubjectArea(r.name),
    name: r.name || `과목 ${i + 1}`,
    grade: Number(r.g),
    credits: allHaveCredits ? Number(r.c) : 1,
  }));
}

export function computeRowRankEval(row) {
  const rankStr = String(row.rank ?? "").trim();
  const nStr = String(row.n ?? "").trim();
  const tieStr = String(row.tie ?? "").trim();
  if (!rankStr && !nStr) return null;
  const tieVal = tieStr === "" ? 1 : tieStr;
  if (!rankStr || !nStr) {
    // 한쪽만 입력 중이면 오류 표시 보류
    return null;
  }
  return rankToGrades(rankStr, nStr, {
    tieCount: tieVal,
    gradeSystem: "5",
    returnInvalidObject: true,
  });
}

function formatRowRankNote(calc) {
  if (!calc) return null;
  if (calc.status === "invalid") {
    return { isError: true, text: calc.error || "석차·동석차·수강자 수를 정수로 확인하세요." };
  }
  if (calc.status === "calculated") {
    if (calc.tieCrossesBoundary5) {
      const o5 = calc.official5;
      return {
        isError: false,
        text: `경계 동점 적용: ${calc.rank}등 공동 ${calc.tieCount}명(${calc.rank}~${calc.endRank}등)이 ${o5.startGrade}·${o5.endGrade}등급 경계에 걸쳐 중간석차 ${o5.medianRank}등(${o5.medianPct.toFixed(2)}%) → ${calc.grade5}등급`,
      };
    }
    if (calc.smallClassNote) {
      return { isError: false, text: calc.smallClassNote };
    }
  }
  return null;
}

function getSelectableEnglishUnivs(data) {
  const univs = Array.isArray(data?.universities) ? data.universities : [];
  const campusToChunk = data?.officialRequirements2027?.campusToChunk || {};
  const list = univs
    .filter((u) => u && u.id !== "u_136" && (u.id === "u_137" || u.id in campusToChunk))
    .sort((a, b) => {
      if (a.id === "u_137") return -1;
      if (b.id === "u_137") return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "ko");
    });
  if (list.length === 0) {
    return [{ id: "u_137", name: "안양대학교", campus: "본교" }];
  }
  return list;
}

function renderAvgInputPane(info) {
  return `
    <div class="v2-my-card">
      <h2 class="v2-card-title">내신 평균 직접 넣기</h2>
      <p class="v2-card-sub">5등급제나 9등급제 어느 쪽을 넣어도 다른 쪽이 바로 환산됩니다(대진대 2028 환산표 어림).</p>
      ${
        info.fromSubjects
          ? `<p class="v2-warn-inline" role="status">과목별 최종 성적(${info.count}과목)이 들어 있어 과목별 평균 5등급제 ${escapeHtml(info.g5.toFixed(2))} (9등급제 약 ${escapeHtml(info.g9.toFixed(2))})이 우선 적용됩니다.</p>`
          : ""
      }
      <div class="v2-dual-input-grid">
        <label class="v2-field">
          <span class="v2-field-label">5등급제 평균 (1.00 ~ 5.00)</span>
          <input
            type="number"
            min="1"
            max="5"
            step="0.01"
            class="v2-input v2-input--lg"
            id="v2-my-g5"
            data-v2-my-avg="g5"
            value="${escapeHtml(store.manualInput5)}"
            placeholder="예: 2.50"
          />
        </label>
        <label class="v2-field">
          <span class="v2-field-label">9등급제 평균 (1.00 ~ 9.00)</span>
          <input
            type="number"
            min="1"
            max="9"
            step="0.01"
            class="v2-input v2-input--lg"
            id="v2-my-g9"
            data-v2-my-avg="g9"
            value="${escapeHtml(store.manualInput9)}"
            placeholder="예: 4.11"
          />
        </label>
      </div>

      <div class="v2-pct-row">
        <label class="v2-field">
          <span class="v2-field-label">정시 백분위 평균 (0 ~ 100 · 선택)</span>
          <input
            type="number"
            min="0"
            max="100"
            step="0.5"
            class="v2-input"
            id="v2-my-pct"
            data-v2-my-pct="true"
            value="${escapeHtml(store.pct != null ? String(store.pct) : "")}"
            placeholder="예: 75"
          />
        </label>
      </div>
    </div>
  `;
}

function renderSubjectInputPane(D) {
  const term = store.myTerm || "1-1";
  const examType = store.myExamType || "fin";
  const rows = getRowsList(term, examType);
  const subjList = D?.subj ? [...D.subj, "한국사"] : ["공통국어", "공통수학", "공통영어", "통합사회", "통합과학", "한국사"];
  const datalistOpts = subjList.map((s) => `<option value="${escapeHtml(s)}"></option>`).join("");

  const termBtns = TERMS.map((t) => {
    const finCnt = (store.proc.finRows[t] || []).length;
    const midCnt = (store.proc.midRows[t] || []).length;
    const badge = finCnt + midCnt > 0 ? ` (${finCnt + midCnt})` : "";
    return `
      <button
        type="button"
        class="lt-chip${term === t ? " is-active" : ""}"
        data-v2-my-term="${t}"
        aria-pressed="${term === t ? "true" : "false"}"
      >${escapeHtml(t)}${escapeHtml(badge)}</button>`;
  }).join("");

  const rowsHtml =
    rows.length > 0
      ? rows
          .map((row, idx) => {
            const calc = computeRowRankEval(row);
            const autoG = calc && calc.status === "calculated" ? calc.grade5 : null;
            const note = formatRowRankNote(calc);
            const gOpts = [`<option value="">선택</option>`];
            for (let g = 1; g <= 5; g++) {
              gOpts.push(`<option value="${g}"${String(row.g) === String(g) ? " selected" : ""}>${g}등급</option>`);
            }
            const gradeCell =
              examType === "mid"
                ? `<td class="lt-tbl-grade" data-lt-th="등급">${autoG != null ? `${autoG}등급` : "—"}</td>`
                : `<td class="lt-tbl-grade" data-lt-th="등급">${
                    autoG != null
                      ? `${autoG}등급`
                      : calc?.status === "invalid"
                        ? "확인"
                        : `<select class="lt-tbl-select" data-v2-my-sub="g" data-v2-my-idx="${idx}" aria-label="과목 ${idx + 1} 등급">${gOpts.join("")}</select>`
                  }</td>`;

            return `
              <tr data-v2-my-row="${idx}">
                <td>
                  <input
                    type="text"
                    list="v2-my-subj-list"
                    class="lt-tbl-input"
                    data-v2-my-sub="name"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.name || "")}"
                    placeholder="과목명"
                    aria-label="과목 ${idx + 1} 이름"
                  />
                </td>
                <td data-lt-th="석차">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="rank"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.rank ?? "")}"
                    placeholder="석차"
                    aria-label="과목 ${idx + 1} 석차"
                  />
                </td>
                <td data-lt-th="동석차">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="tie"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.tie ?? "")}"
                    placeholder="1"
                    aria-label="과목 ${idx + 1} 동석차 수"
                  />
                </td>
                <td data-lt-th="수강자">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="n"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.n ?? "")}"
                    placeholder="수강자"
                    aria-label="과목 ${idx + 1} 수강자 수"
                  />
                </td>
                ${gradeCell}
                <td data-lt-th="학점">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="c"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.c ?? "")}"
                    placeholder="선택"
                    aria-label="과목 ${idx + 1} 학점"
                  />
                </td>
                <td>
                  <button type="button" class="lt-row-del-btn" data-v2-my-sub-del="${idx}" aria-label="과목 줄 삭제">×</button>
                </td>
              </tr>
              <tr class="v2-my-note-row${note ? (note.isError ? " is-err" : "") : " is-hidden"}" data-v2-my-note="${idx}">
                <td colspan="7">${note ? escapeHtml(note.text) : ""}</td>
              </tr>`;
          })
          .join("")
      : `<tr><td colspan="7" class="lt-tbl-empty">아래 '+ 과목 추가'를 눌러 학기 과목 성적을 넣으세요. 판단 순서 탭과 자동 공유됩니다.</td></tr>`;

  return `
    <div class="v2-my-card">
      <div class="v2-my-sub-head">
        <div class="lt-chip-row" role="group" aria-label="학기 선택">${termBtns}</div>
        <div class="lt-kind-group" role="group" aria-label="시험 구분">
          <button type="button" class="lt-seg-btn${examType === "fin" ? " is-active" : ""}" data-v2-my-exam="fin" aria-pressed="${examType === "fin" ? "true" : "false"}">최종 성적</button>
          <button type="button" class="lt-seg-btn${examType === "mid" ? " is-active" : ""}" data-v2-my-exam="mid" aria-pressed="${examType === "mid" ? "true" : "false"}">중간고사</button>
        </div>
        <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-my-sub-add="true">+ 과목 추가</button>
      </div>
      <p class="v2-card-sub">석차·동석차(비우면 1)·수강자 수를 넣으면 교육부 5등급제 공식 석차등급이 자동 계산됩니다. 등급만 알면 직접 고르세요.</p>
      <div class="lt-tbl-wrap">
        <table class="lt-proc-table v2-my-sub-table">
          <thead>
            <tr>
              <th scope="col">과목</th>
              <th scope="col">석차</th>
              <th scope="col">동석차</th>
              <th scope="col">수강자 수</th>
              <th scope="col">등급</th>
              <th scope="col">학점</th>
              <th scope="col"><span class="sr-only">삭제</span></th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <datalist id="v2-my-subj-list">${datalistOpts}</datalist>
    </div>
  `;
}

function renderResultPane(info, data) {
  const allFinRows = getAllFinalSubjectRows();
  const engInfo = englishUp(allFinRows);
  const snComplete = Boolean(getValidSnFromStore());
  const snFilled = ["kor", "math", "eng", "soc", "sci"].filter((k) => store.snInputs[k] !== "").length;

  const avgDisplayHtml =
    info.g5 != null
      ? `
        <div class="v2-big-gpa">
          <span class="v2-big-gpa-5">5등급제 <strong>${escapeHtml(info.g5.toFixed(2))}</strong></span>
          <span class="v2-big-gpa-9">9등급제 약 ${escapeHtml(info.g9.toFixed(2))}</span>
        </div>
        <p class="v2-gpa-meta">
          ${
            info.fromSubjects
              ? `과목별 최종 ${info.count}과목 기준 (${info.weighted ? "학점 가중" : "동일 비중"})${info.bothDiffer ? " · 평균 칸보다 과목별이 우선" : ""}`
              : "평균 직접 입력 기준"
          }
        </p>`
      : `
        <div class="v2-big-gpa is-empty">
          <span class="v2-big-gpa-5">내신 미입력</span>
          <span class="v2-big-gpa-9">왼쪽에 평균이나 과목별 성적을 넣으세요</span>
        </div>`;

  const univOptions = getSelectableEnglishUnivs(data)
    .map((u) => {
      const label = u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name;
      return `<option value="${escapeHtml(u.id)}"${store.engUnivId === u.id ? " selected" : ""}>${escapeHtml(label)}</option>`;
    })
    .join("");

  let engCardHtml = "";
  if (store.engUnivId) {
    const courses = buildEnglishImpactCourses(allFinRows);
    if (courses.length === 0) {
      engCardHtml = `<p class="v2-card-sub">과목별로 넣기에서 최종 성적을 넣으면 고른 대학 반영 규칙으로 계산합니다.</p>`;
    } else {
      const ev = evaluateUniversityEnglishImpact(store.engUnivId, courses, data);
      if (ev.ruleCards.length > 0) {
        engCardHtml = `
          <div class="v2-eng-rules">
            ${ev.ruleCards
              .map((rc) => {
                const res = rc.result;
                if (!res.calculable) {
                  return `<div class="v2-eng-rule-item"><strong>${escapeHtml(rc.title)}</strong><p class="v2-card-sub">${escapeHtml(res.reason)}</p></div>`;
                }
                const b5 = res.before.avgRounded;
                const a5 = res.after.avgRounded;
                return `
                  <div class="v2-eng-rule-item">
                    <div class="v2-eng-rule-head">
                      <strong>${escapeHtml(rc.title)}</strong>
                      ${rc.pageHint ? `<span class="v2-eng-page">${escapeHtml(rc.pageHint)}</span>` : ""}
                    </div>
                    <div class="v2-eng-arrow">
                      <span>5등급제 <strong>${escapeHtml(res.beforeText)}</strong> (9등급제 약 ${escapeHtml(to9(b5).toFixed(2))})</span>
                      <span class="v2-arrow-sym" aria-hidden="true">→</span>
                      <span class="v2-eng-after">5등급제 <strong>${escapeHtml(res.afterText)}</strong> (9등급제 약 ${escapeHtml(to9(a5).toFixed(2))})</span>
                    </div>
                    <p class="v2-card-sub">${escapeHtml(res.studentMessage)}${res.insufficientWarning ? ` · ${escapeHtml(res.insufficientWarning)}` : ""}</p>
                  </div>`;
              })
              .join("")}
          </div>`;
      } else {
        const notice = ev.unreadableNotices[0];
        engCardHtml = `
          <div class="v2-eng-rule-item is-unreadable">
            <strong>요강 확인</strong>
            <p class="v2-card-sub">${escapeHtml(notice?.reason || "이 대학의 반영 과목 규칙이 자동 계산 형식으로 확인되지 않았습니다.")}${notice?.pageHint ? ` (${escapeHtml(notice.pageHint)})` : ""}</p>
          </div>`;
      }
    }
  } else if (engInfo && engInfo.count > 0) {
    engCardHtml = `
      <div class="v2-eng-arrow">
        <span>5등급제 <strong>${escapeHtml(engInfo.now.g5.toFixed(2))}</strong> (9등급제 약 ${escapeHtml(engInfo.now.g9.toFixed(2))})</span>
        <span class="v2-arrow-sym" aria-hidden="true">→</span>
        <span class="v2-eng-after">5등급제 <strong>${escapeHtml(engInfo.then.g5.toFixed(2))}</strong> (9등급제 약 ${escapeHtml(engInfo.then.g9.toFixed(2))})</span>
      </div>
      <p class="v2-card-sub">영어 과목 ${engInfo.count}개를 한 등급씩 올리면 5등급제 평균이 <strong>${escapeHtml(engInfo.gain.toFixed(2))}</strong> 움직입니다(1등급은 그대로).</p>
    `;
  } else {
    engCardHtml = `<p class="v2-card-sub">과목별로 넣기에서 영어 과목 최종 성적을 넣으면 영어 1등급 상승 효과를 계산합니다.</p>`;
  }

  const mockSelects = MOCK_FIELDS.map(({ key, label }) => {
    const val = store.snInputs[key] || "";
    const opts = [`<option value="">${key === "hist" ? "안 넣음" : "미입력"}</option>`];
    for (let g = 1; g <= 9; g++) {
      opts.push(`<option value="${g}"${val === String(g) ? " selected" : ""}>${g}등급</option>`);
    }
    return `
      <label class="lt-csat-field">
        <span class="lt-csat-label">${escapeHtml(label)}</span>
        <select class="lt-csat-select" data-v2-my-sn="${escapeHtml(key)}" aria-label="모의고사 ${escapeHtml(label)} 등급">${opts.join("")}</select>
      </label>`;
  }).join("");

  return `
    <div class="v2-my-card v2-my-card--accent" id="v2-my-summary-card">
      <div class="v2-my-summary-head">
        <h2 class="v2-card-title">내신 평균</h2>
        <div class="v2-my-quick-links">
          <button type="button" class="lt-action-btn" data-nav="lamptree">테크트리 보기</button>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-nav="find">대학 찾기</button>
        </div>
      </div>
      ${avgDisplayHtml}
    </div>

    <div class="v2-my-card" id="v2-my-eng-card">
      <div class="v2-my-summary-head">
        <h2 class="v2-card-title">영어를 한 등급씩 올리면</h2>
        <label class="v2-eng-univ-pick">
          <span class="sr-only">반영 규칙 대학 고르기</span>
          <select id="v2-my-eng-univ" class="lt-tbl-select v2-eng-univ-select" data-v2-my-eng-univ="true" aria-label="영어 반영 규칙 대학 고르기">
            <option value=""${!store.engUnivId ? " selected" : ""}>전체 과목 (기본)</option>
            ${univOptions}
          </select>
        </label>
      </div>
      ${engCardHtml}
    </div>

    <div class="v2-my-card" id="v2-my-mock-card">
      <div class="v2-my-summary-head">
        <h2 class="v2-card-title">모의고사 등급 (6칸)</h2>
        <span class="v2-card-sub">${snComplete ? "최저 계산 반영 중" : `5과목 입력 시 최저 계산 (${snFilled}/5)`}</span>
      </div>
      <div class="v2-my-mock-grid">${mockSelects}</div>
      ${
        store.avgMode === "subj"
          ? `<label class="v2-field v2-field--mt">
              <span class="v2-field-label">정시 백분위 (0 ~ 100 · 선택)</span>
              <input type="number" min="0" max="100" step="0.5" class="v2-input" data-v2-my-pct="true" value="${escapeHtml(store.pct != null ? String(store.pct) : "")}" placeholder="예: 75" />
            </label>`
          : ""
      }
    </div>

    ${renderConverterFoldCard()}
  `;
}

function renderConverterFoldCard() {
  const n5 = Number(store.convInput5);
  const valid5 = store.convInput5 !== "" && Number.isFinite(n5) && n5 >= 1 && n5 <= 5;
  const rangeRes = valid5 ? convert5To9Range(n5) : null;
  const rangeHtml = rangeRes
    ? `<p class="v2-card-sub">5등급제 <strong>${n5.toFixed(2)}</strong> → 9등급제 중앙 <strong>${to9(n5).toFixed(2)}</strong> (분포 추정 범위 ${rangeRes.low.toFixed(2)} ~ ${rangeRes.high.toFixed(2)} · 공식 환산 아님)</p>`
    : "";
  const errHtml = store.convError
    ? `<p class="v2-my-conv-err" role="alert">${escapeHtml(store.convError)}</p>`
    : "";

  return `
    <details class="v2-detail-fold v2-my-conv-fold" id="v2-my-conv-fold">
      <summary class="v2-detail-fold-sum">환산해 보기 (5↔9등급 · 백분위 눈금자)</summary>
      <div class="v2-detail-fold-body">
        <div class="v2-conv-inputs">
          <label class="v2-field">
            <span class="v2-field-label">5등급제 (1.00 ~ 5.00)</span>
            <input type="number" step="0.01" class="v2-input" id="v2-conv-5" data-v2-conv="5" value="${escapeHtml(store.convInput5)}" placeholder="예: 2.50" />
          </label>
          <label class="v2-field">
            <span class="v2-field-label">9등급제 (1.00 ~ 9.00)</span>
            <input type="number" step="0.01" class="v2-input" id="v2-conv-9" data-v2-conv="9" value="${escapeHtml(store.convInput9)}" placeholder="예: 4.11" />
          </label>
        </div>
        ${errHtml}
        ${rangeHtml}
        <div class="v2-ruler-block" aria-label="5등급제와 9등급제 누적 백분위 눈금자">
          <span class="v2-field-label">5등급제 누적 비율 (10 / 34 / 66 / 90 / 100%)</span>
          <div class="v2-ruler v2-ruler--5">
            <span class="v2-r5-1">1등급<small>10%</small></span>
            <span class="v2-r5-2">2등급<small>34%</small></span>
            <span class="v2-r5-3">3등급<small>66%</small></span>
            <span class="v2-r5-4">4등급<small>90%</small></span>
            <span class="v2-r5-5">5등급<small>100%</small></span>
          </div>
          <span class="v2-field-label">9등급제 누적 비율 (4 / 11 / 23 / 40 / 60 / 77 / 89 / 96 / 100%)</span>
          <div class="v2-ruler v2-ruler--9">
            <span class="v2-r9-1">1<small>4%</small></span>
            <span class="v2-r9-2">2<small>11%</small></span>
            <span class="v2-r9-3">3<small>23%</small></span>
            <span class="v2-r9-4">4<small>40%</small></span>
            <span class="v2-r9-5">5<small>60%</small></span>
            <span class="v2-r9-6">6<small>77%</small></span>
            <span class="v2-r9-7">7<small>89%</small></span>
            <span class="v2-r9-8">8<small>96%</small></span>
            <span class="v2-r9-9">9<small>100%</small></span>
          </div>
        </div>
      </div>
    </details>
  `;
}

export function renderMyScoreView(data) {
  const D = data?.lampTree;
  if (D) ensureStoreInitialized(D);
  const info = getScoreSourceInfo();
  const footMsg = store.rememberOnDevice
    ? "이 컴퓨터에 기억하는 중입니다. 공용 PC에서는 꺼 두세요."
    : "입력값은 메모리에만 남고 저장되지 않습니다.";

  return `
    <section class="v2-view" id="v2-my-root" aria-label="내 성적">
      <h1 class="sr-only">내 성적</h1>
      <div class="lt-ctrl-bar" id="v2-my-ctrl-bar">
        <div class="lt-ctrl-row">
          <button type="button" class="lt-action-btn lt-action-btn--save v2-follow-entry-btn" data-v2-open-follow-score="true">처음이면 하나씩 따라 하기</button>
          <div class="lt-kind-group" role="group" aria-label="성적 입력 방식 전환">
            <button type="button" class="lt-seg-btn${store.avgMode === "avg" ? " is-active" : ""}" data-v2-my-mode="avg" aria-pressed="${store.avgMode === "avg" ? "true" : "false"}">평균만 넣기</button>
            <button type="button" class="lt-seg-btn${store.avgMode === "subj" ? " is-active" : ""}" data-v2-my-mode="subj" aria-pressed="${store.avgMode === "subj" ? "true" : "false"}">과목별로 넣기</button>
          </div>
          ${
            store.myDemo
              ? `<span class="v2-demo-pill" role="status">지어낸 예시입니다</span>`
              : ""
          }
          <div class="lt-ctrl-btns">
            <button
              type="button"
              class="lt-action-btn${store.rememberOnDevice ? " is-active" : ""}"
              data-v2-my-remember="true"
              aria-pressed="${store.rememberOnDevice ? "true" : "false"}"
            >이 컴퓨터에 기억하기: ${store.rememberOnDevice ? "켜짐" : "꺼짐"}</button>
            <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-my-demo="true">${store.myDemo ? "예시 지우기" : "예시 성적 넣기"}</button>
            <button type="button" class="lt-action-btn" data-v2-my-clear="true">전체 지우기</button>
          </div>
        </div>
      </div>

      <div class="v2-my-workspace">
        <div class="lt-pane v2-my-left" id="v2-my-left">
          ${store.avgMode === "subj" ? renderSubjectInputPane(D) : renderAvgInputPane(info)}
        </div>
        <div class="lt-pane v2-my-right" id="v2-my-right">
          ${renderResultPane(info, data)}
        </div>
      </div>

      ${renderV2FooterStrip(footMsg)}
    </section>
  `;
}

export function mountMyScoreView(container, data, callbacks = {}) {
  const root = container.querySelector("#v2-my-root");
  if (!root) return;
  const D = data?.lampTree;

  const syncCtrlButtons = () => {
    const ctrlBar = root.querySelector("#v2-my-ctrl-bar");
    if (!ctrlBar) return;
    const remBtn = ctrlBar.querySelector("[data-v2-my-remember]");
    if (remBtn) {
      remBtn.classList.toggle("is-active", store.rememberOnDevice);
      remBtn.setAttribute("aria-pressed", store.rememberOnDevice ? "true" : "false");
      remBtn.textContent = `이 컴퓨터에 기억하기: ${store.rememberOnDevice ? "켜짐" : "꺼짐"}`;
    }
    const demoBtn = ctrlBar.querySelector("[data-v2-my-demo]");
    if (demoBtn) {
      demoBtn.textContent = store.myDemo ? "예시 지우기" : "예시 성적 넣기";
    }
    const existingDemo = ctrlBar.querySelector(".v2-demo-pill");
    if (store.myDemo && !existingDemo) {
      const sp = document.createElement("span");
      sp.className = "v2-demo-pill";
      sp.setAttribute("role", "status");
      sp.textContent = "지어낸 예시입니다";
      ctrlBar.querySelector(".lt-ctrl-row")?.insertBefore(sp, ctrlBar.querySelector(".lt-ctrl-btns"));
    } else if (!store.myDemo && existingDemo) {
      existingDemo.remove();
    }
  };

  const rerenderAll = () => {
    const info = getScoreSourceInfo();
    const convOpen = Boolean(root.querySelector("#v2-my-conv-fold")?.open);
    const left = root.querySelector("#v2-my-left");
    const right = root.querySelector("#v2-my-right");
    if (left) left.innerHTML = store.avgMode === "subj" ? renderSubjectInputPane(D) : renderAvgInputPane(info);
    if (right) right.innerHTML = renderResultPane(info, data);
    if (convOpen) {
      const fold = root.querySelector("#v2-my-conv-fold");
      if (fold) fold.open = true;
    }
    root.querySelectorAll("[data-v2-my-mode]").forEach((b) => {
      const act = b.getAttribute("data-v2-my-mode") === store.avgMode;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", act ? "true" : "false");
    });
    syncCtrlButtons();
    updateScoreStripDom();
  };

  const refreshRightOnly = () => {
    const info = getScoreSourceInfo();
    const convOpen = Boolean(root.querySelector("#v2-my-conv-fold")?.open);
    const right = root.querySelector("#v2-my-right");
    if (right) right.innerHTML = renderResultPane(info, data);
    if (convOpen) {
      const fold = root.querySelector("#v2-my-conv-fold");
      if (fold) fold.open = true;
    }
    syncCtrlButtons();
    updateScoreStripDom();
  };

  root.addEventListener("input", (e) => {
    const convEl = e.target?.closest?.("[data-v2-conv]");
    if (convEl) {
      const which = convEl.getAttribute("data-v2-conv");
      const raw = convEl.value.trim();
      store.convError = "";
      if (which === "5") {
        store.convInput5 = raw;
        if (raw === "") {
          store.convInput9 = "";
        } else {
          const v = Number(raw);
          if (!Number.isFinite(v) || v < 1 || v > 5) {
            store.convError = "등급 범위 밖입니다. 5등급제는 1.00에서 5.00 사이로 적어 주세요.";
            store.convInput9 = "";
          } else {
            store.convInput9 = to9(v).toFixed(2);
          }
        }
      } else {
        store.convInput9 = raw;
        if (raw === "") {
          store.convInput5 = "";
        } else {
          const v = Number(raw);
          if (!Number.isFinite(v) || v < 1 || v > 9) {
            store.convError = "등급 범위 밖입니다. 9등급제는 1.00에서 9.00 사이로 적어 주세요.";
            store.convInput5 = "";
          } else {
            store.convInput5 = to5(v).toFixed(2);
          }
        }
      }
      const fold = root.querySelector("#v2-my-conv-fold");
      const wasOpen = Boolean(fold?.open);
      const activeId = convEl.id;
      const selStart = convEl.selectionStart;
      if (fold) {
        fold.outerHTML = renderConverterFoldCard();
        const nextFold = root.querySelector("#v2-my-conv-fold");
        if (nextFold && wasOpen) nextFold.open = true;
        const nextInput = root.querySelector(`#${activeId}`);
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(selStart, selStart); } catch {}
        }
      }
      return;
    }

    const avgEl = e.target?.closest?.("[data-v2-my-avg]");
    if (avgEl) {
      const which = avgEl.getAttribute("data-v2-my-avg");
      const raw = avgEl.value.trim();
      if (raw === "") {
        store.manualG5 = null;
        store.manualInput5 = "";
        store.manualInput9 = "";
        const other = root.querySelector(which === "g5" ? "#v2-my-g9" : "#v2-my-g5");
        if (other) other.value = "";
      } else {
        const num = Number(raw);
        if (which === "g5" && Number.isFinite(num) && num >= 1 && num <= 5) {
          store.manualG5 = +num.toFixed(2);
          store.manualInput5 = raw;
          store.manualInput9 = to9(store.manualG5).toFixed(2);
          const other = root.querySelector("#v2-my-g9");
          if (other) other.value = store.manualInput9;
        } else if (which === "g9" && Number.isFinite(num) && num >= 1 && num <= 9) {
          store.manualG5 = to5(num);
          store.manualInput9 = raw;
          store.manualInput5 = store.manualG5.toFixed(2);
          const other = root.querySelector("#v2-my-g5");
          if (other) other.value = store.manualInput5;
        }
      }
      refreshRightOnly();
      saveRememberedStateIfEnabled();
      return;
    }

    const pctEl = e.target?.closest?.("[data-v2-my-pct]");
    if (pctEl) {
      const raw = pctEl.value.trim();
      if (raw === "") store.pct = null;
      else {
        const num = Number(raw);
        if (Number.isFinite(num) && num >= 0 && num <= 100) store.pct = num;
      }
      updateScoreStripDom();
      saveRememberedStateIfEnabled();
      return;
    }

    const subInp = e.target?.closest?.("[data-v2-my-sub]");
    if (subInp && subInp.tagName === "INPUT") {
      const idx = Number(subInp.getAttribute("data-v2-my-idx"));
      const field = subInp.getAttribute("data-v2-my-sub");
      const list = getRowsList(store.myTerm, store.myExamType);
      if (list[idx]) {
        list[idx][field] = subInp.value;
        const tr = subInp.closest("tr");
        const gCell = tr?.querySelector(".lt-tbl-grade");
        const noteRow = root.querySelector(`[data-v2-my-note="${idx}"]`);
        if (field === "rank" || field === "tie" || field === "n") {
          const calc = computeRowRankEval(list[idx]);
          if (gCell) {
            if (calc && calc.status === "calculated") {
              gCell.textContent = `${calc.grade5}등급`;
            } else if (calc && calc.status === "invalid") {
              gCell.textContent = "확인";
            } else if (store.myExamType === "mid") {
              gCell.textContent = "—";
            }
          }
          if (noteRow) {
            const note = formatRowRankNote(calc);
            const td = noteRow.querySelector("td");
            if (note) {
              if (td) td.textContent = note.text;
              noteRow.classList.remove("is-hidden");
              noteRow.classList.toggle("is-err", note.isError);
            } else {
              if (td) td.textContent = "";
              noteRow.classList.add("is-hidden");
              noteRow.classList.remove("is-err");
            }
          }
        }
        refreshRightOnly();
        saveRememberedStateIfEnabled();
      }
    }
  });

  root.addEventListener("change", (e) => {
    const engUnivEl = e.target?.closest?.("[data-v2-my-eng-univ]");
    if (engUnivEl) {
      const uid = engUnivEl.value || "";
      store.engUnivId = uid;
      saveRememberedStateIfEnabled();
      refreshRightOnly();
      if (uid && callbacks?.onEnsureOfficialCampus) {
        Promise.resolve(callbacks.onEnsureOfficialCampus(uid))
          .then(() => {
            if (document.body.contains(root) && store.engUnivId === uid) {
              refreshRightOnly();
            }
          })
          .catch(() => {});
      }
      return;
    }

    const subEl = e.target?.closest?.("[data-v2-my-sub]");
    if (subEl) {
      const idx = Number(subEl.getAttribute("data-v2-my-idx"));
      const field = subEl.getAttribute("data-v2-my-sub");
      const list = getRowsList(store.myTerm, store.myExamType);
      if (list[idx]) {
        list[idx][field] = subEl.value;
        saveRememberedStateIfEnabled();
        rerenderAll();
      }
      return;
    }

    const snEl = e.target?.closest?.("[data-v2-my-sn]");
    if (snEl) {
      store.snInputs[snEl.getAttribute("data-v2-my-sn")] = snEl.value;
      saveRememberedStateIfEnabled();
      refreshRightOnly();
    }
  });

  root.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("button");
    if (!btn) return;

    if (btn.hasAttribute("data-v2-open-follow-score")) {
      store.follow = { kind: "score", step: store.guideYear === "모름" ? "year" : "avg", term: null, query: "", known: null };
      callbacks.onNavigate?.("follow");
      return;
    }

    if (btn.hasAttribute("data-v2-my-remember")) {
      const next = !store.rememberOnDevice;
      setRememberOnDevice(next);
      rerenderAll();
      const foot = root.querySelector(".v2-foot-strip-note");
      if (foot) {
        foot.textContent = next
          ? "이 컴퓨터에 기억하는 중입니다. 공용 PC에서는 꺼 두세요."
          : "입력값은 메모리에만 남고 저장되지 않습니다.";
      }
      callbacks.onToast?.(
        next
          ? "이 컴퓨터에 성적을 기억합니다. 공용 PC에서는 꺼 두세요."
          : "기억하기를 끄고 저장된 성적을 지웠습니다."
      );
      return;
    }

    if (btn.hasAttribute("data-v2-my-mode")) {
      store.avgMode = btn.getAttribute("data-v2-my-mode") === "subj" ? "subj" : "avg";
      saveRememberedStateIfEnabled();
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-term")) {
      store.myTerm = btn.getAttribute("data-v2-my-term") || "1-1";
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-exam")) {
      store.myExamType = btn.getAttribute("data-v2-my-exam") === "mid" ? "mid" : "fin";
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-sub-add")) {
      const list = getRowsList(store.myTerm, store.myExamType);
      list.push({ name: "", rank: "", tie: "", n: "", g: "", c: "" });
      saveRememberedStateIfEnabled();
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-sub-del")) {
      const idx = Number(btn.getAttribute("data-v2-my-sub-del"));
      const list = getRowsList(store.myTerm, store.myExamType);
      if (Number.isInteger(idx) && idx >= 0) {
        list.splice(idx, 1);
        saveRememberedStateIfEnabled();
        rerenderAll();
      }
      return;
    }

    if (btn.hasAttribute("data-v2-my-demo")) {
      if (store.myDemo) {
        resetAllScoresAndPlans();
        rerenderAll();
        callbacks.onToast?.("예시 성적을 지웠습니다.");
        return;
      }
      // mytest.mjs의 지어낸 예시 성적
      store.avgMode = "subj";
      store.myTerm = "1-1";
      store.myExamType = "fin";
      store.proc.finRows["1-1"] = [
        { name: "공통국어", rank: "60", tie: "", n: "200", g: "", c: "" },
        { name: "공통수학", rank: "70", tie: "", n: "200", g: "", c: "" },
        { name: "공통영어", rank: "90", tie: "", n: "200", g: "", c: "" },
        { name: "영어Ⅰ", rank: "", tie: "", n: "", g: "1", c: "" },
        { name: "한국사", rank: "", tie: "", n: "", g: "3", c: "" },
      ];
      store.pct = 75;
      store.snInputs = { kor: "3", math: "4", eng: "3", soc: "3", sci: "3", hist: "2" };
      store.myDemo = true;
      saveRememberedStateIfEnabled();
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-clear")) {
      resetAllScoresAndPlans();
      rerenderAll();
      callbacks.onToast?.("성적과 계획을 모두 지웠습니다.");
    }
  });
}
