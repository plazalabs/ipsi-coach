/**
 * 자유 탐색 메인 화면 (P0-01 / P0-02 / P1-05 예시 성적 분리 / 벤치마크24 검색 우선 배치)
 */

import { convert5To9Range, convert9To5Range, COHORT_SCALE_GUIDE } from "../core/converter.js";
import { getFastRowTier, evaluateSusi, evaluateJeongsi } from "../core/evaluator.js";
import { getSummaryCompareCounts } from "../core/summary.js";
import { renderDocShell, renderDocSectionHead } from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

function fastSummarize(rows, kind, state) {
  const counts = { above: 0, near: 0, below_near: 0, below: 0, boundary_hold: 0, hakjong_ref: 0, uncomparable: 0, pending: 0, comparableTotal: 0, total: 0 };
  const campuses = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (state.track && r.track !== "공통" && r.track !== state.track) continue;
    campuses.add(r.univId);
    const ft = getFastRowTier(r, kind);
    let tier = ft;
    if (ft === null) {
      const ev = kind === "susi" ? evaluateSusi(state.gpa, state.scale, r) : evaluateJeongsi(state.pct, state.engGrade, r);
      tier = ev.tier;
    }
    counts[tier] = (counts[tier] || 0) + 1;
    counts.total += 1;
    if (tier === "above" || tier === "near" || tier === "below_near" || tier === "below") counts.comparableTotal += 1;
  }
  return { counts, campusCount: campuses.size };
}

export function renderHomeLiveSection(state, data) {
  const { scale, track, gpa } = state;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);

  const susiAgg = fastSummarize(data.susi || [], "susi", state);
  const jeongsiAgg = fastSummarize(data.jeongsi || [], "jeongsi", state);
  const susiCampusCount = data.cutoffsMeta?.susiCampusCount || susiAgg.campusCount;
  const jeongsiCampusCount = data.cutoffsMeta?.jeongsiCampusCount || jeongsiAgg.campusCount;

  const conv = hasGpa ? (scale === "5" ? convert5To9Range(gpa) : convert9To5Range(gpa)) : null;
  const convRangeText = conv ? `${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}` : "미입력";
  const convLabel = scale === "5" ? "9등급 추정 참고 폭 (비공식)" : "5등급 추정 참고 폭 (비공식)";

  return `
    <section class="card" aria-label="수시 입결 자료 현황">
      <div class="section-head-between">
        <h2 class="section-title no-margin">수시 입결 자료 현황</h2>
        <span class="source-caption tabular">${escapeHtml(track || "문과·이과 전체")} 기준 · 수록 ${susiAgg.counts.total.toLocaleString()}건 · 캠퍼스 ${susiCampusCount}곳</span>
      </div>

      <div class="tier-summary-grid">
        ${
          susiAgg.counts.comparableTotal > 0
            ? `<button type="button" class="tier-tile tier-tile-above" data-action="jump-susi-tier" data-tier="above">
                <span class="tier-badge badge-above">● 과거 기준 위</span>
                <span class="tier-count">${susiAgg.counts.above}건</span>
              </button>
              <button type="button" class="tier-tile tier-tile-near" data-action="jump-susi-tier" data-tier="near">
                <span class="tier-badge badge-near">◆ 과거 기준 근처</span>
                <span class="tier-count">${susiAgg.counts.near}건</span>
              </button>`
            : ""
        }
        <button type="button" class="tier-tile tier-tile-uncomparable" data-action="jump-susi-tier" data-tier="uncomparable">
          <span class="tier-badge badge-uncomparable">○ 직접 비교 불가</span>
          <span class="tier-count">${susiAgg.counts.uncomparable.toLocaleString()}건</span>
        </button>
        <button type="button" class="tier-tile tier-tile-pending" data-action="jump-susi-tier" data-tier="pending">
          <span class="tier-badge badge-pending">– 컷 미공개</span>
          <span class="tier-count">${susiAgg.counts.pending.toLocaleString()}건</span>
        </button>
      </div>
      <p class="source-caption mt-10 no-margin">
        대학별 공식 환산식이 확인되지 않은 전형은 색깔 판정 없이 원문 지표만 보여드려요.
      </p>
    </section>

    <section aria-label="핵심 기능 메뉴">
      <h2 class="section-title">무엇을 탐색해 볼까요?</h2>
      <div class="menu-grid">
        <button type="button" class="menu-card" data-nav="ai">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.checklist}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">한 줄 입력 · 50%·70%컷 대조</div>
            <h3 class="menu-title">성적 대조표</h3>
            <p class="menu-desc">대학·지역과 내신·백분위 입력 → 2026 50%·70%컷 차이·2027 요강 상태 한 표 정리</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="bottomup">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.target}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">2027 요건 · 과거 입결</div>
            <h3 class="menu-title">목표 대학·학과 전형 상세</h3>
            <p class="menu-desc">교과·학종·논술·실기·정시 요건/입결 분리 + 2028 권장과목</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="susi">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.university}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">${(data.susi?.length || data.cutoffsMeta?.susiTotal || 0).toLocaleString()}건</div>
            <h3 class="menu-title">수시 입결 자료 탐색</h3>
            <p class="menu-desc">수시 수록 캠퍼스 ${susiCampusCount}곳 · 지표별 출처·기준·고급 필터</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="jeongsi">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.exam}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">${(data.jeongsi?.length || data.cutoffsMeta?.jeongsiTotal || 0).toLocaleString()}건</div>
            <h3 class="menu-title">정시 입결 자료 탐색</h3>
            <p class="menu-desc">정시 수록 캠퍼스 ${jeongsiCampusCount}곳 · 원척도·모집군·출처 (직접 비교 가능 ${jeongsiAgg.counts.comparableTotal}건)</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="converter">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.swap}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">${convRangeText}</div>
            <h3 class="menu-title">공식 석차 계산 · 5↔9 추정</h3>
            <p class="menu-desc">${convLabel} · 교육부 2026 기재요령 9·5등급 공식 석차</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="english">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.trendingUp}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">안양대 2027 지원</div>
            <h3 class="menu-title">영어 한 등급의 값</h3>
            <p class="menu-desc">과목별 등급·이수단위로 대학 방식 평균과 영어 1등급 상승 변화를 계산해요</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="calendar">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.calendar}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">한국 시간 기준</div>
            <h3 class="menu-title">학생부 달력 보기</h3>
            <p class="menu-desc">학년별 색깔 겹침 달력 · 공식 확정·예정 일정 24건</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="strategy">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.checklist}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">전략 참고</div>
            <h3 class="menu-title">입시 전략 참고 체크</h3>
            <p class="menu-desc">일반 참고 체크리스트 + 공식 시행계획·모집요강 확인 링크</p>
          </div>
        </button>
      </div>
    </section>

    <section>
      <button type="button" class="btn-primary" data-nav="summary">
        ${ICONS.report}
        <span>요약·비교 카드 보기 (요약 ${getSummaryCompareCounts(state).savedCount} · 비교 ${getSummaryCompareCounts(state).effectiveCompareCount} · 인쇄·공유·표 저장)</span>
      </button>
    </section>
  `;
}

