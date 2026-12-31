/**
 * 성적 대조표 공용 뷰 (첫 화면 중심 · '성적 대조표' 탭 · '내 등급으로 찾기' 공용)
 * - 입력 한 줄: 대학 또는 지역 / 등급제 / 등급 / 전형(기본 '학생부교과') / 영어 등급 / 자격 제한 전형 보기 스위치
 * - 결과 표 하나: 학과 | 전형 | 2026 50%컷 | 2026 70%컷 | 가계산 차이 | 경쟁률 | 모집인원 | 충원 | 올해 요강 상태
 * - 표 위 고정 안내: '전과목 평균으로 본 가계산입니다. 판정이 아닙니다.'
 * - 3묶음 구분: 컷보다 좋은 쪽 / 비슷(차이 0.10 이내) / 컷보다 나쁜 쪽
 * - 금지 판정어(안정·적정·상향·합격 가능성·확률·추천) 0건 · 인라인 style 0건 (엄격 CSP)
 */

import {
  SCORE_TABLE_DISCLAIMER,
  buildScoreComparisonTable,
} from "../core/scoreTable.js";
import { sanitizeUnivId, sanitizeRowId } from "../core/security.js";
import { to5 } from "../core/lampTree.js";
import { escapeHtml } from "../icons.js";

export const SCORE_TABLE_REGIONS = Object.freeze([
  "전체",
  "서울",
  "경기·인천",
  "대전·세종·충남",
  "충북",
  "부산·울산·경남",
  "대구·경북",
  "광주·전남",
  "전북",
  "강원",
  "제주",
]);

export const SCORE_TABLE_ADMISSION_TYPES = Object.freeze([
  { id: "교과", label: "학생부교과" },
  { id: "학종", label: "학생부종합" },
  { id: "논술", label: "논술" },
  { id: "실기", label: "실기" },
  { id: "정시", label: "정시(수능)" },
]);

function formatCutCell(val, unit, year) {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return `<span class="st-muted">미확인</span>`;
  }
  const yearNote = year && year !== 2026 ? `<span class="st-year-mini">${escapeHtml(String(year))}</span>` : "";
  if (unit === "%") {
    return `<span class="tabular">${escapeHtml(val.toFixed(1))}%</span>${yearNote}`;
  }
  const g5 = to5(val).toFixed(2);
  return `<span class="tabular">9등급제 ${escapeHtml(val.toFixed(2))}</span><span class="st-cut-5"> (5등급제 ${escapeHtml(g5)})</span>${yearNote}`;
}

function formatWaitlistCell(row) {
  const w = row?.waitlistRank;
  if (w === null || w === undefined || w === "") {
    return `<span class="st-muted">미확인</span>`;
  }
  if (typeof w === "number" && Number.isFinite(w)) {
    return `<span class="tabular">${w}번</span>`;
  }
  return `<span class="tabular">${escapeHtml(String(w))}</span>`;
}

function formatQuotaCell(row, smallQuota) {
  const q = row?.quota;
  if (typeof q !== "number" || !Number.isFinite(q)) {
    return `<span class="st-muted">미확인</span>`;
  }
  const badge = smallQuota ? ` <span class="st-badge st-badge-small" title="모집인원 3명 이하 소수 학과">소수</span>` : "";
  return `<span class="tabular">${q}명</span>${badge}`;
}

function formatCompCell(row) {
  const c = row?.competitionRate;
  if (typeof c !== "number" || !Number.isFinite(c)) {
    return `<span class="st-muted">미확인</span>`;
  }
  return `<span class="tabular">${c.toFixed(2)}:1</span>`;
}

