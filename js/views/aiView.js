/**
 * AI 입시 판단 화면 뷰 (문서형 한지·깊은 숲·테라코타 디자인 시스템 준수 · 인라인 style 0건 · 엄격 CSP)
 *
 * 구성:
 * 01. 수치 입력 (내신 등급, 수능 백분위, 과목별 수능 등급)
 * 02. 대학·학과 검색 (통합 검색 + 예시 원클릭)
 * 03. 코드 계산 수치 결과 (2027 요강 official · 과거 입결 cutoffs 분리 표시 · formulaVerified 차단 명시)
 * 04. AI 판단 해석 (안정/적정/상향 근거, 조심할 점, 다음 확인할 것 — 규칙 기반 엔진, Gemini 프록시 교체 가능)
 * 05. JSON 내보내기 + NotebookLM/클로드용 프롬프트 복사
 */

import {
  computeAdmissionMetrics,
  generateJudgmentSync,
  buildAiExportJson,
  buildExternalAiPrompt,
  COHORT_SCALE_GUIDE,
} from "../core/aiJudge.js";
import { buildTargetCatalog, searchTargetCatalog } from "../core/bottomup.js";
import { highlightSearchMatches, parseNaturalQuery } from "../core/search.js";
import {
  renderScoreTableControls,
  renderScoreComparisonTableSection,
} from "./scoreTableView.js";
import { sanitizeUnivId, renderSafeExternalLink } from "../core/security.js";
import {
  renderDocShell,
  renderDocSectionHead,
  sanitizeDisplayText,
} from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

let cachedAiCatalogRef = null;
let cachedAiCatalogLen = -1;
let cachedAiCatalog = [];

function getAiCatalog(data) {
  const curLen =
    (data?.susi?.length || 0) +
    (data?.jeongsi?.length || 0) +
    (data?.recommendedSubjects?.entries?.length || 0) +
    (data?.officialRequirements2027Index?.totalKeys || 0);
  if (cachedAiCatalogRef !== data || cachedAiCatalogLen !== curLen) {
    cachedAiCatalog = buildTargetCatalog(data);
    cachedAiCatalogRef = data;
    cachedAiCatalogLen = curLen;
  }
  return cachedAiCatalog;
}

const AI_QUICK_EXAMPLES = Object.freeze([
  { univId: "u_135", dept: "물리학과", label: "연세대(서울) 물리학과" },
  { univId: "u_078", dept: "기계공학부", label: "부산대 기계공학부" },
  { univId: "u_002", dept: "컴퓨터학부(심화컴퓨팅전공)", label: "경북대 컴퓨터학부" },
  { univId: "u_039", dept: "전자공학과", label: "광운대 전자공학과" },
]);

const CSAT_GRADE_FIELDS = Object.freeze([
  { key: "kor", label: "국어" },
  { key: "math", label: "수학" },
  { key: "eng", label: "영어" },
  { key: "inq1", label: "탐구1" },
  { key: "inq2", label: "탐구2" },
  { key: "hist", label: "한국사" },
]);

function getCsatStatusTone(status) {
  if (status === "met" || status === "not_applicable") return "ai-pill-ok";
  if (status === "not_met") return "ai-pill-danger";
  if (status === "need_input" || status === "manual_check") return "ai-pill-warn";
  return "ai-pill-muted";
}

function getStanceToneClass(tone) {
  if (tone === "above") return "ai-stance-above";
  if (tone === "near") return "ai-stance-near";
  if (tone === "below_near" || tone === "below") return "ai-stance-reach";
  if (tone === "hold" || tone === "ref") return "ai-stance-hold";
  return "ai-stance-blocked";
}

export function buildAiStudentInputFromState(state) {
  const ai = state?.ai || {};
  const cg = ai.csatGrades || {};
  const validScale = state?.scale === "5" || state?.scale === "9" ? state.scale : null;
  return {
    scale: validScale,
    gpa: state?.gpa ?? null,
    pct: state?.pct ?? null,
    engGrade: cg.eng ?? state?.engGrade ?? null,
    csatGrades: {
      kor: cg.kor ?? null,
      math: cg.math ?? null,
      eng: cg.eng ?? state?.engGrade ?? null,
      inq1: cg.inq1 ?? null,
      inq2: cg.inq2 ?? null,
      hist: cg.hist ?? null,
    },
  };
}

