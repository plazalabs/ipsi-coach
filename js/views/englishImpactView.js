/**
 * '영어 한 등급의 값' 시뮬레이션 화면 (2차 D단계)
 * - 과목별 등급과 이수단위를 넣으면 대학 방식 평균과, 영어를 모두 한 등급 올렸을 때의 변화를 보여준다.
 * - 안양대(국영수과 상위 12과목 · 국영수사 상위 12과목 · 자유전공 상위 15과목)부터 기본 제공.
 * - 규칙을 읽을 수 없는 대학은 추측해 계산하지 않고 '요강 원문 확인'과 쪽수만 안내한다.
 * - 엄격 CSP 준수 (인라인 style 0건).
 */

import {
  SUBJECT_AREAS,
  evaluateUniversityEnglishImpact,
} from "../core/englishImpact.js";
import { renderDocShell, renderDocSectionHead } from "./cardHelpers.js";
import { escapeHtml } from "../icons.js";

function renderResultCard(card) {
  const res = card.result;
  if (!card.calculable || !res || !res.calculable) {
    return `
      <article class="card eng-result-card eng-result-blocked" data-eng-card="${escapeHtml(card.id)}">
        <div class="eng-result-head">
          <strong class="eng-result-title">${escapeHtml(card.title)}</strong>
          ${card.pageHint ? `<span class="st-off-pill st-off-muted">${escapeHtml(card.pageHint)}</span>` : ""}
        </div>
        <p class="source-caption mt-6 no-margin">${escapeHtml(res?.reason || "반영 규칙을 자동 계산할 수 없어 계산하지 않습니다.")}</p>
      </article>
    `;
  }

  return `
    <article class="card eng-result-card" data-eng-card="${escapeHtml(card.id)}">
      <div class="eng-result-head">
        <div>
          <strong class="eng-result-title">${escapeHtml(card.title)}</strong>
          <div class="source-caption">${escapeHtml(card.subtitle || "")}</div>
        </div>
        ${card.pageHint ? `<span class="st-off-pill st-off-exact">${escapeHtml(card.pageHint)}</span>` : ""}
      </div>

      <div class="eng-result-numbers tabular">
        <div class="eng-num-box">
          <span class="eng-num-label">현재 평균</span>
          <strong class="eng-num-val">${escapeHtml(res.beforeText)}</strong>
        </div>
        <span class="eng-arrow" aria-hidden="true">→</span>
        <div class="eng-num-box eng-num-after">
          <span class="eng-num-label">영어 모두 1등급 상승 시</span>
          <strong class="eng-num-val">${escapeHtml(res.afterText)}</strong>
        </div>
      </div>

      <p class="eng-student-impact" data-eng-impact-msg="true">
        <strong>${escapeHtml(res.studentMessage)}</strong>
      </p>
      ${
        res.insufficientWarning
          ? `<p class="source-caption mt-4 no-margin">${escapeHtml(res.insufficientWarning)}</p>`
          : `<p class="source-caption mt-4 no-margin">반영 과목 ${res.before.usedCount}과목(총 ${res.before.totalCredits}단위) · 영어 ${res.englishCourseCount}과목 기준</p>`
      }
    </article>
  `;
}

export function renderEnglishImpactResultsOnly(state, data) {
  const engState = state.englishImpact || {};
  const univId = engState.univId || "u_137";
  const courses = Array.isArray(engState.courses) ? engState.courses : [];
  const evalData = evaluateUniversityEnglishImpact(univId, courses, data);

  return `
    <div class="eng-results-grid" data-qa="english-impact-results">
      ${renderResultCard(evalData.baseline)}
      ${evalData.ruleCards.map((c) => renderResultCard(c)).join("")}
      ${evalData.unreadableNotices
        .map(
          (n) => `
          <article class="card eng-result-card eng-result-blocked" data-eng-unreadable="true">
            <div class="eng-result-head">
              <strong class="eng-result-title">${escapeHtml(n.trackId ? `${n.trackId} — 자동 계산 불가` : "대학 반영 규칙 자동 계산 불가")}</strong>
              ${n.pageHint ? `<span class="st-off-pill st-off-muted">${escapeHtml(n.pageHint)}</span>` : ""}
            </div>
            <p class="source-caption mt-6 no-margin">${escapeHtml(n.reason)}${n.pageHint ? ` (${escapeHtml(n.pageHint)})` : ""}</p>
          </article>
        `
        )
        .join("")}
    </div>
  `;
}

