/**
 * 학생부 달력 순수 로직 모듈 (DOM 의존성 없음)
 * - 학사력 순서(3월~2월, 12개월) 정렬 및 학기 분할(1학기 3~8월 / 2학기·겨울 9~2월)
 * - 학년 필터(all / g1 / g2 / g3) 전환
 * - 지금 달(1~12) 판별 및 이전/다음 달 이동
 * - 데이터 무결성(지어낸 날짜 금지·출처 필수) 검증 유틸리티
 */

export const ACADEMIC_MONTH_ORDER = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2];
export const GRADE_IDS = ["g1", "g2", "g3"];
export const VALID_GRADE_FILTERS = ["all", ...GRADE_IDS];

/**
 * 현재 달(1~12)을 반환한다. 테스트를 위해 Date 주입을 허용한다.
 */
export function getCurrentMonth(nowDate = new Date()) {
  if (nowDate instanceof Date && !Number.isNaN(nowDate.getTime())) {
    return nowDate.getMonth() + 1;
  }
  const parsed = Number(nowDate);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) {
    return parsed;
  }
  return new Date().getMonth() + 1;
}

/**
 * 학년 필터 값 정규화 ("all" | "g1" | "g2" | "g3")
 */
export function normalizeGradeFilter(val) {
  return VALID_GRADE_FILTERS.includes(val) ? val : "all";
}

/**
 * 선택된 달(1~12) 정규화
 */
export function normalizeMonth(val, fallbackMonth = 3) {
  const n = Number(val);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return Number.isInteger(fallbackMonth) && fallbackMonth >= 1 && fallbackMonth <= 12 ? fallbackMonth : 3;
}

/**
 * 학사력 순서(3월~2월)에서 이전/다음 달 계산 (순환)
 */
export function stepAcademicMonth(month, delta) {
  const m = normalizeMonth(month);
  const idx = ACADEMIC_MONTH_ORDER.indexOf(m);
  const safeIdx = idx >= 0 ? idx : 0;
  const nextIdx = (safeIdx + delta + ACADEMIC_MONTH_ORDER.length) % ACADEMIC_MONTH_ORDER.length;
  return ACADEMIC_MONTH_ORDER[nextIdx];
}

/**
 * 현재 학년 필터에 따라 달력에 보여줄 학년 목록 반환
 * - "all": [g1, g2, g3] (한 달력에 3학년 모두 겹쳐 보기)
 * - "g1" | "g2" | "g3": 해당 학년 1개만 보기
 */
export function getVisibleGrades(calendarData, gradeFilter = "all") {
  const grades = calendarData?.grades || {};
  const filter = normalizeGradeFilter(gradeFilter);
  if (filter === "all") {
    return GRADE_IDS.map((id) => grades[id]).filter(Boolean);
  }
  return grades[filter] ? [grades[filter]] : [];
}

/**
 * 학사력 순서(3~8월 1학기 / 9~2월 2학기·겨울)로 2개 반기 블록 반환
 */
export function getCalendarSemesters(calendarData) {
  const months = Array.isArray(calendarData?.months) ? calendarData.months : [];
  const byMonth = new Map(months.map((m) => [m.month, m]));
  const ordered = ACADEMIC_MONTH_ORDER.map((m) => byMonth.get(m)).filter(Boolean);

  return [
    {
      id: "sem1",
      title: "1학기 (3월 ~ 8월)",
      subtitle: "새 학기 · 1학기 내신 · 선택과목 알아보기 · 여름방학",
      months: ordered.slice(0, 6),
    },
    {
      id: "sem2",
      title: "2학기 · 겨울 (9월 ~ 2월)",
      subtitle: "수시 원서 · 수능 · 2학기 내신 · 정시 결정 · 정시 원서",
      months: ordered.slice(6, 12),
    },
  ];
}

/**
 * 특정 월(1~12) 데이터 조회
 */
export function getMonthEntry(calendarData, monthNum) {
  const months = Array.isArray(calendarData?.months) ? calendarData.months : [];
  const target = normalizeMonth(monthNum);
  return months.find((m) => m.month === target) || months[0] || null;
}

/**
 * 맨 아래 공통 일정 요약 5대 영역 추출 (전국 모의고사 / 중간·기말 시즌 / 수시 원서 / 수능 / 정시 원서)
 */
export function summarizeCommonMilestones(calendarData) {
  const months = Array.isArray(calendarData?.months) ? calendarData.months : [];
  const allEvents = months.flatMap((m) =>
    (m.commonEvents || []).map((ev) => ({
      ...ev,
      month: m.month,
      monthLabel: m.label,
      year: m.year,
    }))
  );

  return {
    mocks: allEvents.filter((e) => e.category === "mock"),
    exams: allEvents.filter((e) => e.category === "exam"),
    susi: allEvents.filter((e) => e.category === "susi"),
    csat: allEvents.filter((e) => e.category === "csat"),
    jeongsi: allEvents.filter((e) => e.category === "jeongsi"),
    school: allEvents.filter((e) => e.category === "school"),
    allEvents,
  };
}

/**
 * 달력 JSON 정합성 검증 (테스트 및 품질 감사 공용)
 * - 12개월 완비(3~2월)
 * - 모든 달에 고1/고2/고3 할 일 완비
 * - 모든 confirmed 일정은 공식 출처와 연·월·일 형식 포함
 * - 모든 season 일정은 '시즌' 또는 '상이' 표기 포함(지어낸 특정 날짜 없음)
 */
export function validateCalendarSchedule(calendarData) {
  const errors = [];
  if (!calendarData || !Array.isArray(calendarData.months)) {
    return { valid: false, errors: ["months 배열이 없습니다."] };
  }

  const monthNums = calendarData.months.map((m) => m.month);
  if (monthNums.length !== 12) {
    errors.push(`월 개수가 12가 아닙니다: ${monthNums.length}`);
  }
  for (const m of ACADEMIC_MONTH_ORDER) {
    if (!monthNums.includes(m)) errors.push(`${m}월 데이터가 누락되었습니다.`);
  }

  for (const entry of calendarData.months) {
    for (const g of GRADE_IDS) {
      const task = entry.tasks?.[g];
      if (!task || !task.short || !task.title || !task.detail) {
        errors.push(`${entry.month}월 ${g} 할 일이 불완전합니다.`);
      }
    }
    if (!Array.isArray(entry.commonEvents) || entry.commonEvents.length === 0) {
      errors.push(`${entry.month}월 공통 일정이 비어 있습니다.`);
    }
    for (const ev of entry.commonEvents || []) {
      if (!ev.source || !ev.source.trim()) {
        errors.push(`${entry.month}월 일정(${ev.title}) 출처가 비어 있습니다.`);
      }
      if (ev.dateType === "confirmed") {
        if (!/202[678]\.\d{1,2}\.\d{1,2}/.test(ev.dateLabel || "")) {
          errors.push(`확정 일정(${ev.title})에 확인된 날짜 형식(YYYY.M.D)이 없습니다: ${ev.dateLabel}`);
        }
      } else if (ev.dateType === "season") {
        if (!/(시즌|상이)/.test(`${ev.title} ${ev.dateLabel} ${ev.source}`)) {
          errors.push(`시즌 일정(${ev.title})에 시즌/상이 표기가 없습니다.`);
        }
      } else {
        errors.push(`알 수 없는 dateType(${ev.dateType}): ${ev.title}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
