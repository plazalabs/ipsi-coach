/**
 * 입결 카드·지표·안전 링크·고급 필터 공용 렌더링 헬퍼 (P0-01 / P0-02 / P1-06 / P2-07)
 * - 인라인 style 속성 0건 (엄격 CSP style-src 'self' 준수)
 * - 모든 외부 URL은 validateExternalUrl 검증 후 링크 생성 (미검증 출처는 평문 안내)
 * - 구조화된 metrics[] 배열을 지표별 별도 셀로 렌더링 (단일 지표 중복 0건, 평택대 3지표·순천대 300점 원척도 정확 표시)
 */

import {
  getRowMetrics,
  formatMetricValue,
  formatMetricDefinitionTitle,
  formatConfidenceGrade,
  getDataYearMeta,
  STAT_KIND_LABELS,
} from "../core/evaluator.js";
import { renderSafeExternalLink, sanitizeRowId } from "../core/security.js";
import { highlightSearchMatches, inferEligibilityType } from "../core/search.js";
import { escapeHtml } from "../icons.js";

export function clampPctClass(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, n));
}

export function formatGroupBadge(group) {
  if (!group || group === "미표기") return "모집군 요강확인";
  if (group === "군외") return "군외 (과기원 등)";
  return `${group}군`;
}

/**
 * 행의 구조화된 metrics[] 배열을 지표별 셀로 렌더링한다.
 * - 아주대 2.06 (단일 70%컷) -> 1셀
 * - 건국대 영문 1.96/1.96 (공식 50%·70% 동시 공개) -> 2셀
 * - 평택대 2.63/2.88/4.76 -> 3셀 (서로 다른 지표)
 * - 순천대 243.22/300 -> 원척도 300점 만점 1셀
 * - 빈 컷 -> '미공개' 1셀
 */
export function renderMetricsCells(row, kind, evalObj) {
  const metrics = getRowMetrics(row, kind);
  const yearMeta = getDataYearMeta(row?.year);

  const metricCells =
    metrics.length === 0
      ? `<div class="metric-cell">
          <span class="metric-label">${escapeHtml(yearMeta.label)} · 공개 컷 지표</span>
          <span class="metric-val">미공개</span>
        </div>`
      : metrics
          .map((m) => {
            const defTitle = formatMetricDefinitionTitle(row, m);
            const scaleTag =
              m.scoreScale && m.scoreScale !== "9등급제" && m.scoreScale !== "100점 백분위"
                ? ` <span class="metric-scale-tag">${escapeHtml(m.scoreScale)}</span>`
                : "";
            const sub5 =
              kind === "susi" &&
              evalObj?.comparable &&
              evalObj?.cut70In5 &&
              (m.statKind === "p70" || m.statKind === "p75" || m.statKind === "p80")
                ? ` <span class="source-caption">(5등급 추정 ${evalObj.cut70In5.low.toFixed(1)}~${evalObj.cut70In5.high.toFixed(1)}, 비공식)</span>`
                : "";
            return `
              <div class="metric-cell" data-stat-kind="${escapeHtml(m.statKind)}" data-metric-unit="${escapeHtml(m.unit)}">
                <span class="metric-label">${escapeHtml(m.label || defTitle)}${scaleTag}</span>
                <span class="metric-val tabular">${escapeHtml(formatMetricValue(m))}${sub5}</span>
                <span class="metric-def-sub">${escapeHtml(defTitle)}</span>
              </div>
            `;
          })
          .join("");

  const extraInfo =
    kind === "jeongsi"
      ? `${row.quota != null ? `${row.quota}명 · ` : ""}${row.competitionRate != null ? `${row.competitionRate}:1` : "-"}${row.engAvg != null ? ` · 영${row.engAvg}` : ""}`
      : `${row.quota != null ? `${row.quota}명 · ` : ""}${row.competitionRate != null ? `${row.competitionRate}:1` : "-"}${row.waitlistRank != null ? ` · 예비${row.waitlistRank}` : ""}`;

  const extraLabel =
    kind === "jeongsi"
      ? `모집 · 경쟁률${row.engAvg != null ? " · 영어평균" : ""}`
      : `모집 · 경쟁률${row.waitlistRank != null ? " · 충원" : ""}`;

  return `
    <div class="metrics-row metrics-grid-auto">
      ${metricCells}
      <div class="metric-cell">
        <span class="metric-label">${extraLabel}</span>
        <span class="metric-val tabular">${escapeHtml(extraInfo)}</span>
        <span class="metric-def-sub">${escapeHtml(row.population || "소수인원 비공개 가능")}</span>
      </div>
    </div>
  `;
}