export function renderEnglishImpactView(state, data) {
  const engState = state.englishImpact || {};
  const univId = engState.univId || "u_137";
  const courses = Array.isArray(engState.courses) ? engState.courses : [];

  // 대학 선택 목록: 안양대학교(기본) + 2027 공식 요강이 있는 주요 대학들
  const univList = Array.isArray(data?.universities) ? data.universities : [];
  const offCampuses = new Set(Object.keys(data?.officialRequirements2027?.campusToChunk || {}));
  const selectableUnivs = univList
    .filter((u) => u.id === "u_137" || offCampuses.has(u.id))
    .filter((u) => u.id !== "u_136")
    .sort((a, b) => {
      if (a.id === "u_137") return -1;
      if (b.id === "u_137") return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "ko");
    });

  const areaBlocks = SUBJECT_AREAS.map((area) => {
    const areaCourses = courses
      .map((c, idx) => ({ ...c, idx }))
      .filter((c) => c.area === area);

    return `
      <div class="eng-area-box" data-eng-area="${escapeHtml(area)}">
        <div class="eng-area-head">
          <strong>${escapeHtml(area)} <span class="source-caption">(${areaCourses.length}과목)</span></strong>
          <button type="button" class="link-btn" data-action="eng-add-course" data-area="${escapeHtml(area)}">+ 과목 추가</button>
        </div>
        ${
          areaCourses.length === 0
            ? `<p class="source-caption no-margin">입력된 ${escapeHtml(area)} 과목이 없어요.</p>`
            : `<div class="eng-course-rows">
                ${areaCourses
                  .map(
                    (c, localIdx) => `
                  <div class="eng-course-row" data-course-idx="${c.idx}">
                    <span class="eng-course-tag">${escapeHtml(area)} ${localIdx + 1}</span>
                    <label class="eng-inline-field">
                      <span class="eng-mini-lbl">등급</span>
                      <select class="eng-mini-select tabular" data-action="eng-set-grade" data-idx="${c.idx}" aria-label="${escapeHtml(area)} ${localIdx + 1} 등급">
                        ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                          .map((g) => `<option value="${g}" ${Number(c.grade) === g ? "selected" : ""}>${g}등급</option>`)
                          .join("")}
                      </select>
                    </label>
                    <label class="eng-inline-field">
                      <span class="eng-mini-lbl">단위</span>
                      <input type="number" class="eng-mini-num tabular" min="1" max="12" step="1" value="${escapeHtml(String(c.credits))}" data-action="eng-set-credits" data-idx="${c.idx}" aria-label="${escapeHtml(area)} ${localIdx + 1} 이수단위" />
                    </label>
                    <button type="button" class="eng-remove-btn" data-action="eng-remove-course" data-idx="${c.idx}" aria-label="${escapeHtml(area)} ${localIdx + 1} 삭제">×</button>
                  </div>
                `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;
  }).join("");

  const bodyHtml = `
    <div class="score-disclaimer-banner" role="note">
      <strong>입력한 이 학생의 과목 구성에 따른 계산입니다.</strong>
      <span class="score-disclaimer-sub">다른 학생은 과목 분포와 이수단위가 달라 변화 폭이 다릅니다. 반영 규칙을 자동 판독할 수 없는 대학은 추측해 계산하지 않습니다.</span>
    </div>

    <section id="sec-eng-univ" class="doc-section card" aria-label="대학 선택 및 예시 불러오기">
      ${renderDocSectionHead("01", "대학 선택 · 시험값 불러오기")}
      <div class="eng-toolbar mt-10">
        <div class="eng-univ-select-wrap">
          <label class="field-label-dark" for="eng-univ-select">반영 규칙 기준 대학</label>
          <select id="eng-univ-select" class="select-light" data-action="eng-select-univ">
            ${
              selectableUnivs.length > 0
                ? selectableUnivs
                    .map(
                      (u) =>
                        `<option value="${escapeHtml(u.id)}" ${u.id === univId ? "selected" : ""}>${escapeHtml(u.name)}${u.campus && u.campus !== "본교" ? ` (${escapeHtml(u.campus)})` : ""}${u.id === "u_137" ? " — 2027 규칙 지원" : ""}</option>`
                    )
                    .join("")
                : `<option value="u_137" selected>안양대학교 — 2027 규칙 지원</option>`
            }
          </select>
        </div>
        <div class="eng-toolbar-btns">
          <button type="button" class="btn-primary" data-action="eng-load-sample">시험값 불러오기 (26과목·4단위)</button>
          <button type="button" class="btn-secondary" data-action="eng-clear-courses">전체 비우기</button>
        </div>
      </div>
    </section>

    <section id="sec-eng-result" class="doc-section" aria-label="영어 한 등급 상승 변화 결과">
      ${renderDocSectionHead("02", "영어 모두 1등급 올렸을 때 변화")}
      <div id="english-impact-results" class="mt-10">
        ${renderEnglishImpactResultsOnly(state, data)}
      </div>
    </section>

    <section id="sec-eng-courses" class="doc-section card" aria-label="과목별 등급과 이수단위 입력">
      ${renderDocSectionHead("03", "과목별 등급 · 이수단위 입력")}
      <p class="source-caption no-margin">각 과목의 석차등급(1~9)과 이수단위를 바꾸면 위 대학 방식 평균과 영어 1등급 상승 변화가 즉시 다시 계산돼요.</p>
      <div class="eng-areas-grid mt-12">
        ${areaBlocks}
      </div>
    </section>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-eng-univ", num: "01", label: "대학 선택" },
      { id: "sec-eng-result", num: "02", label: "변화 결과" },
      { id: "sec-eng-courses", num: "03", label: "과목 입력" },
    ],
    eyebrow: "과목별 반영 시뮬레이션",
    title: "영어 한 등급의 값",
    subtitle: "과목별 등급과 이수단위를 넣으면 대학 반영 방식 평균과 영어를 모두 한 등급 올렸을 때 이 학생의 등급 변화를 계산해요.",
    bodyHtml,
  });
}
