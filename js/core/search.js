/**
 * 통합 검색·별칭·정규화·AND 토큰·초성·캠퍼스 구분·공식 지원자격 분류·고급 필터 순수 모듈 (P1-04 / P2-07)
 * - 자유 탐색(수시/정시), 입시 트리, 목표 역산, 첫 화면 바로 검색 전체에서 동일 규칙 사용
 * - 공식 지원자격 필드가 연결되지 않은 전형에 '일반'을 자동 할당하지 않고 '지원자격 미확인 · 요강 확인'으로 구분
 * - 검색 인덱스 및 대학 사전 WeakMap 캐싱으로 32,812행 고속 검색 지원
 */

import { escapeHtml } from "../icons.js";

const CHOSUNG = [
  "ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ",
  "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];

// 캠퍼스·대학별 검색 별칭 (서울/미래, 본교/분교 명확 분리 + 일상 약칭·영문 약어 지원)
export const CAMPUS_SEARCH_ALIASES = Object.freeze({
  u_134: "미래 원주 미래캠 미래캠퍼스 연세대미래 연세미래 연대",
  u_135: "서울 신촌 서울캠 서울캠퍼스 연세대서울 연세서울 본교 연대",
  u_123: "천안 천안캠 천안캠퍼스 상명대천안",
  u_124: "서울 서울캠 서울캠퍼스 상명대서울",
  u_058: "천안 천안캠 천안캠퍼스 단국대천안",
  u_059: "죽전 용인 죽전캠 단국대죽전",
  u_014: "삼척 도계 삼척캠 강원대삼척",
  u_015: "춘천 춘천캠 강원대춘천",
  u_155: "여수 여수캠 전남대여수",
  u_156: "광주 광주캠 전남대광주",
  u_204: "에리카 안산 한양대에리카 erica 한대",
  u_205: "서울 서울캠 한양대서울 한대",
  u_043: "세종 세종캠 고려대세종 고대",
  u_044: "서울 안암 서울캠 고려대서울 고대",
  u_012: "글로컬 충주 건국대글로컬 건대",
  u_013: "서울 서울캠 건국대서울 건대",
  u_095: "와이즈 경주 동국대경주 wise 동대",
  u_096: "서울 서울캠 동국대서울 동대",
  u_233: "글로벌 용인 글로벌캠 한국외대글로벌 외대",
  u_219: "서울 서울캠 한국외대서울 외대",
  u_234: "상주 상주캠 경북대상주",
  u_002: "대구 본교 경북대대구",
  u_136: "강화 강화캠 강화캠퍼스 안양대강화",
  u_137: "안양 본교 안양캠 안양캠퍼스 안양대안양",
  u_008: "서울 서울캠 경기대서울",
  u_009: "수원 본교 수원캠 경기대수원",
  u_085: "서울 인문 인문캠 명지대서울 명지대인문",
  u_086: "용인 자연 자연캠 명지대용인 명지대자연",
  u_165: "의정부 의정부캠 을지대의정부",
  u_166: "성남 성남캠 을지대성남",
  u_167: "대전 본교 대전캠 을지대대전",
  u_032: "원주 원주캠 강릉원주대원주",
  u_033: "강릉 본교 강릉캠 강릉원주대강릉",
  u_010: "대전 메디컬 메디컬캠 건양대대전 건양대메디컬",
  u_011: "논산 글로컬 글로컬캠 건양대논산 건양대글로컬",
  u_019: "성신 성신캠 가톨릭대성신",
  u_020: "성의 성의캠 가톨릭대성의",
  u_021: "성심 부천 성심캠 가톨릭대성심",
  u_130: "해운대 해운대캠 영산대해운대",
  u_131: "양산 양산캠 영산대양산",
  u_160: "송도 송도국제 송도캠 인천가톨릭대송도",
  u_161: "강화 강화캠 인천가톨릭대강화",
  u_003: "메트로폴 양주 경동대메트로폴",
  u_005: "메디컬 원주 경동대메디컬",
  u_116: "서울대 설대 snu 관악",
  u_106: "성대 성균관대 skku",
  u_121: "서강대 서강",
  u_198: "중대 중앙대 서울 흑석",
  u_197: "중대 중앙대 다빈치 안성",
  u_046: "경희대 서울 국제",
  u_115: "시립대 서울시립대",
  u_164: "이대 이화여대 이화",
  u_146: "숙대 숙명여대 숙명",
  u_227: "홍대 홍익대 서울",
  u_226: "홍대 홍익대 세종",
  u_078: "부대 부산대 부산",
  u_154: "전북대 전주",
  u_184: "충남대 대전",
  u_183: "충북대 청주",
  u_001: "경상대 경상국립대 진주",
  u_075: "부경대 국립부경대 부산",
  u_028: "금오공대 구미",
  u_031: "안동대 경국대 안동",
  u_224: "카이스트 kaist 과기원 한국과학기술원",
  u_180: "포스텍 postech 포항공대 포항",
  u_172: "유니스트 unist 과기원 울산과기원",
  u_037: "지스트 gist 과기원 광주과기원",
  u_056: "디지스트 dgist 과기원 대구경북과기원",
  u_220: "켄텍 kentech 한전공대 에너지공대",
  u_222: "한기대 코리아텍 koreatech 천안",
  u_223: "한교대 교원대 한국교원대 청주",
  u_215: "항공대 고양",
  u_178: "한국공대 산기대 시흥",
  u_119: "서울과기대 과기대 노원",
  u_024: "가천대 글로벌 성남",
  u_049: "경인교대 인천",
  u_048: "경인교대 경기 안양",
  u_118: "서울교대",
  u_079: "부산교대",
  u_036: "광주교대",
  u_055: "대구교대",
  u_153: "전주교대",
  u_041: "공주교대",
  u_190: "청주교대",
  u_185: "춘천교대",
  u_194: "진주교대",
});

// 학과·전공 일상 줄임말 풀이 사전 (원래 검색어는 항상 후보로 남기고, 일치하는 줄임말만 추가 후보로 확장)
export const DEPT_ABBREVIATION_MAP = Object.freeze({
  의대: ["의예", "의학"],
  치대: ["치의예", "치의학"],
  약대: ["약학"],
  수의대: ["수의예", "수의학"],
  한의대: ["한의예", "한의학"],
  컴공: ["컴퓨터공학", "컴퓨터"],
  전전: ["전기전자", "전자전기"],
  기공: ["기계공", "기계공학"],
  산공: ["산업공", "산업공학"],
  화공: ["화학공", "화학공학", "화공생명"],
  생공: ["생명공", "생명공학"],
  국문: ["국어국문"],
  영문: ["영어영문"],
  간호대: ["간호"],
  경영대: ["경영"],
  유교과: ["유아교육"],
  유교: ["유아교육"],
  체교: ["체육교육"],
  물치: ["물리치료"],
  임병: ["임상병리"],
  전기과: ["전기공학", "전기"],
  영교: ["영어교육"],
  국교: ["국어교육"],
  수교: ["수학교육"],
  컴교: ["컴퓨터교육"],
  사복: ["사회복지"],
  간호: ["간호학", "간호학과", "간호학부"],
  경행: ["경찰행정"],
});

// 대학 유형 약칭 접미사 확장 (대학 이름 내부 글자는 바꾸지 않고 추가 후보로만 사용)
const UNIV_SUFFIX_EXPANSIONS = [
  [/^한교대$/, "한국교원대"],
  [/교대$/, "교육대"],
  [/외대$/, "외국어대"],
  [/과기대$/, "과학기술대"],
  [/과기원$/, "과학기술원"],
  [/여대$/, "여자대"],
];

const STANDALONE_MAJOR_COLLEGE_ABBRS = new Set([
  "의대",
  "치대",
  "약대",
  "수의대",
  "한의대",
  "간호대",
  "경영대",
  "사범대",
  "공대",
]);

function isLikelyUniversityToken(compact) {
  if (!compact || STANDALONE_MAJOR_COLLEGE_ABBRS.has(compact)) return false;
  return (
    compact.length >= 2 &&
    /(?:대학교|여대|교대|과기대|과기원|외대|공대|대)$/.test(compact)
  );
}

// 학과·계열 유의어 OR 그룹 (학과명 변형: 의예/의학, 컴퓨터공학/컴퓨터과학/컴퓨터소프트웨어 등)
const TOKEN_ALT_GROUPS = [
  ["의예", "의학"],
  ["치의예", "치의학"],
  ["수의예", "수의학"],
  ["한의예", "한의학"],
  ["컴퓨터공학", "컴퓨터과학", "컴퓨터소프트웨어", "컴퓨터학부", "컴퓨터"],
  ["전기전자공학", "전기전자", "전자전기", "전자공학", "전기공학"],
  ["화학공학", "화공생명", "화학생물공학"],
  ["산업공학", "산업경영공학", "산업시스템"],
  ["기계공학", "기계시스템", "기계항공"],
  ["생명공학", "생명과학"],
  ["ai", "인공지능"],
  ["sw", "소프트웨어"],
  ["사범대", "교육"],
  ["공대", "공과대", "공학대", "공학"],
  ["유아교육", "유교과"],
  ["체육교육", "체교"],
  ["물리치료", "물치"],
  ["임상병리", "임병"],
  ["영어교육", "영교"],
  ["국어교육", "국교"],
  ["수학교육", "수교"],
  ["컴퓨터교육", "컴교"],
  ["사회복지", "사복"],
  ["경찰행정", "경행"],
];

const CAMPUS_TAIL_GUARD = /^(학교|학|캠퍼스|입학|서울|미래|천안|죽전|세종|글로컬|에리카|와이즈|상주|여수|삼척|글로벌|메디컬)/;

function splitSpacelessCompoundToken(tok) {
  const m = tok.match(
    /^([가-힣]{2,}(?:여자대학교|교육대학교|과학기술대학교|공과대학교|공학대학교|외국어대학교|대학교|여대|교대|과기대|공대|외대|대))([가-힣a-z0-9]{2,})$/
  );
  if (!m) return [tok];
  const [, head, tail] = m;
  if (CAMPUS_TAIL_GUARD.test(tail)) return [tok];
  return [head, tail];
}

function buildTokenAlternatives(rawCompact, compact) {
  const alts = new Set();
  if (rawCompact) alts.add(rawCompact);
  if (compact) alts.add(compact);

  const isUnivTok = isLikelyUniversityToken(compact);

  if (isUnivTok) {
    // 대학 이름 내부 글자는 바꾸지 않고, 표준 대학 약칭 접미사 풀이만 추가 후보로 등록
    for (const [re, rep] of UNIV_SUFFIX_EXPANSIONS) {
      if (re.test(compact)) {
        alts.add(compact.replace(re, rep));
      }
    }
    return Array.from(alts);
  }

  // 1) 과/부 단독 어미 제거: 컴퓨터공학과->컴퓨터공학, 약학과->약학, 수학과->수학, 약학부->약학
  const strippedSingle = compact.replace(/(과|부)$/, "");
  if (strippedSingle !== compact && strippedSingle.length >= 2) {
    alts.add(strippedSingle);
  }
  // 2) 학과/학부/전공/대학 어미 제거: 경영학과->경영, 물리학과->물리, 건축학부->건축
  const strippedMajor = compact.replace(/(학과|학부|전공|대학)$/, "");
  if (strippedMajor !== compact && strippedMajor.length >= 2) {
    alts.add(strippedMajor);
  }
  // 3) 줄임말 풀이는 원래 검색어를 덮어쓰지 않고 추가 후보로만 추가 (정확히 일치하는 어근만)
  const baseCandidates = Array.from(alts);
  for (const cand of baseCandidates) {
    const expansions = DEPT_ABBREVIATION_MAP[cand];
    if (expansions) {
      for (const exp of expansions) alts.add(exp);
    }
  }
  // 4) 유의어 OR 그룹 확장
  const snapshot = Array.from(alts);
  for (const cand of snapshot) {
    for (const grp of TOKEN_ALT_GROUPS) {
      if (grp.includes(cand)) {
        for (const member of grp) alts.add(member);
      }
    }
  }
  return Array.from(alts);
}

export function extractChosung(str) {
  let out = "";
  const norm = String(str || "").normalize("NFC");
  for (const ch of norm) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSUNG[Math.floor((code - 0xac00) / 588)];
    } else {
      out += ch.toLowerCase();
    }
  }
  return out;
}

