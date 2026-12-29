/**
 * 2027학년도 공식 전형 요건(F01) 정형 필드명·값 한국어 변환 사전
 *
 * - 화면에 영어 필드명(trackId, row.id, englishGradeMax 등)이나 개발자 내부 ID가
 *   단 1건도 노출되지 않도록 모든 정형 키와 열거값을 쉬운 한국어로 변환한다.
 * - 숫자·성취도(A~E)·공식 수식·원문 한국어 문자열은 왜곡하지 않고 그대로 보존한다.
 */

export const HIDDEN_INTERNAL_KEYS = new Set([
  "sourceId",
  "snapshot",
  "locator",
]);

export const EXACT_FIELD_LABELS_KO = Object.freeze({
  // 지원자격 · 학력 · 고교 유형
  education: "학력 기준",
  domesticHighSchool: "국내 고교",
  foreignHighSchool: "해외 고교",
  foreignHighSchoolAllowed: "해외고 지원 가능",
  allowForeignHighSchool: "해외고 지원 가능",
  GED: "검정고시",
  GEDAllowed: "검정고시 지원 가능",
  allowGED: "검정고시 지원 가능",
  eligibleSchoolTypes: "지원 가능 고교 유형",
  excludedSchoolTypes: "제외 고교 유형",
  highSchoolRegions: "지원 가능 고교 지역",
  allHighSchoolYearsInRegion: "고교 전 과정 해당 지역 이수",
  highSchoolFullCourse: "고교 전 과정 이수",
  qualificationOptions: "지원자격 유형",
  eligibility: "지원자격",
  allowed: "허용 여부",
  excluded: "제외 대상",
  required: "필수 여부",
  registrationDepositRequired: "예치금 납부 필요",
  extraIfDomesticEnrollment: "국내 재학 시 추가 조건",

  // 학교장 추천
  principalRecommendationRequired: "학교장 추천 필수",
  schoolHeadRecommendationRequired: "학교장 추천 필수",
  maxPerSchool: "고교별 최대 추천 인원",
  maximumPerHighSchool: "고교별 최대 추천 인원",
  perSchoolLimit: "고교별 추천 제한",
  capPerSchool: "고교별 추천 상한",
  limitType: "추천 인원 제한 방식",
  submittedBy: "제출 주체",
  procedure: "진행 절차",

  // 전형방법 · 배점 · 비율 · 동점자
  stages: "전형 단계",
  stage: "단계",
  name: "항목명",
  title: "항목",
  multiple: "선발 배수",
  weightsPct: "반영비율",
  effectiveWeightsPct: "실질 반영비율",
  evaluationAreaWeightsPct: "평가영역 반영비율",
  points: "배점",
  maxPoints: "만점",
  pointsMax: "최고점",
  minPoints: "최저점",
  pointsMin: "최저점",
  basePoints: "기본점수",
  effectivePoints: "실질 반영점수",
  nominalTotalPoints: "명목 총점",
  total: "합계",
  base: "기본 기준",
  formula: "산출 방식",
  totalFormula: "총점 산출 방식",
  ordinaryFormula: "일반 산출 방식",
  rounding: "소수점 처리",
  tieBreak: "동점자 처리 기준",
  tieBreakOrder: "동점자 처리 순서",
  tieOrder: "동점자 처리 순서",
  interview: "면접",
  interviewRequired: "면접 필수",
  practicalExam: "실기",
  practicalRequired: "실기 필수",
  schoolRecord: "학생부",
  attendance: "출결",
  documents: "제출서류",
  unexcusedOnly: "미인정 결석만 반영",
  multiplier: "배율",
  rankGradePoints: "등급별 배점",
  gradePoints1To9: "1~9등급 배점",
  rankGrades1To9Points: "1~9등급 배점",
  achievementPoints: "성취도별 배점",

  // 수능최저 · 필수응시 · 탐구 · 영어 · 한국사
  csat: "수능",
  csatRequired: "수능 필수 응시",
  CSATRequired: "수능 필수 응시",
  minAreasSatForCsatMinimum: "수능최저 최소 응시 영역 수",
  maxGradeSum: "최대 등급 합",
  gradeSumMax: "최대 등급 합",
  englishGradeMax: "영어 최대 등급",
  englishMaxGrade: "영어 최대 등급",
  englishRequired: "영어 필수",
  koreanHistoryRequired: "한국사 필수 응시",
  koreanHistoryMaxGrade: "한국사 최대 등급",
  koreanHistoryNotCounted: "한국사 등급 합 미반영",
  domains: "반영 영역",
  areas: "반영 영역",
  requiredAreas: "필수 응시 영역",
  scoringAreas: "점수 반영 영역",
  chooseCount: "선택 영역 수",
  oneOf: "택1 영역",
  mathChooseOne: "수학 선택과목",
  inquiryCount: "탐구 반영 과목 수",
  inquiryCountApplied: "탐구 반영 과목 수",
  inquiryScoredCount: "탐구 성적 반영 과목 수",
  inquiryChoiceAreas: "탐구 선택 영역",
  inquiryAreas: "탐구 영역",
  inquiryOptions: "탐구 선택 조건",
  inquiryAggregation: "탐구 반영 방식",

  // 모집인원 · 캠퍼스
  count: "이 전형 모집인원",
  countBasis: "인원 산정 기준",
  countIsMaximum: "모집 상한 기준",
  admissionQuota: "학과 전체 입학정원",
  guideBaselineCount: "최초 요강 기준 인원",
  scope: "모집 범위",
  category: "계열·구분",
  groups: "모집군",
  seriesPool: "계열 통합 모집",
  sharedPool: "통합 모집단위",
  officialCampus: "모집 캠퍼스",
  admissionsCampus: "모집 캠퍼스",
  officialAdmissionCampus: "모집 캠퍼스",
  instructionCampus: "수업 캠퍼스",
  admissionCampusBasis: "모집 캠퍼스 기준",
  campusIdBasis: "캠퍼스 기준 안내",

  // 반영교과 · 진로선택 · 학기
  subjects: "반영 과목",
  subjectGroups: "반영 교과군",
  courses: "반영 교과목",
  courseScope: "반영 과목 범위",
  courseUnitsWeighted: "이수단위 가중 반영",
  creditsWeighted: "이수단위 가중 반영",
  creditWeighted: "이수단위 가중 반영",
  minimumCredits: "최소 이수단위",
  minCredits: "최소 이수단위",
  bestCount: "잘 본 과목 반영 수",
  topOverall: "잘 본 과목 반영 수",
  noYearWeighting: "학년별 비중 없음",
  noYearWeights: "학년별 비중 없음",
  rankedCoursesOnly: "석차등급 산출 과목만 반영",
  careerAchievementUsed: "진로선택 성취도 반영",
  careerElectives: "진로선택과목",
  careerElectiveCount: "진로선택 반영 과목 수",
  careerElectiveBonus: "진로선택 가산점",
  termRange: "반영 학기 범위",
  gradesThrough: "반영 학년·학기",
  through: "반영 학기",
  years: "반영 연도",

  // 학교폭력 · 감점 · 가산점
  schoolViolence: "학교폭력 조치 반영",
  schoolViolenceDeductionsByMeasure: "학교폭력 호수별 감점",
  violenceDeductionsByMeasure: "학교폭력 호수별 감점",
  schoolViolenceDisqualifiedMeasures: "학교폭력 지원불가(부적격) 호수",
  schoolViolenceDeductPoints: "학교폭력 감점",
  schoolViolenceSanctions: "학교폭력 조치 기준",
  deduct: "감점",
  disqualify: "부적격(지원불가)",
  appliedAt: "적용 시점",
  stack: "중복 적용",

  // 구간 · 수치 · 일정 · 공통
  min: "최소",
  max: "최대",
  minMean: "최소 평균",
  maxMean: "최대 평균",
  minInclusive: "최소(이상)",
  maxExclusive: "최대(미만)",
  lo: "하한",
  hi: "상한",
  top: "상위",
  grade: "등급",
  through: "까지",
  until: "까지",
  start: "시작",
  end: "종료",
  event: "일정",
  events: "일정 목록",
  baseDate: "기준일",
  onlineFrom: "온라인 시작",
  type: "유형",
  kind: "구분",
  route: "지원 경로",
  basis: "기준",
  evidence: "근거 자료",
  note: "비고",
  notes: "참고 사항",
  firstRoundAmendment: "1차 정정 사항",
  firstRoundAnnouncementGuideOriginal: "최초 공고 요강 기준",
});

