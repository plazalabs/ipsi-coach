/**
 * 학생부 달력 화면 렌더링 뷰 (P1-05 부분 실패 격리 / P1-06 CSP·안전 링크 / P2-08 KST 유효기간·보관 상태)
 * - 서울(KST) 기준 날짜와 달력 유효기간(2026-03-01~2027-02-28)을 비교해
 *   기간 밖(2027-03-01 00:00 KST 이후 등)에서는 '보관 자료(유효기간 만료)' 상태로 전환하고 '★ 지금 달' 강조를 제거
 * - 학사연도(2026학년도 고교 학사력)와 대입연도(2027·2028학년도 대입)를 분리 명시
 * - 달력 JSON 단독 실패(404 등) 시 달력 화면만 부분 실패 + 재시도 + 공식 일정 링크 노출
 */

import {
  getCalendarValidityStatus,
  normalizeGradeFilter,
  normalizeMonth,
  getVisibleGrades,
  getCalendarSemesters,
  getMonthEntry,
  summarizeCommonMilestones,
  partitionOfficialSchedule,
} from "../core/calendar.js";
import { renderSafeExternalLink } from "../core/security.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { ICONS, escapeHtml } from "../icons.js";

function renderPartialErrorCard(datasetKey, title, errorMessage) {
  return `
    <section class="card partial-error-card" role="alert" aria-label="${escapeHtml(title)} 불러오기 오류">
      <h2 class="section-title mb-4">${escapeHtml(title)} 자료를 불러오지 못했어요</h2>
      <p class="source-caption no-margin">${escapeHtml(errorMessage || "네트워크 상태를 확인한 뒤 다시 시도해 주세요.")}</p>
      <div class="mt-10">
        <button type="button" class="lt-action-btn lt-action-btn--save" data-action="retry-load" data-dataset="${escapeHtml(datasetKey)}">다시 불러오기</button>
      </div>
    </section>
  `;
}

function renderDocSectionHead(num, title) {
  return `
    <div class="doc-section-head">
      <div class="doc-section-title-group">
        <span class="doc-sec-num" aria-hidden="true">${escapeHtml(num)}</span>
        <h2 class="doc-sec-title">${escapeHtml(title)}</h2>
      </div>
    </div>
  `;
}

