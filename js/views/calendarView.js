/**
 * 학생부 달력 화면 렌더링 뷰
 * - 회장님 확정 지시:
 *   1) 학년별(고1 초록 / 고2 파랑 / 고3 주황) 색을 다르게 한 달력에 겹쳐 표시
 *   2) 맨 아래 공통 일정 띠(전국 모의고사·중간/기말 시즌·수시 원서·수능·정시 원서) 배치
 *   3) 학년 버튼으로 그 학년만 보기 전환 (전체 겹쳐보기 / 고1 / 고2 / 고3)
 *   4) 지금 달 자동 표시 (★ 지금 달 강조 + 지금 달 바로가기)
 *   5) 유치원생도 알 수 있게 큰 글자(최소 14px, 본문 16px), 쉬운 말, 큰 버튼
 *   6) 지어낸 날짜 금지 — 확인된 일정만 날짜+출처 표기, 학교별 상이 일정은 시즌 표기
 */

import {
  getCurrentMonth,
  normalizeGradeFilter,
  normalizeMonth,
  getVisibleGrades,
  getCalendarSemesters,
  getMonthEntry,
  summarizeCommonMilestones,
} from "../core/calendar.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { ICONS, escapeHtml } from "../icons.js";

const COMMON_CAT_META = {
  mock: { badge: "모의고사", cls: "cal-ev-mock" },
  exam: { badge: "내신 시즌", cls: "cal-ev-exam" },
  susi: { badge: "수시", cls: "cal-ev-susi" },
  csat: { badge: "수능", cls: "cal-ev-csat" },
  jeongsi: { badge: "정시", cls: "cal-ev-jeongsi" },
  school: { badge: "학사 시즌", cls: "cal-ev-school" },
};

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

/**
 * 한 학기(6개월) 겹침 달력 블록 렌더링
 * - 상단: 월 헤더 (지금 달 ★ 강조, 선택 달 테두리 강조)
 * - 중단: 학년별 색깔 트랙(고1 초록 / 고2 파랑 / 고3 주황) 겹쳐 보기 (필터 시 1개 학년만 표시)
 * - 최하단: 공통 일정 띠 (항상 맨 아래 고정)
 */