export function renderAiSearchResults(state, data) {
  const query = (state.ai?.query || "").trim();
  if (!query) {
    return "";
  }

  const isLoading =
    (data?.susi?.length || 0) === 0 &&
    (data?.jeongsi?.length || 0) === 0 &&
    (data?._loadStatus?.susi?.status === "loading" || data?._loadStatus?.jeongsi?.status === "loading");

  if (isLoading) {
    return `<div class="quick-empty-box" role="status"><p class="source-caption no-margin">전국 대학·학과 데이터를 불러오는 중이에요…</p></div>`;
  }

  const parsed = parseNaturalQuery(query, data?.universities || []);
  const activeScale = parsed.scale || (state.scale === "5" || state.scale === "9" ? state.scale : null);
  if (parsed.needsScaleChoice && !activeScale) {
    return `
      <div class="quick-scale-prompt card" role="region" aria-label="등급제 선택 필요" data-scale-prompt="true">
        <p class="quick-scale-question"><strong>5등급제인가요, 9등급제인가요?</strong></p>
        <p class="source-caption no-margin">
          내신 ${parsed.gpa.toFixed(2)}등급을 대조하려면 등급제를 먼저 골라야 해요.
        </p>
        <div class="quick-scale-actions mt-10">
          <button type="button" class="btn-primary" data-action="choose-query-scale" data-val="5" data-qa="scale-5" data-query="${escapeHtml(query)}">5등급제</button>
          <button type="button" class="btn-primary" data-action="choose-query-scale" data-val="9" data-qa="scale-9" data-query="${escapeHtml(query)}">9등급제</button>
        </div>
      </div>
    `;
  }

  const effectiveQuery = parsed.searchQuery || query;
  const catalog = getAiCatalog(data);
  const allHits = searchTargetCatalog(catalog, effectiveQuery, Infinity);
  if (allHits.length === 0) {
    return `
      <div class="quick-empty-box" data-empty-bridge="doc-search">
        <p class="source-caption no-margin">
          "${escapeHtml(query)}"에 맞는 대학·학과를 찾지 못했어요. 학교명과 학과명을 짧게 띄어 써 보거나 아래 예시 학과를 눌러 보세요.
        </p>
        <div class="empty-bridge-actions mt-10">
          <button type="button" class="link-btn" data-action="ai-clear-search">검색어 지우기</button>
          <button type="button" class="btn-secondary" data-action="open-doc-search" data-query="${escapeHtml(query)}">대학·학과 검색 문서형 열기 →</button>
        </div>
      </div>
    `;
  }

  const showAll = parsed.isUnivOnly;
  const limit = showAll ? allHits.length : Math.max(12, state.ai?.searchLimit || 12);
  const hits = allHits.slice(0, limit);
  const remaining = allHits.length - hits.length;

  return `
    <div class="quick-hits-head">
      <span class="source-caption">검색 결과 ${allHits.length}건${showAll ? " (대학 전체 학과 표시)" : ` 중 ${hits.length}건 표시`}</span>
    </div>
    <div class="bu-search-list quick-search-list" role="list" aria-label="성적 대조 대상 대학·학과 검색 결과">
      ${hits
        .map((item) => {
          const bits = [];
          if (item.official2027Total > 0) bits.push(`2027 요강 ${item.official2027Total}전형`);
          if (item.hasGyogwa) bits.push("교과");
          if (item.hasHakjong) bits.push("학종");
          if (item.hasNonsul) bits.push("논술");
          if (item.hasSilgi) bits.push("실기");
          if (item.hasJeongsi) bits.push("정시");
          const safeUid = sanitizeUnivId(item.univId) || item.univId;
          return `
            <button type="button" class="bu-search-item" data-action="ai-select-target" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(item.dept)}">
              <div class="bu-search-item-main">
                <div class="bu-search-item-univ">${highlightSearchMatches(item.displayUniv, effectiveQuery)} · ${escapeHtml(item.region)}</div>
                <div class="bu-search-item-dept">${highlightSearchMatches(item.dept, effectiveQuery)}</div>
                <div class="bu-search-item-meta">${escapeHtml(bits.join(" · ") || "입학처 안내")}</div>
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
            <button type="button" class="btn-secondary full-width" data-action="ai-search-more">더 보기 (${remaining}건 더 있음)</button>
          </div>`
        : ""
    }
  `;
}

