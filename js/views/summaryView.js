/**
 * 입결 자료 요약 · 2~4개 비교 · 개인정보 보호 공유/텍스트/A4 인쇄 분리 미리보기 · KST 작성일 · CSV 뷰
 * (P0-01 / P0-02 / P1-05 / P1-06 / P2-07 / P2-08)
 */

import { convert5To9Range, convert9To5Range } from "../core/converter.js";
import {
  evaluateSusi,
  evaluateJeongsi,
  getDataYearMeta,
  getRowMetrics,
  formatMetricValue,
  formatMetricDefinitionTitle,
} from "../core/evaluator.js";
import { evaluateStrategy } from "../core/strategy.js";
import {
  STANDARD_DISCLAIMER,
  describeSharePayload,
  describeExportPayloads,
  getKstTodayIso,
  getSummaryCompareCounts,
} from "../core/summary.js";
import { buildComparisonModel, resolveCampusLabel } from "../core/compare.js";
import { getOrBuildUnivMap, getEligibilityInfo } from "../core/search.js";
import { renderSafeExternalLink, sanitizeRowId } from "../core/security.js";
import { getMetricVerificationBadge } from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

export function getSavedEvaluatedItems(state, data, options = {}) {
  const includeScores = options.includeScores !== false;
  const gpa = includeScores ? state.gpa : null;
  const pct = includeScores ? state.pct : null;
  const engGrade = includeScores ? state.engGrade : null;
  const susiMap = new Map((data.susi || []).map((r) => [r.id, r]));
  const jeongsiMap = new Map((data.jeongsi || []).map((r) => [r.id, r]));
  const items = [];

  for (const id of state.savedIds || []) {
    if (susiMap.has(id)) {
      const row = susiMap.get(id);
      items.push({ kind: "susi", row, eval: evaluateSusi(gpa, state.scale, row) });
    } else if (jeongsiMap.has(id)) {
      const row = jeongsiMap.get(id);
      items.push({ kind: "jeongsi", row, eval: evaluateJeongsi(pct, engGrade, row) });
    }
  }
  return items;
}

export function getCompareEvaluatedItems(state, data, options = {}) {
  const includeScores = options.includeScores !== false;
  const gpa = includeScores ? state.gpa : null;
  const pct = includeScores ? state.pct : null;
  const engGrade = includeScores ? state.engGrade : null;
  const ids = Array.isArray(state.compareIds) && state.compareIds.length > 0
    ? state.compareIds
    : (state.savedIds || []).slice(0, 4);
  const susiMap = new Map((data.susi || []).map((r) => [r.id, r]));
  const jeongsiMap = new Map((data.jeongsi || []).map((r) => [r.id, r]));
  const items = [];

  for (const id of ids.slice(0, 4)) {
    if (susiMap.has(id)) {
      const row = susiMap.get(id);
      items.push({ kind: "susi", row, eval: evaluateSusi(gpa, state.scale, row) });
    } else if (jeongsiMap.has(id)) {
      const row = jeongsiMap.get(id);
      items.push({ kind: "jeongsi", row, eval: evaluateJeongsi(pct, engGrade, row) });
    }
  }
  return items;
}

function renderMetricsSummaryHtml(item) {
  const metrics = getRowMetrics(item.row, item.kind);
  if (metrics.length === 0) return `<span>컷 미공개</span>`;
  return metrics
    .map((m) => {
      const badge = getMetricVerificationBadge(m);
      return `<div class="summary-metric-line"><strong>${escapeHtml(formatMetricDefinitionTitle(item.row, m))}:</strong> <span class="tabular">${escapeHtml(formatMetricValue(m))}</span> <span class="verify-pill ${badge.cls}">${escapeHtml(badge.label)}</span></div>`;
    })
    .join("");
}

