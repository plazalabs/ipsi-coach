import {
  GRADE_5_BANDS,
  GRADE_9_BANDS,
  MOE_RANK_SPECS,
  COHORT_SCALE_GUIDE,
  ESTIMATE_MODEL_INFO,
  convert5To9Range,
  convert9To5Range,
  rankToGrades,
  validateRankInputs,
  validateAverageGradeInput,
} from "../core/converter.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderSafeExternalLink } from "../core/security.js";
import { clampPctClass, renderDocShell, renderDocSectionHead } from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

function getRawRankInputs(conv) {
  const rankRaw = conv.rankInput !== undefined ? String(conv.rankInput) : conv.rank != null ? String(conv.rank) : "";
  const tieRaw = conv.tieInput !== undefined ? String(conv.tieInput) : conv.tieCount != null ? String(conv.tieCount) : "1";
  const totalRaw = conv.totalInput !== undefined ? String(conv.totalInput) : conv.total != null ? String(conv.total) : "";
  return { rankRaw, tieRaw, totalRaw };
}

function getRawAvgInput(conv, scale) {
  if (scale === "5") {
    return conv.val5Input !== undefined ? String(conv.val5Input) : conv.val5 != null ? conv.val5.toFixed(2) : "";
  }
  return conv.val9Input !== undefined ? String(conv.val9Input) : conv.val9 != null ? conv.val9.toFixed(2) : "";
}

