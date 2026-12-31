/**
 * 통합 전형 상세 · 목표 역산 (바텀업) 뷰 (P0-01 / P0-02 / P1-04 / P1-06 / P2-07 / P2-08 / 벤치마크24 P0·P1)
 *
 * - 바로 검색(entryOrigin="direct")과 처음이라면(entryOrigin="beginner") 두 입구 모두 이 동일 상세 뷰로 수렴!
 * - 전형별 '2027 지원 요건(올해 조건)' 카드와 '2026 등 과거 입결 영수증' 카드를 같은 제목 아래 두 장으로 분리!
 * - 연세대 서울 추천형: 2027 요강 PDF 25쪽(인쇄 19쪽) 원문 근거 + 추천 조항 예/아니오/모름 단독 체크 (전체 적격/합격 단정 금지)
 * - 논술·실기 전형까지 포함해 수록 범위를 정직하게 노출 ('모두 확인' 과장 금지)
 * - 2028 권장과목은 2027 지원 요건과 분리 + 권장/반영/지원 필수/학과 탐색 가이드 4개 필드 구분 + 학교 개설 별개 고지
 * - 상담용 복사 기본은 성적 제외(학과·전형·지원자격·질문·원문만), 예시 성적은 명시 버튼으로 분리
 * - 인라인 style 속성 0건 (엄격 CSP 준수)
 */

import {
  POPULAR_TARGETS,
  buildTargetCatalog,
  searchTargetCatalog,
  buildTargetReverseProfile,
  evaluateRecommendationClause,
} from "../core/bottomup.js";
import {
  FACT_NAMES_2027,
  FACT_LABELS_2027,
  NO_AUTO_LINK_POLICY,
} from "../core/officialRequirements2027.js";
import { formatConfidenceGrade, getDataYearMeta, formatMetricValue, formatMetricDefinitionTitle } from "../core/evaluator.js";
import { renderSafeExternalLink, sanitizeRowId, sanitizeUnivId } from "../core/security.js";
import { highlightSearchMatches, getEligibilityInfo, parseNaturalQuery } from "../core/search.js";
import { getSummaryCompareCounts } from "../core/summary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { renderCompactUniversityHolisticBox } from "./holisticReviewSection.js";
import {
  clampPctClass,
  sanitizeDisplayText,
  formatSourceDisplayText,
  renderDocShell,
  renderDocSectionHead,
  formatGroupBadge,
  renderMetricsCells,
  renderResultCaveatFooter,
} from "./cardHelpers.js";
import { to5 } from "../core/lampTree.js";
import { ICONS, escapeHtml } from "../icons.js";

let cachedCatalogRef = null;
let cachedCatalogLen = -1;
let cachedCatalog = [];

function getCatalog(data) {
  const curLen =
    (data?.susi?.length || 0) +
    (data?.jeongsi?.length || 0) +
    (data?.recommendedSubjects?.entries?.length || 0) +
    (data?.officialRequirements2027Index?.totalKeys || 0);
  if (cachedCatalogRef !== data || cachedCatalogLen !== curLen) {
    cachedCatalog = buildTargetCatalog(data);
    cachedCatalogRef = data;
    cachedCatalogLen = curLen;
  }
  return cachedCatalog;
}

export function renderBottomupSearchResults(state, data) {
  const query = (state.bottomup?.query || "").trim();
  if (!query) {
    return `
      <div class="bu-search-hint">
        예시로 <strong>"연세대 물리학과"</strong>, <strong>"상명대 천안"</strong>, <strong>"평택대 글로벌자율전공"</strong>, <strong>"광운대 전자공학"</strong>, 초성 <strong>"ㅂㅅㄷ"</strong>처럼 입력해 보세요.
      </div>
    `;
  }

  const isLoadingCutoffs =
    (data?.susi?.length || 0) === 0 &&
    (data?.jeongsi?.length || 0) === 0 &&
    (data?._loadStatus?.susi?.status === "loading" || data?._loadStatus?.jeongsi?.status === "loading");

  if (isLoadingCutoffs) {
    return `
      <div class="card empty-state-card" role="status">
        <p class="empty-state-title">전국 대학·전형 입결 데이터를 불러오는 중이에요…</p>
        <p class="source-caption no-margin">잠시 후 검색 결과가 자동으로 표시됩니다.</p>
      </div>
    `;
  }

  const parsed = parseNaturalQuery(query, data?.universities || []);
  const effectiveQuery = parsed.searchQuery || query;
  const catalog = getCatalog(data);
  const allHits = searchTargetCatalog(catalog, effectiveQuery, Infinity);
  const showAll = parsed.isUnivOnly;
  const limit = showAll ? allHits.length : Math.max(24, state.bottomup?.searchLimit || 24);
  const hits = allHits.slice(0, limit);
  const remaining = allHits.length - hits.length;

  if (allHits.length === 0) {
    return `
      <div class="card empty-state-card" data-empty-bridge="doc-search">
        <p class="empty-state-title">"${escapeHtml(query)}"에 맞는 대학·학과를 찾지 못했어요.</p>
        <p class="source-caption no-margin">대학 이름·학과·전형명을 짧게 띄어 써 보거나(예: 연세대 물리학과 추천형, 광운대 전자공학 논술), 아래 문서형 목록·예시 학과로 바로 이동해 보세요.</p>
        <div class="empty-actions">
          <button type="button" class="btn-secondary" data-action="bu-clear-search">검색어 지우기</button>
          <button type="button" class="btn-secondary" data-nav="susi">수시 입결 문서형 목록 보기</button>
          <button type="button" class="btn-secondary" data-nav="jeongsi">정시 입결 문서형 목록 보기</button>
        </div>
        <div class="quick-example-chips mt-10" aria-label="바로 열어볼 대표 학과">
          ${POPULAR_TARGETS.slice(0, 4)
            .map(
              (t) =>
                `<button type="button" class="quick-chip-btn" data-action="bu-select-target" data-univ-id="${escapeHtml(t.univId)}" data-dept="${escapeHtml(t.dept)}">${escapeHtml(t.label)}</button>`
            )
            .join("")}
        </div>
      </div>
    `;
  }

  return `
    <div class="bu-results-head">
      <h2 class="section-title no-margin">검색 결과 (${allHits.length}개${showAll ? " · 대학 전체 학과" : ""})</h2>
      <span class="source-caption">학과를 한 번 누르면 수록된 학년도·전형·군별 요건과 입결 자료가 열려요.</span>
    </div>
    <div class="bu-search-list" role="list" aria-label="목표 대학·학과 검색 결과">
      ${hits
        .map((item) => {
          const trackBits = [];
          if (item.official2027Total > 0) {
            const parts = [];
            if (item.official2027Complete > 0) parts.push(`전체 확인 ${item.official2027Complete}`);
            if (item.official2027Partial > 0) parts.push(`일부 확인 ${item.official2027Partial}`);
            trackBits.push(`2027 공식 요건(${parts.join(" · ")})`);
          }
          if (item.hasGyogwa) trackBits.push("교과 입결");
          if (item.hasHakjong) trackBits.push("학종 입결");
          if (item.hasNonsul) trackBits.push("논술 입결");
          if (item.hasSilgi) trackBits.push("실기 입결");
          if (item.hasJeongsi) trackBits.push("정시 입결");
          if (item.hasSubjects2028) trackBits.push("2028 권장과목");
          const safeUid = sanitizeUnivId(item.univId) || item.univId;
          const matchedRowId = item.matchedRow ? sanitizeRowId(item.matchedRow.id) || "" : "";
          const matchedTrackKind = item.matchedRow?.trackKind || "";
          const rowAttrs = matchedRowId
            ? ` data-row-id="${escapeHtml(matchedRowId)}" data-track-kind="${escapeHtml(matchedTrackKind)}"`
            : "";
          return `
            <button type="button" class="bu-search-item" data-action="bu-select-target" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(item.dept)}"${rowAttrs}>
              <div class="bu-search-item-main">
                <div class="bu-search-item-univ">${highlightSearchMatches(item.displayUniv, effectiveQuery)} · ${escapeHtml(item.region)}</div>
                <div class="bu-search-item-dept">${highlightSearchMatches(item.dept, effectiveQuery)}</div>
                ${
                  item.matchedRow
                    ? `<div class="bu-search-item-match">일치 전형: ${highlightSearchMatches(item.matchedRow.admissionName, effectiveQuery)}</div>`
                    : ""
                }
                <div class="bu-search-item-meta">${escapeHtml(trackBits.join(" · ") || "입학처 안내")}</div>
              </div>
              <span class="bu-search-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>
          `;
        })
        .join("")}
    </div>
    ${
      remaining > 0
        ? `<div class="mt-10 no-print">
            <button type="button" class="btn-secondary full-width" data-action="bu-search-more">더 보기 (${remaining}건 더 있음)</button>
          </div>`
        : ""
    }
  `;
}

