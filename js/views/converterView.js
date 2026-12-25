import {
  GRADE_5_BANDS,
  GRADE_9_BANDS,
  convert5To9Range,
  convert9To5Range,
  rankToGrades,
} from "../core/converter.js";
import { GLOSSARY } from "../core/glossary.js";
import { ICONS, escapeHtml } from "../icons.js";

const BAND_COLORS_5 = ["#E6F9EC", "#DCE9FF", "#FFF1E0", "#FFE8E8", "#F1F2F7"];
const BAND_COLORS_9 = ["#D4F5DF", "#E6F9EC", "#DCE9FF", "#E8EFFF", "#F2F5FF", "#FFF1E0", "#FFE4C7", "#FFE8E8", "#FFD5D5"];

export function renderConverterResultSection(state) {
  const { conv } = state;
  const mode = conv.mode;

  let pinPct = 15;
  let resultHtml = "";

  if (mode === "5to9") {
    const res = convert5To9Range(conv.val5);
    pinPct = res.pctMid;
    resultHtml = `
      <div class="conv-result-hero">
        <div class="source-caption">5등급제 ${res.inputGrade5.toFixed(2)}등급은 예전 9등급제로 바꾸면</div>
        <div class="conv-big-range">${res.low.toFixed(2)} ~ ${res.high.toFixed(2)} 등급</div>
        <div style="font-weight:700; color:var(--primary);">추정 석차 상위 ${res.pctLow}% ~ ${res.pctHigh}% (중간 약 ${res.mid.toFixed(2)}등급)</div>
        <p class="source-caption" style="margin:4px 0 0;">${escapeHtml(res.note)}</p>
      </div>
      <button type="button" class="btn-primary no-print" data-action="apply-conv-to-susi" data-scale="5" data-gpa="${res.inputGrade5.toFixed(2)}">
        ${ICONS.university}
        <span>5등급 ${res.inputGrade5.toFixed(2)}등급으로 수시 가능 대학 바로 보기</span>
      </button>
    `;
  } else if (mode === "9to5") {
    const res = convert9To5Range(conv.val9);
    pinPct = res.pctMid;
    resultHtml = `
      <div class="conv-result-hero">
        <div class="source-caption">9등급제 ${res.inputGrade9.toFixed(2)}등급은 새 5등급제로 바꾸면</div>
        <div class="conv-big-range">${res.low.toFixed(2)} ~ ${res.high.toFixed(2)} 등급</div>
        <div style="font-weight:700; color:var(--primary);">추정 석차 상위 ${res.pctLow}% ~ ${res.pctHigh}% (중간 약 ${res.mid.toFixed(2)}등급)</div>
        <p class="source-caption" style="margin:4px 0 0;">${escapeHtml(res.note)}</p>
      </div>
      <button type="button" class="btn-primary no-print" data-action="apply-conv-to-susi" data-scale="9" data-gpa="${res.inputGrade9.toFixed(2)}">
        ${ICONS.university}
        <span>9등급 ${res.inputGrade9.toFixed(2)}등급으로 수시 가능 대학 바로 보기</span>
      </button>
    `;
  } else {
    const res = rankToGrades(conv.rank, conv.total);
    if (res) {
      pinPct = res.topPct;
      resultHtml = `
        <div class="conv-result-hero">
          <div class="source-caption">${res.totalStudents}명 중 ${res.rank}등 = 상위 ${res.topPct}%</div>
          <div class="conv-big-range">5등급제 ${res.grade5}등급 / 9등급제 ${res.grade9}등급</div>
          <div style="font-weight:700; color:var(--primary);">단일 과목 석차 기준 확정 구간 (교육부 공식 비율)</div>
        </div>
      `;
    } else {
      resultHtml = `
        <div class="notice-bar notice-warn">
          <span>등수는 1 이상의 정수이고, 과목 전체 학생 수 이하로 입력해 주세요.</span>
        </div>
      `;
    }
  }

  return `
    <!-- 환산 결과 -->
    ${resultHtml}

    <!-- 0%~100% 이중 눈금자 시각화 -->
    <section class="ruler-box" aria-label="석차 백분위 이중 눈금자">
      <h2 class="section-title" style="margin:0;">0% ~ 100% 석차 백분위 비교 눈금자</h2>

      <div class="ruler-pin-overlay">
        <span class="ruler-pin-tag" style="left: ${Math.max(12, Math.min(88, pinPct))}%;">▼ 내 위치 (상위 ${pinPct.toFixed(1)}%)</span>
      </div>

      <div>
        <div class="ruler-row-label">5등급제 구간 (1등급 10% · 2등급 34% · 3등급 66% · 4등급 90% · 5등급 100%)</div>
        <div class="ruler-bar" aria-label="5등급제 누적 비율 막대">
          ${GRADE_5_BANDS.map(
            (b, idx) =>
              `<div class="ruler-seg" style="width:${b.width}%; background:${BAND_COLORS_5[idx]};" title="${b.grade}등급 (${b.start}~${b.end}%)">${b.grade}등급</div>`
          ).join("")}
        </div>
      </div>

      <div>
        <div class="ruler-row-label">9등급제 구간 (1등급 4% · 2등급 11% · 3등급 23% · 4등급 40% · 5등급 60%...)</div>
        <div class="ruler-bar" aria-label="9등급제 누적 비율 막대">
          ${GRADE_9_BANDS.map(
            (b, idx) =>
              `<div class="ruler-seg" style="width:${b.width}%; background:${BAND_COLORS_9[idx]};" title="${b.grade}등급 (${b.start}~${b.end}%)">${b.width >= 7 ? b.grade : ""}</div>`
          ).join("")}
        </div>
        <div class="ruler-legend-grid" aria-label="9등급제 상세 누적 비율">
          ${GRADE_9_BANDS.map(
            (b, idx) =>
              `<span class="ruler-legend-pill" style="background:${BAND_COLORS_9[idx]};">${b.grade}등급: ~${b.end}%</span>`
          ).join("")}
        </div>
      </div>

      <p class="source-caption" style="margin:0;">
        출처: 교육부 2028 대입제도 개편 확정안 (신뢰등급 A). 평균 등급 환산은 과목별 편차에 따라 오차가 생길 수 있어 반드시 구간으로 확인해야 해요.
      </p>
    </section>
  `;
}

