/**
 * 목표 역산 (바텀업, Bottom-Up) 순수 로직 모듈
 * - 대학·학과 검색(초성·캠퍼스·동의어 지원) → 교과/학종/정시 전형별 필요 성적 카드 계산
 * - 대교협 2028 모집단위별 반영과목 및 대학별 권장과목 매칭 ('이 과목 들어야 해요')
 * - 원칙: 지어낸 숫자 엄격 금지, 학종 '안정' 표현 엄격 금지, 미수록 데이터는 정직하게 '수집 중' 안내
 */

import { convert5To9Range, convert9To5Range } from "./converter.js";
import { evaluateSusi, evaluateJeongsi, matchKoreanSearch, getCutMetricLabels } from "./evaluator.js";
import { estimateQuestionsNeededForPctGap, SAENGGIBU_GUIDES } from "./techtree.js";

/**
 * 인기 목표 큰 버튼 목록 (실제 universities.json / 입결 / 2028 권장과목 ID 기반)
 */
export const POPULAR_TARGETS = [
  {
    univId: "u_116",
    dept: "의예과",
    label: "서울대 의예과",
    tag: "최상위 의학 · 2028 권장과목",
    sub: "2028 대교협 핵심·권장과목 수록 · 공식 입학처 연결",
  },
  {
    univId: "u_078",
    dept: "의예과",
    label: "부산대 의예과",
    tag: "교과·정시 공식 입결",
    sub: "거점국립 의예 · 교과·정시 컷 + 2028 권장과목",
  },
  {
    univId: "u_002",
    dept: "컴퓨터학부(심화컴퓨팅전공)",
    label: "경북대 컴퓨터학부",
    tag: "교과·학종·정시 3전형",
    sub: "거점국립 IT · 3전형 공식 입결 + 2028 권장과목",
  },
  {
    univId: "u_013",
    dept: "컴퓨터공학부",
    label: "건국대 컴퓨터공학부",
    tag: "수도권 공학 · 3전형",
    sub: "교과·학종·정시 공식 입결 + 2028 권장과목",
  },
  {
    univId: "u_013",
    dept: "경영학과",
    label: "건국대 경영학과",
    tag: "인문 인기 · 3전형",
    sub: "교과·학종·정시 공식 입결 + 2028 권장과목",
  },
  {
    univId: "u_123",
    dept: "간호학과 (천안)",
    label: "상명대(천안) 간호학과",
    tag: "충청·천안캠 예시",
    sub: "상명대 천안캠 공식 정시 입결 · 전형별 역산 예시",
  },
];

// 캠퍼스 별칭 (예: 상명대 제2캠퍼스 -> 천안, 단국대 제2캠퍼스 -> 천안 등)
const CAMPUS_ALIASES = {
  u_123: "천안 천안캠 천안캠퍼스 상명대천안",
  u_124: "서울 서울캠 서울캠퍼스 상명대서울",
  u_058: "천안 천안캠 천안캠퍼스 단국대천안",
  u_059: "죽전 용인 죽전캠 단국대죽전",
  u_014: "삼척 도계 삼척캠 강원대삼척",
  u_015: "춘천 춘천캠 강원대춘천",
  u_155: "여수 여수캠 전남대여수",
  u_156: "광주 광주캠 전남대광주",
  u_204: "에리카 안산 한양대에리카",
  u_043: "세종 세종캠 고려대세종",
  u_012: "글로컬 충주 건국대글로컬",
  u_095: "와이즈 경주 동국대경주",
};

// 일상 검색어 -> 공식 학과/대학 명칭 보정 토큰
const SEARCH_SYNONYMS = [
  [/의대/g, "의예"],
  [/치대/g, "치의예"],
  [/약대/g, "약학"],
  [/수의대/g, "수의예"],
  [/한의대/g, "한의예"],
  [/컴공/g, "컴퓨터"],
  [/전전/g, "전기전자"],
  [/기공/g, "기계공"],
  [/산공/g, "산업공"],
  [/화공/g, "화학공"],
  [/생공/g, "생명공"],
  [/국문/g, "국어국문"],
  [/영문/g, "영어영문"],
  [/심리/g, "심리"],
  [/간호대/g, "간호"],
];

function normalizeKey(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[()·.,\-_/]/g, "");
}

