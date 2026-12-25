/**
 * 테크트리 (Tech-Tree) 성적 상향 시뮬레이션 + 생기부 전형별 가이드 뷰
 * - 한 화면 한 질문: "성적을 올리면 어디까지 갈 수 있을까요?"
 * - 탭 1 (수시): 지금 내신에서 국어·수학·영어 등급을 올리면 어느 라인 대학까지 열리는지 단계 노드
 * - 탭 2 (정시): 국어 몇 문제, 수학 몇 문제 더 맞히면 어디까지 열리는지 단계 노드 (추정 명시)
 * - 탭 3 (생기부): 전형별(교과·학종·논술·정시) 뭘 해야 하는지 쉬운 말 가이드
 */

import {
  SAENGGIBU_GUIDES,
  buildSusiTechTree,
  buildJeongsiTechTree,
} from "../core/techtree.js";
import { ICONS, escapeHtml } from "../icons.js";

function renderUnlockedLinesBadges(lines) {
  if (!lines || lines.length === 0) {
    return `<p class="source-caption" style="margin:6px 0 0;">현재 기준선(안정·적정)에 들어온 학과가 아직 없어요. 다음 단계로 올리거나 소신·상향 구간을 살펴보세요.</p>`;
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
              ${ln.count}개 학과${ln.newCount > 0 ? ` <em class="tt-new-pill">+${ln.newCount} 새로 열림</em>` : ""}
            </span>
          </div>
          <div class="tt-line-univs">
            ${ln.topUnivs
              .map((u) => `${escapeHtml(u.univName)} (${u.count})`)
              .join(" · ")}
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
      <div class="tt-highlights-label">이 단계에서 새로 열리는 대표 학과 (누르면 목표 역산)</div>
      <div class="tt-highlights-grid">
        ${highlights
          .map(
            (h) => `
          <button type="button" class="tt-highlight-btn" data-action="bu-jump-target" data-univ-id="${escapeHtml(h.univId)}" data-dept="${escapeHtml(h.dept)}">
            <strong>${escapeHtml(h.univName)} ${escapeHtml(h.dept)}</strong>
            <span class="tabular">${escapeHtml(h.admissionType)} · 기준 ${kind === "susi" ? `${h.cut70.toFixed(2)}등급` : `${h.cut70.toFixed(1)}%`}</span>
          </button>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

/**
 * 탭 1: 수시 내신 상향 테크트리 (국·수·영 등급 상향 + 5단계 노드)
 */
function renderSusiTechTreeSection(state, data) {
  const { scale, gpa, track } = state;
  const upgrades = state.techtree?.susiUpgrades || { kor: 0, math: 0, eng: 0 };
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const result = buildSusiTechTree(state, data.susi);

  const subjects = [
    { key: "kor", label: "국어" },
    { key: "math", label: "수학" },
    { key: "eng", label: "영어" },
  ];

  return `
    <!-- 현재 내신 + 국·수·영 상향 시뮬레이터 -->
    <section class="tree-input-card" aria-label="수시 내신 상향 설정">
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
          <div class="segmented segmented-light" role="group" aria-label="계열">
            <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과">문과</button>
            <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과">이과</button>
          </div>
        </div>
      </div>

      <div>
        <label class="tree-field-label" for="tt-gpa-input">지금 내 평균 내신 (${scale}등급제, 1.00~${maxGpa.toFixed(2)})</label>
        <div class="big-number-row">
          <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
          <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
            <input id="tt-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${gpa.toFixed(2)}" inputmode="decimal" data-action="input-gpa" />
            <span class="big-input-unit">등급</span>
          </div>
          <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
        </div>
      </div>

      <div class="tt-subject-controls">
        <span class="tree-field-label">국어·수학·영어 등급을 얼마나 올려볼까요?</span>
        <div class="tt-subject-grid">
          ${subjects
            .map((s) => {
              const cur = upgrades[s.key] || 0;
              return `
                <div class="tt-subj-box">
                  <div class="tt-subj-name">${s.label}</div>
                  <div class="segmented segmented-light segmented-3" role="group" aria-label="${s.label} 등급 상향 선택">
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
      <!-- 실시간 시뮬레이션 요약 배너 -->
      <div class="tt-sim-summary">
        <div class="tt-sim-metric">
          <span>예상 내신 (${scale}등급제)</span>
          <strong class="tabular">
            ${result.customEst.currentGpa.toFixed(2)} → ${result.customEst.upgradedGpa.toFixed(2)}등급
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>지원 가능권 (안정·적정)</span>
          <strong class="tabular">
            ${result.customSummary.totalReachable}개 학과
            ${result.customSummary.newlyUnlockedCount > 0 ? `<em class="tt-new-pill-light">+${result.customSummary.newlyUnlockedCount} 새로 열림</em>` : ""}
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>열리는 최고 대학 라인</span>
          <strong>${escapeHtml(result.customSummary.highestLineLabel)}</strong>
        </div>
      </div>

      ${renderNewHighlightsButtons(result.customSummary.newHighlights, "susi")}

      <div class="notice-bar notice-info">
        <span>${ICONS.alert}</span>
        <span><strong>추정치 안내:</strong> ${escapeHtml(result.disclaimer)}</span>
      </div>

      <!-- 수시 단계별 테크트리 노드 사다리 -->
      <div style="margin-top:8px;" aria-label="수시 등급 상향 단계별 테크트리">
        <div style="display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <h2 class="section-title" style="margin:0;">수시 등급 상향 테크트리 (단계별 열리는 대학 라인)</h2>
          <span class="source-caption tabular">${escapeHtml(track)} 공식 수시 입결 ${result.totalTrackDepts.toLocaleString()}개 학과 실계산</span>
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
                ? "현재 내 위치"
                : node.isReachedByCustom
                  ? "선택 조건으로 도달"
                  : "다음 도전 단계";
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
                        <span>가능권 ${node.summary.totalReachable}개${node.summary.newlyUnlockedCount > 0 ? ` (+${node.summary.newlyUnlockedCount})` : ""}</span>
                      </div>
                    </div>
                    ${renderUnlockedLinesBadges(node.summary.lines)}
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

/**
 * 탭 2: 정시 수능 문제 수 테크트리 (국어·수학 몇 문제 더 맞히면 어디까지?)
 */
function renderJeongsiTechTreeSection(state, data) {
  const { pct, engGrade, track } = state;
  const extraKor = state.techtree?.extraKor || 0;
  const extraMath = state.techtree?.extraMath || 0;
  const result = buildJeongsiTechTree(state, data.jeongsi);

  return `
    <!-- 추정치 명시 배너 (회장님 확정 지시 필수) -->
    <div class="notice-bar notice-warn">
      <span>${ICONS.alert}</span>
      <div>
        <strong>문제당 백분위 환산은 추정치예요.</strong><br />
        ${escapeHtml(result.disclaimer)}
      </div>
    </div>

    <!-- 현재 수능 백분위 + 국어/수학 추가 정답 문항 수 조절 -->
    <section class="tree-input-card" aria-label="정시 수능 문제 수 상향 설정">
      <div class="input-grid-2">
        <div>
          <label class="tree-field-label" for="tt-pct-input">지금 내 수능 백분위 (국·수·탐 평균)</label>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="-1" aria-label="백분위 1점 내리기">−</button>
            <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
              <input id="tt-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${pct.toFixed(1)}" inputmode="decimal" data-action="input-pct" />
              <span class="big-input-unit">%</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="1" aria-label="백분위 1점 올리기">+</button>
          </div>
        </div>

        <div class="input-grid-2">
          <div>
            <label class="tree-field-label" for="tt-eng-select">영어 등급</label>
            <select id="tt-eng-select" class="select-light" style="min-height:58px;" data-action="set-eng">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                .map((g) => `<option value="${g}" ${engGrade === g ? "selected" : ""}>영어 ${g}등급</option>`)
                .join("")}
            </select>
          </div>
          <div>
            <span class="tree-field-label">계열</span>
            <div class="segmented segmented-light" role="group" aria-label="계열">
              <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과">문과</button>
              <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과">이과</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 국어 몇 문제, 수학 몇 문제 더 맞히기 큰 버튼 -->
      <div class="input-grid-2">
        <div class="tt-q-box">
          <span class="tree-field-label">국어 몇 문제 더 맞힐까요?</span>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="kor" data-delta="-1" aria-label="국어 추가 정답 1문제 줄이기">−</button>
            <div class="tt-q-display tabular">
              <strong>+${extraKor}문제</strong>
              <span>국어 추가 정답</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="kor" data-delta="1" aria-label="국어 추가 정답 1문제 늘리기">+</button>
          </div>
        </div>

        <div class="tt-q-box">
          <span class="tree-field-label">수학 몇 문제 더 맞힐까요?</span>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="math" data-delta="-1" aria-label="수학 추가 정답 1문제 줄이기">−</button>
            <div class="tt-q-display tabular">
              <strong>+${extraMath}문제</strong>
              <span>수학 추가 정답</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="tt-jeongsi-q" data-subj="math" data-delta="1" aria-label="수학 추가 정답 1문제 늘리기">+</button>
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
      <!-- 실시간 시뮬레이션 요약 배너 -->
      <div class="tt-sim-summary">
        <div class="tt-sim-metric">
          <span>예상 백분위 (추정)</span>
          <strong class="tabular">
            ${result.customEst.currentPct.toFixed(1)}% → ${result.customEst.upgradedPct.toFixed(1)}%
            ${result.customEst.gainPct > 0 ? `<em class="tt-new-pill-light">+${result.customEst.gainPct.toFixed(1)}%p</em>` : ""}
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>지원 가능권 (안정·적정)</span>
          <strong class="tabular">
            ${result.customSummary.totalReachable}개 학과
            ${result.customSummary.newlyUnlockedCount > 0 ? `<em class="tt-new-pill-light">+${result.customSummary.newlyUnlockedCount} 새로 열림</em>` : ""}
          </strong>
        </div>
        <div class="tt-sim-metric">
          <span>열리는 최고 대학 라인</span>
          <strong>${escapeHtml(result.customSummary.highestLineLabel)}</strong>
        </div>
      </div>

      ${renderNewHighlightsButtons(result.customSummary.newHighlights, "jeongsi")}

      <!-- 정시 단계별 테크트리 노드 사다리 -->
      <div style="margin-top:8px;" aria-label="정시 추가 정답 단계별 테크트리">
        <div style="display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <h2 class="section-title" style="margin:0;">정시 문제 수 테크트리 (단계별 열리는 대학 라인)</h2>
          <span class="source-caption tabular">${escapeHtml(track)} 공식 정시 입결 ${result.totalTrackDepts.toLocaleString()}개 학과 실계산</span>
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
                ? "현재 내 위치"
                : node.isReachedByCustom
                  ? "선택 조건으로 도달"
                  : "다음 도전 단계";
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
                        <span>가능권 ${node.summary.totalReachable}개${node.summary.newlyUnlockedCount > 0 ? ` (+${node.summary.newlyUnlockedCount})` : ""}</span>
                      </div>
                    </div>
                    ${renderUnlockedLinesBadges(node.summary.lines)}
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

/**
 * 탭 3: 생기부 전형별 쉬운 말 가이드
 */
function renderSaenggibuGuideSection() {
  const order = ["교과", "학종", "논술", "정시"];
  return `
    <section aria-label="전형별 생기부 쉬운 말 가이드" class="stack">
      <div class="concept-box">
        <strong>생기부(학교생활기록부)란?</strong> 고등학교 3년 동안 어떤 과목을 들었고, 수업과 동아리에서 무엇을 탐구했는지 선생님이 적어 주는 기록이에요. <strong>전형마다 중요도가 완전히 달라요!</strong>
      </div>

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
                  <strong>이렇게 준비하면 돼요</strong>
                  <ul class="tt-guide-list">
                    ${g.mustDo.map((m) => `<li>${escapeHtml(m)}</li>`).join("")}
                  </ul>
                </div>
                <div class="tt-guide-tip">
                  <strong>시간 아끼는 핵심 팁:</strong> ${escapeHtml(g.efficiencyTip)}
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    </section>
  `;
}

/**
 * 테크트리 동적 본문 영역 (내신/백분위 입력 시 부분 갱신)
 */
export function renderTechtreeDynamicArea(state, data) {
  const mode = state.techtree?.mode || "susi";
  if (mode === "jeongsi") return renderJeongsiTechTreeSection(state, data);
  if (mode === "saenggibu") return renderSaenggibuGuideSection();
  return renderSusiTechTreeSection(state, data);
}

/**
 * 테크트리 메인 렌더러
 */
export function renderTechtreeView(state, data) {
  const mode = state.techtree?.mode || "susi";

  return `
    <div class="tree-stage">
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>입시 트리 처음</span>
          </button>
          <button type="button" class="tree-reset-link" data-nav="bottomup">목표 대학·학과 역산 →</button>
        </div>
      </div>

      <div class="tree-question-head">
        <h1 class="tree-question-title">성적을 올리면 어디까지 갈 수 있을까요?</h1>
        <p class="tree-question-sub">
          수시 내신·정시 문제 수별 열리는 대학 라인과 전형별 생기부 할 일을 단계별로 보여드려요.
        </p>
      </div>

      <!-- 3단 연결 세그먼트 전환 (수시 테크트리 / 정시 테크트리 / 생기부 가이드) -->
      <div class="segmented segmented-light segmented-3 tt-mode-tabs no-print" role="tablist" aria-label="테크트리 유형 선택">
        <button type="button" role="tab" class="seg-btn ${mode === "susi" ? "is-active" : ""}" data-action="tt-mode" data-val="susi" aria-selected="${mode === "susi"}">
          수시 등급 상향
        </button>
        <button type="button" role="tab" class="seg-btn ${mode === "jeongsi" ? "is-active" : ""}" data-action="tt-mode" data-val="jeongsi" aria-selected="${mode === "jeongsi"}">
          정시 문제 수
        </button>
        <button type="button" role="tab" class="seg-btn ${mode === "saenggibu" ? "is-active" : ""}" data-action="tt-mode" data-val="saenggibu" aria-selected="${mode === "saenggibu"}">
          생기부 가이드
        </button>
      </div>

      <div id="techtree-dynamic-area" class="stack">
        ${renderTechtreeDynamicArea(state, data)}
      </div>

      ${
        mode !== "saenggibu"
          ? `
        <!-- 하단 생기부 가이드 바로가기 배너 -->
        <section class="card tt-saenggibu-callout no-print" aria-label="생기부 가이드 바로가기">
          <div>
            <strong>생기부는 전형별로 뭘 해야 할까요?</strong>
            <p class="source-caption" style="margin:4px 0 0;">교과·학종·논술·정시마다 생기부 비중이 완전히 달라요. 쉬운 말 가이드를 확인해 보세요.</p>
          </div>
          <button type="button" class="btn-secondary" data-action="tt-mode" data-val="saenggibu">생기부 가이드 보기</button>
        </section>
      `
          : ""
      }

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-primary" data-nav="bottomup">
          ${ICONS.target}
          <span>가고 싶은 대학·학과 목표 역산하기</span>
        </button>
        <button type="button" class="btn-secondary" data-action="enter-virtual-mode">
          <span>가상 탐색 모드에서 전체 대학 보기</span>
        </button>
      </div>
    </div>
  `;
}
