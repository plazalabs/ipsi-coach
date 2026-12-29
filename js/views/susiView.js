/**
 * 수시 입결 자료 탐색 뷰 (P0-01 / P0-02 / P1-05 / P2-07 고속 검색 최적화)
 * - 2차 집계(B등급)가 함께 보이는 목록 상단은 '입결 자료'로 표기하고, 대학 원문 확인 숫자에만 개별 지표 라벨 부여
 * - getFastRowTier + 지연 평가(가시 40행만 full evaluateSusi)로 25,253행 모바일 검색 지연 대폭 단축
 */

import {
  evaluateSusi,
  getPreSortedRowPlan,
  TIER_META,
  getDataYearMeta,
} from "../core/evaluator.js";
import { COHORT_SCALE_GUIDE } from "../core/converter.js";
import {
  getOrBuildRowSearchIndex,
  getOrBuildUnivMap,
  tokenizeQuery,
  matchIndexedBlob,
  matchUnifiedSearch,
  matchesAdvancedFilters,
} from "../core/search.js";
import { renderSafeExternalLink } from "../core/security.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { renderHolisticReviewSection } from "./holisticReviewSection.js";
import {
  renderDocShell,
  renderDocSectionHead,
  renderCutoffCard,
  renderAdvancedFilterPanel,
  renderPartialErrorCard,
  renderResultCaveatFooter,
} from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

const REGIONS = [
  "전체",
  "부산·울산·경남",
  "대구·경북",
  "대전·세종·충청",
  "광주·전라",
  "강원",
  "경기·인천",
  "서울",
  "제주",
];

function formatPendingName(u) {
  return u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name;
}

function compareFastEntries(a, b) {
  const oDiff = TIER_META[a.tier].order - TIER_META[b.tier].order;
  if (oDiff !== 0) return oDiff;
  if (a.eval?.comparable && b.eval?.comparable && a.eval.diffFromCut70 != null && b.eval.diffFromCut70 != null) {
    return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
  }
  if ((b.row.year || 0) !== (a.row.year || 0)) return (b.row.year || 0) - (a.row.year || 0);
  if (a.row.confidenceGrade !== b.row.confidenceGrade) return a.row.confidenceGrade === "A" ? -1 : 1;
  if (a.row.univName !== b.row.univName) return a.row.univName < b.row.univName ? -1 : 1;
  return a.row.dept < b.row.dept ? -1 : a.row.dept > b.row.dept ? 1 : 0;
}