export const ENUM_VALUES_KO = Object.freeze({
  "Asia/Seoul": "한국 시간",
  unlimited: "제한 없음",
  unknown: "미확인",
  unverified: "미확인",
  grade_sum: "등급 합",
  mean_of_six_converted_grades: "6개 환산등급 평균",
  best: "우수 과목 기준",
  sum: "합계",
  average: "평균",
  minimum_domain_grade: "영역 최소 등급",
  mean_truncated_to_integer: "평균(소수점 버림)",
  average_truncated: "평균(소수점 버림)",
  both: "모두 반영",
  one_of: "택1",
  not_published_in_guide: "모집요강 미공개",
  Pass: "이수(합격)",
});

// 의미 없는 영어 연결어 (한국어 조합 시 생략)
const STOP_WORDS = new Set([
  "of", "the", "to", "in", "at", "on", "for", "by", "with", "as",
  "is", "be", "an", "this", "which", "that", "does", "do", "who",
  "where", "when", "if", "and", "or", "per", "from", "into", "than",
  "but", "has", "may", "can", "while", "among", "during", "across",
  "within", "throughout", "upon", "about",
]);

// F01_batch222 전체 1,327개 영어 키 토큰 한국어 매핑 사전
const WORD_LABELS_KO = Object.freeze({
  // A
  a: "A", ab: "A·B", abc: "A·B·C", abcde: "A~E", above: "이상",
  absence: "결석", absences: "결석", absent: "결시", absolute: "절대",
  abstract: "요약", academic: "학업", academics: "교과", accept: "인정",
  acceptable: "인정", acceptance: "합격", accepted: "인정", accompanist: "반주자",
  accreditation: "인가", accumulate: "누적", ach: "성취도", achievement: "성취도",
  achievements: "성취도", act: "법령", action: "조치", actions: "조치",
  activities: "활동", activity: "활동", acts: "행위", actual: "실제",
  add: "추가", added: "추가", addition: "가산", additional: "추가",
  additive: "합산", address: "주소", adjusted: "조정", adjustment: "조정",
  adjustments: "조정", admin: "행정", administrative: "행정", admission: "입학",
  admissions: "입학", admit: "선발", admits: "선발", admitted: "합격",
  adult: "성인", advance: "사전", advanced: "심화", advancement: "진급",
  advances: "진출", advertised: "공고", after: "이후", age: "연령",
  aggregate: "합산", aggregation: "반영방식", alignment: "연계", all: "전체",
  allocation: "배정", allocations: "배정", allow: "허용", allowed: "허용",
  alone: "단독", already: "기", also: "함께", alternate: "예비",
  alternates: "예비", alternative: "대체", alternatives: "대체", alto: "알토",
  always: "항상", amendment: "정정", announcement: "발표", announcements: "발표",
  annual: "연간", another: "별도", answer: "응답", any: "임의",
  ap: "AP", apart: "별도", apostille: "아포스티유", appear: "표기",
  applicable: "적용", applicant: "지원자", applicants: "지원자", application: "원서접수",
  applications: "지원", applied: "적용", applies: "적용", apply: "적용",
  applying: "지원", approx: "약", approved: "승인", aptitude: "적성",
  area: "영역", areas: "영역", arrival: "도착", art: "미술",
  arts: "예체능", ascending: "오름차순", asserted: "명시", assessed: "평가",
  assessment: "평가", assign: "배정", assigned: "배정", assignment: "배정",
  ato: "A~", attachment: "첨부", attend: "응시", attendance: "출결",
  attended: "이수", attempts: "횟수", audio: "음성", authority: "기관",
  automatic: "자동", automatically: "자동", available: "가능", average: "평균",
  averaged: "평균", aviation: "항공", award: "수상", awards: "수상",

  // B
  b: "B", backgrounds: "배경", band: "구간", bands: "구간",
  baptism: "세례", bars: "제한", base: "기본", based: "기준",
  baseline: "기준선", basic: "기본", basis: "기준", bassoon: "바순",
  beauty: "미용", before: "이전", below: "미만", beneficiary: "수급자",
  benefit: "혜택", benefits: "혜택", best: "우수", better: "상위",
  bible: "성경", bins: "구간", biology: "생명과학", birth: "출생",
  birthday: "생년월일", birthdate: "생년월일", blind: "블라인드", bonus: "가산점",
  bonuses: "가산점", boost: "가산", both: "모두", bottoms: "하위",
  boundaries: "경계", boundary: "경계", bounds: "범위", brackets: "구간",
  branch: "계열", branches: "계열", break: "처리", breaker: "기준",
  breakers: "기준", bring: "지참", browser: "브라우저", browsers: "브라우저",
  bu: "부", building: "건물", bullet: "항목", business: "경영",

  // C
  c: "C", calculable: "산출가능", calculate: "산출", calculated: "산출",
  calculation: "산출", calculus: "미적분", calendar: "일정", call: "발표",
  calls: "발표", campus: "캠퍼스", candidate: "지원자", candidates: "지원자",
  cannot: "불가", cap: "상한", capacity: "정원", capital: "수도권",
  care: "돌봄", career: "진로", carryover: "이월", case: "경우",
  cases: "경우", categories: "구분", category: "구분", caution: "유의",
  caveat: "유의", caveats: "유의", ceiling: "상한", ceilings: "상한",
  cello: "첼로", certificate: "증명서", certificates: "증명서", certification: "인증",
  certified: "공인", change: "변경", changed: "변경", check: "확인",
  child: "자녀", children: "자녀", chinese: "한문", choice: "선택",
  choices: "선택", choose: "선택", chosen: "선택", chungcheong: "충청",
  church: "교회", cities: "시", citizen: "국민", citizens: "국민",
  claimed: "신고", clamp: "제한", clarinet: "클라리넷", class: "수업",
  classes: "교과", classical: "한문", classification: "분류", classified: "분류",
  classify: "분류", clause: "조항", clocks: "시각", closes: "마감",
  code: "코드", coefficient: "계수", cohabitate: "동거", cohabitation: "동거",
  cohort: "집단", cohorts: "집단", college: "단과대", colour: "색채",
  columns: "열", combination: "조합", combinations: "조합", combine: "합산",
  combined: "합산", commitment: "서약", committee: "위원회", common: "공통",
  community: "공동체", company: "기업", comparative: "비교", comparison: "비교",
  competence: "역량", competencies: "역량", complete: "완료", completed: "이수",
  completion: "이수", component: "요소", components: "요소", composite: "종합",
  comprehensive: "종합", compulsory: "필수", computable: "산출가능", condition: "조건",
  conditional: "조건부", conditions: "조건", confirmation: "확인", confirmed: "확인",
  consecutive: "연속", consent: "동의", consenting: "동의", consular: "영사확인",
  consult: "문의", consultation: "상담", content: "내용", continue: "유지",
  continuous: "연속", continuously: "연속", contrabass: "콘트라베이스", contract: "계약",
  conversion: "환산", converted: "환산", coordination: "조정", core: "핵심",
  correspondence: "통신", corresponding: "해당", costume: "의상", count: "수",
  counted: "반영", counties: "군", counting: "산정", counts: "수",
  course: "교과목", courses: "교과목", coursework: "이수과목", cover: "포함",
  coverage: "범위", covered: "포함", creative: "창의적체험", credential: "자격증",
  credentials: "자격", credit: "이수단위", credits: "이수단위", criteria: "기준",
  criterion: "기준", cross: "교차", csat: "수능", cumulative: "누적",
  current: "현재", currently: "현재", curricular: "교과", curriculum: "교육과정",
  cutoff: "기준", cutoffs: "기준",

  // D
  d: "D", daejeon: "대전", daily: "일별", dan: "단", data: "자료",
  date: "일자", dates: "일정", day: "일", days: "일", deadline: "마감",
  death: "사망", december: "12월", decided: "결정", decimal: "소수점",
  decimals: "소수점", decision: "판정", declaration: "신고", declined: "포기",
  decor: "장식", dedicated: "전용", deduct: "감점", deduction: "감점",
  deductions: "감점", deemed: "인정", default: "기본", defector: "북한이탈주민",
  definition: "정의", degree: "학위", deletion: "삭제", denominator: "분모",
  department: "학과", departments: "학과", departures: "조퇴", deposit: "예치금",
  dept: "학과", deregistration: "등록포기", derived: "산출", descending: "내림차순",
  design: "디자인", designated: "지정", designation: "지정", detail: "세부",
  details: "세부", different: "상이", digits: "자리", direct: "직접",
  disability: "장애", disallow: "불허", disallowed: "불허", discipline: "징계",
  disciplines: "계열", disclosure: "공개", discretion: "재량", disposition: "처분",
  disqualification: "부적격", disqualified: "부적격", disqualifies: "부적격", disqualify: "부적격",
  disqualifying: "부적격", distinct: "서로다른", distribution: "분포", district: "구",
  districts: "지역", divider: "분모", division: "구분", divisor: "나누는수",
  divorce: "이혼", docs: "서류", doctor: "의사", document: "서류",
  documented: "증빙", documents: "서류", domain: "영역", domains: "영역",
  domestic: "국내", dong: "동", down: "이하", dress: "복장",
  dropped: "제외", dual: "이중", due: "마감", duplicate: "중복",
  duration: "기간", duty: "의무", dvs: "분산",

  // E
  e: "E", each: "각", earlier: "이전", earliest: "최초", early: "조기",
  earned: "취득", education: "학력", effective: "실질", either: "중하나",
  elective: "선택과목", electives: "선택과목", elements: "요소", eligibility: "지원자격",
  eligible: "지원가능", else: "그외", employed: "재직", employee: "재직자",
  employer: "고용주", employment: "취업", empty: "미기재", end: "종료",
  english: "영어", enough: "충분", enrolled: "재학", enrollee: "등록자",
  enrollment: "재학", enter: "입학", entered: "입학", entering: "입학",
  entire: "전체", entrance: "입학", entrants: "입학자", entry: "지원",
  equal: "동일", equals: "동일", equivalency: "동등학력", equivalent: "동등",
  equivalents: "동등", essay: "논술", ethics: "윤리", etude: "에튀드",
  eup: "읍", evaluated: "평가", evaluation: "평가", evaluators: "평가위원",
  even: "포함", evening: "야간", event: "일정", events: "일정",
  evidence: "근거", exact: "정확", exam: "고사", examiner: "심사위원",
  examiners: "심사위원", example: "예시", exceed: "초과", exceeded: "초과",
  except: "제외", exception: "예외", exceptions: "예외", exclude: "제외",
  excluded: "제외", excludes: "제외", exclusion: "제외", exclusions: "제외",
  exclusive: "미만", exempt: "면제", exists: "존재", exit: "퇴실",
  expected: "예정", experience: "경력", experiential: "체험", experiment: "실험",
  expunged: "삭제", extension: "연장", extra: "추가", extracurricular: "비교과",

  // F
  f: "F", factor: "계수", factors: "요소", fail: "불합격",
  fails: "불합격", failure: "불합격", fallback: "대체기준", family: "가족",
  favor: "우선", feb: "2월", february: "2월", female: "여성",
  fewer: "미만", field: "분야", fields: "분야", fill: "충원",
  final: "최종", financial: "재정", first: "1차", fit: "적합",
  five: "5", fixed: "고정", flexibility: "유연", floor: "하한",
  flute: "플루트", focus: "중점", footnote: "각주", foreign: "해외",
  form: "양식", format: "형식", formerly: "구", forms: "양식",
  formula: "산식", foul: "파울", four: "4", fourth: "4차",
  fraction: "비율", fractions: "비율", full: "전체",

  // G
  gangwon: "강원", gap: "차이", gate: "기준", ge: "이상",
  ged: "검정고시", gender: "성별", general: "일반", generated: "생성",
  geo: "지리", geometry: "기하", gpa: "내신", grade: "등급",
  graded: "석차등급", grades: "등급", grading: "성적산출", graduate: "졸업자",
  graduated: "졸업", graduates: "졸업자", graduating: "졸업예정", graduation: "졸업",
  grandfathered: "경과조치", greater: "초과", grid: "표", group: "군",
  grouped: "통합", grouping: "분류", groups: "군", guarantee: "보장",
  guardian: "보호자", guidance: "안내", guide: "요강", gunwi: "군위",

  // H
  han: "한문", hanja: "한문", hard: "엄격", head: "학교장",
  health: "보건", hi: "상한", high: "고교", higher: "상위",
  highest: "최고", historical: "과거", history: "한국사", hold: "보류",
  horn: "호른", hospital: "병원", hosu: "호수", hours: "시간",
  household: "가구", hs: "고교",

  // I
  i: "Ⅰ", iand: "Ⅰ·", ib: "IB", id: "구분", ignore: "미반영",
  ii: "Ⅱ", illness: "질병", improved: "향상", improvement: "향상",
  improvements: "향상", imputed: "대체", incident: "사안", incidents: "사안",
  include: "포함", included: "포함", includes: "포함", including: "포함",
  inclusive: "이상", income: "소득", incompatible: "불가", increase: "증가",
  independent: "별도", indicators: "지표", individual: "개별", individually: "개별",
  industrial: "산업", industry: "산업", ineligible: "지원불가", initial: "최초",
  inputs: "입력", inquiry: "탐구", inside: "내부", instead: "대신",
  institution: "기관", institutional: "기관", instruction: "수업", instrument: "악기",
  instruments: "악기", insufficient: "부족", insurance: "보험", insured: "가입",
  intake: "모집", integer: "정수", integrated: "통합", intent: "의사",
  intercept: "절편", interest: "관심", interior: "내부", intermediate: "중간",
  internal: "내부", international: "국제", interval: "구간", interview: "면접",
  interviewer: "면접관", interviewers: "면접관", introduction: "소개", islands: "도서",
  issue: "발급", issued: "발급", issuer: "발급기관", issuers: "발급기관",
  item: "항목", items: "항목",

  // J
  job: "직업", jobs: "직업", judgement: "판정", judges: "심사위원",
  junior: "전문대", just: "단독",

  // K
  key: "핵심", kind: "유형", knowledge: "지식", korea: "국내",
  korean: "국어", kst: "한국시간",

  // L
  label: "표기", labels: "표기", language: "언어", last: "최종",
  late: "지각", lateness: "지각", later: "이후", latest: "최종",
  law: "법령", least: "최소", leave: "조퇴", leaver: "이수자",
  legacy: "기존", legal: "법정", legalization: "공증", legally: "법령상",
  less: "미만", letter: "추천서", level: "수준", levels: "수준",
  licensed: "인가", licensure: "면허", limit: "제한", limitation: "제한",
  limited: "제한", limits: "제한", list: "목록", listed: "명시",
  live: "거주", lived: "거주", living: "거주", lo: "하한",
  locational: "지역", location: "장소", locations: "장소", locator: "위치",
  lookup: "환산표", low: "하위", lower: "하위", lowest: "최저",

  // M
  m: "M", main: "주요", maintain: "유지", maintenance: "유지",
  major: "모집단위", majors: "모집단위", makeup: "화장", male: "남성",
  mandate: "필수", mandated: "필수", mandatory: "필수", manual: "별도",
  map: "환산표", mapped: "환산", mapping: "환산표", march: "3월",
  mark: "표기", markers: "표기", marks: "점수", match: "일치",
  materials: "준비물", math: "수학", mathematics: "수학", matrix: "표",
  max: "최대", maxima: "최대", maximum: "최대", mean: "평균",
  means: "평균", measure: "조치호수", measures: "조치호수", medical: "의학",
  medicine: "의학", meeting: "심의", member: "구성원", memorized: "암보",
  met: "충족", method: "방식", methods: "방식", metric: "지표",
  metrics: "지표", metro: "수도권", middle: "중학교", midrank: "중간석차",
  midway: "중도", military: "군", min: "최소", minimum: "최소",
  minimums: "최소", minutes: "분", miss: "결시", missed: "미이수",
  missing: "미기재", missionary: "선교사", mix: "혼합", mixed: "혼합",
  mode: "방식", month: "월", months: "개월", moral: "인성",
  more: "이상", most: "최대", ms: "중학교", multiple: "배수",
  multiplier: "배율", multipliers: "배율", multiply: "곱셈", music: "음악",
  must: "필수", mutually: "상호", myeon: "면",

  // N
  n: "N", name: "명칭", named: "지정", names: "명칭", narrative: "서술",
  national: "전국", nationality: "국적", nationwide: "전국", near: "인근",
  need: "필요", negative: "감점", nine: "9", no: "없음",
  nominal: "명목", nomination: "추천", non: "비", nonconsent: "비동의",
  none: "없음", nonstandard: "비정규", normalized: "표준화", normally: "통상",
  north: "북한", not: "미", notarized: "공증", note: "비고",
  notes: "비고", notice: "안내", notification: "통지", null: "없음",
  num: "수", number: "수", numerator: "분자", numeric: "수치",
  nursing: "간호",

  // O
  oboe: "오보에", offer: "제공", office: "입학처", official: "공식",
  old: "이전", omit: "제외", omitted: "제외", once: "1회",
  one: "1", ones: "항목", online: "온라인", only: "한정",
  operating: "운영", opportunity: "기회균형", optional: "선택", options: "선택",
  oral: "구술", order: "순서", ordered: "순서", ordering: "순서",
  orders: "순서", ordinal: "서수", ordinary: "일반", original: "원본",
  originals: "원본", other: "기타", otherwise: "그외", out: "제외",
  outside: "외부", over: "초과", overall: "전체", overlap: "중복",
  overlapping: "중복", override: "예외적용", overseas: "해외", own: "자체",

  // P
  p: "P", page: "쪽", pages: "쪽", panelists: "위원", paper: "서류",
  parallel: "병행", parent: "부모", parents: "부모", part: "일부",
  partial: "일부", participating: "참여", parts: "영역", pass: "합격",
  passers: "합격자", passion: "열정", past: "이전", pastor: "목회자",
  path: "전형", paths: "전형", pathways: "경로", pct: "비율(%)",
  pdf: "원문 문서", penalty: "감점", people: "인원", percent: "비율(%)",
  percentile: "백분위", percentiles: "백분위", percussion: "타악기", performance: "실기",
  period: "기간", periods: "기간", permission: "허가", permitted: "허용",
  person: "인원", personal: "개인", personality: "인성", phone: "전화",
  physical: "체육", pick: "선택", piece: "곡", place: "장소",
  places: "자리", planned: "예정", platform: "사이트", pledge: "서약",
  plus: "가산", point: "점수", points: "배점", policy: "기준",
  pool: "모집단위", pooled: "통합", poor: "미흡", portfolio: "포트폴리오",
  positive: "가산", possible: "가능", post: "우편", poverty: "저소득",
  practical: "실기", pre: "사전", precedence: "우선순위", precision: "자리수",
  precludes: "제외", prefer: "우선", preference: "우선", preferred: "우대",
  prep: "준비", preparation: "준비", prescribed: "지정", previous: "이전",
  previously: "이전", primary: "주요", principal: "학교장", printed: "인쇄",
  prior: "이전", priority: "우선순위", probability: "확률", procedure: "절차",
  professional: "전문", program: "과정", programs: "과정", prohibited: "금지",
  prompt: "제시문", proof: "증빙", props: "소품", province: "도",
  provision: "조항", proxy: "대체", publication: "발표", published: "공고",
  purpose: "목적",

  // Q
  qualification: "자격", qualify: "충족", qualifying: "자격", qualitative: "정성",
  qualitatively: "정성", quantitative: "정량", question: "문항", questions: "문항",
  quota: "모집인원", qualifier: "자격",

  // R
  racket: "라켓", random: "무작위", range: "범위", ranges: "범위",
  rank: "석차등급", ranked: "석차등급", ranking: "순위", ranks: "등급",
  rated: "평가", raters: "평가위원", rating: "평가", ratio: "비율",
  raw: "원점수", real: "실질", recipient: "수급자", reclassification: "재분류",
  reclassified: "재분류", recognition: "인정", recognize: "인정", recognized: "인정",
  recommend: "추천", recommendation: "추천", recommendations: "추천", recommender: "추천인",
  reconfirm: "재확인", record: "학생부", recorded: "기재", records: "학생부",
  recruitment: "모집", redistricting: "행정구역변경", reference: "참고", refill: "충원",
  reflectable: "반영가능", reflected: "반영", reflects: "반영", regardless: "무관",
  region: "지역", regional: "지역인재", regions: "지역", register: "등록",
  registered: "등록", registrant: "등록자", registration: "등록", regular: "정시",
  reject: "불허", related: "관련", relation: "관계", relative: "상대",
  relaxes: "완화", release: "발표", remain: "잔여", remaining: "잔여",
  removed: "삭제", repeat: "재수", replace: "대체", report: "성적표",
  require: "필수", required: "필수", requirement: "요건", requirements: "요건",
  requires: "필수", rescheduling: "일정변경", reside: "거주", resided: "거주",
  residence: "거주", residency: "거주", resident: "거주자", residents: "거주자",
  restricted: "제한", restriction: "제한", restrictions: "제한", result: "결과",
  resubmission: "재제출", retired: "퇴직", retirees: "퇴직자", review: "심사",
  reviewers: "평가위원", reviews: "심사", reweight: "재산정", role: "역할",
  rollover: "이월", room: "고사장", rooms: "고사장", round: "차수",
  rounded: "반올림", rounding: "소수점처리", route: "전형유형", routes: "전형유형",
  row: "행", rows: "행", rubric: "채점기준", rule: "기준",
  rules: "기준", rural: "농어촌",

  // S
  same: "동일", sanctions: "조치", sat: "응시", satisfied: "충족",
  saxophone: "색소폰", scale: "척도", scaled: "환산", schedule: "일정",
  schemes: "방식", school: "학교", schooling: "학업", schools: "학교",
  science: "과학", scientific: "과학", scope: "범위", scopes: "범위",
  scorable: "채점가능", score: "점수", scored: "반영", scores: "점수",
  scoring: "배점", screen: "선발", sd: "표준편차", sea: "해상",
  seafarer: "선원", seal: "직인", seat: "인원", seats: "인원",
  second: "2차", select: "선택", selectable: "선택가능", selected: "선택",
  selection: "선발", self: "자체", semester: "학기", semesters: "학기",
  separate: "별도", separately: "별도", series: "계열", service: "봉사",
  session: "회차", sessions: "회차", set: "지정", severe: "중대",
  severity: "수위", sex: "성별", share: "비율", shared: "공통",
  sheet: "악보", shoes: "신발", shorter: "단축", show: "표기",
  sick: "질병", since: "이후", single: "단일", sit: "응시",
  site: "장소", six: "6", small: "소수", snapshot: "기준시점",
  social: "사회", software: "소프트웨어", sojourn: "체류", sonata: "소나타",
  sort: "정렬", source: "출처", specialized: "특성화", specialization: "전공",
  specializations: "전공", special: "특별", specific: "특정", specified: "지정",
  split: "분할", sports: "체육", sportswear: "운동복", stack: "중복적용",
  stage: "단계", stages: "단계", standard: "표준", standardized: "표준화",
  start: "시작", starting: "시작", starts: "시작", state: "상태",
  stated: "명시", stations: "구간", statistics: "통계", status: "상태",
  stay: "체류", std: "표준점수", steps: "단계", still: "유지",
  stimuli: "제시물", stream: "계열", streams: "계열", student: "학생",
  students: "학생", studies: "교과", sub: "하위", subject: "과목",
  subjects: "과목", submission: "제출", submit: "제출", submitted: "제출",
  submitter: "제출자", substitute: "대체", substitution: "대체", substitutions: "대체",
  subtract: "감점", successive: "연속", suitability: "적합성", sum: "합계",
  summer: "여름", sums: "합계", supplies: "준비물", supply: "제공",
  support: "지원", supporting: "증빙", susi: "수시", swim: "수영",
  system: "체제",

  // T
  t: "T", table: "표", tables: "표", taekwondo: "태권도", take: "응시",
  taken: "이수", takes: "응시", talent: "재능", tardies: "지각",
  tardiness: "지각", tardy: "지각", target: "대상", targets: "대상",
  task: "과제", tasks: "과제", taught: "이수", teacher: "교사",
  teachers: "교사", team: "단체", telephone: "전화", ten: "10",
  tenor: "테너", term: "학기", terms: "학기", territory: "지역",
  test: "고사", text: "안내", three: "3", threshold: "기준",
  thresholds: "기준", through: "까지", ticket: "수험표", tie: "동점자",
  tied: "동점", tier: "구간", tiers: "구간", ties: "동점자",
  time: "시간", times: "횟수", timezone: "시간대", title: "항목",
  top: "상위", topic: "주제", topics: "주제", topik: "TOPIK",
  total: "총점", town: "읍면", track: "전형", tracks: "전형",
  training: "교육", transcribed: "기재", transcript: "성적증명서", transcripts: "성적증명서",
  transfer: "전학", translation: "번역", treated: "처리", treatment: "처리",
  trials: "횟수", triggers: "적용", trombone: "트롬본", trumpet: "트럼펫",
  truncate: "버림", truncation: "버림", tuition: "등록금", two: "2",
  type: "유형", types: "유형",

  // U
  u: "단위", unable: "불가", unaccredited: "비인가", unattended: "결시",
  uncapped: "상한없음", unchanged: "변동없음", uncomputable: "산출불가", unconditional: "무조건",
  unconfirmed: "미확인", unconvertible: "환산불가", under: "미만", underlying: "기본",
  unexcused: "미인정", unfilled: "미충원", uniform: "일괄", uninsured: "미가입",
  unit: "단위", units: "단위", university: "대학", unless: "제외시",
  unlimited: "제한없음", unqualified: "부적격", unranked: "석차미산출", unrated: "등급미산출",
  unreachable: "도달불가", unresolved: "미확정", unscorable: "채점불가", unsuccessful: "불합격",
  unsuitable: "부적합", unsupported: "미지원", until: "까지", unverified: "미확인",
  up: "이상", update: "갱신", upload: "업로드", upper: "상한",
  url: "주소", use: "사용", used: "사용", uses: "사용",
  using: "사용", usual: "일반",

  // V
  valid: "유효", values: "값", venue: "고사장", verification: "확인",
  verified: "확인", verify: "확인", version: "버전", veteran: "보훈",
  veterans: "보훈", video: "영상", viola: "비올라", violence: "학교폭력",
  violin: "바이올린", vocational: "특성화고", volunteer: "봉사", volunteering: "봉사",

  // W
  waiting: "대기", waitlist: "예비", web: "온라인", weight: "가중치",
  weighted: "가중", weighting: "가중", weights: "반영비율", welfare: "복지",
  west: "서해", whole: "전체", wide: "전체", win: "우선",
  window: "기간", windows: "기간", winter: "겨울", withdraw: "포기",
  without: "제외", wording: "문구", work: "근무", worsen: "하락",
  worsened: "하락", worst: "최저", written: "필답",

  // X, Y, Z
  x: "X", year: "학년도", years: "연도", yet: "미정",
  z: "Z", zero: "0점", zone: "권역",
});