function renderDocShell({ topBarHtml = "", eyebrow = "", title = "", subtitle = "", stageClass = "tree-stage", stageAttrs = "", bodyHtml = "" }) {
  return `
    <div class="${escapeHtml(stageClass)}" ${stageAttrs}>
      ${topBarHtml}
      <div class="doc-shell">
        <div class="doc-main">
          ${
            title
              ? `<header class="doc-hero">
                  ${eyebrow ? `<div class="doc-hero-top"><span class="doc-eyebrow">${escapeHtml(eyebrow)}</span></div>` : ""}
                  <h1 class="doc-hero-title" tabindex="-1">${escapeHtml(title)}</h1>
                  ${subtitle ? `<p class="doc-hero-sub">${subtitle}</p>` : ""}
                </header>`
              : ""
          }
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;
}

const COMMON_CAT_META = {
  mock: { badge: "모의고사", cls: "cal-ev-mock" },
  exam: { badge: "내신 시즌", cls: "cal-ev-exam" },
  susi: { badge: "수시", cls: "cal-ev-susi" },
  csat: { badge: "수능", cls: "cal-ev-csat" },
  jeongsi: { badge: "정시", cls: "cal-ev-jeongsi" },
  school: { badge: "학사 시즌", cls: "cal-ev-school" },
};

function formatCalendarTextKo(text) {
  return String(text || "").replace(/\s+vs\s+/g, " · ");
}

function renderEventChip(ev, monthNum) {
  const meta = COMMON_CAT_META[ev.category] || COMMON_CAT_META.school;
  const isConfirmed = ev.dateType === "confirmed";
  const impCls = ev.important ? "is-important" : "";
  return `
    <button
      type="button"
      class="cal-common-chip ${meta.cls} ${impCls}"
      data-action="cal-month"
      data-month="${monthNum}"
      aria-label="${monthNum}월 ${escapeHtml(ev.title)} (${escapeHtml(ev.dateLabel)}) 자세히 보기"
    >
      <span class="cal-chip-top">
        <span class="cal-chip-tag ${isConfirmed ? "is-confirmed" : "is-season"}">${isConfirmed ? "확정" : "시즌"}</span>
      </span>
      <span class="cal-chip-text">${escapeHtml(ev.shortLabel || ev.title)}</span>
    </button>
  `;
}

function renderSemesterBoard(semester, visibleGrades, validity, selectedMonth) {
  const months = semester.months;

  return `
    <div class="cal-semester-block" role="region" aria-label="${escapeHtml(semester.title)} 학생부 달력">
      <div class="cal-semester-head">
        <h2 class="cal-semester-title">${escapeHtml(semester.title)}</h2>
        <span class="cal-semester-sub">${escapeHtml(semester.subtitle)}</span>
      </div>

      <div class="cal-grid-scroll">
        <div class="cal-grid" role="grid" aria-label="${escapeHtml(semester.title)} 월별 학년 할 일 및 공통 일정">
          <div class="cal-row cal-row-header" role="row">
            <div class="cal-row-label cal-row-label-head" role="columnheader">학년 · 구분</div>
            ${months
              .map((m) => {
                // 유효기간 내(active)이고 연도+월이 KST 오늘과 모두 일치할 때만 '지금 달' 강조!
                const isNow = validity.isActive && m.year === validity.activeCurrentYear && m.month === validity.activeCurrentMonth;
                const isSelected = m.month === selectedMonth;
                return `
                  <button
                    type="button"
                    class="cal-month-head ${isNow ? "is-current-month" : ""} ${isSelected ? "is-selected-month" : ""}"
                    data-action="cal-month"
                    data-month="${m.month}"
                    aria-pressed="${isSelected}"
                    ${isNow ? 'aria-current="date"' : ""}
                  >
                    <span class="cal-month-num tabular">${escapeHtml(m.label)}</span>
                    <span class="cal-month-year tabular">${m.year}</span>
                    ${isNow ? '<span class="cal-now-pill">★ 지금 달</span>' : ""}
                  </button>
                `;
              })
              .join("")}
          </div>

          ${visibleGrades
            .map(
              (grade) => `
                <div class="cal-row cal-row-grade cal-grade-${grade.id}" role="row" data-grade-row="${grade.id}">
                  <div class="cal-row-label cal-label-${grade.id}" role="rowheader">
                    <span class="cal-grade-badge cal-badge-${grade.id}">${escapeHtml(grade.symbol)} ${escapeHtml(grade.label)}</span>
                    <span class="cal-grade-mini">${escapeHtml(grade.focus)}</span>
                  </div>
                  ${months
                    .map((m) => {
                      const task = m.tasks[grade.id];
                      const isNow = validity.isActive && m.year === validity.activeCurrentYear && m.month === validity.activeCurrentMonth;
                      const isSelected = m.month === selectedMonth;
                      return `
                        <button
                          type="button"
                          class="cal-cell cal-cell-${grade.id} ${isNow ? "is-current-month" : ""} ${isSelected ? "is-selected-month" : ""}"
                          data-action="cal-month"
                          data-month="${m.month}"
                          aria-label="${escapeHtml(m.label)} ${escapeHtml(grade.label)}: ${escapeHtml(formatCalendarTextKo(task.title))}"
                        >
                          <span class="cal-cell-pill cal-pill-${grade.id}">${escapeHtml(task.short)}</span>
                          <span class="cal-cell-kw">${escapeHtml(task.keyword)}</span>
                        </button>
                      `;
                    })
                    .join("")}
                </div>
              `
            )
            .join("")}

          <div class="cal-row cal-common-band" role="row" data-common-band="true">
            <div class="cal-row-label cal-label-common" role="rowheader">
              <span class="cal-common-band-title">공통 일정 띠</span>
              <span class="cal-common-band-sub">모고·내신·원서·수능</span>
            </div>
            ${months
              .map((m) => {
                const isNow = validity.isActive && m.year === validity.activeCurrentYear && m.month === validity.activeCurrentMonth;
                const isSelected = m.month === selectedMonth;
                return `
                  <div class="cal-common-cell ${isNow ? "is-current-month" : ""} ${isSelected ? "is-selected-month" : ""}" role="gridcell">
                    ${(m.commonEvents || []).map((ev) => renderEventChip(ev, m.month)).join("")}
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderCalendarDetailCard(calendarData, selectedMonth, validity, gradeFilter) {
  const entry = getMonthEntry(calendarData, selectedMonth);
  if (!entry) return "";

  const visibleGrades = getVisibleGrades(calendarData, gradeFilter);
  const isNow = validity.isActive && entry.year === validity.activeCurrentYear && entry.month === validity.activeCurrentMonth;

  return `
    <section class="card cal-detail-card" aria-label="${escapeHtml(entry.label)} 자세히 보기">
      <div class="cal-detail-head">
        <div class="cal-detail-title-group">
          <div class="cal-detail-badges">
            <span class="cal-detail-month-pill tabular">${entry.year}년 ${escapeHtml(entry.label)}</span>
            <span class="cal-detail-sem-pill">${escapeHtml(entry.semester)}</span>
            ${isNow ? '<span class="cal-now-pill cal-now-pill-lg">★ 지금 달이에요</span>' : ""}
            ${validity.isExpired ? '<span class="tier-badge badge-pending">보관 자료</span>' : ""}
          </div>
          <h2 class="cal-detail-title" tabindex="-1">${escapeHtml(entry.label)}에 챙길 일 (${entry.year}년 기준)</h2>
        </div>

        <div class="cal-month-nav no-print" role="group" aria-label="이전 달 다음 달 이동">
          <button type="button" class="cal-step-btn" data-action="cal-step-month" data-delta="-1" aria-label="이전 달 보기">◀ 이전 달</button>
          ${
            validity.isActive && !isNow
              ? `<button type="button" class="cal-jump-now-btn" data-action="cal-jump-now">지금 달(${validity.activeCurrentMonth}월)</button>`
              : ""
          }
          <button type="button" class="cal-step-btn" data-action="cal-step-month" data-delta="1" aria-label="다음 달 보기">다음 달 ▶</button>
        </div>
      </div>

      <div class="cal-detail-grades ${visibleGrades.length === 1 ? "is-single" : ""}">
        ${visibleGrades
          .map((grade) => {
            const task = entry.tasks[grade.id];
            return `
              <article class="cal-grade-detail cal-detail-${grade.id}">
                <div class="cal-grade-detail-top">
                  <span class="cal-grade-badge cal-badge-${grade.id}">${escapeHtml(grade.symbol)} ${escapeHtml(grade.fullLabel)}</span>
                  <span class="cal-grade-focus-tag">${escapeHtml(task.keyword)}</span>
                </div>
                <h3 class="cal-grade-detail-title">${escapeHtml(formatCalendarTextKo(task.title))}</h3>
                <p class="cal-grade-detail-desc">${escapeHtml(formatCalendarTextKo(task.detail))}</p>
                <div class="cal-grade-tip">
                  <strong>쉽게 챙기는 팁:</strong> ${escapeHtml(formatCalendarTextKo(task.tip))}
                </div>
              </article>
            `;
          })
          .join("")}
      </div>

      <div class="cal-detail-common">
        <h3 class="cal-detail-common-title">${escapeHtml(entry.label)} 공통 시험 · 입시 일정</h3>
        <div class="cal-common-list">
          ${(entry.commonEvents || [])
            .map((ev) => {
              const meta = COMMON_CAT_META[ev.category] || COMMON_CAT_META.school;
              const isConfirmed = ev.dateType === "confirmed";
              return `
                <div class="cal-common-item ${meta.cls} ${ev.important ? "is-important" : ""}">
                  <div class="cal-common-item-head">
                    <span class="cal-chip-tag ${isConfirmed ? "is-confirmed" : "is-season"}">${isConfirmed ? "공식 확인 날짜" : "시즌 표기"}</span>
                    <span class="cal-common-item-cat">${escapeHtml(meta.badge)}</span>
                    <span class="cal-common-item-target">${escapeHtml(ev.target)}</span>
                  </div>
                  <div class="cal-common-item-main">
                    <strong class="cal-common-item-title">${escapeHtml(ev.title)}</strong>
                    <span class="cal-common-item-date tabular">${escapeHtml(ev.dateLabel)}</span>
                  </div>
                  <p class="cal-common-item-desc">${escapeHtml(ev.plainDesc)}</p>
                  <div class="cal-common-item-src">
                    출처: ${escapeHtml(ev.source)}
                    ${
                      ev.sourceUrl
                        ? ` · ${renderSafeExternalLink(ev.sourceUrl, "공식 공고 보기 ↗")}`
                        : ""
                    }
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </section>
  `;
}

function renderOfficialScheduleSection(calendarData, nowDate) {
  const part = partitionOfficialSchedule(calendarData, nowDate);
  if (!part.all || part.all.length === 0) return "";

  return `
    <section class="card cal-official-card" aria-label="공식 입시·학평 일정 24건">
      <div class="cal-official-head">
        <div>
          <h2 class="section-title mb-4">다가오는 공식 일정 (KST ${escapeHtml(part.todayIso)} 이후 확정 ${part.upcoming.length}건)</h2>
          <p class="source-caption no-margin">
            교육청·교육부·대교협 공식 원문 24건 중 한국 시간 기준 오늘 이후 확정 일정만 먼저 보여드려요. 과거 일정과 예정(미확정) 4건은 아래에 구분해 두었어요.
          </p>
        </div>
      </div>

      ${
        part.upcoming.length === 0
          ? `<p class="source-caption mt-10">현재 기준일(한국 시간 ${escapeHtml(part.todayIso)}) 이후 등록된 확정 일정이 없어요. 아래 공식 기관에서 최신 연도 일정을 확인하세요.</p>`
          : `<div class="cal-official-list">
              ${part.upcoming
                .map(
                  (item) => `
                <div class="cal-official-row">
                  <div class="cal-official-row-top">
                    <span class="cal-chip-tag is-confirmed">${escapeHtml(item.statusLabel)}</span>
                    <span class="cal-official-date tabular">${escapeHtml(item.dateDisplay)}</span>
                    <span class="cal-common-item-target">${escapeHtml(item.target)}</span>
                  </div>
                  <div class="cal-official-row-main">
                    <strong>${escapeHtml(item.title)}</strong>
                    ${renderSafeExternalLink(item.sourceUrl, item.sourceOrg ? `${item.sourceOrg} 원문 ↗` : "공식 원문 ↗", { className: "link-btn" })}
                  </div>
                  ${item.sourceTitle ? `<div class="cal-common-item-src">출처: ${escapeHtml(item.sourceOrg || "")}${item.sourceOrg ? " — " : ""}${escapeHtml(item.sourceTitle)}</div>` : ""}
                </div>
              `
                )
                .join("")}
            </div>`
      }

      ${
        part.tentative.length > 0
          ? `<div class="cal-tentative-box" aria-label="예정 미확정 공식 일정">
              <h3 class="cal-tentative-title">날짜 미확정 · 예정 표기 일정 (${part.tentative.length}건)</h3>
              <p class="source-caption mb-10">
                서울교육청 연간표에 '예정'으로만 표기된 일정이에요. 확정 공고처럼 보이지 않도록 날짜를 비우고 '예정(미확정)'으로 유지해요.
              </p>
              <div class="cal-official-list">
                ${part.tentative
                  .map(
                    (item) => `
                  <div class="cal-official-row is-tentative" data-tentative-event="true">
                    <div class="cal-official-row-top">
                      <span class="cal-chip-tag is-tentative">${escapeHtml(item.statusLabel)}</span>
                      <span class="cal-official-date">${escapeHtml(item.dateDisplay)}</span>
                      <span class="cal-common-item-target">${escapeHtml(item.target)}</span>
                    </div>
                    <div class="cal-official-row-main">
                      <strong>${escapeHtml(item.title)}</strong>
                      ${renderSafeExternalLink(item.sourceUrl, "교육청 안내 ↗", { className: "link-btn" })}
                    </div>
                    ${item.dateStatusDetail ? `<div class="cal-common-item-src">상태: ${escapeHtml(item.dateStatusDetail)}</div>` : ""}
                    ${item.sourceTitle ? `<div class="cal-common-item-src">출처: ${escapeHtml(item.sourceOrg || "")} — ${escapeHtml(item.sourceTitle)}</div>` : ""}
                    ${item.tentativeNote ? `<div class="cal-common-item-src">${escapeHtml(item.tentativeNote)}</div>` : ""}
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      <details class="cal-all-official-details mt-14">
        <summary class="details-summary-btn">공식 일정 전체 ${part.all.length}건 원문표 보기 (확정 ${part.upcoming.length + part.past.length}건 · 예정 ${part.tentative.length}건 · 지난 일정 포함)</summary>
        <div class="data-table-wrap mt-10">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">구분</th>
                <th scope="col">일정명</th>
                <th scope="col">날짜 (원문 표기)</th>
                <th scope="col">대상 학년</th>
                <th scope="col">출처</th>
              </tr>
            </thead>
            <tbody>
              ${part.all
                .map((item) => {
                  const isTentative = item.status === "tentative";
                  return `
                    <tr>
                      <td><span class="cal-chip-tag ${isTentative ? "is-tentative" : "is-confirmed"}">${escapeHtml(item.statusLabel)}</span></td>
                      <td><strong>${escapeHtml(item.title)}</strong></td>
                      <td class="tabular">${isTentative ? "예정 (날짜 미확정)" : escapeHtml(item.rawDate)}</td>
                      <td>${escapeHtml(item.target)}</td>
                      <td>
                        ${item.sourceTitle ? `<div class="source-caption">${escapeHtml(item.sourceOrg || "")}${item.sourceOrg ? " · " : ""}${escapeHtml(item.sourceTitle)}</div>` : ""}
                        ${renderSafeExternalLink(item.sourceUrl, "원문 ↗", { className: "link-btn" })}
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  `;
}

function renderSourcesAndAnnualStrip(calendarData, nowDate) {
  const ms = summarizeCommonMilestones(calendarData);
  const sources = calendarData.meta?.sources || [];
  const next2028 = calendarData.nextYear2028Notice;
  const mockSummary = ms.mocks.map((m) => `${m.month}월(${m.dateLabel.replace(/^2026\./, "")})`).join(" · ");

  return `
    ${renderOfficialScheduleSection(calendarData, nowDate)}

    <section class="card cal-annual-strip" aria-label="연간 공통 일정 한눈에 정리">
      <h2 class="section-title mb-6">1년 공통 일정 5가지 한눈에 보기</h2>
      <p class="source-caption mb-14">${escapeHtml(calendarData.meta?.notice || "")}</p>

      <div class="cal-milestone-grid">
        <div class="cal-milestone-card">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>전국 모의고사</strong>
          </div>
          <p class="cal-milestone-value tabular">${escapeHtml(mockSummary)}</p>
          <p class="cal-milestone-note">고1·고2는 3·6·9·10월(연 4회), 고3은 3·5·6·7·9·10월(연 6회). 기존 11월 고1·2 학평은 2026년 10월 20일 시행.</p>
        </div>

        <div class="cal-milestone-card">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-season">시즌 표기</span>
            <strong>중간 · 기말고사 시즌</strong>
          </div>
          <p class="cal-milestone-value">4월 말~5월 초 · 6월 말~7월 초 · 9월 말~10월 중순 · 12월 초~중순</p>
          <p class="cal-milestone-note">학교마다 시험 날짜가 달라 날짜를 지어내지 않고 시즌으로 적었어요. 학교 학사일정표를 확인하세요.</p>
        </div>

        <div class="cal-milestone-card is-highlight">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>수시 원서 접수</strong>
          </div>
          <p class="cal-milestone-value tabular">2026.9.7(월) ~ 9.11(금)</p>
          <p class="cal-milestone-note">기간 중 대학별 3일 이상 접수 · 수능 응시원서 접수 2026.8.24(월)~9.4(금).</p>
        </div>

        <div class="cal-milestone-card is-highlight">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>대학수학능력시험 (수능)</strong>
          </div>
          <p class="cal-milestone-value tabular">2026.11.19(목)</p>
          <p class="cal-milestone-note">성적 통지 2026.12.11(금) · 2027학년도 수능 공식 일정.</p>
        </div>

        <div class="cal-milestone-card is-highlight">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>정시 원서 접수</strong>
          </div>
          <p class="cal-milestone-value tabular">2027.1.4(월) ~ 1.7(목)</p>
          <p class="cal-milestone-note">기간 중 대학별 3일 이상 접수 · 대학별 개시일·마감 시각은 최종 모집요강 확인.</p>
        </div>
      </div>
    </section>

    ${
      next2028
        ? `<section class="card cal-next2028-card" aria-label="2028학년도 대입 달라지는 일정 참고">
            <h2 class="section-title mb-6">${escapeHtml(next2028.title)}</h2>
            <p class="source-caption mb-12">${escapeHtml(next2028.summary)}</p>
            <div class="cal-next2028-list">
              ${(next2028.items || [])
                .map((item) => {
                  const tagCls =
                    item.dateType === "confirmed"
                      ? "is-confirmed"
                      : item.dateType === "tentative"
                        ? "is-tentative"
                        : "is-season";
                  const tagLabel =
                    item.dateType === "confirmed"
                      ? "공식 확정"
                      : item.dateType === "tentative"
                        ? "예정(미확정)"
                        : "시즌 표기";
                  return `
                    <div class="cal-next2028-item ${item.dateType === "tentative" ? "is-tentative" : ""}">
                      <div class="cal-next2028-top">
                        <span class="cal-chip-tag ${tagCls}">${tagLabel}</span>
                        <strong>${escapeHtml(item.label)}</strong>
                        ${item.target ? `<span class="cal-common-item-target">${escapeHtml(item.target)}</span>` : ""}
                      </div>
                      <div class="cal-next2028-val tabular">${escapeHtml(item.value)}</div>
                      ${item.dateStatusDetail ? `<div class="cal-common-item-src">상태: ${escapeHtml(item.dateStatusDetail)}</div>` : ""}
                      <div class="cal-common-item-src">
                        출처: ${escapeHtml(item.source)}
                        ${
                          item.sourceUrl
                            ? ` · ${renderSafeExternalLink(item.sourceUrl, "원문 보기 ↗")}`
                            : ""
                        }
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </section>`
        : ""
    }

    <section class="card cal-sources-card" aria-label="공식 일정 출처">
      <h2 class="section-title mb-10">확인된 공식 출처</h2>
      <ul class="cal-source-list">
        ${sources
          .map(
            (s) => `
              <li>
                <strong>${escapeHtml(s.org)}</strong> — ${escapeHtml(s.title)}
                <span class="cal-source-scope">(${escapeHtml(s.scope)})</span>
                ${s.url ? ` · ${renderSafeExternalLink(s.url, "원문 ↗")}` : ""}
              </li>
            `
          )
          .join("")}
      </ul>
      <p class="source-caption mt-10">
        교육청·평가원·대학 사정에 따라 세부 일정이 변경될 수 있으므로, 최종 시험·원서 일정은 소속 학교 공지 및 대학 입학처·어디가(adiga.kr)에서 다시 확인해 주세요.
      </p>
    </section>
  `;
}

export function renderCalendarView(state, data, nowDate = new Date()) {
  const calendarData = data?.calendarSchedule;
  const loadStatus = data?._loadStatus || {};

  if (!calendarData) {
    return `
      <div class="tree-stage">
        <div class="tree-top-bar no-print">
          <div class="tree-top-row">
            <button type="button" class="tree-back-btn" data-action="tree-reset">
              ${ICONS.arrowLeft}
              <span>성적 대조표·환산기</span>
            </button>
          </div>
        </div>
        <h1 class="page-title" tabindex="-1">학생부 달력</h1>
        ${renderPartialErrorCard("calendarSchedule", "학생부 달력", loadStatus.calendarSchedule?.error || "달력 자료를 불러오지 못했어요.")}
        ${renderExternalLinksSection("calendar")}
      </div>
    `;
  }

  const validity = getCalendarValidityStatus(calendarData, nowDate);
  const gradeFilter = normalizeGradeFilter(state?.calendar?.gradeFilter || "all");
  const fallbackMonth = validity.activeCurrentMonth || 3;
  const selectedMonth = normalizeMonth(state?.calendar?.selectedMonth, fallbackMonth);
  const visibleGrades = getVisibleGrades(calendarData, gradeFilter);
  const semesters = getCalendarSemesters(calendarData);
  const currentEntry = validity.activeCurrentMonth ? getMonthEntry(calendarData, validity.activeCurrentMonth) : null;
  const g1 = calendarData.grades.g1;
  const g2 = calendarData.grades.g2;
  const g3 = calendarData.grades.g3;

  const currentCommonSummary = (currentEntry?.commonEvents || [])
    .map((e) => `${e.title}(${e.dateLabel})`)
    .join(" · ");

  const calTopBar = `
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>성적 대조표·환산기</span>
          </button>
          <div class="tree-trail">
            <button type="button" class="tree-reset-link" data-nav="bottomup">목표 역산</button>
            <span class="tree-trail-sep" aria-hidden="true">·</span>
            <button type="button" class="tree-reset-link" data-nav="strategy">전략 참고</button>
          </div>
        </div>
      </div>
  `;

  const calBody = `
      <div class="cal-year-meta-row">
        <span class="cal-year-tag">학사연도: ${escapeHtml(validity.academicYearLabel)}</span>
        <span class="cal-year-tag">대입연도: ${escapeHtml(validity.admissionYearLabel)}</span>
        <span class="cal-year-tag tabular">유효기간: ${escapeHtml(validity.validFrom)} ~ ${escapeHtml(validity.validUntil)} (한국 시간)</span>
      </div>

      <section id="sec-cal-now" class="doc-section">
        ${renderDocSectionHead("01", "지금 달 안내")}
        ${
          validity.isExpired
            ? `<section class="card cal-archived-banner" role="status" aria-label="보관 자료 만료 안내">
                <div class="cal-archived-head">
                  <span class="tier-badge badge-below_near">보관 자료 · 유효기간 만료</span>
                  <span class="source-caption tabular">한국 시간 오늘: ${escapeHtml(validity.kstIsoDate)} (달력 유효기간 ${escapeHtml(validity.validFrom)}~${escapeHtml(validity.validUntil)} 종료)</span>
                </div>
                <p class="mt-8 no-margin">
                  이 달력은 <strong>2026~2027 학사력 보관 자료</strong>예요. 기간이 지난 달을 '지금 달'로 표시하지 않으며, 현재 연도의 최신 시험·원서 일정은 아래 공식 기관에서 확인해 주세요.
                </p>
                <div class="official-plan-links mt-10">
                  ${validity.officialCurrentYearLinks
                    .map((lnk) =>
                      renderSafeExternalLink(lnk.url, `${lnk.label} ↗`, {
                        className: "link-btn",
                        ariaLabel: `${lnk.label} 새 창에서 열기`,
                      })
                    )
                    .join("")}
                </div>
              </section>`
            : validity.isUpcoming
              ? `<section class="cal-now-banner" aria-label="시작 전 안내">
                  <div class="cal-now-banner-main">
                    <span class="tier-badge badge-near">시작 예정 자료</span>
                    <div class="cal-now-banner-copy">
                      <strong>한국 시간 ${escapeHtml(validity.kstIsoDate)} — 유효기간(${escapeHtml(validity.validFrom)}~${escapeHtml(validity.validUntil)}) 시작 전이에요</strong>
                      <span>2026년 3월 학사 시작 시점부터 '지금 달'이 자동 표시돼요.</span>
                    </div>
                  </div>
                </section>`
              : `<section class="cal-now-banner" aria-label="지금 달 안내">
                  <div class="cal-now-banner-main">
                    <span class="cal-now-pill cal-now-pill-lg">★ 지금 달: ${validity.activeCurrentMonth}월</span>
                    <div class="cal-now-banner-copy">
                      <strong>지금은 ${validity.activeCurrentMonth}월이에요! (${escapeHtml(validity.kstIsoDate)} · 한국 시간)</strong>
                      <span>${escapeHtml(currentCommonSummary || "이 달의 할 일을 아래 달력에서 확인해요.")}</span>
                    </div>
                  </div>
                  ${
                    selectedMonth !== validity.activeCurrentMonth
                      ? `<button type="button" class="cal-now-banner-btn" data-action="cal-jump-now">지금 달(${validity.activeCurrentMonth}월) 보기</button>`
                      : `<span class="cal-now-banner-status">지금 달을 보고 있어요</span>`
                  }
                </section>`
        }
      </section>

      <section id="sec-cal-grade" class="doc-section card cal-filter-card no-print" aria-label="학년별 보기 전환">
        ${renderDocSectionHead("02", "어느 학년을 볼까요?")}
        <span class="source-caption">버튼을 누르면 그 학년만 크게 보거나 3학년을 한꺼번에 겹쳐 볼 수 있어요.</span>

        <div class="cal-grade-btns" role="group" aria-label="학년 필터 버튼">
          <button type="button" class="cal-grade-btn cal-btn-all ${gradeFilter === "all" ? "is-active" : ""}" data-action="cal-grade" data-val="all" aria-pressed="${gradeFilter === "all"}">
            <span class="cal-btn-title">전체 겹쳐보기</span>
            <span class="cal-btn-sub">고1·고2·고3 한눈에</span>
          </button>

          <button type="button" class="cal-grade-btn cal-btn-g1 ${gradeFilter === "g1" ? "is-active" : ""}" data-action="cal-grade" data-val="g1" aria-pressed="${gradeFilter === "g1"}">
            <span class="cal-btn-title">${escapeHtml(g1.symbol)} 고1만 보기</span>
            <span class="cal-btn-sub">${escapeHtml(g1.focus)}</span>
          </button>

          <button type="button" class="cal-grade-btn cal-btn-g2 ${gradeFilter === "g2" ? "is-active" : ""}" data-action="cal-grade" data-val="g2" aria-pressed="${gradeFilter === "g2"}">
            <span class="cal-btn-title">${escapeHtml(g2.symbol)} 고2만 보기</span>
            <span class="cal-btn-sub">${escapeHtml(g2.focus)}</span>
          </button>

          <button type="button" class="cal-grade-btn cal-btn-g3 ${gradeFilter === "g3" ? "is-active" : ""}" data-action="cal-grade" data-val="g3" aria-pressed="${gradeFilter === "g3"}">
            <span class="cal-btn-title">${escapeHtml(g3.symbol)} 고3만 보기</span>
            <span class="cal-btn-sub">${escapeHtml(g3.focus)}</span>
          </button>
        </div>

        <div class="cal-legend-row" aria-label="학년별 색깔 안내">
          ${visibleGrades
            .map(
              (g) => `
                <div class="cal-legend-item cal-legend-${g.id}">
                  <strong>${escapeHtml(g.symbol)} ${escapeHtml(g.label)} (${escapeHtml(g.colorName)})</strong>
                  <span>${escapeHtml(g.oneLiner)}</span>
                </div>
              `
            )
            .join("")}
        </div>
      </section>

      <section id="sec-cal-board" class="doc-section cal-board" aria-label="학생부 1년 겹침 달력">
        ${renderDocSectionHead("03", "1년 겹침 달력 표")}
        <p class="cal-board-tip no-print">
          궁금한 <strong>달(3월~2월)</strong> 칸을 누르면 아래에 쉬운 설명이 크게 열려요. (모바일에서는 달력을 옆으로 밀어 볼 수 있어요.)
        </p>
        ${semesters.map((sem) => renderSemesterBoard(sem, visibleGrades, validity, selectedMonth)).join("")}
      </section>

      <div id="sec-cal-detail" class="doc-section">
        ${renderDocSectionHead("04", "선택한 달 자세히 보기")}
        ${renderCalendarDetailCard(calendarData, selectedMonth, validity, gradeFilter)}
      </div>

      <div id="sec-cal-official" class="doc-section stack">
        ${renderDocSectionHead("05", "공식 일정 · 출처 표")}
        ${renderSourcesAndAnnualStrip(calendarData, nowDate)}
      </div>

      ${renderExternalLinksSection("calendar")}
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-cal-now", num: "01", label: "지금 달" },
      { id: "sec-cal-grade", num: "02", label: "학년 보기" },
      { id: "sec-cal-board", num: "03", label: "1년 달력" },
      { id: "sec-cal-detail", num: "04", label: "월별 상세" },
      { id: "sec-cal-official", num: "05", label: "공식 일정" },
    ],
    topBarHtml: calTopBar,
    eyebrow: "학생부 · 입시 일정 문서",
    title: "한눈에 보는 학생부 달력",
    subtitle: "<strong>고1(초록) · 고2(파랑) · 고3(주황)</strong> 할 일을 한 달력에 겹쳐 보고, 맨 아래 <strong>공통 일정 띠</strong>에서 모의고사·내신·원서·수능을 확인해요.",
    stageClass: "tree-stage cal-stage",
    stageAttrs: `data-calendar-status="${escapeHtml(validity.status)}"`,
    bodyHtml: calBody,
  });
}