export function renderSusiResultsSection(state, data) {
  const loadStatus = data?._loadStatus || {};
  if (loadStatus.susi?.status === "error") {
    return renderPartialErrorCard("susi", "수시 입결 자료", loadStatus.susi.error);
  }

  const { scale, gpa, track, susiFilter } = state;
  const isHakjongOnly = susiFilter.admType === "학종";
  const allRows = data.susi || [];
  const tokens = tokenizeQuery(susiFilter.query);
  const index = tokens.length > 0 ? getOrBuildRowSearchIndex(allRows) : null;
  const univMap = getOrBuildUnivMap(data.universities);

  const tierCounts = {
    above: 0,
    near: 0,
    below_near: 0,
    below: 0,
    boundary_hold: 0,
    hakjong_ref: 0,
    uncomparable: 0,
    pending: 0,
    comparableTotal: 0,
    total: 0,
  };
  const yearCounts = {};
  const campusSet = new Set();
  const plan = getPreSortedRowPlan(allRows, "susi");
  const displayLimit = susiFilter.limit || 20;
  const wantTier = susiFilter.tier || "전체";
  const fastMode = !plan.hasFormulaVerified;
  const filteredEntries = [];
  let filteredTotal = 0;

  for (let k = 0; k < plan.indices.length; k++) {
    const i = plan.indices[k];
    const row = allRows[i];
    if (susiFilter.region !== "전체" && row.region !== susiFilter.region) continue;
    if (susiFilter.admType !== "전체" && row.admissionType !== susiFilter.admType) continue;
    if (susiFilter.year && susiFilter.year !== "전체" && String(row.year) !== String(susiFilter.year)) continue;
    if (susiFilter.onlyMyTrack && track && row.track !== "공통" && row.track !== track) continue;
    if (index && !matchIndexedBlob(index[i], tokens)) continue;
    if (!matchesAdvancedFilters(row, susiFilter, univMap)) continue;

    if (row.year) yearCounts[row.year] = (yearCounts[row.year] || 0) + 1;
    campusSet.add(row.univId);

    const fastTier = plan.tiers[i];
    let tier = fastTier;
    let ev = null;
    if (fastTier === null) {
      ev = evaluateSusi(gpa, scale, row);
      tier = ev.tier;
    }

    tierCounts[tier] = (tierCounts[tier] || 0) + 1;
    tierCounts.total += 1;
    if (tier === "above" || tier === "near" || tier === "below_near" || tier === "below") {
      tierCounts.comparableTotal += 1;
    }

    if (wantTier === "전체" || tier === wantTier) {
      filteredTotal += 1;
      if (!fastMode || filteredEntries.length < displayLimit) {
        filteredEntries.push({ row, tier, eval: ev });
      }
    }
  }

  if (!fastMode) {
    filteredEntries.sort(compareFastEntries);
  }

  const visibleSlice = fastMode ? filteredEntries : filteredEntries.slice(0, displayLimit);
  const visibleRows = visibleSlice.map((entry) => ({
    row: entry.row,
    eval: entry.eval || evaluateSusi(gpa, scale, entry.row),
  }));

  const yearSummary = {
    counts: yearCounts,
    years: Object.keys(yearCounts).map(Number).sort((a, b) => b - a),
  };
  const matchedCampuses = campusSet.size;

  const pendingUnivs = (data.universities || []).filter((u) => {
    if (u.hasSusiData) return false;
    if (susiFilter.region !== "전체" && u.region !== susiFilter.region) return false;
    if (susiFilter.query && !matchUnifiedSearch(`${u.name} ${u.campus} ${u.region} ${u.sido}`, susiFilter.query, u.id)) {
      return false;
    }
    return true;
  });

  const hasActiveFilter =
    susiFilter.region !== "전체" ||
    susiFilter.admType !== "전체" ||
    (susiFilter.year && susiFilter.year !== "전체") ||
    susiFilter.tier !== "전체" ||
    !susiFilter.onlyMyTrack ||
    Boolean(susiFilter.query) ||
    (susiFilter.campus && susiFilter.campus !== "전체") ||
    (susiFilter.eligibility && susiFilter.eligibility !== "전체") ||
    (susiFilter.statKind && susiFilter.statKind !== "전체") ||
    (susiFilter.unit && susiFilter.unit !== "전체") ||
    (susiFilter.sampleStatus && susiFilter.sampleStatus !== "전체");

  const yearDistHtml =
    yearSummary.years.length > 0
      ? `<div class="year-summary-strip" aria-label="수시 수록 입결 학년도 분포">
          <span class="year-summary-label">학년도 구분</span>
          ${yearSummary.years
            .map((y) => {
              const ym = getDataYearMeta(y);
              return `<span class="year-badge year-badge-${ym.tone} tabular">${escapeHtml(ym.label)} ${yearSummary.counts[y].toLocaleString()}건</span>`;
            })
            .join("")}
          <span class="source-caption tabular">· 수록 캠퍼스 ${matchedCampuses}곳</span>
        </div>`
      : "";

  const tileSpecs = [
    ["above", "● 과거 기준 위", tierCounts.above],
    ["near", "◆ 과거 기준 근처", tierCounts.near],
    ["below_near", "▲ 과거 기준 다소 아래", tierCounts.below_near],
    ["below", "★ 과거 기준 아래", tierCounts.below],
  ];

  return `
    ${
      tierCounts.comparableTotal > 0
        ? `<div class="tier-summary-grid no-print" role="group" aria-label="동일 공식 확인 행 구간별 필터">
            ${tileSpecs
              .map(([k, label, cnt]) => {
                const selected = susiFilter.tier === k;
                return `
              <button type="button" class="tier-tile tier-tile-${k} ${selected ? "is-selected" : ""}" data-action="susi-tier-btn" data-val="${selected ? "전체" : k}" aria-pressed="${selected}">
                <span class="tier-badge badge-${k}">${label}</span>
                <span class="tier-count">${cnt}건</span>
              </button>`;
              })
              .join("")}
          </div>`
        : ""
    }

    <div class="status-chips-row no-print" role="group" aria-label="비교 보류·단순 참고 분류 필터">
      <button type="button" class="link-btn ${susiFilter.tier === "uncomparable" ? "is-active" : ""}" data-action="susi-tier-btn" data-val="${susiFilter.tier === "uncomparable" ? "전체" : "uncomparable"}">
        ○ 직접 비교 불가 · 단순 참고 ${tierCounts.uncomparable.toLocaleString()}건
      </button>
      ${
        tierCounts.boundary_hold > 0
          ? `<button type="button" class="link-btn ${susiFilter.tier === "boundary_hold" ? "is-active" : ""}" data-action="susi-tier-btn" data-val="${susiFilter.tier === "boundary_hold" ? "전체" : "boundary_hold"}">
              ◈ 경계 · 단일 판정 보류 ${tierCounts.boundary_hold}건
            </button>`
          : ""
      }
      ${
        tierCounts.hakjong_ref > 0
          ? `<button type="button" class="link-btn ${susiFilter.tier === "hakjong_ref" ? "is-active" : ""}" data-action="susi-tier-btn" data-val="${susiFilter.tier === "hakjong_ref" ? "전체" : "hakjong_ref"}">
              ◎ 학종 교과 성적 참고 ${tierCounts.hakjong_ref}건
            </button>`
          : ""
      }
      <button type="button" class="link-btn ${susiFilter.tier === "pending" ? "is-active" : ""}" data-action="susi-tier-btn" data-val="${susiFilter.tier === "pending" ? "전체" : "pending"}">
        – 컷 미공개 ${tierCounts.pending.toLocaleString()}건
      </button>
    </div>

    ${yearDistHtml}

    ${
      isHakjongOnly
        ? `<div class="notice-bar notice-info">
            <span>${ICONS.alert}</span>
            <span><strong>학종(학생부종합) 안내</strong> — ${escapeHtml(GLOSSARY.hakjongTop.plain)}</span>
          </div>`
        : ""
    }

    <section aria-label="수시 입결 자료 목록">
      <div class="section-head-between mb-12">
        <h2 class="section-title no-margin">수시 입결 자료 (${filteredTotal.toLocaleString()}건 · 수록 캠퍼스 ${matchedCampuses}곳)</h2>
        <div class="inline-actions-wrap no-print">
          ${
            susiFilter.tier !== "전체"
              ? `<button type="button" class="link-btn" data-action="susi-tier-btn" data-val="전체">구간 필터 해제</button>`
              : ""
          }
          ${
            hasActiveFilter
              ? `<button type="button" class="link-btn" data-action="susi-reset-filters">필터 초기화</button>`
              : ""
          }
        </div>
      </div>

      ${
        visibleRows.length === 0
          ? `<div class="card empty-state-card" data-empty-bridge="doc-search">
              <p class="empty-state-title">조건에 맞는 수시 입결 자료가 없어요.</p>
              <p class="source-caption no-margin">빈 화면에서 멈추지 않도록 대학·학과 검색 문서형으로 바로 찾거나 필터를 초기화해 보세요.</p>
              <div class="empty-actions">
                <button type="button" class="btn-primary" data-action="open-doc-search" data-query="${escapeHtml(susiFilter.query || "")}">대학·학과 검색 문서형으로 찾기 →</button>
                ${susiFilter.onlyMyTrack ? `<button type="button" class="btn-secondary" data-action="susi-relax-track">문과·이과 전체로 넓히기</button>` : ""}
                ${hasActiveFilter ? `<button type="button" class="btn-secondary" data-action="susi-reset-filters">필터 전체 초기화</button>` : ""}
              </div>
            </div>`
          : `<div class="results-list">
              ${visibleRows.map((item) => renderCutoffCard(item, state, "susi", susiFilter.query)).join("")}
            </div>`
      }

      ${
        filteredTotal > displayLimit
          ? `<div class="mt-16 no-print">
              <button type="button" class="btn-secondary full-width" data-action="susi-load-more">
                더 보기 (20개 추가 · ${(filteredTotal - displayLimit).toLocaleString()}건 남음)
              </button>
            </div>`
          : ""
      }
    </section>

    <section class="card" aria-label="수시 입결 미수록 대학 정보">
      <h2 class="section-title">수시 입결 미수록 대학 정보 (${pendingUnivs.length}개 캠퍼스)</h2>
      <p class="source-caption mb-14">
        전체 대학 정보(${(data.universities || []).length}개 캠퍼스) 중 수시 입결이 아직 수록되지 않은 캠퍼스예요. 지어낸 숫자를 넣지 않고 입학처 원문 링크만 안내합니다.
      </p>
      ${
        pendingUnivs.length === 0
          ? `<p class="source-caption empty-subtle-box">현재 검색·지역 조건에 해당하는 수시 입결 미수록 대학은 없어요.</p>`
          : `<div class="pending-grid">
              ${pendingUnivs
                .slice(0, susiFilter.showAllPending ? 250 : 12)
                .map(
                  (u) => `
                <div class="pending-card">
                  <div>
                    <div class="pending-univ-name">${escapeHtml(formatPendingName(u))}</div>
                    <div class="source-caption">${escapeHtml(u.region)} · ${escapeHtml(u.sido)} · ${escapeHtml(u.type)}</div>
                  </div>
                  <div class="pending-actions">
                    <span class="tier-badge badge-pending">입결 미수록</span>
                    ${
                      u.admissionUrl
                        ? renderSafeExternalLink(u.admissionUrl, "입학처", {
                            className: "link-btn",
                            ariaLabel: `${u.name} 입학처 새 창에서 열기`,
                          })
                        : ""
                    }
                  </div>
                </div>`
                )
                .join("")}
            </div>
            ${
              pendingUnivs.length > 12 && !susiFilter.showAllPending
                ? `<button type="button" class="btn-secondary no-print full-width mt-12" data-action="susi-show-all-pending">
                    입결 미수록 대학 더 보기 (${pendingUnivs.length}개 전체)
                  </button>`
                : ""
            }`
      }
    </section>
  `;
}

