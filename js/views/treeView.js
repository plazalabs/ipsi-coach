/**
 * 첫 화면 두 입구(바로 검색 / 처음이라면) 및 단계별 입시 트리 뷰
 * (P0-01 / P0-02 / P0-03 / P1-06 / P2-07 / P2-08 / 벤치마크24 P1)
 *
 * - 첫 화면 기본 제목: "어떤 대학·학과가 궁금한가요?"
 * - 좌우(데스크톱) / 세로(모바일) 두 입구:
 *   1) 바로 검색 (아는 학생): 학년·성적·로그인·수시/정시 선선택 없이 즉시 검색 -> 통합 전형 상세로 진입
 *   2) 처음이라면 (처음인 학생): 갈 학과 찾기 / 지원 조건 알기 / 아직 모르겠어요 -> 쉬운 질문 1~2개 -> 같은 전형 상세로 수렴
 * - 기존 입시 트리 단계(susi-type / input / result)와 6회/3회 예외 안내를 함께 보존
 * - 인라인 style 속성 0건 (엄격 CSP)
 */

import { convert5To9Range, COHORT_SCALE_GUIDE } from "../core/converter.js";
import { getDataYearMeta } from "../core/evaluator.js";
import {
  TREE_REGIONS,
  SUSI_SUBTYPES,
  HAKJONG_STRENGTHS,
  PREP_TYPE_INFO,
  hasTreeDataForSusiType,
  getTreeCountForSusiType,
  summarizeHakjongStrengths,
  evaluateTreeSusi,
  evaluateTreeJeongsi,
  filterPrepUniversities,
} from "../core/tree.js";
import {
  POPULAR_TARGETS,
  buildTargetCatalog,
  searchTargetCatalog,
} from "../core/bottomup.js";
import { highlightSearchMatches } from "../core/search.js";
import { getSummaryCompareCounts } from "../core/summary.js";
import { renderSafeExternalLink, sanitizeRowId, sanitizeUnivId } from "../core/security.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { renderHolisticReviewSection } from "./holisticReviewSection.js";
import {
  clampPctClass,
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

const BEGINNER_INTEREST_EXAMPLES = Object.freeze({
  stem: {
    label: "자연·공학·물리",
    items: [
      { univId: "u_135", dept: "물리학과", title: "연세대(서울) 물리학과", note: "2027 추천형 요건(학교장 추천 필수) · 2026 입결 따로 확인" },
      { univId: "u_039", dept: "전자공학과", title: "광운대 전자공학과", note: "논술 원문 6쪽 대조 · 정시 70%컷 영수증" },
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
      { univId: "u_036", dept: "초등교육과", title: "광주교대 초등교육과", note: "대학 원문(평균·80%)과 2차 집계(70%) 출처 구분" },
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
    return `
      <div class="quick-examples-wrap">
        <span class="source-caption">바로 열어보기 (클릭 1번으로 2027 요건 · 2026 입결 영수증 확인):</span>
        <div class="quick-example-chips">
          ${POPULAR_TARGETS.slice(0, 4)
            .map(
              (t) =>
                `<button type="button" class="quick-chip-btn" data-action="bu-jump-target" data-origin="direct" data-univ-id="${escapeHtml(t.univId)}" data-dept="${escapeHtml(t.dept)}">${escapeHtml(t.label)}</button>`
            )
            .join("")}
        </div>
      </div>
    `;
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

  const catalog = getRootCatalog(data);
  const hits = searchTargetCatalog(catalog, query, 12);
  if (hits.length === 0) {
    return `
      <div class="quick-empty-box">
        <p class="source-caption no-margin">
          "${escapeHtml(query)}"에 맞는 모집단위를 찾지 못했어요. 대학명·학과·전형명을 띄어 써 보세요(예: 연세대 물리학과 추천형, 광운대 전자공학 논술).
        </p>
        <button type="button" class="link-btn mt-8" data-action="root-quick-clear">검색어 지우기</button>
      </div>
    `;
  }

  return `
    <div class="quick-hits-head">
      <span class="source-caption">검색 결과 ${hits.length}건 (한 번 누르면 캠퍼스·학년도·전형 상세로 바로 열려요)</span>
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
                <div class="bu-search-item-univ">${highlightSearchMatches(item.displayUniv, query)} · ${escapeHtml(item.region)}</div>
                <div class="bu-search-item-dept">${highlightSearchMatches(item.dept, query)}</div>
                ${
                  item.matchedRow
                    ? `<div class="bu-search-item-match">일치 전형: ${highlightSearchMatches(item.matchedRow.admissionName, query)}</div>`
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
  `;
}

function renderBeginnerStepBox(tree) {
  const intent = tree.beginnerIntent || null;
  const interest = tree.beginnerInterest || "stem";

  if (!intent) {
    return `
      <div class="beginner-intent-list" role="group" aria-label="처음인 학생 시작 질문">
        <button type="button" class="beginner-choice-btn" data-action="beginner-intent" data-val="check_eligibility" data-beginner-entry="check_eligibility">
          <div>
            <strong>지원 조건을 알고 싶어요</strong>
            <span>추천 필요 여부·지원 자격을 과거 입결보다 먼저 확인해요.</span>
          </div>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="beginner-choice-btn" data-action="beginner-intent" data-val="find_major" data-beginner-entry="find_major">
          <div>
            <strong>갈 학과를 찾고 싶어요</strong>
            <span>관심 분야 예시 학과로 전형과 과목을 쉽게 봐요.</span>
          </div>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="beginner-choice-btn" data-action="beginner-intent" data-val="not_sure" data-beginner-entry="not_sure">
          <div>
            <strong>아직 모르겠어요</strong>
            <span>점수 없이 예시 학과 1개를 먼저 눌러 감을 잡아요.</span>
          </div>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>
    `;
  }

  if (intent === "find_major") {
    const activeGroup = BEGINNER_INTEREST_EXAMPLES[interest] || BEGINNER_INTEREST_EXAMPLES.stem;
    return `
      <div class="beginner-followup" data-beginner-step="find_major">
        <div class="beginner-followup-head">
          <strong>1단계 · 어떤 분야가 끌리나요?</strong>
          <button type="button" class="link-btn" data-action="beginner-intent" data-val="">처음 질문</button>
        </div>
        <div class="region-scroll" role="group" aria-label="관심 계열 선택">
          ${Object.entries(BEGINNER_INTEREST_EXAMPLES)
            .map(
              ([key, grp]) =>
                `<button type="button" class="filter-chip ${interest === key ? "is-active" : ""}" data-action="beginner-interest" data-val="${key}" aria-pressed="${interest === key}">${escapeHtml(grp.label)}</button>`
            )
            .join("")}
        </div>
        <p class="source-caption no-margin">2단계 · 아래 예시 학과를 누르면 같은 전형 상세 화면에서 지원 조건과 다음 행동부터 보여드려요.</p>
        <div class="beginner-target-list">
          ${activeGroup.items
            .map(
              (item) => `
            <button type="button" class="beginner-target-btn" data-action="bu-jump-target" data-origin="beginner" data-univ-id="${escapeHtml(item.univId)}" data-dept="${escapeHtml(item.dept)}">
              <div>
                <strong>${escapeHtml(item.title)}</strong>
                <span>${escapeHtml(item.note)}</span>
              </div>
              <span aria-hidden="true">${ICONS.chevronRight}</span>
            </button>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  if (intent === "check_eligibility") {
    return `
      <div class="beginner-followup" data-beginner-step="check_eligibility">
        <div class="beginner-followup-head">
          <strong>지원 조건부터 확인해 볼까요?</strong>
          <button type="button" class="link-btn" data-action="beginner-intent" data-val="">처음 질문</button>
        </div>
        <p class="source-caption no-margin">
          과거 컷 숫자보다 <strong>올해 지원 자격(예: 학교장 추천 필요 여부·졸업연도·전형 유형)</strong>을 먼저 확인해야 안전해요.
        </p>
        <div class="beginner-target-list">
          <button type="button" class="beginner-target-btn" data-action="bu-jump-target" data-origin="beginner" data-univ-id="u_135" data-dept="물리학과" data-row-id="susi_17035" data-track-kind="gyogwa">
            <div>
              <strong>예시: 연세대(서울) 물리학과 (2027 추천형 요건 확인)</strong>
              <span>첫 줄에서 '학교장 추천 필요' 여부와 학교에 물어볼 질문을 먼저 확인해요.</span>
            </div>
            <span aria-hidden="true">${ICONS.chevronRight}</span>
          </button>
          <button type="button" class="beginner-target-btn" data-action="bu-jump-target" data-origin="beginner" data-univ-id="u_039" data-dept="전자공학과">
            <div>
              <strong>예시: 광운대 전자공학과 (논술 · 정시 기준 확인)</strong>
              <span>논술 환산점수 70% 위치 등급 정의와 정시 70%컷 영수증을 확인해요.</span>
            </div>
            <span aria-hidden="true">${ICONS.chevronRight}</span>
          </button>
        </div>
        <div class="beginner-path-row">
          <button type="button" class="btn-secondary" data-action="tree-choose-path" data-val="susi">수시 전형별 안내 보기</button>
          <button type="button" class="btn-secondary" data-action="tree-choose-path" data-val="jeongsi">정시 전형별 안내 보기</button>
        </div>
      </div>
    `;
  }

  // intent === "not_sure"
  return `
    <div class="beginner-followup" data-beginner-step="not_sure">
      <div class="beginner-followup-head">
        <strong>괜찮아요, 내 점수 없이 예시 1개로 감을 잡아 볼게요</strong>
        <button type="button" class="link-btn" data-action="beginner-intent" data-val="">처음 질문</button>
      </div>
      <p class="source-caption no-margin">
        먼저 예시 학과 한 곳을 눌러 <strong>올해 지원 조건 → 과거 입결 영수증 → 학교에 물어볼 질문</strong> 순서를 체험해 보세요.
      </p>
      <div class="beginner-target-list">
        <button type="button" class="beginner-target-btn is-highlighted" data-action="bu-jump-target" data-origin="beginner" data-univ-id="u_135" data-dept="물리학과">
          <div>
            <strong>예시 1번 눌러보기: 연세대(서울) 물리학과</strong>
            <span>학교장 추천 필요 → 과거 수치 뜻(입결 영수증) → 학교에 문의할 질문까지 한 화면에!</span>
          </div>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>
      <div class="beginner-path-row">
        <button type="button" class="btn-secondary" data-action="tree-choose-path" data-val="susi">수시(내신+생기부) 알아보기</button>
        <button type="button" class="btn-secondary" data-action="tree-choose-path" data-val="jeongsi">정시(수능) 알아보기</button>
      </div>
    </div>
  `;
}

function renderRootStep(state, data) {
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
      <!-- 모바일 첫 화면 상단 빠른 시작 바 (스크롤 없이 첫 화면 노출) -->
      <div class="mobile-first-entry-bar" role="group" aria-label="처음인 학생 빠른 시작">
        <button type="button" class="mobile-entry-pill mobile-entry-pill-primary" data-action="beginner-intent" data-val="check_eligibility" data-mobile-eligibility-entry="true">
          <span>지원 조건 먼저 보기</span>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <button type="button" class="mobile-entry-pill" data-action="beginner-intent" data-val="find_major">
          <span>갈 학과 찾기</span>
          <span aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>

      <!-- 두 입구 (문서형 01 바로 찾기 · 02 처음 시작) -->
      <div class="dual-entry-grid" role="region" aria-label="두 가지 시작 입구">
        <!-- 입구 1: 아는 학생 - 바로 검색 -->
        <section id="sec-search" class="doc-section entry-card entry-card-direct" data-entry-panel="direct" aria-label="바로 검색">
          ${ICONS.artHorizon}
          ${renderDocSectionHead("01", "대학·학과 바로 찾기")}
          <p class="entry-card-sub">성적이나 로그인 없이 올해 지원 조건과 입결을 바로 볼 수 있어요.</p>

          <div class="search-input-wrap bu-big-search">
            ${ICONS.search}
            <label class="sr-only" for="root-quick-search">대학명·캠퍼스·학과 바로 검색</label>
            <input
              type="search"
              id="root-quick-search"
              class="search-input"
              value="${escapeHtml(quickQuery)}"
              placeholder="대학 이름이나 학과를 입력해 보세요 (예: 연세대 물리학과, 이화여대 간호)"
              data-action="root-quick-search"
              autocomplete="off"
            />
            <button type="button" id="root-quick-clear" class="search-clear-btn" data-action="root-quick-clear" aria-label="검색어 지우기" ${quickQuery ? "" : "hidden"}>×</button>
          </div>

          <div id="root-quick-results" class="stack">
            ${renderRootQuickSearchResults(state, data)}
          </div>
        </section>

        <!-- 입구 2: 처음인 학생 - 처음이라면 -->
        <section id="sec-beginner" class="doc-section entry-card entry-card-beginner" data-entry-panel="beginner" aria-label="처음이라면">
          ${ICONS.artBotanical}
          ${renderDocSectionHead("02", "입시가 처음이라면 여기서 시작해요")}
          <p class="entry-card-sub">복잡한 말은 빼고, <strong>지원 조건과 지금 할 일</strong>부터 천천히 살펴봐요.</p>

          ${renderBeginnerStepBox(state.tree || {})}
        </section>
      </div>

      <!-- 보조 탐색·도구 (첫 방문자 집중을 위해 접힘 구조로 단순화 · 필요 시 펼치기) -->
      <div id="sec-paths" class="doc-section">
      <details class="root-secondary-details" data-root-secondary="true">
        <summary class="root-secondary-summary">
          <span>03 · 두 가지 길(수시·정시) 표 · 보조 도구 더 보기</span>
          <span class="root-secondary-hint">석차 계산 · 시나리오 · 달력</span>
        </summary>
        <div class="root-secondary-body stack">
          <!-- 문서형 두 가지 길 정리 표 (실데이터 건수만 표시) -->
          <section class="doc-section" aria-label="두 가지 길 정리 표">
            ${renderDocSectionHead("03", "두 가지 길 — 어떤 전형으로 가나요?")}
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
          </section>

          <!-- 전형별 단계 탐색 (수시/정시 6회·3회 예외 안내 유지) -->
          <section class="root-path-strip" aria-label="전형별 단계 탐색">
            <div class="tree-main-choices" role="group" aria-label="전형 선택">
              <button type="button" class="tree-hero-btn tree-hero-susi" data-action="tree-choose-path" data-val="susi">
                ${ICONS.artBotanical}
                <div class="tree-hero-top">
                  <span class="tree-hero-icon">${ICONS.book}</span>
                  <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
                </div>
                <div class="tree-hero-body">
                  <span class="tree-hero-name">수시</span>
                  <span class="tree-hero-tagline">내신+생기부로 가는 길</span>
                  <span class="tree-hero-hint">일반 4년제 기준 최대 6회 지원(과기원 등 특별법 대학·산업대·전문대는 예외, 대교협 요강 확인).</span>
                </div>
                <div class="tree-hero-foot tabular">입결 자료 ${susiTotal.toLocaleString()}건 · 수록 캠퍼스 ${susiCampuses}곳</div>
              </button>

              <button type="button" class="tree-hero-btn tree-hero-jeongsi" data-action="tree-choose-path" data-val="jeongsi">
                ${ICONS.artHorizon}
                <div class="tree-hero-top">
                  <span class="tree-hero-icon">${ICONS.examBig}</span>
                  <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
                </div>
                <div class="tree-hero-body">
                  <span class="tree-hero-name">정시</span>
                  <span class="tree-hero-tagline">수능 점수로 가는 길</span>
                  <span class="tree-hero-hint">일반 4년제 가·나·다군 각 1곳 총 3회 지원(군외 특별법 대학·산업대·전문대는 예외).</span>
                </div>
                <div class="tree-hero-foot tabular">입결 자료 ${jeongsiTotal.toLocaleString()}건 · 수록 캠퍼스 ${jeongsiCampuses}곳</div>
              </button>
            </div>
          </section>

          <!-- 보조 도구 모음 -->
          <section id="sec-links" class="doc-section root-aux-tools" aria-label="보조 입시 도구">
            ${renderDocSectionHead("04", "바로 가기 · 보조 도구")}
            <div class="tree-quick-grid" role="group" aria-label="보조 도구 바로가기">
              <button type="button" class="tree-quick-btn tree-quick-bottomup" data-nav="bottomup">
                <span class="tree-quick-icon">${ICONS.target}</span>
                <span class="tree-quick-copy">
                  <strong>목표 대학·학과 역산</strong>
                  <span>희망 학과의 2027 요건 · 과거 입결 영수증 · 2028 권장과목을 한 화면에서 봐요.</span>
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

              <button type="button" class="tree-quick-btn tree-quick-techtree" data-nav="techtree">
                <span class="tree-quick-icon">${ICONS.trendingUp}</span>
                <span class="tree-quick-copy">
                  <strong>성적 올리기 테크트리</strong>
                  <span>가상 성적 시나리오 참고와 전형별 생기부·2027 학종 서류평가 요소를 확인해요.</span>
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
            </div>
          </section>

          <div class="tree-escape-wrap">
            <button type="button" class="tree-escape-btn" data-action="enter-virtual-mode">
              <span class="tree-escape-icon">${ICONS.compass}</span>
              <span class="tree-escape-text">
                <strong>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</strong>
                <span>수시·정시 입결 목록, 2~4개 비교함, 공식 석차 계산기, 전략 참고를 자유롭게 둘러봐요.</span>
              </span>
              <span class="tree-escape-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
            </button>
          </div>

          <p class="tree-footnote">
            ${escapeHtml(off27Summary)} · 대학 정보 ${univDirCount}개 캠퍼스 · 기준일 ${escapeHtml(off27Date)}(요건) / ${escapeHtml(cutoffsDate)}(입결)
          </p>
        </div>
      </details>
      </div>
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-search", num: "01", label: "바로 찾기" },
      { id: "sec-beginner", num: "02", label: "처음 시작" },
      { id: "sec-paths", num: "03", label: "두 가지 길" },
      { id: "sec-links", num: "04", label: "바로 가기" },
    ],
    eyebrow: "오늘의 입시 안내서",
    title: "어떤 대학·학과가 궁금한가요?",
    subtitle: "대학·학과를 바로 찾거나, 입시가 처음이라면 <strong>지원 조건</strong>부터 쉽게 시작해 보세요.",
    badgeText: "안내 문서",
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
    subtitle: "가장 가까운 전형 하나를 눌러 수시 입결 자료와 입결 영수증을 살펴보세요.",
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
        참고 입력: <strong>${hasPct ? `국·수·탐 평균 ${pct.toFixed(1)}%` : "백분위 미입력"}</strong> · <strong>${hasEng ? `영어 ${engGrade}등급` : "영어 미입력"}</strong> · ${escapeHtml(state.track)} (점수 없이도 정시 입결 자료와 입결 영수증을 바로 열람할 수 있어요)
      </div>
    `;
  }
  if (!hasGpa) {
    return `
      <div class="tree-live-hint">
        ${scale}등급제 평균 내신이 입력되지 않았어요. 성적 없이 바로 입결 자료 원문을 탐색하거나 원하면 참고 내신을 입력할 수 있어요.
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
              <div class="segmented segmented-light" role="group" aria-label="계열 선택">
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
        : "대학별 반영교과·수능최저 기준을 확인하며 수시 입결 자료와 입결 영수증을 탐색해요.";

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
            <div class="segmented segmented-light" role="group" aria-label="계열 선택">
              <button type="button" class="seg-btn ${track === "문과" ? "is-active" : ""}" data-action="set-track" data-val="문과" aria-pressed="${track === "문과"}">문과</button>
              <button type="button" class="seg-btn ${track === "이과" ? "is-active" : ""}" data-action="set-track" data-val="이과" aria-pressed="${track === "이과"}">이과</button>
            </div>
          </div>
        </div>

        <div class="tree-field-group">
          <label class="tree-field-label" for="tree-gpa-input">내 평균 내신 (${scale}등급제, 1.00~${maxGpa.toFixed(2)} · 선택 입력)</label>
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
        ? `<div class="card empty-state-card">
            <p class="empty-state-title">조건에 맞는 대학이 없어요.</p>
            <p class="source-caption no-margin">검색어를 지우거나 지역을 '전체'로 바꿔 보세요.</p>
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

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-secondary" data-action="tree-back">다른 수시 전형 고르기</button>
        <button type="button" class="btn-secondary" data-action="tree-reset">처음으로 돌아가기</button>
        <button type="button" class="btn-primary" data-action="enter-virtual-mode">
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
          ? `<div class="card empty-state-card">
              <p class="empty-state-title">조건에 맞는 입결 자료 행이 없어요.</p>
              <p class="source-caption no-margin">검색어를 줄이거나 계열 제한·지역·구간 필터를 초기화해 보세요.</p>
              ${
                hasFilter
                  ? `<div class="empty-actions">
                      ${tree.onlyMyTrack ? `<button type="button" class="btn-secondary" data-action="tree-relax-track">문과·이과 전체로 넓히기</button>` : ""}
                      <button type="button" class="btn-secondary" data-action="tree-reset-filters">필터 전체 초기화</button>
                    </div>`
                  : ""
              }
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
    : `참고 입력: ${scale}등급제 ${hasGpa ? `${gpa.toFixed(2)}등급` : "미입력"} · ${track} · ${typeFilterLabel}`;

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
              <option value="mine" ${tree.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track)}·공통)만</option>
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
    artHtml: ICONS.artCrest,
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