function formatDiffCell(diffInfo) {
  if (!diffInfo) return `<span class="st-muted">미확인</span>`;
  if (!diffInfo.rankable) {
    return `<span class="st-muted">${escapeHtml(diffInfo.displayText)}</span>`;
  }
  const toneClass =
    diffInfo.group === "better"
      ? "st-diff-better"
      : diffInfo.group === "worse"
        ? "st-diff-worse"
        : diffInfo.group === "split"
          ? "st-diff-split"
          : "st-diff-near";
  const splitTag = diffInfo.isSplit ? ` <span class="st-badge st-badge-split">갈림</span>` : "";
  const cleanRange = diffInfo.displayText.replace(/\s*\(갈림\)$/, "");
  return `<strong class="tabular ${toneClass}">${escapeHtml(cleanRange)}</strong>${splitTag}`;
}

function formatOfficial2027Cell(status) {
  if (!status) return `<span class="st-muted">요강 자료 없음</span>`;
  const toneClass =
    status.code === "exact"
      ? "st-off-exact"
      : status.code === "bundled"
        ? "st-off-bundled"
        : status.code === "similar"
          ? "st-off-similar"
          : "st-off-muted";
  return `<span class="st-off-pill ${toneClass}">${escapeHtml(status.label)}</span>`;
}

/**
 * 한 줄 입력 바 렌더러 (대학 또는 지역 / 등급제 / 등급 / 전형 / 영어 등급 / 자격 제한 전형 보기)
 */
