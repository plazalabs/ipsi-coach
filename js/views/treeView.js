/**
 * 첫 화면 두 입구(바로 검색 / 처음이라면) 및 단계별 입시 트리 뷰
 * (P0-01 / P0-02 / P0-03 / P1-06 / P2-07 / P2-08 / 벤치마크24 P1)
 *
 * - 첫 화면 기본 제목: "무엇이든 물어보세요"
 * - 좌우(데스크톱) / 세로(모바일) 두 입구:
 *   1) 바로 검색 (아는 학생): 학년·성적·로그인·수시/정시 선선택 없이 즉시 검색 -> 통합 전형 상세로 진입
 *   2) 처음이라면 (처음인 학생): 갈 학과 찾기 / 지원 조건 알기 / 아직 모르겠어요 -> 쉬운 질문 1~2개 -> 같은 전형 상세로 수렴
 * - 기존 입시 트리 단계(susi-type / input / result)와 6회/3회 예외 안내를 함께 보존
 * - 인라인 style 속성 0건 (엄격 CSP)
 */

import {
  convert5To9Range,
  convert9To5Range,
  validateAverageGradeInput,
  ESTIMATE_MODEL_INFO,
  COHORT_SCALE_GUIDE,
} from "../core/converter.js";
import { getDataYearMeta } from "../core/evaluator.js";
import {
  TREE_REGIONS,
  SUSI_SUBTYPES,
  HAKJONG_STRENGTHS,
  PREP_TYPE_INFO,
  GRADE_GUIDE_ROUTES,
  hasTreeDataForSusiType,
  getTreeCountForSusiType,
  summarizeHakjongStrengths,
  evaluateTreeSusi,
  evaluateTreeJeongsi,
  filterPrepUniversities,
  buildGradeGuideRecommendation,
} from "../core/tree.js";
import {
  POPULAR_TARGETS,
  buildTargetCatalog,
  searchTargetCatalog,
} from "../core/bottomup.js";
import { highlightSearchMatches, parseNaturalQuery } from "../core/search.js";
import {
  renderScoreTableControls,
  renderScoreComparisonTableSection,
} from "./scoreTableView.js";
import { getSummaryCompareCounts } from "../core/summary.js";
import { renderSafeExternalLink, sanitizeRowId, sanitizeUnivId } from "../core/security.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { renderHolisticReviewSection } from "./holisticReviewSection.js";
import {
  clampPctClass,
  sanitizeDisplayText,
  renderDocShell,
  renderDocSectionHead,
  renderCutoffCard,
  renderAdvancedFilterPanel,
  renderPartialErrorCard,
  renderResultCaveatFooter,
} from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

let cachedRootCatalogRef = null;
let cachedRootCatalogLen = -1;
let cachedRootCatalog = [];

function getRootCatalog(data) {
  const curLen =
    (data?.susi?.length || 0) +
    (data?.jeongsi?.length || 0) +
    (data?.recommendedSubjects?.entries?.length || 0) +
    (data?.officialRequirements2027Index?.totalKeys || 0);
  if (cachedRootCatalogRef !== data || cachedRootCatalogLen !== curLen) {
    cachedRootCatalog = buildTargetCatalog(data);
    cachedRootCatalogRef = data;
    cachedRootCatalogLen = curLen;
  }
  return cachedRootCatalog;
}

const HOME_EXAMPLE_DEPARTMENTS = Object.freeze([
  { univId: "u_078", dept: "기계공학부", title: "부산대학교 · 기계공학부" },
  { univId: "u_138", dept: "소프트웨어학과", title: "아주대학교 · 소프트웨어학과" },
  { univId: "u_046", dept: "전자공학부 전자공학과", title: "경희대학교 · 전자공학과" },
  { univId: "u_184", dept: "컴퓨터인공지능학부", title: "충남대학교 · 컴퓨터인공지능학부" },
]);

const BEGINNER_INTEREST_EXAMPLES = Object.freeze({
  stem: {
    label: "자연·공학·물리",
    items: [
      { univId: "u_135", dept: "물리학과", title: "연세대(서울) 물리학과", note: "2027 추천형 요건(학교장 추천 필수) · 2026 입결 따로 확인" },
      { univId: "u_039", dept: "전자공학과", title: "광운대 전자공학과", note: "논술 원문 6쪽 대조 · 정시 70%컷 출처 확인" },
    ],
  },
  medical: {
    label: "의약·간호",
    items: [
      { univId: "u_116", dept: "의예과", title: "서울대 의예과", note: "2028 권장과목(정확 일치) · 2027 학종 서류평가" },
      { univId: "u_123", dept: "간호학과 (천안)", title: "상명대(천안) 간호학과", note: "서울/천안 캠퍼스 구분 · 정시 입결 원문" },
    ],
  },
  it: {
    label: "컴퓨터·인공지능",
    items: [
      { univId: "u_002", dept: "컴퓨터학부(심화컴퓨팅전공)", title: "경북대 컴퓨터학부", note: "거점국립 교과·학종·정시 · 2028 권장과목" },
      { univId: "u_013", dept: "컴퓨터공학부", title: "건국대 컴퓨터공학부", note: "수도권 교과·학종·논술·정시 전형별 원문" },
    ],
  },
  humanities: {
    label: "경영·인문·교육",
    items: [
      { univId: "u_013", dept: "경영학과", title: "건국대 경영학과", note: "교과·학종·논술·정시 전형별 원문" },
      { univId: "u_036", dept: "초등교육과", title: "광주교대 초등교육과", note: "대학 원문(평균·80%)과 공개 자료(70%) 출처 구분" },
    ],
  },
});

function formatCampusName(u) {
  return u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name;
}

function getStepInfo(tree) {
  if (tree.step === "root") {
    return { current: 1, total: 3, label: "처음 화면 · 두 입구", trail: [] };
  }
  if (tree.step === "susi-type") {
    return { current: 2, total: 4, label: "2단계 · 수시 세부 전형", trail: ["수시"] };
  }
  if (tree.step === "input") {
    if (tree.path === "jeongsi") {
      return { current: 2, total: 3, label: "2단계 · 참고 성적 입력", trail: ["정시"] };
    }
    const sub = SUSI_SUBTYPES.find((s) => s.id === tree.susiType);
    return {
      current: 3,
      total: 4,
      label: "3단계 · 참고 성적 입력",
      trail: ["수시", sub ? sub.title : tree.susiType],
    };
  }
  if (tree.path === "jeongsi") {
    return { current: 3, total: 3, label: "3단계 · 정시 입결 자료", trail: ["정시", "입결 자료"] };
  }
  const sub = SUSI_SUBTYPES.find((s) => s.id === tree.susiType);
  return {
    current: 4,
    total: 4,
    label: "4단계 · 수시 입결 자료",
    trail: ["수시", sub ? sub.title : tree.susiType],
  };
}

function renderProgressBar(tree) {
  const info = getStepInfo(tree);
  const pct = clampPctClass((info.current / info.total) * 100);
  const canGoBack = tree.step !== "root";

  return `
    <div class="tree-top-bar no-print">
      <div class="tree-top-row">
        ${
          canGoBack
            ? `<button type="button" class="tree-back-btn" data-action="tree-back">
                ${ICONS.arrowLeft}
                <span>이전 단계</span>
              </button>`
            : `<span class="tree-step-text">${escapeHtml(info.label)}</span>`
        }
        ${
          canGoBack
            ? `<div class="tree-trail" aria-label="현재 선택 경로">
                ${info.trail.map((t) => `<span class="tree-trail-item">${escapeHtml(t)}</span>`).join(`<span class="tree-trail-sep" aria-hidden="true">›</span>`)}
                <button type="button" class="tree-reset-link" data-action="tree-reset">처음으로</button>
              </div>`
            : `<span class="tree-step-count tabular">성적 입력·로그인 불필요</span>`
        }
      </div>
      ${
        canGoBack
          ? `<div class="tree-progress-track" role="progressbar" aria-valuenow="${info.current}" aria-valuemin="1" aria-valuemax="${info.total}" aria-label="${escapeHtml(info.label)}">
              <div class="tree-progress-fill w-pct-${pct}"></div>
            </div>`
          : ""
      }
    </div>
  `;
}

/**
 * 첫 화면 '바로 검색' 실시간 결과 렌더러 (성적·수시/정시 선선택 없이 즉시 검색 -> 통합 전형 상세 진입)
 */
export function renderRootQuickSearchResults(state, data) {
  const query = (state.tree?.quickQuery || "").trim();
  if (!query) {
    return "";
  }

  const isLoadingCutoffs =
    (data?.susi?.length || 0) === 0 &&
    (data?.jeongsi?.length || 0) === 0 &&
    (data?._loadStatus?.susi?.status === "loading" || data?._loadStatus?.jeongsi?.status === "loading");

  if (isLoadingCutoffs) {
    return `
      <div class="quick-empty-box" role="status">
        <p class="source-caption no-margin">
          전국 대학·전형 입결 데이터를 불러오는 중이에요… 잠시만 기다려 주세요.
        </p>
      </div>
    `;
  }

  const parsed = parseNaturalQuery(query, data?.universities || []);
  const activeScale = parsed.scale || (state.scale === "5" || state.scale === "9" ? state.scale : null);

  // 문장에 등급은 있는데 등급제가 없고 아직 선택하지 않았으면 반드시 먼저 물어보고 계산을 멈춘다.
  if (parsed.needsScaleChoice && !activeScale) {
    const univLabel = parsed.univ ? parsed.univ.name : parsed.region || "선택 대학";
    return `
      <div class="quick-scale-prompt card" role="region" aria-label="등급제 선택 필요" data-scale-prompt="true">
        <p class="quick-scale-question"><strong>5등급제인가요, 9등급제인가요?</strong></p>
        <p class="source-caption no-margin">
          "${escapeHtml(univLabel)}" 내신 ${parsed.gpa.toFixed(2)}등급을 대조하려면 등급제를 먼저 골라야 해요. (기본값으로 5등급제를 추측하지 않아요.)
        </p>
        <div class="quick-scale-actions mt-10">
          <button type="button" class="btn-primary" data-action="choose-query-scale" data-val="5" data-qa="scale-5" data-query="${escapeHtml(query)}">5등급제</button>
          <button type="button" class="btn-primary" data-action="choose-query-scale" data-val="9" data-qa="scale-9" data-query="${escapeHtml(query)}">9등급제</button>
        </div>
      </div>
    `;
  }

  const effectiveQuery = parsed.searchQuery || query;
  const catalog = getRootCatalog(data);
  const allHits = searchTargetCatalog(catalog, effectiveQuery, Infinity);

  if (allHits.length === 0) {
    return `
      <div class="quick-empty-box" data-empty-bridge="doc-search">
        <p class="source-caption no-margin">
          "${escapeHtml(query)}"에 맞는 모집단위를 찾지 못했어요. 대학명·학과·전형명을 짧게 띄어 써 보거나, 아래 검색 문서형·예시 학과로 바로 이동해 보세요.
        </p>
        <div class="empty-bridge-actions mt-10">
          <button type="button" class="btn-secondary" data-action="open-doc-search" data-query="${escapeHtml(query)}">대학·학과 검색 문서형에서 넓게 찾기 →</button>
          <button type="button" class="link-btn" data-action="root-quick-clear">검색어 지우기</button>
        </div>
        <div class="quick-example-chips mt-10" aria-label="바로 열어볼 예시 학과">
          ${HOME_EXAMPLE_DEPARTMENTS.map(
            (t) =>
              `<button type="button" class="quick-chip-btn" data-action="bu-jump-target" data-origin="direct" data-univ-id="${escapeHtml(t.univId)}" data-dept="${escapeHtml(t.dept)}">${escapeHtml(t.title)}</button>`
          ).join("")}
        </div>
      </div>
    `;
  }

  // 대학 이름만 치면 12개에서 자르지 말고 그 대학 학과를 전부 표시
  const showAll = parsed.isUnivOnly;
  const limit = showAll ? allHits.length : Math.max(12, state.tree?.quickLimit || 12);
  const hits = allHits.slice(0, limit);
  const remaining = allHits.length - hits.length;

  return `
    <div class="quick-hits-head">
      <span class="source-caption">
        검색 결과 ${allHits.length}건${showAll ? " (대학 전체 학과 표시)" : ` 중 ${hits.length}건 표시`} — 누르면 캠퍼스·학년도·전형 상세로 열려요
      </span>
      ${
        parsed.univ && activeScale && parsed.gpa !== null
          ? `<span class="source-caption"> · ${escapeHtml(activeScale)}등급제 ${parsed.gpa.toFixed(2)}등급 확인됨</span>`
          : ""
      }
    </div>
    <div class="bu-search-list quick-search-list" role="list" aria-label="바로 검색 결과">
      ${hits
        .map((item) => {
          const trackBits = [];
          if (item.official2027Total > 0) {
            const parts = [];
            if (item.official2027Complete > 0) parts.push(`전체 확인 ${item.official2027Complete}`);
            if (item.official2027Partial > 0) parts.push(`일부 확인 ${item.official2027Partial}`);
            trackBits.push(`2027 요건(${parts.join(" · ")})`);
          }
          if (item.hasGyogwa) trackBits.push("교과");
          if (item.hasHakjong) trackBits.push("학종");
          if (item.hasNonsul) trackBits.push("논술");
          if (item.hasSilgi) trackBits.push("실기");
          if (item.hasJeongsi) trackBits.push("정시");
          if (item.hasSubjects2028) trackBits.push("2028 과목");
          const safeUid = sanitizeUnivId(item.univId) || item.univId;
          const matchedRowId = item.matchedRow ? sanitizeRowId(item.matchedRow.id) || "" : "";
          const matchedTrackKind = item.matchedRow?.trackKind || "";
          const rowAttrs = matchedRowId
            ? ` data-row-id="${escapeHtml(matchedRowId)}" data-track-kind="${escapeHtml(matchedTrackKind)}"`
            : "";
          return `
            <button type="button" class="bu-search-item" data-action="bu-jump-target" data-origin="direct" data-univ-id="${escapeHtml(safeUid)}" data-dept="${escapeHtml(item.dept)}"${rowAttrs}>
              <div class="bu-search-item-main">
                <div class="bu-search-item-univ">${highlightSearchMatches(item.displayUniv, effectiveQuery)} · ${escapeHtml(item.region)}</div>
                <div class="bu-search-item-dept">${highlightSearchMatches(item.dept, effectiveQuery)}</div>
                ${
                  item.matchedRow
                    ? `<div class="bu-search-item-match">일치 전형: ${highlightSearchMatches(item.matchedRow.admissionName, effectiveQuery)}</div>`
                    : ""
                }
                <div class="bu-search-item-meta">${escapeHtml(trackBits.join(" · ") || "입학처 안내")}</div>
              </div>
              <span class="bu-search-item-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>
          `;
        })
        .join("")}
    </div>
    ${
      remaining > 0
        ? `<div class="mt-10 no-print">
            <button type="button" class="btn-secondary full-width" data-action="root-quick-more">더 보기 (${remaining}건 더 있음)</button>
          </div>`
        : ""
    }
  `;
}