export function normalizeTextForSearch(str) {
  let s = String(str || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[·ㆍ・･‧∙.,\-_/()[\]?!,~]+/g, " ")
    .replace(
      /(?:^|\s)(?:가고\s*싶어(?:요)?|어디\s*과|어느\s*과|결과\s*알려줘(?:요)?|알려줘(?:요)?|보여줘(?:요)?|궁금해(?:요)?|지원하고\s*싶어(?:요)?|입학하고\s*싶어(?:요)?)(?=\s|$)/g,
      " "
    );
  // 한 글자 조사(나, 저, 는, 은)는 단어 전체가 그 한 글자일 때만 제거한다.
  s = s
    .split(/\s+/)
    .filter((w) => w && w !== "나" && w !== "저" && w !== "는" && w !== "은")
    .join(" ");
  return s.trim();
}

export function canonicalizeDeptName(dept) {
  return String(dept || "")
    .normalize("NFC")
    .replace(/[・ㆍ･‧∙]/g, "·")
    .replace(/\s*·\s*/g, "·")
    .replace(/\s+/g, " ")
    .trim();
}

export function compactForSearch(str) {
  return normalizeTextForSearch(str).replace(/\s+/g, "");
}

/**
 * 대상 문자열에 대학 약칭('대학교' -> '대', '여자대학교' -> '여대', '교육대학교' -> '교대', '국립XX대' -> 'XX대') 별칭을 확장해 검색용 텍스트 생성
 */