function renderTrackSelector(card, trackKind) {
  if (!card || !Array.isArray(card.options) || card.options.length === 0) return "";
  const selectId = `bu-track-select-${trackKind}`;
  return `
    <div class="bu-track-selector no-print">
      <label class="field-label-dark" for="${selectId}">
        전형 · 학년도 · 지원자격 선택 (총 ${card.options.length}개 수록)
      </label>
      ${
        card.options.length > 1
          ? `<select id="${selectId}" class="select-light" data-action="bu-select-track" data-track-kind="${trackKind}">
              ${card.options
                .map(
                  (opt) =>
                    `<option value="${escapeHtml(opt.id)}" ${opt.id === card.row.id ? "selected" : ""}>${escapeHtml(sanitizeDisplayText(opt.label))} — ${escapeHtml(sanitizeDisplayText(opt.metricBrief))}</option>`
                )
                .join("")}
            </select>`
          : `<div class="source-caption">${escapeHtml(sanitizeDisplayText(card.options[0].label))}</div>`
      }
      <p class="source-caption mt-4 no-margin">${escapeHtml(sanitizeDisplayText(card.representativeReason))}</p>
    </div>
  `;
}

function renderOfficial2027SourceLinks(sources) {
  if (!Array.isArray(sources) || sources.length === 0) {
    return `<span class="source-caption">근거 출처 미확인</span>`;
  }
  return sources
    .slice(0, 3)
    .map((s) => {
      const locText = s.locatorText ? ` (${s.locatorText})` : "";
      const linkHtml = s.officialUrl
        ? renderSafeExternalLink(s.officialUrl, `${s.title || s.publisher || "2027 공식 요강"} ↗`, {
            className: "receipt-link",
            fallbackText: `${s.title || "공식 문서"} (보안 연결 미지원 · 대학 입학처에서 원문 직접 확인)`,
          })
        : `<span>${escapeHtml(s.title || s.publisher || "공식 요강")}</span>`;
      return `<span class="off27-source-chip">${linkHtml}${escapeHtml(locText)}</span>`;
    })
    .join(" ");
}

/**
 * [F01 2027 공식 전형 요건 독립 섹션 — 7,165개 전형 · 136캠퍼스]
 * - 2026 등 과거 입결과 절대 자동 연결하지 않고 독립 섹션으로 표시한다.
 * - 전체 확인과 일부 확인 전형을 명확히 구분한다.
 */
