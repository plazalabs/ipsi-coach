/**
 * 테크트리 (Tech-Tree) 가상 성적 시나리오 참고 + 전형별 생기부 가이드 뷰 (P0-01 / P1-04 / P1-06)
 * - 인라인 style 속성 0건 (엄격 CSP)
 * - 대학별 환산기준 미확인 행은 직접 비교 가능 집계에서 제외함을 명시
 * - 문항 수 시나리오는 미검증 가정 모델(국·수 각 최대 +6문항)이며 지원 적격·합격 예측 아님을 명시
 */

import {
  SAENGGIBU_GUIDES,
  QUESTION_SCENARIO_MODEL,
  buildSusiTechTree,
  buildJeongsiTechTree,
} from "../core/techtree.js";
import { renderHolisticReviewSection } from "./holisticReviewSection.js";
import { renderDocShell, renderDocSectionHead } from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

function renderUnlockedLinesBadges(lines, excludedUncomparableCount) {
  if (!lines || lines.length === 0) {
    return `<p class="source-caption mt-6 no-margin">${
      excludedUncomparableCount > 0
        ? `현재 데이터에서 대학별 환산기준이 확인되지 않은 ${excludedUncomparableCount.toLocaleString()}건은 직접 비교 집계에서 제외되었어요. 원문 입결은 수시·정시 공식 입결 탐색 화면에서 확인하세요.`
        : "공식 확인 기준 과거 기준 이상 구간에 해당하는 학과가 없어요."
    }</p>`;
  }

  return `
    <div class="tt-lines-list">
      ${lines
        .map(
          (ln) => `
        <div class="tt-line-row">
          <div class="tt-line-head">
            <strong class="tt-line-name">${escapeHtml(ln.label)}</strong>
            <span class="tt-line-count tabular">
              ${ln.count}건${ln.newCount > 0 ? ` <em class="tt-new-pill">+${ln.newCount} 추가</em>` : ""}
            </span>
          </div>
          <div class="tt-line-univs">
            ${ln.topUnivs.map((u) => `${escapeHtml(u.univName)} (${u.count})`).join(" · ")}
          </div>
        </div>
      `
        )
        .join("")}
    </div>
  `;
}

