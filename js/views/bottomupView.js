/**
 * 목표 역산 (바텀업) 화면 렌더링 뷰 (P0-01 / P1-04 / P1-06 / P2-07 / P2-08)
 * - 캠퍼스 → 모집단위 → 학년도 → 전형·모집군·지원자격 선택기 제공 (복수 전형·군·학년도 누락 금지)
 * - 대학별 환산기준 미확인 행은 '직접 비교 불가 · 단순 참고'로 원문 지표만 열람
 * - 2028 권장과목은 5단계 매칭 분류(정확/유사/계열/학교 공통/미확인)를 고정 노출하며 권장·반영·필수를 구분
 * - 인라인 style 속성 0건 (엄격 CSP 준수)
 */

import {
  POPULAR_TARGETS,
  buildTargetCatalog,
  searchTargetCatalog,
  buildTargetReverseProfile,
} from "../core/bottomup.js";
import { formatConfidenceGrade, getDataYearMeta } from "../core/evaluator.js";
import { renderSafeExternalLink, sanitizeRowId, sanitizeUnivId } from "../core/security.js";
import { highlightSearchMatches, inferEligibilityType } from "../core/search.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { renderCompactUniversityHolisticBox } from "./holisticReviewSection.js";
import { clampPctClass, formatGroupBadge, renderMetricsCells, renderResultCaveatFooter } from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

let cachedCatalogRef = null;
let cachedCatalogLen = -1;
let cachedCatalog = [];

function getCatalog(data) {
  const curLen = (data?.susi?.length || 0) + (data?.jeongsi?.length || 0);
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
        예시로 <strong>"상명대 천안"</strong>, <strong>"평택대 글로벌자율전공"</strong>, <strong>"광운대 전자공학"</strong>, <strong>"서울대 의대"</strong>, 초성 <strong>"ㅂㅅㄷ"</strong>처럼 입력해 보세요.
      </div>
    `;
  }

  const catalog = getCatalog(data);
  const hits = searchTargetCatalog(catalog, query, 24);

  if (hits.length === 0) {
    return `
      <div class="card empty-state-card">
        <p class="empty-state-title">"${escapeHtml(query)}"에 맞는 대학·학과를 찾지 못했어요.</p>
        <p class="source-caption no-margin">대학 이름과 학과 키워드를 띄어 써 보거나(예: 평택대 글로벌자율전공, 광운대 전자공학) 아래 인기 목표 버튼을 눌러 보세요.</p>
        <div class="empty-actions">
          <button type="button" class="btn-secondary" data-action="bu-clear-search">검색어 지우기</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="bu-results-head">
      <h2 class="section-title no-margin">검색 결과 (${hits.length}개${hits.length >= 24 ? "+" : ""})</h2>
      <span class="source-caption">학과를 누르면 학년도·전형·군별 공식 입결과 2028 권장과목을 모두 확인할 수 있어요.</span>
    </div>
    <div class="bu-search-list" role="list" aria-label="목표 대학·학과 검색 결과">
      ${hits
        .map((item) => {
          const trackBits = [];
          if (item.hasGyogwa) trackBits.push("교과 입결");
          if (item.hasHakjong) trackBits.push("학종 입결");
          if (item.hasNonsul) trackBits.push("논술 입결");
          if (item.hasSilgi) trackBits.push("실기 입결");
          if (item.hasJeongsi) trackBits.push("정시 입결");
          if (item.hasSubjects2028) trackBits.push("2028 권장과목");
          const safeUid = sanitizeUnivId(item.univId) || item.univId;
          return `
            <button type="button" class="bu-search-item" data-action="bu-select-target" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(item.dept)}">
              <div class="bu-search-item-main">
                <div class="bu-search-item-univ">${highlightSearchMatches(item.displayUniv, query)} · ${escapeHtml(item.region)}</div>
                <div class="bu-search-item-dept">${highlightSearchMatches(item.dept, query)}</div>
                <div class="bu-search-item-meta">${escapeHtml(trackBits.join(" · ") || "입학처 안내")}</div>
              </div>
              <span class="bu-search-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>
          `;
        })
        .join("")}
    </div>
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
                    `<option value="${escapeHtml(opt.id)}" ${opt.id === card.row.id ? "selected" : ""}>${escapeHtml(opt.label)} — ${escapeHtml(opt.metricBrief)}</option>`
                )
                .join("")}
            </select>`
          : `<div class="source-caption">${escapeHtml(card.options[0].label)}</div>`
      }
      <p class="source-caption mt-4 no-margin">${escapeHtml(card.representativeReason)}</p>
    </div>
  `;
}