function renderOfficial2027Section(profile, state) {
  const off27 = profile.official2027;
  const recChoice = state.bottomup?.recommendationClauseChoice || null;

  if (!off27 || off27.status === "not_covered") {
    return `
      <section class="card off27-section off27-empty-card" data-section-role="official-requirements-2027" data-card-role="current-year-requirement" aria-label="2027학년도 공식 전형 요건">
        <div class="split-card-head">
          <span class="split-card-tag split-tag-req">2027 지원 요건 (올해 조건)</span>
          <span class="elig-pill elig-pill-unknown">2027 공식 요건 미수록 · 미확인</span>
        </div>
        <h2 class="section-title mt-8 mb-8">2027학년도 공식 전형 요건이 아직 수록되지 않았어요</h2>
        <p class="source-caption no-margin">
          ${escapeHtml(profile.displayUniv)} ${escapeHtml(profile.dept)}은(는) 현재 반영된 2027 공식 요건(136개 캠퍼스·7,165개 전형)에 수록되지 않아 <strong>미확인</strong> 상태로 유지합니다. 다른 캠퍼스나 2026 입결에서 임의로 복사·추정하지 않으므로 대학 입학처 2027 최종 모집요강을 직접 확인하세요.
        </p>
        ${
          profile.univ?.admissionUrl
            ? `<div class="mt-10">${renderSafeExternalLink(profile.univ.admissionUrl, `${profile.displayUniv} 입학처 요강 확인 ↗`, { className: "link-btn" })}</div>`
            : ""
        }
      </section>
    `;
  }

  if (off27.status === "chunk_pending") {
    return `
      <section class="card off27-section" data-section-role="official-requirements-2027" data-card-role="current-year-requirement" aria-label="2027학년도 공식 전형 요건 불러오는 중">
        <div class="split-card-head">
          <span class="split-card-tag split-tag-req">2027 지원 요건 (올해 조건)</span>
          <span class="off27-status-pill off27-pill-complete">전체 확인 ${off27.completeCount}건</span>
          ${off27.partialCount > 0 ? `<span class="off27-status-pill off27-pill-partial">일부 확인 ${off27.partialCount}건</span>` : ""}
        </div>
        <p class="source-caption mt-8 no-margin" role="status">
          2027 공식 전형 요건 ${off27.totalCount}건의 상세 근거를 불러오고 있어요…
        </p>
      </section>
    `;
  }

  const items = off27.items || [];

  return `
    <section class="off27-section stack" data-section-role="official-requirements-2027" data-card-role="current-year-requirement" aria-label="2027학년도 공식 전형 요건">
      <div class="section-head-between">
        <div>
          <h2 class="section-title no-margin">2027 지원 요건 (올해 조건) · 공식 요강 ${off27.totalCount}개 전형</h2>
          <p class="source-caption mt-4 no-margin">${escapeHtml(NO_AUTO_LINK_POLICY)}</p>
        </div>
        <div class="off27-summary-pills">
          <span class="off27-status-pill off27-pill-complete" data-complete-count="${off27.completeCount}">전체 확인 ${off27.completeCount}건</span>
          <span class="off27-status-pill off27-pill-partial" data-partial-count="${off27.partialCount}">일부 확인 ${off27.partialCount}건</span>
        </div>
      </div>

      <details class="guide-disclosure no-print">
        <summary>전체 확인과 일부 확인의 차이 보기</summary>
        <div class="guide-disclosure-body">
          <p class="no-margin">
            <strong>전체 확인</strong>은 9개 공식 항목의 근거가 확인되었거나 해당없음으로 정리된 전형이고, <strong>일부 확인</strong>은 미확인 항목이 남아 있는 전형이에요. 전체 확인 전형도 최신 변경공지나 예외 규정이 있을 수 있으니 지원 전 대학 입학처 모집요강을 꼭 확인해 주세요.
          </p>
        </div>
      </details>

      <div class="doc-table-card" data-official2027-summary-table="true">
        <table class="doc-table">
          <thead>
            <tr>
              <th scope="col">전형 구분</th>
              <th scope="col">반영 방법</th>
              <th scope="col">수능 최저 기준</th>
              <th scope="col">확인 상태</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map((item) => {
                const methodLine = item.facts.selectionMethod?.summaryLines?.[0] || item.facts.selectionMethod?.statusMeta?.badge || "요강 확인";
                const csatLine = item.facts.csatMinimum?.summaryLines?.[0] || item.facts.csatMinimum?.statusMeta?.badge || "요강 확인";
                const stPill = item.isComplete ? "전체 확인" : "일부 확인";
                return `
                  <tr>
                    <th scope="row" class="doc-row-key">${escapeHtml(item.key.trackId)}</th>
                    <td>${escapeHtml(sanitizeDisplayText(methodLine))}</td>
                    <td>${escapeHtml(sanitizeDisplayText(csatLine))}</td>
                    <td><span class="off27-status-pill ${item.isComplete ? "off27-pill-complete" : "off27-pill-partial"}">${escapeHtml(stPill)}</span></td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>

      <details class="doc-detail-cards-disclosure" data-detail-cards-collapse="official2027">
        <summary class="details-summary-btn">전형별 2027 공식 요건 상세 카드 펼치기 (${items.length}개 전형 · 추천 조항 확인)</summary>
        <div class="off27-grid mt-12">
        ${items
          .map((item) => {
            const seasonLabel = item.key.season === "jeongsi"
              ? `정시 · ${item.key.group === "정시" ? "정시" : `${item.key.group}군`}`
              : "수시";
            const statusCls = item.isComplete ? "off27-card-complete" : "off27-card-partial";
            const pillCls = item.isComplete ? "off27-pill-complete" : "off27-pill-partial";
            const statusText = item.isComplete
              ? `전체 확인 (${item.factCounts.verified}확인 · ${item.factCounts.notApplicable}해당없음)`
              : `일부 확인 (미확인 ${item.factCounts.unknown}개 포함)`;

            const clauseEval = item.requiresRecommendation
              ? evaluateRecommendationClause(recChoice, {
                  univName: profile.displayUniv,
                  trackName: item.key.trackId,
                  recommendationLimit: item.recommendationLimit,
                })
              : null;

            const highlightKeys = ["eligibility", "recommendation", "selectionMethod", "csatMinimum", "quota"];
            const unknownLabels = item.unknownFields.map((fk) => FACT_LABELS_2027[fk] || fk);

            return `
              <article
                class="card off27-card ${statusCls}"
                data-card-role="official-requirement-2027"
                data-catalog-status="${escapeHtml(item.catalogStatus)}"
                data-track-id="${escapeHtml(item.key.trackId)}"
                data-season="${escapeHtml(item.key.season)}"
                data-group="${escapeHtml(item.key.group)}"
                data-auto-linked-past="false"
              >
                <div class="split-card-head">
                  <div class="off27-head-badges">
                    <span class="split-card-tag split-tag-req">2027 ${escapeHtml(seasonLabel)}</span>
                    <span class="off27-status-pill ${pillCls}" data-key-verification="${escapeHtml(item.catalogStatus)}">${escapeHtml(statusText)}</span>
                    ${item.requiresRecommendation ? `<span class="elig-pill elig-pill-required">학교장 추천 필요</span>` : ""}
                  </div>
                </div>

                <h3 class="off27-track-title">${escapeHtml(item.key.trackId)}</h3>

                ${
                  !item.isComplete && unknownLabels.length > 0
                    ? `<div class="notice-bar notice-warn mt-8" data-partial-warning="true">
                        <span>${ICONS.alert}</span>
                        <span><strong>일부 확인 전형 — 미확인 항목(${unknownLabels.length}개):</strong> ${escapeHtml(unknownLabels.join(", "))}. 미확인 항목은 임의로 추정하지 말고 대학 입학처 2027 모집요강을 직접 확인하세요.</span>
                      </div>`
                    : ""
                }

                ${
                  item.requiresRecommendation && clauseEval
                    ? `<div class="rec-clause-box no-print mt-10" data-rec-clause-box="true">
                        <div class="rec-clause-title">소속 고교장 추천 조항 단독 확인 — ${escapeHtml(item.key.trackId)} (전체 적격·합격 판정 아님)</div>
                        <div class="rec-clause-btns" role="group" aria-label="고교장 추천 가능 여부 선택">
                          <button type="button" class="rec-clause-btn ${recChoice === "yes" ? "is-active" : ""}" data-action="bu-rec-clause" data-val="yes" aria-pressed="${recChoice === "yes"}">예 (추천 가능)</button>
                          <button type="button" class="rec-clause-btn ${recChoice === "no" ? "is-active" : ""}" data-action="bu-rec-clause" data-val="no" aria-pressed="${recChoice === "no"}">아니오 (추천 불가)</button>
                          <button type="button" class="rec-clause-btn ${recChoice === "unknown" ? "is-active" : ""}" data-action="bu-rec-clause" data-val="unknown" aria-pressed="${recChoice === "unknown"}">모름 (학교 문의 필요)</button>
                        </div>
                        <div class="rec-clause-result rec-clause-${escapeHtml(clauseEval.clauseStatus)}">
                          <strong>${escapeHtml(clauseEval.badge)}</strong> — ${escapeHtml(clauseEval.message)}
                        </div>
                      </div>`
                    : ""
                }

                <div class="doc-table-card mt-10">
                  <table class="doc-table off27-fact-table">
                    <tbody>
                      ${highlightKeys
                        .map((fk) => {
                          const f = item.facts[fk];
                          return `
                            <tr class="off27-fact-row off27-fact-${escapeHtml(f.statusMeta.tone)}" data-fact-key="${escapeHtml(fk)}" data-fact-status="${escapeHtml(f.status)}">
                              <th scope="row" class="doc-row-key">
                                <span>${escapeHtml(f.label)}</span>
                                <span class="off27-fact-pill off27-fact-pill-${escapeHtml(f.statusMeta.tone)}">${escapeHtml(f.statusMeta.badge)}</span>
                              </th>
                              <td>
                                ${f.summaryLines.slice(0, 3).map((ln) => `<p class="off27-fact-line">${escapeHtml(ln)}</p>`).join("")}
                              </td>
                            </tr>
                          `;
                        })
                        .join("")}
                    </tbody>
                  </table>
                </div>

                <details class="off27-details mt-10">
                  <summary class="details-summary-btn">9개 공식 요건 항목·비고·원문 쪽수 근거 전체 보기 (반영교과 · 필수응시과목·예외 · 감점 · 일정)</summary>
                  <div class="off27-all-facts mt-10">
                    ${FACT_NAMES_2027.map((fk) => {
                      const f = item.facts[fk];
                      return `
                        <div class="off27-detail-row" data-detail-fact="${escapeHtml(fk)}" data-fact-status="${escapeHtml(f.status)}">
                          <div class="off27-fact-head">
                            <strong>${escapeHtml(f.label)}</strong>
                            <span class="off27-fact-pill off27-fact-pill-${escapeHtml(f.statusMeta.tone)}">${escapeHtml(f.statusMeta.badge)}</span>
                          </div>
                          <ul class="off27-detail-lines">
                            ${f.summaryLines.map((ln) => `<li>${escapeHtml(ln)}</li>`).join("")}
                          </ul>
                          <div class="off27-sources-list">${renderOfficial2027SourceLinks(f.sources)}</div>
                        </div>
                      `;
                    }).join("")}
                  </div>
                </details>

                ${
                  item.amendments.length > 0
                    ? `<div class="off27-amend-box mt-10" data-amendments-count="${item.amendments.length}">
                        <strong>2027 요건 개정 이력 (${item.amendments.length}건)</strong>
                        <ul>
                          ${item.amendments
                            .map(
                              (am) =>
                                `<li><strong>${escapeHtml(FACT_LABELS_2027[am.field] || am.field)}</strong> (${escapeHtml(am.verifiedAt || "")}): ${escapeHtml(am.reason || "공식 정정 공지 반영")}</li>`
                            )
                            .join("")}
                        </ul>
                      </div>`
                    : ""
                }

                <div class="split-req-meta mt-10">
                  <div class="off27-sources-list">
                    <span class="source-caption">주요 근거:</span> ${renderOfficial2027SourceLinks(item.facts.eligibility?.sources?.length ? item.facts.eligibility.sources : item.sourcesList)}
                  </div>
                </div>
              </article>
            `;
          })
          .join("")}
        </div>
      </details>
    </section>
  `;
}

/**
 * [벤치마크24 P0] 과거 입결 결과 & 입결 영수증 카드 (2027 공식 전형 ID와 자동 연결 안 함)
 */
function renderPastResultCard(card, state, kind = "susi", extraBodyHtml = "") {
  const { row, eval: ev, gapSentence } = card;
  const safeId = sanitizeRowId(row.id) || "";
  const isSaved = state.savedIds.includes(safeId);
  const isCompared = Array.isArray(state.compareIds) && state.compareIds.includes(safeId);
  const yearMeta = getDataYearMeta(row.year);
  const gradeLabel = formatConfidenceGrade(row.confidenceGrade || "B");
  const pastElig = getEligibilityInfo(row);

  return `
    <div class="split-card split-card-past" data-card-role="past-cutoff-result" data-row-id="${escapeHtml(safeId)}" data-result-year="${escapeHtml(String(row.year))}" data-auto-linked-2027="false">
      <div class="split-card-head">
        <span class="split-card-tag split-tag-past">${escapeHtml(yearMeta.label)} 과거 입결 · 출처 안내</span>
        <span class="tier-badge badge-${escapeHtml(ev.tier)}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="result-submeta mb-8">
        <span class="year-badge year-badge-${yearMeta.tone} tabular">${escapeHtml(yearMeta.badgeLabel)}</span>
        <span class="elig-pill elig-pill-${escapeHtml(pastElig.tone)}">${escapeHtml(pastElig.shortBadge)}</span>
        <span>${escapeHtml(gradeLabel)}</span>
        ${ev.boundaryHold ? `<span class="boundary-pill">경계 · 단일 판정 보류</span>` : ""}
      </div>

      ${renderMetricsCells(row, kind, ev)}

      <div class="verdict-box verdict-${escapeHtml(ev.tier)} mt-10">
        <div>${escapeHtml(sanitizeDisplayText(gapSentence))}</div>
        ${ev.extraNote ? `<div class="verdict-extra-note">${escapeHtml(sanitizeDisplayText(ev.extraNote))}</div>` : ""}
        ${
          card.questionEstimate
            ? `<div class="verdict-extra-note">※ 가상 시나리오 참고(국·수 각 최대 +6문항 범위). 실제 지원 적격·합격 판단이 아니에요.</div>`
            : ""
        }
        ${ev.englishWarning ? `<div class="verdict-eng-warn">⚠ ${escapeHtml(ev.englishWarningText)}</div>` : ""}
      </div>

      ${
        ev.comparable && !ev.boundaryHold && !ev.isComprehensive && typeof ev.barPct === "number"
          ? `<div class="gauge-wrap mt-10" aria-label="과거 공개 지표 대비 위치 (합격 확률 아님)">
              <div class="gauge-track">
                <div class="gauge-center-line" title="${escapeHtml(yearMeta.label)} 공개 기준"></div>
                <div class="gauge-pin pin-${escapeHtml(ev.tier)} left-pct-${clampPctClass(ev.barPct)}" title="내 입력 위치"></div>
              </div>
              <div class="gauge-labels">
                <span>과거 기준 아래</span>
                <span>${escapeHtml(yearMeta.label)} 공개 기준</span>
                <span>과거 기준 위 (참고)</span>
              </div>
            </div>`
          : ""
      }

      ${extraBodyHtml}

      <div class="bu-track-meta-row tabular mt-10">
        <span>정렬·반영: ${escapeHtml(sanitizeDisplayText(row.rankingBasis || "원문 확인 필요"))}</span>
        <span>척도: ${escapeHtml(sanitizeDisplayText(row.scoreScale || "원문 확인"))}</span>
      </div>

      <div class="bu-track-foot mt-10">
        <span class="source-caption">
          과거 입결 출처(${escapeHtml(yearMeta.label)}): ${escapeHtml(formatSourceDisplayText(row.source || row.univName))} (${escapeHtml(formatSourceDisplayText(row.sourceLocator || row.cutLabel || ""))})
        </span>
        <div class="card-footer-actions">
          ${renderSafeExternalLink(row.sourceUrl, row.confidenceGrade === "A" ? "입결 원문 ↗" : "출처 보기 ↗", { className: "link-btn" })}
          <button type="button" class="compare-btn ${isCompared ? "is-compared" : ""}" data-action="toggle-compare" data-id="${escapeHtml(safeId)}" aria-pressed="${isCompared}">
            ${isCompared ? "비교 중 ✓" : "비교 담기"}
          </button>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderUnifiedTrackSection(card, state, trackMeta) {
  const { trackKind, headerLabel, kind, showWhenEmpty = true, emptyTitle, extraPastHtml = "" } = trackMeta;

  if (!card || !card.available) {
    if (!showWhenEmpty) return "";
    return `
      <article class="bu-track-card bu-track-pending" data-track-kind="${trackKind}">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">${escapeHtml(headerLabel)}</div>
            <h3 class="bu-track-title">${escapeHtml(emptyTitle)}</h3>
          </div>
          <span class="tier-badge badge-pending">과거 입결 미수록</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card?.reason || "현재 데이터에 수록되지 않았어요.")}</p>
        ${extraPastHtml}
        ${
          card?.admissionUrl
            ? `<div class="bu-track-foot">
                ${renderSafeExternalLink(card.admissionUrl, `입학처에서 ${headerLabel} 확인`, {
                  className: "link-btn tree-link-btn",
                  innerHtml: `<span>입학처에서 확인</span>${ICONS.externalLink}`,
                })}
              </div>`
            : ""
        }
      </article>
    `;
  }

  const groupTag = kind === "jeongsi" ? ` · ${formatGroupBadge(card.row.group)}` : "";

  return `
    <article class="bu-track-card bu-track-${escapeHtml(card.eval.tier)}" data-track-kind="${trackKind}" data-track-row-id="${escapeHtml(card.row.id)}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">${escapeHtml(headerLabel)}${escapeHtml(groupTag)}</div>
          <h3 class="bu-track-title">${escapeHtml(card.row.admissionName)}</h3>
        </div>
        <span class="source-caption tabular">수록 ${card.allRowsCount}개 전형·연도</span>
      </div>

      ${renderTrackSelector(card, trackKind)}

      ${renderPastResultCard(card, state, kind, extraPastHtml)}
    </article>
  `;
}

/**
 * 2028 권장과목 참고 카드 (P2-08 & 벤치마크24 P1:
 * 2027 지원자격과 분리 + 권장/반영/지원 필수/학과 탐색 가이드 4개 필드 분리 + 학교 개설 여부 별개 표기)
 */
function renderSubjects2028Section(subjects2028, univ) {
  const { status, matchLevel, matchBadge, matchLabel, guidanceType, requirementKind, fields, entry, source, sourceUrl, notice, message } = subjects2028;

  let bodyHtml = "";
  if (status === "found" && entry) {
    const f = fields || {};
    bodyHtml = `
      <div class="bu-subj-match-note">
        <span class="match-tax-badge match-tax-${escapeHtml(matchLevel || "unverified")}" data-match-level="${escapeHtml(matchLevel || "unverified")}">${escapeHtml(matchBadge || "미확인")}</span>
        <span>매칭 분류: <strong>${escapeHtml(matchLabel)}</strong>${entry.college ? ` · ${escapeHtml(entry.college)}` : ""} (${escapeHtml(entry.dept)})</span>
      </div>

      <div class="bu-subj-req-strip guidance-type-${escapeHtml(guidanceType || "recommended")}" data-guidance-type="${escapeHtml(guidanceType || "recommended")}">
        <strong>자료 성격 (권장 · 반영 · 지원 필수 · 학과 탐색 가이드 구분):</strong> ${escapeHtml(requirementKind || "권장과목")}
      </div>

      <div class="doc-table-card mt-10">
        <table class="doc-table">
          <tbody>
            <tr>
              <th scope="row" class="doc-row-key">1. 전공 연계 권장<br /><span class="source-caption">지원 필수 아님</span></th>
              <td>${f.recommended ? escapeHtml(f.recommended) : "해당 항목 없음"}</td>
            </tr>
            <tr>
              <th scope="row" class="doc-row-key">2. 반영·권장 통합<br /><span class="source-caption">방식 요강 확인</span></th>
              <td>${f.reflected ? escapeHtml(f.reflected) : "해당 항목 없음"}</td>
            </tr>
            <tr>
              <th scope="row" class="doc-row-key">3. 지원 필수 과목<br /><span class="source-caption">미이수 불가 시</span></th>
              <td>${f.requiredEligibility ? escapeHtml(f.requiredEligibility) : "별도 확정 기재 없음 (2028 최종 모집요강 확인)"}</td>
            </tr>
            <tr>
              <th scope="row" class="doc-row-key">4. 학과 탐색 가이드<br /><span class="source-caption">불이익·가산 아님</span></th>
              <td>${f.explorationGuide ? escapeHtml(f.explorationGuide) : "해당 항목 없음"}</td>
            </tr>
          </tbody>
        </table>
      </div>

      ${entry.note ? `<div class="bu-subj-extra mt-10"><strong>세부 안내(비고):</strong> ${escapeHtml(entry.note)}</div>` : ""}
    `;
  } else {
    bodyHtml = `
      <div class="bu-subj-match-note">
        <span class="match-tax-badge match-tax-unverified" data-match-level="unverified">${escapeHtml(matchBadge || "미확인")}</span>
        <span>매칭 분류: <strong>${escapeHtml(matchLabel || "미확인")}</strong></span>
      </div>
      <div class="bu-subj-empty">
        <p class="empty-state-title">${escapeHtml(message)}</p>
        ${
          univ?.admissionUrl
            ? `<div class="mt-10">
                ${renderSafeExternalLink(univ.admissionUrl, `${univ.name} 입학처에서 2028 안내 확인`, {
                  className: "link-btn tree-link-btn",
                  innerHtml: `<span>${escapeHtml(univ.name)} 입학처에서 2028 안내 확인</span>${ICONS.externalLink}`,
                })}
              </div>`
            : ""
        }
      </div>
    `;
  }

  return `
    <section id="sec-subjects" class="doc-section doc-editorial-section bu-subjects-card" aria-label="2028 권장과목 참고 (2027 지원자격과 별개)">
      ${renderDocSectionHead("03", "과목 · 2028 권장과목 참고 (필수 이수 기준 아님 · 2027 지원자격과 별개)")}
      <div class="bu-subjects-head">
        <span class="bu-subjects-icon" aria-hidden="true">${ICONS.book}</span>
        <div>
          <p class="source-caption no-margin">
            고교학점제(2022 개정) 진로 선택 참고 자료예요. <strong>학교 개설 여부와 별개</strong>이므로 우리 학교 교육과정 편제표와 2028 최종 모집요강을 확인하세요.
          </p>
        </div>
      </div>

      ${bodyHtml}

      <p class="quiet-note-line mt-14">
        <strong>참고 자료 안내:</strong> 필수 이수 기준(지원 자격)이 아니에요. ${escapeHtml(notice)}
        <br />
        <span>
          출처: ${escapeHtml(source)}
          ${sourceUrl ? ` · ${renderSafeExternalLink(sourceUrl, "공식 배포처 보기 ↗")}` : ""}
        </span>
      </p>
    </section>
  `;
}

function renderBeginnerSummaryBanner(profile, state) {
  const hi = profile.highlightedTrack;
  const past = hi?.pastResult;
  const primaryMetric = past?.metrics?.[0] || null;
  const safeId = hi?.row ? sanitizeRowId(hi.row.id) || "" : "";
  const isCompared = safeId && Array.isArray(state.compareIds) && state.compareIds.includes(safeId);

  const off27 = profile.official2027;
  const recItem = (off27?.items || []).find((x) => x.requiresRecommendation);
  const firstOff = (off27?.items || [])[0] || null;
  const guideUrl = recItem?.primarySource?.officialUrl || firstOff?.primarySource?.officialUrl || profile.univ.admissionUrl;

  let line1 = "지원자격 미확인 · 대학 2027 모집요강 확인 필요";
  if (recItem) {
    const lim = recItem.recommendationLimit ? ` (${recItem.recommendationLimit})` : "";
    line1 = `${recItem.key.trackId}: 학교장 추천 필요${lim} — 아래 2027 공식 전형 요건 ${off27.totalCount}건(전체 확인 ${off27.completeCount} · 일부 확인 ${off27.partialCount})을 확인하세요.`;
  } else if (off27 && off27.totalCount > 0) {
    line1 = `2027 공식 전형 요건 ${off27.totalCount}건 수록 (전체 확인 ${off27.completeCount} · 일부 확인 ${off27.partialCount}) — 2026 입결과 별도로 아래에서 확인하세요.`;
  }

  const line2 = primaryMetric
    ? `${past.admissionYear}학년도 ${primaryMetric.cohort} ${primaryMetric.label}: ${primaryMetric.value}${primaryMetric.unit} (과거 참고 수치이며 올해 합격을 보장하지 않아요)`
    : "과거 공개 컷 수치가 없거나 미공개 상태예요(입학처 원문 확인).";

  return `
    <section class="card beginner-first-card" data-beginner-summary="true" aria-label="처음인 학생을 위한 핵심 요약">
      <h2 class="section-title mb-10">처음이라면 이 3가지만 먼저 보세요</h2>
      <ol class="beginner-three-lines">
        <li><strong>지원 조건(2027):</strong> ${escapeHtml(line1)}</li>
        <li><strong>과거 입결 뜻:</strong> ${escapeHtml(line2)}</li>
        <li><strong>지금 할 일:</strong> 학교(담임·진학부)에 추천 절차·선택과목 개설 여부를 문의하고, 대학 공식 모집요강을 직접 확인하세요.</li>
      </ol>
      <div class="action-bar mt-10 no-print">
        <button type="button" class="btn-primary" data-action="bu-copy-consult">상담용 질문·원문 복사 (성적 제외)</button>
        ${
          guideUrl
            ? renderSafeExternalLink(guideUrl, "대학 모집요강 보기 ↗", { className: "btn-secondary" })
            : ""
        }
        ${
          safeId
            ? `<button type="button" class="btn-secondary" data-action="toggle-compare" data-id="${escapeHtml(safeId)}">${isCompared ? "비교함에 담김 ✓" : "비교함에 담기"}</button>`
            : ""
        }
      </div>
    </section>
  `;
}

function renderBeginnerNextActionsCard(profile) {
  const act = profile.beginnerActions;
  if (!act) return "";
  const numberedTodo = [
    ...(act.thisSemester || []).slice(0, 1),
    ...(act.schoolQuestions || []).slice(0, 1),
    ...(act.beforeApply || []).slice(0, 1),
  ].filter(Boolean);
  return `
    <section id="sec-todo" class="doc-section next-actions-card" aria-label="지금 챙길 할일">
      ${renderDocSectionHead(
        "04",
        "지금 챙길 할일",
        `<button type="button" class="link-btn no-print" data-action="bu-copy-consult">상담용 복사 (성적 제외)</button>`
      )}
      <p class="source-caption no-margin">이번 학기 확인 · 학교에 물어볼 질문 · 원서 전 확인 순서로 정리했어요.</p>

      ${
        numberedTodo.length > 0
          ? `<ul class="doc-todo-list">
              ${numberedTodo
                .map(
                  (item, idx) => `
                <li class="doc-todo-item">
                  <span class="doc-todo-num tabular">${String(idx + 1).padStart(2, "0")}</span>
                  <span>${escapeHtml(item)}</span>
                </li>`
                )
                .join("")}
            </ul>`
          : ""
      }

      <div class="doc-table-card mt-10">
        <table class="doc-table">
          <tbody>
            <tr>
              <th scope="row" class="doc-row-key">1. 이번 학기 확인</th>
              <td>
                <ul class="doc-cell-list">
                  ${act.thisSemester.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
                </ul>
              </td>
            </tr>
            <tr>
              <th scope="row" class="doc-row-key">2. 학교 문의 질문</th>
              <td>
                <ul class="doc-cell-list">
                  ${act.schoolQuestions.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
                </ul>
              </td>
            </tr>
            <tr>
              <th scope="row" class="doc-row-key">3. 원서 전 확인</th>
              <td>
                <ul class="doc-cell-list">
                  ${act.beforeApply.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
                </ul>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="doc-todo-actions mt-10 no-print">
        <button type="button" class="doc-btn-primary" data-nav="summary">다른 대학과 비교하기 →</button>
        <button type="button" class="doc-btn-linen" data-nav="calendar">학생부 일정 보기</button>
      </div>

      <blockquote class="doc-blockquote mt-12">
        <strong>원서 접수 안내:</strong> 이 앱의 저장·비교함은 후보 정리용이며 실제 원서 제출이 아니에요. 실제 원서는 접수 기간에 공식 원서접수 사이트(${renderSafeExternalLink("https://apply.jinhakapply.com", "진학어플라이 ↗")} · ${renderSafeExternalLink("https://www.uwayapply.com", "유웨이어플라이 ↗")})에서 접수하세요.
      </blockquote>
    </section>
  `;
}

function extractOfficialQuotaCount(item) {
  const q = item?.facts?.quota;
  if (!q || q.status !== "verified") return null;
  const v = q.value;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object") {
    if (v.countIsMaximum === true || /통합/.test(String(v.countBasis || ""))) return null;
    if (typeof v.count === "number" && Number.isFinite(v.count)) return v.count;
    if (typeof v.quota === "number" && Number.isFinite(v.quota)) return v.quota;
  }
  return null;
}