function getBeginnerIntentLabel(intent) {
  if (intent === "check_eligibility") return "지원 조건 알기";
  if (intent === "find_major") return "갈 학과 찾기";
  if (intent === "not_sure") return "처음 감 잡기";
  return "입시 첫걸음";
}

function getBeginnerSuggestions(intent, interest) {
  if (interest === "all") {
    return [
      BEGINNER_INTEREST_EXAMPLES.stem.items[0],
      BEGINNER_INTEREST_EXAMPLES.it.items[0],
      BEGINNER_INTEREST_EXAMPLES.medical.items[0],
      BEGINNER_INTEREST_EXAMPLES.humanities.items[0],
    ];
  }
  const group = BEGINNER_INTEREST_EXAMPLES[interest] || BEGINNER_INTEREST_EXAMPLES.stem;
  if (intent === "check_eligibility") {
    const yonsei = BEGINNER_INTEREST_EXAMPLES.stem.items[0];
    const items = [...group.items];
    if (!items.some((x) => x.univId === yonsei.univId && x.dept === yonsei.dept)) {
      items.unshift(yonsei);
    }
    return items;
  }
  return group.items;
}

/**
 * 뮤실장 시안1 스타일 한 화면 한 질문 큰 카드 1/3 단계 — '처음이라면' 안내
 * - design/final-node_6828688363727088209.html 구조 반영 (상단 안내+1/3 배지 · 중앙 큰 질문 카드 · 하단 큰 버튼)
 * - 어떤 선택에서도 빈 결과 벽 없이 추천 학과 문서 또는 검색 문서형으로 연결
 */
