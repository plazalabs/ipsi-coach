/**
 * 영어 한 등급의 값 (과목별 등급·이수단위 기반 대학 방식 평균 및 영어 +1등급 변화 계산 모듈)
 *
 * [설계 원칙]
 * 1. 과목별 등급(1~9)과 이수단위를 입력받아 대학 공식 반영 규칙(2027 요강)대로 평균을 계산하고,
 *    영어 과목을 모두 한 등급 올렸을 때(1등급 상한)의 변화를 학생 기준으로 보여준다.
 * 2. 허용목록 밖 규칙·학년별 가중·진로선택 환산·미확인 규칙 등 규칙을 정확히 읽을 수 없으면
 *    추측해서 계산하지 않고 '계산 불가(요강 원문 확인)'로 차단한다.
 * 3. 문구는 일반론이 아니라 '이 학생은 0.33등급 움직입니다'처럼 입력된 학생 기준으로 표기한다.
 */

export const SUBJECT_AREAS = Object.freeze(["국어", "영어", "수학", "과학", "사회", "기타"]);

export const DEFAULT_SAMPLE_COURSES = Object.freeze([
  // 국어 3,3,4,3,3 (4단위)
  { area: "국어", name: "국어 1", grade: 3, credits: 4 },
  { area: "국어", name: "국어 2", grade: 3, credits: 4 },
  { area: "국어", name: "국어 3", grade: 4, credits: 4 },
  { area: "국어", name: "국어 4", grade: 3, credits: 4 },
  { area: "국어", name: "국어 5", grade: 3, credits: 4 },
  // 영어 4,3,4,3,3 (4단위)
  { area: "영어", name: "영어 1", grade: 4, credits: 4 },
  { area: "영어", name: "영어 2", grade: 3, credits: 4 },
  { area: "영어", name: "영어 3", grade: 4, credits: 4 },
  { area: "영어", name: "영어 4", grade: 3, credits: 4 },
  { area: "영어", name: "영어 5", grade: 3, credits: 4 },
  // 수학 4,4,4,3,4 (4단위)
  { area: "수학", name: "수학 1", grade: 4, credits: 4 },
  { area: "수학", name: "수학 2", grade: 4, credits: 4 },
  { area: "수학", name: "수학 3", grade: 4, credits: 4 },
  { area: "수학", name: "수학 4", grade: 3, credits: 4 },
  { area: "수학", name: "수학 5", grade: 4, credits: 4 },
  // 과학 3,4,3,3 (4단위)
  { area: "과학", name: "과학 1", grade: 3, credits: 4 },
  { area: "과학", name: "과학 2", grade: 4, credits: 4 },
  { area: "과학", name: "과학 3", grade: 3, credits: 4 },
  { area: "과학", name: "과학 4", grade: 3, credits: 4 },
  // 사회 3,2,3,3 (4단위)
  { area: "사회", name: "사회 1", grade: 3, credits: 4 },
  { area: "사회", name: "사회 2", grade: 2, credits: 4 },
  { area: "사회", name: "사회 3", grade: 3, credits: 4 },
  { area: "사회", name: "사회 4", grade: 3, credits: 4 },
  // 기타 2,3,3 (4단위)
  { area: "기타", name: "기타 1", grade: 2, credits: 4 },
  { area: "기타", name: "기타 2", grade: 3, credits: 4 },
  { area: "기타", name: "기타 3", grade: 3, credits: 4 },
]);