function formatLastYearCut50And70Summary(profile) {
  const order = [
    profile.cards?.gyogwa,
    profile.cards?.hakjong,
    profile.cards?.nonsul,
    profile.cards?.silgi,
    profile.cards?.jeongsi,
  ].filter((c) => c && c.available && c.row && Array.isArray(c.metrics) && c.metrics.length > 0);

  if (order.length === 0) return "미확인 (과거 입결 미수록)";
  const snippets = [];
  for (const card of order.slice(0, 2)) {
    const r = card.row;
    const m50 = card.metrics.find((m) => m.statKind === "p50");
    const m70 = card.metrics.find((m) => m.statKind === "p70");
    const parts = [];
    if (m50 && typeof m50.value === "number") {
      parts.push(
        m50.unit === "%"
          ? `50%컷 ${m50.value.toFixed(1)}%`
          : `50%컷 9등급제 ${m50.value.toFixed(2)} (5등급제 ${to5(m50.value).toFixed(2)})`
      );
    }
    if (m70 && typeof m70.value === "number") {
      parts.push(
        m70.unit === "%"
          ? `70%컷 ${m70.value.toFixed(1)}%`
          : `70%컷 9등급제 ${m70.value.toFixed(2)} (5등급제 ${to5(m70.value).toFixed(2)})`
      );
    }
    if (parts.length === 0 && card.metrics[0]) {
      const m0 = card.metrics[0];
      parts.push(`${formatMetricValue(m0)}`);
    }
    const yearTag = r.year ? `${r.year} ` : "";
    snippets.push(`${yearTag}${r.admissionName || r.admissionType}: ${parts.join(" · ")}`);
  }
  return sanitizeDisplayText(snippets.join(" / "));
}