function renderBeginnerGuideStep(state) {
  const tree = state.tree || {};
  const intent = tree.beginnerIntent || "";
  const interest = tree.beginnerInterest || "stem";
  const rawStep = Number(tree.beginnerStep || 0);
  const step = rawStep >= 1 && rawStep <= 3 ? rawStep : intent ? 2 : 1;
  const intentLabel = getBeginnerIntentLabel(intent);
  const interestLabel =
    interest === "all"
      ? "전체 분야 예시"
      : (BEGINNER_INTEREST_EXAMPLES[interest]?.label || "자연·공학·물리");

  let cardHtml = "";
  let footerHtml = "";

  if (step === 1) {
    const intentOptions = [
      {
        val: "check_eligibility",
        title: "지원 조건을 알고 싶어요",
        desc: "학교장 추천 필요 여부·수능 최저·지원 자격을 입결보다 먼저 확인해요.",
      },
      {
        val: "find_major",
        title: "갈 학과를 찾고 싶어요",
        desc: "관심 분야를 고르면 대표 대학·학과 문서로 안내해 드려요.",
      },
      {
        val: "not_sure",
        title: "아직 모르겠어요",
        desc: "점수 입력 없이 예시 학과 1곳부터 천천히 감을 잡아요.",
      },
    ];

    cardHtml = `
      <div class="mu-card-head">
        <span class="mu-question-eyebrow">첫 번째 질문</span>
        <h1 class="mu-question-title doc-title" tabindex="-1">지금 가장 먼저 알고 싶은 건<br />무엇인가요?</h1>
        <p class="mu-question-desc">
          어려운 입시 용어나 성적 입력 없이, 하나만 고르시면 딱 맞는 문서 화면으로 안내해 드려요.
        </p>
      </div>

      <div class="mu-choice-stack" role="group" aria-label="처음이라면 첫 번째 질문">
        ${intentOptions
          .map(
            (opt) => `
          <button type="button" class="mu-choice-card ${intent === opt.val ? "is-selected" : ""}" data-action="beginner-intent" data-val="${escapeHtml(opt.val)}" aria-pressed="${intent === opt.val}">
            <div class="mu-choice-copy">
              <strong>${escapeHtml(opt.title)}</strong>
              <span>${escapeHtml(opt.desc)}</span>
            </div>
            <span class="mu-choice-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </button>`
          )
          .join("")}
      </div>
    `;

    footerHtml = `
      <button type="button" class="mu-primary-cta" data-action="beginner-step" data-step="2">
        <span>다음 질문으로</span>
        <span aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="mu-secondary-cta" data-action="open-doc-search">
        <span>대학·학과 이름으로 바로 검색하기</span>
      </button>
      <div class="mu-sub-links">
        <button type="button" class="link-btn" data-action="grade-guide-open">내 등급으로 찾기 (1/3 단계)</button>
        <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로 돌아가기</button>
      </div>
    `;
  } else if (step === 2) {
    const interestButtons = [
      ...Object.entries(BEGINNER_INTEREST_EXAMPLES).map(([key, grp]) => ({
        val: key,
        label: grp.label,
        hint: grp.items.map((x) => x.title.split(" ")[0]).join(" · "),
      })),
      {
        val: "all",
        label: "아직 분야를 못 정했어요",
        hint: "분야별 대표 학과 4곳 모아 보기",
      },
    ];

    if (intent === "not_sure") {
      cardHtml = `
        <div class="mu-card-head">
          <span class="mu-question-eyebrow">두 번째 질문 · 처음 감 잡기</span>
          <h1 class="mu-question-title doc-title" tabindex="-1">어느 쪽부터 가볍게<br />살펴볼까요?</h1>
          <p class="mu-question-desc">
            내 점수 없이 예시 학과 문서를 한 번만 열어 보시면 지원 조건·입결 출처·할 일이 한눈에 들어와요.
          </p>
        </div>

        <div class="mu-choice-stack" role="group" aria-label="처음 감 잡기 선택">
          <button type="button" class="mu-choice-card is-selected" data-action="bu-jump-target" data-origin="beginner" data-univ-id="u_135" data-dept="물리학과" data-row-id="susi_17035" data-track-kind="gyogwa">
            <div class="mu-choice-copy">
              <strong>예시 1곳 먼저 열어보기: 연세대(서울) 물리학과</strong>
              <span>학교장 추천 필요 여부 → 작년 입결 출처 → 학교에 물어볼 질문까지 한 화면에 정리돼 있어요.</span>
            </div>
            <span class="mu-choice-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </button>
          <button type="button" class="mu-choice-card" data-action="grade-guide-open">
            <div class="mu-choice-copy">
              <strong>내 등급으로 찾기 (1/3 단계)</strong>
              <span>대략적인 내신이나 수능 점수로 참고할 대학 문서 흐름을 살펴봐요.</span>
            </div>
            <span class="mu-choice-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </button>
          <button type="button" class="mu-choice-card" data-action="open-doc-search">
            <div class="mu-choice-copy">
              <strong>생각나는 대학·학과 바로 검색하기</strong>
              <span>문서형 검색 화면에서 학교나 학과 이름으로 요강을 바로 열어요.</span>
            </div>
            <span class="mu-choice-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </button>
        </div>
      `;
    } else {
      const heading =
        intent === "check_eligibility"
          ? "어떤 분야의 지원 조건부터<br />확인해 볼까요?"
          : "어떤 분야에 가장<br />마음이 가나요?";
      const desc =
        intent === "check_eligibility"
          ? "과거 컷 숫자보다 올해(2027) 지원 자격과 학교장 추천 필요 여부를 먼저 확인해야 안전해요."
          : "끌리는 분야를 하나 고르시면 다음 단계에서 바로 열어볼 학과 문서를 골라 드려요.";

      cardHtml = `
        <div class="mu-card-head">
          <span class="mu-question-eyebrow">두 번째 질문 · ${escapeHtml(intentLabel)}</span>
          <h1 class="mu-question-title doc-title" tabindex="-1">${heading}</h1>
          <p class="mu-question-desc">${escapeHtml(desc)}</p>
        </div>

        <div class="mu-choice-grid-2" role="group" aria-label="관심 계열 선택">
          ${interestButtons
            .map(
              (btn) => `
            <button type="button" class="mu-quick-pill ${interest === btn.val ? "is-selected" : ""} ${btn.val === "all" ? "is-wide" : ""}" data-action="beginner-interest" data-val="${escapeHtml(btn.val)}" aria-pressed="${interest === btn.val}">
              <strong>${escapeHtml(btn.label)}</strong>
              <span>${escapeHtml(btn.hint)}</span>
            </button>`
            )
            .join("")}
        </div>

        ${
          intent === "check_eligibility"
            ? `<div class="mu-inline-example" data-beginner-step="check_eligibility">
                <span class="mu-inline-label">추천 조건 대표 예시 바로 열기</span>
                <button type="button" class="mu-target-row" data-action="bu-jump-target" data-origin="beginner" data-univ-id="u_135" data-dept="물리학과" data-row-id="susi_17035" data-track-kind="gyogwa">
                  <div class="mu-target-copy">
                    <strong>연세대(서울) 물리학과 (2027 추천형 요건)</strong>
                    <span>첫 줄에서 학교장 추천 필요 여부와 학교에 문의할 질문을 먼저 확인해요.</span>
                  </div>
                  <span class="mu-target-cta">요강 보기 →</span>
                </button>
              </div>`
            : ""
        }
      `;
    }

    footerHtml = `
      <button type="button" class="mu-primary-cta" data-action="beginner-step" data-step="3">
        <span>추천 학과 문서 바로 보기 (3/3)</span>
        <span aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="mu-secondary-cta" data-action="beginner-step" data-step="1">
        <span>이전 질문으로 돌아가기 (1/3)</span>
      </button>
      <div class="mu-sub-links">
        <button type="button" class="link-btn" data-action="open-doc-search">직접 검색 문서형으로 이동</button>
        <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로</button>
      </div>
    `;
  } else {
    const suggestions = getBeginnerSuggestions(intent, interest);
    cardHtml = `
      <div class="mu-card-head">
        <span class="mu-question-eyebrow">세 번째 단계 · ${escapeHtml(intentLabel)} · ${escapeHtml(interestLabel)}</span>
        <h1 class="mu-question-title doc-title" tabindex="-1">아래 학과 문서를 눌러<br />바로 확인해 보세요</h1>
        <p class="mu-question-desc">
          한 번 누르면 올해(2027) 지원 조건, 작년 입결 출처, 2028 권장과목, 지금 할 일이 한 문서에 열려요.
        </p>
      </div>

      <div class="mu-target-list" role="list" aria-label="초심자 추천 학과 문서" data-beginner-step="${escapeHtml(intent || "find_major")}">
        ${suggestions
          .map(
            (item) => `
          <button type="button" class="mu-target-row" data-action="bu-jump-target" data-origin="beginner" data-univ-id="${escapeHtml(item.univId)}" data-dept="${escapeHtml(item.dept)}">
            <div class="mu-target-copy">
              <strong>${escapeHtml(item.title)}</strong>
              <span>${escapeHtml(item.note)}</span>
            </div>
            <span class="mu-target-cta">요강 보기 →</span>
          </button>`
          )
          .join("")}
      </div>

      <div class="mu-bridge-box" data-doc-search-bridge="true">
        <strong>찾으시는 대학이나 학과가 여기에 없나요?</strong>
        <p class="source-caption no-margin">
          빈 화면에서 멈추지 않도록, 원하는 대학·학과를 바로 찾을 수 있는 검색 문서형으로 이어 드려요.
        </p>
        <div class="mu-bridge-actions">
          <button type="button" class="btn-secondary" data-action="open-doc-search">대학·학과 검색 문서형 열기 →</button>
          <button type="button" class="link-btn" data-action="grade-guide-open">내 등급으로 찾기 (1/3 단계)</button>
        </div>
      </div>
    `;

    footerHtml = `
      <button type="button" class="mu-primary-cta" data-action="open-doc-search">
        <span>다른 대학·학과 검색 문서형으로 찾기</span>
        <span aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="mu-secondary-cta" data-action="beginner-step" data-step="2">
        <span>이전 질문으로 돌아가기 (2/3)</span>
      </button>
      <div class="mu-sub-links">
        <button type="button" class="link-btn" data-action="beginner-step" data-step="1">1단계 질문부터 다시</button>
        <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로</button>
      </div>
    `;
  }

  return `
    <div class="mu-wizard-stage" data-doc-layout="true" data-beginner-active="true" data-mu-wizard="beginner" data-mu-step="${step}/3">
      <div class="mu-wizard-container">
        <header class="mu-step-header">
          <div class="mu-step-meta">
            <span class="mu-step-eyebrow">입시 안내 수첩 · 처음이라면</span>
            <span class="mu-step-context">${escapeHtml(intentLabel)}</span>
          </div>
          <span class="mu-step-pill tabular" aria-label="3단계 중 ${step}단계">${step} / 3</span>
        </header>

        <section class="mu-card" aria-label="처음이라면 ${step}단계 질문">
          ${cardHtml}
        </section>

        <footer class="mu-footer no-print">
          ${footerHtml}
        </footer>
      </div>
    </div>
  `;
}

/**
 * 뮤실장 시안1 스타일 한 화면 한 질문 큰 카드 1/3 단계 — '내 등급으로 찾기'
 * - design/final-node_6828688363727088209.html 참고 (큰 숫자 조절기 + 빠르게 고르기 3버튼 + 1/3 배지)
 * - 금지어/가짜 숫자(김민준, 2.34등급, 안정/적정 판정) 0건 · 색깔 판정 차단 유지
 * - 답 못 주는 길(학종·논술·실기·미입력·0건 구간)은 빈 결과 벽 대신 검색 문서형으로 즉시 연결
 */
function renderGradeGuideStep(state, data) {
  const tree = state.tree || {};
  const rawStep = Number(tree.gradeStep || 1);
  const step = rawStep >= 1 && rawStep <= 3 ? rawStep : 1;
  const scale = state.scale === "9" ? "9" : "5";
  const track = state.track === "문과" || state.track === "이과" ? state.track : "";
  const routeId = GRADE_GUIDE_ROUTES.some((r) => r.id === tree.gradeRoute) ? tree.gradeRoute : "susi_gyogwa";
  const isJeongsi = routeId === "jeongsi";
  const region = TREE_REGIONS.includes(tree.gradeRegion) ? tree.gradeRegion : "전체";
  const hasGpa = typeof state.gpa === "number" && Number.isFinite(state.gpa);
  const hasPct = typeof state.pct === "number" && Number.isFinite(state.pct);
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const savedCount = getSummaryCompareCounts(state).savedCount;

  const scaleText = scale === "5" || scale === "9" ? `${scale}등급제` : "등급제를 고르세요";
  const contextLabel = isJeongsi
    ? (track ? `수능 백분위 · ${track}` : "수능 백분위")
    : (track ? `${scaleText} 내신 · ${track}` : `${scaleText} 내신`);

  let cardHtml = "";
  let footerHtml = "";

  if (step === 1) {
    const scoreHint = isJeongsi
      ? hasPct
        ? `국·수·탐 평균 ${state.pct.toFixed(1)}% 참고 입력 (합격 판정 아님 · 공개 자료 연결용)`
        : "백분위를 모르시면 비워 두고 다음 단계로 넘어가셔도 괜찮아요."
      : hasGpa
        ? scale === "5"
          ? (() => {
              const conv = convert5To9Range(state.gpa);
              return `5등급제 기준 (예전 9등급제 참고 폭 약 ${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}등급 · 비공식 추정)`;
            })()
          : `9등급제 ${state.gpa.toFixed(2)}등급 참고 입력 (대학별 환산식은 요강 문서에서 확인)`
        : `${scaleText} · 아직 등급을 모르시면 비워 두고 넘어가셔도 괜찮아요.`;

    const presets = isJeongsi
      ? [
          { label: "90%대", val: 92.0, active: hasPct && state.pct >= 88 },
          { label: "80%대", val: 82.0, active: hasPct && state.pct >= 78 && state.pct < 88 },
          { label: "70%대", val: 72.0, active: hasPct && state.pct < 78 },
        ]
      : scale === "5"
        ? [
            { label: "1등급대", val: 1.5, active: hasGpa && state.gpa < 2.0 },
            { label: "2등급대", val: 2.5, active: hasGpa && state.gpa >= 2.0 && state.gpa < 3.0 },
            { label: "3등급대", val: 3.5, active: hasGpa && state.gpa >= 3.0 },
          ]
        : [
            { label: "1~2등급대", val: 1.8, active: hasGpa && state.gpa < 2.6 },
            { label: "3등급대", val: 3.2, active: hasGpa && state.gpa >= 2.6 && state.gpa < 4.0 },
            { label: "4~5등급대", val: 4.5, active: hasGpa && state.gpa >= 4.0 },
          ];

    cardHtml = `
      <div class="mu-card-head">
        <span class="mu-question-eyebrow">첫 번째 질문</span>
        <h1 class="mu-question-title doc-title" tabindex="-1">
          ${isJeongsi ? "지금 수능(모의고사) 백분위는<br />어느 정도인가요?" : "지금 내신은<br />몇 등급인가요?"}
        </h1>
        <p class="mu-question-desc">
          대략적인 평균만 알려주시면 공개된 입결 자료와 2027 요강 문서로 차근차근 연결해 드릴게요.
        </p>
      </div>

      <!-- 점수 기준 전환 (5등급 / 9등급 / 수능 백분위) -->
      <div class="mu-mode-bar" role="group" aria-label="입력 기준 선택">
        <button type="button" class="mu-mode-btn ${!isJeongsi && scale === "5" ? "is-active" : ""}" data-action="grade-guide-scale" data-val="5" aria-pressed="${!isJeongsi && scale === "5"}">5등급제 내신</button>
        <button type="button" class="mu-mode-btn ${!isJeongsi && scale === "9" ? "is-active" : ""}" data-action="grade-guide-scale" data-val="9" aria-pressed="${!isJeongsi && scale === "9"}">9등급제 내신</button>
        <button type="button" class="mu-mode-btn ${isJeongsi ? "is-active" : ""}" data-action="grade-guide-scale" data-val="jeongsi" aria-pressed="${isJeongsi}">수능 백분위</button>
      </div>

      <!-- 큰 숫자 조절기 (뮤실장 시안1 참고) -->
      <div class="mu-stepper-box">
        <button
          type="button"
          class="mu-stepper-btn"
          data-action="${isJeongsi ? "step-pct" : "step-gpa"}"
          data-delta="${isJeongsi ? "-1" : "-0.1"}"
          aria-label="${isJeongsi ? "백분위 1% 낮추기" : "등급 0.1 낮추기"}"
        >−</button>

        <div class="mu-stepper-center">
          <div class="mu-stepper-readout">
            <label class="sr-only" for="mu-grade-input">${isJeongsi ? "국·수·탐 평균 백분위" : `${scaleText} 평균 내신`}</label>
            <input
              id="mu-grade-input"
              class="mu-stepper-input tabular"
              type="number"
              step="${isJeongsi ? "0.5" : "0.05"}"
              min="${isJeongsi ? "0" : "1.00"}"
              max="${isJeongsi ? "100" : maxGpa.toFixed(2)}"
              value="${isJeongsi ? (hasPct ? state.pct.toFixed(1) : "") : (hasGpa ? state.gpa.toFixed(2) : "")}"
              placeholder="미입력"
              inputmode="decimal"
              data-action="${isJeongsi ? "input-pct" : "input-gpa"}"
            />
            <span class="mu-stepper-unit">${isJeongsi ? "%" : "등급"}</span>
          </div>
          <span class="mu-stepper-hint" id="mu-grade-hint">${escapeHtml(scoreHint)}</span>
        </div>

        <button
          type="button"
          class="mu-stepper-btn"
          data-action="${isJeongsi ? "step-pct" : "step-gpa"}"
          data-delta="${isJeongsi ? "1" : "0.1"}"
          aria-label="${isJeongsi ? "백분위 1% 높이기" : "등급 0.1 높이기"}"
        >+</button>
      </div>

      <!-- 자주 쓰는 구간 큰 버튼 3개 -->
      <div class="mu-quick-section">
        <span class="mu-quick-label">빠르게 고르기</span>
        <div class="mu-quick-grid-3" role="group" aria-label="빠르게 구간 고르기">
          ${presets
            .map(
              (p) => `
            <button
              type="button"
              class="mu-quick-btn ${p.active ? "is-active" : ""}"
              data-action="${isJeongsi ? "set-pct-preset" : "set-gpa-preset"}"
              data-val="${p.val.toFixed(isJeongsi ? 1 : 2)}"
              aria-pressed="${p.active}"
            >${escapeHtml(p.label)}</button>`
            )
            .join("")}
        </div>
      </div>
    `;

    footerHtml = `
      <button type="button" class="mu-primary-cta" data-action="grade-guide-step" data-step="2">
        <span>다음 질문으로 (전형·지역 고르기)</span>
        <span aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      ${
        savedCount > 0
          ? `<button type="button" class="mu-secondary-cta" data-nav="summary">
              <span>저장해 둔 대학 목록 바로 열기 (${savedCount}곳)</span>
            </button>`
          : `<button type="button" class="mu-secondary-cta" data-action="open-doc-search">
              <span>점수 없이 대학·학과 검색 문서형으로 가기</span>
            </button>`
      }
      <div class="mu-sub-links">
        <button type="button" class="link-btn" data-action="beginner-guide-open">처음이라면 단계 안내 (1/3)</button>
        <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로 돌아가기</button>
      </div>
    `;
  } else if (step === 2) {
    const previewRec = buildGradeGuideRecommendation(state, data);
    const previewNote = previewRec.canAnswerByGrade
      ? `선택한 조건의 공개 입결 자료 ${previewRec.totalInScope.toLocaleString()}건(${previewRec.campusCountInScope}개 캠퍼스) 중 입력 구간 근처 학과부터 연결해 드려요.`
      : previewRec.bridgeReason;

    cardHtml = `
      <div class="mu-card-head">
        <span class="mu-question-eyebrow">두 번째 질문</span>
        <h1 class="mu-question-title doc-title" tabindex="-1">어떤 전형과 지역을<br />먼저 살펴볼까요?</h1>
        <p class="mu-question-desc">
          등급만으로 답하기 어려운 전형이나 조건도 빈 화면에 가두지 않고 검색 문서형과 대표 요강으로 바로 이어 드려요.
        </p>
      </div>

      <div class="mu-quick-section">
        <span class="mu-quick-label">전형 고르기</span>
        <div class="mu-choice-grid-2" role="group" aria-label="전형 고르기">
          ${GRADE_GUIDE_ROUTES.map(
            (r) => `
            <button type="button" class="mu-quick-pill ${routeId === r.id ? "is-selected" : ""}" data-action="grade-guide-route" data-val="${escapeHtml(r.id)}" aria-pressed="${routeId === r.id}">
              <strong>${escapeHtml(r.label)}</strong>
              <span>${escapeHtml(r.desc)}</span>
            </button>`
          ).join("")}
        </div>
      </div>

      <div class="mu-quick-section">
        <span class="mu-quick-label">희망 지역 고르기</span>
        <div class="mu-region-grid" role="group" aria-label="희망 지역 고르기">
          ${TREE_REGIONS.map(
            (r) => `
            <button type="button" class="mu-region-chip ${region === r ? "is-active" : ""}" data-action="grade-guide-region" data-val="${escapeHtml(r)}" aria-pressed="${region === r}">${escapeHtml(r)}</button>`
          ).join("")}
        </div>
      </div>

      <div class="mu-preview-strip" role="status">
        ${escapeHtml(previewNote)}
      </div>
    `;

    footerHtml = `
      <button type="button" class="mu-primary-cta" data-action="grade-guide-step" data-step="3">
        <span>이 조건으로 볼 만한 대학 문서 보기</span>
        <span aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="mu-secondary-cta" data-action="grade-guide-step" data-step="1">
        <span>이전 질문으로 돌아가기 (1/3)</span>
      </button>
      <div class="mu-sub-links">
        <button type="button" class="link-btn" data-action="open-doc-search">대학·학과 검색 문서형으로 바로 가기</button>
        <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로</button>
      </div>
    `;
  } else {
    const rec = buildGradeGuideRecommendation(state, data);
    const gradeGuideAdmissionType =
      routeId === "jeongsi"
        ? "정시"
        : routeId === "susi_hakjong"
          ? "학종"
          : routeId === "susi_nonsul"
            ? "논술"
            : "교과";
    const gradeGuideParams = {
      query: "",
      region,
      scale: state.scale,
      gpa: state.gpa,
      pct: state.pct,
      admissionType: gradeGuideAdmissionType,
      year: state.scoreTable?.year || "2026",
      includeRestricted: Boolean(state.scoreTable?.includeRestricted),
    };
    const heading = "입력한 성적으로 본<br />성적 대조표예요";
    const desc =
      "전과목 평균 기준 가계산 표예요. 농어촌·기회균형·지역인재 등 자격 제한 전형은 기본으로 제외되어 있으며 아래 스위치로 켜서 볼 수 있어요.";

    cardHtml = `
      <div class="mu-card-head">
        <span class="mu-question-eyebrow">세 번째 단계 · ${escapeHtml(rec.shortLabel)} · ${escapeHtml(rec.region)}</span>
        <h1 class="mu-question-title doc-title" tabindex="-1">${heading}</h1>
        <p class="mu-question-desc">${escapeHtml(desc)}</p>
      </div>

      <div class="score-bar-subrow mt-10">
        <label class="score-restricted-switch">
          <input
            type="checkbox"
            data-action="st-toggle-restricted"
            ${state.scoreTable?.includeRestricted ? "checked" : ""}
          />
          <span>자격 제한 전형 보기 (농어촌·기회균형·지역인재 등)</span>
        </label>
      </div>

      <div id="grade-guide-score-table" class="mt-10">
        ${renderScoreComparisonTableSection(state, data, gradeGuideParams, {
          allowEmptyScope: true,
          includeDataQa: false,
        })}
      </div>

      <div class="mu-bridge-box mt-12" data-doc-search-bridge="true">
        <strong>원하는 대학·학과를 이름으로 직접 찾고 싶다면</strong>
        <p class="source-caption no-margin">
          성적 대조표나 검색 문서형에서 대학명·학과명을 입력해 2027 지원 요건과 과거 입결을 바로 대조할 수 있어요.
        </p>
        <div class="mu-bridge-actions">
          <button type="button" class="btn-secondary" data-action="open-doc-search">대학·학과 검색 문서형으로 이동 →</button>
        </div>
      </div>
    `;

    footerHtml = rec.canAnswerByGrade
      ? `
        <button type="button" class="mu-primary-cta" data-action="grade-guide-open-list">
          <span>문서형 입결 목록 전체 보기 (${rec.totalInScope.toLocaleString()}건)</span>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="mu-secondary-cta" data-action="open-doc-search">
          <span>대학·학과 이름으로 문서형 검색하기</span>
        </button>
        <div class="mu-sub-links">
          <button type="button" class="link-btn" data-action="grade-guide-step" data-step="2">← 전형·지역 다시 고르기 (2/3)</button>
          <button type="button" class="link-btn" data-action="grade-guide-step" data-step="1">← 등급 다시 입력 (1/3)</button>
          <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로</button>
        </div>
      `
      : `
        <button type="button" class="mu-primary-cta" data-action="open-doc-search">
          <span>대학·학과 검색 문서형으로 바로 가기</span>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="mu-secondary-cta" data-action="grade-guide-step" data-step="2">
          <span>전형·지역 다시 고르기 (2/3)</span>
        </button>
        <div class="mu-sub-links">
          <button type="button" class="link-btn" data-action="grade-guide-step" data-step="1">← 등급 다시 입력 (1/3)</button>
          <button type="button" class="link-btn" data-action="tree-reset">성적 대조표·환산기로</button>
        </div>
      `;
  }

  return `
    <div class="mu-wizard-stage" data-doc-layout="true" data-mu-wizard="grade" data-mu-step="${step}/3">
      <div class="mu-wizard-container">
        <header class="mu-step-header">
          <div class="mu-step-meta">
            <span class="mu-step-eyebrow">입시 안내 수첩 · 내 등급으로 찾기</span>
            <span class="mu-step-context">${escapeHtml(contextLabel)}</span>
          </div>
          <span class="mu-step-pill tabular" aria-label="3단계 중 ${step}단계">${step} / 3</span>
        </header>

        <section class="mu-card" aria-label="내 등급으로 찾기 ${step}단계 질문">
          ${cardHtml}
        </section>

        <footer class="mu-footer no-print">
          ${footerHtml}
        </footer>
      </div>
    </div>
  `;
}

function renderBeginnerStepBox() {
  return `
    <div class="doc-beginner-stack" role="group" aria-label="처음인 학생 시작 질문">
      <button type="button" class="doc-beginner-row" data-action="beginner-intent" data-val="check_eligibility" data-beginner-entry="check_eligibility">
        <div class="doc-beginner-row-copy">
          <strong>1. 지원 조건을 알고 싶어요</strong>
          <span>추천 필요 여부·지원 자격을 과거 입결보다 먼저 확인해요. (1/3 단계 안내)</span>
        </div>
        <span class="doc-beginner-row-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="doc-beginner-row" data-action="beginner-intent" data-val="find_major" data-beginner-entry="find_major">
        <div class="doc-beginner-row-copy">
          <strong>2. 갈 학과를 찾고 싶어요</strong>
          <span>관심 분야를 1/3 단계로 골라 대표 학과 문서를 쉽게 봐요.</span>
        </div>
        <span class="doc-beginner-row-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="doc-beginner-row" data-action="beginner-intent" data-val="not_sure" data-beginner-entry="not_sure">
        <div class="doc-beginner-row-copy">
          <strong>3. 아직 모르겠어요</strong>
          <span>점수 없이 1/3 단계 안내로 예시 학과 1곳부터 감을 잡아요.</span>
        </div>
        <span class="doc-beginner-row-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
      <button type="button" class="doc-beginner-row doc-beginner-row-grade" data-action="grade-guide-open" data-grade-guide-entry="true">
        <div class="doc-beginner-row-copy">
          <strong>4. 내 등급으로 찾기 (1/3 단계)</strong>
          <span>내신·수능 대략 등급을 1/3 단계 큰 카드로 골라 볼 만한 대학 문서로 연결해요.</span>
        </div>
        <span class="doc-beginner-row-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
      </button>
    </div>
  `;
}

export function renderMuGradeHint(state) {
  const tree = state.tree || {};
  const isJeongsi = tree.gradeRoute === "jeongsi";
  const scale = state.scale === "9" ? "9" : "5";
  const hasGpa = typeof state.gpa === "number" && Number.isFinite(state.gpa);
  const hasPct = typeof state.pct === "number" && Number.isFinite(state.pct);
  if (isJeongsi) {
    return hasPct
      ? `국·수·탐 평균 ${state.pct.toFixed(1)}% 참고 입력 (합격 판정 아님 · 공개 자료 연결용)`
      : "백분위를 모르시면 비워 두고 다음 단계로 넘어가셔도 괜찮아요.";
  }
  if (!hasGpa) {
    return `${scale === "5" || scale === "9" ? `${scale}등급제 기준` : "등급제를 고르세요"} · 아직 등급을 모르시면 비워 두고 넘어가셔도 괜찮아요.`;
  }
  if (scale === "5") {
    const conv = convert5To9Range(state.gpa);
    return `5등급제 기준 (예전 9등급제 참고 폭 약 ${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}등급 · 비공식 추정)`;
  }
  return `9등급제 ${state.gpa.toFixed(2)}등급 참고 입력 (대학별 환산식은 요강 문서에서 확인)`;
}

/**
 * 첫 화면 맨 앞 9등급↔5등급 즉시 양방향 환산 결과 렌더러
 * - 기존 converter.js 함수(convert9To5Range, convert5To9Range, validateAverageGradeInput)만 재사용
 * - 숫자 지어내기 금지, 추정 모델(ESTIMATE_MODEL_INFO)임을 항상 명시
 */
export function renderRootQuickConverterResult(state) {
  const qc = state?.quickConv || {};
  const dir = qc.direction === "5to9" ? "5to9" : qc.direction === "9to5" ? "9to5" : null;
  const raw9 = qc.input9 != null ? String(qc.input9).trim() : "";
  const raw5 = qc.input5 != null ? String(qc.input5).trim() : "";

  if (!dir || (dir === "9to5" && !raw9) || (dir === "5to9" && !raw5)) {
    return `
      <div class="quick-conv-result is-empty" data-quick-conv-state="empty">
        <p class="quick-conv-placeholder">
          9등급(1.00~9.00) 또는 5등급(1.00~5.00) 평균 내신을 입력하면 즉시 반대 등급의 <strong>대표값</strong>과 <strong>추정 범위</strong>를 보여드려요.
        </p>
        <p class="quick-conv-notice">
          <span class="quick-conv-model-badge">${escapeHtml(ESTIMATE_MODEL_INFO.officialNotice)}</span>
          <span>${escapeHtml(ESTIMATE_MODEL_INFO.limitations)}</span>
        </p>
      </div>
    `;
  }

  if (dir === "9to5") {
    const check = validateAverageGradeInput(raw9, "9");
    if (!check.valid) {
      return `
        <div class="quick-conv-result is-error" role="alert" data-quick-conv-state="error">
          <strong>입력값을 확인해 주세요</strong>
          <p class="no-margin">${escapeHtml(check.message)}</p>
        </div>
      `;
    }
    const res = convert9To5Range(check.value);
    return `
      <div class="quick-conv-result is-calculated" data-quick-conv-state="calculated" data-quick-conv-dir="9to5" data-model-version="${escapeHtml(res.modelVersion)}">
        <div class="quick-conv-main tabular">
          <span class="quick-conv-from">9등급 ${res.inputGrade9.toFixed(2)}</span>
          <span class="quick-conv-sep" aria-hidden="true">→</span>
          <strong class="quick-conv-to">5등급 약 ${res.mid.toFixed(2)} (${res.low.toFixed(2)}~${res.high.toFixed(2)})</strong>
        </div>
        <div class="quick-conv-metrics tabular">
          <span class="quick-conv-metric-pill">대표값 <strong>약 ${res.mid.toFixed(2)}등급</strong></span>
          <span class="quick-conv-metric-pill">추정 범위 <strong>${res.low.toFixed(2)} ~ ${res.high.toFixed(2)}등급</strong></span>
          <span class="quick-conv-metric-pill">추정 상위 <strong>${res.pctMid}% (${res.pctLow}%~${res.pctHigh}%)</strong></span>
        </div>
        <p class="quick-conv-notice">
          <span class="quick-conv-model-badge">${escapeHtml(res.officialNotice)}</span>
          <span>${escapeHtml(res.limitations)}</span>
        </p>
      </div>
    `;
  }

  const check = validateAverageGradeInput(raw5, "5");
  if (!check.valid) {
    return `
      <div class="quick-conv-result is-error" role="alert" data-quick-conv-state="error">
        <strong>입력값을 확인해 주세요</strong>
        <p class="no-margin">${escapeHtml(check.message)}</p>
      </div>
    `;
  }
  const res = convert5To9Range(check.value);
  return `
    <div class="quick-conv-result is-calculated" data-quick-conv-state="calculated" data-quick-conv-dir="5to9" data-model-version="${escapeHtml(res.modelVersion)}">
      <div class="quick-conv-main tabular">
        <span class="quick-conv-from">5등급 ${res.inputGrade5.toFixed(2)}</span>
        <span class="quick-conv-sep" aria-hidden="true">→</span>
        <strong class="quick-conv-to">9등급 약 ${res.mid.toFixed(2)} (${res.low.toFixed(2)}~${res.high.toFixed(2)})</strong>
      </div>
      <div class="quick-conv-metrics tabular">
        <span class="quick-conv-metric-pill">대표값 <strong>약 ${res.mid.toFixed(2)}등급</strong></span>
        <span class="quick-conv-metric-pill">추정 범위 <strong>${res.low.toFixed(2)} ~ ${res.high.toFixed(2)}등급</strong></span>
        <span class="quick-conv-metric-pill">추정 상위 <strong>${res.pctMid}% (${res.pctLow}%~${res.pctHigh}%)</strong></span>
      </div>
      <p class="quick-conv-notice">
        <span class="quick-conv-model-badge">${escapeHtml(res.officialNotice)}</span>
        <span>${escapeHtml(res.limitations)}</span>
      </p>
    </div>
  `;
}

function renderRootQuickConverter(state) {
  const qc = state?.quickConv || {};
  const input9 = qc.input9 != null ? String(qc.input9) : "";
  const input5 = qc.input5 != null ? String(qc.input5) : "";
  const hasAny = Boolean(input9.trim() || input5.trim());
  const dir = qc.direction;

  return `
      <!-- 01. 첫 화면 맨 앞: 9등급↔5등급 즉시 양방향 환산기 (기존 converter.js 재사용 · 추정 모델 명시) -->
      <section id="sec-quick-converter" class="doc-section card stack quick-conv-card" data-quick-converter="true" aria-label="9등급 5등급 양방향 환산기">
        ${renderDocSectionHead(
          "01",
          "9등급 ↔ 5등급 환산기",
          `<button type="button" class="link-btn" data-nav="converter">공식 석차 계산·눈금자 →</button>`
        )}

        <div class="quick-conv-grid">
          <div class="quick-conv-field ${dir === "9to5" ? "is-source" : dir === "5to9" ? "is-derived" : ""}" id="root-conv-field-9">
            <label class="quick-conv-label" for="root-conv-9">9등급제 평균 <span class="quick-conv-range-hint">(1.00~9.00)</span></label>
            <div class="quick-conv-input-wrap">
              <input
                id="root-conv-9"
                class="quick-conv-input tabular"
                type="number"
                step="0.01"
                min="1.00"
                max="9.00"
                inputmode="decimal"
                value="${escapeHtml(input9)}"
                placeholder="1.00~9.00"
                data-action="root-conv-input-9"
                data-qa="quick-conv-9"
                autocomplete="off"
              />
              <span class="quick-conv-unit">등급</span>
            </div>
          </div>

          <div class="quick-conv-arrow" aria-hidden="true">↔</div>

          <div class="quick-conv-field ${dir === "5to9" ? "is-source" : dir === "9to5" ? "is-derived" : ""}" id="root-conv-field-5">
            <label class="quick-conv-label" for="root-conv-5">5등급제 평균 <span class="quick-conv-range-hint">(1.00~5.00)</span></label>
            <div class="quick-conv-input-wrap">
              <input
                id="root-conv-5"
                class="quick-conv-input tabular"
                type="number"
                step="0.01"
                min="1.00"
                max="5.00"
                inputmode="decimal"
                value="${escapeHtml(input5)}"
                placeholder="1.00~5.00"
                data-action="root-conv-input-5"
                data-qa="quick-conv-5"
                autocomplete="off"
              />
              <span class="quick-conv-unit">등급</span>
            </div>
          </div>
        </div>

        <div id="root-conv-result" aria-live="polite">
          ${renderRootQuickConverterResult(state)}
        </div>

        <div class="quick-conv-presets no-print" aria-label="빠른 예시 입력">
          <span class="source-caption">예시 입력:</span>
          <button type="button" class="quick-chip-btn quick-conv-chip" data-action="root-conv-preset" data-scale="9" data-val="2.45">9등급 2.45</button>
          <button type="button" class="quick-chip-btn quick-conv-chip" data-action="root-conv-preset" data-scale="9" data-val="3.00">9등급 3.00</button>
          <button type="button" class="quick-chip-btn quick-conv-chip" data-action="root-conv-preset" data-scale="5" data-val="1.50">5등급 1.50</button>
          <button type="button" class="quick-chip-btn quick-conv-chip" data-action="root-conv-preset" data-scale="5" data-val="2.00">5등급 2.00</button>
          <button type="button" id="root-conv-clear" class="link-btn" data-action="root-conv-clear" ${hasAny ? "" : "hidden"}>초기화</button>
        </div>
      </section>
  `;
}

function renderRootStep(state, data) {
  if (state.tree?.beginnerIntent) {
    return renderBeginnerGuideStep(state);
  }
  const susiTotal = data.cutoffsMeta?.susiTotal || (data.susi || []).length;
  const jeongsiTotal = data.cutoffsMeta?.jeongsiTotal || (data.jeongsi || []).length;
  const susiCampuses = data.cutoffsMeta?.susiCampusCount || new Set((data.susi || []).map((r) => r.univId)).size;
  const jeongsiCampuses = data.cutoffsMeta?.jeongsiCampusCount || new Set((data.jeongsi || []).map((r) => r.univId)).size;
  const univDirCount = (data.universities || []).length;
  const quickQuery = state.tree?.quickQuery || "";
  const hasBeginnerIntent = Boolean(state.tree?.beginnerIntent);
  const off27Meta = data.officialRequirements2027?.meta || null;
  const off27Date = off27Meta?.verifiedAt || "2026-12-27";
  const cutoffsDate = data.cutoffsMeta?.verifiedAt || "2026-12-26";
  const off27Summary = off27Meta
    ? `2027 공식 요건 ${off27Meta.totalKeys.toLocaleString()}개 전형(전체 확인 ${off27Meta.completeKeys.toLocaleString()} · 일부 확인 ${off27Meta.partialKeys.toLocaleString()}) · ${off27Meta.totalCampuses}개 캠퍼스`
    : "2027 공식 요건 · 과거 입결 분리";

  const rootBody = `
      ${renderRootQuickConverter(state)}

      <!-- 중심: 성적 대조표 (한 줄 입력 -> 작년 50%·70%컷 차이 + 올해 2027 요강 상태) -->
      <section id="sec-score-table" class="doc-section card stack score-table-centerpiece" data-ai-home-entry="true" aria-label="성적 대조표">
        ${renderDocSectionHead(
          "02",
          "성적 대조표",
          `<button type="button" class="link-btn" data-nav="ai">수능최저·상세 화면 열기 →</button>`
        )}
        ${renderScoreTableControls(state, { idPrefix: "root-st", includeDataQa: true })}
        <div id="root-score-table" class="stack">
          ${renderScoreComparisonTableSection(state, data)}
        </div>
      </section>

      <!-- 학과 바로 찾기 + 예시 학과 4곳 + 처음이라면 -->
      <div class="dual-entry-grid" role="region" aria-label="학과 찾기 및 처음이라면">
        <!-- 03. 대학·학과 검색 -->
        <section id="sec-search" class="doc-section entry-card entry-card-direct" data-entry-panel="direct" aria-label="대학 학과 검색">
          ${renderDocSectionHead("03", "학과 요강 바로 찾기")}
          <div class="doc-home-search-form">
            <div class="search-input-wrap bu-big-search">
              ${ICONS.search}
              <label class="sr-only" for="root-quick-search">대학 또는 학과 이름 입력</label>
              <input
                type="search"
                id="root-quick-search"
                class="search-input"
                value="${escapeHtml(quickQuery)}"
                placeholder="나 안양대학교 어디과 가고 싶어 결과 알려줘"
                data-action="root-quick-search"
                autocomplete="off"
              />
              <button type="button" id="root-quick-clear" class="search-clear-btn" data-action="root-quick-clear" aria-label="검색어 지우기" ${quickQuery ? "" : "hidden"}>×</button>
            </div>
            <button type="button" class="doc-home-search-btn" data-action="root-quick-submit">찾아보기</button>
          </div>

          <div id="root-quick-results" class="stack">
            ${renderRootQuickSearchResults(state, data)}
          </div>
        </section>

        <!-- 04. 많이 찾아보는 예시 학과 4곳 (평면 헤어라인 행) -->
        <section id="sec-examples" class="doc-section doc-editorial-section" data-home-examples="true" aria-label="예시 학과">
          ${renderDocSectionHead("04", "많이 찾아보는 예시 학과")}
          <div class="doc-example-list">
            ${HOME_EXAMPLE_DEPARTMENTS.map(
              (t) => `
              <button type="button" class="doc-example-row" data-action="bu-jump-target" data-origin="direct" data-univ-id="${escapeHtml(t.univId)}" data-dept="${escapeHtml(t.dept)}">
                <span class="doc-example-name">${escapeHtml(t.title)}</span>
                <span class="doc-example-cta">요강 보기 →</span>
              </button>`
            ).join("")}
          </div>
        </section>

        <!-- 05. 처음이라면 3버튼 + 내 등급으로 찾기 (1/3 단계 진입) -->
        <section id="sec-beginner" class="doc-section entry-card entry-card-beginner" data-entry-panel="beginner" aria-label="처음이라면">
          ${renderDocSectionHead("05", "처음이라면", `<button type="button" class="link-btn" data-action="beginner-guide-open">1/3 단계부터 시작 →</button>`)}
          <p class="entry-card-sub">어려운 용어 없이, <strong>한 화면 한 질문(1/3 단계)</strong>으로 지원 조건과 내 등급 참고 대학을 차분하게 찾아보세요.</p>

          ${renderBeginnerStepBox()}
        </section>
      </div>

      <!-- 06. 전체 메뉴 · 보조 도구 (접힘 없이 바로 열람) -->
      <section id="sec-paths" class="doc-section stack" aria-label="전체 메뉴 및 입시 도구">
        ${renderDocSectionHead("06", "전체 메뉴 · 입시 도구")}

        <!-- 전체 기능 바로가기 -->
        <div id="sec-links" class="root-aux-tools" role="region" aria-label="전체 기능 바로가기">
          <div class="tree-quick-grid" role="group" aria-label="전체 입시 도구 바로가기">
            <button type="button" class="tree-quick-btn" data-nav="susi">
              <span class="tree-quick-icon">${ICONS.university}</span>
              <span class="tree-quick-copy">
                <strong>수시 입결 자료 탐색</strong>
                <span>수시 ${susiTotal.toLocaleString()}건 · ${susiCampuses}개 캠퍼스 원문 입결·필터</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn" data-nav="jeongsi">
              <span class="tree-quick-icon">${ICONS.exam}</span>
              <span class="tree-quick-copy">
                <strong>정시 입결 자료 탐색</strong>
                <span>정시 ${jeongsiTotal.toLocaleString()}건 · ${jeongsiCampuses}개 캠퍼스 군별·원척도</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn tree-quick-bottomup" data-nav="bottomup">
              <span class="tree-quick-icon">${ICONS.target}</span>
              <span class="tree-quick-copy">
                <strong>목표 대학·학과 역산</strong>
                <span>희망 학과의 2027 요건 · 과거 입결 · 2028 권장과목을 한 화면에서 봐요.</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn" data-nav="ai">
              <span class="tree-quick-icon">${ICONS.checklist}</span>
              <span class="tree-quick-copy">
                <strong>수능최저·단일 학과 상세</strong>
                <span>과목별 수능 등급으로 2027 수능최저 계산·외부 AI 복사</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn" data-nav="converter">
              <span class="tree-quick-icon">${ICONS.swap}</span>
              <span class="tree-quick-copy">
                <strong>공식 석차 계산 · 5↔9 추정</strong>
                <span>교육부 2026 기재요령 9·5등급 공식 석차와 비공식 평균 추정을 따로 계산해요.</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn" data-nav="english">
              <span class="tree-quick-icon">${ICONS.trendingUp}</span>
              <span class="tree-quick-copy">
                <strong>영어 한 등급의 값</strong>
                <span>과목별 등급과 이수단위를 넣어 대학 방식 평균과 영어 1등급 상승 시 변화를 계산해요.</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn tree-quick-calendar" data-nav="calendar">
              <span class="tree-quick-icon">${ICONS.calendar}</span>
              <span class="tree-quick-copy">
                <strong>학생부 달력 (고1·고2·고3)</strong>
                <span>한국 시간 기준 학년별 겹침 달력과 공식 확정·예정 일정을 한눈에 봐요.</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>

            <button type="button" class="tree-quick-btn" data-nav="strategy">
              <span class="tree-quick-icon">${ICONS.compass}</span>
              <span class="tree-quick-copy">
                <strong>입시 전략 참고 · 비교·요약</strong>
                <span>일반 참고 체크리스트와 공식 시행계획 확인 링크를 살펴봐요.</span>
              </span>
              <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>
          </div>
        </div>

        <!-- 두 가지 길 (수시·정시 단계 탐색 유지) -->
        <div class="doc-table-card">
          <table class="doc-table">
            <thead>
              <tr>
                <th scope="col">길</th>
                <th scope="col">중요한 것</th>
                <th scope="col" class="doc-col-num">지원 횟수 · 수록 자료</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" class="doc-row-key">수시</th>
                <td>학교 내신·생기부 · 일반 4년제 최대 6회(과기원 등 특별법·산업대·전문대 예외)</td>
                <td class="doc-col-num tabular">6회 · ${susiTotal.toLocaleString()}건 (${susiCampuses}곳)</td>
              </tr>
              <tr>
                <th scope="row" class="doc-row-key doc-key-accent">정시</th>
                <td>11월 수능 점수 · 가·나·다군 각 1곳 총 3회(군외 특별법·산업대·전문대 예외)</td>
                <td class="doc-col-num tabular">3회 · ${jeongsiTotal.toLocaleString()}건 (${jeongsiCampuses}곳)</td>
              </tr>
            </tbody>
          </table>
        </div>

        <section class="root-path-strip" aria-label="전형별 단계 탐색">
          <div class="tree-main-choices" role="group" aria-label="전형 선택">
            <button type="button" class="tree-hero-btn tree-hero-susi" data-action="tree-choose-path" data-val="susi">
              <div class="tree-hero-top">
                <span class="tree-hero-icon">${ICONS.book}</span>
                <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
              </div>
              <div class="tree-hero-body">
                <span class="tree-hero-name">수시 단계 탐색</span>
                <span class="tree-hero-tagline">내신+생기부로 가는 길</span>
                <span class="tree-hero-hint">일반 4년제 기준 최대 6회 지원(과기원 등 특별법 대학·산업대·전문대는 예외, 대교협 요강 확인).</span>
              </div>
              <div class="tree-hero-foot tabular">입결 자료 ${susiTotal.toLocaleString()}건 · 수록 캠퍼스 ${susiCampuses}곳</div>
            </button>

            <button type="button" class="tree-hero-btn tree-hero-jeongsi" data-action="tree-choose-path" data-val="jeongsi">
              <div class="tree-hero-top">
                <span class="tree-hero-icon">${ICONS.examBig}</span>
                <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
              </div>
              <div class="tree-hero-body">
                <span class="tree-hero-name">정시 단계 탐색</span>
                <span class="tree-hero-tagline">수능 점수로 가는 길</span>
                <span class="tree-hero-hint">일반 4년제 가·나·다군 각 1곳 총 3회 지원(군외 특별법 대학·산업대·전문대는 예외).</span>
              </div>
              <div class="tree-hero-foot tabular">입결 자료 ${jeongsiTotal.toLocaleString()}건 · 수록 캠퍼스 ${jeongsiCampuses}곳</div>
            </button>
          </div>
        </section>

        <p class="tree-footnote">
          ${escapeHtml(off27Summary)} · 대학 정보 ${univDirCount}개 캠퍼스 · 기준일 ${escapeHtml(off27Date)}(요건) / ${escapeHtml(cutoffsDate)}(입결)
        </p>
      </section>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-quick-converter", num: "01", label: "9↔5등급 환산" },
      { id: "sec-score-table", num: "02", label: "성적 대조표" },
      { id: "sec-search", num: "03", label: "학과 찾기" },
      { id: "sec-examples", num: "04", label: "예시 학과" },
      { id: "sec-beginner", num: "05", label: "처음이라면" },
      { id: "sec-paths", num: "06", label: "전체 메뉴" },
    ],
    eyebrow: "입시코치 · 성적 대조표",
    title: "성적 대조표",
    subtitle: "대학·지역과 내신 등급을 넣으면 작년(2026) 50%·70%컷 차이와 올해(2027) 요강 상태를 한 화면에 정리해 드려요.",
    stageClass: "tree-stage dual-entry-stage",
    stageAttrs: `data-mobile-simplified="true" data-beginner-active="${hasBeginnerIntent ? "true" : "false"}"`,
    bodyHtml: rootBody,
  });
}