export function renderConverterView(state) {
  const { conv } = state;
  const mode = conv.mode; // '5to9' | '9to5' | 'rank'

  return `
    <div class="stack">
      <div class="page-header">
        <h1 class="page-title">9등급 ↔ 5등급 양방향 환산기</h1>
        <p class="page-subtitle">석차 백분위 구간을 기준으로 5등급과 9등급이 서로 어느 위치인지 한눈에 보여줘요.</p>
      </div>

      <!-- 쉬운 개념 풀이 -->
      <div class="concept-box">
        <strong>5등급제 내신</strong> — ${escapeHtml(GLOSSARY.scale5.plain)}<br />
        <strong>9등급제 내신</strong> — ${escapeHtml(GLOSSARY.scale9.plain)}<br />
        <strong>석차 백분위</strong> — ${escapeHtml(GLOSSARY.rankPercentile.plain)}
      </div>

      <!-- 모드 선택 (3단 세그먼트) -->
      <section class="card no-print">
        <span class="field-label-dark">계산 방식 선택</span>
        <div class="segmented segmented-light segmented-3" role="group" aria-label="환산 모드 선택">
          <button type="button" class="seg-btn ${mode === "5to9" ? "is-active" : ""}" data-action="conv-mode" data-val="5to9" aria-pressed="${mode === "5to9"}">5등급 → 9등급</button>
          <button type="button" class="seg-btn ${mode === "9to5" ? "is-active" : ""}" data-action="conv-mode" data-val="9to5" aria-pressed="${mode === "9to5"}">9등급 → 5등급</button>
          <button type="button" class="seg-btn ${mode === "rank" ? "is-active" : ""}" data-action="conv-mode" data-val="rank" aria-pressed="${mode === "rank"}">등수·인원 계산</button>
        </div>

        <div style="margin-top:16px;">
          ${
            mode === "5to9"
              ? `
                <label class="field-label-dark" for="conv-val5">5등급제 평균 내신 입력 (1.00 ~ 5.00)</label>
                <div class="big-number-row">
                  <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="-0.1" aria-label="5등급 내신 0.1 올리기">−</button>
                  <div class="big-input-wrap big-input-wrap-bordered">
                    <input id="conv-val5" class="big-number-input" type="number" step="0.05" min="1.00" max="5.00" value="${conv.val5.toFixed(2)}" inputmode="decimal" data-action="conv-input-5" />
                    <span class="big-input-unit">등급</span>
                  </div>
                  <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="0.1" aria-label="5등급 내신 0.1 내리기">+</button>
                </div>
              `
              : mode === "9to5"
                ? `
                  <label class="field-label-dark" for="conv-val9">9등급제 평균 내신 입력 (1.00 ~ 9.00)</label>
                  <div class="big-number-row">
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="-0.1" aria-label="9등급 내신 0.1 올리기">−</button>
                    <div class="big-input-wrap big-input-wrap-bordered">
                      <input id="conv-val9" class="big-number-input" type="number" step="0.05" min="1.00" max="9.00" value="${conv.val9.toFixed(2)}" inputmode="decimal" data-action="conv-input-9" />
                      <span class="big-input-unit">등급</span>
                    </div>
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="0.1" aria-label="9등급 내신 0.1 내리기">+</button>
                  </div>
                `
                : `
                  <div class="input-grid-2">
                    <div>
                      <label class="field-label-dark" for="conv-rank">내 등수 (석차)</label>
                      <input id="conv-rank" type="number" min="1" max="2000" value="${conv.rank}" inputmode="numeric" class="select-light" style="min-height:54px; font-size:1.25rem; font-weight:800;" data-action="conv-rank" />
                    </div>
                    <div>
                      <label class="field-label-dark" for="conv-total">과목 전체 학생 수</label>
                      <input id="conv-total" type="number" min="1" max="2000" value="${conv.total}" inputmode="numeric" class="select-light" style="min-height:54px; font-size:1.25rem; font-weight:800;" data-action="conv-total" />
                    </div>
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