function buildReflectedSubjectsTopSummary(items) {
  if (!Array.isArray(items) || items.length === 0) return "미확인 (요강 원문 확인)";
  const unique = [];
  for (const it of items) {
    const line = it.facts?.reflectedSubjects?.summaryLines?.[0];
    if (line && !unique.includes(line)) unique.push(line);
  }
  if (unique.length === 0) return "미확인 (요강 원문 확인)";
  if (unique.length === 1) return sanitizeDisplayText(unique[0]);
  return sanitizeDisplayText(`${unique[0]} 외 ${unique.length - 1}개 전형 기준`);
}

export function buildTopThreeLineSummary(profile) {
  const off27 = profile.official2027;
  const items = off27?.status === "loaded" && Array.isArray(off27.items) ? off27.items : [];
  const lastYearCutText = formatLastYearCut50And70Summary(profile);
  const reflectedText = buildReflectedSubjectsTopSummary(items);

  if (items.length === 0) {
    const eligText = profile.coveredTrackLabels?.join(" · ") || "입학처 2027 요강 확인";
    const csatText = "미확인 (대학 2027 요강 확인)";
    const quotaText =
      profile.availableYears.length > 0
        ? `미확인 (수록 과거 입결 ${profile.availableYears.map((y) => `${y}학년도`).join("·")})`
        : "미확인 (입학처 2027 요강 확인)";
    return { eligText, reflectedText, csatText, quotaText, lastYearCutText };
  }

  if (items.length === 1) {
    const firstItem = items[0];
    const eligBase = sanitizeDisplayText(
      firstItem.facts.eligibility?.summaryLines?.[0] || firstItem.facts.eligibility?.statusMeta?.badge || "아래 요건 표 참고"
    );
    const eligText = firstItem.requiresRecommendation ? `학교장 추천 필요 · ${eligBase}` : eligBase;
    const csatText = sanitizeDisplayText(
      firstItem.facts.csatMinimum?.summaryLines?.[0] || firstItem.facts.csatMinimum?.statusMeta?.badge || "아래 요건 표 참고"
    );
    const qCnt = extractOfficialQuotaCount(firstItem);
    const quotaText =
      qCnt !== null
        ? `총 ${qCnt.toLocaleString()}명 (${firstItem.key.trackId})`
        : sanitizeDisplayText(firstItem.facts.quota?.summaryLines?.[0] || firstItem.facts.quota?.statusMeta?.badge || "아래 요건 표 참고");
    return { eligText, reflectedText, csatText, quotaText, lastYearCutText };
  }

  // 복수 전형 전체 합산·요약 (items[0] 단일 노출 방지)
  const recItems = items.filter((it) => it.requiresRecommendation);
  const nonRecCount = items.length - recItems.length;
  const unknownEligCount = items.filter((it) => it.facts.eligibility?.status === "unknown").length;
  const eligParts = [`수록 ${items.length}개 전형`];
  if (recItems.length > 0) {
    const recNames = recItems.map((it) => it.key.trackId).slice(0, 2).join("·");
    eligParts.push(`학교장 추천 필요 ${recItems.length}개(${recNames}${recItems.length > 2 ? " 등" : ""})`);
    if (nonRecCount > 0) eligParts.push(`추천 불필요 ${nonRecCount}개`);
  } else {
    eligParts.push("전형별 지원자격 상이 (아래 요건 표 참고)");
  }
  if (unknownEligCount > 0) eligParts.push(`미확인 ${unknownEligCount}개`);
  const eligText = sanitizeDisplayText(eligParts.join(" · "));

  const withCsat = items.filter((it) => it.facts.csatMinimum?.status === "verified");
  const noCsat = items.filter((it) => it.facts.csatMinimum?.status === "not_applicable");
  const unknownCsat = items.length - withCsat.length - noCsat.length;
  let csatText = "";
  if (withCsat.length === items.length) {
    csatText = `수록 ${items.length}개 전형 모두 적용 (전형별 기준 아래 표 참고)`;
  } else if (noCsat.length === items.length) {
    csatText = `수록 ${items.length}개 전형 모두 수능최저 해당없음`;
  } else {
    const csatParts = [];
    if (withCsat.length > 0) {
      const names = withCsat.map((it) => it.key.trackId).slice(0, 2).join("·");
      csatParts.push(`적용 ${withCsat.length}개(${names}${withCsat.length > 2 ? " 등" : ""})`);
    }
    if (noCsat.length > 0) csatParts.push(`미적용 ${noCsat.length}개`);
    if (unknownCsat > 0) csatParts.push(`미확인 ${unknownCsat}개`);
    csatText = sanitizeDisplayText(csatParts.join(" · "));
  }

  let totalQuota = 0;
  const countedDetails = [];
  let uncountedCount = 0;
  for (const it of items) {
    const cnt = extractOfficialQuotaCount(it);
    if (cnt !== null) {
      totalQuota += cnt;
      countedDetails.push(`${it.key.trackId} ${cnt}명`);
    } else {
      uncountedCount += 1;
    }
  }

  let quotaText = "";
  if (countedDetails.length > 0) {
    const breakdown =
      countedDetails.length <= 3
        ? countedDetails.join(" · ")
        : `${countedDetails.slice(0, 3).join(" · ")} 외 ${countedDetails.length - 3}개`;
    quotaText =
      uncountedCount === 0
        ? `총 ${totalQuota.toLocaleString()}명 (수록 ${items.length}개 전형 합산: ${breakdown})`
        : `총 ${totalQuota.toLocaleString()}명 (확인 ${countedDetails.length}개 전형 합산: ${breakdown} · 미확인 ${uncountedCount}개 제외)`;
  } else {
    quotaText = `수록 ${items.length}개 전형 (모집인원 아래 요건 표 확인)`;
  }

  return { eligText, reflectedText, csatText, quotaText, lastYearCutText };
}

