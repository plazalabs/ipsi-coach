import { evaluateStrategy } from "../core/strategy.js";
import { GLOSSARY } from "../core/glossary.js";
import { escapeHtml } from "../icons.js";

export function renderStrategyView(state, data) {
  const profile = {
    scale: state.scale,
    gpa: state.gpa,
    gradeYear: state.gradeYear,
    track: state.track,
    targetZone: state.strategy.targetZone,
    mockBetterThanGpa: state.strategy.mockBetterThanGpa,
    jeongsiRoute: state.strategy.jeongsiRoute,
    scienceTrackHierarchyOk: state.strategy.scienceTrackHierarchyOk,
    careerElectivesCount: state.strategy.careerElectivesCount,
    tookGeometryAndCalc2: state.strategy.tookGeometryAndCalc2,
    selectedSeoulInquiryUnivs: state.strategy.selectedSeoulInquiryUnivs,
  };

  const result = evaluateStrategy(profile, data.inquiry2028);

  return `
    <div class="stack">
      <div class="page-header">
        <h1 class="page-title">입시 전략 진단 (결정 4개)</h1>
        <p class="page-subtitle">지금 시기에 수시·정시·과목 선택·세특을 어떻게 챙겨야 하는지 체크해 보세요.</p>
      </div>

      <div class="notice-bar notice-info">
        <div>
          <strong>참고 안내 (신뢰등급 구분)</strong><br />
          ${escapeHtml(GLOSSARY.confidenceGrade.plain)}<br />
          아래 전략 기준선은 <strong>대치동 설명회 현장 공통 정리(신뢰등급 C)</strong>와 <strong>2028 탐구 책자 전사(신뢰등급 B · 미검증)</strong>를 바탕으로 해요. 지방대·일반고 학생은 목표 대학군과 학교 내신 수준에 맞게 유연하게 활용하세요.
        </div>
      </div>

      <!-- 체크리스트 입력 카드 -->
      <section class="card no-print" aria-label="전략 진단 체크리스트">
        <h2 class="section-title">1. 우리 아이 상황 체크하기</h2>

        <div class="check-row">
          <div>
            <strong>목표 대학 지역권</strong>
            <div class="source-caption">지방대·거점국립대 중심인지, 수도권·인서울 주요권 중심인지 골라 주세요.</div>
          </div>
          <div class="segmented segmented-light check-control-wide" role="group" aria-label="목표 대학 지역권 선택">
            <button type="button" class="seg-btn ${state.strategy.targetZone === "지방·전국" ? "is-active" : ""}" data-action="strat-set" data-key="targetZone" data-val="지방·전국" aria-pressed="${state.strategy.targetZone === "지방·전국"}">지방·전국</button>
            <button type="button" class="seg-btn ${state.strategy.targetZone === "수도권·인서울" ? "is-active" : ""}" data-action="strat-set" data-key="targetZone" data-val="수도권·인서울" aria-pressed="${state.strategy.targetZone === "수도권·인서울"}">수도권</button>
          </div>
        </div>

        <div class="check-row">
          <div>
            <strong>모의고사가 내신보다 더 잘 나오나요? (결정 1)</strong>
            <div class="source-caption">${escapeHtml(GLOSSARY.mockExam.plain)}</div>
          </div>
          <button type="button" class="toggle-switch ${state.strategy.mockBetterThanGpa ? "is-on" : ""}" data-action="strat-toggle" data-key="mockBetterThanGpa" aria-pressed="${state.strategy.mockBetterThanGpa}">
            ${state.strategy.mockBetterThanGpa ? "예 (우위)" : "아니오"}
          </button>
        </div>

        <div class="check-row check-row-stacked">
          <div>
            <strong>정시(수능) 지원 가능성 상태 (결정 2 &amp; 2028 탐구 전략)</strong>
            <div class="source-caption">정시를 조금이라도 열어두는지, 수시만 노리는지 선택하세요.</div>
          </div>
          <div class="segmented segmented-light segmented-3" role="group" aria-label="정시 지원 가능성 선택">
            <button type="button" class="seg-btn ${state.strategy.jeongsiRoute === "susi_only" ? "is-active" : ""}" data-action="strat-set" data-key="jeongsiRoute" data-val="susi_only" aria-pressed="${state.strategy.jeongsiRoute === "susi_only"}">수시만 집중</button>
            <button type="button" class="seg-btn ${state.strategy.jeongsiRoute === "keep_open" ? "is-active" : ""}" data-action="strat-set" data-key="jeongsiRoute" data-val="keep_open" aria-pressed="${state.strategy.jeongsiRoute === "keep_open"}">정시 열어둠</button>
            <button type="button" class="seg-btn ${state.strategy.jeongsiRoute === "jeongsi_fixed" ? "is-active" : ""}" data-action="strat-set" data-key="jeongsiRoute" data-val="jeongsi_fixed" aria-pressed="${state.strategy.jeongsiRoute === "jeongsi_fixed"}">정시 확정</button>
          </div>
        </div>

        ${
          state.track === "이과"
            ? `
          <div class="check-row">
            <div>
              <strong>이과 과학 위계 (물화 / 화생 / 물화생)를 지켜서 듣나요? (결정 3)</strong>
              <div class="source-caption">${escapeHtml(GLOSSARY.subjectHierarchy.plain)}</div>
            </div>
            <button type="button" class="toggle-switch ${state.strategy.scienceTrackHierarchyOk ? "is-on" : ""}" data-action="strat-toggle" data-key="scienceTrackHierarchyOk" aria-pressed="${state.strategy.scienceTrackHierarchyOk}">
              ${state.strategy.scienceTrackHierarchyOk ? "지키고 있음" : "미충족"}
            </button>
          </div>

          <div class="check-row">
            <div>
              <strong>기하 · 미적분Ⅱ 수강(또는 예정) 여부 (결정 3)</strong>
              <div class="source-caption">이과 전공 지원 시 거의 필수로 보는 심화 수학 과목이에요.</div>
            </div>
            <button type="button" class="toggle-switch ${state.strategy.tookGeometryAndCalc2 ? "is-on" : ""}" data-action="strat-toggle" data-key="tookGeometryAndCalc2" aria-pressed="${state.strategy.tookGeometryAndCalc2}">
              ${state.strategy.tookGeometryAndCalc2 ? "수강/예정" : "미수강"}
            </button>
          </div>

          <div class="check-row">
            <div>
              <label for="strat-career-select"><strong>이과 진로선택과목 개수 (최소 3개, 가능하면 4개 권장)</strong></label>
              <div class="source-caption">${escapeHtml(GLOSSARY.careerElective.plain)}</div>
            </div>
            <select id="strat-career-select" class="select-light" style="max-width:140px;" data-action="strat-career-count">
              ${[0, 1, 2, 3, 4]
                .map((n) => `<option value="${n}" ${state.strategy.careerElectivesCount === n ? "selected" : ""}>${n}개</option>`)
                .join("")}
            </select>
          </div>
        `
            : `<div class="source-caption" style="padding-top:12px;">현재 <strong>문과</strong>로 설정되어 있어 이과 과목 위계 체크는 자동으로 통과 처리돼요. (상단 메인에서 문·이과 변경 가능)</div>`
        }
      </section>

      <!-- 쉬운 용어 풀이 (세특·수행평가·임계선) -->
      <div class="concept-box">
        <strong>내신 1.5 임계선</strong> — ${escapeHtml(GLOSSARY.threshold15.plain)}<br />
        <strong>세특 · 수행평가</strong> — ${escapeHtml(GLOSSARY.seteuk.plain)} ${escapeHtml(GLOSSARY.performanceEval.plain)}
      </div>

      <!-- 실시간 진단 결과 카드 5개 -->
      <section class="stack" aria-label="전략 진단 결과">
        <h2 class="section-title" style="margin:0;">2. 지금 바로 확인할 전략 진단 결과</h2>
        ${result.decisions
          .map(
            (d) => `
          <article class="decision-card decision-${d.status}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="color:var(--primary); font-size:1.05rem;">${escapeHtml(d.title)}</strong>
              <span class="decision-meta">${escapeHtml(d.badgeText)}</span>
            </div>
            <div style="font-size:1.125rem; font-weight:800; color:var(--on-surface);">${escapeHtml(d.headline)}</div>
            <p style="margin:0; font-size:var(--text-sm); color:var(--on-surface);">${escapeHtml(d.body)}</p>
          </article>`
          )
          .join("")}
      </section>

      <!-- 2028 통합사회·통합과학 서울 14개교 참고 표 (신뢰등급 B · 미검증) -->
      <section class="card" aria-label="2028 탐구 반영 참고표">
        <h2 class="section-title">2028 수능 탐구(통사·통과) 반영 참고표 (서울 14개교)</h2>
        <div class="concept-box" style="margin-bottom:14px;">
          <strong>통합사회·통합과학 (통사·통과)</strong> — ${escapeHtml(GLOSSARY.integratedInquiry.plain)}<br />
          <span class="source-caption">출처: ${escapeHtml(data.inquiry2028.source)} · <strong>[신뢰등급 B · 미검증]</strong> ${escapeHtml(data.inquiry2028.caveat)}</span>
        </div>

        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>대학</th>
                <th>2028 정시 탐구 반영</th>
                <th>정시 예외</th>
                <th>2028 수시 최저 탐구</th>
              </tr>
            </thead>
            <tbody>
              ${data.inquiry2028.universities
                .map(
                  (u) => `
                <tr>
                  <td><strong>${escapeHtml(u.name)}</strong></td>
                  <td>${u.jeongsi_inquiry === "both" ? "통사·통과 모두 반영" : "<strong>한 과목만 반영</strong>"}</td>
                  <td>${u.jeongsi_note ? escapeHtml(u.jeongsi_note) : "-"}</td>
                  <td>${
                    u.susi_min_inquiry === "both_possible"
                      ? "모두 반영 가능"
                      : u.susi_min_inquiry === "one_only"
                        ? "한 과목만 가능"
                        : "없음 (요강 확인 필요)"
                  }</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
        <p class="source-caption" style="margin:10px 0 0;">
          전수 검증: 정시 모두 반영 ${result.inquiryCountCheck.actual.jeongsi_both}개 / 1과목 ${result.inquiryCountCheck.actual.jeongsi_one}개 · 수시 최저 모두 가능 ${result.inquiryCountCheck.actual.susi_both_possible}개 / 1과목 ${result.inquiryCountCheck.actual.susi_one_only}개 / 없음 ${result.inquiryCountCheck.actual.susi_none}개
        </p>
      </section>
    </div>
  `;
}
