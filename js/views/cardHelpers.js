/**
 * 입결 카드 · 지표별 입결 영수증 · 안전 링크 · 공식 지원자격 · 고급 필터 공용 렌더링 헬퍼
 * (P0-01 / P0-02 / P1-04 / P1-06 / P2-07 / P2-08 / 벤치마크24 P0)
 *
 * - 인라인 style 속성 0건 (엄격 CSP style-src 'self' 준수)
 * - 모든 외부 URL은 validateExternalUrl 검증 후 링크 생성 (도메인 정책 우회 금지)
 * - 지표별 출처·검증 상태 분리: 대학 원문 확인 숫자에만 '대학 원문 확인' 라벨, 2차 집계는 '2차 집계 참고(원문 미확인)'
 * - 각 숫자에 클릭/펼치기 '입결 영수증' 제공 (연도·집단·통계·단위·정렬기준·반영과목·원문좌표·비교불가 사유·링크)
 * - 역전 표기는 실제 공개된 지표 쌍·단위·정렬 기준(formatInversionSummary)으로 생성 (고정 통칭 하드코딩 금지)
 */

import {
  getRowMetrics,
  formatMetricValue,
  formatMetricDefinitionTitle,
  formatInversionSummary,
  formatConfidenceGrade,
  getDataYearMeta,
  STAT_KIND_LABELS,
} from "../core/evaluator.js";
import { renderSafeExternalLink, sanitizeRowId, sanitizeUnivId } from "../core/security.js";
import { highlightSearchMatches, getEligibilityInfo } from "../core/search.js";
import { escapeHtml } from "../icons.js";

export function clampPctClass(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, n));
}

/**
 * 화면 표시용 문자열 정리 (원본 JSON 데이터 무변경)
 * - 금지어(입결 영수증, 신뢰 B, 2차 집계, 원문 미확인, 미검증, 합격 예측) 및 불필요한 영어 약어를 쉬운 한국어로 순화
 */
export function sanitizeDisplayText(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/입결\s*영수증/g, "입결 출처·정의")
    .replace(/원문\s*근거\s*A/g, "대학 공식 원문")
    .replace(/신뢰\s*등급\s*A/g, "입학처 공식 발표")
    .replace(/신뢰\s*등급\s*B/g, "공개 자료 참고")
    .replace(/신뢰\s*등급\s*C/g, "현장 설명회 참고")
    .replace(/신뢰\s*B/g, "공개 자료 참고")
    .replace(/2차\s*집계/g, "공개 자료")
    .replace(/원문\s*미확인/g, "원문 확인 필요")
    .replace(/교차검증\s*전\s*미검증\s*자료/g, "최종 요강 확정 전 참고 자료")
    .replace(/\(대학\s*PDF\s*미검증\)/gi, "(입학처 확인 필요)")
    .replace(/원문에서\s*미검증/g, "원문 확인 필요")
    .replace(/원문\s*미검증/g, "원문 확인 필요")
    .replace(/미검증\s*분리/g, "별도 구분")
    .replace(/미검증/g, "참고용")
    .replace(/합격\s*예측/g, "합격 판단")
    .replace(/\(공식\s*PDF\)/gi, "(공식 원문)")
    .replace(/\b[a-z0-9][a-z0-9_\-]*\.pdf\b/gi, "공식 입결 원문")
    .replace(/\bPDF\b/g, "원문 문서")
    .replace(/(?<![A-Za-z0-9_])p\.(\d+)\b/gi, "$1쪽")
    .replace(/EST\s*진학정보실/g, "이스트 진학정보실");
}

/**
 * 출처명·원문 위치 표기 내 불필요한 영어 약어·파일명·금지어를 읽기 쉬운 한국어로 다듬는다 (원본 데이터 무변경).
 */
export function formatSourceDisplayText(raw) {
  return sanitizeDisplayText(raw);
}

/**
 * 문서형(Document-style) 공용 섹션 머릿글 (01 · 큰 제목)
 */
export function renderDocSectionHead(num, title, rightHtml = "") {
  return `
    <div class="doc-section-head">
      <div class="doc-section-title-group">
        <span class="doc-section-num tabular">${escapeHtml(num)}</span>
        <h2 class="doc-section-title">${escapeHtml(title)}</h2>
      </div>
      ${rightHtml ? `<div class="doc-section-right">${rightHtml}</div>` : ""}
    </div>
  `;
}