// 2027 공식 요강(PDF 29쪽)에서 확인된 안양대학교 기본 규칙 (청크 지연 로딩 전에도 즉시 사용 가능)
export const ANYANG_2027_VERIFIED_RULES = Object.freeze([
  Object.freeze({
    id: "anyang_stem_top12",
    univId: "u_137",
    univName: "안양대학교",
    title: "안양대 자연계열 (국영수과 상위 12과목)",
    subtitle: "학생부교과(아리학생부교과·아리학생부면접) · 공학/자연/강화캠퍼스 계열",
    domains: ["국어", "수학", "영어", "과학"],
    topN: 12,
    creditWeighted: true,
    through: "고3 1학기",
    pageHint: "2027 수시 요강 PDF 29쪽",
  }),
  Object.freeze({
    id: "anyang_hum_top12",
    univId: "u_137",
    univName: "안양대학교",
    title: "안양대 인문계열 (국영수사 상위 12과목)",
    subtitle: "학생부교과(아리학생부교과·아리학생부면접) · 인문/사회/경영 계열 (사회에 한국사 포함)",
    domains: ["국어", "수학", "영어", "사회"],
    topN: 12,
    creditWeighted: true,
    through: "고3 1학기",
    pageHint: "2027 수시 요강 PDF 29쪽",
  }),
  Object.freeze({
    id: "anyang_free_top15",
    univId: "u_137",
    univName: "안양대학교",
    title: "안양대 자유전공 (국영수사과 상위 15과목)",
    subtitle: "학생부교과(아리학생부교과·아리학생부면접) · 자유전공",
    domains: ["국어", "수학", "영어", "사회", "과학"],
    topN: 15,
    creditWeighted: true,
    through: "고3 1학기",
    pageHint: "2027 수시 요강 PDF 29쪽",
  }),
]);

// 자동 계산 허용목록: 이 목록에 있는 키로만 구성된 단순 교과 반영 규칙만 계산한다.
export const ALLOWED_REFLECTED_CALC_KEYS = new Set([
  "domains",
  "subjectGroups",
  "topOverall",
  "bestCount",
  "courseCount",
  "through",
  "gradesThrough",
  "termRange",
  "appliesThroughTerm",
  "noYearWeighting",
  "noYearWeights",
  "courseUnitsWeighted",
  "creditsWeighted",
  "creditWeighted",
  "rankedCoursesOnly",
  "careerAchievementUsed",
  "sameGradeChooseHigherCredit",
]);

function round2(v) {
  return Math.round(v * 100) / 100;
}

function normalizeDomainToken(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (s.startsWith("국어")) return "국어";
  if (s.startsWith("영어")) return "영어";
  if (s.startsWith("수학")) return "수학";
  if (s.startsWith("과학")) return "과학";
  if (s.startsWith("사회")) return "사회";
  if (s.includes("전교과") || s.includes("전과목") || s === "전체") return "ALL";
  return null;
}

function extractPageHint(sources) {
  if (!Array.isArray(sources) || sources.length === 0) return "";
  const pages = [];
  for (const s of sources) {
    const p = s?.locator?.pdfPage ?? s?.loc?.pdfPage;
    if (p != null && String(p).trim() !== "") {
      const ps = String(p).trim();
      if (!pages.includes(ps)) pages.push(ps);
    }
  }
  return pages.length > 0 ? `PDF ${pages.join("·")}쪽` : "";
}

/**
 * 2027 공식 요강 reflectedSubjects fact를 엄격한 허용목록으로 파싱한다.
 * - 규칙을 정확히 읽을 수 없으면 절대 추측하지 않고 readable: false를 반환한다.
 */