export function expandTargetSearchBlob(rawText, univId = "") {
  const base = normalizeTextForSearch(rawText);
  const shortUniv = base.replace(/대학교/g, "대");
  const shortKinds = shortUniv
    .replace(/여자대/g, "여대")
    .replace(/교육대/g, "교대")
    .replace(/공과대/g, "공대")
    .replace(/공학대/g, "공대")
    .replace(/과학기술대/g, "과기대")
    .replace(/외국어대/g, "외대")
    .replace(/과학기술원/g, "과기원");
  const noNational = shortUniv.replace(/국립/g, "");
  const noNationalKinds = shortKinds.replace(/국립/g, "");
  const baseUid = univId && univId.includes("~") ? univId.split("~")[0] : "";
  const campusAlias =
    univId && CAMPUS_SEARCH_ALIASES[univId]
      ? CAMPUS_SEARCH_ALIASES[univId]
      : baseUid && CAMPUS_SEARCH_ALIASES[baseUid]
        ? CAMPUS_SEARCH_ALIASES[baseUid].replace(/\b(본교|서울|서울캠|서울캠퍼스)\b/g, "")
        : "";
  const full = `${base} ${shortUniv} ${shortKinds} ${noNational} ${noNationalKinds} ${campusAlias}`.trim();
  const compact = full.replace(/\s+/g, "");
  const choCompact = extractChosung(compact);
  return { full, compact, choCompact };
}