export function renderAiAnalysisDynamic(state, data) {
  const target = state.ai?.selectedTarget || null;
  if (!target) {
    return `
      <section id="sec-ai-metrics" class="doc-section card ai-placeholder-card" aria-label="판단 대기 안내">
        ${renderDocSectionHead("03", "수치 계산 · AI 판단 결과")}
        <p class="ai-placeholder-copy">
          위 <strong>02. 대학·학과 검색</strong>에서 관심 대학·학과를 고르면, 코드가 <strong>2027 공식 요강</strong>과 <strong>과거 입결</strong>을 꺼내 모집인원·경쟁률·수능최저·컷 차이(환산식 확인 시)를 계산하고 판단 문장을 만들어 드려요.
        </p>
        <div class="quick-example-chips mt-10" aria-label="바로 판단해 볼 예시 학과">
          ${AI_QUICK_EXAMPLES.map(
            (ex) =>
              `<button type="button" class="quick-chip-btn" data-action="ai-select-target" data-univ-id="${escapeHtml(ex.univId)}" data-dept="${escapeHtml(ex.dept)}">${escapeHtml(ex.label)} 바로 판단</button>`
          ).join("")}
        </div>
      </section>
    `;
  }

  const studentInput = buildAiStudentInputFromState(state);
  const computed = computeAdmissionMetrics(target, studentInput, data);
  const judgment = generateJudgmentSync(computed);
  const exportJsonObj = buildAiExportJson(computed, judgment);
  const exportJsonStr = JSON.stringify(exportJsonObj, null, 2);
  const externalPrompt = buildExternalAiPrompt(computed, judgment);

  const { official2027, cutoffs, guardrails } = computed;
  const csatSummaryParts = [];
  if (official2027.csatCounts.met > 0) csatSummaryParts.push(`충족 ${official2027.csatCounts.met}`);
  if (official2027.csatCounts.not_met > 0) csatSummaryParts.push(`미충족 ${official2027.csatCounts.not_met}`);
  if (official2027.csatCounts.need_input > 0) csatSummaryParts.push(`등급 입력필요 ${official2027.csatCounts.need_input}`);
  if (official2027.csatCounts.not_applicable > 0) csatSummaryParts.push(`미적용 ${official2027.csatCounts.not_applicable}`);
  if (official2027.csatCounts.manual_check > 0) csatSummaryParts.push(`요강확인 ${official2027.csatCounts.manual_check}`);
  if (official2027.csatCounts.unknown > 0) csatSummaryParts.push(`미확인 ${official2027.csatCounts.unknown}`);

  const quotaKpiValue =
    official2027.status === "chunk_pending"
      ? "불러오는 중…"
      : official2027.quotaKnownSum !== null
        ? `총 ${official2027.quotaKnownSum}명`
        : "미확인";
  const quotaKpiSub =
    official2027.status === "loaded"
      ? `2027 요강 ${official2027.totalTracks}개 전형${official2027.quotaUnknownCount > 0 ? ` (인원 미확인 ${official2027.quotaUnknownCount})` : ""}`
      : official2027.status === "chunk_pending"
        ? "2027 공식 요강 청크 적재 중"
        : "2027 공식 요강 미수록";

  const csatKpiValue =
    official2027.status === "loaded"
      ? csatSummaryParts[0] || "확인 필요"
      : official2027.status === "chunk_pending"
        ? "불러오는 중…"
        : "미수록";
  const csatKpiSub =
    official2027.status === "loaded"
      ? csatSummaryParts.join(" · ") || "2027 요강 기준"
      : "2027 공식 요강 확인 필요";

  const compKpiValue = cutoffs.competitionRateSummary
    ? cutoffs.competitionRateSummary.min === cutoffs.competitionRateSummary.max
      ? `${cutoffs.competitionRateSummary.min.toFixed(1)} : 1`
      : `${cutoffs.competitionRateSummary.min.toFixed(1)} ~ ${cutoffs.competitionRateSummary.max.toFixed(1)} : 1`
    : "미공개";
  const compKpiSub = cutoffs.quotaSummary
    ? `과거 입결 ${cutoffs.totalRows}건 · 모집 ${cutoffs.quotaSummary.min}~${cutoffs.quotaSummary.max}명`
    : `과거 입결 ${cutoffs.totalRows}건`;

  const cutDiffKpiValue =
    guardrails.comparableCount > 0
      ? `비교 가능 ${guardrails.comparableCount}건`
      : cutoffs.totalRows === 0
        ? "입결 미수록"
        : "직접 비교 불가";
  const cutDiffKpiSub =
    guardrails.allCutoffsBlocked
      ? `formulaVerified=false ${guardrails.blockedFormulaFalseCount}건 차단`
      : `환산식 확인 ${guardrails.formulaVerifiedCount}건 · 차단 ${guardrails.blockedFormulaFalseCount}건`;

  const safeUid = sanitizeUnivId(computed.target.univId) || computed.target.univId;

  return `
    <!-- 선택된 대학·학과 바 -->
    <section class="card ai-selected-bar" aria-label="선택된 분석 대상">
      <div class="ai-selected-copy">
        <span class="ai-selected-eyebrow">선택된 대상 · ${escapeHtml(computed.target.region || "지역 미표기")} · ${escapeHtml(computed.target.campus)}</span>
        <h2 class="ai-selected-title">${escapeHtml(computed.target.displayUniv)} · ${escapeHtml(computed.target.dept)}</h2>
      </div>
      <div class="ai-selected-actions no-print">
        <button type="button" class="btn-secondary" data-action="bu-jump-target" data-origin="direct" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(computed.target.dept)}">전형 상세 문서 보기 →</button>
        <button type="button" class="link-btn" data-action="ai-clear-target">다른 학과 고르기</button>
      </div>
    </section>

    <!-- 03. 코드 계산 수치 결과 -->
    <section id="sec-ai-metrics" class="doc-section card stack" aria-label="코드 계산 수치 결과">
      ${renderDocSectionHead("03", "코드 계산 수치 결과 (2027 요강 · 과거 입결 분리)")}

      <div class="ai-kpi-grid" role="list" aria-label="핵심 계산 수치 요약">
        <div class="ai-kpi-card" role="listitem">
          <span class="ai-kpi-label">2027 요강 모집인원</span>
          <strong class="ai-kpi-value tabular">${escapeHtml(quotaKpiValue)}</strong>
          <span class="ai-kpi-sub">${escapeHtml(quotaKpiSub)}</span>
        </div>
        <div class="ai-kpi-card" role="listitem">
          <span class="ai-kpi-label">2027 수능최저 충족</span>
          <strong class="ai-kpi-value tabular">${escapeHtml(csatKpiValue)}</strong>
          <span class="ai-kpi-sub">${escapeHtml(csatKpiSub)}</span>
        </div>
        <div class="ai-kpi-card" role="listitem">
          <span class="ai-kpi-label">과거 입결 경쟁률</span>
          <strong class="ai-kpi-value tabular">${escapeHtml(compKpiValue)}</strong>
          <span class="ai-kpi-sub">${escapeHtml(compKpiSub)}</span>
        </div>
        <div class="ai-kpi-card ${guardrails.allCutoffsBlocked ? "ai-kpi-card-blocked" : ""}" role="listitem">
          <span class="ai-kpi-label">컷 차이 비교 가능성</span>
          <strong class="ai-kpi-value tabular">${escapeHtml(cutDiffKpiValue)}</strong>
          <span class="ai-kpi-sub">${escapeHtml(cutDiffKpiSub)}</span>
        </div>
      </div>

      ${
        guardrails.hasBlockedRows
          ? `<div class="ai-guardrail-banner" role="note" data-formula-guardrail="active">
              <strong>비교 불가 차단 작동 중 (formulaVerified = false ${guardrails.blockedFormulaFalseCount}건)</strong>
              <p class="no-margin">${escapeHtml(guardrails.policyMessage)}</p>
            </div>`
          : ""
      }

      <!-- 3-A. 2027 공식 전형 요건 표 -->
      <div class="stack" data-ai-official2027="true" data-auto-linked-past="false">
        <div class="section-head-between">
          <h3 class="ai-subhead no-margin">2027학년도 공식 전형 요건 (요강 기준)</h3>
          <span class="source-caption">${escapeHtml(official2027.noAutoLinkNotice)}</span>
        </div>

        ${
          official2027.status === "chunk_pending"
            ? `<div class="quick-empty-box" role="status"><p class="source-caption no-margin">2027 공식 전형 요강 데이터를 불러오는 중이에요…</p></div>`
            : official2027.status === "not_covered" || official2027.tracks.length === 0
              ? `<div class="quick-empty-box"><p class="source-caption no-margin">이 모집단위는 현재 2027 공식 요건 데이터에 수록되지 않았어요. 최신 모집인원·수능최저·지원자격은 대학 입학처 원문을 확인해 주세요.</p></div>`
              : `<div class="doc-table-card ai-table-scroll">
                  <table class="doc-table">
                    <thead>
                      <tr>
                        <th scope="col">전형 (2027)</th>
                        <th scope="col" class="doc-col-num">모집인원</th>
                        <th scope="col">수능최저 충족 판정</th>
                        <th scope="col">지원자격 · 추천 · 출처</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${official2027.tracks
                        .map((tr) => {
                          const csatTone = getCsatStatusTone(tr.csatMinimum.status);
                          const srcLink = tr.primarySource?.officialUrl
                            ? renderSafeExternalLink(tr.primarySource.officialUrl, "2027 요강 원문 ↗", {
                                className: "receipt-link",
                                fallbackText: "입학처 확인",
                              })
                            : `<span class="source-caption">입학처 확인</span>`;
                          return `
                            <tr>
                              <th scope="row" class="doc-row-key">
                                <div>${escapeHtml(sanitizeDisplayText(tr.trackId))}</div>
                                <div class="source-caption">${escapeHtml(tr.seasonLabel)}${tr.group && tr.group !== "susi" ? ` · ${escapeHtml(tr.group)}군` : ""} · ${escapeHtml(tr.catalogBadge)}</div>
                              </th>
                              <td class="doc-col-num tabular">${escapeHtml(tr.quotaText)}</td>
                              <td>
                                <span class="ai-pill ${csatTone}">${escapeHtml(tr.csatMinimum.label)}</span>
                                <div class="source-caption mt-4">${escapeHtml(sanitizeDisplayText(tr.csatMinimum.ruleSummary))}</div>
                                <div class="source-caption">${escapeHtml(sanitizeDisplayText(tr.csatMinimum.detail))}</div>
                                ${
                                  tr.csatMinimum.caveats?.length > 0
                                    ? `<div class="ai-caveat-inline">※ ${escapeHtml(sanitizeDisplayText(tr.csatMinimum.caveats.join(" / ")))}</div>`
                                    : ""
                                }
                              </td>
                              <td>
                                ${
                                  tr.requiresRecommendation
                                    ? `<span class="ai-pill ai-pill-warn">학교장 추천 필수${tr.recommendationLimit ? ` (${escapeHtml(tr.recommendationLimit)})` : ""}</span>`
                                    : `<span class="source-caption">추천 요건 없음/확인</span>`
                                }
                                <div class="source-caption mt-4">${escapeHtml(sanitizeDisplayText(tr.selectionMethodSummary))}</div>
                                <div class="mt-4">${srcLink}</div>
                              </td>
                            </tr>
                          `;
                        })
                        .join("")}
                    </tbody>
                  </table>
                </div>`
        }
      </div>

      <!-- 3-B. 과거 입결 (2026 등) 컷·경쟁률·모집인원 표 -->
      <div class="stack" data-ai-cutoffs="true" data-auto-linked-2027="false">
        <div class="section-head-between">
          <h3 class="ai-subhead no-margin">과거 입결 자료 (2026 등 · 환산식 검증 게이트 적용)</h3>
          <span class="source-caption tabular">총 ${cutoffs.totalRows}건 (수시 ${cutoffs.susiCount} · 정시 ${cutoffs.jeongsiCount})</span>
        </div>

        ${
          cutoffs.allRows.length === 0
            ? `<div class="quick-empty-box"><p class="source-caption no-margin">이 모집단위의 과거 입결 행이 데이터에 수록되어 있지 않아요. 없는 입결 수치를 지어내지 않아요.</p></div>`
            : `<div class="doc-table-card ai-table-scroll">
                <table class="doc-table">
                  <thead>
                    <tr>
                      <th scope="col">학년도 · 전형</th>
                      <th scope="col">공개 컷 지표 (원문)</th>
                      <th scope="col">컷 차이 · 비교 가능성</th>
                      <th scope="col" class="doc-col-num">경쟁률 · 모집 · 충원</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${cutoffs.allRows
                      .map((r) => {
                        const metricsHtml =
                          r.metrics.length > 0
                            ? r.metrics
                                .map(
                                  (m) =>
                                    `<div class="tabular"><strong>${escapeHtml(m.formatted)}</strong> <span class="source-caption">${escapeHtml(sanitizeDisplayText(m.statLabel))} · ${escapeHtml(sanitizeDisplayText(m.scoreScale))}</span></div>`
                                )
                                .join("")
                            : `<span class="source-caption">컷 미공개</span>`;

                        const compBadgeClass =
                          r.formulaVerified && r.comparable
                            ? "ai-pill-ok"
                            : r.tier === "pending"
                              ? "ai-pill-muted"
                              : "ai-pill-blocked";

                        return `
                          <tr data-row-id="${escapeHtml(r.id)}" data-formula-verified="${r.formulaVerified ? "true" : "false"}">
                            <th scope="row" class="doc-row-key">
                              <div>${escapeHtml(r.yearLabel)} · ${escapeHtml(r.kindLabel)}</div>
                              <div class="source-caption">${escapeHtml(sanitizeDisplayText(r.admissionName))}${r.group && r.group !== "미표기" ? ` (${escapeHtml(r.group)}군)` : ""}</div>
                              <div class="source-caption">${escapeHtml(sanitizeDisplayText(r.eligibilityLabel))}</div>
                            </th>
                            <td>
                              ${metricsHtml}
                              ${r.inversionNote ? `<div class="ai-caveat-inline">※ ${escapeHtml(sanitizeDisplayText(r.inversionNote))}</div>` : ""}
                            </td>
                            <td>
                              <span class="ai-pill ${compBadgeClass}">${escapeHtml(r.tierLabel)}</span>
                              <div class="source-caption mt-4">${escapeHtml(sanitizeDisplayText(r.cutDiffText))}</div>
                            </td>
                            <td class="doc-col-num tabular">
                              <div>경쟁률 ${r.competitionRate !== null ? `${r.competitionRate.toFixed(1)}:1` : "미공개"}</div>
                              <div class="source-caption">모집 ${r.quota !== null ? `${r.quota}명` : "미공개"} · 충원 ${r.waitlistRank !== null ? `${r.waitlistRank}번` : "미공개"}</div>
                            </td>
                          </tr>
                        `;
                      })
                      .join("")}
                  </tbody>
                </table>
              </div>`
        }
      </div>
    </section>

    <!-- 04. AI 판단 해석 -->
    <section id="sec-ai-judgment" class="doc-section card stack" aria-label="AI 판단 해석 결과" data-ai-engine="${escapeHtml(judgment.engine)}">
      ${renderDocSectionHead(
        "04",
        "AI 판단 해석",
        `<span class="ai-engine-chip">${escapeHtml(judgment.engineLabel)}</span>`
      )}

      <div class="ai-stance-box ${getStanceToneClass(judgment.overallStance.tone)}" data-ai-stance-code="${escapeHtml(judgment.overallStance.code)}">
        <span class="ai-stance-badge">${escapeHtml(judgment.overallStance.badge)}</span>
        <p class="ai-stance-headline no-margin">${escapeHtml(sanitizeDisplayText(judgment.overallStance.headline))}</p>
      </div>

      <div class="ai-analysis-grid">
        <article class="ai-analysis-block">
          <h3 class="ai-analysis-title">1. 안정 / 적정 / 상향 판단 근거</h3>
          <ul class="ai-bullet-list">
            ${judgment.tierRationale.map((line) => `<li>${escapeHtml(sanitizeDisplayText(line))}</li>`).join("")}
          </ul>
        </article>

        <article class="ai-analysis-block">
          <h3 class="ai-analysis-title">2. 조심할 점</h3>
          <ul class="ai-bullet-list">
            ${judgment.cautions.map((line) => `<li>${escapeHtml(sanitizeDisplayText(line))}</li>`).join("")}
          </ul>
        </article>

        <article class="ai-analysis-block">
          <h3 class="ai-analysis-title">3. 다음 확인할 것</h3>
          <ol class="ai-number-list">
            ${judgment.nextChecks.map((line) => `<li>${escapeHtml(sanitizeDisplayText(line))}</li>`).join("")}
          </ol>
        </article>
      </div>

      <p class="quiet-note-line no-margin">${escapeHtml(sanitizeDisplayText(judgment.disclaimer))}</p>
    </section>

    <!-- 05. JSON 내보내기 + NotebookLM / 클로드 프롬프트 복사 -->
    <section id="sec-ai-export" class="doc-section card stack no-print" aria-label="JSON 내보내기 및 외부 AI 프롬프트 복사">
      ${renderDocSectionHead("05", "JSON 내보내기 · NotebookLM / 클로드 프롬프트 복사")}
      <p class="source-caption no-margin">
        코드로 꺼낸 2027 요강·과거 입결·비교 불가 차단 규칙을 그대로 담아 NotebookLM이나 클로드에 붙여넣어 추가 상담을 이어갈 수 있어요.
      </p>

      <div class="ai-export-actions">
        <button type="button" class="btn-primary" data-action="ai-copy-prompt">
          <span>NotebookLM / 클로드용 프롬프트 복사</span>
        </button>
        <button type="button" class="btn-secondary" data-action="ai-download-json">
          <span>JSON 파일 내려받기</span>
        </button>
        <button type="button" class="btn-secondary" data-action="ai-copy-json">
          <span>JSON 복사</span>
        </button>
      </div>

      ${
        state.ai?.exportFallbackText
          ? `<div class="ai-fallback-box">
              <div class="section-head-between">
                <strong>직접 복사 영역 (브라우저 자동 복사 제한 시)</strong>
                <button type="button" class="link-btn" data-action="ai-dismiss-fallback">닫기</button>
              </div>
              <label class="sr-only" for="ai-fallback-textarea">복사할 내용</label>
              <textarea id="ai-fallback-textarea" class="ai-code-textarea" rows="8" readonly>${escapeHtml(state.ai.exportFallbackText)}</textarea>
            </div>`
          : ""
      }

      <details class="ai-preview-details">
        <summary class="details-summary-btn">복사될 프롬프트 · JSON 내용 미리보기</summary>
        <div class="stack mt-10">
          <div>
            <span class="field-label-dark">NotebookLM / 클로드 붙여넣기용 프롬프트</span>
            <pre class="ai-code-pre">${escapeHtml(externalPrompt)}</pre>
          </div>
          <div>
            <span class="field-label-dark">구조화 JSON 미리보기</span>
            <pre class="ai-code-pre">${escapeHtml(exportJsonStr)}</pre>
          </div>
        </div>
      </details>
    </section>
  `;
}