function renderGyogwaCard(card, state) {
  if (!card.available) {
    return `
      <article class="bu-track-card bu-track-pending">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">수시 · 학생부교과</div>
            <h3 class="bu-track-title">학생부교과 입결 미수록</h3>
          </div>
          <span class="tier-badge badge-pending">데이터 준비 중</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card.reason)}</p>
        ${
          card.admissionUrl
            ? `<div class="bu-track-foot">
                ${renderSafeExternalLink(card.admissionUrl, "입학처에서 교과 입결 보기", {
                  className: "link-btn tree-link-btn",
                  innerHtml: `<span>입학처에서 교과 입결 보기</span>${ICONS.externalLink}`,
                })}
              </div>`
            : ""
        }
      </article>
    `;
  }

  const { row, eval: ev, gapSentence } = card;
  const safeId = sanitizeRowId(row.id) || "";
  const isSaved = state.savedIds.includes(safeId);
  const gradeLabel = formatConfidenceGrade(row.confidenceGrade || "A");
  const yearMeta = getDataYearMeta(row.year);
  const eligibility = inferEligibilityType(row.admissionName);

  return `
    <article class="bu-track-card bu-track-${escapeHtml(ev.tier)}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">
            수시 · 학생부교과
            <span class="year-badge year-badge-${yearMeta.tone} tabular">${escapeHtml(yearMeta.badgeLabel)}</span>
            <span class="elig-pill">${escapeHtml(eligibility)}</span>
            ${ev.boundaryHold ? `<span class="boundary-pill">경계 · 단일 판정 보류</span>` : ""}
          </div>
          <h3 class="bu-track-title">${escapeHtml(row.admissionName)}</h3>
        </div>
        <span class="tier-badge tier-badge-lg badge-${escapeHtml(ev.tier)}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      ${renderTrackSelector(card, "gyogwa")}

      ${renderMetricsCells(row, "susi", ev)}

      <div class="verdict-box verdict-${escapeHtml(ev.tier)}">
        <div>${escapeHtml(gapSentence)}</div>
        ${ev.extraNote ? `<div class="verdict-extra-note">${escapeHtml(ev.extraNote)}</div>` : ""}
      </div>

      ${
        ev.comparable && !ev.boundaryHold && typeof ev.barPct === "number"
          ? `<div class="gauge-wrap" aria-label="과거 공개 지표 대비 위치 (합격 확률 아님)">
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

      <div class="bu-track-meta-row tabular">
        <span>정렬·반영: ${escapeHtml(row.rankingBasis || "원문 확인")}</span>
        <span>${escapeHtml(yearMeta.label)} · ${escapeHtml(gradeLabel)}</span>
      </div>

      <div class="bu-track-foot">
        <span class="source-caption">출처: ${escapeHtml(row.source || row.univName)} (${escapeHtml(yearMeta.label)} · ${escapeHtml(row.sourceLocator || row.cutLabel)})</span>
        <div class="card-footer-actions">
          ${renderSafeExternalLink(row.sourceUrl, row.confidenceGrade === "A" ? "입학처 원문" : "출처 보기", { className: "link-btn" })}
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderHakjongCard(card, state) {
  if (!card.available) {
    return `
      <article class="bu-track-card bu-track-pending">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">수시 · 학생부종합 (학종)</div>
            <h3 class="bu-track-title">학생부종합 입결 미수록</h3>
          </div>
          <span class="tier-badge badge-pending">데이터 준비 중</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card.reason)}</p>
        <div class="bu-hakjong-mini-guide">
          <strong>학종 생기부 핵심 체크</strong>
          <ul>
            ${card.saenggibuChecklist.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
          </ul>
        </div>
        ${renderCompactUniversityHolisticBox(card.holisticReviewUniv)}
        ${
          card.admissionUrl
            ? `<div class="bu-track-foot">
                ${renderSafeExternalLink(card.admissionUrl, "입학처에서 학종 입결 보기", {
                  className: "link-btn tree-link-btn",
                  innerHtml: `<span>입학처에서 학종 입결 보기</span>${ICONS.externalLink}`,
                })}
              </div>`
            : ""
        }
      </article>
    `;
  }

  const { row, eval: ev, gapSentence, saenggibuChecklist, holisticReviewUniv } = card;
  const safeId = sanitizeRowId(row.id) || "";
  const isSaved = state.savedIds.includes(safeId);
  const yearMeta = getDataYearMeta(row.year);
  const eligibility = inferEligibilityType(row.admissionName);

  return `
    <article class="bu-track-card bu-track-${escapeHtml(ev.tier)}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">
            수시 · 학생부종합 (학종 · 교과 성적 참고)
            <span class="year-badge year-badge-${yearMeta.tone} tabular">${escapeHtml(yearMeta.badgeLabel)}</span>
            <span class="elig-pill">${escapeHtml(eligibility)}</span>
            ${ev.boundaryHold ? `<span class="boundary-pill">경계 · 단일 판정 보류</span>` : ""}
          </div>
          <h3 class="bu-track-title">${escapeHtml(row.admissionName)}</h3>
        </div>
        <span class="tier-badge tier-badge-lg badge-${escapeHtml(ev.tier)}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      ${renderTrackSelector(card, "hakjong")}

      ${renderMetricsCells(row, "susi", ev)}

      <div class="verdict-box verdict-${escapeHtml(ev.tier)}">
        <div>${escapeHtml(gapSentence)}</div>
        <div class="verdict-extra-note">학종은 정성평가 전형으로 공개된 내신 등급은 '교과 성적 참고' 지표일 뿐이에요. 세특·이수과목·서류평가 요소를 함께 확인하세요.</div>
      </div>

      ${renderCompactUniversityHolisticBox(holisticReviewUniv)}

      <div class="bu-hakjong-mini-guide">
        <strong>생기부에서 확인할 사항</strong>
        <ul>
          ${saenggibuChecklist.slice(0, 2).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
        </ul>
      </div>

      <div class="bu-track-foot">
        <span class="source-caption">출처: ${escapeHtml(row.source || row.univName)} (${escapeHtml(yearMeta.label)} · ${escapeHtml(row.sourceLocator || row.cutLabel)})</span>
        <div class="card-footer-actions">
          ${renderSafeExternalLink(row.sourceUrl, row.confidenceGrade === "A" ? "입학처 원문" : "출처 보기", { className: "link-btn" })}
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderJeongsiCard(card, state) {
  if (!card.available) {
    return `
      <article class="bu-track-card bu-track-pending">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">정시 · 수능 위주</div>
            <h3 class="bu-track-title">정시 입결 미수록</h3>
          </div>
          <span class="tier-badge badge-pending">데이터 준비 중</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card.reason)}</p>
        ${
          card.admissionUrl
            ? `<div class="bu-track-foot">
                ${renderSafeExternalLink(card.admissionUrl, "입학처에서 정시 입결 보기", {
                  className: "link-btn tree-link-btn",
                  innerHtml: `<span>입학처에서 정시 입결 보기</span>${ICONS.externalLink}`,
                })}
              </div>`
            : ""
        }
      </article>
    `;
  }

  const { row, eval: ev, gapSentence, questionEstimate } = card;
  const safeId = sanitizeRowId(row.id) || "";
  const isSaved = state.savedIds.includes(safeId);
  const gradeLabel = formatConfidenceGrade(row.confidenceGrade || "A");
  const yearMeta = getDataYearMeta(row.year);
  const eligibility = inferEligibilityType(row.admissionName);

  return `
    <article class="bu-track-card bu-track-${escapeHtml(ev.tier)}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">
            정시 · ${escapeHtml(formatGroupBadge(row.group))}
            <span class="year-badge year-badge-${yearMeta.tone} tabular">${escapeHtml(yearMeta.badgeLabel)}</span>
            <span class="elig-pill">${escapeHtml(eligibility)}</span>
          </div>
          <h3 class="bu-track-title">${escapeHtml(row.admissionName)}</h3>
        </div>
        <span class="tier-badge tier-badge-lg badge-${escapeHtml(ev.tier)}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      ${renderTrackSelector(card, "jeongsi")}

      ${renderMetricsCells(row, "jeongsi", ev)}

      <div class="verdict-box verdict-${escapeHtml(ev.tier)}">
        <div>${escapeHtml(gapSentence)}</div>
        ${ev.extraNote ? `<div class="verdict-extra-note">${escapeHtml(ev.extraNote)}</div>` : ""}
        ${
          questionEstimate
            ? `<div class="verdict-extra-note">※ 미검증 시나리오 참고(모델 ${escapeHtml(questionEstimate.modelVersion)}, 국·수 각 최대 +6문항 범위). 실제 지원 적격·합격 예측이 아니에요.</div>`
            : ""
        }
        ${ev.englishWarning ? `<div class="verdict-eng-warn">⚠ ${escapeHtml(ev.englishWarningText)}</div>` : ""}
      </div>

      ${
        ev.comparable && typeof ev.barPct === "number"
          ? `<div class="gauge-wrap" aria-label="정시 과거 공개 지표 대비 위치 (합격 확률 아님)">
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

      <div class="bu-track-meta-row tabular">
        <span>척도: ${escapeHtml(row.scoreScale || "원문 확인")}</span>
        <span>${escapeHtml(yearMeta.label)} · ${escapeHtml(gradeLabel)}</span>
      </div>

      <div class="bu-track-foot">
        <span class="source-caption">출처: ${escapeHtml(row.source || row.univName)} (${escapeHtml(yearMeta.label)} · ${escapeHtml(row.sourceLocator || row.cutLabel)})</span>
        <div class="card-footer-actions">
          ${renderSafeExternalLink(row.sourceUrl, row.confidenceGrade === "A" ? "입학처 원문" : "출처 보기", { className: "link-btn" })}
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${escapeHtml(safeId)}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * 2028 권장과목 참고 카드 (P2-08: 정확/유사/계열/학교 공통/미확인 고정 노출, 권장·반영·필수 구분)
 */
function renderSubjects2028Section(subjects2028, univ) {
  const { status, matchLevel, matchBadge, matchLabel, requirementKind, entry, source, sourceUrl, notice, message } = subjects2028;

  let bodyHtml = "";
  if (status === "found" && entry) {
    const hasCore = Boolean(entry.core);
    const hasRec = Boolean(entry.recommended);

    bodyHtml = `
      <div class="bu-subj-match-note">
        <span class="match-tax-badge match-tax-${escapeHtml(matchLevel || "unverified")}" data-match-level="${escapeHtml(matchLevel || "unverified")}">${escapeHtml(matchBadge || "미확인")}</span>
        <span>매칭 분류: <strong>${escapeHtml(matchLabel)}</strong>${entry.college ? ` · ${escapeHtml(entry.college)}` : ""} (${escapeHtml(entry.dept)})</span>
      </div>

      <div class="bu-subj-req-strip">
        <strong>성격 구분 (권장 · 반영 · 필수 구분):</strong> ${escapeHtml(requirementKind || "권장 (필수 이수 기준 아님)")}
      </div>

      <div class="bu-subj-grid">
        ${
          entry.isUnified
            ? `
          <div class="bu-subj-box bu-subj-box-unified">
            <div class="bu-subj-box-label">반영·권장과목 참고 (대학 제시 통합 · 필수 여부 요강 확인)</div>
            <div class="bu-subj-box-val">${escapeHtml(entry.recommended || "진로·적성에 맞게 선택 이수")}</div>
          </div>
        `
            : `
          <div class="bu-subj-box bu-subj-box-core">
            <div class="bu-subj-box-label">핵심 권장과목 (지원 필수 기준 아님 · 전공 연계 권장)</div>
            <div class="bu-subj-box-val">${hasCore ? escapeHtml(entry.core) : "별도 지정 없음 (아래 권장과목 참고)"}</div>
          </div>
          <div class="bu-subj-box bu-subj-box-rec">
            <div class="bu-subj-box-label">일반 권장과목 (진로·전공 탐색 참고)</div>
            <div class="bu-subj-box-val">${hasRec ? escapeHtml(entry.recommended) : "별도 지정 없음 (진로에 맞게 선택)"}</div>
          </div>
        `
        }
      </div>

      ${entry.note ? `<div class="bu-subj-extra"><strong>세부 안내(비고):</strong> ${escapeHtml(entry.note)}</div>` : ""}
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
    <section class="card bu-subjects-card" aria-label="2028 대교협 권장과목 참고">
      <div class="bu-subjects-head">
        <span class="bu-subjects-icon" aria-hidden="true">${ICONS.book}</span>
        <div>
          <h2 class="section-title no-margin">2028 권장과목 참고 (필수 이수 기준 아님 · 원문 근거 A)</h2>
          <p class="source-caption mt-4 no-margin">고교학점제(2022 개정 교육과정) 진로 선택 참고 자료예요. 학교 개설 여부와 최종 모집요강을 확인하세요.</p>
        </div>
      </div>

      ${bodyHtml}

      <div class="notice-bar notice-info mt-14">
        <span>${ICONS.alert}</span>
        <div>
          <strong>필수 이수 기준(지원 자격)이 아닌 권장 참고 자료예요.</strong> ${escapeHtml(notice)}<br />
          <span class="source-caption">
            출처: ${escapeHtml(source)}
            ${sourceUrl ? ` · ${renderSafeExternalLink(sourceUrl, "공식 배포처 보기")}` : ""}
          </span>
        </div>
      </div>
    </section>
  `;
}

function renderSelectedTargetDetail(profile, state) {
  const { scale, gpa, pct, engGrade } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);

  return `
    <div class="tree-stage">
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="bu-clear-target">
            ${ICONS.arrowLeft}
            <span>다른 목표 학과 찾기</span>
          </button>
          <button type="button" class="tree-reset-link" data-action="tree-reset">입시 트리 처음</button>
        </div>
      </div>

      <section class="tree-result-banner bu-target-banner" aria-label="선택한 목표 대학 및 학과">
        <div class="tree-result-banner-main">
          <div class="bu-banner-univ">${escapeHtml(profile.displayUniv)} · ${escapeHtml(profile.univ.region)}${profile.college ? ` · ${escapeHtml(profile.college)}` : ""}</div>
          <h1 class="tree-result-title" tabindex="-1">${escapeHtml(profile.dept)}</h1>
          <p class="tree-result-disclaimer">
            공식 입결 탐색 · 과거 지표 참고 | 수록 학년도: ${escapeHtml(profile.availableYears.map((y) => `${y}학년도`).join("·") || "입결 미수록")}
            ${profile.availableJeongsiGroups.length > 0 ? ` · 정시 모집군: ${escapeHtml(profile.availableJeongsiGroups.map(formatGroupBadge).join("/"))}` : ""}
          </p>
        </div>
        <div class="tree-result-banner-actions no-print">
          ${
            profile.univ.admissionUrl
              ? renderSafeExternalLink(profile.univ.admissionUrl, "대학 입학처 ↗", { className: "tree-banner-btn" })
              : ""
          }
          <button type="button" class="tree-banner-btn" data-nav="techtree">성적 시나리오 · 생기부</button>
        </div>
      </section>

      <section class="card bu-my-score-strip no-print" aria-label="내 참고 성적 입력">
        <div class="bu-score-strip-head">
          <strong>내 참고 성적 입력</strong>
          <span class="source-caption">환산기준 미확인 행은 직접 비교하지 않고 원문 지표만 열람합니다.</span>
        </div>
        <div class="bu-score-strip-controls">
          <div class="bu-score-control-box">
            <div class="bu-score-label-row">
              <label for="bu-gpa-input">내 내신 (${scale}등급제)</label>
              <div class="bu-mini-toggle" role="group" aria-label="내신 체제">
                <button type="button" class="bu-mini-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5">5등급</button>
                <button type="button" class="bu-mini-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9">9등급</button>
              </div>
            </div>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="bu-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="${scale}등급 입력" inputmode="decimal" data-action="input-gpa" />
                <span class="big-input-unit">등급</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
            </div>
          </div>

          <div class="bu-score-control-box">
            <div class="bu-score-label-row">
              <label for="bu-pct-input">내 수능 백분위 (국·수·탐 평균)</label>
              <span class="source-caption">영어 ${engGrade}등급</span>
            </div>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="bu-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${pct.toFixed(1)}" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="1" aria-label="백분위 1% 올리기">+</button>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="전형별 공식 입결 원문 카드">
        <h2 class="section-title">전형·학년도·군별 공식 입결 (과거 지표 참고)</h2>
        <div id="bottomup-cards-dynamic" class="bu-tracks-grid">
          ${renderBottomupCardsOnly(profile, state)}
        </div>
      </section>

      ${renderResultCaveatFooter()}

      ${renderSubjects2028Section(profile.subjects2028, profile.univ)}

      ${renderExternalLinksSection("target", { univ: profile.univ, displayUniv: profile.displayUniv })}

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-primary" data-nav="techtree">
          ${ICONS.trendingUp}
          <span>성적 시나리오 · 생기부 가이드 보기</span>
        </button>
        <button type="button" class="btn-secondary" data-action="bu-clear-target">
          <span>다른 대학·학과 검색하기</span>
        </button>
        <button type="button" class="btn-secondary" data-nav="summary">
          ${ICONS.report}
          <span>요약·비교 카드 보기 (담아둔 대학 ${state.savedIds.length}개)</span>
        </button>
      </div>
    </div>
  `;
}

export function renderBottomupCardsOnly(profile, state) {
  return `
    ${renderGyogwaCard(profile.cards.gyogwa, state)}
    ${renderHakjongCard(profile.cards.hakjong, state)}
    ${renderJeongsiCard(profile.cards.jeongsi, state)}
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

  return `
    <div class="tree-stage">
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>입시 트리 처음</span>
          </button>
          <button type="button" class="tree-reset-link" data-nav="techtree">성적 시나리오 · 생기부 →</button>
        </div>
      </div>

      <div class="tree-question-head">
        <h1 class="tree-question-title" tabindex="-1">어느 대학·학과에 가고 싶나요?</h1>
        <p class="tree-question-sub">
          캠퍼스·모집단위를 고르면 학년도·전형·모집군·지원자격별 공식 입결 원문과 2028 권장과목 참고 자료를 한눈에 볼 수 있어요.
        </p>
      </div>

      <section class="tree-input-card bu-search-card" aria-label="목표 대학·학과 검색">
        <label class="tree-field-label" for="bu-search-input">대학명·캠퍼스·학과 복합 검색</label>
        <div class="search-input-wrap bu-big-search">
          ${ICONS.search}
          <input
            type="search"
            id="bu-search-input"
            class="search-input"
            value="${escapeHtml(bu.query || "")}"
            placeholder="예: 상명대 천안, 평택대 글로벌자율전공, 광운대 전자공학, 서울대 의대"
            data-action="bu-search"
            autocomplete="off"
          />
          <button type="button" id="bu-search-clear" class="search-clear-btn" data-action="bu-clear-search" aria-label="검색어 지우기" ${bu.query ? "" : "hidden"}>×</button>
        </div>

        <div id="bottomup-search-results" class="stack">
          ${renderBottomupSearchResults(state, data)}
        </div>
      </section>

      <section aria-label="인기 목표 바로 보기">
        <div class="bu-popular-head">
          <h2 class="section-title no-margin">인기 목표 바로 눌러보기</h2>
          <span class="source-caption">버튼을 누르면 전형별 원문 지표와 2028 권장과목이 열려요.</span>
        </div>
        <div class="bu-popular-grid">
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
        검색 가능 모집단위 ${totalDepts.toLocaleString()}개 · 2028 권장과목 ${subjectsCount.toLocaleString()}건 수록 (${data.recommendedSubjects?.meta?.publishedUnivCount || 50}개교: 대교협 47 + 연세·이화·숙명 3) · 공식 데이터만 안내해요.
      </p>
    </div>
  `;
}