export function tokenizeQuery(query) {
  const raw = normalizeTextForSearch(query);
  if (!raw) return [];
  const pieces = raw.split(/\s+/).flatMap(splitSpacelessCompoundToken);
  return pieces
    .map((tok) => {
      const rawCompact = tok.replace(/\s+/g, "");
      const compact = rawCompact.replace(/대학교/g, "대");
      const isChosung = /^[ㄱ-ㅎ]+$/.test(compact);
      const alts = isChosung ? [compact] : buildTokenAlternatives(rawCompact, compact);
      return { raw: tok, compact, isChosung, alts };
    })
    .filter((t) => t.compact.length > 0);
}

const REGION_QUERY_PATTERNS = [
  { pattern: /(?:경기\s*[·/]?\s*인천|인천\s*[·/]?\s*경기|경인)/, region: "경기·인천" },
  { pattern: /(?:부산\s*[·/]?\s*울산\s*[·/]?\s*경남|부울경)/, region: "부산·울산·경남" },
  { pattern: /(?:대구\s*[·/]?\s*경북|대경)/, region: "대구·경북" },
  { pattern: /(?:대전\s*[·/]?\s*세종\s*[·/]?\s*충남|충남|대전|세종)/, region: "대전·세종·충남" },
  { pattern: /(?:광주\s*[·/]?\s*전남|전남|광주)/, region: "광주·전남" },
  { pattern: /(?:^|\s)서울(?:시|특별시|권)?(?=\s|$)/, region: "서울" },
  { pattern: /(?:^|\s)(?:경기|경기도|인천|인천시|인천광역시)(?=\s|$)/, region: "경기·인천" },
  { pattern: /(?:^|\s)(?:부산|울산|경남|경상남도)(?=\s|$)/, region: "부산·울산·경남" },
  { pattern: /(?:^|\s)(?:대구|경북|경상북도)(?=\s|$)/, region: "대구·경북" },
  { pattern: /(?:^|\s)(?:충북|충청북도)(?=\s|$)/, region: "충북" },
  { pattern: /(?:^|\s)(?:전북|전라북도|전북특별자치도)(?=\s|$)/, region: "전북" },
  { pattern: /(?:^|\s)(?:강원|강원도|강원특별자치도)(?=\s|$)/, region: "강원" },
  { pattern: /(?:^|\s)(?:제주|제주도|제주특별자치도)(?=\s|$)/, region: "제주" },
];

/**
 * 자연어 검색 문장에서 대학, 학과, 지역, 등급제, 등급, 백분위, 전형을 구조적으로 추출한다.
 * - 등급제가 문장에 없으면 scale은 반드시 null로 둔다(5등급제를 기본값으로 가정하지 않음).
 */
