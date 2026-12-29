/**
 * 정시 입결 자료 탐색 뷰 (P0-01 / P0-02 / P1-05 / P2-07 고속 검색 최적화)
 * - 2차 집계(B등급)가 함께 보이는 목록 상단은 '입결 자료'로 표기하고, 대학 원문 확인 숫자에만 개별 지표 라벨 부여
 * - getFastRowTier + 지연 평가(가시 40행만 full evaluateJeongsi)로 7,559행 모바일 검색 지연 대폭 단축
 */

import {
  evaluateJeongsi,
  getPreSortedRowPlan,
  TIER_META,
  getDataYearMeta,
} from "../core/evaluator.js";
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

export function renderJeongsiResultsSection(state, data) {
  const loadStatus = data?._loadStatus || {};
  if (loadStatus.jeongsi?.status === "error") {
    return renderPartialErrorCard("jeongsi", "정시 입결 자료", loadStatus.jeongsi.error);
  }

  const { pct, engGrade, track, jeongsiFilter } = state;
  const allRows = data.jeongsi || [];
  const tokens = tokenizeQuery(jeongsiFilter.query);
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
  const plan = getPreSortedRowPlan(allRows, "jeongsi");
  const displayLimit = jeongsiFilter.limit || 20;
  const wantTier = jeongsiFilter.tier || "전체";
  const fastMode = !plan.hasFormulaVerified;
  const filteredEntries = [];
  let filteredTotal = 0;

  for (let k = 0; k < plan.indices.length; k++) {
    const i = plan.indices[k];
    const row = allRows[i];
    if (jeongsiFilter.region !== "전체" && row.region !== jeongsiFilter.region) continue;
    if (jeongsiFilter.group !== "전체" && row.group !== jeongsiFilter.group) continue;
    if (jeongsiFilter.year && jeongsiFilter.year !== "전체" && String(row.year) !== String(jeongsiFilter.year)) continue;
    if (jeongsiFilter.onlyMyTrack && track && row.track !== "공통" && row.track !== track) continue;
    if (index && !matchIndexedBlob(index[i], tokens)) continue;
    if (!matchesAdvancedFilters(row, jeongsiFilter, univMap)) continue;

    if (row.year) yearCounts[row.year] = (yearCounts[row.year] || 0) + 1;
    campusSet.add(row.univId);

    const fastTier = plan.tiers[i];
    let tier = fastTier;
    let ev = null;
    if (fastTier === null) {
      ev = evaluateJeongsi(pct, engGrade, row);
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
    eval: entry.eval || evaluateJeongsi(pct, engGrade, entry.row),
  }));

  const yearSummary = {
    counts: yearCounts,
    years: Object.keys(yearCounts).map(Number).sort((a, b) => b - a),
  };
  const matchedCampuses = campusSet.size;

  const pendingUnivs = (data.universities || []).filter((u) => {
    if (u.hasJeongsiData) return false;
    if (jeongsiFilter.region !== "전체" && u.region !== jeongsiFilter.region) return false;
    if (jeongsiFilter.query && !matchUnifiedSearch(`${u.name} ${u.campus} ${u.region} ${u.sido}`, jeongsiFilter.query, u.id)) {
      return false;
    }
    return true;
  });

  const hasActiveFilter =
    jeongsiFilter.region !== "전체" ||
    jeongsiFilter.group !== "전체" ||
    (jeongsiFilter.year && jeongsiFilter.year !== "전체") ||
    jeongsiFilter.tier !== "전체" ||
    !jeongsiFilter.onlyMyTrack ||
    Boolean(jeongsiFilter.query) ||
    (jeongsiFilter.campus && jeongsiFilter.campus !== "전체") ||
    (jeongsiFilter.eligibility && jeongsiFilter.eligibility !== "전체") ||
    (jeongsiFilter.statKind && jeongsiFilter.statKind !== "전체") ||
    (jeongsiFilter.unit && jeongsiFilter.unit !== "전체") ||
    (jeongsiFilter.sampleStatus && jeongsiFilter.sampleStatus !== "전체");

  const yearDistHtml =
    yearSummary.years.length > 0
      ? `<div class="year-summary-strip" aria-label="정시 수록 입결 학년도 분포">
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
        ? `<div class="tier-summary-grid no-print" role="group" aria-label="정시 공식 확인 행 구간별 필터">
            ${tileSpecs
              .map(([k, label, cnt]) => {
                const selected = jeongsiFilter.tier === k;
                return `
              <button type="button" class="tier-tile tier-tile-${k} ${selected ? "is-selected" : ""}" data-action="jeongsi-tier-btn" data-val="${selected ? "전체" : k}" aria-pressed="${selected}">
                <span class="tier-badge badge-${k}">${label}</span>
                <span class="tier-count">${cnt}건</span>
              </button>`;
              })
              .join("")}
          </div>`
        : ""
    }

    <div class="status-chips-row no-print" role="group" aria-label="정시 비교 불가·미공개 필터">
      <button type="button" class="link-btn ${jeongsiFilter.tier === "uncomparable" ? "is-active" : ""}" data-action="jeongsi-tier-btn" data-val="${jeongsiFilter.tier === "uncomparable" ? "전체" : "uncomparable"}">
        ○ 직접 비교 불가 · 단순 참고 ${tierCounts.uncomparable.toLocaleString()}건
      </button>
      <button type="button" class="link-btn ${jeongsiFilter.tier === "pending" ? "is-active" : ""}" data-action="jeongsi-tier-btn" data-val="${jeongsiFilter.tier === "pending" ? "전체" : "pending"}">
        – 컷 미공개 ${tierCounts.pending.toLocaleString()}건
      </button>
    </div>

    ${yearDistHtml}

    <section aria-label="정시 입결 자료 목록">
      <div class="section-head-between mb-12">
        <h2 class="section-title no-margin">정시 입결 자료 (${filteredTotal.toLocaleString()}건 · 수록 캠퍼스 ${matchedCampuses}곳)</h2>
        <div class="inline-actions-wrap no-print">
          ${
            jeongsiFilter.tier !== "전체"
              ? `<button type="button" class="link-btn" data-action="jeongsi-tier-btn" data-val="전체">구간 필터 해제</button>`
              : ""
          }
          ${
            hasActiveFilter
              ? `<button type="button" class="link-btn" data-action="jeongsi-reset-filters">필터 초기화</button>`
              : ""
          }
        </div>
      </div>

      ${
        visibleRows.length === 0
          ? `<div class="card empty-state-card" data-empty-bridge="doc-search">
              <p class="empty-state-title">조건에 맞는 정시 입결 자료가 없어요.</p>
              <p class="source-caption no-margin">빈 화면에서 멈추지 않도록 대학·학과 검색 문서형으로 바로 찾거나 필터를 초기화해 보세요.</p>
              <div class="empty-actions">
                <button type="button" class="btn-primary" data-action="open-doc-search" data-query="${escapeHtml(jeongsiFilter.query || "")}">대학·학과 검색 문서형으로 찾기 →</button>
                ${jeongsiFilter.onlyMyTrack ? `<button type="button" class="btn-secondary" data-action="jeongsi-relax-track">문과·이과 전체로 넓히기</button>` : ""}
                ${hasActiveFilter ? `<button type="button" class="btn-secondary" data-action="jeongsi-reset-filters">필터 전체 초기화</button>` : ""}
              </div>
            </div>`
          : `<div class="results-list">
              ${visibleRows.map((item) => renderCutoffCard(item, state, "jeongsi", jeongsiFilter.query)).join("")}
            </div>`
      }

      ${
        filteredTotal > displayLimit
          ? `<div class="mt-16 no-print">
              <button type="button" class="btn-secondary full-width" data-action="jeongsi-load-more">
                더 보기 (20개 추가 · ${(filteredTotal - displayLimit).toLocaleString()}건 남음)
              </button>
            </div>`
          : ""
      }
    </section>

    <section class="card" aria-label="정시 입결 미수록 대학 정보">
      <h2 class="section-title">정시 입결 미수록 대학 정보 (${pendingUnivs.length}개 캠퍼스)</h2>
      <p class="source-caption mb-14">
        전체 대학 정보(${(data.universities || []).length}개 캠퍼스) 중 정시 입결이 아직 수록되지 않은 캠퍼스예요. 입학처 원문에서 직접 확인하세요.
      </p>
      ${
        pendingUnivs.length === 0
          ? `<p class="source-caption empty-subtle-box">현재 검색·지역 조건에 해당하는 정시 입결 미수록 대학은 없어요.</p>`
          : `<div class="pending-grid">
              ${pendingUnivs
                .slice(0, jeongsiFilter.showAllPending ? 250 : 10)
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
              pendingUnivs.length > 10 && !jeongsiFilter.showAllPending
                ? `<button type="button" class="btn-secondary no-print full-width mt-12" data-action="jeongsi-show-all-pending">
                    입결 미수록 대학 더 보기 (${pendingUnivs.length}개 전체)
                  </button>`
                : ""
            }`
      }
    </section>
  `;
}