export function parseReflectedSubjectsRule(fact) {
  const pageHint = extractPageHint(fact?.sources);
  if (!fact || fact.status !== "verified" || !fact.value || typeof fact.value !== "object" || Array.isArray(fact.value)) {
    return {
      readable: false,
      reason: "반영 과목 규칙이 확인되지 않아 자동 계산하지 않습니다.",
      pageHint,
    };
  }

  const v = fact.value;
  const unknownKeys = Object.keys(v).filter(
    (k) => v[k] !== null && v[k] !== undefined && !ALLOWED_REFLECTED_CALC_KEYS.has(k)
  );
  if (unknownKeys.length > 0) {
    return {
      readable: false,
      reason: "대학별 세부 환산·가중 규칙이 포함되어 있어 자동 계산하지 않습니다. 요강 원문을 확인하세요.",
      unknownKeys,
      pageHint,
    };
  }

  if (v.noYearWeighting === false || v.noYearWeights === false) {
    return {
      readable: false,
      reason: "학년별 가중치가 적용되는 규칙은 자동 계산하지 않습니다. 요강 원문을 확인하세요.",
      pageHint,
    };
  }

  if (v.careerAchievementUsed === true) {
    return {
      readable: false,
      reason: "진로선택과목 성취도 환산이 포함되어 있어 자동 계산하지 않습니다. 요강 원문을 확인하세요.",
      pageHint,
    };
  }

  const rawDomains = Array.isArray(v.domains)
    ? v.domains
    : Array.isArray(v.subjectGroups)
      ? v.subjectGroups
      : null;
  if (!rawDomains || rawDomains.length === 0) {
    return {
      readable: false,
      reason: "반영 교과군이 명시되지 않아 자동 계산하지 않습니다. 요강 원문을 확인하세요.",
      pageHint,
    };
  }

  const mappedDomains = [];
  for (const d of rawDomains) {
    const norm = normalizeDomainToken(d);
    if (!norm) {
      return {
        readable: false,
        reason: `인식할 수 없는 반영 교과('${d}')가 포함되어 있어 자동 계산하지 않습니다.`,
        pageHint,
      };
    }
    if (norm === "ALL") {
      mappedDomains.push(...SUBJECT_AREAS);
    } else if (!mappedDomains.includes(norm)) {
      mappedDomains.push(norm);
    }
  }

  const rawTop = v.topOverall ?? v.bestCount ?? v.courseCount ?? null;
  const topN = typeof rawTop === "number" && Number.isFinite(rawTop) && rawTop > 0 ? Math.floor(rawTop) : null;
  const cw = v.courseUnitsWeighted ?? v.creditsWeighted ?? v.creditWeighted;
  const creditWeighted = cw === false ? false : true;
  const through = String(v.through || v.gradesThrough || v.termRange || v.appliesThroughTerm || "").trim();

  const domainText = mappedDomains.length === SUBJECT_AREAS.length ? "전과목" : mappedDomains.join("·");
  const label = topN ? `${domainText} 상위 ${topN}과목` : `${domainText} 전체`;

  return {
    readable: true,
    rule: {
      domains: mappedDomains,
      topN,
      creditWeighted,
      through,
      label,
      pageHint,
    },
  };
}

/**
 * 입력 과목 배열 정규화 (유효한 등급 1~9, 이수단위 > 0만 통과)
 */
export function sanitizeCourses(courses) {
  if (!Array.isArray(courses)) return [];
  const out = [];
  for (let i = 0; i < courses.length; i++) {
    const c = courses[i];
    if (!c || typeof c !== "object") continue;
    const area = SUBJECT_AREAS.includes(c.area) ? c.area : "기타";
    const grade = Number(c.grade);
    const credits = Number(c.credits);
    if (!Number.isFinite(grade) || grade < 1 || grade > 9) continue;
    if (!Number.isFinite(credits) || credits <= 0) continue;
    out.push({
      area,
      name: String(c.name || `${area} ${i + 1}`),
      grade,
      credits,
    });
  }
  return out;
}

/**
 * 대학 반영 규칙에 따라 평균 등급을 계산한다.
 * - domains: 포함 교과군 배열 (없거나 null이면 전과목)
 * - topN: 상위 N과목 선택 (등급 오름차순, 동등급 시 이수단위 큰 과목 우선)
 * - creditWeighted: 이수단위 가중 평균 여부 (기본 true)
 */