function normalizeUnivShort(name) {
  return String(name || "")
    .replace(/대학교/g, "대")
    .replace(/\s+/g, "");
}

function expandQueryToken(tok) {
  let s = tok.trim();
  for (const [re, rep] of SEARCH_SYNONYMS) {
    s = s.replace(re, rep);
  }
  return s;
}

export function formatUnivCampusLabel(univ) {
  if (!univ) return "";
  if (univ.id === "u_123") return "상명대학교 (천안)";
  if (univ.id === "u_058") return "단국대학교 (천안)";
  if (univ.id === "u_014") return "강원대학교 (삼척·도계)";
  if (univ.id === "u_155") return "전남대학교 (여수)";
  if (univ.campus && univ.campus !== "본교") {
    return `${univ.name} (${univ.campus})`;
  }
  return univ.name;
}

function inferTrackFromDept(dept, college = "") {
  const txt = `${college} ${dept}`;
  if (
    /(의예|의학|치의|수의|약학|간호|공학|컴퓨터|소프트웨어|인공지능|데이터|수학|통계|물리|화학|생명|생물|지구|천문|건축|전자|전기|기계|신소재|에너지|바이오|반도체|자연|이과|과학|농업|산림|식품|환경|IT|AI)/i.test(
      txt
    )
  ) {
    return "이과";
  }
  if (
    /(국어|영어|중어|일어|불어|독어|사학|철학|인문|사회|경영|경제|회계|행정|정치|외교|법학|심리|언론|미디어|무역|국제|관광|복지|문헌|교육|아동|어문|문학|문화)/i.test(
      txt
    )
  ) {
    return "문과";
  }
  return "공통";
}

/**
 * 수시·정시 입결 + 2028 대교협 권장과목 데이터를 하나의 대학·학과 카탈로그로 통합한다.
 */
export function buildTargetCatalog(data) {
  const univMap = new Map((data.universities || []).map((u) => [u.id, u]));
  const map = new Map();

  function upsert(univId, univName, dept, patch = {}) {
    if (!univId || !dept) return;
    const key = `${univId}||${dept}`;
    const univ = univMap.get(univId);
    const displayUniv = univ ? formatUnivCampusLabel(univ) : univName;
    if (!map.has(key)) {
      const alias = CAMPUS_ALIASES[univId] || "";
      const shortUniv = normalizeUnivShort(univ ? univ.name : univName);
      map.set(key, {
        key,
        univId,
        univName: univ ? univ.name : univName,
        displayUniv,
        campus: univ ? univ.campus : "본교",
        region: univ ? univ.region : patch.region || "",
        sido: univ ? univ.sido : "",
        college: patch.college || "",
        dept,
        track: patch.track || inferTrackFromDept(dept, patch.college),
        hasGyogwa: false,
        hasHakjong: false,
        hasJeongsi: false,
        hasSubjects2028: false,
        searchBlob: `${univ ? univ.name : univName} ${shortUniv} ${displayUniv} ${alias} ${univ ? univ.region : ""} ${univ ? univ.sido : ""} ${patch.college || ""} ${dept}`,
      });
    }
    const item = map.get(key);
    if (!item.college && patch.college) {
      item.college = patch.college;
      item.searchBlob += ` ${patch.college}`;
    }
    if (patch.hasGyogwa) item.hasGyogwa = true;
    if (patch.hasHakjong) item.hasHakjong = true;
    if (patch.hasJeongsi) item.hasJeongsi = true;
    if (patch.hasSubjects2028) item.hasSubjects2028 = true;
    if (patch.track && item.track === "공통") item.track = patch.track;
  }

  for (const row of data.susi || []) {
    upsert(row.univId, row.univName, row.dept, {
      region: row.region,
      college: row.college,
      track: row.track,
      hasGyogwa: row.admissionType === "교과",
      hasHakjong: row.admissionType === "학종",
    });
  }

  for (const row of data.jeongsi || []) {
    upsert(row.univId, row.univName, row.dept, {
      region: row.region,
      college: row.college,
      track: row.track,
      hasJeongsi: true,
    });
  }

  const recEntries = data.recommendedSubjects?.entries || [];
  for (const entry of recEntries) {
    if (!entry.univId) continue;
    // '전 모집단위' 같은 대학 전체 포괄 항목은 개별 학과 검색 잡음을 줄이기 위해 기존 항목이 없을 때만 표시
    if (entry.dept.includes("전 모집단위")) continue;
    upsert(entry.univId, entry.univName, entry.dept, {
      region: entry.region,
      college: entry.college,
      hasSubjects2028: true,
    });
  }

  return Array.from(map.values());
}