function renderSusiTypeStep(data) {
  const bodyHtml = `
      <section id="sec-susi-types" class="doc-section" aria-label="수시 세부 전형 선택">
        ${renderDocSectionHead("01", "수시 4가지 전형 고르기")}
        <div class="tree-subtype-grid" role="group" aria-label="수시 세부 전형 선택">
          ${SUSI_SUBTYPES.map((sub) => {
            const count = getTreeCountForSusiType(data, sub.id);
            const hasData = count > 0;
            return `
              <button type="button" class="tree-subtype-btn ${hasData ? "" : "is-prep"}" data-action="tree-choose-susi-type" data-val="${escapeHtml(sub.id)}">
                <div class="tree-subtype-top">
                  <span class="tree-subtype-icon">${ICONS[sub.icon] || ICONS.university}</span>
                  <span class="tree-subtype-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
                </div>
                <div class="tree-subtype-body">
                  <span class="tree-subtype-name">${escapeHtml(sub.title)}</span>
                  <span class="tree-subtype-desc">${escapeHtml(sub.desc)}</span>
                </div>
                <div class="tree-subtype-foot tabular">
                  ${hasData ? `입결 자료 ${count.toLocaleString()}건` : "입결 데이터 준비 중 · 안내 보기"}
                </div>
              </button>
            `;
          }).join("")}
        </div>
      </section>

      <section id="sec-susi-all" class="doc-section tree-escape-wrap">
        ${renderDocSectionHead("02", "전체 입결 바로 보기")}
        <button type="button" class="tree-escape-btn tree-escape-compact" data-action="enter-virtual-mode">
          <span class="tree-escape-icon">${ICONS.compass}</span>
          <span class="tree-escape-text">
            <strong>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</strong>
            <span>전형 상관없이 수시·정시 전체 입결 자료를 자유롭게 탐색할게요.</span>
          </span>
          <span class="tree-escape-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </section>
  `;
  return renderDocShell({
    tocItems: [
      { id: "sec-susi-types", num: "01", label: "수시 전형" },
      { id: "sec-susi-all", num: "02", label: "전체 보기" },
    ],
    topBarHtml: renderProgressBar({ step: "susi-type", path: "susi" }),
    eyebrow: "수시 안내 문서",
    title: "수시 중 어떤 전형인가요?",
    subtitle: "가장 가까운 전형 하나를 눌러 수시 입결 자료와 출처·기준을 살펴보세요.",
    stageClass: "tree-stage",
    bodyHtml,
  });
}

