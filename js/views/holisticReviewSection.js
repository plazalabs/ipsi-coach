/**
 * 2027학년도 수시 학종 대학별 서류평가 요소·비율 공용 뷰 컴포넌트
 * (P1-06 인라인 스타일 제거 + P2-08 연세대 404/건국대 접근제한/성균관대 열람실패 원문 재확인 표기)
 * - 비율 공란(서울대 15행 · 한양대 서울 24행)은 공란("") 그대로 유지 (0%·동일 배점 가정 금지)
 */

import {
  getHolisticReviewUnivLabels,
  filterHolisticReviewUniversities,
} from "../core/holisticReview.js";
import { renderSafeExternalLink } from "../core/security.js";
import { ICONS, escapeHtml } from "../icons.js";

function formatSourceNoteKo(note) {
  return String(note || "")
    .replace(/PDF\s*URL\s*\(404\)/g, "원문 문서 주소(오류)")
    .replace(/직접 다운로드 URL/g, "직접 내려받기 주소")
    .replace(/URL/g, "주소");
}

function renderHolisticSourceAction(u) {
  if (u.sourceLinkStatus === "reverify_needed") {
    const portalHtml = u.admissionPortalUrl
      ? renderSafeExternalLink(u.admissionPortalUrl, "입학처 포털 재확인 ↗", {
          className: "link-btn",
          ariaLabel: `${u.univLabel} 입학처 포털에서 2027 학종 원문 재확인`,
        })
      : "";
    return `
      <span class="verify-pill verify-secondary" data-source-reverify="true">원문 재확인 필요</span>
      ${portalHtml}
    `;
  }
  if (!u.sourceUrl) return "";
  return renderSafeExternalLink(u.sourceUrl, "공식 원문 ↗", {
    className: "link-btn",
    ariaLabel: `${u.univLabel} 2027 학종 서류평가 원문 보기`,
  });
}