export function parseNaturalQuery(rawQuery, universities = []) {
  const original = String(rawQuery || "").normalize("NFC").trim();
  if (!original) {
    return {
      raw: "",
      univ: null,
      univQuery: "",
      dept: "",
      region: null,
      scale: null,
      gpa: null,
      pct: null,
      admissionType: null,
      searchQuery: "",
      needsScaleChoice: false,
      isUnivOnly: false,
      isDeptOnly: false,
    };
  }

  let working = original;

  // 1) 등급제 추출 (5등급제 / 9등급제) — 없으면 절대 추측하지 않고 null 유지
  let scale = null;
  if (/(?:5\s*등급제|5\s*제)/.test(working)) {
    scale = "5";
    working = working.replace(/(?:5\s*등급제|5\s*제)/g, " ");
  } else if (/(?:9\s*등급제|9\s*제)/.test(working)) {
    scale = "9";
    working = working.replace(/(?:9\s*등급제|9\s*제)/g, " ");
  }

  // 2) 전형 유형 추출
  let admissionType = null;
  if (/학생부\s*교과|교과전형|(?:^|\s)교과(?=\s|$)/.test(working)) {
    admissionType = "교과";
    working = working.replace(/학생부\s*교과|교과전형|(?:^|\s)교과(?=\s|$)/g, " ");
  } else if (/학생부\s*종합|학종/.test(working)) {
    admissionType = "학종";
    working = working.replace(/학생부\s*종합|학종/g, " ");
  } else if (/논술(?:전형)?/.test(working)) {
    admissionType = "논술";
    working = working.replace(/논술(?:전형)?/g, " ");
  } else if (/실기(?:전형)?/.test(working)) {
    admissionType = "실기";
    working = working.replace(/실기(?:전형)?/g, " ");
  } else if (/(?:^|\s)(?:정시|수능)(?=\s|$)/.test(working)) {
    admissionType = "정시";
    working = working.replace(/(?:^|\s)(?:정시|수능)(?=\s|$)/g, " ");
  }

  // 3) 백분위 추출 (예: 백분위 85, 85%)
  let pct = null;
  const pctMatch = working.match(/(?:백분위\s*([0-9]{1,3}(?:\.[0-9]+)?)\s*%?|([0-9]{2,3}(?:\.[0-9]+)?)\s*%)/);
  if (pctMatch) {
    const val = Number(pctMatch[1] ?? pctMatch[2]);
    if (Number.isFinite(val) && val >= 0 && val <= 100) {
      pct = Math.round(val * 10) / 10;
      working = working.replace(pctMatch[0], " ");
    }
  }

  // 4) 내신 등급 추출 (예: 내신 2.5등급, 2.5등급, 내신 2.5, 또는 등급제와 함께 쓰인 2.5)
  let gpa = null;
  const gpaExplicitMatch = working.match(
    /(?:내신|평균|등급)\s*([1-9](?:\.[0-9]{1,2})?)\s*(?:등급)?|([1-9](?:\.[0-9]{1,2})?)\s*등급/
  );
  if (gpaExplicitMatch) {
    const val = Number(gpaExplicitMatch[1] ?? gpaExplicitMatch[2]);
    if (Number.isFinite(val) && val >= 1.0 && val <= 9.0) {
      gpa = Math.round(val * 100) / 100;
      working = working.replace(gpaExplicitMatch[0], " ");
    }
  } else if (scale !== null) {
    // 등급제가 명시된 상태에서 단독 숫자 (예: "안양대 9등급제 2.5")
    const bareNum = working.match(/(?:^|\s)([1-9](?:\.[0-9]{1,2})?)(?=\s|$)/);
    if (bareNum) {
      const val = Number(bareNum[1]);
      const maxAllow = scale === "5" ? 5.0 : 9.0;
      if (Number.isFinite(val) && val >= 1.0 && val <= maxAllow) {
        gpa = Math.round(val * 100) / 100;
        working = working.replace(bareNum[0], " ");
      }
    }
  }
  working = working.replace(/(?:^|\s)내신(?=\s|$)/g, " ");

  // 5) 대학 매칭 (대학 목록 기반 최장 일치 우선; 여러 캠퍼스가 있으면 모두 포함하고 특정 캠퍼스 단어가 있을 때만 좁힘)
  let matchedUniv = null;
  let matchedUnivs = [];
  let matchedUnivText = "";
  let matchedCampusToken = "";
  const univList = Array.isArray(universities) ? universities : [];
  if (univList.length > 0) {
    const cleanWorking = normalizeTextForSearch(working);
    const workTokens = cleanWorking ? cleanWorking.split(/\s+/).flatMap(splitSpacelessCompoundToken) : [];
    const candidates = [];
    for (const u of univList) {
      if (!u || !u.name) continue;
      const fullName = String(u.name).toLowerCase();
      const baseName = fullName.replace(/\s*\([^)]*\)\s*$/, "").trim();
      const shortName = fullName.replace(/대학교/g, "대");
      const baseShort = baseName.replace(/대학교/g, "대");
      const noNatFull = fullName.replace(/^국립/, "");
      const noNatBase = baseName.replace(/^국립/, "");
      const noNatShort = shortName.replace(/^국립/, "");
      const noNatBaseShort = baseShort.replace(/^국립/, "");
      const kindShort = baseShort
        .replace(/여자대/g, "여대")
        .replace(/교육대/g, "교대")
        .replace(/과학기술대/g, "과기대")
        .replace(/외국어대/g, "외대")
        .replace(/공과대/g, "공대")
        .replace(/공학대/g, "공대");
      const names = Array.from(
        new Set([fullName, baseName, shortName, baseShort, noNatFull, noNatBase, noNatShort, noNatBaseShort, kindShort])
      ).filter((n) => n.length >= 2);
      for (const nm of names) {
        for (const tok of workTokens) {
          const tokShort = tok.replace(/대학교/g, "대");
          if (tok === nm || tokShort === nm) {
            const exactFull = nm === fullName || nm === shortName ? 1 : 0;
            candidates.push({ univ: u, token: tok, len: nm.length, exactFull, isMain: u.campus === "본교" ? 1 : 0 });
          }
        }
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.len - a.len || b.exactFull - a.exactFull || b.isMain - a.isMain);
      const bestLen = candidates[0].len;
      const bestToken = candidates[0].token;
      const seenIds = new Set();
      const topCandidates = [];
      for (const c of candidates) {
        if (c.len === bestLen && c.token === bestToken && !seenIds.has(c.univ.id)) {
          seenIds.add(c.univ.id);
          topCandidates.push(c.univ);
        }
      }
      // 같은 기본 대학명(예: 안양대학교 본교 + 제2캠퍼스, 연세대학교 + 연세대학교(미래))의 모든 캠퍼스 수집
      const baseNameSet = new Set(
        topCandidates.map((u) => String(u.name).toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim())
      );
      const allGroupUnivs = univList
        .filter((u) => baseNameSet.has(String(u.name || "").toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").trim()))
        .sort((a, b) => (b.campus === "본교" ? 1 : 0) - (a.campus === "본교" ? 1 : 0));

      // 사용자가 특정 캠퍼스를 명시했는지 확인 (예: "안양대 강화", "연세대 미래", "단국대 천안")
      const otherTokens = workTokens.filter((t) => t !== bestToken);
      let narrowed = null;
      if (allGroupUnivs.length > 1 && otherTokens.length > 0) {
        for (const tok of otherTokens) {
          if (tok.length < 2) continue;
          const matchingCampuses = allGroupUnivs.filter((u) => {
            const aliasStr = String(CAMPUS_SEARCH_ALIASES[u.id] || "").toLowerCase();
            const parenMatch = String(u.name || "").match(/\(([^)]+)\)/);
            const parenName = parenMatch ? parenMatch[1].toLowerCase() : "";
            const campName = String(u.campus || "").toLowerCase();
            const aliasWords = aliasStr.split(/\s+/).filter(Boolean);
            return (
              aliasWords.includes(tok) ||
              (parenName && (tok === parenName || tok === `${parenName}캠` || tok === `${parenName}캠퍼스`)) ||
              (campName && campName !== "본교" && tok === campName)
            );
          });
          if (matchingCampuses.length > 0 && matchingCampuses.length < allGroupUnivs.length) {
            narrowed = matchingCampuses;
            matchedCampusToken = tok;
            break;
          }
        }
      }

      matchedUnivs = narrowed || allGroupUnivs;
      matchedUniv = matchedUnivs[0] || topCandidates[0];
      matchedUnivText = bestToken;
    }
  }

  // 6) 지역 추출 (단, 대학명·캠퍼스가 매칭된 토큰 자체는 지역으로 오인하지 않음)
  let region = null;
  const workingWithoutUniv = matchedUnivText
    ? normalizeTextForSearch(working)
        .split(/\s+/)
        .flatMap(splitSpacelessCompoundToken)
        .filter((t) => t !== matchedUnivText && t !== matchedCampusToken)
        .join(" ")
    : normalizeTextForSearch(working);

  for (const rp of REGION_QUERY_PATTERNS) {
    if (rp.pattern.test(workingWithoutUniv)) {
      region = rp.region;
      break;
    }
  }

  // 7) 학과/잔여 검색어 정리
  let deptText = workingWithoutUniv;
  if (region) {
    for (const rp of REGION_QUERY_PATTERNS) {
      if (rp.region === region) {
        deptText = deptText.replace(rp.pattern, " ");
      }
    }
  }
  deptText = deptText.replace(/\s+/g, " ").trim();

  const univShortQuery = matchedUniv ? String(matchedUniv.name).replace(/대학교/g, "대") : "";
  const searchQuery = [univShortQuery, deptText].filter(Boolean).join(" ").trim() || normalizeTextForSearch(working);

  const hasGradeOnlyWithoutScale = gpa !== null && scale === null;
  const isUnivOnly = Boolean(matchedUniv) && !deptText;
  const isDeptOnly = !matchedUniv && !region && Boolean(deptText);

  return {
    raw: original,
    univ: matchedUniv,
    univs: matchedUnivs,
    univIds: matchedUnivs.map((u) => u.id),
    univQuery: univShortQuery,
    dept: deptText,
    region,
    scale,
    gpa,
    pct,
    admissionType,
    searchQuery,
    needsScaleChoice: hasGradeOnlyWithoutScale,
    isUnivOnly,
    isDeptOnly,
  };
}