export function renderTreeInputHint(state) {
  const { tree, scale, gpa, pct, engGrade } = state;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const hasEng = typeof engGrade === "number" && Number.isFinite(engGrade);
  if (tree.path === "jeongsi") {
    return `
      <div class="tree-live-hint">
        참고 입력: <strong>${hasPct ? `국·수·탐 평균 ${pct.toFixed(1)}%` : "백분위 미입력"}</strong> · <strong>${hasEng ? `영어 ${engGrade}등급` : "영어 미입력"}</strong> · ${escapeHtml(state.track || "계열 미선택")} (점수 없이도 정시 입결 자료와 출처·기준을 바로 열람할 수 있어요)
      </div>
    `;
  }
  if (!hasGpa) {
    return `
      <div class="tree-live-hint">
        ${scale === "5" || scale === "9" ? `${scale}등급제 평균 내신이 입력되지 않았어요.` : "등급제를 고르세요."} 성적 없이 바로 입결 자료 원문을 탐색하거나 원하면 참고 내신을 입력할 수 있어요.
      </div>
    `;
  }
  if (scale === "5") {
    const conv = convert5To9Range(gpa);
    return `
      <div class="tree-live-hint tabular" data-model-version="${escapeHtml(conv.modelVersion)}">
        5등급제 <strong>${gpa.toFixed(2)}등급</strong>의 9등급 참고 폭은 약 <strong>${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}등급</strong>이에요 (<strong>공식 환산 아님 · 자체 참고 추정</strong>).
      </div>
    `;
  }
  return `
    <div class="tree-live-hint tabular">
      9등급제 <strong>${gpa.toFixed(2)}등급</strong> 참고 입력 — 대학별 환산기준이 확인되지 않은 행은 직접 비교하지 않고 원문 지표만 열람해요.
    </div>
  `;
}