/**
 * 대학·학과 다중 토큰 검색 (예: "상명대 천안 간호", "서울대 의대", "ㅂㅅㄷ 의예")
 */
export function searchTargetCatalog(catalog, query, limit = 24) {
  const raw = String(query || "").trim();
  if (!raw) return [];

  const tokens = raw
    .split(/\s+/)
    .map((t) => expandQueryToken(t))
    .filter(Boolean);
  if (tokens.length === 0) return [];

  const matched = [];
  for (const item of catalog) {
    const ok = tokens.every((tok) => matchKoreanSearch(item.searchBlob, tok));
    if (!ok) continue;

    // 관련성 점수: 공식 입결 트랙 수 + 대학명/학과명 직접 일치 우선
    let score = 0;
    if (item.hasGyogwa) score += 3;
    if (item.hasHakjong) score += 3;
    if (item.hasJeongsi) score += 3;
    if (item.hasSubjects2028) score += 1;

    const normDept = normalizeKey(item.dept);
    const normUniv = normalizeKey(item.displayUniv);
    for (const tok of tokens) {
      const nt = normalizeKey(tok);
      if (normDept === nt) score += 12;
      else if (normDept.startsWith(nt)) score += 6;
      else if (normDept.includes(nt)) score += 4;
      if (normUniv.includes(nt)) score += 3;
    }

    matched.push({ item, score });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return `${a.item.displayUniv} ${a.item.dept}`.localeCompare(`${b.item.displayUniv} ${b.item.dept}`, "ko");
  });

  return matched.slice(0, limit).map((m) => m.item);
}

/**
 * 대학·학과에 해당하는 대교협 2028 핵심·권장과목 찾기
 * - 정확 일치 -> 유사 학과 일치 -> 단과대·계열 기준 일치 -> 대학 전체 기준 일치 순으로 탐색
 * - 미지정 7개교 / 자료집 미수록 대학 / 학과 미지정 케이스를 정직하게 구분 반환
 */