export function renderScoreTableControls(state, options = {}) {
  const st = state.scoreTable || {};
  const query = st.query ?? "";
  const region = st.region || "전체";
  const admissionType = st.admissionType || "교과";
  const isJeongsi = admissionType === "정시";
  const scale = state.scale === "5" || state.scale === "9" ? state.scale : null;
  const gpa = typeof state.gpa === "number" && Number.isFinite(state.gpa) ? state.gpa : "";
  const pct = typeof state.pct === "number" && Number.isFinite(state.pct) ? state.pct : "";
  const eng =
    typeof state.ai?.csatGrades?.eng === "number"
      ? state.ai.csatGrades.eng
      : typeof state.engGrade === "number"
        ? state.engGrade
        : "";
  const includeRestricted = Boolean(st.includeRestricted);
  const year = st.year || "2026";
  const prefix = options.idPrefix || "st";
  const includeDataQa = options.includeDataQa !== false;

  const qaAttr = (name) => (includeDataQa ? ` data-qa="${name}"` : "");

  return `
    <div class="score-bar-card" role="region" aria-label="성적 대조표 한 줄 입력">
      <div class="score-bar-row">
        <div class="score-bar-field score-bar-search-wrap">
          <label class="sr-only" for="${prefix}-query">대학 또는 지역, 학과, 성적 한 줄 입력</label>
          <input
            type="search"
            id="${prefix}-query"
            class="score-bar-input"
            value="${escapeHtml(query)}"
            placeholder="예: 안양대 9등급제 2.5 또는 경기·인천"
            data-action="st-query"${qaAttr("search")}
            autocomplete="off"
          />
        </div>

        <div class="score-bar-field score-bar-scale" role="group" aria-label="내신 등급제 선택">
          <button
            type="button"
            class="score-scale-btn ${scale === "5" ? "is-active" : ""}"
            data-action="st-scale"
            data-val="5"
            aria-pressed="${scale === "5"}"${qaAttr("scale-5")}
          >5등급제</button>
          <button
            type="button"
            class="score-scale-btn ${scale === "9" ? "is-active" : ""}"
            data-action="st-scale"
            data-val="9"
            aria-pressed="${scale === "9"}"${qaAttr("scale-9")}
          >9등급제</button>
        </div>

        <div class="score-bar-field score-bar-grade-wrap">
          <label class="sr-only" for="${prefix}-grade">${isJeongsi ? "수능 백분위" : "내신 등급"}</label>
          <input
            type="number"
            id="${prefix}-grade"
            class="score-bar-input score-bar-num tabular"
            inputmode="decimal"
            step="${isJeongsi ? "0.5" : "0.01"}"
            min="${isJeongsi ? "0" : "1"}"
            max="${isJeongsi ? "100" : scale === "5" ? "5" : "9"}"
            value="${escapeHtml(String(isJeongsi ? pct : gpa))}"
            placeholder="${isJeongsi ? "백분위" : "등급 (예: 2.5)"}"
            data-action="${isJeongsi ? "st-pct" : "st-gpa"}"${qaAttr("grade")}
          />
        </div>

        <div class="score-bar-field score-bar-select-wrap">
          <label class="sr-only" for="${prefix}-adm">전형 선택</label>
          <select id="${prefix}-adm" class="score-bar-select" data-action="st-admission">
            ${SCORE_TABLE_ADMISSION_TYPES.map(
              (t) => `<option value="${t.id}" ${admissionType === t.id ? "selected" : ""}>${t.label}</option>`
            ).join("")}
          </select>
        </div>

        <div class="score-bar-field score-bar-eng-wrap">
          <label class="sr-only" for="${prefix}-eng">영어 등급</label>
          <select id="${prefix}-eng" class="score-bar-select" data-action="st-eng"${qaAttr("english-value")}>
            <option value="" ${eng === "" ? "selected" : ""}>영어 등급</option>
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
              .map((g) => `<option value="${g}" ${Number(eng) === g ? "selected" : ""}>영어 ${g}등급</option>`)
              .join("")}
          </select>
        </div>
      </div>

      <div class="score-bar-subrow">
        <div class="score-bar-sub-left">
          <label class="score-bar-mini-label" for="${prefix}-region">지역</label>
          <select id="${prefix}-region" class="score-bar-mini-select" data-action="st-region">
            ${SCORE_TABLE_REGIONS.map(
              (r) => `<option value="${r}" ${region === r ? "selected" : ""}>${r}</option>`
            ).join("")}
          </select>

          <label class="score-bar-mini-label" for="${prefix}-year">입결 학년도</label>
          <select id="${prefix}-year" class="score-bar-mini-select" data-action="st-year">
            <option value="2026" ${year === "2026" ? "selected" : ""}>2026학년도</option>
            <option value="2025" ${year === "2025" ? "selected" : ""}>2025학년도</option>
            <option value="2024" ${year === "2024" ? "selected" : ""}>2024학년도</option>
            <option value="전체" ${year === "전체" ? "selected" : ""}>전체 학년도</option>
          </select>
        </div>

        <label class="score-restricted-switch">
          <input
            type="checkbox"
            data-action="st-toggle-restricted"
            ${includeRestricted ? "checked" : ""}
          />
          <span>자격 제한 전형 보기 (농어촌·기회균형·지역인재 등)</span>
        </label>
      </div>

      <div class="score-quick-presets" aria-label="빠른 예시 입력">
        <span class="source-caption">바로 대조:</span>
        <button type="button" class="quick-chip-btn" data-action="st-preset" data-query="안양대 9등급제 2.5">안양대 9등급제 2.5</button>
        <button type="button" class="quick-chip-btn" data-action="st-preset" data-query="안양대 5등급제 2.5">안양대 5등급제 2.5</button>
        <button type="button" class="quick-chip-btn" data-action="st-preset" data-query="경기·인천 9등급제 2.5">경기·인천 교과 2.5</button>
        ${
          query || region !== "전체" || gpa !== "" || pct !== ""
            ? `<button type="button" class="link-btn" data-action="st-reset">입력 초기화</button>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderGroupedRowsHtml(tableResult, limit, showUnivCol) {
  const { groups, effective } = tableResult;
  const sections = [];

  if (effective.isNonRankTrack) {
    sections.push({
      key: "reference_only",
      title: `${effective.admissionType} · 숫자 참고 (차이로 줄 세우지 않음)`,
      tone: "ref",
      items: groups.reference_only,
    });
  } else {
    if (groups.better.length > 0) {
      sections.push({
        key: "better",
        title: `컷보다 좋은 쪽 (${groups.better.length}건)`,
        tone: "better",
        items: groups.better,
      });
    }
    if (groups.near.length > 0) {
      sections.push({
        key: "near",
        title: `비슷 · 차이 0.10 이내 (${groups.near.length}건)`,
        tone: "near",
        items: groups.near,
      });
    }
    if (groups.split && groups.split.length > 0) {
      sections.push({
        key: "split",
        title: `갈림 · 환산 구간이 0을 걸침 (${groups.split.length}건)`,
        tone: "split",
        items: groups.split,
      });
    }
    if (groups.worse.length > 0) {
      sections.push({
        key: "worse",
        title: `컷보다 나쁜 쪽 (${groups.worse.length}건)`,
        tone: "worse",
        items: groups.worse,
      });
    }
    const other = [...groups.reference_only, ...groups.need_score, ...groups.no_cut];
    if (other.length > 0) {
      sections.push({
        key: "other",
        title: `컷 미확인 · 성적 입력 대기 (${other.length}건)`,
        tone: "ref",
        items: other,
      });
    }
  }

  let renderedCount = 0;
  let html = "";
  for (const sec of sections) {
    if (renderedCount >= limit) break;
    const slice = sec.items.slice(0, limit - renderedCount);
    if (slice.length === 0) continue;
    html += `
      <tr class="score-group-row score-group-${sec.tone}" data-score-group="${sec.key}">
        <td colspan="9">${escapeHtml(sec.title)}</td>
      </tr>
    `;
    for (const item of slice) {
      const r = item.row;
      const safeUid = sanitizeUnivId(r.univId) || r.univId;
      const safeRowId = sanitizeRowId(r.id) || "";
      const campusBadge = item.campusLabel
        ? `<span class="st-campus-tag">${escapeHtml(item.campusLabel)}</span>`
        : "";
      const univTag = showUnivCol
        ? `<span class="st-univ-sub">${escapeHtml(r.univName)} ${campusBadge}</span>`
        : campusBadge;
      const restrTag = item.restricted ? ` <span class="st-badge st-badge-restr">자격제한</span>` : "";
      const recTag = item.recommendationCheck
        ? ` <span class="st-badge st-badge-rec">추천 필요 여부 확인</span>`
        : "";
      const cutYearLabel = r.year ? String(r.year) : "과거";
      html += `
        <tr class="score-data-row" data-row-id="${escapeHtml(safeRowId)}" data-dept="${escapeHtml(r.dept)}" data-campus="${escapeHtml(item.campusLabel || "")}">
          <th scope="row" class="st-col-dept">
            <button type="button" class="st-dept-link" data-action="bu-jump-target" data-origin="direct" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(r.dept)}" data-row-id="${escapeHtml(safeRowId)}">
              ${univTag}
              <span class="st-dept-name">${escapeHtml(r.dept)}</span>
            </button>
          </th>
          <td class="st-col-adm" data-label="전형">
            <span>${escapeHtml(r.admissionName || r.admissionType || "미확인")}</span>${restrTag}${recTag}
            <span class="st-year-caption">${escapeHtml(String(r.year || ""))}학년도</span>
          </td>
          <td class="doc-col-num" data-label="${escapeHtml(cutYearLabel)} 50%컷">${formatCutCell(item.diffInfo.cut50, item.diffInfo.cut50Unit, r.year)}</td>
          <td class="doc-col-num" data-label="${escapeHtml(cutYearLabel)} 70%컷">${formatCutCell(item.diffInfo.cut70, item.diffInfo.cut70Unit, r.year)}</td>
          <td class="doc-col-num st-col-diff" data-label="가계산 차이">${formatDiffCell(item.diffInfo)}</td>
          <td class="doc-col-num" data-label="경쟁률">${formatCompCell(r)}</td>
          <td class="doc-col-num" data-label="모집인원">${formatQuotaCell(r, item.smallQuota)}</td>
          <td class="doc-col-num" data-label="충원">${formatWaitlistCell(r)}</td>
          <td class="st-col-off27" data-label="올해 요강 상태 (2027)">${formatOfficial2027Cell(item.official2027Status)}</td>
        </tr>
      `;
      renderedCount += 1;
    }
  }
  return { html, renderedCount };
}

/**
 * 성적 대조표 결과 영역 렌더러
 */
export function renderScoreComparisonTableSection(state, data, overrideParams = null, options = {}) {
  const isLoadingCutoffs =
    (data?.susi?.length || 0) === 0 &&
    (data?.jeongsi?.length || 0) === 0 &&
    (data?._loadStatus?.susi?.status === "loading" || data?._loadStatus?.jeongsi?.status === "loading");

  if (isLoadingCutoffs) {
    return `
      <div class="quick-empty-box" role="status">
        <p class="source-caption no-margin">입결 데이터를 불러오는 중이에요… 잠시만 기다려 주세요.</p>
      </div>
    `;
  }

  const st = state.scoreTable || {};
  const params = overrideParams || {
    query: st.query || "",
    region: st.region || "전체",
    scale: state.scale,
    gpa: state.gpa,
    pct: state.pct,
    admissionType: st.admissionType || "교과",
    year: st.year || "2026",
    includeRestricted: Boolean(st.includeRestricted),
  };

  const hasScope =
    Boolean(String(params.query || "").trim()) ||
    (params.region && params.region !== "전체") ||
    Boolean(options.allowEmptyScope);

  if (!hasScope) {
    return `
      <div class="score-table-empty card">
        <p class="score-disclaimer-banner" role="note">${escapeHtml(SCORE_TABLE_DISCLAIMER)}</p>
        <p class="source-caption no-margin">
          위 한 줄 입력칸에 <strong>"안양대 9등급제 2.5"</strong>처럼 대학이나 지역을 입력하면 2026학년도 50%·70%컷과 2027학년도 요강 상태를 한 표에 보여드려요.
        </p>
      </div>
    `;
  }

  const result = buildScoreComparisonTable(params, data);
  const includeDataQa = options.includeDataQa !== false;
  const tableQaAttr = includeDataQa ? ` data-qa="result-table"` : "";

  // 등급은 있는데 등급제가 없으면 무조건 먼저 묻고 표 계산을 멈춘다
  if (result.needsScaleChoice) {
    return `
      <div class="quick-scale-prompt card" role="region" aria-label="등급제 선택 필요" data-scale-prompt="true">
        <p class="quick-scale-question"><strong>5등급제인가요, 9등급제인가요?</strong></p>
        <p class="source-caption no-margin">
          입력하신 내신 ${result.effective.gpa?.toFixed(2)}등급을 대조하려면 등급제를 먼저 골라야 해요. (기본값으로 5등급제를 추측하지 않아요.)
        </p>
        <div class="quick-scale-actions mt-10">
          <button type="button" class="btn-primary" data-action="st-scale" data-val="5" data-qa="scale-5">5등급제</button>
          <button type="button" class="btn-primary" data-action="st-scale" data-val="9" data-qa="scale-9">9등급제</button>
        </div>
      </div>
    `;
  }

  const showUnivCol = !result.effective.univ;
  const isSingleUniv = Boolean(result.effective.univ);
  const defaultLimit = isSingleUniv ? result.totalCount : Math.max(60, st.limit || 60);
  const limit = Math.min(result.totalCount, defaultLimit);
  const { html: tbodyHtml, renderedCount } = renderGroupedRowsHtml(result, limit, showUnivCol);
  const remaining = result.totalCount - renderedCount;

  const scopeLabelParts = [];
  if (result.effective.univ) scopeLabelParts.push(result.effective.univ.name);
  if (result.effective.region && result.effective.region !== "전체") scopeLabelParts.push(result.effective.region);
  scopeLabelParts.push(
    SCORE_TABLE_ADMISSION_TYPES.find((t) => t.id === result.effective.admissionType)?.label ||
      result.effective.admissionType
  );
  scopeLabelParts.push(result.effective.year === "전체" ? "전체 학년도" : `${result.effective.year}학년도 입결`);
  if (result.effective.kind === "susi" && result.effective.scale && result.effective.gpa !== null) {
    scopeLabelParts.push(`${result.effective.scale}등급제 ${result.effective.gpa.toFixed(2)}등급`);
  } else if (result.effective.kind === "jeongsi" && result.effective.pct !== null) {
    scopeLabelParts.push(`백분위 ${result.effective.pct.toFixed(1)}%`);
  }

  const cutYearHeading = result.effective.year === "전체" ? "과거" : result.effective.year;

  return `
    <div class="score-table-wrap" data-score-table-active="true">
      <div class="score-disclaimer-banner" role="note" data-score-disclaimer="true">
        <strong>${escapeHtml(SCORE_TABLE_DISCLAIMER)}</strong>
        <span class="score-disclaimer-sub">작년 입결(${escapeHtml(cutYearHeading)}학년도)과 올해 요강(2027학년도)은 학년도를 붙여 따로 표시합니다.</span>
      </div>

      <div class="score-summary-strip">
        <span class="score-scope-label">${escapeHtml(scopeLabelParts.join(" · "))} — 총 ${result.totalCount.toLocaleString()}건</span>
        <div class="score-group-pills">
          ${
            !result.effective.isNonRankTrack
              ? `<span class="st-pill st-pill-better">컷보다 좋은 쪽 ${result.groups.better.length}</span>
                 <span class="st-pill st-pill-near">비슷(±0.10) ${result.groups.near.length}</span>
                 ${
                   (result.groups.split?.length || 0) > 0 || result.effective.scale === "5"
                     ? `<span class="st-pill st-pill-split">갈림 ${result.groups.split?.length || 0}</span>`
                     : ""
                 }
                 <span class="st-pill st-pill-worse">컷보다 나쁜 쪽 ${result.groups.worse.length}</span>`
              : `<span class="st-pill st-pill-ref">학종·논술·실기: 차이 줄세우기 안 함 (숫자 참고)</span>`
          }
          ${
            result.hiddenRestrictedCount > 0 && !result.effective.includeRestricted
              ? `<span class="st-pill st-pill-muted">자격 제한 전형 ${result.hiddenRestrictedCount}건 제외됨</span>`
              : ""
          }
        </div>
      </div>

      ${
        result.totalCount === 0
          ? `<div class="quick-empty-box">
              <p class="source-caption no-margin">
                조건에 맞는 입결 행이 없어요. 입결 학년도를 '전체 학년도'로 바꾸거나 '자격 제한 전형 보기' 스위치를 켜서 확인해 보세요.
              </p>
            </div>`
          : `<div class="score-table-scroll">
              <table class="doc-table score-table"${tableQaAttr}>
                <thead>
                  <tr>
                    <th scope="col">학과</th>
                    <th scope="col">전형</th>
                    <th scope="col" class="doc-col-num">${escapeHtml(cutYearHeading)} 50%컷</th>
                    <th scope="col" class="doc-col-num">${escapeHtml(cutYearHeading)} 70%컷</th>
                    <th scope="col" class="doc-col-num">가계산 차이</th>
                    <th scope="col" class="doc-col-num">경쟁률</th>
                    <th scope="col" class="doc-col-num">모집인원</th>
                    <th scope="col" class="doc-col-num">충원</th>
                    <th scope="col">올해 요강 상태 (2027)</th>
                  </tr>
                </thead>
                <tbody>
                  ${tbodyHtml}
                </tbody>
              </table>
            </div>
            ${
              remaining > 0
                ? `<div class="mt-10 no-print">
                    <button type="button" class="btn-secondary full-width" data-action="st-load-more">
                      더 보기 (${remaining.toLocaleString()}건 남음)
                    </button>
                  </div>`
                : ""
            }`
      }
    </div>
  `;
}