export function renderAiView(state, data) {
  const scale = state.scale === "5" || state.scale === "9" ? state.scale : null;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof state.gpa === "number" && Number.isFinite(state.gpa);
  const hasPct = typeof state.pct === "number" && Number.isFinite(state.pct);
  const query = state.ai?.query || "";
  const cg = state.ai?.csatGrades || {};
  const effEng = cg.eng ?? state.engGrade ?? null;
  const hasAnyCsat = CSAT_GRADE_FIELDS.some((f) => (f.key === "eng" ? effEng : cg[f.key]) != null);

  const bodyHtml = `
    <!-- 01. 한 줄 성적 대조표 (대학·지역별 50%·70%컷 차이 + 올해 2027 요강 상태) -->
    <section id="sec-ai-table" class="doc-section card stack" aria-label="성적 대조표">
      ${renderDocSectionHead("01", "성적 대조표 (대학·지역별 한눈에 비교)")}
      ${renderScoreTableControls(state, { idPrefix: "ai-st", includeDataQa: true })}
      <div id="ai-score-table" class="stack">
        ${renderScoreComparisonTableSection(state, data)}
      </div>
    </section>

    <!-- 02. 세부 수능최저·단일 학과 상세 입력 -->
    <section id="sec-ai-input" class="doc-section card stack" aria-label="세부 성적 및 수능최저 입력">
      ${renderDocSectionHead("02", "2027 수능최저 계산용 과목별 등급")}

      <div class="input-grid-2">
        <div class="stack">
          <div>
            <span class="tree-field-label">내신 체제 (${escapeHtml(COHORT_SCALE_GUIDE)})</span>
            <div class="segmented segmented-light" role="group" aria-label="내신 체제 선택">
              <button type="button" class="seg-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5" aria-pressed="${scale === "5"}">5등급제</button>
              <button type="button" class="seg-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9" aria-pressed="${scale === "9"}">9등급제</button>
            </div>
          </div>

          <div>
            <label class="tree-field-label" for="ai-gpa-input">내신 평균 등급 (${scale ? `${scale}등급제` : "등급제 미선택"}, 1.00~${maxGpa.toFixed(2)})</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 낮추기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="ai-gpa-input" class="big-number-input tabular" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? state.gpa.toFixed(2) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-gpa" />
                <span class="big-input-unit">등급</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 높이기">+</button>
            </div>
          </div>
        </div>

        <div class="stack">
          <div>
            <label class="tree-field-label" for="ai-pct-input">수능(모의고사) 국·수·탐 평균 백분위 (0~100%)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="ai-pct-input" class="big-number-input tabular" type="number" step="0.5" min="0" max="100" value="${hasPct ? state.pct.toFixed(1) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="1" aria-label="백분위 1% 올리기">+</button>
            </div>
          </div>

          <p class="source-caption no-margin">
            과목별 수능 등급을 넣으면 아래 단일 학과 상세에서 2027 수능최저 충족 여부를 계산해요.
          </p>
        </div>
      </div>

      <!-- 과목별 수능 등급 (수능최저 자동 판정용 · 선택 입력) -->
      <div class="ai-csat-box">
        <div class="section-head-between">
          <span class="tree-field-label no-margin">과목별 수능 등급 (2027 수능최저 자동 계산용 · 선택 입력)</span>
          ${
            hasAnyCsat
              ? `<button type="button" class="link-btn" data-action="ai-clear-csat">등급 초기화</button>`
              : `<span class="source-caption">미입력 시 최저 충족을 추측하지 않아요</span>`
          }
        </div>
        <div class="ai-csat-grid">
          ${CSAT_GRADE_FIELDS.map((f) => {
            const curVal = f.key === "eng" ? effEng : cg[f.key] ?? null;
            return `
              <div class="ai-csat-field">
                <label class="ai-csat-label" for="ai-csat-${f.key}">${escapeHtml(f.label)}</label>
                <select id="ai-csat-${f.key}" class="select-light" data-action="ai-csat-grade" data-subj="${f.key}">
                  <option value="" ${curVal == null ? "selected" : ""}>미입력</option>
                  ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                    .map((g) => `<option value="${g}" ${curVal === g ? "selected" : ""}>${g}등급</option>`)
                    .join("")}
                </select>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    </section>

    <!-- 03. 단일 학과 2027 요강·수능최저 상세 검색 -->
    <section id="sec-ai-search" class="doc-section card stack no-print" aria-label="단일 학과 2027 요강 검색">
      ${renderDocSectionHead("03", "단일 학과 2027 요강 · 수능최저 상세 확인")}
      <div class="search-input-wrap bu-big-search">
        ${ICONS.search}
        <label class="sr-only" for="ai-search-input">대학명 또는 학과명 검색</label>
        <input
          type="search"
          id="ai-search-input"
          class="search-input"
          value="${escapeHtml(query)}"
          placeholder="예: 연세대 물리학과, 부산대 기계, 경북대 컴공, 광운대 전자공학"
          data-action="ai-search"
          autocomplete="off"
        />
        <button type="button" id="ai-search-clear" class="search-clear-btn" data-action="ai-clear-search" aria-label="검색어 지우기" ${query ? "" : "hidden"}>×</button>
      </div>

      <div class="quick-example-chips" aria-label="빠른 예시 학과 선택">
        ${AI_QUICK_EXAMPLES.map(
          (ex) =>
            `<button type="button" class="quick-chip-btn" data-action="ai-select-target" data-univ-id="${escapeHtml(ex.univId)}" data-dept="${escapeHtml(ex.dept)}">${escapeHtml(ex.label)}</button>`
        ).join("")}
      </div>

      <div id="ai-search-results" class="stack">
        ${renderAiSearchResults(state, data)}
      </div>
    </section>

    <!-- 04~05 동적 결과 영역 -->
    <div id="ai-analysis-dynamic" class="stack">
      ${renderAiAnalysisDynamic(state, data)}
    </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-ai-table", num: "01", label: "성적 대조표" },
      { id: "sec-ai-input", num: "02", label: "수능최저 입력" },
      { id: "sec-ai-search", num: "03", label: "단일 학과" },
      { id: "sec-ai-metrics", num: "04", label: "2027 요강" },
      { id: "sec-ai-export", num: "05", label: "내보내기" },
    ],
    eyebrow: "성적 대조표 · 2026 입결 가계산 · 2027 요강 분리",
    title: "성적 대조표",
    subtitle: "대학·지역과 내신·백분위를 입력하면 작년 50%·70%컷과의 가계산 차이와 올해(2027) 요강 상태를 한 표로 비교해 드려요.",
    stageClass: "ai-stage",
    bodyHtml,
  });
}