/**
 * 통합 단일 문자열 매칭 (AND 토큰 + 별칭 + 학과 어미 유연화 + 초성 지원)
 */
export function matchUnifiedSearch(targetText, query, univId = "") {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return true;
  const blob = expandTargetSearchBlob(targetText, univId);
  return matchIndexedBlob(blob, tokens);
}

export function matchIndexedBlob(blob, tokens) {
  if (!tokens || tokens.length === 0) return true;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.isChosung) {
      if (!blob.choCompact.includes(tok.compact)) return false;
    } else {
      const alts = Array.isArray(tok.alts) && tok.alts.length > 0 ? tok.alts : [tok.compact];
      let matched = false;
      for (let j = 0; j < alts.length; j++) {
        if (blob.compact.includes(alts[j])) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
  }
  return true;
}

const INDEX_CACHE = new WeakMap();
const UNIV_MAP_CACHE = new WeakMap();

/**
 * 대학 배열 -> Map(id -> univ) 캐시 (P2-07 검색 시 매 키입력 Map 재생성 방지)
 */
export function getOrBuildUnivMap(universities) {
  if (!Array.isArray(universities)) return new Map();
  const cached = UNIV_MAP_CACHE.get(universities);
  if (cached && cached.length === universities.length) {
    return cached.map;
  }
  const map = new Map();
  for (let i = 0; i < universities.length; i++) {
    const u = universities[i];
    if (u && u.id) map.set(u.id, u);
  }
  UNIV_MAP_CACHE.set(universities, { length: universities.length, map });
  return map;
}