function renderComparisonSection(compareItems, univMap, hasExplicitCompare = false) {
  if (compareItems.length < 2) {
    const emptyGuide =
      compareItems.length === 0
        ? "비교함에 담은 대학·학과가 아직 없어요. 전형 상세나 수시·정시 입결 목록에서 <strong>[비교 담기]</strong>를 눌러 2~4개를 담아 보세요."
        : "지금 1개만 담겨 있어 아직 나란히 비교할 수 없어요. 다른 대학·학과를 1개 이상 더 담아 보세요.";
    return `
      <section class="card" data-compare-unavailable-notice="true" aria-label="2~4개 대학·학과 비교">
        <div class="section-head-between">
          <h3 class="section-title no-margin">2~4개 대학·학과 비교</h3>
          <span class="source-caption">현재 ${compareItems.length}개 선택</span>
        </div>
        <p class="source-caption mt-8 no-margin">${emptyGuide}</p>
        <div class="notice-bar notice-info mt-10">
          <span>${ICONS.alert}</span>
          <span>
            <strong>비교 기능 이용 안내:</strong> 대학마다 내신·수능 계산법과 반영 과목이 달라 공식 계산식이 아직 확인되지 않은 전형은 자동 점수 우열 비교를 꺼 두고, 담은 대학들의 발표 자료를 따로 정리해 참고용으로 보여드려요.
          </span>
        </div>
      </section>
    `;
  }

  const model = buildComparisonModel(compareItems);
  const plainReasons = Array.isArray(model.plainMismatchReasons) && model.plainMismatchReasons.length > 0
    ? model.plainMismatchReasons
    : model.axisMismatchReasons;
  const isCompareBlocked = model.comparableGroups.length === 0;

  return `
    <section class="card compare-panel" aria-label="2~4개 대학·학과 비교 결과">
      <div class="section-head-between mb-12">
        <div>
          <h3 class="section-title no-margin">대학·학과 비교 (${compareItems.length}개)</h3>
          <p class="source-caption mt-4 no-margin">대학별 계산식과 반영 과목 기준이 모두 확인된 경우에만 한 표로 비교하고, 아직 확인되지 않은 전형은 오해를 막기 위해 대학별 자료를 따로 보여드려요.</p>
        </div>
        <div class="inline-actions-wrap no-print">
          <button type="button" class="link-btn" data-action="copy-compare-csv">CSV 복사</button>
          <button type="button" class="link-btn" data-action="download-compare-csv">CSV 다운로드</button>
          ${hasExplicitCompare ? `<button type="button" class="link-btn" data-action="clear-compare">비교 비우기</button>` : ""}
        </div>
      </div>

      ${
        !model.allShareSameAxis && plainReasons.length > 0
          ? `<div class="notice-bar notice-warn compare-unavailable-box mb-12" data-compare-unavailable-notice="true">
              <span>${ICONS.alert}</span>
              <div>
                <strong>${isCompareBlocked ? "지금은 자동 점수 비교를 이용할 수 없어요 (대학별 발표 자료를 따로 보여드려요)" : "일부 대학은 계산 기준이 달라 따로 보여드려요"}</strong>
                <ul class="compare-reason-list">
                  ${plainReasons.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}
                </ul>
                <p class="source-caption mt-4 no-margin">같은 ‘등급’이나 ‘%’ 숫자라도 대학마다 계산 기준이 다르면 어느 곳이 더 높고 낮은지 바로 견줄 수 없어요. 아래에서 각 대학의 공식 발표 자료와 반영 기준을 따로 확인해 주세요.</p>
              </div>
            </div>`
          : ""
      }

      ${model.comparableGroups
        .map(
          (grp) => `
          <div class="compare-group-box mb-12" data-compare-same-axis="true">
            <div class="compare-group-head">
              <span class="tier-badge badge-near">동일 정의·산식 확인 그룹</span>
              <strong>${escapeHtml(grp.cohort)} · ${escapeHtml(grp.statLabel)} · ${escapeHtml(grp.scoreScale)} (${escapeHtml(grp.unit)})</strong>
            </div>
            <div class="compare-desktop-table">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>항목</th>
                    ${grp.items.map((it) => `<th>${escapeHtml(it.row.univName)} (${escapeHtml(resolveCampusLabel(it.row, univMap))})<br /><span class="source-caption">${escapeHtml(it.row.dept)}</span></th>`).join("")}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>학년도 · 전형</th>
                    ${grp.items.map((it) => `<td>${it.row.year}학년도<br /><span class="source-caption">${escapeHtml(it.row.admissionName)}</span></td>`).join("")}
                  </tr>
                  <tr>
                    <th>주요 지표 (${escapeHtml(grp.statLabel)})</th>
                    ${grp.items.map((it) => `<td class="tabular"><strong>${escapeHtml(formatMetricValue(it.primary))}</strong></td>`).join("")}
                  </tr>
                  <tr>
                    <th>모집 · 경쟁률</th>
                    ${grp.items.map((it) => `<td class="tabular">${it.row.quota != null ? `${it.row.quota}명` : "미표기"} / ${it.row.competitionRate != null ? `${it.row.competitionRate}:1` : "미표기"}</td>`).join("")}
                  </tr>
                  <tr>
                    <th>반영 기준</th>
                    ${grp.items.map((it) => `<td class="source-caption">${escapeHtml(it.row.subjectRule || "요강 확인")}</td>`).join("")}
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="compare-mobile-cards">
              ${grp.items
                .map(
                  (it) => `
                <div class="compare-mobile-card">
                  <div class="compare-mobile-title">${escapeHtml(it.row.univName)} (${escapeHtml(resolveCampusLabel(it.row, univMap))}) · ${escapeHtml(it.row.dept)}</div>
                  <div class="source-caption">${it.row.year}학년도 · ${escapeHtml(it.row.admissionName)}</div>
                  <div class="compare-mobile-metric tabular"><strong>${escapeHtml(grp.statLabel)}:</strong> ${escapeHtml(formatMetricValue(it.primary))}</div>
                  <div class="source-caption">모집 ${it.row.quota != null ? `${it.row.quota}명` : "미표기"} · 경쟁률 ${it.row.competitionRate != null ? `${it.row.competitionRate}:1` : "미표기"}</div>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        `
        )
        .join("")}

      ${
        model.separateItems.length > 0
          ? `<div class="compare-separate-wrap" data-compare-separate="true">
              <h4 class="sub-block-title">대학별 발표 자료 따로 보기 (계산 기준 미확인 또는 기준 상이 — 점수 우열 비교 안 함)</h4>
              <div class="compare-separate-grid">
                ${model.separateItems
                  .map((it) => {
                    const campus = resolveCampusLabel(it.row, univMap);
                    const elig = getEligibilityInfo(it.row);
                    const safeId = sanitizeRowId(it.row.id) || "";
                    return `
                  <article class="compare-sep-card">
                    <div class="section-head-between">
                      <span class="tier-badge badge-uncomparable">따로 참고 · 직접 비교 불가</span>
                      ${hasExplicitCompare && safeId ? `<button type="button" class="link-btn no-print" data-action="toggle-compare" data-id="${escapeHtml(safeId)}">비교 빼기</button>` : ""}
                    </div>
                    <div class="compare-mobile-title mt-8">${escapeHtml(it.row.univName)} (${escapeHtml(campus)}) · ${escapeHtml(it.row.dept)}</div>
                    <div class="source-caption">${it.row.year}학년도 · ${escapeHtml(it.row.admissionName)} · ${escapeHtml(elig.shortBadge)}</div>
                    <div class="mt-8">${renderMetricsSummaryHtml(it)}</div>
                    <div class="source-caption mt-4">이유: ${escapeHtml(it.separateReason || "대학별 계산 기준이 아직 확인되지 않았어요.")}</div>
                    <div class="source-caption mt-4">성적 기준: ${escapeHtml(it.row.scoreScale || "원문 확인")} · 출처: ${escapeHtml(it.row.source || "")}</div>
                  </article>
                `;
                  })
                  .join("")}
              </div>
            </div>`
          : ""
      }
    </section>
  `;
}

export function renderSummaryView(state, data, nowDate = new Date()) {
  const today = getKstTodayIso(nowDate);
  const univMap = getOrBuildUnivMap(data.universities);
  const shareOpts = {
    includeSavedIds: state.shareOptions?.includeSavedIds !== false,
    includeSensitiveProfile: state.shareOptions?.includeSensitiveProfile === true,
    includeSensitiveInShare: state.shareOptions?.includeSensitiveProfile === true,
    includeSensitiveInText: state.shareOptions?.includeSensitiveInText === true,
    includeSensitiveInPrint: state.shareOptions?.includeSensitiveInPrint === true,
  };
  const counts = getSummaryCompareCounts(state);
  const savedItems = getSavedEvaluatedItems(state, data, { includeScores: shareOpts.includeSensitiveInPrint });
  const compareItems = getCompareEvaluatedItems(state, data, { includeScores: shareOpts.includeSensitiveInPrint });
  const hasGpa = typeof state.gpa === "number" && Number.isFinite(state.gpa);
  const hasPct = typeof state.pct === "number" && Number.isFinite(state.pct);
  const hasEng = typeof state.engGrade === "number" && Number.isFinite(state.engGrade);
  const conv = hasGpa ? (state.scale === "5" ? convert5To9Range(state.gpa) : convert9To5Range(state.gpa)) : null;
  const convLabel = conv
    ? state.scale === "5"
      ? `9등급 추정 ${conv.low.toFixed(2)}~${conv.high.toFixed(2)} (비공식 · ${conv.modelVersion})`
      : `5등급 추정 ${conv.low.toFixed(2)}~${conv.high.toFixed(2)} (비공식 · ${conv.modelVersion})`
    : "미입력";

  // P0 차단: '성적 제외' 기본값에서는 성적·학년·계열 파생 전략 문구를 요약 시트/A4 인쇄에 절대 계산·출력하지 않음!
  const strategyResult = shareOpts.includeSensitiveInPrint
    ? evaluateStrategy(
        {
          scale: state.scale,
          gpa: state.gpa,
          gradeYear: state.gradeYear || "",
          track: state.track || "이과",
          ...state.strategy,
        },
        data.inquiry2028
      )
    : null;

  const sharePreview = describeSharePayload(state, shareOpts);
  const exportPreviews = describeExportPayloads(state, shareOpts);
  const exampleBadge = state.isExampleScoreMode ? " [예시 값]" : "";

  return `
    <div class="stack">
      <div class="page-header no-print">
        <h1 class="page-title" tabindex="-1">입결 자료 요약 · 비교 카드</h1>
        <p class="page-subtitle">담아둔 대학의 입결 영수증과 2~4개 비교, 개인정보 보호 공유·복사·A4 인쇄를 지원해요(작성일 서울 KST ${escapeHtml(today)}).</p>
      </div>

      ${
        state.isSharedPreview
          ? `<section class="card notice-bar notice-warn no-print" role="status" aria-label="공유 링크 열람 안내">
              <div>
                <strong>공유 링크 열람 모드 (내 브라우저 저장 상태를 덮어쓰지 않았어요)</strong><br />
                ${
                  state.sharedLinkMeta?.legacyExposureNotice
                    ? `${escapeHtml(state.sharedLinkMeta.legacyExposureNotice)}<br />`
                    : state.sharedLinkMeta?.containsSensitive
                      ? "성적 포함 공유 링크로 열람 중이에요. 새로 링크를 공유할 때는 성적·학년·영어가 기본적으로 제외됩니다.<br />"
                      : "성적이 제외된 공유 관심 대학 목록을 미리 보고 있어요.<br />"
                }
                ${
                  state.sharedLinkMeta?.rejectedFields?.length > 0
                    ? `<span class="source-caption">범위 밖·빈 수치 미입력 처리됨: ${escapeHtml(state.sharedLinkMeta.rejectedFields.join(", "))}</span>`
                    : ""
                }
                <div class="empty-actions mt-10">
                  <button type="button" class="btn-secondary" data-action="apply-shared-to-local">이 관심 목록을 내 저장소에 반영</button>
                  <button type="button" class="btn-secondary" data-action="exit-shared-preview">내 기존 저장 상태로 돌아가기 (URL 정리)</button>
                </div>
              </div>
            </section>`
          : ""
      }

      ${
        state.storageBlocked
          ? `<div class="notice-bar notice-warn no-print" role="status">
              <span>브라우저 저장 공간이 차단되어 있어 현재 탭에서만 임시 동작 중이에요. 페이지를 닫기 전 인쇄하거나 CSV로 저장해 주세요.</span>
            </div>`
          : ""
      }

      <!-- 상단 출력·공유·기록 관리 영역 (공유·텍스트·A4 인쇄 각각 포함 항목 분리 미리보기) -->
      <section class="card no-print stack" aria-label="공유·텍스트·인쇄 개인정보 설정">
        <div class="action-bar">
          <button type="button" class="btn-primary" data-action="print-summary">
            ${ICONS.print}
            <span>A4 인쇄 / PDF 저장 (분량에 따라 자동 쪽 나누기${shareOpts.includeSensitiveInPrint ? " · 성적 포함" : " · 성적 제외 기본"})</span>
          </button>
          ${
            !shareOpts.includeSensitiveProfile
              ? `<button type="button" class="btn-secondary" data-action="copy-share-url">
                  ${ICONS.link}
                  <span>공유 링크 복사 (성적 제외 · 기본)</span>
                </button>`
              : `<button type="button" class="btn-secondary" data-action="confirm-copy-sensitive-share">
                  ${ICONS.link}
                  <span>포함 항목·위험 확인 후 성적 포함 링크 복사</span>
                </button>`
          }
          <button type="button" class="btn-secondary" data-action="copy-summary-text">
            ${ICONS.copy}
            <span>요약·상담 텍스트 복사 (${shareOpts.includeSensitiveInText ? "성적 포함" : "성적 제외 기본"})</span>
          </button>
        </div>

        <div class="share-privacy-box">
          <div class="share-options-row">
            <label class="checkbox-row">
              <input type="checkbox" data-action="toggle-share-saved-ids" ${shareOpts.includeSavedIds ? "checked" : ""} />
              <span>공유 링크에 관심 대학 목록 포함</span>
            </label>
            <label class="checkbox-row">
              <input type="checkbox" data-action="toggle-share-sensitive" ${shareOpts.includeSensitiveProfile ? "checked" : ""} />
              <span>공유 링크에 성적·학년·영어 포함 (기본 꺼짐)</span>
            </label>
            <label class="checkbox-row">
              <input type="checkbox" data-action="toggle-text-sensitive" ${shareOpts.includeSensitiveInText ? "checked" : ""} />
              <span>요약 텍스트에 성적·학년·영어 포함 (기본 꺼짐)</span>
            </label>
            <label class="checkbox-row">
              <input type="checkbox" data-action="toggle-print-sensitive" ${shareOpts.includeSensitiveInPrint ? "checked" : ""} />
              <span>A4 인쇄에 성적·학년·영어 포함 (기본 꺼짐)</span>
            </label>
          </div>

          <div class="export-preview-grid" aria-label="채널별 출력 항목 미리보기">
            <div class="export-preview-item" data-export-preview="share">
              <strong>1. 공유 링크:</strong>
              <span>${escapeHtml(exportPreviews.share.includedFields.join(", ") || "기본 화면 링크만")}</span>
              ${exportPreviews.share.excludedNotice ? `<span class="source-caption">(${escapeHtml(exportPreviews.share.excludedNotice)})</span>` : ""}
            </div>
            <div class="export-preview-item" data-export-preview="text">
              <strong>2. 텍스트 복사:</strong>
              <span>${escapeHtml(exportPreviews.text.includedFields.join(", "))}</span>
              ${exportPreviews.text.excludedNotice ? `<span class="source-caption">(${escapeHtml(exportPreviews.text.excludedNotice)})</span>` : ""}
            </div>
            <div class="export-preview-item" data-export-preview="print">
              <strong>3. A4 인쇄:</strong>
              <span>${escapeHtml(exportPreviews.print.includedFields.join(", "))}</span>
              ${exportPreviews.print.excludedNotice ? `<span class="source-caption">(${escapeHtml(exportPreviews.print.excludedNotice)})</span>` : ""}
            </div>
          </div>

          ${
            shareOpts.includeSensitiveProfile
              ? `<div class="notice-bar notice-warn mt-8">
                  <span>${ICONS.alert}</span>
                  <span><strong>민감 성적 포함 주의:</strong> ${escapeHtml(sharePreview.warning)} 위 포함 항목을 확인한 뒤 복사 버튼을 눌러 주세요.</span>
                </div>`
              : `<p class="source-caption mt-4 no-margin">기본 설정에서는 공유 링크, 요약 텍스트 복사, A4 인쇄 모두 내신·백분위·영어·학년·계열을 제외합니다.</p>`
          }
        </div>

        ${
          state.clipboardFallbackText
            ? `<div class="clipboard-fallback-box" role="region" aria-label="수동 복사 영역">
                <div class="section-head-between">
                  <strong>클립보드 자동 복사가 차단되었어요 — 아래 내용을 직접 선택해 복사하세요</strong>
                  <button type="button" class="link-btn" data-action="dismiss-clipboard-fallback">닫기</button>
                </div>
                <textarea class="clipboard-fallback-textarea" readonly rows="3" aria-label="복사할 내용">${escapeHtml(state.clipboardFallbackText)}</textarea>
              </div>`
            : ""
        }

        <div class="privacy-cleanup-bar">
          <div class="privacy-cleanup-copy">
            <strong>공용 기기 안내:</strong> 학교·도서관·PC방 등 공용 기기에서는 사용 후 아래 버튼으로 성적과 기록을 지워 주세요. (기본 설정에서는 성적 숫자를 브라우저 영구 저장소에 남기지 않아요.)
          </div>
          <div class="inline-actions-wrap">
            <label class="checkbox-row">
              <input type="checkbox" data-action="toggle-persist-scores" ${state.persistSensitiveScores ? "checked" : ""} />
              <span>이 기기에 내 성적 기억하기</span>
            </label>
            <button type="button" class="btn-danger-outline" data-action="clear-all-data">내 성적·기록 지우기</button>
          </div>
        </div>
      </section>

      <!-- 2~4개 대학·학과 비교 섹션 -->
      ${renderComparisonSection(compareItems, univMap, counts.compareCount > 0)}

      <!-- 인쇄/열람용 요약 시트 (320px 세로 카드 + 데스크톱 표 + 컴팩트 A4 인쇄 리스트) -->
      <section class="summary-sheet" aria-label="입결 자료 참고 요약 시트">
        <header class="summary-sheet-header">
          <div>
            <h2 class="summary-sheet-title">입시코치 입결 자료 참고 요약</h2>
            <div class="source-caption tabular">작성일: ${escapeHtml(today)} (서울 KST) · 입결 자료 탐색 · 과거 지표 참고 (합격 확률 제시 아님)</div>
          </div>
          <span class="tier-badge badge-near">과거 원문 기준 참고용</span>
        </header>

        ${
          shareOpts.includeSensitiveInPrint
            ? `<div class="summary-kpi-grid" data-print-sensitive-included="true">
                <div class="summary-kpi">
                  <div class="metric-label">학년 · 계열${exampleBadge}</div>
                  <div class="metric-val">${escapeHtml(state.gradeYear || "미입력")} · ${escapeHtml(state.track || "미선택")}</div>
                </div>
                <div class="summary-kpi">
                  <div class="metric-label">참고 내신 (${state.scale}등급제${exampleBadge})</div>
                  <div class="metric-val">${hasGpa ? `${state.gpa.toFixed(2)}등급` : "미입력"}</div>
                </div>
                <div class="summary-kpi">
                  <div class="metric-label">비공식 추정 폭</div>
                  <div class="metric-val">${escapeHtml(convLabel)}</div>
                </div>
                <div class="summary-kpi">
                  <div class="metric-label">수능·모고 백분위${exampleBadge}</div>
                  <div class="metric-val">${hasPct ? `${state.pct.toFixed(1)}%` : "미입력"}${hasEng ? ` (영${state.engGrade})` : ""}</div>
                </div>
              </div>`
            : `<div class="notice-bar notice-info" data-print-sensitive-excluded="true">
                <span><strong>개인정보 보호 기본 모드:</strong> 내신·백분위·영어·학년·계열을 제외하고 관심 대학·전형·원문 지표만 표시·인쇄합니다. (성적까지 함께 인쇄하려면 상단 'A4 인쇄에 성적·학년·영어 포함'을 선택하세요.)</span>
              </div>`
        }

        <div>
          <div class="section-head-between mb-10">
            <h3 class="summary-sub-title">담아둔 관심 대학·학과 입결 자료 (${savedItems.length}/8개)</h3>
            ${
              savedItems.length > 0
                ? `<button type="button" class="link-btn no-print" data-action="clear-saved">목록 비우기</button>`
                : ""
            }
          </div>

          ${
            savedItems.length === 0
              ? `<div class="notice-bar notice-info notice-col">
                  <div>
                    아직 담아둔 대학이 없어요. <strong>수시 입결</strong>이나 <strong>정시 입결</strong>, <strong>전형 상세</strong> 화면에서 <strong>[+ 요약에 담기]</strong> 버튼을 누르면 여기에 정리돼요.
                  </div>
                  <div class="empty-actions no-print">
                    <button type="button" class="btn-secondary" data-nav="susi">수시 입결 자료 담으러 가기</button>
                    <button type="button" class="btn-secondary" data-nav="jeongsi">정시 입결 자료 담으러 가기</button>
                  </div>
                </div>`
              : `
                <!-- 320px~639px 모바일 세로 카드 + A4 컴팩트 인쇄 리스트 -->
                <div class="summary-mobile-cards" aria-label="담아둔 대학 세로 요약 카드">
                  ${savedItems
                    .map((item) => {
                      const yearMeta = getDataYearMeta(item.row.year);
                      const safeId = sanitizeRowId(item.row.id) || "";
                      const campus = resolveCampusLabel(item.row, univMap);
                      const elig = getEligibilityInfo(item.row);
                      return `
                        <article class="summary-mobile-card summary-print-item">
                          <div class="summary-mobile-card-head">
                            <span class="tier-badge badge-${escapeHtml(item.eval.tier)}">${item.eval.tierMeta.symbol} ${escapeHtml(item.eval.tierMeta.label)}</span>
                            <span class="year-badge year-badge-${yearMeta.tone}">${escapeHtml(yearMeta.badgeLabel)}</span>
                            <span class="elig-pill elig-pill-${escapeHtml(elig.tone)}">${escapeHtml(elig.shortBadge)}</span>
                          </div>
                          <div class="summary-mobile-univ">${escapeHtml(item.row.univName)} (${escapeHtml(campus)}) · ${escapeHtml(item.row.dept)}</div>
                          <div class="source-caption">${escapeHtml(item.row.region)} · ${escapeHtml(item.row.admissionName)}${item.eval.isComprehensive ? " · 학종 서류/세특 확인 필수" : ""}</div>
                          <div class="summary-mobile-metrics mt-6">${renderMetricsSummaryHtml(item)}</div>
                          <div class="source-caption mt-4">${escapeHtml(item.eval.diffText)}</div>
                          <div class="summary-mobile-foot mt-6">
                            <span class="source-caption">출처: ${escapeHtml(item.row.source || "")} (등급 ${escapeHtml(item.row.confidenceGrade || "B")})</span>
                            <div class="inline-actions-wrap no-print">
                              ${renderSafeExternalLink(item.row.sourceUrl, "원문", { className: "link-btn" })}
                              <button type="button" class="link-btn" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-label="${escapeHtml(item.row.univName)} ${escapeHtml(item.row.dept)} 빼기">빼기</button>
                            </div>
                          </div>
                        </article>
                      `;
                    })
                    .join("")}
                </div>

                <!-- 데스크톱 표 -->
                <div class="data-table-wrap summary-desktop-table">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>비교 상태 · 자격</th>
                        <th>대학 · 캠퍼스</th>
                        <th>학과 · 전형</th>
                        <th>원문 지표 (학년도 · 검증)</th>
                        <th>해석 및 출처</th>
                        <th class="no-print">삭제</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${savedItems
                        .map((item) => {
                          const yearMeta = getDataYearMeta(item.row.year);
                          const safeId = sanitizeRowId(item.row.id) || "";
                          const campus = resolveCampusLabel(item.row, univMap);
                          const elig = getEligibilityInfo(item.row);
                          return `
                        <tr>
                          <td>
                            <span class="tier-badge badge-${escapeHtml(item.eval.tier)}">${item.eval.tierMeta.symbol} ${escapeHtml(item.eval.tierMeta.label)}</span>
                            <div class="source-caption mt-4">${escapeHtml(elig.shortBadge)}</div>
                            ${item.eval.boundaryHold ? `<div class="source-caption mt-4">경계 · 단일 판정 보류</div>` : ""}
                          </td>
                          <td><strong>${escapeHtml(item.row.univName)}</strong><br /><span class="source-caption">${escapeHtml(campus)} · ${escapeHtml(item.row.region)}</span></td>
                          <td>
                            ${escapeHtml(item.row.dept)}<br />
                            <span class="source-caption">${escapeHtml(item.row.admissionName)}${item.eval.isComprehensive ? " · 학종 서류/세특 확인 필수" : ""}</span>
                          </td>
                          <td>
                            ${renderMetricsSummaryHtml(item)}
                            <span class="year-badge year-badge-${yearMeta.tone}">${escapeHtml(yearMeta.badgeLabel)}</span>
                            <span class="source-caption">(등급 ${escapeHtml(item.row.confidenceGrade || "B")})</span>
                          </td>
                          <td>
                            <div>${escapeHtml(item.eval.diffText)}</div>
                            <div class="source-caption mt-4">출처: ${escapeHtml(item.row.source || "")}</div>
                          </td>
                          <td class="no-print">
                            <button type="button" class="link-btn" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-label="${escapeHtml(item.row.univName)} ${escapeHtml(item.row.dept)} 빼기">빼기</button>
                          </td>
                        </tr>`;
                        })
                        .join("")}
                    </tbody>
                  </table>
                </div>
              `
          }
        </div>

        ${
          shareOpts.includeSensitiveInPrint && strategyResult
            ? `<div data-print-strategy-included="true">
                <h3 class="summary-sub-title mb-10">전략 참고 요약 (추정 B/C · 미검증 기준선 구분 · 선택 포함)</h3>
                <div class="summary-strategy-list">
                  ${strategyResult.decisions
                    .map(
                      (d) => `
                    <div class="summary-strategy-item summary-strategy-${escapeHtml(d.status)}">
                      <div class="summary-strategy-title">${escapeHtml(d.title)} · <span class="summary-strategy-badge">${escapeHtml(d.badgeText)}</span></div>
                      <div class="summary-strategy-headline">${escapeHtml(d.headline)}</div>
                    </div>`
                    )
                    .join("")}
                </div>
              </div>`
            : `<div class="notice-bar notice-info" data-print-strategy-excluded="true">
                <span><strong>전략 참고 문구 제외(성적 제외 기본):</strong> 내신·학년·계열에서 파생되는 전략 참고 문구는 기본 요약과 A4 인쇄/PDF에 포함하지 않습니다.</span>
              </div>`
        }

        <footer class="summary-sheet-footer">
          <div><strong>신뢰등급 및 검증 라벨 안내</strong>: '대학 원문 확인' = 대학 입학처 발표 문서 원본 대조 숫자 · '2차 집계 참고' = 공개 자료 집계(개별 원문 미확인) · 등급 C = 현장 설명회 경험 기준선(미검증 · 전형 판단 대체 불가)</div>
          <div class="mt-6">${escapeHtml(STANDARD_DISCLAIMER)}</div>
        </footer>
      </section>
    </div>
  `;
}