export function renderHolisticReviewSection(holisticData, selectedUnivLabel = "전체") {
  if (!holisticData || !Array.isArray(holisticData.universities) || holisticData.universities.length === 0) {
    return "";
  }

  const meta = holisticData.meta || {};
  const labels = getHolisticReviewUnivLabels(holisticData);
  const activeFilter = selectedUnivLabel && labels.includes(selectedUnivLabel) ? selectedUnivLabel : "전체";
  const visibleUnivs = filterHolisticReviewUniversities(holisticData, activeFilter);

  return `
    <section class="card holistic-section" aria-label="2027학년도 대학별 학종 서류평가 요소 및 비율">
      <div class="holistic-head">
        <div>
          <span class="holistic-cycle-tag">${escapeHtml(meta.cycle || "2027학년도 수시 기준")} · 대학 공식 원문</span>
          <h2 class="section-title holistic-main-title">대학별 학종 서류평가 요소·비율 (${meta.univCount || 9}개 대학 · ${meta.campusCount || 10}개 캠퍼스)</h2>
          <p class="source-caption no-margin">
            ${escapeHtml(meta.scope || "서류평가 내부 비율")} · 총 ${meta.trackCount || 56}개 전형·트랙, ${meta.totalRows || 173}개 평가요소 행 수록 (비율 공개 ${meta.ratioFilledRows || 134}행 · 비율 공란 ${meta.ratioBlankRows || 39}행)
          </p>
        </div>
      </div>

      <p class="quiet-note-line my-12">${escapeHtml(meta.notice || "")}</p>

      <div class="region-scroll no-print mb-14" role="group" aria-label="서류평가 대학 선택">
        <button type="button" class="filter-chip ${activeFilter === "전체" ? "is-active" : ""}" data-action="holistic-univ" data-val="전체" aria-pressed="${activeFilter === "전체"}">전체 (${labels.length})</button>
        ${labels
          .map(
            (lbl) =>
              `<button type="button" class="filter-chip ${activeFilter === lbl ? "is-active" : ""}" data-action="holistic-univ" data-val="${escapeHtml(lbl)}" aria-pressed="${activeFilter === lbl}">${escapeHtml(lbl)}</button>`
          )
          .join("")}
      </div>

      <div class="holistic-univ-list">
        ${visibleUnivs
          .map(
            (u) => `
          <article class="holistic-univ-card" data-holistic-univ="${escapeHtml(u.univLabel)}">
            <div class="holistic-univ-head">
              <div>
                <h3 class="holistic-univ-title">${escapeHtml(u.univLabel)}</h3>
                <span class="source-caption">${u.trackCount}개 전형 · ${u.rowCount}행</span>
              </div>
              <div class="inline-actions-wrap">
                <span class="holistic-ratio-badge ${u.hasNumericRatio ? "is-numeric" : "is-blank-only"}">
                  ${u.hasNumericRatio ? "서류 내 비율 공개" : "비율 미공개 (공란 유지)"}
                </span>
                ${renderHolisticSourceAction(u)}
              </div>
            </div>

            ${u.sourceLinkStatus === "reverify_needed" && u.sourceLinkNote ? `<p class="quiet-note-line mb-10">${escapeHtml(formatSourceNoteKo(u.sourceLinkNote))}</p>` : ""}
            ${u.note ? `<p class="holistic-univ-note">${escapeHtml(u.note)}</p>` : ""}

            <div class="data-table-wrap">
              <table class="data-table holistic-table">
                <thead>
                  <tr>
                    <th scope="col">전형명 · 세부트랙</th>
                    <th scope="col">서류평가 요소</th>
                    <th scope="col" class="holistic-ratio-col">서류 내 비율</th>
                  </tr>
                </thead>
                <tbody>
                  ${u.tracks
                    .map((track) =>
                      track.elements
                        .map((el, idx) => {
                          const isBlank = el.ratio === null;
                          return `
                            <tr data-holistic-row="true">
                              ${
                                idx === 0
                                  ? `<th scope="rowgroup" rowspan="${track.elements.length}" class="holistic-track-cell">${escapeHtml(track.trackName)}</th>`
                                  : ""
                              }
                              <td>${escapeHtml(el.element)}</td>
                              <td class="holistic-ratio-cell tabular ${isBlank ? "is-blank" : ""}" ${isBlank ? 'data-ratio-blank="true" aria-label="비율 공란 (원문 미공개)"' : ""}>${isBlank ? "" : escapeHtml(el.ratioText)}</td>
                            </tr>
                          `;
                        })
                        .join("")
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}

export function renderCompactUniversityHolisticBox(univObj) {
  if (!univObj || !Array.isArray(univObj.tracks) || univObj.tracks.length === 0) return "";

  return `
    <div class="bu-holistic-box" aria-label="${escapeHtml(univObj.univLabel)} 2027 서류평가 요소 및 비율">
      <div class="bu-holistic-head">
        <strong>${escapeHtml(univObj.univLabel)} 2027 서류평가 요소·비율 (대학 공식 원문)</strong>
        <div class="inline-actions-wrap">
          ${renderHolisticSourceAction(univObj)}
        </div>
      </div>
      ${
        univObj.sourceLinkStatus === "reverify_needed" && univObj.sourceLinkNote
          ? `<p class="source-caption my-4-8">${escapeHtml(formatSourceNoteKo(univObj.sourceLinkNote))}</p>`
          : ""
      }
      ${
        !univObj.hasNumericRatio
          ? `<p class="source-caption my-4-8">원문 모집요강에 요소별 수치가 공개되지 않아 비율 칸을 공란으로 유지해요.</p>`
          : `<p class="source-caption my-4-8">2027학년도 수시 서류평가 내부 비율 기준이에요.</p>`
      }
      <div class="bu-holistic-tracks">
        ${univObj.tracks
          .map(
            (t) => `
          <div class="bu-holistic-track">
            <div class="bu-holistic-track-name">${escapeHtml(t.trackName)}</div>
            <ul class="bu-holistic-el-list">
              ${t.elements
                .map((el) => {
                  const isBlank = el.ratio === null;
                  return `<li><span>${escapeHtml(el.element)}</span><span class="bu-holistic-ratio tabular ${isBlank ? "is-blank" : ""}" ${isBlank ? 'data-ratio-blank="true" aria-label="비율 공란"' : ""}>${isBlank ? "" : escapeHtml(el.ratioText)}</span></li>`;
                })
                .join("")}
            </ul>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}