// 한국 고교 성취도·공식 등급 기호 등 영어 필드명이 아닌 단독 기호
const PRESERVED_STANDALONE_SYMBOLS = new Set([
  "A", "B", "C", "D", "E", "F", "A+", "A0", "B+", "B0", "C+", "C0", "D+", "D0", "E+", "E0",
  "Ⅰ", "Ⅱ", "Ⅲ", "IT", "AI", "SW", "STEM", "TOPIK", "SAT", "IB", "AP", "ACT",
  "TOEFL", "TOEIC", "TEPS", "IELTS", "ERICA",
]);

function splitKeyTokens(rawKey) {
  const parts = String(rawKey || "").split(/[^A-Za-z0-9가-힣~·\-+]+/).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const matches = part.match(/[A-Z]+(?=[A-Z][a-z]|\d|$)|[A-Z]?[a-z]+|\d+|[가-힣]+|[~·\-+]+/g);
    if (matches) out.push(...matches);
  }
  return out;
}

/**
 * 영어 JSON 키(camelCase / snake_case 등)를 사람이 읽기 쉬운 한국어 라벨로 변환한다.
 */
export function translateFieldKeyToKorean(rawKey) {
  const k = String(rawKey || "").trim();
  if (!k) return "";
  if (!/[A-Za-z]/.test(k)) return k;
  if (EXACT_FIELD_LABELS_KO[k]) return EXACT_FIELD_LABELS_KO[k];
  if (PRESERVED_STANDALONE_SYMBOLS.has(k)) return k;

  // 복합 키에 정확 일치 소문자/변형 확인
  const tokens = splitKeyTokens(k);
  const koParts = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!/[A-Za-z]/.test(tok)) {
      koParts.push(tok);
      continue;
    }
    const low = tok.toLowerCase();
    // 2단어 조합 특수 처리
    const nextLow = i + 1 < tokens.length ? tokens[i + 1].toLowerCase() : "";
    if (low === "high" && nextLow === "school") {
      koParts.push("고교");
      i += 1;
      continue;
    }
    if (low === "school" && nextLow === "violence") {
      koParts.push("학교폭력");
      i += 1;
      continue;
    }
    if (low === "school" && nextLow === "record") {
      koParts.push("학생부");
      i += 1;
      continue;
    }
    if (low === "school" && nextLow === "head") {
      koParts.push("학교장");
      i += 1;
      continue;
    }
    if (low === "korean" && nextLow === "history") {
      koParts.push("한국사");
      i += 1;
      continue;
    }
    if (low === "tie" && nextLow === "break") {
      koParts.push("동점자처리");
      i += 1;
      continue;
    }
    if (low === "career" && (nextLow === "elective" || nextLow === "electives")) {
      koParts.push("진로선택");
      i += 1;
      continue;
    }
    if (low === "grade" && nextLow === "sum") {
      koParts.push("등급합");
      i += 1;
      continue;
    }
    if (low === "practical" && nextLow === "exam") {
      koParts.push("실기");
      i += 1;
      continue;
    }
    if (low === "no" && nextLow === "deduction") {
      koParts.push("감점없음");
      i += 1;
      continue;
    }
    if (STOP_WORDS.has(low)) continue;

    if (WORD_LABELS_KO[low]) {
      koParts.push(WORD_LABELS_KO[low]);
    } else if (PRESERVED_STANDALONE_SYMBOLS.has(tok.toUpperCase())) {
      koParts.push(tok.toUpperCase());
    } else {
      // 사전에 없는 미지의 영어 키라도 화면에 영어가 노출되지 않도록 안전 한국어 대체
      koParts.push("세부항목");
    }
  }

  // 연속 중복 단어 정리
  const deduped = [];
  for (const p of koParts) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== p) {
      deduped.push(p);
    }
  }
  return deduped.join(" ").trim() || "세부 기준";
}

