import { convert5To9Range, convert9To5Range } from "../core/converter.js";
import { evaluateSusi, evaluateJeongsi, summarizeTiers } from "../core/evaluator.js";
import { ICONS, escapeHtml } from "../icons.js";

export function renderHomeLiveSection(state, data) {
  const { scale, track, gpa, pct, engGrade } = state;

  // 현재 내신으로 수시 가능 대학 분포 즉시 계산
  const susiEvaluated = data.susi
    .filter((row) => row.track === "공통" || row.track === track)
    .map((row) => ({ row, eval: evaluateSusi(gpa, scale, row) }));
  const susiSummary = summarizeTiers(susiEvaluated);
  const susiPossible = susiSummary.safe + susiSummary.appropriate + susiSummary.bold;

  // 현재 백분위로 정시 가능 대학 분포 즉시 계산
  const jeongsiEvaluated = data.jeongsi
    .filter((row) => row.track === "공통" || row.track === track)
    .map((row) => ({ row, eval: evaluateJeongsi(pct, engGrade, row) }));
  const jeongsiSummary = summarizeTiers(jeongsiEvaluated);
  const jeongsiPossible = jeongsiSummary.safe + jeongsiSummary.appropriate + jeongsiSummary.bold;

  // 9↔5 환산 요약
  const conv = scale === "5" ? convert5To9Range(gpa) : convert9To5Range(gpa);
  const convRangeText = `${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}`;
  const convLabel = scale === "5" ? "9등급 추정 구간" : "5등급 추정 구간";
  const grade5Equiv = scale === "5" ? gpa : conv.mid;
  const isOver15 = grade5Equiv > 1.5;

  return `
    <!-- 1.5 임계선 안내 배너 -->
    <section aria-label="내신 기준선 안내">
      ${
        isOver15
          ? `<div class="notice-bar notice-warn">
              <span>${ICONS.alert}</span>
              <div>
                <strong>5등급 환산 ${grade5Equiv.toFixed(2)}등급 — 지방·거점국립대 수시 적극 확인</strong><br />
                대치 설명회 기준선(신뢰등급 C)상 5등급 1.5를 넘으면 수도권 주요대 수시는 좁아지지만, <strong>지방 거점국립대·지방 주요대는 2~4등급대 수시 기회가 넓어요.</strong> 아래 수시 가능 대학에서 지역별로 바로 확인해 보세요.
              </div>
            </div>`
          : `<div class="notice-bar notice-safe">
              <span>${ICONS.alert}</span>
              <div>
                <strong>5등급 환산 ${grade5Equiv.toFixed(2)}등급 — 내신 1.5 기준선 이내 (우수)</strong><br />
                전국 주요 대학과 거점국립대 수시 교과·학종 모두 유리한 성적이에요. 내신을 끝까지 지키는 전략이 좋아요.
              </div>
            </div>`
      }
    </section>

    <!-- 실시간 4색 지원선 분포 요약 -->
    <section class="card" aria-label="수시 지원선 색깔별 분포">
      <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <h2 class="section-title" style="margin:0;">수시 합격선 색깔 분포</h2>
        <span class="source-caption tabular">${escapeHtml(track)} · ${scale}등급제 ${gpa.toFixed(2)}등급 · 작년 공식 입결 기준</span>
      </div>

      <div class="tier-summary-grid">
        <button type="button" class="tier-tile tier-tile-safe" data-action="jump-susi-tier" data-tier="safe">
          <span class="tier-badge badge-safe">● 안정·교과상위</span>
          <span class="tier-count">${susiSummary.safe}곳</span>
        </button>
        <button type="button" class="tier-tile tier-tile-appropriate" data-action="jump-susi-tier" data-tier="appropriate">
          <span class="tier-badge badge-appropriate">◆ 적정</span>
          <span class="tier-count">${susiSummary.appropriate}곳</span>
        </button>
        <button type="button" class="tier-tile tier-tile-bold" data-action="jump-susi-tier" data-tier="bold">
          <span class="tier-badge badge-bold">▲ 소신</span>
          <span class="tier-count">${susiSummary.bold}곳</span>
        </button>
        <button type="button" class="tier-tile tier-tile-reach" data-action="jump-susi-tier" data-tier="reach">
          <span class="tier-badge badge-reach">★ 상향</span>
          <span class="tier-count">${susiSummary.reach}곳</span>
        </button>
      </div>
      <p class="source-caption" style="margin: 10px 0 0;">
        초록 = 여유 구간(교과는 안정, <strong>학종은 안정 단정 불가·교과선 상위</strong>) · 파랑 = 적정 · 주황 = 소신(약간 도전) · 빨강 = 상향(많이 도전). 칸을 누르면 바로 목록으로 이동해요.
      </p>
    </section>

    <!-- 4개 큰 메뉴 카드 (한 화면 한 가지) -->
    <section aria-label="핵심 기능 메뉴">
      <h2 class="section-title">무엇을 확인해 볼까요?</h2>
      <div class="menu-grid">
        <button type="button" class="menu-card" data-nav="bottomup">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.target}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">전형별 역산</div>
            <h3 class="menu-title">목표 대학·학과 역산</h3>
            <p class="menu-desc">가고 싶은 학과의 교과·학종·정시 필요 성적 + 2028 권장과목</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="techtree">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.trendingUp}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">단계 노드</div>
            <h3 class="menu-title">성적 올리기 테크트리</h3>
            <p class="menu-desc">국·수·영 등급·수능 문제 수 상향 시 열리는 대학 라인 + 생기부 가이드</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="calendar">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.calendar}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">고1·고2·고3</div>
            <h3 class="menu-title">학생부 달력 보기</h3>
            <p class="menu-desc">학년별 색깔 겹침 달력 + 모의고사·내신·수시·수능·정시 공통 띠</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="susi">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.university}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">${susiPossible}개 학과</div>
            <h3 class="menu-title">수시 가능 대학 보기</h3>
            <p class="menu-desc">내 내신으로 갈 수 있는 전국 대학·학과 (지역 필터·색깔 판정)</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="jeongsi">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.exam}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">${jeongsiPossible}개 학과</div>
            <h3 class="menu-title">정시 가능 대학 보기</h3>
            <p class="menu-desc">수능·모고 백분위 ${pct.toFixed(0)}% 기준 전국 대학·학과</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="converter">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.swap}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric menu-metric-blue">${convRangeText}</div>
            <h3 class="menu-title">9등급 ↔ 5등급 환산기</h3>
            <p class="menu-desc">${convLabel} · 석차 백분위 눈금자 비교</p>
          </div>
        </button>

        <button type="button" class="menu-card" data-nav="strategy">
          <div class="menu-card-top">
            <span class="menu-icon-box">${ICONS.checklist}</span>
            ${ICONS.chevronRight}
          </div>
          <div>
            <div class="menu-metric">결정 4개</div>
            <h3 class="menu-title">입시 전략 진단</h3>
            <p class="menu-desc">1.5 기준선 · 정시 결정 시점 · 이과 과목 위계 · 세특 운영</p>
          </div>
        </button>
      </div>
    </section>

    <!-- 하단 상담 요약 카드 CTA -->
    <section>
      <button type="button" class="btn-primary" data-nav="summary">
        ${ICONS.report}
        <span>상담 요약 카드 보기 (담아둔 대학 ${state.savedIds.length}개 · 인쇄/공유)</span>
      </button>
    </section>
  `;
}