export function renderHomeView(state, data) {
  const { scale, gradeYear, track, gpa } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  const susiCampusCount = data.cutoffsMeta?.susiCampusCount || new Set((data.susi || []).map((r) => r.univId)).size;
  const jeongsiCampusCount = data.cutoffsMeta?.jeongsiCampusCount || new Set((data.jeongsi || []).map((r) => r.univId)).size;

  const homeTopBar = `
      <div class="virtual-mode-bar no-print">
        <span><strong>자유 탐색 모드</strong> — 전국 대학 입결 자료와 과거 지표를 자유롭게 탐색하는 화면이에요.</span>
        <button type="button" class="link-btn" data-action="tree-reset">처음 화면(두 입구)으로</button>
      </div>
  `;

  const homeBody = `
      <!-- 01. 대학·학과 바로 찾기 -->
      <section id="sec-home-quick" class="doc-section card no-print" aria-label="바로 전형 상세 검색">
        ${renderDocSectionHead(
          "01",
          "대학·학과 바로 찾기 (성적 없이 열람)",
          `<div class="inline-actions-wrap"><button type="button" class="link-btn" data-action="grade-guide-open">내 등급으로 찾기 (1/3 단계) →</button><button type="button" class="link-btn" data-nav="bottomup">전체 전형 상세 검색 →</button></div>`
        )}
        <div class="quick-example-chips mt-10">
          <button type="button" class="quick-chip-btn" data-action="bu-jump-target" data-origin="direct" data-univ-id="u_135" data-dept="물리학과">연세대(서울) 물리학과</button>
          <button type="button" class="quick-chip-btn" data-action="bu-jump-target" data-origin="direct" data-univ-id="u_039" data-dept="전자공학과">광운대 전자공학과</button>
          <button type="button" class="quick-chip-btn" data-action="bu-jump-target" data-origin="direct" data-univ-id="u_036" data-dept="초등교육과">광주교대 초등교육과</button>
          <button type="button" class="quick-chip-btn" data-action="bu-jump-target" data-origin="direct" data-univ-id="u_116" data-dept="의예과">서울대 의예과</button>
        </div>
      </section>

      <!-- 02. 참고 성적 입력 (선택) -->
      <section id="sec-home-score" class="doc-section input-panel" aria-label="선택적 참고 성적 입력">
        ${renderDocSectionHead("02", "참고 성적 입력 (선택 사항)")}
        <div class="input-panel-inner">
          <div class="section-head-between">
            <span class="field-label no-margin">성적 없이도 전체 자료 열람 가능${state.isExampleScoreMode ? " · 현재 예시 값 표시 중" : ""}</span>
            ${
              state.isExampleScoreMode
                ? `<button type="button" class="tree-banner-btn" data-action="clear-example-scores">예시 값 지우기</button>`
                : `<button type="button" class="tree-banner-btn" data-action="load-example-scores">예시 성적으로 체험</button>`
            }
          </div>

          <div class="input-grid-2">
            <div>
              <span class="field-label">내신 체제 (${escapeHtml(COHORT_SCALE_GUIDE)})</span>
              <div class="segmented" role="group" aria-label="내신 체제 선택">
                <button type="button" class="seg-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5" aria-pressed="${scale === "5"}">5등급제</button>
                <button type="button" class="seg-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9" aria-pressed="${scale === "9"}">9등급제</button>
              </div>
            </div>

            <div>
              <span class="field-label">계열 선택</span>
              <div class="segmented segmented-3" role="group" aria-label="계열 선택">
                <button type="button" class="seg-btn ${!track ? "is-active" : ""}" data-action="set-track" data-val="" aria-pressed="${!track}">미선택</button>
                <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
                <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
              </div>
            </div>
          </div>

          <div class="input-grid-2">
            <div>
              <label class="field-label" for="home-grade-year">현재 학년 (선택 입력)</label>
              <select id="home-grade-year" class="select-big" data-action="set-grade-year">
                <option value="" ${!gradeYear ? "selected" : ""}>미선택</option>
                ${["중3", "고1", "고2-1", "고2-여름", "고2-2", "고3"]
                  .map((g) => `<option value="${g}" ${gradeYear === g ? "selected" : ""}>${g}</option>`)
                  .join("")}
              </select>
            </div>

            <div>
              <label class="field-label" for="home-gpa-input">내 평균 내신 (${scale}등급제, 1.00~${maxGpa.toFixed(2)})</label>
              <div class="big-number-row">
                <button type="button" class="stepper-btn" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
                <div class="big-input-wrap">
                  <input id="home-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-gpa" />
                  <span class="big-input-unit">등급</span>
                </div>
                <button type="button" class="stepper-btn" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
              </div>
              ${
                !hasGpa
                  ? `<p class="input-reenter-hint">성적을 입력하지 않아도 전체 입결 자료와 출처·기준을 열람할 수 있어요.</p>`
                  : ""
              }
            </div>
          </div>
        </div>

        <p class="quiet-note-line">
          <strong>과거 지표 참고용:</strong> 합격 확률을 제시하지 않으며, 대학별 환산식이 확인되지 않은 전형은 원문 지표만 보여드려요.
        </p>
      </section>

      <div id="sec-home-menus" class="doc-section">
        ${renderDocSectionHead("03", "입결 현황 · 전체 메뉴")}
        <div id="home-dynamic-area" class="stack">
          ${renderHomeLiveSection(state, data)}
        </div>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-home-quick", num: "01", label: "바로 찾기" },
      { id: "sec-home-score", num: "02", label: "참고 성적" },
      { id: "sec-home-menus", num: "03", label: "전체 메뉴" },
    ],
    topBarHtml: homeTopBar,
    eyebrow: "전체 메뉴 문서",
    title: "전국 대학 입결 자료 탐색 · 과거 지표 참고",
    subtitle: `대학 정보 ${(data.universities || []).length}개 캠퍼스(입결 미수록 포함) · 수시 입결 수록 ${susiCampusCount}곳 / 정시 입결 수록 ${jeongsiCampusCount}곳의 과거 지표를 출처·기준과 함께 열람해요.`,
    bodyHtml: homeBody,
  });
}