/**
 * ISO 날짜/시각 및 영어 열거값을 읽기 쉬운 한국어 표현으로 변환
 */
export function translateDisplayValue(rawVal) {
  if (rawVal === null || rawVal === undefined) return "";
  if (typeof rawVal === "boolean") return rawVal ? "예" : "아니오";
  if (typeof rawVal === "number") return String(rawVal);

  let s = String(rawVal).trim();
  if (!s) return "";

  if (ENUM_VALUES_KO[s]) return ENUM_VALUES_KO[s];

  // ISO 일시: 2026-09-07T09:00 -> 2026.09.07 09:00
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(s)) {
    return s.replace(/-/g, ".").replace("T", " ").slice(0, 16);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s.replace(/-/g, ".");
  }

  // URL 원문은 손상되지 않도록 임시 치환 보호 후 영문 약어·스키마 용어 한국어화
  const savedUrls = [];
  s = s.replace(/https?:\/\/[^\s)>,]+/g, (u) => {
    const idx = savedUrls.length;
    savedUrls.push(u);
    return `\uE000URL${idx}\uE001`;
  });

  // 내부 캠퍼스 ID(u_209 등) 및 비고 문구 내 스키마 필드명 한글화
  s = s.replace(/,\s*앱\s*본교\s*u_[A-Za-z0-9_~-]+/g, " (본교 기준)");
  s = s.replace(/\bu_[0-9]{3}(?:~[a-z]+)?\b/g, "해당 캠퍼스");
  s = s.replace(/\bsharedPool\.id\b/g, "통합 모집단위");
  s = s.replace(/\bquota\.count\b/g, "모집인원 수");
  s = s.replace(/\bscoreAdjustments\b/g, "감점·가산점 항목");
  s = s.replace(/\brequiredExamSubjects\b/g, "필수응시과목·예외 항목");
  s = s.replace(/\breflectedSubjects\b/g, "반영교과·영역 항목");
  s = s.replace(/\bselectionMethod\b/g, "전형방법 항목");
  s = s.replace(/\bcsatMinimum\b/g, "수능최저학력기준 항목");
  s = s.replace(/\beligibility\b/g, "지원자격 항목");
  s = s.replace(/\brecommendation\b/g, "학교장 추천 항목");
  s = s.replace(/\btrackId\b/g, "전형명");
  s = s.replace(/\brow\.id\b/g, "입결 항목");
  s = s.replace(/\bmajorId\b/g, "모집단위");
  s = s.replace(/\bcampusId\b/g, "캠퍼스");

  // 사용자 노출 영어 약어·내부 표기 순화
  s = s.replace(/\bsogang-/gi, "서강대 ");
  s = s.replace(/카탈로그\s*ID/g, "목록 번호");
  s = s.replace(/\bPass\s*\/\s*Fail\b/gi, "합격·불합격(통과 여부)");
  s = s.replace(/\bAND\s*\/\s*OR\b/g, "모두/중 하나");
  s = s.replace(/\bSMS\b/g, "문자");
  s = s.replace(/\bPDF\b/g, "원문 문서");
  s = s.replace(/\bURL\b/g, "주소");
  s = s.replace(/\bHTML\b/g, "웹페이지");
  s = s.replace(/\bHWP\b/g, "한글 문서");
  s = s.replace(/\bJPG\b/g, "이미지");
  s = s.replace(/\bGED\b/g, "검정고시");
  s = s.replace(/\bCSAT\b/g, "수능");
  s = s.replace(/\bGPA\b/g, "내신 평균");
  s = s.replace(/\bEdge\b/g, "엣지 브라우저");
  s = s.replace(/\bv2\b/g, "2차");
  s = s.replace(/(?<![A-Za-z0-9_])p\.?(\d+)\b/g, "$1쪽");
  s = s.replace(/(?<![A-Za-z0-9_])max\(/g, "최댓값(");
  s = s.replace(/(?<![A-Za-z0-9_])min\(/g, "최솟값(");

  if (savedUrls.length > 0) {
    s = s.replace(/\uE000URL(\d+)\uE001/g, (_, idx) => savedUrls[Number(idx)] || "");
  }

  return s;
}

/**
 * 내부 식별자 값(예: y63susi101-2027-..., u_016-2027-susi-..., cau-2027-susi-...) 여부 판별
 */
export function isInternalSlugValue(key, val) {
  if (HIDDEN_INTERNAL_KEYS.has(key)) return true;
  if (typeof val !== "string") return false;
  const s = val.trim();
  if (key === "id" && /^[a-z0-9_]+-2027-[a-z0-9-]+$/i.test(s)) return true;
  if (/^[a-z0-9_]+-2027-[a-f0-9]{8,}$/i.test(s)) return true;
  return false;
}