export function computeRuleAverage(courses, spec = {}) {
  const valid = sanitizeCourses(courses);
  const domains = Array.isArray(spec.domains) && spec.domains.length > 0 ? spec.domains : null;
  const pool = domains ? valid.filter((c) => domains.includes(c.area)) : valid.slice();

  if (pool.length === 0) {
    return {
      calculable: false,
      reason: "계산에 해당하는 과목이 입력되지 않았습니다.",
      avg: null,
      avgRounded: null,
      usedCount: 0,
      poolCount: 0,
      totalCredits: 0,
      usedCourses: [],
    };
  }

  let selected = pool;
  const topN = typeof spec.topN === "number" && Number.isFinite(spec.topN) && spec.topN > 0 ? Math.floor(spec.topN) : null;
  if (topN !== null) {
    const sorted = pool
      .slice()
      .sort((a, b) => a.grade - b.grade || b.credits - a.credits);
    selected = sorted.slice(0, Math.min(topN, sorted.length));
  }

  const creditWeighted = spec.creditWeighted !== false;
  let weightedSum = 0;
  let totalCredits = 0;
  for (const c of selected) {
    const w = creditWeighted ? c.credits : 1;
    weightedSum += c.grade * w;
    totalCredits += w;
  }

  if (totalCredits <= 0) {
    return {
      calculable: false,
      reason: "이수단위 합계가 0입니다.",
      avg: null,
      avgRounded: null,
      usedCount: 0,
      poolCount: pool.length,
      totalCredits: 0,
      usedCourses: [],
    };
  }

  const avg = weightedSum / totalCredits;
  return {
    calculable: true,
    reason: "",
    avg,
    avgRounded: round2(avg),
    usedCount: selected.length,
    poolCount: pool.length,
    requestedTopN: topN,
    insufficientForTopN: topN !== null && pool.length < topN,
    totalCredits: selected.reduce((acc, c) => acc + c.credits, 0),
    usedCourses: selected,
  };
}

/**
 * 영어 과목을 모두 한 등급 올렸을 때(최소 1등급)의 변화 시뮬레이션
 * - 결과 문구는 반드시 '이 학생은 0.33등급 움직입니다'처럼 학생 기준으로 작성한다.
 */
export function simulateEnglishOneGradeUp(courses, spec = {}) {
  const clean = sanitizeCourses(courses);
  const before = computeRuleAverage(clean, spec);
  if (!before.calculable) {
    return {
      calculable: false,
      reason: before.reason,
      before: null,
      after: null,
      delta: null,
      studentMessage: before.reason,
    };
  }

  const upgraded = clean.map((c) =>
    c.area === "영어" ? { ...c, grade: Math.max(1, c.grade - 1) } : c
  );
  const after = computeRuleAverage(upgraded, spec);
  if (!after.calculable) {
    return {
      calculable: false,
      reason: after.reason,
      before,
      after: null,
      delta: null,
      studentMessage: after.reason,
    };
  }

  const englishCourses = clean.filter((c) => c.area === "영어");
  const improvableEnglishCount = englishCourses.filter((c) => c.grade > 1).length;
  const delta = round2(before.avgRounded - after.avgRounded);
  const absDelta = Math.abs(delta);

  let studentMessage = "";
  if (englishCourses.length === 0) {
    studentMessage = "입력된 영어 과목이 없어 영어 등급 변화가 반영되지 않았습니다.";
  } else if (improvableEnglishCount === 0) {
    studentMessage = "이 학생은 영어 과목이 이미 모두 1등급이어서 0.00등급 움직입니다.";
  } else if (absDelta === 0) {
    studentMessage = "이 학생은 영어를 모두 한 등급 올려도 반영 상위 과목 구성이 같아 0.00등급 움직입니다.";
  } else {
    studentMessage = `이 학생은 ${absDelta.toFixed(2)}등급 움직입니다`;
  }

  return {
    calculable: true,
    before,
    after,
    delta,
    beforeText: before.avgRounded.toFixed(2),
    afterText: after.avgRounded.toFixed(2),
    arrowText: `${before.avgRounded.toFixed(2)} → ${after.avgRounded.toFixed(2)}`,
    englishCourseCount: englishCourses.length,
    improvableEnglishCount,
    studentMessage,
    insufficientWarning: before.insufficientForTopN
      ? `입력된 반영 교과 과목(${before.poolCount}과목)이 기준(${before.requestedTopN}과목)보다 적어 입력된 ${before.poolCount}과목만으로 계산했습니다.`
      : "",
  };
}

