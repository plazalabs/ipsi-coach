import {
  GRADE_5_BANDS,
  GRADE_9_BANDS,
  COHORT_SCALE_GUIDE,
  ESTIMATE_MODEL_INFO,
  convert5To9Range,
  convert9To5Range,
  rankToGrades,
} from "../core/converter.js";
import { GLOSSARY } from "../core/glossary.js";
import { clampPctClass } from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

export function renderConverterResultSection(state) {
  const { conv } = state;
  const mode = conv.mode; // "rank" | "5to9" | "9to5"

  let pinPct = 15;
  let resultHtml = "";

  if (mode === "rank") {
    const res = rankToGrades(conv.rank, conv.total, {
      tieCount: conv.tieCount || 1,
      unrecorded: Boolean(conv.unrecorded),
    });

    if (res && res.status === "unrecorded") {
      resultHtml = `
        <div class="conv-result-hero">
          <span class="tier-badge badge-pending">석차 미기재 과목</span>
          <div class="conv-big-range">석차등급 미산출</div>
          <p class="source-caption mt-8">${escapeHtml(res.reason)}</p>
        </div>
      `;
    } else if (res && res.status === "calculated") {
      pinPct = res.topPct;
      resultHtml = `
        <div class="conv-result-hero">
          <span class="tier-badge badge-above">공식 9등급 산출 (교육부 누적 인원 반올림 · 중간석차)</span>
          <div class="source-caption mt-8">
            수강자 ${res.totalStudents}명 중 ${res.rank}등${res.tieCount > 1 ? ` (동석차 ${res.tieCount}명 → 중간석차 ${res.medianRank}등)` : " (동점 없음)"} · 상위 ${res.topPct}%
          </div>
          <div class="conv-big-range">9등급제 공식: ${res.grade9}등급</div>
          <div class="conv-rule-detail">${escapeHtml(res.grade9Rule)}</div>
          ${res.smallClassNote ? `<div class="notice-bar notice-warn mt-10"><span>${escapeHtml(res.smallClassNote)}</span></div>` : ""}
        </div>

        <section class="card" aria-label="5등급제 참고 추정 안내">
          <div class="section-head-between">
            <h3 class="section-title no-margin">5등급제 누적비율 참고 구간 (공식 확정 산출 아님)</h3>
            <span class="tier-badge badge-uncomparable">세부 기재요령 미확인</span>
          </div>
          <p class="mt-8 no-margin"><strong>${escapeHtml(res.grade5Estimate.label)}</strong></p>
          <p class="source-caption mt-8">${escapeHtml(res.grade5Estimate.policyNote)}</p>
        </section>

        <details class="card">
          <summary class="details-summary-btn">수강자 ${res.totalStudents}명 기준 교육부 9등급 누적 인원표 보기</summary>
          <div class="data-table-wrap mt-10">
            <table class="data-table">
              <thead>
                <tr>
                  <th>9등급</th>
                  <th>누적 비율</th>
                  <th>원 계산 (명)</th>
                  <th>반올림 누적 인원</th>
                </tr>
              </thead>
              <tbody>
                ${res.cutoffHeadcounts9
                  .map(
                    (c) => `
                  <tr class="${c.grade === res.grade9 ? "is-highlighted-row" : ""}">
                    <td><strong>${c.grade}등급</strong></td>
                    <td class="tabular">${c.cumPct}%</td>
                    <td class="tabular">${c.rawCount}</td>
                    <td class="tabular"><strong>${c.cumCount}명</strong></td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </details>
      `;
    } else {
      resultHtml = `
        <div class="notice-bar notice-warn">
          <span>등수·동석차 인원·수강자 수는 1 이상의 정수여야 하며, (등수 + 동석차 인원 - 1)이 수강자 수 이하로 입력해 주세요.</span>
        </div>
      `;
    }
  } else if (mode === "5to9") {
    const res = convert5To9Range(conv.val5);
    pinPct = res.pctMid;
    resultHtml = `
      <div class="conv-result-hero">
        <div class="conv-badge-row">
          <span class="tier-badge badge-below_near">${escapeHtml(res.officialNotice)}</span>
          <span class="elig-pill">모델 ${escapeHtml(res.modelVersion)}</span>
          <span class="elig-pill">입력 척도: ${escapeHtml(res.inputScale)}</span>
        </div>
        <div class="source-caption mt-8">분포 가정 추정 — 5등급제 평균 ${res.inputGrade5.toFixed(2)}등급 참고 폭</div>
        <div class="conv-big-range">${res.low.toFixed(2)} ~ ${res.high.toFixed(2)} 등급 (추정)</div>
        <div class="conv-rule-detail">추정 석차 상위 ${res.pctLow}% ~ ${res.pctHigh}% (중앙 약 ${res.mid.toFixed(2)}등급 · 통계적 확률구간 아님)</div>
        <p class="source-caption mt-8">${escapeHtml(res.limitations)}</p>
      </div>
      <button type="button" class="btn-primary no-print" data-action="apply-conv-to-susi" data-scale="5" data-gpa="${res.inputGrade5.toFixed(2)}">
        ${ICONS.university}
        <span>5등급 ${res.inputGrade5.toFixed(2)}등급으로 수시 공식 입결 탐색하기</span>
      </button>
    `;
  } else {
    const res = convert9To5Range(conv.val9);
    pinPct = res.pctMid;
    resultHtml = `
      <div class="conv-result-hero">
        <div class="conv-badge-row">
          <span class="tier-badge badge-below_near">${escapeHtml(res.officialNotice)}</span>
          <span class="elig-pill">모델 ${escapeHtml(res.modelVersion)}</span>
          <span class="elig-pill">입력 척도: ${escapeHtml(res.inputScale)}</span>
        </div>
        <div class="source-caption mt-8">분포 가정 추정 — 9등급제 평균 ${res.inputGrade9.toFixed(2)}등급 참고 폭</div>
        <div class="conv-big-range">${res.low.toFixed(2)} ~ ${res.high.toFixed(2)} 등급 (추정)</div>
        <div class="conv-rule-detail">추정 석차 상위 ${res.pctLow}% ~ ${res.pctHigh}% (중앙 약 ${res.mid.toFixed(2)}등급 · 통계적 확률구간 아님)</div>
        <p class="source-caption mt-8">${escapeHtml(res.limitations)}</p>
      </div>
      <button type="button" class="btn-primary no-print" data-action="apply-conv-to-susi" data-scale="9" data-gpa="${res.inputGrade9.toFixed(2)}">
        ${ICONS.university}
        <span>9등급 ${res.inputGrade9.toFixed(2)}등급으로 수시 공식 입결 탐색하기</span>
      </button>
    `;
  }

  return `
    ${resultHtml}

    <section class="ruler-box" aria-label="석차 백분위 이중 눈금자">
      <h2 class="section-title no-margin">0% ~ 100% 석차 백분위 비교 눈금자</h2>

      <div class="ruler-pin-overlay">
        <span class="ruler-pin-tag left-pct-${clampPctClass(Math.max(12, Math.min(88, pinPct)))}">▼ 위치 (상위 ${pinPct.toFixed(1)}%)</span>
      </div>

      <div>
        <div class="ruler-row-label">5등급제 교육부 확정 누적 비율 (1등급 10% · 2등급 34% · 3등급 66% · 4등급 90% · 5등급 100%)</div>
        <div class="ruler-bar" aria-label="5등급제 누적 비율 막대">
          ${GRADE_5_BANDS.map(
            (b, idx) =>
              `<div class="ruler-seg w-pct-${b.width} ruler-5-${idx}" title="${b.grade}등급 (${b.start}~${b.end}%)">${b.grade}등급</div>`
          ).join("")}
        </div>
      </div>

      <div>
        <div class="ruler-row-label">9등급제 교육부 누적 비율 (1등급 4% · 2등급 11% · 3등급 23% · 4등급 40% · 5등급 60%...)</div>
        <div class="ruler-bar" aria-label="9등급제 누적 비율 막대">
          ${GRADE_9_BANDS.map(
            (b, idx) =>
              `<div class="ruler-seg w-pct-${b.width} ruler-9-${idx}" title="${b.grade}등급 (${b.start}~${b.end}%)">${b.width >= 7 ? b.grade : ""}</div>`
          ).join("")}
        </div>
        <div class="ruler-legend-grid" aria-label="9등급제 상세 누적 비율">
          ${GRADE_9_BANDS.map(
            (b, idx) =>
              `<span class="ruler-legend-pill ruler-9-${idx}">${b.grade}등급: ~${b.end}%</span>`
          ).join("")}
        </div>
      </div>

      <p class="source-caption no-margin">
        공식 출처: 교육부 학교생활기록부 9등급제 산출 기준 및 2028 대입제도 개편 확정안(누적비율 A). 평균 내신 5↔9 변환은 공식 환산이 아닌 앱 추정 모델(${escapeHtml(ESTIMATE_MODEL_INFO.version)})이며, 5등급제 세부 동점·반올림 산출 규정은 적용 학년의 최신 고등학교 기재요령을 확인해야 합니다.
      </p>
    </section>
  `;
}

export function renderConverterView(state) {
  const { conv } = state;
  const mode = conv.mode;

  return `
    <div class="stack">
      <div class="page-header">
        <h1 class="page-title" tabindex="-1">공식 석차등급 계산 &amp; 5↔9 평균 등급 추정</h1>
        <p class="page-subtitle">교육부 9등급 공식 석차·동점자 계산과 분포 가정 기반 평균 추정(비공식)을 명확히 분리해 제공해요.</p>
      </div>

      <div class="concept-box">
        <strong>적용 학년 코호트 안내</strong> — ${escapeHtml(COHORT_SCALE_GUIDE)}<br />
        <strong>석차 · 중간석차</strong> — ${escapeHtml(GLOSSARY.rankPercentile.plain)}
      </div>

      <section class="card no-print">
        <span class="field-label-dark">모드 선택 (공식 석차 계산 vs 비공식 평균 추정 분리)</span>
        <div class="segmented segmented-light segmented-3" role="group" aria-label="계산 모드 선택">
          <button type="button" class="seg-btn ${mode === "rank" ? "is-active" : ""}" data-action="conv-mode" data-val="rank" aria-pressed="${mode === "rank"}">공식 석차 계산 (9등급)</button>
          <button type="button" class="seg-btn ${mode === "5to9" ? "is-active" : ""}" data-action="conv-mode" data-val="5to9" aria-pressed="${mode === "5to9"}">5→9 평균 추정 (비공식)</button>
          <button type="button" class="seg-btn ${mode === "9to5" ? "is-active" : ""}" data-action="conv-mode" data-val="9to5" aria-pressed="${mode === "9to5"}">9→5 평균 추정 (비공식)</button>
        </div>

        <div class="mt-16">
          ${
            mode === "rank"
              ? `
                <div class="inline-controls">
                  <div>
                    <label class="field-label-dark" for="conv-rank">내 석차 (등수)</label>
                    <input id="conv-rank" type="number" min="1" max="5000" value="${conv.rank}" inputmode="numeric" class="select-light input-lg-num" data-action="conv-rank" ${conv.unrecorded ? "disabled" : ""} />
                  </div>
                  <div>
                    <label class="field-label-dark" for="conv-tie">동석차 인원수 (동점 없으면 1)</label>
                    <input id="conv-tie" type="number" min="1" max="5000" value="${conv.tieCount || 1}" inputmode="numeric" class="select-light input-lg-num" data-action="conv-tie" ${conv.unrecorded ? "disabled" : ""} />
                  </div>
                  <div>
                    <label class="field-label-dark" for="conv-total">과목 수강자 수</label>
                    <input id="conv-total" type="number" min="1" max="5000" value="${conv.total}" inputmode="numeric" class="select-light input-lg-num" data-action="conv-total" ${conv.unrecorded ? "disabled" : ""} />
                  </div>
                </div>
                <label class="checkbox-row mt-12">
                  <input type="checkbox" data-action="conv-unrecorded" ${conv.unrecorded ? "checked" : ""} />
                  <span>석차등급 미기재 과목이에요 (진로선택·체육·예술·소인수 등)</span>
                </label>
              `
              : mode === "5to9"
                ? `
                  <label class="field-label-dark" for="conv-val5">5등급제 평균 내신 입력 (1.00 ~ 5.00 · 공식 환산 아님)</label>
                  <div class="big-number-row">
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="-0.1" aria-label="5등급 내신 0.1 올리기">−</button>
                    <div class="big-input-wrap big-input-wrap-bordered">
                      <input id="conv-val5" class="big-number-input" type="number" step="0.05" min="1.00" max="5.00" value="${conv.val5.toFixed(2)}" inputmode="decimal" data-action="conv-input-5" />
                      <span class="big-input-unit">등급</span>
                    </div>
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="0.1" aria-label="5등급 내신 0.1 내리기">+</button>
                  </div>
                `
                : `
                  <label class="field-label-dark" for="conv-val9">9등급제 평균 내신 입력 (1.00 ~ 9.00 · 공식 환산 아님)</label>
                  <div class="big-number-row">
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="-0.1" aria-label="9등급 내신 0.1 올리기">−</button>
                    <div class="big-input-wrap big-input-wrap-bordered">
                      <input id="conv-val9" class="big-number-input" type="number" step="0.05" min="1.00" max="9.00" value="${conv.val9.toFixed(2)}" inputmode="decimal" data-action="conv-input-9" />
                      <span class="big-input-unit">등급</span>
                    </div>
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="0.1" aria-label="9등급 내신 0.1 내리기">+</button>
                  </div>
                `
          }
        </div>
      </section>

      <div id="converter-dynamic-area" class="stack">
        ${renderConverterResultSection(state)}
      </div>
    </div>
  `;
}