function renderInputStep(state, data) {
  const { scale, gpa, pct, engGrade, track, subjPct, tree } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const hasEng = typeof engGrade === "number" && Number.isFinite(engGrade);

  if (tree.path === "jeongsi") {
    const jBody = `
        <section id="sec-jeongsi-input" class="doc-section tree-input-card" aria-label="정시 수능 백분위 참고 입력">
          ${renderDocSectionHead("01", "수능 백분위 참고 입력 (선택)")}
          <div class="tree-field-group">
            <label class="tree-field-label" for="tree-pct-input">국·수·탐 평균 백분위 (% · 선택 입력)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
                <input id="tree-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${hasPct ? pct.toFixed(1) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="1" aria-label="백분위 1% 올리기">+</button>
            </div>
          </div>

          <details class="tree-details">
            <summary class="details-summary-btn">국어·수학·탐구 과목별로 따로 입력해서 단순 평균 계산하기</summary>
            <div class="inline-controls mt-12">
              <div>
                <label class="field-label-dark" for="tree-pct-kor">국어 백분위</label>
                <input id="tree-pct-kor" type="number" min="0" max="100" value="${subjPct?.kor ?? ""}" placeholder="미입력" class="select-light" data-action="subj-pct" data-subj="kor" />
              </div>
              <div>
                <label class="field-label-dark" for="tree-pct-math">수학 백분위</label>
                <input id="tree-pct-math" type="number" min="0" max="100" value="${subjPct?.math ?? ""}" placeholder="미입력" class="select-light" data-action="subj-pct" data-subj="math" />
              </div>
              <div>
                <label class="field-label-dark" for="tree-pct-inq">탐구 평균 백분위</label>
                <input id="tree-pct-inq" type="number" min="0" max="100" value="${subjPct?.inq ?? ""}" placeholder="미입력" class="select-light" data-action="subj-pct" data-subj="inq" />
              </div>
            </div>
          </details>

          <div class="input-grid-2">
            <div>
              <label class="tree-field-label" for="tree-eng-select">영어 등급 (1~9등급)</label>
              <select id="tree-eng-select" class="select-light select-tall" data-action="set-eng">
                <option value="" ${!hasEng ? "selected" : ""}>미입력</option>
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                  .map((g) => `<option value="${g}" ${engGrade === g ? "selected" : ""}>영어 ${g}등급</option>`)
                  .join("")}
              </select>
            </div>
            <div>
              <span class="tree-field-label">계열</span>
              <div class="segmented segmented-light segmented-3" role="group" aria-label="계열 선택">
                <button type="button" class="seg-btn ${!track ? "is-active" : ""}" data-action="set-track" data-val="" aria-pressed="${!track}">미선택</button>
                <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
                <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
              </div>
            </div>
          </div>

          <div id="tree-input-hint">${renderTreeInputHint(state)}</div>

          <button type="button" class="btn-primary btn-terracotta tree-submit-btn" data-action="tree-show-result">
            <span>정시 입결 자료 탐색 결과 보기 (${(data.cutoffsMeta?.jeongsiTotal || (data.jeongsi || []).length).toLocaleString()}건)</span>
            ${ICONS.chevronRight}
          </button>
          <button type="button" class="mu-secondary-cta mt-10" data-action="open-doc-search">
            <span>점수 없이 대학·학과 검색 문서형으로 이동</span>
          </button>
        </section>
    `;
    return renderDocShell({
      tocItems: [{ id: "sec-jeongsi-input", num: "01", label: "백분위 입력" }],
      topBarHtml: renderProgressBar(tree),
      eyebrow: "정시 안내 문서",
      title: "수능(모의고사) 백분위가 몇 점인가요?",
      subtitle: "국어·수학·탐구 평균 백분위(0~100%)를 참고 입력하거나, 입력 없이 바로 정시 입결 자료를 열람하세요.",
      stageClass: "tree-stage",
      bodyHtml: jBody,
    });
  }

  const isHakjong = tree.susiType === "학종";
  const isNonsul = tree.susiType === "논술";
  const isSilgi = tree.susiType === "실기·특기자";
  const countForType = getTreeCountForSusiType(data, tree.susiType);
  const subTitle = isHakjong
    ? "학생부종합"
    : isNonsul
      ? "논술"
      : isSilgi
        ? "실기·특기자"
        : "학생부교과";
  const questionTitle = isHakjong
    ? "내신 등급과 생기부 강점을 알려 주세요"
    : isNonsul
      ? "내신 등급이 몇 등급인가요? (논술 원문 참고)"
      : isSilgi
        ? "내신 등급이 몇 등급인가요? (실기 원문 참고)"
        : "내신 등급이 몇 등급인가요?";
  const questionSub = isHakjong
    ? "학생부종합(학종)은 서류·세특·과목 선택이 핵심이며 교과 성적은 단순 참고 지표예요."
    : isNonsul
      ? "논술 전형은 대학별 논술 시험과 수능최저가 핵심이에요. 공개된 입결 원문을 열람합니다."
      : isSilgi
        ? "실기·특기자 전형은 실기 성적 비중이 매우 커요. 공개된 입결 원문을 열람합니다."
        : "대학별 반영교과·수능최저 기준을 확인하며 수시 입결 자료와 출처·기준을 탐색해요.";

  const sBody = `
      <section id="sec-susi-input" class="doc-section tree-input-card" aria-label="${escapeHtml(subTitle)} 참고 내신 입력">
        ${renderDocSectionHead("01", `${subTitle} 참고 내신 입력 (선택)`)}
        <div class="input-grid-2">
          <div>
            <span class="tree-field-label">내신 체제 (${escapeHtml(COHORT_SCALE_GUIDE)})</span>
            <div class="segmented segmented-light" role="group" aria-label="내신 체제 선택">
              <button type="button" class="seg-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5" aria-pressed="${scale === "5"}">5등급제</button>
              <button type="button" class="seg-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9" aria-pressed="${scale === "9"}">9등급제</button>
            </div>
          </div>

          <div>
            <span class="tree-field-label">계열</span>
            <div class="segmented segmented-light segmented-3" role="group" aria-label="계열 선택">
              <button type="button" class="seg-btn ${!track ? "is-active" : ""}" data-action="set-track" data-val="" aria-pressed="${!track}">미선택</button>
              <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
              <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
            </div>
          </div>
        </div>

        <div class="tree-field-group">
          <label class="tree-field-label" for="tree-gpa-input">내 평균 내신 (${scale === "5" || scale === "9" ? `${scale}등급제, 1.00~${maxGpa.toFixed(2)}` : "등급제를 고르세요"} · 선택 입력)</label>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
            <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
              <input id="tree-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="미입력" inputmode="decimal" data-action="input-gpa" />
              <span class="big-input-unit">등급</span>
            </div>
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
          </div>
        </div>

        <div id="tree-input-hint">${renderTreeInputHint(state)}</div>

        ${
          isHakjong
            ? `
          <div class="tree-field-group">
            <span class="tree-field-label">생기부 강점 체크 (정성 참고용 · 선택 사항)</span>
            <div class="tree-strength-grid" role="group" aria-label="생기부 강점 체크">
              ${HAKJONG_STRENGTHS.map((item) => {
                const checked = tree.hakjongStrengths.includes(item.id);
                return `
                  <button type="button" class="tree-strength-card ${checked ? "is-checked" : ""}" data-action="tree-toggle-strength" data-val="${escapeHtml(item.id)}" aria-pressed="${checked}">
                    <span class="tree-check-box" aria-hidden="true">${checked ? ICONS.check : ""}</span>
                    <span class="tree-strength-copy">
                      <strong>${escapeHtml(item.title)}</strong>
                      <span>${escapeHtml(item.desc)}</span>
                    </span>
                  </button>
                `;
              }).join("")}
            </div>
          </div>
        `
            : ""
        }

        <button type="button" class="btn-primary tree-submit-btn" data-action="tree-show-result">
          <span>${escapeHtml(subTitle)} 입결 자료 탐색 결과 보기 (${countForType.toLocaleString()}건)</span>
          ${ICONS.chevronRight}
        </button>
        <button type="button" class="mu-secondary-cta mt-10" data-action="open-doc-search">
          <span>점수 없이 대학·학과 검색 문서형으로 이동</span>
        </button>
      </section>
  `;
  return renderDocShell({
    tocItems: [{ id: "sec-susi-input", num: "01", label: "내신 입력" }],
    topBarHtml: renderProgressBar(tree),
    eyebrow: `수시 · ${subTitle}`,
    title: questionTitle,
    subtitle: escapeHtml(questionSub),
    stageClass: "tree-stage",
    bodyHtml: sBody,
  });
}

