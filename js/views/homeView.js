import { convert5To9Range, convert9To5Range, COHORT_SCALE_GUIDE } from "../core/converter.js";
import { evaluateSusi, evaluateJeongsi, summarizeTiers } from "../core/evaluator.js";
import { ICONS, escapeHtml } from "../icons.js";

export function renderHomeLiveSection(state, data) {
  const { scale, track, gpa, pct, engGrade } = state;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);

  const susiTrackRows = (data.susi || []).filter((row) => row.track === "공통" || row.track === track);
  const susiEvaluated = susiTrackRows.map((row) => ({ row, eval: evaluateSusi(gpa, scale, row) }));
  const susiSummary = summarizeTiers(susiEvaluated);
  const susiCampusCount = new Set((data.susi || []).map((r) => r.univId)).size || data.cutoffsMeta?.susiCampusCount || 0;

  const jeongsiTrackRows = (data.jeongsi || []).filter((row) => row.track === "공통" || row.track === track);
  const jeongsiEvaluated = jeongsiTrackRows.map((row) => ({ row, eval: evaluateJeongsi(pct, engGrade, row) }));
  const jeongsiSummary = summarizeTiers(jeongsiEvaluated);
  const jeongsiCampusCount = new Set((data.jeongsi || []).map((r) => r.univId)).size || data.cutoffsMeta?.jeongsiCampusCount || 0;

  const conv = hasGpa ? (scale === "5" ? convert5To9Range(gpa) : convert9To5Range(gpa)) : null;
  const convRangeText = conv ? `${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}` : "내신 미입력";
  const convLabel = scale === "5" ? "9등급 추정 참고 폭 (비공식)" : "5등급 추정 참고 폭 (비공식)";

  return `
    <!-- 비교 정책 및 출처 분리 안내 -->
    <section aria-label="공식 입결 비교 정책 안내">
      <div class="notice-bar notice-info">
        <span>${ICONS.alert}</span>
        <div>
          <strong>공식 입결 탐색 · 과거 지표 참고 원칙</strong><br />
          대학별 환산기준(반영교과·진로선택·수능최저 / 정시 국·수·탐 가중치·영어 환산·가산점)이 확인되지 않은 행은 내 성적과 직접 비교하지 않고 <strong>직접 비교 불가 · 단순 참고</strong>로 원문 지표만 열람해요.
        </div>
      </div>
    </section>

    <!-- 수시 공식 입결 탐색 현황 -->
    <section class="card" aria-label="수시 공식 입결 현황">
      <div class="section-head-between">
        <h2 class="section-title no-margin">수시 공식 입결 현황 (비교 가능 / 단순 참고 구분)</h2>
        <span class="source-caption tabular">${escapeHtml(track)} 기준 · 수록 입결 ${susiTrackRows.length.toLocaleString()}건 · 수시 수록 캠퍼스 ${susiCampusCount}곳</span>
      </div>

      <div class="tier-summary-grid">
        <button type="button" class="tier-tile tier-tile-above" data-action="jump-susi-tier" data-tier="above">
          <span class="tier-badge badge-above">● 과거 기준 위</span>
          <span class="tier-count">${susiSummary.above}건</span>
        </button>
        <button type="button" class="tier-tile tier-tile-near" data-action="jump-susi-tier" data-tier="near">
          <span class="tier-badge badge-near">◆ 과거 기준 근처</span>
          <span class="tier-count">${susiSummary.near}건</span>
        </button>
        <button type="button" class="tier-tile tier-tile-uncomparable" data-action="jump-susi-tier" data-tier="uncomparable">
          <span class="tier-badge badge-uncomparable">○ 직접 비교 불가</span>
          <span class="tier-count">${susiSummary.uncomparable.toLocaleString()}건</span>
        </button>
        <button type="button" class="tier-tile tier-tile-pending" data-action="jump-susi-tier" data-tier="pending">
          <span class="tier-badge badge-pending">– 컷 미공개</span>
          <span class="tier-count">${susiSummary.pending.toLocaleString()}건</span>
        </button>
      </div>
      <p class="source-caption mt-10">
        공시 척도와 대학별 환산공식이 확인된 항목만 색 집계(${susiSummary.comparableTotal}건)에 포함되며, 미확인 항목(${susiSummary.uncomparable.toLocaleString()}건)은 원문 열람용 단순 참고로 분리됩니다.
      </p>
    </section>

    <!-- 핵심 기능 메뉴 -->
    <section aria-label="핵심 기능 메뉴">
      <h2 class="section-title">무엇을 탐색해 볼까요?</h2>
      <div class="menu-grid">
        <button type="button" class="menu-card" data-nav="bottomup">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.target}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">전형·군·학년도별</div>
            <h3 class="menu-title">목표 대학·학과 탐색</h3>
            <p class="menu-desc">가고 싶은 학과의 교과·학종·정시 복수 전형 원문 입결 + 2028 권장과목</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="techtree">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.trendingUp}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">가상 시나리오</div>
            <h3 class="menu-title">성적 변화 시나리오 · 생기부</h3>
            <p class="menu-desc">미검증 시나리오 참고 + 전형별 생기부·2027 학종 서류평가 요소</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="calendar">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.calendar}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">KST 유효기간</div>
            <h3 class="menu-title">학생부 달력 보기</h3>
            <p class="menu-desc">학년별 색깔 겹침 달력 + 공식 확정·예정 일정 24건</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="susi">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.university}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">${(data.susi?.length || data.cutoffsMeta?.susiTotal || 0).toLocaleString()}건</div>
            <h3 class="menu-title">수시 공식 입결 탐색</h3>
            <p class="menu-desc">수시 수록 캠퍼스 ${susiCampusCount}곳 · 연도·지표·지원자격 필터</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="jeongsi">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.exam}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">${(data.jeongsi?.length || data.cutoffsMeta?.jeongsiTotal || 0).toLocaleString()}건</div>
            <h3 class="menu-title">정시 공식 입결 탐색</h3>
            <p class="menu-desc">정시 수록 캠퍼스 ${jeongsiCampusCount}곳 · 원척도·모집군·지표 열람 (직접 비교 가능 ${jeongsiSummary.comparableTotal}건)</p>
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
            <p class="menu-desc">${convLabel} · 9등급 공식 석차·중간석차 산출</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="strategy">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.checklist}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">B/C 참고</div>
            <h3 class="menu-title">입시 전략 참고 체크</h3>
            <p class="menu-desc">현장 기준선(C)·2028 탐구 책자(B) 참고 + 공식 요강 확인 링크</p>
          </div>
        </button>
      </div>
    </section>

    <section>
      <button type="button" class="btn-primary" data-nav="summary">
        ${ICONS.report}
        <span>요약·비교 카드 보기 (담아둔 대학 ${state.savedIds.length}개 · 인쇄/공유/CSV)</span>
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

  return `
    <div class="stack">
      <div class="virtual-mode-bar no-print">
        <span><strong>자유 탐색 모드</strong> — 전국 대학 공식 입결과 과거 지표를 자유롭게 탐색하는 화면이에요.</span>
        <button type="button" class="link-btn" data-action="tree-reset">입시 트리로 돌아가기</button>
      </div>

      <div class="page-header">
        <h1 class="page-title" tabindex="-1">전국 대학 공식 입결 탐색 · 과거 지표 참고</h1>
        <p class="page-subtitle">
          대학 정보 ${(data.universities || []).length}개 캠퍼스(입결 미수록 포함) · 수시 입결 수록 ${susiCampusCount}곳 / 정시 입결 수록 ${jeongsiCampusCount}곳의 과거 공식 지표를 원문 기준으로 열람해요.
        </p>
      </div>

      <section class="input-panel" aria-label="참고용 성적 입력">
        <div class="input-panel-inner">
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
              <div class="segmented" role="group" aria-label="계열 선택">
                <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
                <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
              </div>
            </div>
          </div>

          <div class="input-grid-2">
            <div>
              <label class="field-label" for="home-grade-year">현재 학년 (참고용)</label>
              <select id="home-grade-year" class="select-big" data-action="set-grade-year">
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
                  <input id="home-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="${scale}등급 입력" inputmode="decimal" data-action="input-gpa" />
                  <span class="big-input-unit">등급</span>
                </div>
                <button type="button" class="stepper-btn" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
              </div>
              ${
                !hasGpa
                  ? `<p class="input-reenter-hint">등급제를 전환했어요. ${scale}등급제 내신 점수를 새로 입력해 주세요(이전 체제 숫자를 재사용하지 않아요).</p>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="notice-bar notice-info notice-on-dark">
          <span>${ICONS.alert}</span>
          <span><strong>합격 보장·확률 아님 · 과거 지표 참고용</strong> — 대학별 환산공식과 필수 조건이 확인되지 않은 행은 직접 비교하지 않고 원문 지표만 열람합니다.</span>
        </div>
      </section>

      <div id="home-dynamic-area" class="stack">
        ${renderHomeLiveSection(state, data)}
      </div>
    </div>
  `;
}