export function renderConverterResultSection(state) {
  const { conv } = state;
  const mode = conv.mode; // "rank" | "5to9" | "9to5"
  const rankSystem = conv.rankSystem === "5" ? "5" : "9";

  let pinPct = null;
  let resultHtml = "";

  if (mode === "rank") {
    const { rankRaw, tieRaw, totalRaw } = getRawRankInputs(conv);
    const res = rankToGrades(rankRaw, totalRaw, {
      tieCount: tieRaw,
      unrecorded: Boolean(conv.unrecorded),
      gradeSystem: rankSystem,
      returnInvalidObject: true,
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
      const active = res.activeOfficial;
      const spec = MOE_RANK_SPECS[rankSystem];
      pinPct = active.medianPct;
      resultHtml = `
        <div class="conv-result-hero" data-rank-system="${escapeHtml(rankSystem)}" data-official-grade="${active.grade}">
          <div class="conv-badge-row">
            <span class="tier-badge badge-above">공식 ${escapeHtml(rankSystem)}등급 산출 (${escapeHtml(active.method === "median_rank_percentile" ? "경계 동점 · 중간석차백분율" : "누적 인원 반올림")})</span>
            <span class="elig-pill">${escapeHtml(spec.cohort)}</span>
          </div>
          <div class="source-caption mt-8">
            수강자 ${res.totalStudents}명 중 ${res.rank}등${res.tieCount > 1 ? ` (동석차 ${res.tieCount}명, ${res.rank}~${res.endRank}등 → 중간석차 ${active.medianRank}등)` : " (동점 없음)"} · 상위 ${active.medianPct.toFixed(2)}%
          </div>
          <div class="conv-big-range">${escapeHtml(rankSystem)}등급제 공식: ${active.grade}등급</div>
          <div class="conv-rule-detail">${escapeHtml(active.ruleText)}</div>
          <p class="source-caption mt-8 no-margin">
            근거 고시: ${escapeHtml(spec.regulationVersion)} · ${renderSafeExternalLink(spec.sourceUrl, "교육부 기재요령 원문 ↗")}
          </p>
          ${res.smallClassNote ? `<div class="notice-bar notice-warn mt-10"><span>${escapeHtml(res.smallClassNote)}</span></div>` : ""}
        </div>

        <details class="card">
          <summary class="details-summary-btn">수강자 ${res.totalStudents}명 기준 교육부 ${escapeHtml(rankSystem)}등급 누적 인원표 보기</summary>
          <p class="source-caption mt-8 no-margin">
            동점이 없거나 등급 경계를 걸치지 않으면 아래 반올림 누적 인원을 쓰고, 경계를 걸친 동점 그룹은 중간석차백분율을 누적 비율(%)과 직접 비교해요.
          </p>
          <div class="data-table-wrap mt-10">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${escapeHtml(rankSystem)}등급</th>
                  <th>누적 비율</th>
                  <th>원 계산 (명)</th>
                  <th>반올림 누적 인원</th>
                </tr>
              </thead>
              <tbody>
                ${active.cutoffHeadcounts
                  .map(
                    (c) => `
                  <tr class="${c.grade === active.grade ? "is-highlighted-row" : ""}">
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
      const errMsg = res?.error || "등수·동석차 인원·수강자 수는 소수점 없는 1 이상의 정수여야 하며, (등수 + 동석차 인원 - 1)이 수강자 수 이하여야 해요.";
      resultHtml = `
        <div class="notice-bar notice-warn" role="alert" data-conv-error="true">
          <span>${ICONS.alert}</span>
          <div>
            <strong>입력 오류 — 산출을 중단했어요</strong><br />
            ${escapeHtml(errMsg)}
          </div>
        </div>
      `;
    }
  } else if (mode === "5to9") {
    const raw5 = getRawAvgInput(conv, "5");
    const check5 = validateAverageGradeInput(raw5, "5");
    if (!check5.valid) {
      resultHtml = `
        <div class="notice-bar notice-warn" role="alert" data-conv-error="true">
          <span>${ICONS.alert}</span>
          <div>
            <strong>입력 오류 — 추정을 중단했어요</strong><br />
            ${escapeHtml(check5.message)}
          </div>
        </div>
      `;
    } else {
      const res = convert5To9Range(check5.value);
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
          <div class="conv-rule-detail">추정 석차 상위 ${res.pctLow}% ~ ${res.pctHigh}% (중앙 약 ${res.mid.toFixed(2)}등급 · 개인 석차 복원 및 확률구간 아님)</div>
          <p class="source-caption mt-8">${escapeHtml(res.limitations)}</p>
        </div>
        <button type="button" class="btn-primary no-print" data-action="apply-conv-to-susi" data-scale="5" data-gpa="${res.inputGrade5.toFixed(2)}">
          ${ICONS.university}
          <span>5등급 ${res.inputGrade5.toFixed(2)}등급으로 수시 입결 자료 탐색하기</span>
        </button>
      `;
    }
  } else {
    const raw9 = getRawAvgInput(conv, "9");
    const check9 = validateAverageGradeInput(raw9, "9");
    if (!check9.valid) {
      resultHtml = `
        <div class="notice-bar notice-warn" role="alert" data-conv-error="true">
          <span>${ICONS.alert}</span>
          <div>
            <strong>입력 오류 — 추정을 중단했어요</strong><br />
            ${escapeHtml(check9.message)}
          </div>
        </div>
      `;
    } else {
      const res = convert9To5Range(check9.value);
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
          <div class="conv-rule-detail">추정 석차 상위 ${res.pctLow}% ~ ${res.pctHigh}% (중앙 약 ${res.mid.toFixed(2)}등급 · 개인 석차 복원 및 확률구간 아님)</div>
          <p class="source-caption mt-8">${escapeHtml(res.limitations)}</p>
        </div>
        <button type="button" class="btn-primary no-print" data-action="apply-conv-to-susi" data-scale="9" data-gpa="${res.inputGrade9.toFixed(2)}">
          ${ICONS.university}
          <span>9등급 ${res.inputGrade9.toFixed(2)}등급으로 수시 입결 자료 탐색하기</span>
        </button>
      `;
    }
  }

  return `
    ${resultHtml}

    <section class="ruler-box" aria-label="석차 백분위 이중 눈금자">
      <h2 class="section-title no-margin">0% ~ 100% 석차 백분위 비교 눈금자</h2>

      ${
        pinPct !== null
          ? `<div class="ruler-pin-overlay">
              <span class="ruler-pin-tag left-pct-${clampPctClass(Math.max(12, Math.min(88, pinPct)))}">▼ 위치 (상위 ${pinPct.toFixed(1)}%)</span>
            </div>`
          : `<p class="source-caption no-margin">유효한 값을 입력하면 현재 석차 백분위 위치가 눈금자에 표시돼요.</p>`
      }

      <div>
        <div class="ruler-row-label">5등급제 교육부 확정 누적 비율 (2022 개정 · 기재요령 104~106쪽: 10% · 34% · 66% · 90% · 100%)</div>
        <div class="ruler-bar" aria-label="5등급제 누적 비율 막대">
          ${GRADE_5_BANDS.map(
            (b, idx) =>
              `<div class="ruler-seg w-pct-${b.width} ruler-5-${idx}" title="${b.grade}등급 (${b.start}~${b.end}%)">${b.grade}등급</div>`
          ).join("")}
        </div>
      </div>

      <div>
        <div class="ruler-row-label">9등급제 교육부 누적 비율 (2015 개정 · 기재요령 136~137쪽: 4% · 11% · 23% · 40% · 60%...)</div>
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

      <p class="source-caption no-margin" data-model-version="${escapeHtml(ESTIMATE_MODEL_INFO.version)}">
        공식 출처: 교육부 「2026 고등학교 학교생활기록부 기재요령」 (9등급제 인쇄 136~137쪽 · 5등급제 인쇄 104~106쪽). 평균 내신 5↔9 변환은 공식 환산이 아닌 자체 분포 추정 기준이며 개인 석차 복원이나 확률구간이 아닙니다.
      </p>
    </section>
  `;
}

export function renderConverterView(state) {
  const { conv } = state;
  const mode = conv.mode;
  const rankSystem = conv.rankSystem === "5" ? "5" : "9";
  const { rankRaw, tieRaw, totalRaw } = getRawRankInputs(conv);
  const rankCheck = conv.unrecorded ? { valid: true, errors: {} } : validateRankInputs(rankRaw, totalRaw, tieRaw);
  const val5Raw = getRawAvgInput(conv, "5");
  const val9Raw = getRawAvgInput(conv, "9");
  const check5 = validateAverageGradeInput(val5Raw, "5");
  const check9 = validateAverageGradeInput(val9Raw, "9");

  const convBody = `
      <details class="guide-disclosure no-print">
        <summary>학년별 내신 등급제와 중간석차백분율 뜻 보기</summary>
        <div class="guide-disclosure-body">
          <p class="no-margin"><strong>적용 학년 안내</strong> — ${escapeHtml(COHORT_SCALE_GUIDE)}</p>
          <p class="no-margin"><strong>석차 · 중간석차백분율</strong> — ${escapeHtml(GLOSSARY.rankPercentile.plain)}</p>
        </div>
      </details>

      <section id="sec-conv-input" class="doc-section card no-print">
        ${renderDocSectionHead("01", "계산 방식 · 값 입력")}
        <span class="field-label-dark">계산 방식 고르기 (공식 석차 계산과 비공식 평균 추정 분리)</span>
        <div class="segmented segmented-light segmented-3" role="group" aria-label="계산 모드 선택">
          <button type="button" class="seg-btn ${mode === "rank" ? "is-active" : ""}" data-action="conv-mode" data-val="rank" aria-pressed="${mode === "rank"}">공식 석차 계산 (9·5등급)</button>
          <button type="button" class="seg-btn ${mode === "5to9" ? "is-active" : ""}" data-action="conv-mode" data-val="5to9" aria-pressed="${mode === "5to9"}">5→9 평균 추정 (비공식)</button>
          <button type="button" class="seg-btn ${mode === "9to5" ? "is-active" : ""}" data-action="conv-mode" data-val="9to5" aria-pressed="${mode === "9to5"}">9→5 평균 추정 (비공식)</button>
        </div>

        <div class="mt-16">
          ${
            mode === "rank"
              ? `
                <div class="mb-12">
                  <span class="field-label-dark">적용 교육과정 · 고시 기준 선택 (대상 학년별 분리)</span>
                  <div class="segmented segmented-light" role="group" aria-label="공식 석차등급 체제 선택">
                    <button type="button" class="seg-btn ${rankSystem === "9" ? "is-active" : ""}" data-action="conv-rank-system" data-val="9" aria-pressed="${rankSystem === "9"}">9등급제 공식 (2015 개정 · ~2027 대입)</button>
                    <button type="button" class="seg-btn ${rankSystem === "5" ? "is-active" : ""}" data-action="conv-rank-system" data-val="5" aria-pressed="${rankSystem === "5"}">5등급제 공식 (2022 개정 · 2028 대입~)</button>
                  </div>
                  <p class="source-caption mt-4 no-margin">
                    ${escapeHtml(MOE_RANK_SPECS[rankSystem].regulationVersion)} · 대상: ${escapeHtml(MOE_RANK_SPECS[rankSystem].cohort)}
                  </p>
                </div>

                <div class="inline-controls">
                  <div>
                    <label class="field-label-dark" for="conv-rank">내 석차 (등수 · 정수)</label>
                    <input id="conv-rank" type="number" step="1" min="1" max="50000" value="${escapeHtml(rankRaw)}" inputmode="numeric" class="select-light input-lg-num" data-action="conv-rank" aria-invalid="${Boolean(rankCheck.errors?.rank)}" ${conv.unrecorded ? "disabled" : ""} />
                  </div>
                  <div>
                    <label class="field-label-dark" for="conv-tie">동석차 인원수 (동점 없으면 1)</label>
                    <input id="conv-tie" type="number" step="1" min="1" max="50000" value="${escapeHtml(tieRaw)}" inputmode="numeric" class="select-light input-lg-num" data-action="conv-tie" aria-invalid="${Boolean(rankCheck.errors?.tieCount)}" ${conv.unrecorded ? "disabled" : ""} />
                  </div>
                  <div>
                    <label class="field-label-dark" for="conv-total">과목 수강자 수 (정수)</label>
                    <input id="conv-total" type="number" step="1" min="1" max="50000" value="${escapeHtml(totalRaw)}" inputmode="numeric" class="select-light input-lg-num" data-action="conv-total" aria-invalid="${Boolean(rankCheck.errors?.total)}" ${conv.unrecorded ? "disabled" : ""} />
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
                      <input id="conv-val5" class="big-number-input" type="number" step="0.05" min="1.00" max="5.00" value="${escapeHtml(val5Raw)}" inputmode="decimal" data-action="conv-input-5" aria-invalid="${!check5.valid}" />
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
                      <input id="conv-val9" class="big-number-input" type="number" step="0.05" min="1.00" max="9.00" value="${escapeHtml(val9Raw)}" inputmode="decimal" data-action="conv-input-9" aria-invalid="${!check9.valid}" />
                      <span class="big-input-unit">등급</span>
                    </div>
                    <button type="button" class="stepper-btn stepper-btn-light" data-action="conv-step" data-delta="0.1" aria-label="9등급 내신 0.1 내리기">+</button>
                  </div>
                `
          }
        </div>
      </section>

      <div id="sec-conv-result" class="doc-section">
        ${renderDocSectionHead("02", "계산 결과 · 누적 비율 눈금자")}
        <div id="converter-dynamic-area" class="stack">
          ${renderConverterResultSection(state)}
        </div>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-conv-input", num: "01", label: "계산 입력" },
      { id: "sec-conv-result", num: "02", label: "결과·눈금" },
    ],
    eyebrow: "내신 석차 계산 문서",
    title: "공식 석차등급 계산 & 5↔9 평균 등급 추정",
    subtitle: "교육부 2026 고등학교 기재요령 기반 9등급·5등급 공식 석차 계산과 분포 가정 평균 추정(비공식)을 명확히 분리해 제공해요.",
    bodyHtml: convBody,
  });
}