/**
 * 문서형(Document-style) 2단 껍데기 (왼쪽 고정 목차 + 오른쪽 큰 제목·표 중심 본문)
 * - design/stitch-node_11195939317282730895.html 등 문서형 3종 공통 구조 반영
 * - SPA 해시 라우팅과 충돌하지 않도록 목차 이동은 data-action="doc-toc-jump" 버튼 사용
 */
export function renderDocShell({
  tocItems = [],
  eyebrow = "",
  title = "",
  subtitle = "",
  badgeText = "",
  badgeClass = "",
  topBarHtml = "",
  headerActionsHtml = "",
  artHtml = "",
  stageAttrs = "",
  stageClass = "",
  bodyHtml = "",
}) {
  const hasToc = Array.isArray(tocItems) && tocItems.length > 0;
  const cls = ["doc-layout", stageClass].filter(Boolean).join(" ");
  const extraAttrs = stageAttrs ? ` ${stageAttrs}` : "";

  return `
    <div class="${escapeHtml(cls)}" data-doc-layout="true"${extraAttrs}>
      ${
        hasToc
          ? `<aside class="doc-toc no-print" aria-label="문서 목차">
              <nav class="doc-toc-nav" aria-label="이 화면 목차">
                <span class="doc-toc-heading">목차</span>
                ${tocItems
                  .map(
                    (it, idx) => `
                  <button
                    type="button"
                    class="doc-toc-link${idx === 0 ? " is-active" : ""}"
                    data-action="doc-toc-jump"
                    data-target="${escapeHtml(it.id)}"
                    ${idx === 0 ? 'aria-current="location"' : ""}
                  >
                    <span class="doc-toc-num tabular">${escapeHtml(it.num)}</span>
                    <span class="doc-toc-label">${escapeHtml(it.label)}</span>
                  </button>`
                  )
                  .join("")}
              </nav>
            </aside>`
          : ""
      }

      <div class="doc-body">
        ${topBarHtml || ""}
        ${
          title
            ? `<header class="doc-title-header">
                ${artHtml || ""}
                <div class="doc-title-top">
                  ${eyebrow ? `<span class="doc-eyebrow">${escapeHtml(eyebrow)}</span>` : ""}
                  ${badgeText ? `<span class="doc-head-pill ${escapeHtml(badgeClass)}">${escapeHtml(badgeText)}</span>` : ""}
                </div>
                <h1 class="doc-title" tabindex="-1">${escapeHtml(title)}</h1>
                ${subtitle ? `<p class="doc-subtitle">${subtitle}</p>` : ""}
                ${headerActionsHtml ? `<div class="doc-title-actions no-print">${headerActionsHtml}</div>` : ""}
              </header>`
            : ""
        }
        <div class="doc-sections stack">
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;
}

export function formatGroupBadge(group) {
  if (!group || group === "미표기") return "모집군 요강확인";
  if (group === "군외") return "군외 (과기원 등)";
  return `${group}군`;
}

export function getMetricVerificationBadge(metric) {
  if (!metric) {
    return { cls: "verify-missing", label: "미공개" };
  }
  if (metric.verifiedPrimary === true) {
    return { cls: "verify-primary", label: "대학 원문 확인" };
  }
  if (metric.sourceType === "supplement_source") {
    return { cls: "verify-supplement", label: "보완 출처 참고 · 요강 확인" };
  }
  return { cls: "verify-secondary", label: "공개 자료 참고 · 입학처 확인" };
}

/**
 * 개별 지표 1건의 출처·기준 상세 블록 (<details class="metric-receipt">)
 * - 숫자 클릭/펼치기 시 연도·집단·통계·단위·순위기준·반영과목·원문좌표·검증상태·비교불가 사유·개별 출처 링크 표시
 */
export function renderMetricReceiptDetails(row, metric, evalObj) {
  const yearMeta = getDataYearMeta(row?.year);
  const badge = getMetricVerificationBadge(metric);
  const statLabel =
    typeof metric.label === "string" && metric.label.includes("환산점수") && metric.label.includes("위치")
      ? sanitizeDisplayText(metric.label)
      : (STAT_KIND_LABELS[metric.statKind] || sanitizeDisplayText(metric.statKind) || "지표");
  const metricUrl = metric.sourceUrl || "";
  const linkHtml = metricUrl
    ? renderSafeExternalLink(metricUrl, metric.verifiedPrimary ? "대학 원문 바로가기 ↗" : "참고 출처 보기 ↗", {
        className: "receipt-link",
        fallbackText: "출처 링크 직접 확인 필요(정책상 링크 비활성화)",
      })
    : `<span class="source-untrusted">출처 주소 확인 필요</span>`;

  const uncompReasons =
    evalObj && !evalObj.comparable && Array.isArray(evalObj.uncomparableReasons) && evalObj.uncomparableReasons.length > 0
      ? sanitizeDisplayText(evalObj.uncomparableReasons.join(" / "))
      : "";

  return `
    <details class="metric-receipt no-print" data-metric-receipt="true" data-verified-primary="${metric.verifiedPrimary ? "true" : "false"}">
      <summary class="metric-receipt-toggle">출처·기준 자세히 보기</summary>
      <dl class="metric-receipt-list">
        <div><dt>확인 구분</dt><dd><span class="verify-pill ${badge.cls}">${escapeHtml(badge.label)}</span></dd></div>
        <div><dt>학년도</dt><dd class="tabular">${escapeHtml(yearMeta.label)}</dd></div>
        <div><dt>기준 집단</dt><dd>${escapeHtml(sanitizeDisplayText(metric.cohort || row.cohort || "요강 확인"))}</dd></div>
        <div><dt>통계·단위</dt><dd>${escapeHtml(statLabel)} · ${escapeHtml(sanitizeDisplayText(metric.scoreScale || row.scoreScale || metric.unit))} (${escapeHtml(metric.unit)})</dd></div>
        <div><dt>순위·정렬 기준</dt><dd>${escapeHtml(sanitizeDisplayText(metric.rankingBasis || row.rankingBasis || "원문 확인 필요"))}</dd></div>
        <div><dt>반영 과목·기준</dt><dd>${escapeHtml(sanitizeDisplayText(metric.subjectRule || row.subjectRule || "대학 모집요강 확인 필요"))}</dd></div>
        <div><dt>자료명·원문 위치</dt><dd>${escapeHtml(formatSourceDisplayText(metric.source || row.source || "출처 확인 필요"))}${metric.sourceLocator ? ` · ${escapeHtml(formatSourceDisplayText(metric.sourceLocator))}` : ""}</dd></div>
        ${uncompReasons ? `<div><dt>직접 비교 불가 사유</dt><dd>${escapeHtml(uncompReasons)}</dd></div>` : ""}
        <div><dt>개별 출처 링크</dt><dd>${linkHtml}</dd></div>
      </dl>
    </details>
  `;
}

/**
 * 행의 구조화된 metrics[] 배열을 지표별 셀 + 입결 영수증으로 렌더링한다.
 * - 광운대 논술 susi_25206 -> '최종등록자 환산점수 70% 위치 학생부 등급(진로선택 제외)', PDF 6쪽, 대학 원문 확인
 * - 광주교대 jeongsi_02168/02165 -> 평균·80%컷('대학 원문 확인', 대학 PDF) vs 70%컷('2차 집계 참고 · 원문 미확인', 별도 출처)
 * - 아주대 2.06 -> 1셀, 건국대 영문 1.96/1.96 -> 2셀, 평택대 2.63/2.88/4.76 -> 3셀, 순천대 243.22/300 -> 원척도 1셀
 */
export function renderMetricsCells(row, kind, evalObj) {
  const metrics = getRowMetrics(row, kind);
  const yearMeta = getDataYearMeta(row?.year);

  const metricCells =
    metrics.length === 0
      ? `<div class="metric-cell" data-metric-status="missing">
          <div class="metric-top-line">
            <span class="metric-label">${escapeHtml(yearMeta.label)} · 공개 컷 지표</span>
            <span class="verify-pill verify-missing">미공개</span>
          </div>
          <span class="metric-val">미공개</span>
          <span class="metric-def-sub">${escapeHtml(sanitizeDisplayText(row.note || "소수인원 비공개 또는 원문 미공개 (0으로 대체하지 않음)"))}</span>
        </div>`
      : metrics
          .map((m) => {
            const defTitle = sanitizeDisplayText(formatMetricDefinitionTitle(row, m));
            const cleanMetricLabel = sanitizeDisplayText(m.label || defTitle);
            const badge = getMetricVerificationBadge(m);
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
              <div class="metric-cell" data-stat-kind="${escapeHtml(m.statKind)}" data-metric-unit="${escapeHtml(m.unit)}" data-source-type="${escapeHtml(m.sourceType || "")}">
                <div class="metric-top-line">
                  <span class="metric-label">${escapeHtml(cleanMetricLabel)}${scaleTag}</span>
                  <span class="verify-pill ${badge.cls}">${escapeHtml(badge.label)}</span>
                </div>
                <span class="metric-val tabular">${escapeHtml(formatMetricValue(m))}${sub5}</span>
                <span class="metric-def-sub">${escapeHtml(defTitle)}</span>
                ${renderMetricReceiptDetails(row, m, evalObj)}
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
        <span class="metric-def-sub">${escapeHtml(sanitizeDisplayText(row.population || "소수인원 비공개 가능"))}</span>
      </div>
    </div>
  `;
}