export function renderJeongsiView(state, data) {
  const { pct, engGrade, track, jeongsiFilter, subjPct } = state;
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const hasEng = typeof engGrade === "number" && Number.isFinite(engGrade);
  const meta = data.cutoffsMeta || {};
  const jeongsiTotal = meta.jeongsiTotal || (data.jeongsi || []).length;
  const jeongsiCampuses = meta.jeongsiCampusCount || new Set((data.jeongsi || []).map((r) => r.univId)).size;
  const withMetrics = meta.jeongsiWithMetrics ?? null;
  const legacyCut70 = meta.jeongsiJudgable ?? null;
  const formulaVerified = meta.jeongsiFormulaVerified ?? 0;

  const jeongsiBody = `
      <section id="sec-jeongsi-filter" class="doc-section filter-panel no-print" aria-label="정시 검색 및 필터">
        ${renderDocSectionHead("01", "검색 · 지역 · 모집군 필터")}
        <div class="search-input-wrap">
          ${ICONS.search}
          <label class="sr-only" for="jeongsi-search">정시 대학명, 학과명, 초성 복합 검색</label>
          <input type="search" id="jeongsi-search" class="search-input" value="${escapeHtml(jeongsiFilter.query)}" placeholder="복합·초성 검색 (예: 광운대 전자공학, 순천대 간호, 광주교대)" data-action="jeongsi-search" />
          <button type="button" id="jeongsi-search-clear" class="search-clear-btn" data-action="jeongsi-clear-search" aria-label="검색어 지우기" ${jeongsiFilter.query ? "" : "hidden"}>×</button>
        </div>

        <div>
          <span class="field-label-dark">지역 선택 (전국 8권역)</span>
          <div class="region-scroll" role="group" aria-label="정시 지역 필터">
            ${REGIONS.map(
              (r) =>
                `<button type="button" class="filter-chip ${jeongsiFilter.region === r ? "is-active" : ""}" data-action="jeongsi-region" data-val="${r}" aria-pressed="${jeongsiFilter.region === r}">${r}</button>`
            ).join("")}
          </div>
        </div>

        <div class="inline-controls">
          <div>
            <label class="field-label-dark" for="jeongsi-group-select">모집군 (가/나/다군)</label>
            <select id="jeongsi-group-select" class="select-light" data-action="jeongsi-group">
              <option value="전체" ${jeongsiFilter.group === "전체" ? "selected" : ""}>가·나·다군 전체</option>
              <option value="가" ${jeongsiFilter.group === "가" ? "selected" : ""}>가군만</option>
              <option value="나" ${jeongsiFilter.group === "나" ? "selected" : ""}>나군만</option>
              <option value="다" ${jeongsiFilter.group === "다" ? "selected" : ""}>다군만</option>
              <option value="군외" ${jeongsiFilter.group === "군외" ? "selected" : ""}>군외 (과기원 등)</option>
              <option value="미표기" ${jeongsiFilter.group === "미표기" ? "selected" : ""}>군 미표기 (요강확인)</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="jeongsi-year-select">입결 학년도 구분</label>
            <select id="jeongsi-year-select" class="select-light" data-action="jeongsi-year">
              <option value="전체" ${!jeongsiFilter.year || jeongsiFilter.year === "전체" ? "selected" : ""}>전체 학년도 (2026·2025·2024)</option>
              <option value="2026" ${String(jeongsiFilter.year) === "2026" ? "selected" : ""}>2026학년도만</option>
              <option value="2025" ${String(jeongsiFilter.year) === "2025" ? "selected" : ""}>2025학년도 자료만</option>
              <option value="2024" ${String(jeongsiFilter.year) === "2024" ? "selected" : ""}>2024학년도 자료만</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="jeongsi-track-select">계열 보기</label>
            <select id="jeongsi-track-select" class="select-light" data-action="jeongsi-track-toggle">
              <option value="mine" ${jeongsiFilter.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track || "미선택")}·공통)만</option>
              <option value="all" ${!jeongsiFilter.onlyMyTrack ? "selected" : ""}>문과·이과 전체 보기</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="jeongsi-tier-select">비교 상태 필터</label>
            <select id="jeongsi-tier-select" class="select-light" data-action="jeongsi-tier">
              <option value="전체" ${jeongsiFilter.tier === "전체" ? "selected" : ""}>전체 보기</option>
              <option value="uncomparable" ${jeongsiFilter.tier === "uncomparable" ? "selected" : ""}>직접 비교 불가 · 단순 참고</option>
              <option value="above" ${jeongsiFilter.tier === "above" ? "selected" : ""}>과거 기준 위 (공식 확인)</option>
              <option value="near" ${jeongsiFilter.tier === "near" ? "selected" : ""}>과거 기준 근처 (공식 확인)</option>
              <option value="below_near" ${jeongsiFilter.tier === "below_near" ? "selected" : ""}>과거 기준 다소 아래 (공식 확인)</option>
              <option value="below" ${jeongsiFilter.tier === "below" ? "selected" : ""}>과거 기준 아래 (공식 확인)</option>
              <option value="pending" ${jeongsiFilter.tier === "pending" ? "selected" : ""}>컷 미공개 · 참고</option>
            </select>
          </div>
        </div>

        ${renderAdvancedFilterPanel("jeongsi", jeongsiFilter, "jeongsi")}
      </section>

      <details class="card no-print">
        <summary class="details-summary-btn">
          내 참고 수능 백분위 입력 (선택 사항 · ${hasPct ? `${state.isExampleScoreMode ? "[예시] " : ""}${pct.toFixed(1)}%` : "미입력"}${hasEng ? ` · 영어 ${engGrade}등급` : ""})
        </summary>
        <div class="input-grid-2 mt-12">
          <div>
            <label class="field-label-dark" for="jeongsi-pct-input">국·수·탐 평균 백분위 (0~100% · 선택 입력)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="jeongsi-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${hasPct ? pct.toFixed(1) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="1" aria-label="백분위 1% 올리기">+</button>
            </div>
          </div>

          <div>
            <label class="field-label-dark" for="jeongsi-eng-select">영어 등급 (절대평가 1~9등급)</label>
            <select id="jeongsi-eng-select" class="select-light select-tall" data-action="set-eng">
              <option value="" ${!hasEng ? "selected" : ""}>미입력</option>
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                .map((g) => `<option value="${g}" ${engGrade === g ? "selected" : ""}>영어 ${g}등급</option>`)
                .join("")}
            </select>
          </div>
        </div>

        <details class="mt-10">
          <summary class="details-summary-btn">
            국어 · 수학 · 탐구 과목별로 따로 입력해서 단순 평균 계산하기
          </summary>
          <div class="inline-controls mt-10">
            <div>
              <label class="field-label-dark" for="pct-kor">국어 백분위</label>
              <input id="pct-kor" type="number" min="0" max="100" value="${subjPct?.kor ?? ""}" placeholder="미입력" class="select-light" data-action="subj-pct" data-subj="kor" />
            </div>
            <div>
              <label class="field-label-dark" for="pct-math">수학 백분위</label>
              <input id="pct-math" type="number" min="0" max="100" value="${subjPct?.math ?? ""}" placeholder="미입력" class="select-light" data-action="subj-pct" data-subj="math" />
            </div>
            <div>
              <label class="field-label-dark" for="pct-inq">탐구 평균 백분위</label>
              <input id="pct-inq" type="number" min="0" max="100" value="${subjPct?.inq ?? ""}" placeholder="미입력" class="select-light" data-action="subj-pct" data-subj="inq" />
            </div>
          </div>
        </details>
      </details>

      <details class="guide-disclosure no-print">
        <summary>수능 백분위 · 모집군 · 비교 원칙 보기</summary>
        <div class="guide-disclosure-body">
          <p class="no-margin"><strong>수능 백분위와 원척도 주의</strong> — ${escapeHtml(GLOSSARY.percentile.plain)}</p>
          <p class="no-margin"><strong>모집군 (가·나·다군 · 군외 예외)</strong> — ${escapeHtml(GLOSSARY.recruitmentGroup.plain)}</p>
          <p class="no-margin"><strong>비교 차단 원칙</strong> — 대학별 가중치·영어 환산·가산점이 확인되지 않은 행은 단순 평균 백분위와 직접 비교하지 않고 원문 지표만 보여드려요.</p>
          ${
            withMetrics !== null
              ? `<p class="source-caption no-margin tabular">지표 보유 ${withMetrics.toLocaleString()}건 (70%컷 ${legacyCut70?.toLocaleString() || "-"}건) · 공식 환산 비교 가능 ${formulaVerified}건</p>`
              : ""
          }
        </div>
      </details>

      <div id="sec-jeongsi-list" class="doc-section">
        ${renderDocSectionHead("02", "정시 입결 자료 목록")}
        <div id="jeongsi-dynamic-area" class="stack">
          ${renderJeongsiResultsSection(state, data)}
        </div>
      </div>

      <div id="sec-jeongsi-links" class="doc-section">
        ${renderDocSectionHead("03", "공식 안내 링크")}
        ${renderExternalLinksSection("jeongsi")}
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-jeongsi-filter", num: "01", label: "검색·필터" },
      { id: "sec-jeongsi-list", num: "02", label: "입결 목록" },
      { id: "sec-jeongsi-links", num: "03", label: "공식 링크" },
    ],
    eyebrow: "정시 입결 자료 문서",
    title: "정시 입결 자료 탐색 · 과거 지표 참고",
    subtitle: `정시 입결 자료 ${jeongsiTotal.toLocaleString()}건 · 수록 캠퍼스 ${jeongsiCampuses}곳을 대학별 원문과 함께 살펴보세요.`,
    badgeText: `수록 ${jeongsiCampuses}곳`,
    bodyHtml: jeongsiBody,
  });
}