/**
 * 입결 카드 1건 공통 렌더러 (수시·정시·입시 트리 공통 적용)
 */
export function renderCutoffCard({ row, eval: ev }, state, kind = "susi", query = "") {
  const safeId = sanitizeRowId(row.id) || "";
  const isSaved = state.savedIds.includes(safeId);
  const isCompared = Array.isArray(state.compareIds) && state.compareIds.includes(safeId);
  const yearMeta = getDataYearMeta(row.year);
  const gradeLabel = formatConfidenceGrade(row.confidenceGrade || "A");
  const eligibility = inferEligibilityType(row.admissionName);
  const linkText = row.confidenceGrade === "A" ? "입학처 원문" : "출처 보기";

  const univDisplay = `${row.univName}${row.campus ? ` (${row.campus})` : ""}`;
  const headerLine =
    kind === "jeongsi"
      ? `${highlightSearchMatches(univDisplay, query)} · ${escapeHtml(row.region)} · ${escapeHtml(formatGroupBadge(row.group))}`
      : `${highlightSearchMatches(univDisplay, query)} · ${escapeHtml(row.region)}`;

  const inversionPill = row.inversionAudit
    ? `<span class="inversion-pill inversion-${escapeHtml(row.inversionAudit.status)}" title="${escapeHtml(row.inversionAudit.note)}">${
        row.inversionAudit.status === "confirmed" ? "50·70 역전 원문 확인됨" : "50·70 역전 후보 · 원문 미확인"
      }</span>`
    : "";

  const gaugeHtml =
    ev.comparable && !ev.boundaryHold && !ev.isComprehensive && typeof ev.barPct === "number"
      ? (() => {
          const primary = ev.metrics?.[ev.metrics.length - 1] || ev.metrics?.[0];
          const primaryTitle = primary ? `${formatMetricDefinitionTitle(row, primary)} ${formatMetricValue(primary)}` : yearMeta.label;
          return `
            <div class="gauge-wrap" aria-label="과거 공개 지표 대비 내 입력 위치 (합격 확률 아님)">
              <div class="gauge-track">
                <div class="gauge-center-line" title="${escapeHtml(primaryTitle)}"></div>
                <div class="gauge-pin pin-${escapeHtml(ev.tier)} left-pct-${clampPctClass(ev.barPct)}" title="내 입력 위치"></div>
              </div>
              <div class="gauge-labels">
                <span>과거 기준 아래</span>
                <span>${escapeHtml(primaryTitle)}</span>
                <span>과거 기준 위 (참고)</span>
              </div>
            </div>
          `;
        })()
      : "";

  const safeLinkHtml = renderSafeExternalLink(row.sourceUrl, linkText, {
    className: "link-btn",
    ariaLabel: `${row.univName} 출처 자료 새 창에서 열기`,
    fallbackText: "출처 링크 미검증(직접 확인)",
  });

  return `
    <article class="result-card result-card-${escapeHtml(ev.tier)}" data-row-id="${escapeHtml(safeId)}" data-comparable="${ev.comparable ? "true" : "false"}">
      <div class="result-head">
        <div>
          <div class="result-univ">${headerLine}</div>
          <h3 class="result-dept">${highlightSearchMatches(row.dept, query)}</h3>
          <div class="result-submeta">
            <span class="year-badge year-badge-${escapeHtml(yearMeta.tone)} tabular">${escapeHtml(yearMeta.badgeLabel)}</span>
            <span class="elig-pill">${escapeHtml(eligibility)}</span>
            <span>${highlightSearchMatches(row.admissionName, query)} · ${escapeHtml(gradeLabel)}</span>
            ${ev.isComprehensive ? `<span class="hakjong-pill">학종 · 교과 성적 참고</span>` : ""}
            ${ev.boundaryHold ? `<span class="boundary-pill">경계 · 단일 판정 보류</span>` : ""}
            ${inversionPill}
          </div>
        </div>
        <span class="tier-badge tier-badge-lg badge-${escapeHtml(ev.tier)}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="verdict-box verdict-${escapeHtml(ev.tier)}">
        <div>${escapeHtml(ev.diffText)}</div>
        ${ev.extraNote ? `<div class="verdict-extra-note">${escapeHtml(ev.extraNote)}</div>` : ""}
        ${
          ev.englishWarning
            ? `<div class="verdict-eng-warn">⚠ ${escapeHtml(ev.englishWarningText)}</div>`
            : ""
        }
      </div>

      ${gaugeHtml}

      ${renderMetricsCells(row, kind, ev)}

      <div class="result-meta-facts">
        <span><strong>정렬·산정 기준:</strong> ${escapeHtml(row.rankingBasis || "원문 확인 필요")}</span>
        <span><strong>반영 기준:</strong> ${escapeHtml(row.subjectRule || "대학 모집요강 확인 필요")}</span>
      </div>

      <div class="result-footer">
        <span class="source-caption">출처: ${escapeHtml(row.source || row.univName)} (${escapeHtml(yearMeta.label)} · ${escapeHtml(row.sourceLocator || row.cutLabel || "")})</span>
        <div class="card-footer-actions">
          ${safeLinkHtml}
          <button type="button" class="compare-btn ${isCompared ? "is-compared" : ""}" data-action="toggle-compare" data-id="${escapeHtml(safeId)}" aria-pressed="${isCompared}">
            ${isCompared ? "비교 중 ✓" : "비교 담기"}
          </button>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * 고급 필터 패널 (학년도, 캠퍼스, 지원자격, 지표유형, 단위, 모집인원/표본 상태 — P2-07)
 */
export function renderAdvancedFilterPanel(prefix, filterObj, kind = "susi") {
  const f = filterObj || {};
  return `
    <details class="advanced-filters-details">
      <summary class="details-summary-btn">고급 필터 열기 (캠퍼스 · 지원자격 · 지표유형 · 단위 · 모집인원)</summary>
      <div class="inline-controls mt-10">
        <div>
          <label class="field-label-dark" for="${prefix}-campus-select">캠퍼스 구분</label>
          <select id="${prefix}-campus-select" class="select-light" data-action="${prefix}-adv-filter" data-key="campus">
            <option value="전체" ${!f.campus || f.campus === "전체" ? "selected" : ""}>전체 캠퍼스</option>
            <option value="본교" ${f.campus === "본교" ? "selected" : ""}>본교만</option>
            <option value="분교·제2캠퍼스" ${f.campus === "분교·제2캠퍼스" ? "selected" : ""}>분교·제2캠퍼스만</option>
          </select>
        </div>
        <div>
          <label class="field-label-dark" for="${prefix}-elig-select">지원자격 유형</label>
          <select id="${prefix}-elig-select" class="select-light" data-action="${prefix}-adv-filter" data-key="eligibility">
            <option value="전체" ${!f.eligibility || f.eligibility === "전체" ? "selected" : ""}>전체 지원자격</option>
            <option value="일반" ${f.eligibility === "일반" ? "selected" : ""}>일반전형</option>
            <option value="지역인재" ${f.eligibility === "지역인재" ? "selected" : ""}>지역인재</option>
            <option value="특별·기회균형" ${f.eligibility === "특별·기회균형" ? "selected" : ""}>특별·기회균형·농어촌</option>
          </select>
        </div>
        <div>
          <label class="field-label-dark" for="${prefix}-stat-select">지표 유형</label>
          <select id="${prefix}-stat-select" class="select-light" data-action="${prefix}-adv-filter" data-key="statKind">
            <option value="전체" ${!f.statKind || f.statKind === "전체" ? "selected" : ""}>전체 지표</option>
            <option value="p70" ${f.statKind === "p70" ? "selected" : ""}>${STAT_KIND_LABELS.p70}</option>
            <option value="p50" ${f.statKind === "p50" ? "selected" : ""}>${STAT_KIND_LABELS.p50}</option>
            <option value="p75_p80" ${f.statKind === "p75_p80" ? "selected" : ""}>75%·80%컷</option>
            <option value="mean" ${f.statKind === "mean" ? "selected" : ""}>평균</option>
            <option value="min" ${f.statKind === "min" ? "selected" : ""}>최저</option>
            <option value="empty" ${f.statKind === "empty" ? "selected" : ""}>컷 미공개만</option>
          </select>
        </div>
        <div>
          <label class="field-label-dark" for="${prefix}-unit-select">점수 단위</label>
          <select id="${prefix}-unit-select" class="select-light" data-action="${prefix}-adv-filter" data-key="unit">
            <option value="전체" ${!f.unit || f.unit === "전체" ? "selected" : ""}>전체 단위</option>
            ${
              kind === "jeongsi"
                ? `<option value="%" ${f.unit === "%" ? "selected" : ""}>백분위 (%)</option>
                   <option value="점" ${f.unit === "점" ? "selected" : ""}>점수 (300점 등)</option>`
                : `<option value="등급" ${f.unit === "등급" ? "selected" : ""}>등급 (9등급제)</option>`
            }
          </select>
        </div>
        <div>
          <label class="field-label-dark" for="${prefix}-sample-select">모집인원 · 표본</label>
          <select id="${prefix}-sample-select" class="select-light" data-action="${prefix}-adv-filter" data-key="sampleStatus">
            <option value="전체" ${!f.sampleStatus || f.sampleStatus === "전체" ? "selected" : ""}>전체 표본</option>
            <option value="medium_plus" ${f.sampleStatus === "medium_plus" ? "selected" : ""}>모집인원 10명 이상</option>
            <option value="small" ${f.sampleStatus === "small" ? "selected" : ""}>소수인원 (1~3명)</option>
            <option value="unknown" ${f.sampleStatus === "unknown" ? "selected" : ""}>모집인원 미표기</option>
          </select>
        </div>
      </div>
    </details>
  `;
}

/**
 * 부분 실패 시 해당 메뉴에만 표시하는 재시도 카드 (P1-05)
 */
export function renderPartialErrorCard(datasetKey, title, errorMessage) {
  return `
    <section class="card partial-error-card" role="alert" data-partial-error="${escapeHtml(datasetKey)}">
      <h2 class="section-title no-margin">${escapeHtml(title)} 데이터를 불러오지 못했어요</h2>
      <p class="source-caption mt-8">다른 메뉴(5↔9 환산기·용어 풀이·정상 로드된 입결 화면)는 그대로 이용할 수 있어요.</p>
      <p class="source-caption">실패 사유: ${escapeHtml(errorMessage || "네트워크 또는 파일 응답 오류")}</p>
      <div class="mt-12">
        <button type="button" class="btn-primary" data-action="retry-load" data-dataset="${escapeHtml(datasetKey)}">다시 불러오기</button>
      </div>
    </section>
  `;
}

/**
 * 결과 하단 공통 원문 정의·소수인원 단서 고지 (P0-02)
 */
export function renderResultCaveatFooter() {
  return `
    <aside class="card caveat-footer-card" aria-label="입결 원문 해석 주의사항">
      <p class="source-caption no-margin">
        <strong>원문 정의 우선 안내:</strong> 각 대학의 50%·70%·75%·80%컷, 평균, 최저는 해당 대학의 기준 집단(최종등록자·합격자 등)과 정렬 기준(전형 총점·환산점수·등급)을 따릅니다. 동점자 처리와 소수인원(1~3명 이하) 비공개 기준은 대학마다 다르며, 대학별 환산기준이 확인되지 않은 행은 내 성적과 직접 비교하지 않고 원문 열람 참고용으로만 표시합니다.
      </p>
    </aside>
  `;
}