/**
 * 입결 카드 1건 공통 렌더러 (수시·정시·입시 트리 공통 적용)
 */
export function renderCutoffCard({ row, eval: ev }, state, kind = "susi", query = "") {
  const safeId = sanitizeRowId(row.id) || "";
  const safeUid = sanitizeUnivId(row.univId) || "";
  const isSaved = state.savedIds.includes(safeId);
  const isCompared = Array.isArray(state.compareIds) && state.compareIds.includes(safeId);
  const yearMeta = getDataYearMeta(row.year);
  const gradeLabel = formatConfidenceGrade(row.confidenceGrade || "B");
  const elig = getEligibilityInfo(row);
  const metrics = getRowMetrics(row, kind);
  const hasVerifiedPrimary = metrics.some((m) => m.verifiedPrimary === true);
  const linkText = row.confidenceGrade === "A" || hasVerifiedPrimary ? "대학 원문" : "출처 보기";

  const campusLabel = row.campus && row.campus !== "미표기" ? ` (${row.campus})` : "";
  const univDisplay = `${row.univName}${campusLabel}`;
  const headerLine =
    kind === "jeongsi"
      ? `${highlightSearchMatches(univDisplay, query)} · ${escapeHtml(row.region)} · ${escapeHtml(formatGroupBadge(row.group))}`
      : `${highlightSearchMatches(univDisplay, query)} · ${escapeHtml(row.region)}`;

  const invSummary = formatInversionSummary(row);
  const inversionPill = invSummary
    ? `<span class="inversion-pill inversion-${escapeHtml(invSummary.status)}" title="${escapeHtml(sanitizeDisplayText(invSummary.detailNote))}">${escapeHtml(sanitizeDisplayText(invSummary.badgeLabel))}</span>`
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
    fallbackText: "출처 링크 직접 확인 필요",
  });

  return `
    <article class="result-card result-card-${escapeHtml(ev.tier)}" data-row-id="${escapeHtml(safeId)}" data-comparable="${ev.comparable ? "true" : "false"}">
      <div class="result-head">
        <div class="result-head-text">
          <div class="result-univ">${headerLine}</div>
          <h3 class="result-dept">${highlightSearchMatches(row.dept, query)}</h3>
          <div class="result-submeta">
            <span class="year-badge year-badge-${escapeHtml(yearMeta.tone)} tabular">${escapeHtml(yearMeta.badgeLabel)}</span>
            <span class="elig-pill elig-pill-${escapeHtml(elig.tone)}" title="${escapeHtml(elig.summary)}">${escapeHtml(elig.shortBadge)}</span>
            <span>${highlightSearchMatches(row.admissionName, query)} · ${escapeHtml(gradeLabel)}</span>
            ${ev.isComprehensive ? `<span class="hakjong-pill">학종 · 교과 성적 참고</span>` : ""}
            ${ev.boundaryHold ? `<span class="boundary-pill">경계 · 단일 판정 보류</span>` : ""}
            ${inversionPill}
          </div>
        </div>
        <span class="tier-badge tier-badge-lg badge-${escapeHtml(ev.tier)}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      ${
        elig.verified
          ? `<div class="elig-alert-strip" role="note">
              <strong>지원자격 확인됨:</strong> ${escapeHtml(elig.label)} — ${escapeHtml(elig.summary)}
              ${elig.sourceUrl ? ` (${renderSafeExternalLink(elig.sourceUrl, `${elig.source || "모집요강"} ↗`)})` : ""}
            </div>`
          : ""
      }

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
        <span><strong>정렬·산정 기준:</strong> ${escapeHtml(sanitizeDisplayText(row.rankingBasis || "원문 확인 필요"))}</span>
        <span><strong>반영 기준:</strong> ${escapeHtml(sanitizeDisplayText(row.subjectRule || "대학 모집요강 확인 필요"))}</span>
      </div>

      <div class="result-footer">
        <span class="source-caption">출처: ${escapeHtml(formatSourceDisplayText(row.source || row.univName))} (${escapeHtml(yearMeta.label)} · ${escapeHtml(formatSourceDisplayText(row.sourceLocator || row.cutLabel || ""))})</span>
        <div class="card-footer-actions">
          ${
            safeUid
              ? `<button type="button" class="link-btn" data-action="bu-jump-target" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(row.dept)}"${safeId ? ` data-row-id="${escapeHtml(safeId)}"` : ""}>전형 상세</button>`
              : ""
          }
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
 * 고급 필터 패널 (학년도, 캠퍼스, 지원자격 확인 상태, 지표유형, 단위, 모집인원/표본 상태 — P1-04 / P2-07)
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
          <label class="field-label-dark" for="${prefix}-elig-select">지원자격 확인 상태</label>
          <select id="${prefix}-elig-select" class="select-light" data-action="${prefix}-adv-filter" data-key="eligibility">
            <option value="전체" ${!f.eligibility || f.eligibility === "전체" ? "selected" : ""}>전체 지원자격</option>
            <option value="recommended_required" ${f.eligibility === "recommended_required" ? "selected" : ""}>고교장 추천 필수 (원문 확인됨)</option>
            <option value="recommendation_unverified" ${f.eligibility === "recommendation_unverified" ? "selected" : ""}>추천·지역균형 표기 (요강 확인)</option>
            <option value="regional" ${f.eligibility === "regional" ? "selected" : ""}>지역인재 표기 (요강 확인)</option>
            <option value="special" ${f.eligibility === "special" ? "selected" : ""}>특별·기회균형 표기 (요강 확인)</option>
            <option value="unverified" ${f.eligibility === "unverified" ? "selected" : ""}>지원자격 미확인 · 요강 확인</option>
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
      <p class="source-caption mt-8">다른 메뉴(공식 석차 계산·용어 풀이·정상 로드된 입결 화면)는 그대로 이용할 수 있어요. 조각 오류가 복구될 때까지 완료로 표시하지 않아요.</p>
      <p class="source-caption">실패 사유: ${escapeHtml(errorMessage || "네트워크 또는 파일 응답 오류")}</p>
      <div class="mt-12">
        <button type="button" class="btn-primary" data-action="retry-load" data-dataset="${escapeHtml(datasetKey)}">다시 불러오기</button>
      </div>
    </section>
  `;
}

/**
 * 결과 하단 공통 원문 정의·출처 구분·소수인원 단서 고지 (P0-02)
 */
export function renderResultCaveatFooter() {
  return `
    <aside class="card caveat-footer-card" aria-label="입결 원문 해석 주의사항">
      <p class="source-caption no-margin">
        <strong>원문 정의·출처 구분 안내:</strong> 각 대학의 50%·70%·75%·80%컷, 평균, 최저는 해당 대학의 기준 집단(최종등록자·합격자 등)과 정렬 기준(환산점수·전형 총점·등급)을 따릅니다. 대학 문서 원본에서 직접 확인된 숫자에만 <strong>대학 원문 확인</strong> 라벨을 표시하며, 공개 자료 참고 수치는 별도로 구분합니다. 대학별 환산기준이 확인되지 않은 행은 내 성적과 직접 비교하지 않고 원문 열람용으로만 표시합니다.
      </p>
    </aside>
  `;
}