export function renderSusiView(state, data) {
  const { scale, gpa, track, susiFilter } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  const isHakjongOnly = susiFilter.admType === "학종";
  const meta = data.cutoffsMeta || {};
  const susiTotal = meta.susiTotal || (data.susi || []).length;
  const susiCampuses = meta.susiCampusCount || new Set((data.susi || []).map((r) => r.univId)).size;
  const withMetrics = meta.susiWithMetrics ?? null;
  const legacyCut70 = meta.susiJudgable ?? null;
  const formulaVerified = meta.susiFormulaVerified ?? 0;

  const susiBody = `
      <section id="sec-susi-filter" class="doc-section filter-panel no-print" aria-label="수시 검색 및 지역·전형 필터">
        ${renderDocSectionHead("01", "검색 · 지역 · 전형 필터")}
        <div class="search-input-wrap">
          ${ICONS.search}
          <label class="sr-only" for="susi-search">수시 대학명, 학과명, 초성 복합 검색</label>
          <input type="search" id="susi-search" class="search-input" value="${escapeHtml(susiFilter.query)}" placeholder="복합·초성 검색 (예: 이화여대 간호, 부산대 기계공학과, 연세대 물리학과)" data-action="susi-search" />
          <button type="button" id="susi-search-clear" class="search-clear-btn" data-action="susi-clear-search" aria-label="검색어 지우기" ${susiFilter.query ? "" : "hidden"}>×</button>
        </div>

        <div>
          <span class="field-label-dark">지역 선택 (전국 8권역)</span>
          <div class="region-scroll" role="group" aria-label="지역 필터">
            ${REGIONS.map(
              (r) =>
                `<button type="button" class="filter-chip ${susiFilter.region === r ? "is-active" : ""}" data-action="susi-region" data-val="${r}" aria-pressed="${susiFilter.region === r}">${r}</button>`
            ).join("")}
          </div>
        </div>

        <div class="inline-controls">
          <div>
            <label class="field-label-dark" for="susi-adm-select">전형 구분</label>
            <select id="susi-adm-select" class="select-light" data-action="susi-adm-type">
              <option value="전체" ${susiFilter.admType === "전체" ? "selected" : ""}>수시 전체 (교과·학종·논술·실기)</option>
              <option value="교과" ${susiFilter.admType === "교과" ? "selected" : ""}>학생부교과</option>
              <option value="학종" ${susiFilter.admType === "학종" ? "selected" : ""}>학생부종합 (교과 성적 참고)</option>
              <option value="논술" ${susiFilter.admType === "논술" ? "selected" : ""}>논술 (단순 참고)</option>
              <option value="실기" ${susiFilter.admType === "실기" ? "selected" : ""}>실기·특기자 (단순 참고)</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="susi-year-select">입결 학년도 구분</label>
            <select id="susi-year-select" class="select-light" data-action="susi-year">
              <option value="전체" ${!susiFilter.year || susiFilter.year === "전체" ? "selected" : ""}>전체 학년도 (2026·2025·2024)</option>
              <option value="2026" ${String(susiFilter.year) === "2026" ? "selected" : ""}>2026학년도만</option>
              <option value="2025" ${String(susiFilter.year) === "2025" ? "selected" : ""}>2025학년도 자료만</option>
              <option value="2024" ${String(susiFilter.year) === "2024" ? "selected" : ""}>2024학년도 자료만</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="susi-track-select">계열 보기</label>
            <select id="susi-track-select" class="select-light" data-action="susi-track-toggle">
              <option value="mine" ${susiFilter.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track || "미선택")}·공통)만</option>
              <option value="all" ${!susiFilter.onlyMyTrack ? "selected" : ""}>문과·이과 전체 보기</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="susi-tier-select">비교 상태 필터</label>
            <select id="susi-tier-select" class="select-light" data-action="susi-tier">
              <option value="전체" ${susiFilter.tier === "전체" ? "selected" : ""}>전체 보기</option>
              <option value="uncomparable" ${susiFilter.tier === "uncomparable" ? "selected" : ""}>직접 비교 불가 · 단순 참고</option>
              <option value="boundary_hold" ${susiFilter.tier === "boundary_hold" ? "selected" : ""}>경계 · 단일 판정 보류</option>
              <option value="hakjong_ref" ${susiFilter.tier === "hakjong_ref" ? "selected" : ""}>교과 성적 참고 (학종)</option>
              <option value="above" ${susiFilter.tier === "above" ? "selected" : ""}>과거 기준 위 (공식 확인)</option>
              <option value="near" ${susiFilter.tier === "near" ? "selected" : ""}>과거 기준 근처 (공식 확인)</option>
              <option value="below_near" ${susiFilter.tier === "below_near" ? "selected" : ""}>과거 기준 다소 아래 (공식 확인)</option>
              <option value="below" ${susiFilter.tier === "below" ? "selected" : ""}>과거 기준 아래 (공식 확인)</option>
              <option value="pending" ${susiFilter.tier === "pending" ? "selected" : ""}>컷 미공개 · 참고</option>
            </select>
          </div>
        </div>

        ${renderAdvancedFilterPanel("susi", susiFilter, "susi")}
      </section>

      <details class="card no-print">
        <summary class="details-summary-btn">
          내 참고 내신 입력 (선택 사항 · ${hasGpa ? `${state.isExampleScoreMode ? "[예시] " : ""}${scale}등급제 ${gpa.toFixed(2)}등급` : "미입력"})
        </summary>
        <div class="input-grid-2 mt-12">
          <div>
            <span class="field-label-dark">내신 체제 (${escapeHtml(COHORT_SCALE_GUIDE)})</span>
            <div class="segmented segmented-light" role="group" aria-label="내신 체제">
              <button type="button" class="seg-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5" aria-pressed="${scale === "5"}">5등급제</button>
              <button type="button" class="seg-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9" aria-pressed="${scale === "9"}">9등급제</button>
            </div>
          </div>
          <div>
            <label class="field-label-dark" for="susi-gpa-input">내 평균 내신 (${scale}등급제 · 선택 입력)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="susi-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-gpa" />
                <span class="big-input-unit">등급</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
            </div>
          </div>
        </div>
      </details>

      <details class="guide-disclosure no-print">
        <summary>70%컷 뜻과 비교 차단 원칙 보기</summary>
        <div class="guide-disclosure-body">
          <p class="no-margin"><strong>비교 차단 원칙</strong> — ${escapeHtml(GLOSSARY.comparisonPolicy.plain)}</p>
          <p class="no-margin"><strong>70%컷 정의</strong> — ${escapeHtml(GLOSSARY.cut70.plain)}</p>
          ${
            withMetrics !== null
              ? `<p class="source-caption no-margin tabular">지표 보유 ${withMetrics.toLocaleString()}건 (70%컷 ${legacyCut70?.toLocaleString() || "-"}건) · 공식 환산 비교 가능 ${formulaVerified}건</p>`
              : ""
          }
        </div>
      </details>

      <div id="sec-susi-list" class="doc-section">
        ${renderDocSectionHead("02", "수시 입결 자료 목록")}
        <div id="susi-dynamic-area" class="stack">
          ${renderSusiResultsSection(state, data)}
        </div>
      </div>

      ${isHakjongOnly ? renderHolisticReviewSection(data.holisticReview, state.holisticUnivFilter || "전체") : ""}

      <div id="sec-susi-links" class="doc-section">
        ${renderDocSectionHead("03", "공식 안내 링크")}
        ${renderExternalLinksSection("susi", { susiType: susiFilter.admType })}
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-susi-filter", num: "01", label: "검색·필터" },
      { id: "sec-susi-list", num: "02", label: "입결 목록" },
      { id: "sec-susi-links", num: "03", label: "공식 링크" },
    ],
    eyebrow: "수시 입결 자료 문서",
    title: "수시 입결 자료 탐색 · 과거 지표 참고",
    subtitle: `수시 입결 자료 ${susiTotal.toLocaleString()}건 · 수록 캠퍼스 ${susiCampuses}곳을 대학별 원문과 함께 살펴보세요.`,
    badgeText: `수록 ${susiCampuses}곳`,
    bodyHtml: susiBody,
  });
}