/**
 * 행 배열에 대한 사전 정규화 검색 인덱스 생성·캐싱 (32,812행 고속 검색용)
 */
export function getOrBuildRowSearchIndex(rows) {
  if (!Array.isArray(rows)) return [];
  const cached = INDEX_CACHE.get(rows);
  if (cached && cached.length === rows.length) {
    return cached.entries;
  }
  const entries = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const raw = `${row.univName || ""} ${row.campus || ""} ${row.dept || ""} ${row.college || ""} ${row.region || ""} ${row.admissionName || ""} ${row.group || ""}`;
    entries[i] = expandTargetSearchBlob(raw, row.univId);
  }
  INDEX_CACHE.set(rows, { length: rows.length, entries });
  return entries;
}

/**
 * 검색어 일치 단락 강조 (안전 HTML 이스케이프 후 <mark class="search-hit"> 적용)
 */
export function highlightSearchMatches(text, query) {
  const src = String(text ?? "");
  const rawTokens = normalizeTextForSearch(query)
    .split(/\s+/)
    .map((t) => t.replace(/대학교/g, "대"))
    .filter((t) => t.length > 0 && !/^[ㄱ-ㅎ]+$/.test(t));

  if (rawTokens.length === 0 || !src) return escapeHtml(src);

  const uniqueTokens = Array.from(new Set(rawTokens)).sort((a, b) => b.length - a.length);
  const escapedParts = uniqueTokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escapedParts.join("|")})`, "gi");

  let result = "";
  let lastIndex = 0;
  let match;
  while ((match = re.exec(src)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(src.slice(lastIndex, match.index));
    }
    result += `<mark class="search-hit">${escapeHtml(match[0])}</mark>`;
    lastIndex = re.lastIndex;
    if (match[0].length === 0) break;
  }
  if (lastIndex < src.length) {
    result += escapeHtml(src.slice(lastIndex));
  }
  return result;
}

/**
 * 공식 지원자격 정보 판별 (P1-04 / 벤치마크24 P0)
 * - 공식 지원자격 필드(row.officialEligibility)가 연결된 경우에만 status: "required" / 검증 근거 반환.
 * - 공식 지원자격이 없는 전형에 '일반'을 자동 할당하지 않고,
 *   status: "unknown"('지원자격 미확인 · 요강 확인')으로 명확히 표시한다.
 */
export function getEligibilityInfo(rowOrName) {
  const isObj = rowOrName && typeof rowOrName === "object";
  const off = isObj ? rowOrName.officialEligibility : null;
  const admissionName = String(isObj ? rowOrName.admissionName || "" : rowOrName || "");

  if (off && off.verified === true) {
    const isRec = /추천/.test(off.category || off.label || "");
    return {
      status: "required",
      verified: true,
      requiresRecommendation: isRec,
      filterKey: isRec ? "recommended_required" : "verified_required",
      category: off.category || "공식 지원자격 확인됨",
      shortBadge: off.category || "지원자격 요건 확인됨",
      label: off.label || off.category || "공식 지원자격 확인됨",
      summary: off.summary || "대학 공식 모집요강에 명시된 필수 지원자격이 있습니다.",
      source: off.source || "",
      sourceUrl: off.sourceUrl || "",
      sourceLocator: off.sourceLocator || "",
      tone: "required",
    };
  }

  if (/(지역인재|지역균형인재|지역기회)/.test(admissionName)) {
    return {
      status: "unknown",
      verified: false,
      requiresRecommendation: false,
      filterKey: "regional",
      category: "지역인재 표기 · 요강 확인",
      shortBadge: "지역인재 · 요강 확인",
      label: "지원자격 미확인 · 요강 확인 (지역인재 표기)",
      summary: "전형명에 지역인재가 표기되어 있습니다. 해당 권역 고교 이수·재학 기간 등 세부 자격은 대학 모집요강을 확인하세요.",
      source: "",
      sourceUrl: "",
      sourceLocator: "",
      tone: "unknown",
    };
  }

  if (/(농어촌|기초생활|기회균형|차상위|사회배려|고른기회|특성화|만학도|성인학습자|재직자|장애인|특수교육|보훈|국가유공|서해5도|출가자)/.test(admissionName)) {
    return {
      status: "unknown",
      verified: false,
      requiresRecommendation: false,
      filterKey: "special",
      category: "특별·기회균형 표기 · 요강 확인",
      shortBadge: "특별·기회균형 · 요강 확인",
      label: "지원자격 미확인 · 요강 확인 (특별·기회균형 표기)",
      summary: "특별·기회균형 성격의 전형명입니다. 구체적 지원 대상·증빙 서류는 대학 모집요강을 확인하세요.",
      source: "",
      sourceUrl: "",
      sourceLocator: "",
      tone: "unknown",
    };
  }

  if (/(추천|학교장|고교장|지역균형)/.test(admissionName)) {
    return {
      status: "unknown",
      verified: false,
      requiresRecommendation: null,
      filterKey: "recommendation_unverified",
      category: "추천 여부 요강 확인",
      shortBadge: "추천 여부 요강 확인",
      label: "지원자격 미확인 · 요강 확인 (학교장 추천 여부 확인 필요)",
      summary: "전형명에 추천·지역균형 성격이 포함되어 있습니다. 소속 고교장 추천 필요 여부·추천 인원 제한·졸업연도 조건을 대학 모집요강에서 확인하세요.",
      source: "",
      sourceUrl: "",
      sourceLocator: "",
      tone: "unknown",
    };
  }

  return {
    status: "unknown",
    verified: false,
    requiresRecommendation: null,
    filterKey: "unverified",
    category: "지원자격 미확인 · 요강 확인",
    shortBadge: "지원자격 미확인 · 요강 확인",
    label: "지원자격 미확인 · 요강 확인",
    summary: "이 전형의 공식 지원자격(졸업연도·고교유형·추천·최저·응시과목 등)이 앱에 연결되지 않았습니다. 임의로 일반 지원 가능으로 가정하지 말고 대학 모집요강을 확인하세요.",
    source: "",
    sourceUrl: "",
    sourceLocator: "",
    tone: "unknown",
  };
}

/**
 * 전형 지원자격 단축 라벨 반환 (P1-04: 근거 없는 '일반' 자동 할당 금지!)
 */
export function inferEligibilityType(rowOrName = "") {
  return getEligibilityInfo(rowOrName).shortBadge;
}

/**
 * 고급 필터 조건 검사 (학년도, 캠퍼스, 지원자격, 지표유형, 단위, 모집인원/표본 상태 — P2-07)
 */
export function matchesAdvancedFilters(row, filters = {}, univMap = null) {
  if (!filters || typeof filters !== "object") return true;

  if (filters.campus && filters.campus !== "전체") {
    const u = univMap?.get?.(row.univId);
    const campusStr = row.campus || u?.campus || "미표기";
    if (filters.campus === "본교" && campusStr !== "본교") return false;
    if (filters.campus === "분교·제2캠퍼스" && (campusStr === "본교" || campusStr === "미표기")) return false;
  }

  if (filters.eligibility && filters.eligibility !== "전체") {
    const elInfo = getEligibilityInfo(row);
    if (filters.eligibility === "recommended_required") {
      if (!elInfo.verified || !elInfo.requiresRecommendation) return false;
    } else if (filters.eligibility === "recommendation_unverified") {
      if (elInfo.filterKey !== "recommendation_unverified" && !elInfo.requiresRecommendation) return false;
    } else if (filters.eligibility === "regional" || filters.eligibility === "지역인재") {
      if (elInfo.filterKey !== "regional") return false;
    } else if (filters.eligibility === "special" || filters.eligibility === "특별·기회균형") {
      if (elInfo.filterKey !== "special") return false;
    } else if (filters.eligibility === "unverified") {
      if (elInfo.verified) return false;
    }
  }

  if (filters.statKind && filters.statKind !== "전체") {
    const metrics = Array.isArray(row.metrics) ? row.metrics : [];
    if (filters.statKind === "empty") {
      if (metrics.length > 0) return false;
    } else if (filters.statKind === "p75_p80") {
      if (!metrics.some((m) => m.statKind === "p75" || m.statKind === "p80")) return false;
    } else {
      if (!metrics.some((m) => m.statKind === filters.statKind)) return false;
    }
  }

  if (filters.unit && filters.unit !== "전체") {
    const metrics = Array.isArray(row.metrics) ? row.metrics : [];
    if (!metrics.some((m) => m.unit === filters.unit)) return false;
  }

  if (filters.sampleStatus && filters.sampleStatus !== "전체") {
    const q = row.quota;
    if (filters.sampleStatus === "small") {
      if (!(typeof q === "number" && q >= 1 && q <= 3)) return false;
    } else if (filters.sampleStatus === "medium_plus") {
      if (!(typeof q === "number" && q >= 10)) return false;
    } else if (filters.sampleStatus === "unknown") {
      if (typeof q === "number") return false;
    }
  }

  return true;
}