export function renderTreePrepDynamicArea(state, data) {
  const { tree } = state;
  const univs = filterPrepUniversities(data.universities, tree.prepRegion, tree.prepQuery);
  const limit = tree.prepLimit || 16;
  const visible = univs.slice(0, limit);

  return `
    <div class="section-head-between">
      <h2 class="section-title no-margin">전국 대학 입학처 바로가기 (${univs.length}개 캠퍼스)</h2>
      ${
        tree.prepRegion !== "전체" || tree.prepQuery
          ? `<button type="button" class="link-btn" data-action="tree-prep-reset">조건 초기화</button>`
          : ""
      }
    </div>

    ${
      visible.length === 0
        ? `<div class="card empty-state-card" data-empty-bridge="doc-search">
            <p class="empty-state-title">조건에 맞는 대학이 없어요.</p>
            <p class="source-caption no-margin">검색어를 지우거나 지역을 '전체'로 바꾸고, 대학·학과 검색 문서형에서 바로 찾아보세요.</p>
            <div class="empty-actions">
              <button type="button" class="btn-primary" data-action="open-doc-search" data-query="${escapeHtml(tree.prepQuery || "")}">대학·학과 검색 문서형으로 이동 →</button>
              <button type="button" class="btn-secondary" data-action="tree-prep-reset">조건 초기화</button>
            </div>
          </div>`
        : `<div class="pending-grid">
            ${visible
              .map(
                (u) => `
              <div class="pending-card">
                <div>
                  <div class="pending-univ-name">${escapeHtml(formatCampusName(u))}</div>
                  <div class="source-caption">${escapeHtml(u.region)} · ${escapeHtml(u.sido)} · ${escapeHtml(u.type)}</div>
                </div>
                ${renderSafeExternalLink(u.admissionUrl, "입학처", {
                  className: "link-btn tree-link-btn",
                  ariaLabel: `${u.name} 입학처 새 창에서 열기`,
                  innerHtml: `<span>입학처</span>${ICONS.externalLink}`,
                })}
              </div>`
              )
              .join("")}
          </div>`
    }

    ${
      univs.length > limit
        ? `<button type="button" class="btn-secondary no-print full-width" data-action="tree-prep-more">
            대학 입학처 더 보기 (${univs.length - limit}개 남음)
          </button>`
        : ""
    }
  `;
}