function renderSemesterBoard(semester, visibleGrades, currentMonth, selectedMonth) {
  const months = semester.months;

  return `
    <div class="cal-semester-block" role="region" aria-label="${escapeHtml(semester.title)} 학생부 달력">
      <div class="cal-semester-head">
        <h2 class="cal-semester-title">${escapeHtml(semester.title)}</h2>
        <span class="cal-semester-sub">${escapeHtml(semester.subtitle)}</span>
      </div>

      <div class="cal-grid-scroll">
        <div class="cal-grid" role="grid" aria-label="${escapeHtml(semester.title)} 월별 학년 할 일 및 공통 일정">
          <!-- 1) 월 헤더 행 -->
          <div class="cal-row cal-row-header" role="row">
            <div class="cal-row-label cal-row-label-head" role="columnheader">학년 · 구분</div>
            ${months
              .map((m) => {
                const isNow = m.month === currentMonth;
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

          <!-- 2) 학년별(고1/고2/고3) 색깔 겹침 행 -->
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
                      const isNow = m.month === currentMonth;
                      const isSelected = m.month === selectedMonth;
                      return `
                        <button
                          type="button"
                          class="cal-cell cal-cell-${grade.id} ${isNow ? "is-current-month" : ""} ${isSelected ? "is-selected-month" : ""}"
                          data-action="cal-month"
                          data-month="${m.month}"
                          aria-label="${escapeHtml(m.label)} ${escapeHtml(grade.label)}: ${escapeHtml(task.title)}"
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

          <!-- 3) 맨 아래 공통 일정 띠 (항상 표시) -->
          <div class="cal-row cal-common-band" role="row" data-common-band="true">
            <div class="cal-row-label cal-label-common" role="rowheader">
              <span class="cal-common-band-title">공통 일정 띠</span>
              <span class="cal-common-band-sub">모고·내신·원서·수능</span>
            </div>
            ${months
              .map((m) => {
                const isNow = m.month === currentMonth;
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

/**
 * 선택한 달(기본: 지금 달)의 큰 상세 카드 — 유치원생도 이해하는 쉬운 말
 */
export function renderCalendarDetailCard(calendarData, selectedMonth, currentMonth, gradeFilter) {
  const entry = getMonthEntry(calendarData, selectedMonth);
  if (!entry) return "";

  const visibleGrades = getVisibleGrades(calendarData, gradeFilter);
  const isNow = entry.month === currentMonth;

  return `
    <section class="card cal-detail-card" aria-label="${escapeHtml(entry.label)} 자세히 보기">
      <div class="cal-detail-head">
        <div class="cal-detail-title-group">
          <div class="cal-detail-badges">
            <span class="cal-detail-month-pill tabular">${entry.year}년 ${escapeHtml(entry.label)}</span>
            <span class="cal-detail-sem-pill">${escapeHtml(entry.semester)}</span>
            ${isNow ? '<span class="cal-now-pill cal-now-pill-lg">★ 지금 달이에요</span>' : ""}
          </div>
          <h2 class="cal-detail-title">${escapeHtml(entry.label)}에 꼭 챙길 일</h2>
        </div>

        <div class="cal-month-nav no-print" role="group" aria-label="이전 달 다음 달 이동">
          <button type="button" class="cal-step-btn" data-action="cal-step-month" data-delta="-1" aria-label="이전 달 보기">◀ 이전 달</button>
          ${
            !isNow
              ? `<button type="button" class="cal-jump-now-btn" data-action="cal-jump-now">지금 달(${currentMonth}월)</button>`
              : ""
          }
          <button type="button" class="cal-step-btn" data-action="cal-step-month" data-delta="1" aria-label="다음 달 보기">다음 달 ▶</button>
        </div>
      </div>

      <!-- 학년별 할 일 큰 카드 -->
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
                <h3 class="cal-grade-detail-title">${escapeHtml(task.title)}</h3>
                <p class="cal-grade-detail-desc">${escapeHtml(task.detail)}</p>
                <div class="cal-grade-tip">
                  <strong>쉽게 챙기는 팁:</strong> ${escapeHtml(task.tip)}
                </div>
              </article>
            `;
          })
          .join("")}
      </div>

      <!-- 이 달의 공통 일정 띠 상세 (확정 날짜 + 출처 / 시즌 표기) -->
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
                  <div class="cal-common-item-src">출처: ${escapeHtml(ev.source)}</div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </section>
  `;
}

/**
 * 연간 공통 일정 5대 요약 + 공식 출처 + 2028학년도(현 고1·고2) 참고 카드
 */
function renderSourcesAndAnnualStrip(calendarData) {
  const ms = summarizeCommonMilestones(calendarData);
  const sources = calendarData.meta?.sources || [];
  const next2028 = calendarData.nextYear2028Notice;

  const mockSummary = ms.mocks.map((m) => `${m.month}월(${m.dateLabel.replace(/^2026\./, "")})`).join(" · ");

  return `
    <!-- 맨 아래 연간 공통 일정 5대 핵심 한눈에 띠 -->
    <section class="card cal-annual-strip" aria-label="연간 공통 일정 한눈에 정리">
      <h2 class="section-title" style="margin:0 0 6px;">1년 공통 일정 5가지 한눈에 보기</h2>
      <p class="source-caption" style="margin:0 0 14px;">
        ${escapeHtml(calendarData.meta?.notice || "")}
      </p>

      <div class="cal-milestone-grid">
        <div class="cal-milestone-card">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>전국 모의고사</strong>
          </div>
          <p class="cal-milestone-value tabular">${escapeHtml(mockSummary)}</p>
          <p class="cal-milestone-note">고1·고2는 3·6·9·10월(연 4회), 고3은 3·5·6·7·9·10월(연 6회). 기존 11월 고1·2 학평은 2026학년도 10월 20일 시행.</p>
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
          <p class="cal-milestone-note">대학별 3일 이상 접수 · 전형기간 9/12~12/17 · 합격 발표 ~12/18 (대교협).</p>
        </div>

        <div class="cal-milestone-card is-highlight">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>대학수학능력시험 (수능)</strong>
          </div>
          <p class="cal-milestone-value tabular">2026.11.19(목)</p>
          <p class="cal-milestone-note">성적 통지 2026.12.11(금) · 한국교육과정평가원 2027학년도 수능 시행기본계획.</p>
        </div>

        <div class="cal-milestone-card is-highlight">
          <div class="cal-milestone-head">
            <span class="cal-chip-tag is-confirmed">확정 날짜</span>
            <strong>정시 원서 접수</strong>
          </div>
          <p class="cal-milestone-value tabular">2027.1.4(월) ~ 1.7(목)</p>
          <p class="cal-milestone-note">가군 1/11~17 · 나군 1/18~24 · 다군 1/25~31 · 합격 발표 ~2/5 (대교협).</p>
        </div>
      </div>
    </section>

    ${
      next2028
        ? `<section class="card cal-next2028-card" aria-label="2028학년도 대입 달라지는 일정 참고">
            <h2 class="section-title" style="margin:0 0 6px;">${escapeHtml(next2028.title)}</h2>
            <p class="source-caption" style="margin:0 0 12px;">${escapeHtml(next2028.summary)}</p>
            <div class="cal-next2028-list">
              ${(next2028.items || [])
                .map(
                  (item) => `
                    <div class="cal-next2028-item">
                      <div class="cal-next2028-top">
                        <span class="cal-chip-tag ${item.dateType === "confirmed" ? "is-confirmed" : "is-season"}">${item.dateType === "confirmed" ? "공식 확정" : "시즌 표기"}</span>
                        <strong>${escapeHtml(item.label)}</strong>
                      </div>
                      <div class="cal-next2028-val tabular">${escapeHtml(item.value)}</div>
                      <div class="cal-common-item-src">출처: ${escapeHtml(item.source)}</div>
                    </div>
                  `
                )
                .join("")}
            </div>
          </section>`
        : ""
    }

    <!-- 공식 출처 목록 -->
    <section class="card cal-sources-card" aria-label="공식 일정 출처">
      <h2 class="section-title" style="margin:0 0 10px;">확인된 공식 출처</h2>
      <ul class="cal-source-list">
        ${sources
          .map(
            (s) => `
              <li>
                <strong>${escapeHtml(s.org)}</strong> — ${escapeHtml(s.title)}
                <span class="cal-source-scope">(${escapeHtml(s.scope)})</span>
              </li>
            `
          )
          .join("")}
      </ul>
      <p class="source-caption" style="margin:10px 0 0;">
        교육청·평가원·대학 사정에 따라 세부 일정이 변경될 수 있으므로, 최종 시험·원서 일정은 소속 학교 공지 및 대학 입학처·어디가(adiga.kr)에서 다시 확인해 주세요.
      </p>
    </section>
  `;
}

/**
 * 학생부 달력 메인 렌더러
 */
export function renderCalendarView(state, data, nowDate = new Date()) {
  const calendarData = data?.calendarSchedule;
  if (!calendarData) {
    return `
      <div class="tree-stage">
        <div class="card">
          <h1 class="page-title">학생부 달력</h1>
          <p>달력 데이터를 불러오지 못했어요. 페이지를 새로고침해 주세요.</p>
        </div>
      </div>
    `;
  }

  const currentMonth = getCurrentMonth(nowDate);
  const gradeFilter = normalizeGradeFilter(state?.calendar?.gradeFilter || "all");
  const selectedMonth = normalizeMonth(state?.calendar?.selectedMonth, currentMonth);
  const visibleGrades = getVisibleGrades(calendarData, gradeFilter);
  const semesters = getCalendarSemesters(calendarData);
  const currentEntry = getMonthEntry(calendarData, currentMonth);
  const g1 = calendarData.grades.g1;
  const g2 = calendarData.grades.g2;
  const g3 = calendarData.grades.g3;

  const currentCommonSummary = (currentEntry?.commonEvents || [])
    .map((e) => `${e.title}(${e.dateLabel})`)
    .join(" · ");

  return `
    <div class="tree-stage cal-stage">
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>입시 트리 처음</span>
          </button>
          <div class="tree-trail">
            <button type="button" class="tree-reset-link" data-nav="bottomup">목표 역산</button>
            <span class="tree-trail-sep" aria-hidden="true">·</span>
            <button type="button" class="tree-reset-link" data-nav="strategy">전략 진단</button>
          </div>
        </div>
      </div>

      <div class="tree-question-head cal-head">
        <div class="cal-year-tag">${escapeHtml(calendarData.meta.academicYear)} · ${escapeHtml(calendarData.meta.period)}</div>
        <h1 class="tree-question-title">한눈에 보는 학생부 달력</h1>
        <p class="tree-question-sub">
          <strong>고1(초록) · 고2(파랑) · 고3(주황)</strong> 할 일을 한 달력에 겹쳐 보고, 맨 아래 <strong>공통 일정 띠</strong>에서 모의고사·내신·원서·수능을 확인해요.
        </p>
      </div>

      <!-- 지금 달 자동 표시 배너 -->
      <section class="cal-now-banner" aria-label="지금 달 안내">
        <div class="cal-now-banner-main">
          <span class="cal-now-pill cal-now-pill-lg">★ 지금 달: ${currentMonth}월</span>
          <div class="cal-now-banner-copy">
            <strong>지금은 ${currentMonth}월이에요!</strong>
            <span>${escapeHtml(currentCommonSummary || "이 달의 할 일을 아래 달력에서 확인해요.")}</span>
          </div>
        </div>
        ${
          selectedMonth !== currentMonth
            ? `<button type="button" class="cal-now-banner-btn" data-action="cal-jump-now">지금 달(${currentMonth}월) 보기</button>`
            : `<span class="cal-now-banner-status">지금 달을 보고 있어요</span>`
        }
      </section>

      <!-- 학년 버튼 (전체 겹쳐보기 / 고1만 / 고2만 / 고3만) -->
      <section class="card cal-filter-card no-print" aria-label="학년별 보기 전환">
        <div class="cal-filter-head">
          <span class="cal-filter-label">어느 학년을 볼까요?</span>
          <span class="source-caption">버튼을 누르면 그 학년만 크게 보거나 3학년을 한꺼번에 겹쳐 볼 수 있어요.</span>
        </div>

        <div class="cal-grade-btns" role="group" aria-label="학년 필터 버튼">
          <button
            type="button"
            class="cal-grade-btn cal-btn-all ${gradeFilter === "all" ? "is-active" : ""}"
            data-action="cal-grade"
            data-val="all"
            aria-pressed="${gradeFilter === "all"}"
          >
            <span class="cal-btn-title">전체 겹쳐보기</span>
            <span class="cal-btn-sub">고1·고2·고3 한눈에</span>
          </button>

          <button
            type="button"
            class="cal-grade-btn cal-btn-g1 ${gradeFilter === "g1" ? "is-active" : ""}"
            data-action="cal-grade"
            data-val="g1"
            aria-pressed="${gradeFilter === "g1"}"
          >
            <span class="cal-btn-title">${escapeHtml(g1.symbol)} 고1만 보기</span>
            <span class="cal-btn-sub">${escapeHtml(g1.focus)}</span>
          </button>

          <button
            type="button"
            class="cal-grade-btn cal-btn-g2 ${gradeFilter === "g2" ? "is-active" : ""}"
            data-action="cal-grade"
            data-val="g2"
            aria-pressed="${gradeFilter === "g2"}"
          >
            <span class="cal-btn-title">${escapeHtml(g2.symbol)} 고2만 보기</span>
            <span class="cal-btn-sub">${escapeHtml(g2.focus)}</span>
          </button>

          <button
            type="button"
            class="cal-grade-btn cal-btn-g3 ${gradeFilter === "g3" ? "is-active" : ""}"
            data-action="cal-grade"
            data-val="g3"
            aria-pressed="${gradeFilter === "g3"}"
          >
            <span class="cal-btn-title">${escapeHtml(g3.symbol)} 고3만 보기</span>
            <span class="cal-btn-sub">${escapeHtml(g3.focus)}</span>
          </button>
        </div>

        <!-- 색깔 약속 안내 -->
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

      <!-- 한 달력 보드 (고1/고2/고3 색깔 겹침 + 맨 아래 공통 일정 띠) -->
      <section class="cal-board" aria-label="학생부 1년 겹침 달력">
        <p class="cal-board-tip no-print">
          궁금한 <strong>달(3월~2월)</strong> 칸을 누르면 아래에 쉬운 설명이 크게 열려요. (모바일에서는 달력을 옆으로 밀어 볼 수 있어요.)
        </p>
        ${semesters.map((sem) => renderSemesterBoard(sem, visibleGrades, currentMonth, selectedMonth)).join("")}
      </section>

      <!-- 고른 달(기본: 지금 달) 상세 카드 -->
      ${renderCalendarDetailCard(calendarData, selectedMonth, currentMonth, gradeFilter)}

      <!-- 연간 공통 일정 5대 요약 + 2028 참고 + 출처 -->
      ${renderSourcesAndAnnualStrip(calendarData)}

      <!-- 달력 화면 하단 교육청 · 대학어디가 공식 자료 링크 -->
      ${renderExternalLinksSection("calendar")}
    </div>
  `;
}