function renderNewHighlightsButtons(highlights, kind) {
  if (!highlights || highlights.length === 0) return "";
  return `
    <div class="tt-highlights">
      <div class="tt-highlights-label">이 단계에서 추가되는 공식 확인 대표 학과 (누르면 목표 탐색)</div>
      <div class="tt-highlights-grid">
        ${highlights
          .map(
            (h) => `
          <button type="button" class="tt-highlight-btn" data-action="bu-jump-target" data-univ-id="${escapeHtml(h.univId)}" data-dept="${escapeHtml(h.dept)}">
            <strong>${escapeHtml(h.univName)} ${escapeHtml(h.dept)}</strong>
            <span class="tabular">${escapeHtml(h.admissionType)} · 과거 기준 ${kind === "susi" ? `${h.cut70.toFixed(2)}등급` : `${h.cut70.toFixed(1)}%`}</span>
          </button>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderSusiTechTreeSection(state, data) {
  const { scale, gpa, track } = state;
  const upgrades = state.techtree?.susiUpgrades || { kor: 0, math: 0, eng: 0 };
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);

  const subjects = [
    { key: "kor", label: "국어" },
    { key: "math", label: "수학" },
    { key: "eng", label: "영어" },
  ];

  return `
    <section class="tree-input-card" aria-label="수시 내신 가상 시나리오 설정">
      <div class="input-grid-2">
        <div>
          <span class="tree-field-label">내신 체제</span>
          <div class="segmented segmented-light" role="group" aria-label="내신 체제">
            <button type="button" class="seg-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5">5등급제</button>
            <button type="button" class="seg-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9">9등급제</button>
          </div>
        </div>
        <div>
          <span class="tree-field-label">계열</span>
          <div class="segmented segmented-light segmented-3" role="group" aria-label="계열">
            <button type="button" class="seg-btn ${!track ? "is-active" : ""}" data-action="set-track" data-val="" aria-pressed="${!track}">미선택</button>
            <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
            <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
          </div>
        </div>
      </div>

      <div>
        <label class="tree-field-label" for="tt-gpa-input">현재 참고 내신 (${scale === "5" || scale === "9" ? `${scale}등급제, 1.00~${maxGpa.toFixed(2)}` : "등급제를 고르세요"})</label>
        <div class="big-number-row">
          <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
          <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
            <input id="tt-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="${scale === "5" || scale === "9" ? `${scale}등급 입력` : "등급제를 고르세요"}" inputmode="decimal" data-action="input-gpa" />
            <span class="big-input-unit">등급</span>
          </div>
          <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
        </div>
      </div>

      <div class="tt-subject-controls">
        <span class="tree-field-label">국어·수학·영어 가상 상향 시나리오 (지원 적격·합격 판단 아님)</span>
        <div class="tt-subject-grid">
          ${subjects
            .map((s) => {
              const cur = upgrades[s.key] || 0;
              return `
                <div class="tt-subj-box">
                  <div class="tt-subj-name">${s.label}</div>
                  <div class="segmented segmented-light segmented-3" role="group" aria-label="${s.label} 가상 상향 선택">
                    ${[0, 1, 2]
                      .map(
                        (lvl) => `
                      <button type="button" class="seg-btn tt-seg-btn ${cur === lvl ? "is-active" : ""}" data-action="tt-susi-subj" data-subj="${s.key}" data-val="${lvl}" aria-pressed="${cur === lvl}">
                        ${lvl === 0 ? "유지" : `+${lvl}등급`}
                      </button>
                    `
                      )
                      .join("")}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <div id="techtree-susi-results" class="stack">
        ${renderSusiTechTreeResultsOnly(state, data)}
      </div>
    </section>
  `;
}

export function renderSusiTechTreeResultsOnly(state, data) {
  const { scale, track } = state;
  const result = buildSusiTechTree(state, data.susi);

  return `
      <div class="tt-sim-summary">
        <div class="tt-sim-metric">
          <span>시나리오 추정 내신 (${scale === "5" || scale === "9" ? `${scale}등급제` : "등급제를 고르세요"} · 참고용)</span>
          <strong class="tabular">${result.customEst.currentGpa.toFixed(2)} → ${result.customEst.upgradedGpa.toFixed(2)}등급</strong>
        </div>
        <div class="tt-sim-metric">
          <span>공식 확인 비교권 (과거 기준 위·근처)</span>
          <strong class="tabular">
            ${result.customSummary.totalReachable}건
            ${result.customSummary.newlyUnlockedCount > 0 ? `<em class="tt-new-pill-light">+${result.customSummary.newlyUnlockedCount}</em>` : ""}
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>환산기준 미확인 (직접 비교 제외)</span>
          <strong class="tabular">${result.uncomparableExcludedCount.toLocaleString()}건</strong>
        </div>
      </div>

      ${renderNewHighlightsButtons(result.customSummary.newHighlights, "susi")}

      <p class="quiet-note-line">
        <strong>가상 시나리오 안내:</strong> ${escapeHtml(result.disclaimer)}
      </p>

      <div class="mt-8" aria-label="수시 가상 시나리오 단계">
        <div class="section-head-between mb-12">
          <h2 class="section-title no-margin">수시 가상 시나리오 단계 (공식 확인 행만 비교 집계)</h2>
          <span class="source-caption tabular">${escapeHtml(track)} 수록 ${result.totalTrackDepts.toLocaleString()}건 중 미확인 ${result.uncomparableExcludedCount.toLocaleString()}건 비교 제외</span>
        </div>

        <ol class="tt-node-ladder">
          ${result.nodes
            .map((node) => {
              const stateClass = node.isCurrent
                ? "is-current"
                : node.isReachedByCustom
                  ? "is-reached"
                  : "is-next";
              const statusText = node.isCurrent
                ? "현재 입력"
                : node.isReachedByCustom
                  ? "시나리오 선택 범위"
                  : "다음 시나리오";
              return `
                <li class="tt-node ${stateClass}">
                  <div class="tt-node-rail" aria-hidden="true">
                    <span class="tt-node-dot">${node.step}</span>
                    <span class="tt-node-line"></span>
                  </div>
                  <div class="tt-node-card">
                    <div class="tt-node-head">
                      <div>
                        <span class="tt-node-status">${statusText}</span>
                        <h3 class="tt-node-title">${escapeHtml(node.title)}</h3>
                        <p class="tt-node-sub">${escapeHtml(node.sub)}</p>
                      </div>
                      <div class="tt-node-score tabular">
                        <strong>${node.est.upgradedGpa.toFixed(2)}등급</strong>
                        <span>공식 비교권 ${node.summary.totalReachable}건</span>
                      </div>
                    </div>
                    ${renderUnlockedLinesBadges(node.summary.lines, node.summary.excludedUncomparableCount)}
                    ${renderNewHighlightsButtons(node.summary.newHighlights, "susi")}
                  </div>
                </li>
              `;
            })
            .join("")}
        </ol>
      </div>
  `;
}

function renderJeongsiTechTreeSection(state, data) {
  const { pct, engGrade, track } = state;
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const hasEng = typeof engGrade === "number" && Number.isFinite(engGrade);
  const extraKor = state.techtree?.extraKor || 0;
  const extraMath = state.techtree?.extraMath || 0;

  return `
    <p class="quiet-note-line" data-model-version="${escapeHtml(QUESTION_SCENARIO_MODEL.version)}">
      <strong>가상 참고 시나리오 안내:</strong> 문제당 백분위 환산은 합격 판단이 아닌 참고용 가정(국·수 각 최대 +${QUESTION_SCENARIO_MODEL.maxKor}문항)이에요. ${escapeHtml(QUESTION_SCENARIO_MODEL.assumptions)}
    </p>

    <section class="tree-input-card" aria-label="정시 문항 시나리오 설정">
      <div class="input-grid-2">
        <div>
          <label class="tree-field-label" for="tt-pct-input">현재 참고 백분위 (국·수·탐 평균)</label>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
            <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
              <input id="tt-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${hasPct ? pct.toFixed(1) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-pct" />
              <span class="big-input-unit">%</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="1" aria-label="백분위 1% 올리기">+</button>
          </div>
        </div>

        <div class="input-grid-2">
          <div>
            <label class="tree-field-label" for="tt-eng-select">영어 등급</label>
            <select id="tt-eng-select" class="select-light select-tall" data-action="set-eng">
              <option value="" ${!hasEng ? "selected" : ""}>미입력</option>
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                .map((g) => `<option value="${g}" ${engGrade === g ? "selected" : ""}>영어 ${g}등급</option>`)
                .join("")}
            </select>
          </div>
          <div>
            <span class="tree-field-label">계열</span>
            <div class="segmented segmented-light segmented-3" role="group" aria-label="계열">
              <button type="button" class="seg-btn ${!track ? "is-active" : ""}" data-action="set-track" data-val="" aria-pressed="${!track}">미선택</button>
              <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
              <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
            </div>
          </div>
        </div>
      </div>

      <div class="input-grid-2">
        <div class="tt-q-box">
          <span class="tree-field-label">국어 추가 정답 시나리오 (최대 +6문항)</span>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="kor" data-delta="-1" aria-label="국어 추가 정답 1문항 줄이기">−</button>
            <div class="tt-q-display tabular">
              <strong>+${extraKor}문항</strong>
              <span>국어 시나리오</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="kor" data-delta="1" aria-label="국어 추가 정답 1문항 늘리기">+</button>
          </div>
        </div>

        <div class="tt-q-box">
          <span class="tree-field-label">수학 추가 정답 시나리오 (최대 +6문항)</span>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="math" data-delta="-1" aria-label="수학 추가 정답 1문항 줄이기">−</button>
            <div class="tt-q-display tabular">
              <strong>+${extraMath}문항</strong>
              <span>수학 시나리오</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="math" data-delta="1" aria-label="수학 추가 정답 1문항 늘리기">+</button>
          </div>
        </div>
      </div>

      <div id="techtree-jeongsi-results" class="stack">
        ${renderJeongsiTechTreeResultsOnly(state, data)}
      </div>
    </section>
  `;
}

export function renderJeongsiTechTreeResultsOnly(state, data) {
  const { track } = state;
  const result = buildJeongsiTechTree(state, data.jeongsi);

  return `
      <div class="tt-sim-summary">
        <div class="tt-sim-metric">
          <span>시나리오 추정 백분위 (참고용)</span>
          <strong class="tabular">
            ${result.customEst.currentPct.toFixed(1)}% → ${result.customEst.upgradedPct.toFixed(1)}%
            ${result.customEst.gainPct > 0 ? `<em class="tt-new-pill-light">+${result.customEst.gainPct.toFixed(1)}%p</em>` : ""}
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>공식 확인 비교권 (과거 기준 위·근처)</span>
          <strong class="tabular">
            ${result.customSummary.totalReachable}건
            ${result.customSummary.newlyUnlockedCount > 0 ? `<em class="tt-new-pill-light">+${result.customSummary.newlyUnlockedCount}</em>` : ""}
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>환산기준·영어 미확인 (비교 제외)</span>
          <strong class="tabular">${result.uncomparableExcludedCount.toLocaleString()}건</strong>
        </div>
      </div>

      ${renderNewHighlightsButtons(result.customSummary.newHighlights, "jeongsi")}

      <div class="mt-8" aria-label="정시 문항 시나리오 단계">
        <div class="section-head-between mb-12">
          <h2 class="section-title no-margin">정시 문항 시나리오 단계 (공식 확인 행만 비교 집계)</h2>
          <span class="source-caption tabular">${escapeHtml(track)} 수록 ${result.totalTrackDepts.toLocaleString()}건 중 미확인 ${result.uncomparableExcludedCount.toLocaleString()}건 비교 제외</span>
        </div>

        <ol class="tt-node-ladder">
          ${result.nodes
            .map((node) => {
              const stateClass = node.isCurrent
                ? "is-current"
                : node.isReachedByCustom
                  ? "is-reached"
                  : "is-next";
              const statusText = node.isCurrent
                ? "현재 입력"
                : node.isReachedByCustom
                  ? "시나리오 선택 범위"
                  : "다음 시나리오";
              return `
                <li class="tt-node ${stateClass}">
                  <div class="tt-node-rail" aria-hidden="true">
                    <span class="tt-node-dot">${node.step}</span>
                    <span class="tt-node-line"></span>
                  </div>
                  <div class="tt-node-card">
                    <div class="tt-node-head">
                      <div>
                        <span class="tt-node-status">${statusText}</span>
                        <h3 class="tt-node-title">${escapeHtml(node.title)}</h3>
                        <p class="tt-node-sub">${escapeHtml(node.sub)}</p>
                      </div>
                      <div class="tt-node-score tabular">
                        <strong>${node.est.upgradedPct.toFixed(1)}%</strong>
                        <span>공식 비교권 ${node.summary.totalReachable}건</span>
                      </div>
                    </div>
                    ${renderUnlockedLinesBadges(node.summary.lines, node.summary.excludedUncomparableCount)}
                    ${renderNewHighlightsButtons(node.summary.newHighlights, "jeongsi")}
                  </div>
                </li>
              `;
            })
            .join("")}
        </ol>
      </div>
  `;
}

function renderSaenggibuGuideSection(state, data) {
  const order = ["교과", "학종", "논술", "정시"];
  return `
    <section aria-label="전형별 생기부 쉬운 말 가이드" class="stack">
      <p class="quiet-note-line">
        <strong>생기부(학교생활기록부)란?</strong> 고등학교 3년 동안 이수한 과목과 수업·탐구 기록이에요. 전형마다 반영 방식이 다르므로 목표 대학의 공식 모집요강과 아래 2027 학종 서류평가 요소를 확인하세요.
      </p>

      <div class="tt-guide-grid">
        ${order
          .map((key) => {
            const g = SAENGGIBU_GUIDES[key];
            return `
              <article class="card tt-guide-card">
                <div class="tt-guide-head">
                  <h3 class="tt-guide-title">${escapeHtml(g.title)}</h3>
                  <span class="tier-badge badge-${g.badgeTone}">생기부 비중: ${escapeHtml(g.importance)}</span>
                </div>
                <p class="tt-guide-oneliner">${escapeHtml(g.oneLiner)}</p>
                <div class="tt-guide-body">
                  <strong>확인할 사항</strong>
                  <ul class="tt-guide-list">
                    ${g.mustDo.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}
                  </ul>
                </div>
                <div class="tt-guide-tip">
                  <strong>참고 팁:</strong> ${escapeHtml(g.efficiencyTip)}
                </div>
              </article>
            `;
          })
          .join("")}
      </div>

      ${renderHolisticReviewSection(data?.holisticReview, state?.holisticUnivFilter || "전체")}
    </section>
  `;
}

export function renderTechtreeDynamicArea(state, data) {
  const mode = state.techtree?.mode || "susi";
  if (mode === "jeongsi") return renderJeongsiTechTreeSection(state, data);
  if (mode === "saenggibu") return renderSaenggibuGuideSection(state, data);
  return renderSusiTechTreeSection(state, data);
}

export function renderTechtreeView(state, data) {
  const mode = state.techtree?.mode || "susi";

  const ttTopBar = `
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>입시 트리 처음</span>
          </button>
          <button type="button" class="tree-reset-link" data-nav="bottomup">목표 대학·학과 탐색 →</button>
        </div>
      </div>
  `;

  const ttBody = `
      <section id="sec-tt-tabs" class="doc-section">
        ${renderDocSectionHead("01", "시나리오 유형 고르기")}
        <div class="segmented segmented-light segmented-3 tt-mode-tabs no-print" role="tablist" aria-label="테크트리 유형 선택">
          <button type="button" role="tab" class="seg-btn ${mode === "susi" ? "is-active" : ""}" data-action="tt-mode" data-val="susi" aria-selected="${mode === "susi"}">
            수시 시나리오
          </button>
          <button type="button" role="tab" class="seg-btn ${mode === "jeongsi" ? "is-active" : ""}" data-action="tt-mode" data-val="jeongsi" aria-selected="${mode === "jeongsi"}">
            정시 문항 시나리오
          </button>
          <button type="button" role="tab" class="seg-btn ${mode === "saenggibu" ? "is-active" : ""}" data-action="tt-mode" data-val="saenggibu" aria-selected="${mode === "saenggibu"}">
            생기부 가이드
          </button>
        </div>
      </section>

      <div id="sec-tt-body" class="doc-section">
        ${renderDocSectionHead("02", mode === "saenggibu" ? "전형별 생기부 · 학종 평가 안내" : "가상 시나리오 단계")}
        <div id="techtree-dynamic-area" class="stack">
          ${renderTechtreeDynamicArea(state, data)}
        </div>
      </div>

      ${
        mode !== "saenggibu"
          ? `
        <section class="card tt-saenggibu-callout no-print" aria-label="생기부 가이드 바로가기">
          <div>
            <strong>전형별 생기부·2027 학종 서류평가 요소는 어떻게 다를까요?</strong>
            <p class="source-caption mt-4 no-margin">서울대·연세대·고려대 등 9개 대학(10캠퍼스) 2027 공식 서류평가 요소·비율을 확인해 보세요.</p>
          </div>
          <button type="button" class="btn-secondary" data-action="tt-mode" data-val="saenggibu">생기부 가이드 보기</button>
        </section>
      `
          : ""
      }

      <div id="sec-tt-next" class="tree-result-footer-actions no-print">
        <button type="button" class="btn-primary btn-terracotta" data-nav="bottomup">
          ${ICONS.target}
          <span>목표 대학·학과 공식 입결 탐색하기</span>
        </button>
        <button type="button" class="btn-secondary" data-action="enter-virtual-mode">
          <span>자유 탐색 모드에서 전체 입결 보기</span>
        </button>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-tt-tabs", num: "01", label: "유형 선택" },
      { id: "sec-tt-body", num: "02", label: "시나리오" },
      { id: "sec-tt-next", num: "03", label: "다음 이동" },
    ],
    topBarHtml: ttTopBar,
    eyebrow: "성적 시나리오 · 생기부 문서",
    title: "성적 시나리오 & 생기부 가이드",
    subtitle: "가상 성적 시나리오(합격 판단 아님)와 전형별 생기부·2027 학종 서류평가 요소(대학 공식 원문)를 확인해요.",
    stageClass: "tree-stage",
    bodyHtml: ttBody,
  });
}