function renderSeparatedCutoffSummaryTables(profile) {
  const susiCards = [
    ["교과", profile.cards.gyogwa],
    ["학종", profile.cards.hakjong],
    ["논술", profile.cards.nonsul],
    ["실기", profile.cards.silgi],
  ].filter(([, c]) => c && c.available && c.row && Array.isArray(c.metrics) && c.metrics.length > 0);

  const jeongsiCard =
    profile.cards.jeongsi && profile.cards.jeongsi.available && profile.cards.jeongsi.row && Array.isArray(profile.cards.jeongsi.metrics) && profile.cards.jeongsi.metrics.length > 0
      ? profile.cards.jeongsi
      : null;

  if (susiCards.length === 0 && !jeongsiCard) return "";

  const hasBoth = susiCards.length > 0 && Boolean(jeongsiCard);

  return `
    <div class="doc-cutoff-split ${hasBoth ? "has-both" : ""}" data-separated-cutoff-tables="true">
      ${
        susiCards.length > 0
          ? `<div class="flex-col" data-cutoff-table="grade">
              <h3 class="doc-cutoff-subhead">수시 내신 등급</h3>
              <div class="doc-table-card">
                <table class="doc-table">
                  <thead>
                    <tr>
                      <th scope="col">전형</th>
                      <th scope="col">공개 기준 · 기준집단</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${susiCards
                      .map(([, card]) => {
                        const metricHtml = card.metrics
                          .map((m) => {
                            const valStr = typeof m.value === "number" ? m.value.toFixed(2) : String(m.value);
                            const defTitle = sanitizeDisplayText(formatMetricDefinitionTitle(card.row, m));
                            return `<div class="doc-metric-line"><span class="doc-metric-val">${escapeHtml(valStr)}</span> <span class="doc-metric-unit">${escapeHtml(m.unit)} · ${escapeHtml(defTitle)}</span></div>`;
                          })
                          .join("");
                        return `
                          <tr>
                            <td class="doc-row-key">${escapeHtml(card.row.admissionName)} <span class="source-caption">(${escapeHtml(String(card.row.year || ""))}학년도)</span></td>
                            <td>${metricHtml}</td>
                          </tr>
                        `;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>
            </div>`
          : ""
      }
      ${
        jeongsiCard
          ? `<div class="flex-col" data-cutoff-table="percentile">
              <h3 class="doc-cutoff-subhead">정시 수능 백분위 · 점수</h3>
              <div class="doc-table-card">
                <table class="doc-table">
                  <thead>
                    <tr>
                      <th scope="col">전형</th>
                      <th scope="col">공개 기준 · 기준집단</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td class="doc-row-key">${escapeHtml(jeongsiCard.row.admissionName)} (${escapeHtml(formatGroupBadge(jeongsiCard.row.group))}) <span class="source-caption">(${escapeHtml(String(jeongsiCard.row.year || ""))}학년도)</span></td>
                      <td>
                        ${jeongsiCard.metrics
                          .map((m) => {
                            const valStr =
                              m.unit === "%"
                                ? m.value.toFixed(1)
                                : m.unit === "점" && m.scaleMax
                                  ? `${m.value.toFixed(2)}/${m.scaleMax}`
                                  : String(m.value);
                            const defTitle = sanitizeDisplayText(formatMetricDefinitionTitle(jeongsiCard.row, m));
                            return `<div class="doc-metric-line"><span class="doc-metric-val doc-metric-val-accent">${escapeHtml(valStr)}</span> <span class="doc-metric-unit">${escapeHtml(m.unit)} · ${escapeHtml(defTitle)}</span></div>`;
                          })
                          .join("")}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>`
          : ""
      }
    </div>
  `;
}

function renderSelectedTargetDetail(profile, state) {
  const { scale, gpa, pct, engGrade } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const hasEng = typeof engGrade === "number" && Number.isFinite(engGrade);
  const entryOrigin = state.bottomup?.entryOrigin === "beginner" ? "beginner" : "direct";
  const changeNotice = state.bottomup?.lastChangeNotice || "";
  const counts = getSummaryCompareCounts(state);

  const topCompareRowId = profile.highlightedTrack?.row ? sanitizeRowId(profile.highlightedTrack.row.id) || "" : "";
  const isTopCompared = Boolean(topCompareRowId && Array.isArray(state.compareIds) && state.compareIds.includes(topCompareRowId));
  const topThree = buildTopThreeLineSummary(profile);
  const off27 = profile.official2027;
  const headerBadgeText =
    off27?.status === "loaded"
      ? off27.partialCount > 0
        ? "일부 확인"
        : "전체 확인"
      : "요강 확인";
  const headerBadgeClass =
    off27?.status === "loaded" && off27.partialCount === 0 ? "doc-pill-complete" : "doc-pill-partial";

  const topBarHtml = `
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="bu-clear-target">
            ${ICONS.arrowLeft}
            <span>다른 대학·학과 찾기</span>
          </button>
          <div class="tree-trail">
            <button type="button" class="tree-reset-link" data-action="tree-reset">성적 대조표·환산기</button>
            <span class="tree-trail-sep" aria-hidden="true">·</span>
            <button type="button" class="tree-reset-link" data-nav="summary">비교함(<span id="bu-top-compare-count">${counts.effectiveCompareCount}</span>)</button>
          </div>
        </div>
      </div>
  `;

  const headerActionsHtml = `
      ${
        topCompareRowId
          ? `<button type="button" class="doc-action-btn doc-action-primary ${isTopCompared ? "is-compared" : ""}" data-action="toggle-compare" data-doc-top-compare="true" data-id="${escapeHtml(topCompareRowId)}" aria-pressed="${isTopCompared}">${isTopCompared ? "비교함에 담김 ✓" : "비교함에 담기"}</button>`
          : ""
      }
      ${
        profile.univ.admissionUrl
          ? renderSafeExternalLink(profile.univ.admissionUrl, "대학 입학처 ↗", { className: "doc-action-btn" })
          : ""
      }
      <button type="button" class="doc-action-btn" data-action="bu-copy-deeplink">상세 주소 복사</button>
      <button type="button" class="doc-action-btn" data-action="bu-copy-consult">상담용 복사 (성적 제외)</button>
  `;

  const detailBody = `
      ${
        changeNotice
          ? `<div class="notice-bar notice-info" role="status" data-track-change-notice="true">
              <span>${escapeHtml(changeNotice)}</span>
            </div>`
          : ""
      }

      ${entryOrigin === "beginner" ? renderBeginnerSummaryBanner(profile, state) : ""}

      <!-- 상단 핵심 4줄 요약 (반영 과목 · 수능최저 · 모집인원 · 작년 50%·70%컷) — 나머지는 아래 접기 -->
      <section id="sec-overview" class="doc-section" aria-label="핵심 4줄 요약">
        <dl class="doc-summary-dl" data-four-line-summary="true" data-three-line-summary="true">
          <div class="doc-summary-item">
            <dt>반영 과목</dt>
            <dd>${escapeHtml(topThree.reflectedText)}</dd>
          </div>
          <div class="doc-summary-item">
            <dt>수능최저</dt>
            <dd>${escapeHtml(topThree.csatText)}</dd>
          </div>
          <div class="doc-summary-item">
            <dt>모집인원</dt>
            <dd class="tabular">${escapeHtml(topThree.quotaText)}</dd>
          </div>
          <div class="doc-summary-item">
            <dt>작년 50%·70%컷</dt>
            <dd class="tabular">${escapeHtml(topThree.lastYearCutText)}</dd>
          </div>
        </dl>
      </section>

      <div id="bottomup-cards-dynamic" class="stack">
        ${renderBottomupCardsOnly(profile, state)}
      </div>

      <!-- 선택적 성적 입력 (기본 공란 · 예시 점수 별도 분리) -->
      <details class="card bu-my-score-strip no-print">
        <summary class="details-summary-btn">
          내 참고 성적 입력 (선택 사항 · ${hasGpa || hasPct ? `${state.isExampleScoreMode ? "[예시 값] " : ""}${hasGpa ? `내신 ${scale}등급제 ${gpa.toFixed(2)}` : ""}${hasGpa && hasPct ? " · " : ""}${hasPct ? `백분위 ${pct.toFixed(1)}%` : ""}` : "미입력 — 성적 없이 열람 중"})
        </summary>
        <div class="mt-12 stack">
          <div class="section-head-between">
            <span class="source-caption">환산기준 미확인 행은 성적을 넣어도 직접 비교하지 않고 원문 지표만 열람해요.</span>
            <div class="inline-actions-wrap">
              ${
                state.isExampleScoreMode
                  ? `<button type="button" class="link-btn" data-action="clear-example-scores">예시 성적 지우기</button>`
                  : `<button type="button" class="link-btn" data-action="load-example-scores">예시 성적으로 보기</button>`
              }
            </div>
          </div>

          <div class="bu-score-strip-controls">
            <div class="bu-score-control-box">
              <div class="bu-score-label-row">
                <label for="bu-gpa-input">내 내신 (${scale}등급제${state.isExampleScoreMode ? " · 예시 값" : ""})</label>
                <div class="bu-mini-toggle" role="group" aria-label="내신 체제">
                  <button type="button" class="bu-mini-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5">5등급</button>
                  <button type="button" class="bu-mini-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9">9등급</button>
                </div>
              </div>
              <div class="big-number-row">
                <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
                <div class="big-input-wrap big-input-wrap-bordered">
                  <input id="bu-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-gpa" />
                  <span class="big-input-unit">등급</span>
                </div>
                <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
              </div>
            </div>

            <div class="bu-score-control-box">
              <div class="bu-score-label-row">
                <label for="bu-pct-input">내 수능 백분위 (${state.isExampleScoreMode ? "예시 값" : "국·수·탐 평균"})</label>
                <span class="source-caption">${hasEng ? `영어 ${engGrade}등급` : "영어 미입력"}</span>
              </div>
              <div class="big-number-row">
                <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
                <div class="big-input-wrap big-input-wrap-bordered">
                  <input id="bu-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${hasPct ? pct.toFixed(1) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-pct" />
                  <span class="big-input-unit">%</span>
                </div>
                <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="1" aria-label="백분위 1% 올리기">+</button>
              </div>
            </div>
          </div>
        </div>
      </details>

      <details class="doc-collapse-section card" data-detail-fold="subjects-2028">
        <summary class="details-summary-btn">2028 권장과목 안내 펼치기</summary>
        <div class="mt-12">
          ${renderSubjects2028Section(profile.subjects2028, profile.univ)}
        </div>
      </details>

      <details class="doc-collapse-section card" data-detail-fold="next-actions">
        <summary class="details-summary-btn">지원 전 확인할 일 · 대학 입학처 바로가기 펼치기</summary>
        <div class="mt-12 stack">
          ${renderBeginnerNextActionsCard(profile)}
          ${renderExternalLinksSection("target", { univ: profile.univ, displayUniv: profile.displayUniv })}
        </div>
      </details>

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-secondary" data-action="bu-clear-target">
          <span>다른 대학·학과 검색하기</span>
        </button>
        <button type="button" class="btn-primary btn-terracotta" data-nav="summary">
          ${ICONS.report}
          <span id="bu-footer-summary-label">요약·비교함 보기 (저장 ${counts.savedCount} · 비교 ${counts.effectiveCompareCount})</span>
        </button>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-req2027", num: "01", label: "요건" },
      { id: "sec-past", num: "02", label: "입결" },
      { id: "sec-subjects", num: "03", label: "과목" },
      { id: "sec-todo", num: "04", label: "할일" },
    ],
    topBarHtml,
    eyebrow: `${profile.displayUniv} · ${profile.univ.region || ""}${profile.college ? ` · ${profile.college}` : ""}`,
    title: `${profile.displayUniv} ${profile.dept}`,
    subtitle: "올해(2027) 공식 지원 요건과 과거 입결을 분리해 정리한 입시 요강 문서예요.",
    badgeText: headerBadgeText,
    badgeClass: headerBadgeClass,
    headerActionsHtml,
    stageClass: "tree-stage",
    stageAttrs: `data-detail-key="${escapeHtml(profile.key)}" data-entry-origin="${escapeHtml(entryOrigin)}" data-primary-track-id="${escapeHtml(profile.primaryKey?.trackId || "")}"`,
    bodyHtml: detailBody,
  });
}

export function renderBottomupCardsOnly(profile, state) {
  const hakjongExtra = `
    ${renderCompactUniversityHolisticBox(profile.cards.hakjong?.holisticReviewUniv)}
    ${
      profile.cards.hakjong?.saenggibuChecklist
        ? `<div class="bu-hakjong-mini-guide mt-10">
            <strong>생기부에서 확인할 사항 (학종)</strong>
            <ul>
              ${profile.cards.hakjong.saenggibuChecklist.slice(0, 2).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
            </ul>
          </div>`
        : ""
    }
  `;

  const pastSeparateNoticeHtml = `
    <aside class="card past-separate-notice" data-section-role="past-cutoff-separate-notice" aria-label="작년 입결은 별도 확인 안내">
      <div class="past-separate-head">
        <span class="split-card-tag split-tag-past">작년 입결은 별도 확인</span>
        <strong class="past-separate-title">올해(2027) 지원 조건과 작년(2026 등) 입결은 따로 확인해 주세요</strong>
      </div>
      <p class="source-caption mt-6 no-margin">
        전형 이름이나 선발 방식은 해마다 바뀔 수 있어 올해 2027학년도 지원 요건과 작년 입결 자료를 자동으로 이어 붙이지 않았습니다.
        ${
          profile.hasAnyPastResult
            ? "아래 ‘과거 입결 결과 · 출처 안내’에서 전형 이름과 모집군, 기준 집단을 직접 대조해 확인해 주세요."
            : "이 학과는 올해 새로 신설되었거나 캠퍼스가 별도 구분되어 있어 수록된 작년 입결 자료가 없습니다. 작년 입결은 대학 입학처 홈페이지에서 별도로 확인해 주세요."
        }
      </p>
      <div class="past-separate-actions mt-8 no-print">
        ${
          profile.hasAnyPastResult
            ? `<button type="button" class="link-btn" data-action="bu-scroll-past">아래 작년 입결 자료 보기 ↓</button>`
            : ""
        }
        ${
          profile.univ?.admissionUrl
            ? renderSafeExternalLink(profile.univ.admissionUrl, `${profile.displayUniv} 입학처에서 확인 ↗`, { className: "link-btn" })
            : ""
        }
      </div>
    </aside>
  `;

  const pastSectionHtml = profile.hasAnyPastResult
    ? `
      <section id="bu-past-cutoff-section" class="stack" data-section-role="past-cutoff-results" aria-label="과거 입결 결과 및 출처 안내">
        <div class="section-head-between">
          <h2 class="section-title no-margin">과거 입결 표 (${escapeHtml(profile.availableYears.map((y) => `${y}학년도`).join("·") || "과거")})</h2>
          <span class="source-caption">수록 범위: ${escapeHtml(profile.coveredTrackLabels.filter((x) => x.startsWith("과거")).join(" · ") || "미수록")}</span>
        </div>
        ${renderSeparatedCutoffSummaryTables(profile)}
        <details class="doc-detail-cards-disclosure" data-detail-cards-collapse="past-cutoffs">
          <summary class="details-summary-btn">전형별 과거 입결 상세 카드 펼치기 (교과·학종·논술·실기·정시 · 출처·기준·비교 담기)</summary>
          <div class="bu-tracks-grid bu-tracks-stack mt-12">
          ${renderUnifiedTrackSection(profile.cards.gyogwa, state, {
            trackKind: "gyogwa",
            headerLabel: "수시 · 학생부교과 (과거 입결)",
            kind: "susi",
            showWhenEmpty: true,
            emptyTitle: "학생부교과 과거 입결 미수록",
          })}
          ${renderUnifiedTrackSection(profile.cards.hakjong, state, {
            trackKind: "hakjong",
            headerLabel: "수시 · 학생부종합 (과거 입결 · 교과 성적 참고)",
            kind: "susi",
            showWhenEmpty: true,
            emptyTitle: "학생부종합 과거 입결 미수록",
            extraPastHtml: hakjongExtra,
          })}
          ${renderUnifiedTrackSection(profile.cards.nonsul, state, {
            trackKind: "nonsul",
            headerLabel: "수시 · 논술 (과거 입결)",
            kind: "susi",
            showWhenEmpty: false,
            emptyTitle: "수시 논술 과거 입결 미수록",
          })}
          ${renderUnifiedTrackSection(profile.cards.silgi, state, {
            trackKind: "silgi",
            headerLabel: "수시 · 실기·특기자 (과거 입결)",
            kind: "susi",
            showWhenEmpty: false,
            emptyTitle: "수시 실기·특기자 과거 입결 미수록",
          })}
          ${renderUnifiedTrackSection(profile.cards.jeongsi, state, {
            trackKind: "jeongsi",
            headerLabel: "정시 · 수능 위주 (과거 입결)",
            kind: "jeongsi",
            showWhenEmpty: true,
            emptyTitle: "정시 과거 입결 미수록",
          })}
          </div>
        </details>
      </section>
    `
    : `
      <section id="bu-past-cutoff-section" class="card" data-section-role="past-cutoff-results" aria-label="과거 입결 미수록 안내">
        <div class="split-card-head">
          <span class="split-card-tag split-tag-past">과거 입결 결과 · 출처 안내</span>
          <span class="tier-badge badge-pending">과거 입결 미수록</span>
        </div>
        <p class="source-caption mt-8 no-margin">
          ${escapeHtml(profile.displayUniv)} ${escapeHtml(profile.dept)}은(는) 2027 신규 모집단위이거나 별도 캠퍼스로 구분되어 있어 수록된 과거(2026 등) 입결 자료가 없습니다. 다른 학과나 본교 캠퍼스의 과거 입결을 자동으로 끌어와 표시하지 않습니다.
        </p>
      </section>
    `;

  return `
    <details id="sec-req2027" class="doc-collapse-section doc-section doc-editorial-section card" data-detail-fold="req2027">
      <summary class="details-summary-btn">01. 2027 공식 전형 요건 전체 보기 (${profile.official2027?.totalCount || 0}개 전형)</summary>
      <div class="mt-12">
        ${renderOfficial2027Section(profile, state)}
      </div>
    </details>
    <details id="sec-past" class="doc-collapse-section doc-section doc-editorial-section card" data-detail-fold="past-cutoffs">
      <summary class="details-summary-btn">02. 과거 입결 표 및 전형별 상세 보기 (${escapeHtml(profile.availableYears.map((y) => `${y}학년도`).join("·") || "과거")})</summary>
      <div class="mt-12 stack">
        ${pastSeparateNoticeHtml}
        ${pastSectionHtml}
      </div>
    </details>
  `;
}

export function renderBottomupView(state, data) {
  const bu = state.bottomup || { query: "", selectedTarget: null };

  if (bu.selectedTarget) {
    const profile = buildTargetReverseProfile(bu.selectedTarget, state, data);
    if (profile) {
      return renderSelectedTargetDetail(profile, state);
    }
  }

  const totalDepts = getCatalog(data).length;
  const subjectsCount = data.recommendedSubjects?.meta?.totalEntries || 0;

  const searchTopBar = `
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>성적 대조표·환산기</span>
          </button>
          <button type="button" class="tree-reset-link" data-nav="ai">성적 대조표 →</button>
        </div>
      </div>
  `;

  const searchBody = `
      <section id="sec-bu-search" class="doc-section tree-input-card bu-search-card" aria-label="목표 대학·학과 검색">
        ${renderDocSectionHead("01", "대학 · 학과 찾기")}
        <label class="tree-field-label" for="bu-search-input">대학명·캠퍼스·학과 복합 검색</label>
        <div class="search-input-wrap bu-big-search">
          ${ICONS.search}
          <input
            type="search"
            id="bu-search-input"
            class="search-input"
            value="${escapeHtml(bu.query || "")}"
            placeholder="예: 연세대 물리학과 추천형, 이화여대 간호, 카이스트, 부산대 기계공학과"
            data-action="bu-search"
            autocomplete="off"
          />
          <button type="button" id="bu-search-clear" class="search-clear-btn" data-action="bu-clear-search" aria-label="검색어 지우기" ${bu.query ? "" : "hidden"}>×</button>
        </div>

        <div id="bottomup-search-results" class="stack">
          ${renderBottomupSearchResults(state, data)}
        </div>
      </section>

      <section id="sec-bu-popular" class="doc-section" aria-label="인기 목표 바로 보기">
        ${renderDocSectionHead("02", "인기 목표 바로 눌러보기")}
        <p class="source-caption no-margin">버튼을 누르면 2027 지원 요건, 과거 입결 자료, 2028 권장과목이 열려요.</p>
        <div class="bu-popular-grid mt-10">
          ${POPULAR_TARGETS.map(
            (t) => `
            <button type="button" class="bu-popular-btn" data-action="bu-select-target" data-univ-id="${escapeHtml(t.univId)}" data-dept="${escapeHtml(t.dept)}">
              <div class="bu-popular-top">
                <span class="bu-popular-tag">${escapeHtml(t.tag)}</span>
                <span class="bu-popular-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
              </div>
              <strong class="bu-popular-name">${escapeHtml(t.label)}</strong>
              <span class="bu-popular-sub">${escapeHtml(t.sub)}</span>
            </button>
          `
          ).join("")}
        </div>
      </section>

      <p class="tree-footnote">
        검색 가능 모집단위 ${totalDepts.toLocaleString()}개 · 2028 권장과목 ${subjectsCount.toLocaleString()}건 수록 (${data.recommendedSubjects?.meta?.publishedUnivCount || 50}개교: 대교협 47 + 연세·이화·숙명 3) · 수록된 자료만 안내해요.
      </p>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-bu-search", num: "01", label: "대학 검색" },
      { id: "sec-bu-popular", num: "02", label: "인기 목표" },
    ],
    topBarHtml: searchTopBar,
    eyebrow: "대학 찾기 문서",
    title: "어느 대학·학과에 가고 싶나요?",
    subtitle: "캠퍼스·모집단위를 고르면 2027 지원 요건과 과거 입결 자료(교과·학종·논술·실기·정시 수록 범위), 2028 권장과목을 분리해서 확인할 수 있어요.",
    stageClass: "tree-stage",
    bodyHtml: searchBody,
  });
}