export function renderHomeView(state, data) {
  const { scale, gradeYear, track, gpa } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;

  return `
    <div class="stack">
      <div class="virtual-mode-bar no-print">
        <span><strong>가상 탐색 모드</strong> — 수시·정시·환산기·전략 진단을 자유롭게 둘러보는 화면이에요.</span>
        <button type="button" class="link-btn" data-action="tree-reset">입시 트리로 돌아가기</button>
      </div>

      <div class="page-header">
        <h1 class="page-title">내 성적으로 갈 수 있는 전국 대학, 색깔로 바로 확인해요</h1>
        <p class="page-subtitle">지방대·거점국립대 포함 전국 ${data.universities.length}개 대학 캠퍼스의 공식 입시결과를 쉬운 말로 보여드려요.</p>
      </div>

      <!-- 상단 네이비 성적 입력 패널 (Stitch 시안 계승) -->
      <section class="input-panel" aria-label="학생 기본 성적 입력">
        <div class="input-panel-inner">
          <div class="input-grid-2">
            <div>
              <span class="field-label">내신 체제 (고1·고2는 5등급, 고3은 9등급)</span>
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
              <label class="field-label" for="home-grade-year">현재 학년</label>
              <select id="home-grade-year" class="select-big" data-action="set-grade-year">
                ${["중3", "고1", "고2-1", "고2-여름", "고2-2", "고3"]
                  .map(
                    (g) =>
                      `<option value="${g}" ${gradeYear === g ? "selected" : ""}>${g}${
                        g === "고2-2" ? " (2028 대입 첫 세대)" : ""
                      }</option>`
                  )
                  .join("")}
              </select>
            </div>

            <div>
              <label class="field-label" for="home-gpa-input">평균 내신 입력 (${scale}등급제, 1.00~${maxGpa.toFixed(2)})</label>
              <div class="big-number-row">
                <button type="button" class="stepper-btn" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
                <div class="big-input-wrap">
                  <input id="home-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${gpa.toFixed(2)}" inputmode="decimal" data-action="input-gpa" />
                  <span class="big-input-unit">등급</span>
                </div>
                <button type="button" class="stepper-btn" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
              </div>
            </div>
          </div>
        </div>

        <div class="notice-bar notice-info" style="background: rgba(255,255,255,0.1); border-color: rgba(217,226,255,0.28); color: #ffffff;">
          <span>${ICONS.alert}</span>
          <span><strong>합격 보장 아님 · 작년 기준 참고용</strong> — 위 숫자를 바꾸면 전국 ${data.universities.length}개 대학 캠퍼스(지방대 포함)의 수시·정시 합격선 판정이 바로 바뀝니다.</span>
        </div>
      </section>

      <div id="home-dynamic-area" class="stack">
        ${renderHomeLiveSection(state, data)}
      </div>
    </div>
  `;
}
