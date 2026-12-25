/**
 * 학생부 달력 순수 로직 모듈 (DOM 의존성 없음 · KST 기준 날짜 & 유효기간 관리 — P2-08)
 * - 서울(KST, UTC+9) 기준 날짜/월 산출 (호스트 타임존 무관 결정적 동작)
 * - 달력 유효기간(validFrom ~ validUntil, 2026-03-01 ~ 2027-02-28) 만료 시 '보관 자료' 상태 전환
 *   -> 기간이 지난 보관 자료를 '지금 달'로 잘못 강조하지 않음!
 * - 학사력 순서(3월~2월, 12개월) 정렬 및 학기 분할(1학기 3~8월 / 2학기·겨울 9~2월)
 */

export const ACADEMIC_MONTH_ORDER = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2];
export const GRADE_IDS = ["g1", "g2", "g3"];
export const VALID_GRADE_FILTERS = ["all", ...GRADE_IDS];

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * Date 객체를 KST(Asia/Seoul, UTC+9) 연·월·일·ISO 문자열로 정확 변환
 * (자정 경계: 2027-02-28T15:00:00Z === 2027-03-01 00:00:00 KST)
 */
export function getKstDateParts(nowDate = new Date()) {
  const d = nowDate instanceof Date && !Number.isNaN(nowDate.getTime()) ? nowDate : new Date();
  const kst = new Date(d.getTime() + KST_OFFSET_MS);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, isoDate };
}

/**
 * 서울(KST) 기준 현재 달(1~12)을 반환한다. 테스트를 위해 Date 주입을 허용한다.
 */
export function getCurrentMonth(nowDate = new Date()) {
  if (nowDate instanceof Date && !Number.isNaN(nowDate.getTime())) {
    return getKstDateParts(nowDate).month;
  }
  const parsed = Number(nowDate);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) {
    return parsed;
  }
  return getKstDateParts(new Date()).month;
}

/**
 * 달력 유효기간 상태 판별 (서울 KST 날짜 기준 — P2-08)
 * - validFrom ~ validUntil 이내: status = "active", activeCurrentYear/Month 제공
 * - validUntil 초과(예: 2027-03-01 00:00 KST 이후): status = "expired" (보관 자료), activeCurrentMonth = null
 * - validFrom 이전: status = "upcoming", activeCurrentMonth = null
 */
export function getCalendarValidityStatus(calendarData, nowDate = new Date()) {
  const kst = getKstDateParts(nowDate);
  const validFrom = calendarData?.meta?.validFrom || "2026-03-01";
  const validUntil = calendarData?.meta?.validUntil || "2027-02-28";

  let status = "active";
  if (kst.isoDate > validUntil) {
    status = "expired";
  } else if (kst.isoDate < validFrom) {
    status = "upcoming";
  }

  return {
    status,
    isActive: status === "active",
    isExpired: status === "expired",
    isUpcoming: status === "upcoming",
    kstIsoDate: kst.isoDate,
    kstYear: kst.year,
    kstMonth: kst.month,
    kstDay: kst.day,
    validFrom,
    validUntil,
    activeCurrentYear: status === "active" ? kst.year : null,
    activeCurrentMonth: status === "active" ? kst.month : null,
    academicYearLabel: calendarData?.meta?.academicYearLabel || "2026학년도 고교 학사력 (2026.03~2027.02)",
    admissionYearLabel: calendarData?.meta?.admissionYearLabel || "2027·2028학년도 대입 공식 일정",
    officialCurrentYearLinks: calendarData?.meta?.officialCurrentYearLinks || [
      { label: "대입정보포털 어디가 공식 대입일정", url: "https://www.adiga.kr/uct/cas/scheduleView.do?menuId=PCUCTCAS1000" },
      { label: "서울시교육청 학력평가 공고", url: "https://www.sen.go.kr/user/bbs/BD_selectBbsList.do?q_bbsSn=1036" },
      { label: "서울진로진학정보센터", url: "https://www.jinhak.or.kr" },
    ],
  };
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

export function getVisibleGrades(calendarData, gradeFilter = "all") {
  const grades = calendarData?.grades || {};
  const filter = normalizeGradeFilter(gradeFilter);
  if (filter === "all") {
    return GRADE_IDS.map((id) => grades[id]).filter(Boolean);
  }
  return grades[filter] ? [grades[filter]] : [];
}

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

export function getMonthEntry(calendarData, monthNum) {
  const months = Array.isArray(calendarData?.months) ? calendarData.months : [];
  const target = normalizeMonth(monthNum);
  return months.find((m) => m.month === target) || months[0] || null;
}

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
 * 서울(KST) 기준 YYYY-MM-DD 반환
 */
export function formatLocalIsoDate(nowDate = new Date()) {
  return getKstDateParts(nowDate).isoDate;
}

export function partitionOfficialSchedule(calendarData, nowDate = new Date()) {
  const all = Array.isArray(calendarData?.officialSchedule) ? calendarData.officialSchedule : [];
  const todayIso = formatLocalIsoDate(nowDate);

  const upcoming = [];
  const tentative = [];
  const past = [];

  for (const item of all) {
    if (item.status === "tentative" || !item.endDate) {
      tentative.push(item);
    } else if (item.endDate >= todayIso) {
      upcoming.push(item);
    } else {
      past.push(item);
    }
  }

  return { todayIso, upcoming, tentative, past, all };
}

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

  if (Array.isArray(calendarData.officialSchedule)) {
    const list = calendarData.officialSchedule;
    if (list.length !== 24) {
      errors.push(`공식 일정 행 수가 24가 아닙니다: ${list.length}`);
    }
    let confirmed = 0;
    let tentative = 0;
    for (const row of list) {
      if (!/^https?:\/\//.test(row.sourceUrl || "")) {
        errors.push(`공식 일정 출처 URL 누락: ${row.title}`);
      }
      if (row.status === "confirmed") {
        confirmed += 1;
        if (!/^\d{4}-\d{2}-\d{2}(\/\d{4}-\d{2}-\d{2})?$/.test(row.rawDate || "")) {
          errors.push(`확정 공식 일정 날짜 형식 오류: ${row.title} (${row.rawDate})`);
        }
      } else if (row.status === "tentative") {
        tentative += 1;
        if (row.rawDate !== "" || row.startDate !== null || row.endDate !== null) {
          errors.push(`예정(미확정) 공식 일정에 날짜가 채워져 있음: ${row.title} (${row.rawDate})`);
        }
        if (!String(row.statusLabel || "").includes("예정")) {
          errors.push(`예정(미확정) 표기 누락: ${row.title}`);
        }
      } else {
        errors.push(`알 수 없는 공식 일정 status(${row.status}): ${row.title}`);
      }
    }
    if (confirmed !== 20) errors.push(`확정 공식 일정 수가 20이 아닙니다: ${confirmed}`);
    if (tentative !== 4) errors.push(`예정(미확정) 공식 일정 수가 4가 아닙니다: ${tentative}`);
  } else {
    errors.push("officialSchedule(24행 공식 일정) 배열이 없습니다.");
  }

  return { valid: errors.length === 0, errors };
}