export function findRecommendedSubjectsForTarget(target, recData) {
  const meta = recData?.meta || {};
  const source = meta.source || "한국대학교육협의회(대교협) 2028 모집단위별 반영과목 및 대학별 권장과목 자료집";
  const sourceUrl = meta.sourceUrl || "";
  const notice =
    meta.notice ||
    "본 권장과목은 '필수 이수 기준'이 아닌 진로·전공 탐색을 돕기 위한 참고 자료예요. 반드시 목표 대학의 최종 모집요강을 확인하세요.";

  if (!recData || !Array.isArray(recData.entries)) {
    return {
      status: "unavailable",
      matchLevel: null,
      entry: null,
      source,
      sourceUrl,
      notice,
      message: "2028 대교협 권장과목 데이터를 아직 불러오지 못했어요.",
    };
  }

  // 1) 미지정 7개 대학 체크
  const unspecified = (recData.unspecifiedUnivs || []).find(
    (u) => (target.univId && u.univId === target.univId) || u.univName === target.univName
  );
  if (unspecified) {
    return {
      status: "unspecified",
      matchLevel: "univ_unspecified",
      entry: null,
      source,
      sourceUrl,
      notice,
      message: `${target.univName}는 대교협 2028 자료집 기준 '권장 이수과목 미지정 대학'이에요. 학생의 진로·적성에 맞게 주도적으로 과목을 선택해 이수하면 돼요.`,
    };
  }

  // 2) 해당 대학 항목 필터링
  const univEntries = recData.entries.filter((e) => {
    if (target.univId && e.univId) return e.univId === target.univId;
    return e.univName === target.univName;
  });

  if (univEntries.length === 0) {
    return {
      status: "not_listed",
      matchLevel: null,
      entry: null,
      source,
      sourceUrl,
      notice,
      message: `${target.displayUniv || target.univName}는 대교협 「2028 모집단위별 반영과목 및 대학별 권장과목 자료집」(2025.9.30 어디가 탑재 기준)에 별도 지정 과목이 수록되지 않았어요. 최신 기준은 대학 입학처 모집요강을 확인해 주세요.`,
    };
  }

  const targetDeptNorm = normalizeKey(target.dept).replace(/(전공|학과|학부|계열)$/g, "");
  const targetDeptFull = normalizeKey(target.dept);
  const targetCollegeNorm = normalizeKey(target.college);

  // 2-a) 학과 정확 일치
  const exact = univEntries.find((e) => normalizeKey(e.dept) === targetDeptFull);
  if (exact) {
    return {
      status: "found",
      matchLevel: "exact",
      matchLabel: "학과 정확 일치",
      entry: exact,
      source,
      sourceUrl,
      notice,
    };
  }

  // 2-b) 유사 학과명 일치 (괄호/전공명/원문 오타 '검퓨터' 등 포함)
  const fixTypo = (s) => normalizeKey(s).replace(/검퓨터/g, "컴퓨터");
  const similar = univEntries.find((e) => {
    const ed = fixTypo(e.dept);
    const td = fixTypo(target.dept);
    if (!ed || ed.includes("전모집단위")) return false;
    if (ed === td) return true;
    const edStem = ed.replace(/(전공|학과|학부)$/g, "");
    return (
      (targetDeptNorm.length >= 2 && ed.includes(targetDeptNorm)) ||
      (edStem.length >= 2 && td.includes(edStem))
    );
  });
  if (similar) {
    return {
      status: "found",
      matchLevel: "dept_similar",
      matchLabel: `유사 모집단위 기준 (${similar.dept})`,
      entry: similar,
      source,
      sourceUrl,
      notice,
    };
  }

  // 2-c) 단과대학 기준 일치 (예: 경북대 IT대학 전 모집단위, 의과대학 전 모집단위, 건국대 공과대학)
  if (targetCollegeNorm) {
    const collegeMatch = univEntries.find((e) => {
      const ec = normalizeKey(e.college);
      const ed = normalizeKey(e.dept);
      return (
        (ec && (ec === targetCollegeNorm || ec.includes(targetCollegeNorm) || targetCollegeNorm.includes(ec))) ||
        (ed && (ed === targetCollegeNorm || ed.includes(targetCollegeNorm)))
      );
    });
    if (collegeMatch) {
      return {
        status: "found",
        matchLevel: "college",
        matchLabel: `단과대·계열 기준 (${collegeMatch.college || collegeMatch.dept})`,
        entry: collegeMatch,
        source,
        sourceUrl,
        notice,
      };
    }
  }

  // 2-d) 학과 키워드로 단과대/계열 추정 일치 (예: 건국대 컴퓨터공학부 -> 공학/공과대학, 경영학과 -> 경영대학)
  const deptTxt = `${target.college || ""} ${target.dept || ""}`;
  const collegeHints = [
    { re: /(의예|의학)/, keys: ["의과대학", "의약학", "의학"] },
    { re: /(치의예|치의학)/, keys: ["치과대학", "치의"] },
    { re: /(수의예|수의학)/, keys: ["수의과대학", "수의"] },
    { re: /(약학)/, keys: ["약학대학", "약학"] },
    { re: /(간호)/, keys: ["간호대학", "간호"] },
    { re: /(컴퓨터|소프트웨어|인공지능|정보|데이터|전자|전기|기계|건축|화학공|신소재|산업공|공학)/, keys: ["공과대학", "공학", "IT대학", "자연"] },
    { re: /(경영|회계|경제|무역|금융)/, keys: ["경영대학", "상경", "사회과학", "인문사회"] },
    { re: /(행정|정치|사회|심리|미디어|언론|법학)/, keys: ["사회과학대학", "사회과학", "인문사회"] },
    { re: /(국어|영어|역사|사학|철학|문학|어문)/, keys: ["문과대학", "인문대학", "인문사회", "인문"] },
    { re: /(교육)/, keys: ["사범대학", "교육"] },
    { re: /(수학|통계|물리|화학|생명|생물|지구)/, keys: ["이과대학", "자연과학대학", "자연"] },
  ];

  for (const hint of collegeHints) {
    if (!hint.re.test(deptTxt)) continue;
    for (const k of hint.keys) {
      const nk = normalizeKey(k);
      const found = univEntries.find(
        (e) =>
          (normalizeKey(e.college).includes(nk) || normalizeKey(e.dept).includes(nk)) &&
          (e.dept.includes("전 모집단위") || e.dept.includes("대학") || e.dept.includes("계열") || e.college.includes(k))
      );
      if (found) {
        return {
          status: "found",
          matchLevel: "college",
          matchLabel: `단과대·계열 기준 (${found.college ? `${found.college} · ` : ""}${found.dept})`,
          entry: found,
          source,
          sourceUrl,
          notice,
        };
      }
    }
  }

  // 2-e) 대학 전체(전 모집단위) 기준
  const univWide = univEntries.find((e) => e.dept.includes("전 모집단위"));
  if (univWide) {
    return {
      status: "found",
      matchLevel: "univ_general",
      matchLabel: `대학 전체 기준 (${univWide.college || univWide.dept})`,
      entry: univWide,
      source,
      sourceUrl,
      notice,
    };
  }

  return {
    status: "dept_not_specified",
    matchLevel: null,
    entry: null,
    univEntriesCount: univEntries.length,
    source,
    sourceUrl,
    notice,
    message: `${target.displayUniv || target.univName}는 2028 대교협 자료집에 수록되어 있지만, '${target.dept}'에는 별도 지정 과목이 없어요. 진로·관심 분야에 맞는 일반·진로선택과목을 주도적으로 이수하면 돼요.`,
  };
}