function renderPrepResultStep(state, data) {
  const { tree } = state;
  const info = PREP_TYPE_INFO[tree.susiType] || {
    title: `${tree.susiType} 전형 입결 데이터는 준비 중이에요`,
    badge: "데이터 준비 중",
    whatIsIt: "해당 전형의 입결 데이터가 아직 로드되지 않았어요.",
    whyPending: "지어낸 숫자를 넣지 않기 위해 '준비 중'으로 안내하고 있어요.",
    howToCheck: "아래 대학 입학처 바로가기에서 공식 모집요강과 입시결과 원문을 확인해 주세요.",
  };

  const prepBody = `
      <section id="sec-prep-explain" class="doc-section card stack" aria-label="${escapeHtml(tree.susiType)} 쉬운 설명">
        ${renderDocSectionHead("01", `${tree.susiType} 전형 안내`)}
        <div class="doc-table-card">
          <table class="doc-table">
            <tbody>
              <tr>
                <th scope="row" class="doc-row-key">어떤 전형인가요</th>
                <td>${escapeHtml(info.whatIsIt)}</td>
              </tr>
              <tr>
                <th scope="row" class="doc-row-key">왜 숫자가 없나요</th>
                <td>${escapeHtml(info.whyPending)}</td>
              </tr>
              <tr>
                <th scope="row" class="doc-row-key">확인하는 방법</th>
                <td>${escapeHtml(info.howToCheck)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="sec-prep-univs" class="doc-section card stack" aria-label="대학 입학처 링크 찾기">
        ${renderDocSectionHead("02", "대학 입학처 바로가기")}
        <div class="search-input-wrap no-print">
          ${ICONS.search}
          <label class="sr-only" for="tree-prep-search">대학명 또는 초성 검색</label>
          <input type="search" id="tree-prep-search" class="search-input" value="${escapeHtml(tree.prepQuery)}" placeholder="관심 대학명·초성 검색 (예: 경북대, 건국대, ㅂㅅㄷ)" data-action="tree-prep-search" />
          <button type="button" id="tree-prep-search-clear" class="search-clear-btn" data-action="tree-prep-clear-search" aria-label="검색어 지우기" ${tree.prepQuery ? "" : "hidden"}>×</button>
        </div>

        <div class="region-scroll no-print" role="group" aria-label="대학 권역 선택">
          ${TREE_REGIONS.map(
            (r) =>
              `<button type="button" class="filter-chip ${tree.prepRegion === r ? "is-active" : ""}" data-action="tree-prep-region" data-val="${r}" aria-pressed="${tree.prepRegion === r}">${r}</button>`
          ).join("")}
        </div>

        <div id="tree-result-dynamic" class="stack">
          ${renderTreePrepDynamicArea(state, data)}
        </div>
      </section>

      <div id="sec-prep-links" class="doc-section">
        ${renderExternalLinksSection("susi", { susiType: tree.susiType })}
      </div>

      <div class="tree-result-footer-actions no-print" data-empty-bridge="doc-search">
        <button type="button" class="btn-primary" data-action="open-doc-search">
          <span>대학·학과 검색 문서형으로 바로 찾기 →</span>
        </button>
        <button type="button" class="btn-secondary" data-action="tree-back">다른 수시 전형 고르기</button>
        <button type="button" class="btn-secondary" data-action="tree-reset">처음으로 돌아가기</button>
        <button type="button" class="btn-secondary" data-action="enter-virtual-mode">
          <span>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</span>
        </button>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-prep-explain", num: "01", label: "전형 안내" },
      { id: "sec-prep-univs", num: "02", label: "입학처 목록" },
      { id: "sec-prep-links", num: "03", label: "공식 링크" },
    ],
    topBarHtml: renderProgressBar(tree),
    eyebrow: `수시 · ${tree.susiType}`,
    title: info.title,
    subtitle: "지어낸 숫자는 넣지 않고, 쉬운 설명과 대학 입학처 공식 링크를 먼저 안내해 드려요.",
    badgeText: info.badge,
    stageClass: "tree-stage",
    bodyHtml: prepBody,
  });
}

export function renderTreeResultDynamicArea(state, data) {
  const { tree } = state;
  const loadStatus = data?._loadStatus || {};

  if (tree.path === "jeongsi" && loadStatus.jeongsi?.status === "error") {
    return renderPartialErrorCard("jeongsi", "정시 입결 자료", loadStatus.jeongsi.error);
  }
  if (tree.path === "susi" && loadStatus.susi?.status === "error") {
    return renderPartialErrorCard("susi", "수시 입결 자료", loadStatus.susi.error);
  }

  if (tree.path === "susi" && !hasTreeDataForSusiType(data.susi, tree.susiType, data.cutoffsMeta)) {
    return renderTreePrepDynamicArea(state, data);
  }

  const isJeongsi = tree.path === "jeongsi";
  const res = isJeongsi ? evaluateTreeJeongsi(state, data) : evaluateTreeSusi(state, data);

  const tileLabels = [
    ["above", "● 과거 기준 위"],
    ["near", "◆ 과거 기준 근처"],
    ["below_near", "▲ 과거 기준 다소 아래"],
    ["below", "★ 과거 기준 아래"],
  ];

  const limit = tree.limit || 30;
  const visible = res.filtered.slice(0, limit);
  const hasFilter =
    tree.region !== "전체" ||
    (tree.year && tree.year !== "전체") ||
    tree.tier !== "전체" ||
    (isJeongsi && tree.group !== "전체") ||
    !tree.onlyMyTrack ||
    Boolean(tree.query) ||
    (tree.campus && tree.campus !== "전체") ||
    (tree.eligibility && tree.eligibility !== "전체") ||
    (tree.statKind && tree.statKind !== "전체") ||
    (tree.unit && tree.unit !== "전체") ||
    (tree.sampleStatus && tree.sampleStatus !== "전체");

  const yearDistHtml =
    res.yearSummary && res.yearSummary.years.length > 0
      ? `<div class="year-summary-strip" aria-label="수록 입결 학년도 분포">
          <span class="year-summary-label">학년도 구분</span>
          ${res.yearSummary.years
            .map((y) => {
              const ym = getDataYearMeta(y);
              return `<span class="year-badge year-badge-${ym.tone} tabular">${escapeHtml(ym.label)} ${res.yearSummary.counts[y].toLocaleString()}건</span>`;
            })
            .join("")}
          <span class="source-caption tabular">· 수록 캠퍼스 ${res.campusCount}곳</span>
        </div>`
      : "";

  return `
    ${
      res.tierCounts.comparableTotal > 0
        ? `<div class="tier-summary-grid no-print" role="group" aria-label="동일 공식 확인 행 구간별 필터">
            ${tileLabels
              .map(([k, label]) => {
                const cnt = res.tierCounts[k];
                const selected = tree.tier === k;
                return `
                  <button type="button" class="tier-tile tier-tile-${k} ${selected ? "is-selected" : ""}" data-action="tree-tier" data-val="${selected ? "전체" : k}" aria-pressed="${selected}">
                    <span class="tier-badge badge-${k}">${label}</span>
                    <span class="tier-count">${cnt}건</span>
                  </button>
                `;
              })
              .join("")}
          </div>`
        : ""
    }

    <div class="status-chips-row no-print" role="group" aria-label="비교 불가·경계 보류·컷 미공개 필터">
      <button type="button" class="link-btn ${tree.tier === "uncomparable" ? "is-active" : ""}" data-action="tree-tier" data-val="${tree.tier === "uncomparable" ? "전체" : "uncomparable"}">
        ○ 직접 비교 불가 · 단순 참고 ${res.tierCounts.uncomparable.toLocaleString()}건
      </button>
      ${
        res.tierCounts.boundary_hold > 0
          ? `<button type="button" class="link-btn ${tree.tier === "boundary_hold" ? "is-active" : ""}" data-action="tree-tier" data-val="${tree.tier === "boundary_hold" ? "전체" : "boundary_hold"}">
              ◈ 경계 · 단일 판정 보류 ${res.tierCounts.boundary_hold}건
            </button>`
          : ""
      }
      <button type="button" class="link-btn ${tree.tier === "pending" ? "is-active" : ""}" data-action="tree-tier" data-val="${tree.tier === "pending" ? "전체" : "pending"}">
        – 컷 미공개 ${res.tierCounts.pending.toLocaleString()}건
      </button>
    </div>

    ${yearDistHtml}

    <section aria-label="입결 자료 탐색 결과 목록">
      <div class="section-head-between mb-12">
        <h2 class="section-title no-margin">입결 자료 탐색 결과 (${res.filtered.length.toLocaleString()}건 · 수록 캠퍼스 ${res.campusCount}곳)</h2>
        <div class="inline-actions-wrap no-print">
          ${tree.tier !== "전체" ? `<button type="button" class="link-btn" data-action="tree-tier" data-val="전체">구간 필터 해제</button>` : ""}
          ${hasFilter ? `<button type="button" class="link-btn" data-action="tree-reset-filters">필터 초기화</button>` : ""}
        </div>
      </div>

      ${
        visible.length === 0
          ? `<div class="card empty-state-card" data-empty-bridge="doc-search">
              <p class="empty-state-title">조건에 맞는 입결 자료 행이 없어요.</p>
              <p class="source-caption no-margin">빈 화면에서 멈추지 않도록 대학·학과 검색 문서형으로 바로 찾거나 필터를 초기화해 보세요.</p>
              <div class="empty-actions">
                <button type="button" class="btn-primary" data-action="open-doc-search" data-query="${escapeHtml(tree.query || "")}">대학·학과 검색 문서형으로 찾기 →</button>
                ${tree.onlyMyTrack ? `<button type="button" class="btn-secondary" data-action="tree-relax-track">문과·이과 전체로 넓히기</button>` : ""}
                ${hasFilter ? `<button type="button" class="btn-secondary" data-action="tree-reset-filters">필터 전체 초기화</button>` : ""}
              </div>
            </div>`
          : `<div class="results-list">
              ${visible
                .map((item) =>
                  renderCutoffCard(item, state, isJeongsi ? "jeongsi" : "susi", tree.query)
                )
                .join("")}
            </div>`
      }

      ${
        res.filtered.length > limit
          ? `<div class="mt-16 no-print">
              <button type="button" class="btn-secondary full-width" data-action="tree-load-more">
                더 보기 (${(res.filtered.length - limit).toLocaleString()}건 남음)
              </button>
            </div>`
          : ""
      }
    </section>
  `;
}

function renderVerdictResultStep(state, data) {
  const { tree, scale, gpa, pct, engGrade, track } = state;
  const isJeongsi = tree.path === "jeongsi";
  const isHakjong = !isJeongsi && tree.susiType === "학종";
  const isNonsul = !isJeongsi && tree.susiType === "논술";
  const isSilgi = !isJeongsi && tree.susiType === "실기·특기자";
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  const hasPct = typeof pct === "number" && Number.isFinite(pct);
  const hasEng = typeof engGrade === "number" && Number.isFinite(engGrade);

  const title = isJeongsi
    ? "정시 입결 자료 탐색 결과"
    : isHakjong
      ? "수시 학생부종합(학종) 입결 자료 탐색 결과"
      : isNonsul
        ? "수시 논술 입결 자료 탐색 결과"
        : isSilgi
          ? "수시 실기·특기자 입결 자료 탐색 결과"
          : "수시 학생부교과 입결 자료 탐색 결과";

  const typeFilterLabel = isHakjong
    ? "학생부종합만 보기"
    : isNonsul
      ? "논술만 보기"
      : isSilgi
        ? "실기·특기자만 보기"
        : "학생부교과만 보기";

  const summaryLine = isJeongsi
    ? `참고 입력: ${hasPct ? `국·수·탐 평균 ${pct.toFixed(1)}%` : "백분위 미입력"} · ${hasEng ? `영어 ${engGrade}등급` : "영어 미입력"} · ${track}`
    : `참고 입력: ${scale === "5" || scale === "9" ? `${scale}등급제` : "등급제를 고르세요"} ${hasGpa ? `${gpa.toFixed(2)}등급` : "미입력"} · ${track} · ${typeFilterLabel}`;

  const strengthSummary = isHakjong ? summarizeHakjongStrengths(tree.hakjongStrengths) : null;

  const resultBody = `
      ${
        isHakjong && strengthSummary
          ? `
        <section class="card tree-strength-summary" aria-label="생기부 강점 체크 요약">
          <div class="strength-headline">${escapeHtml(strengthSummary.headline)}</div>
          <p class="strength-advice">${escapeHtml(strengthSummary.advice)}</p>
          ${
            strengthSummary.checkedItems.length > 0
              ? `<ul class="tree-strength-list">
                  ${strengthSummary.checkedItems.map((s) => `<li>✓ ${escapeHtml(s.title)}</li>`).join("")}
                </ul>`
              : ""
          }
          <p class="source-caption mt-8">
            <strong>학종 안내</strong> — ${escapeHtml(GLOSSARY.hakjongTop.plain)}
          </p>
        </section>
      `
          : ""
      }

      <details class="guide-disclosure no-print">
        <summary>이 화면 입결 숫자 읽는 법 보기</summary>
        <div class="guide-disclosure-body">
          ${
            isHakjong
              ? `<p class="no-margin">학종은 내신 숫자로 정량 비교하지 않고 <strong>교과 성적 참고</strong>로만 원문 지표를 보여드려요. 아래 2027 학종 서류평가 요소·비율을 함께 확인하세요.</p>`
              : isNonsul
                ? `<p class="no-margin">논술은 논술고사와 수능최저가 핵심이에요. 내신 컷은 <strong>단순 참고</strong>로 열람하고 컷이 빈 학과는 <strong>컷 미공개</strong>로 표시해요.</p>`
                : isSilgi
                  ? `<p class="no-margin">실기·특기자 전형은 실기 비중이 매우 크므로 내신 컷은 <strong>단순 참고</strong>로만 확인해 주세요.</p>`
                  : `<p class="no-margin">${escapeHtml(GLOSSARY.comparisonPolicy.plain)}</p>`
          }
        </div>
      </details>

      <section id="sec-tree-filter" class="doc-section filter-panel no-print" aria-label="결과 필터">
        ${renderDocSectionHead("01", "검색 · 조건 필터")}
        <div class="search-input-wrap">
          ${ICONS.search}
          <label class="sr-only" for="tree-result-search">대학명, 학과명, 초성 복합 검색</label>
          <input type="search" id="tree-result-search" class="search-input" value="${escapeHtml(tree.query)}" placeholder="복합·초성 검색 (예: 평택대 글로벌자율전공, 광운대 전자공학, ㄱㅂㄷ)" data-action="tree-search" />
          <button type="button" id="tree-result-search-clear" class="search-clear-btn" data-action="tree-clear-search" aria-label="검색어 지우기" ${tree.query ? "" : "hidden"}>×</button>
        </div>

        <div>
          <span class="field-label-dark">지역 선택 (전국 8권역)</span>
          <div class="region-scroll" role="group" aria-label="지역 필터">
            ${TREE_REGIONS.map(
              (r) =>
                `<button type="button" class="filter-chip ${tree.region === r ? "is-active" : ""}" data-action="tree-region" data-val="${r}" aria-pressed="${tree.region === r}">${r}</button>`
            ).join("")}
          </div>
        </div>

        <div class="inline-controls">
          ${
            isJeongsi
              ? `<div>
                  <label class="field-label-dark" for="tree-group-select">모집군</label>
                  <select id="tree-group-select" class="select-light" data-action="tree-group">
                    <option value="전체" ${tree.group === "전체" ? "selected" : ""}>가·나·다군 전체</option>
                    <option value="가" ${tree.group === "가" ? "selected" : ""}>가군만</option>
                    <option value="나" ${tree.group === "나" ? "selected" : ""}>나군만</option>
                    <option value="다" ${tree.group === "다" ? "selected" : ""}>다군만</option>
                    <option value="군외" ${tree.group === "군외" ? "selected" : ""}>군외 (과기원 등)</option>
                    <option value="미표기" ${tree.group === "미표기" ? "selected" : ""}>군 미표기</option>
                  </select>
                </div>`
              : ""
          }
          <div>
            <label class="field-label-dark" for="tree-year-select">입결 학년도 구분</label>
            <select id="tree-year-select" class="select-light" data-action="tree-year">
              <option value="전체" ${!tree.year || tree.year === "전체" ? "selected" : ""}>전체 학년도 (2026·2025·2024)</option>
              <option value="2026" ${String(tree.year) === "2026" ? "selected" : ""}>2026학년도만</option>
              <option value="2025" ${String(tree.year) === "2025" ? "selected" : ""}>2025학년도 자료만</option>
              <option value="2024" ${String(tree.year) === "2024" ? "selected" : ""}>2024학년도 자료만</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="tree-track-select">계열 보기</label>
            <select id="tree-track-select" class="select-light" data-action="tree-track-toggle">
              <option value="mine" ${tree.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track || "미선택")}·공통)만</option>
              <option value="all" ${!tree.onlyMyTrack ? "selected" : ""}>문과·이과 전체 보기</option>
            </select>
          </div>
        </div>

        ${renderAdvancedFilterPanel("tree", tree, isJeongsi ? "jeongsi" : "susi")}
      </section>

      <div id="sec-tree-list" class="doc-section">
        ${renderDocSectionHead("02", "입결 자료 목록")}
        <div id="tree-result-dynamic" class="stack">
          ${renderTreeResultDynamicArea(state, data)}
        </div>
      </div>

      ${isHakjong ? renderHolisticReviewSection(data.holisticReview, state.holisticUnivFilter || "전체") : ""}

      <div id="sec-tree-links" class="doc-section">
        ${renderExternalLinksSection(isJeongsi ? "jeongsi" : "susi", { susiType: tree.susiType })}
      </div>

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-secondary" data-action="tree-open-virtual-detail">
          <span>자유 탐색 목록에서 자세히 보기</span>
        </button>
        <button type="button" class="btn-primary" data-nav="summary">
          ${ICONS.report}
          <span>요약·비교 카드 보기 (요약 ${getSummaryCompareCounts(state).savedCount} · 비교 ${getSummaryCompareCounts(state).effectiveCompareCount})</span>
        </button>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-tree-filter", num: "01", label: "검색·필터" },
      { id: "sec-tree-list", num: "02", label: "입결 목록" },
      { id: "sec-tree-links", num: "03", label: "공식 링크" },
    ],
    topBarHtml: renderProgressBar(tree),
    eyebrow: isJeongsi ? "정시 · 과거 지표 참고" : `수시 · ${typeFilterLabel}`,
    title,
    subtitle: `${escapeHtml(summaryLine)} · 대학별 환산기준 미확인 행은 직접 비교 불가로 원문 지표만 열람합니다.`,
    headerActionsHtml: `
      <button type="button" class="doc-action-btn" data-action="tree-edit-input">성적 다시 입력</button>
      <button type="button" class="doc-action-btn" data-action="tree-reset">처음으로</button>
    `,
    stageClass: "tree-stage",
    bodyHtml: resultBody,
  });
}

export function renderTreeView(state, data) {
  const step = state.tree?.step || "root";

  if (step === "beginner-guide") {
    return renderBeginnerGuideStep(state);
  }
  if (step === "grade-guide") {
    return renderGradeGuideStep(state, data);
  }
  if (step === "root") {
    return renderRootStep(state, data);
  }
  if (step === "susi-type") {
    return renderSusiTypeStep(data);
  }
  if (step === "input") {
    return renderInputStep(state, data);
  }
  if (state.tree.path === "susi" && !hasTreeDataForSusiType(data.susi, state.tree.susiType, data.cutoffsMeta)) {
    return renderPrepResultStep(state, data);
  }
  return renderVerdictResultStep(state, data);
}