/**
 * 특정 대학의 2027 공식 요강에서 읽을 수 있는 반영 규칙들을 추출하고,
 * 읽을 수 없는 규칙은 계산하지 않고 사유와 쪽수만 반환한다.
 */
export function evaluateUniversityEnglishImpact(univId, courses, data = {}) {
  const baseline = {
    id: "baseline_all",
    title: "전과목 평균 (입력한 모든 과목)",
    subtitle: "국어·영어·수학·과학·사회·기타 전체 이수단위 가중 평균",
    calculable: true,
    pageHint: "기준 비교용",
    result: simulateEnglishOneGradeUp(courses, { domains: null, topN: null, creditWeighted: true }),
  };

  // 안양대(본교 u_137 / 강화 u_136)는 2027 공식 요강 PDF 29쪽 확인 규칙 또는 로드된 청크 규칙 사용
  const isAnyang = univId === "u_137" || univId === "u_136";
  const byMajor = data?._official2027ByMajor instanceof Map ? data._official2027ByMajor : null;

  const univItems = [];
  if (byMajor && univId) {
    const targetIds = isAnyang ? ["u_137", "u_136"] : [univId];
    for (const [k, items] of byMajor.entries()) {
      const cid = k.split("||")[0];
      if (!targetIds.includes(cid)) continue;
      for (const it of items || []) {
        if (it.key?.season === "susi") univItems.push(it);
      }
    }
  }

  const ruleCards = [];
  const unreadableNotices = [];
  const seenRuleSig = new Set();
  const seenUnreadableSig = new Set();

  if (univItems.length > 0) {
    for (const it of univItems) {
      const parsed = parseReflectedSubjectsRule(it.facts?.reflectedSubjects);
      if (parsed.readable) {
        const r = parsed.rule;
        const sig = `${r.domains.join(",")}|${r.topN ?? "all"}|${r.creditWeighted}`;
        if (seenRuleSig.has(sig)) continue;
        seenRuleSig.add(sig);
        const titlePrefix = isAnyang
          ? r.domains.includes("과학") && r.domains.includes("사회")
            ? "안양대 자유전공"
            : r.domains.includes("과학")
              ? "안양대 자연계열"
              : "안양대 인문계열"
          : it.key.trackId;
        ruleCards.push({
          id: `rule_${sig}`,
          title: `${titlePrefix} (${r.label})`,
          subtitle: `${it.key.trackId}${r.through ? ` · ${r.through}까지` : ""}`,
          calculable: true,
          pageHint: r.pageHint || "",
          rule: r,
          result: simulateEnglishOneGradeUp(courses, r),
        });
      } else {
        const uSig = `${parsed.reason}|${parsed.pageHint}`;
        if (!seenUnreadableSig.has(uSig)) {
          seenUnreadableSig.add(uSig);
          unreadableNotices.push({
            trackId: it.key.trackId,
            reason: parsed.reason,
            pageHint: parsed.pageHint,
          });
        }
      }
    }
  } else if (isAnyang) {
    // 안양대 청크가 아직 브라우저에 적재되기 전에도 2027 공식 요강 확인 규칙(PDF 29쪽)으로 즉시 계산
    for (const r of ANYANG_2027_VERIFIED_RULES) {
      ruleCards.push({
        id: r.id,
        title: r.title,
        subtitle: r.subtitle,
        calculable: true,
        pageHint: r.pageHint,
        rule: r,
        result: simulateEnglishOneGradeUp(courses, r),
      });
    }
  } else {
    unreadableNotices.push({
      trackId: "",
      reason: "이 대학의 2027 반영 과목 규칙이 자동 계산 형식으로 확인되지 않아 계산하지 않습니다. 요강 원문을 확인하세요.",
      pageHint: "",
    });
  }

  return {
    univId,
    baseline,
    ruleCards,
    unreadableNotices,
  };
}