/**
 * 선택된 목표 대학·학과의 전형별 필요 성적 카드(교과 / 학종 / 정시) + 2028 이수과목 역산 프로필 생성
 */
export function buildTargetReverseProfile(targetInput, state, data) {
  if (!targetInput || !targetInput.univId || !targetInput.dept) return null;

  const univ = (data.universities || []).find((u) => u.id === targetInput.univId) || {
    id: targetInput.univId,
    name: targetInput.univName || "",
    campus: "본교",
    region: targetInput.region || "",
    sido: "",
    admissionUrl: "",
  };

  const displayUniv = formatUnivCampusLabel(univ);
  const targetDept = targetInput.dept;

  // 수시 교과 / 학종 행 탐색 (정확 일치 우선)
  const susiMatches = (data.susi || []).filter(
    (r) => r.univId === univ.id && r.dept === targetDept
  );
  const gyogwaRows = susiMatches.filter((r) => r.admissionType === "교과");
  const hakjongRows = susiMatches.filter((r) => r.admissionType === "학종");
  const jeongsiRows = (data.jeongsi || []).filter(
    (r) => r.univId === univ.id && r.dept === targetDept
  );

  // 대표 행 선정 (가장 일반적인 컷 — cut70이 있는 최신 연도)
  const pickPrimary = (rows) =>
    rows
      .slice()
      .sort((a, b) => (b.year || 0) - (a.year || 0) || (a.cut70 || 99) - (b.cut70 || 99))[0] || null;

  const gyogwaRow = pickPrimary(gyogwaRows);
  const hakjongRow = pickPrimary(hakjongRows);
  const jeongsiRow = pickPrimary(jeongsiRows);

  const college =
    targetInput.college ||
    gyogwaRow?.college ||
    hakjongRow?.college ||
    jeongsiRow?.college ||
    "";
  const track =
    targetInput.track ||
    gyogwaRow?.track ||
    hakjongRow?.track ||
    jeongsiRow?.track ||
    inferTrackFromDept(targetDept, college);

  // 1) 수시 교과 역산 카드
  let gyogwaCard;
  if (gyogwaRow) {
    const ev = evaluateSusi(state.gpa, state.scale, gyogwaRow);
    const cut70In5 = convert9To5Range(gyogwaRow.cut70);
    const labels = getCutMetricLabels(gyogwaRow, "susi");
    const needGap9 = Math.round((ev.compareGrade9 - gyogwaRow.cut70) * 100) / 100;
    const gapSentence =
      needGap9 <= 0.01
        ? `지금 내신(${state.scale}등급제 ${state.gpa.toFixed(2)})으로 작년 기준선 안쪽이에요.`
        : `작년 기준선(9등급 ${gyogwaRow.cut70.toFixed(2)})까지 약 ${needGap9.toFixed(2)}등급(9등급 기준) 더 올리면 적정권이에요.`;

    gyogwaCard = {
      available: true,
      row: gyogwaRow,
      allRowsCount: gyogwaRows.length,
      eval: ev,
      cut70In5,
      labels,
      gapSentence,
    };
  } else {
    gyogwaCard = {
      available: false,
      reason: "이 학과의 학생부교과 공식 입결은 아직 데이터에 수록되지 않았어요. 지어낸 숫자를 넣지 않고 입학처 링크를 안내드려요.",
      admissionUrl: univ.admissionUrl,
    };
  }

  // 2) 수시 학종 역산 카드 (학종 '안정' 표현 엄격 금지)
  let hakjongCard;
  if (hakjongRow) {
    const ev = evaluateSusi(state.gpa, state.scale, hakjongRow);
    const cut70In5 = convert9To5Range(hakjongRow.cut70);
    const labels = getCutMetricLabels(hakjongRow, "susi");
    const needGap9 = Math.round((ev.compareGrade9 - hakjongRow.cut70) * 100) / 100;
    const gapSentence =
      needGap9 <= 0.01
        ? `내신은 작년 교과 기준선 안쪽이지만, 학종은 생기부·과목 이수를 꼭 함께 챙겨야 해요.`
        : `작년 참고 기준선(9등급 ${hakjongRow.cut70.toFixed(2)})까지 내신 약 ${needGap9.toFixed(2)}등급 차이가 있어요. 생기부 강점이 중요해요.`;

    hakjongCard = {
      available: true,
      row: hakjongRow,
      allRowsCount: hakjongRows.length,
      eval: ev,
      cut70In5,
      labels,
      gapSentence,
      saenggibuChecklist: SAENGGIBU_GUIDES.학종.mustDo,
    };
  } else {
    hakjongCard = {
      available: false,
      reason: "이 학과의 학생부종합(학종) 공식 입결은 아직 데이터에 수록되지 않았어요. 대신 아래 권장과목과 생기부 가이드를 참고해 주세요.",
      admissionUrl: univ.admissionUrl,
      saenggibuChecklist: SAENGGIBU_GUIDES.학종.mustDo,
    };
  }

  // 3) 정시 수능 역산 카드
  let jeongsiCard;
  if (jeongsiRow) {
    const ev = evaluateJeongsi(state.pct, state.engGrade, jeongsiRow);
    const labels = getCutMetricLabels(jeongsiRow, "jeongsi");
    const needPctGap = Math.round((jeongsiRow.cut70 - state.pct) * 10) / 10;
    const qEst = needPctGap > 0.05 ? estimateQuestionsNeededForPctGap(state.pct, jeongsiRow.cut70) : null;
    const gapSentence =
      needPctGap <= 0.05
        ? `지금 백분위(${state.pct.toFixed(1)}%)로 작년 기준선 이상이에요.`
        : `작년 기준선(${jeongsiRow.cut70.toFixed(1)}%)까지 +${needPctGap.toFixed(1)}%p 더 필요해요 (추정: 국·수 합산 약 ${qEst.totalQuestions}문제 추가 정답 수준).`;

    jeongsiCard = {
      available: true,
      row: jeongsiRow,
      allRowsCount: jeongsiRows.length,
      eval: ev,
      labels,
      needPctGap,
      questionEstimate: qEst,
      gapSentence,
    };
  } else {
    jeongsiCard = {
      available: false,
      reason: "이 학과의 정시(수능) 공식 입결은 아직 데이터에 수록되지 않았어요. 지어낸 숫자를 넣지 않고 입학처 링크를 안내드려요.",
      admissionUrl: univ.admissionUrl,
    };
  }

  // 4) 대교협 2028 권장과목 매칭
  const subjects2028 = findRecommendedSubjectsForTarget(
    {
      univId: univ.id,
      univName: univ.name,
      displayUniv,
      dept: targetDept,
      college,
      track,
    },
    data.recommendedSubjects
  );

  // 5) 현재 학생 성적 요약
  const studentCompare9 = state.scale === "5" ? convert5To9Range(state.gpa).mid : state.gpa;

  return {
    key: `${univ.id}||${targetDept}`,
    univ,
    displayUniv,
    dept: targetDept,
    college,
    track,
    studentCompare9,
    cards: {
      gyogwa: gyogwaCard,
      hakjong: hakjongCard,
      jeongsi: jeongsiCard,
    },
    subjects2028,
  };
}
