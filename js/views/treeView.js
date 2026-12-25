/**
 * 입시 트리(Admissions Tree) 첫 화면 및 단계별 위자드 뷰
 * - 한 화면 한 질문, 큰 글자·큰 버튼(유치원생도 알 수 있는 직관 UI)
 * - 1단계: 어떤 전형으로 가나요? (수시 / 정시) + 맨 아래 '잘 모르겠어요 — 그냥 내 등급으로 대학 찾기'
 * - 2단계(수시): 수시 중 어떤 전형인가요? (학생부교과 / 학생부종합 / 논술 / 실기·특기자)
 * - 3단계(입력): 전형 맞춤 입력만 질문 (교과=내신 / 학종=내신+생기부 강점 / 정시=수능 백분위)
 * - 4단계(결과): 색깔 판정 결과 (admissionType 정확 필터링) 또는 논술·실기 '준비 중'+쉬운 설명+입학처 링크
 */

import { convert5To9Range } from "../core/converter.js";
import { HAKJONG_TIER_META, getCutMetricLabels } from "../core/evaluator.js";
import {
  TREE_REGIONS,
  SUSI_SUBTYPES,
  HAKJONG_STRENGTHS,
  PREP_TYPE_INFO,
  getSusiRowsByTreeType,
  hasTreeDataForSusiType,
  summarizeHakjongStrengths,
  evaluateTreeSusi,
  evaluateTreeJeongsi,
  filterPrepUniversities,
} from "../core/tree.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { ICONS, escapeHtml } from "../icons.js";

function formatCampusName(u) {
  return u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name;
}

function formatGroupBadge(group) {
  if (!group || group === "미표기") return "모집군 요강확인";
  return `${group}군`;
}

function getStepInfo(tree) {
  if (tree.step === "root") {
    return { current: 1, total: 3, label: "1단계 · 전형 고르기", trail: [] };
  }
  if (tree.step === "susi-type") {
    return { current: 2, total: 4, label: "2단계 · 수시 세부 전형", trail: ["수시"] };
  }
  if (tree.step === "input") {
    if (tree.path === "jeongsi") {
      return { current: 2, total: 3, label: "2단계 · 수능 점수 입력", trail: ["정시"] };
    }
    const sub = SUSI_SUBTYPES.find((s) => s.id === tree.susiType);
    return {
      current: 3,
      total: 4,
      label: "3단계 · 내 성적 입력",
      trail: ["수시", sub ? sub.title : tree.susiType],
    };
  }
  // result
  if (tree.path === "jeongsi") {
    return { current: 3, total: 3, label: "3단계 · 색깔 판정 결과", trail: ["정시", "수능 백분위"] };
  }
  const sub = SUSI_SUBTYPES.find((s) => s.id === tree.susiType);
  return {
    current: 4,
    total: 4,
    label: "4단계 · 결과 확인",
    trail: ["수시", sub ? sub.title : tree.susiType],
  };
}

function renderProgressBar(tree) {
  const info = getStepInfo(tree);
  const pct = Math.round((info.current / info.total) * 100);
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
            : `<span class="tree-step-count tabular">${info.current} / ${info.total}</span>`
        }
      </div>
      <div class="tree-progress-track" role="progressbar" aria-valuenow="${info.current}" aria-valuemin="1" aria-valuemax="${info.total}" aria-label="${escapeHtml(info.label)}">
        <div class="tree-progress-fill" style="width: ${pct}%;"></div>
      </div>
    </div>
  `;
}

/**
 * 1단계: 첫 화면 — '어떤 전형으로 가나요?' (수시 / 정시 큰 버튼 2개 + 하단 가상 탐색 모드 버튼)
 */
function renderRootStep(data) {
  return `
    <div class="tree-stage">
      ${renderProgressBar({ step: "root" })}

      <div class="tree-question-head">
        <h1 class="tree-question-title">어떤 전형으로 가나요?</h1>
        <p class="tree-question-sub">가장 먼저 수시와 정시 중 하나를 골라 주세요.</p>
      </div>

      <div class="tree-main-choices" role="group" aria-label="전형 선택">
        <button type="button" class="tree-hero-btn tree-hero-susi" data-action="tree-choose-path" data-val="susi">
          <div class="tree-hero-top">
            <span class="tree-hero-icon">${ICONS.book}</span>
            <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </div>
          <div class="tree-hero-body">
            <span class="tree-hero-name">수시</span>
            <span class="tree-hero-tagline">내신+생기부로 가는 길</span>
            <span class="tree-hero-hint">학교 내신 성적과 생활기록부로 9월에 최대 6곳 지원해요.</span>
          </div>
          <div class="tree-hero-foot tabular">공식 입결 ${data.susi.length.toLocaleString()}개 학과</div>
        </button>

        <button type="button" class="tree-hero-btn tree-hero-jeongsi" data-action="tree-choose-path" data-val="jeongsi">
          <div class="tree-hero-top">
            <span class="tree-hero-icon">${ICONS.examBig}</span>
            <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </div>
          <div class="tree-hero-body">
            <span class="tree-hero-name">정시</span>
            <span class="tree-hero-tagline">수능 점수로 가는 길</span>
            <span class="tree-hero-hint">11월 수능(모의고사) 점수로 가·나·다군 총 3곳 지원해요.</span>
          </div>
          <div class="tree-hero-foot tabular">공식 입결 ${data.jeongsi.length.toLocaleString()}개 학과</div>
        </button>
      </div>

      <div class="tree-quick-grid" role="group" aria-label="목표 역산, 성적 올리기 테크트리 및 학생부 달력">
        <button type="button" class="tree-quick-btn tree-quick-bottomup" data-nav="bottomup">
          <span class="tree-quick-icon">${ICONS.target}</span>
          <span class="tree-quick-copy">
            <strong>목표 대학·학과 역산</strong>
            <span>상명대 천안·서울대 의대 등 가고 싶은 학과에 필요한 성적과 2028 권장과목을 바로 봐요.</span>
          </span>
          <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>

        <button type="button" class="tree-quick-btn tree-quick-techtree" data-nav="techtree">
          <span class="tree-quick-icon">${ICONS.trendingUp}</span>
          <span class="tree-quick-copy">
            <strong>성적 올리기 테크트리</strong>
            <span>국·수·영 등급이나 수능 몇 문제 더 맞히면 열리는 대학 라인 + 생기부 가이드를 봐요.</span>
          </span>
          <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>

        <button type="button" class="tree-quick-btn tree-quick-calendar" data-nav="calendar">
          <span class="tree-quick-icon">${ICONS.calendar}</span>
          <span class="tree-quick-copy">
            <strong>학생부 달력 (고1·고2·고3)</strong>
            <span>학년별 할 일을 한 달력에 겹쳐 보고, 모의고사·내신·수시·수능·정시 일정을 한눈에 봐요.</span>
          </span>
          <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>

      <div class="tree-escape-wrap">
        <button type="button" class="tree-escape-btn" data-action="enter-virtual-mode">
          <span class="tree-escape-icon">${ICONS.compass}</span>
          <span class="tree-escape-text">
            <strong>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</strong>
            <span>수시·정시·등급 환산기·전략 진단을 자유롭게 둘러보는 가상 탐색 모드로 이동해요.</span>
          </span>
          <span class="tree-escape-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <p class="tree-footnote">
          전국 ${data.universities.length}개 대학 캠퍼스 정보 수록 · 합격 보장 아님, 작년 입학처 공식 입결 기준 참고용
        </p>
      </div>
    </div>
  `;
}

/**
 * 2단계(수시): '수시 중 어떤 전형인가요?' (학생부교과 / 학생부종합 / 논술 / 실기·특기자)
 */
function renderSusiTypeStep(data) {
  return `
    <div class="tree-stage">
      ${renderProgressBar({ step: "susi-type", path: "susi" })}

      <div class="tree-question-head">
        <h1 class="tree-question-title">수시 중 어떤 전형인가요?</h1>
        <p class="tree-question-sub">가장 가까운 전형 하나를 눌러 주세요.</p>
      </div>

      <div class="tree-subtype-grid" role="group" aria-label="수시 세부 전형 선택">
        ${SUSI_SUBTYPES.map((sub) => {
          const rows = getSusiRowsByTreeType(data.susi, sub.id);
          const hasData = rows.length > 0;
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
                ${hasData ? `공식 입결 ${rows.length.toLocaleString()}개 학과` : "입결 데이터 준비 중 · 안내 보기"}
              </div>
            </button>
          `;
        }).join("")}
      </div>

      <div class="tree-escape-wrap">
        <button type="button" class="tree-escape-btn tree-escape-compact" data-action="enter-virtual-mode">
          <span class="tree-escape-icon">${ICONS.compass}</span>
          <span class="tree-escape-text">
            <strong>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</strong>
            <span>전형 상관없이 수시·정시 전체를 자유롭게 비교해 볼게요.</span>
          </span>
          <span class="tree-escape-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * 3단계 입력 내 동적 영역 (5등급->9등급 실시간 환산 안내 / 정시 과목 평균 안내)
 */
export function renderTreeInputHint(state) {
  const { tree, scale, gpa, pct, engGrade } = state;
  if (tree.path === "jeongsi") {
    return `
      <div class="tree-live-hint">
        현재 입력: <strong>국·수·탐 평균 ${pct.toFixed(1)}%</strong> · <strong>영어 ${engGrade}등급</strong> · ${escapeHtml(state.track)}
      </div>
    `;
  }
  if (scale === "5") {
    const conv = convert5To9Range(gpa);
    return `
      <div class="tree-live-hint tabular">
        5등급제 <strong>${gpa.toFixed(2)}등급</strong>은 작년 입결(9등급 기준) 약 <strong>${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}등급</strong> 구간으로 비교해요.
      </div>
    `;
  }
  return `
    <div class="tree-live-hint tabular">
      9등급제 <strong>${gpa.toFixed(2)}등급</strong>으로 작년 입학처 공식 입결과 바로 비교해요.
    </div>
  `;
}

/**
 * 3단계: 선택한 전형에 맞는 입력만 묻기
 * - 교과: 내신 등급만
 * - 학종: 내신 등급 + 생기부 강점 체크
 * - 정시: 수능 백분위 (+ 영어 등급)
 */
function renderInputStep(state, data) {
  const { scale, gpa, pct, engGrade, track, subjPct, tree } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;

  if (tree.path === "jeongsi") {
    return `
      <div class="tree-stage">
        ${renderProgressBar(tree)}

        <div class="tree-question-head">
          <h1 class="tree-question-title">수능(모의고사) 백분위가 몇 점인가요?</h1>
          <p class="tree-question-sub">국어·수학·탐구 평균 백분위(0~100)를 입력하면 정시 색깔 판정을 바로 보여드려요.</p>
        </div>

        <section class="tree-input-card" aria-label="정시 수능 백분위 입력">
          <div class="tree-field-group">
            <label class="tree-field-label" for="tree-pct-input">국·수·탐 평균 백분위 (숫자가 클수록 좋아요)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="-1" aria-label="백분위 1점 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
                <input id="tree-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${pct.toFixed(1)}" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="1" aria-label="백분위 1점 올리기">+</button>
            </div>
          </div>

          <details class="tree-details">
            <summary class="details-summary-btn">국어·수학·탐구 과목별로 따로 입력해서 평균 계산하기</summary>
            <div class="inline-controls" style="margin-top:12px;">
              <div>
                <label class="field-label-dark" for="tree-pct-kor">국어 백분위</label>
                <input id="tree-pct-kor" type="number" min="0" max="100" value="${subjPct.kor}" class="select-light" data-action="subj-pct" data-subj="kor" />
              </div>
              <div>
                <label class="field-label-dark" for="tree-pct-math">수학 백분위</label>
                <input id="tree-pct-math" type="number" min="0" max="100" value="${subjPct.math}" class="select-light" data-action="subj-pct" data-subj="math" />
              </div>
              <div>
                <label class="field-label-dark" for="tree-pct-inq">탐구 평균 백분위</label>
                <input id="tree-pct-inq" type="number" min="0" max="100" value="${subjPct.inq}" class="select-light" data-action="subj-pct" data-subj="inq" />
              </div>
            </div>
          </details>

          <div class="input-grid-2">
            <div>
              <label class="tree-field-label" for="tree-eng-select">영어 등급 (1~9등급)</label>
              <select id="tree-eng-select" class="select-light" style="min-height:54px; font-size:1.05rem;" data-action="set-eng">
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

          <button type="button" class="btn-primary tree-submit-btn" data-action="tree-show-result">
            <span>정시 색깔 판정 결과 보기 (${data.jeongsi.length.toLocaleString()}개 학과)</span>
            ${ICONS.chevronRight}
          </button>
        </section>
      </div>
    `;
  }

  // 수시 교과 또는 수시 학종
  const isHakjong = tree.susiType === "학종";
  const countForType = getSusiRowsByTreeType(data.susi, tree.susiType).length;

  return `
    <div class="tree-stage">
      ${renderProgressBar(tree)}

      <div class="tree-question-head">
        <h1 class="tree-question-title">
          ${isHakjong ? "내신 등급과 생기부 강점을 알려 주세요" : "내신 등급이 몇 등급인가요?"}
        </h1>
        <p class="tree-question-sub">
          ${
            isHakjong
              ? "학생부종합(학종)은 내신과 생기부를 함께 봐요. 해당하는 강점을 모두 눌러 주세요."
              : "학생부교과 전형은 내신 등급이 제일 중요해요. 평균 내신만 입력하면 바로 색깔로 알려드려요."
          }
        </p>
      </div>

      <section class="tree-input-card" aria-label="${isHakjong ? "학생부종합 내신 및 생기부 강점 입력" : "학생부교과 내신 등급 입력"}">
        <div class="input-grid-2">
          <div>
            <span class="tree-field-label">내신 체제 (고1·고2는 5등급, 고3은 9등급)</span>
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
          <label class="tree-field-label" for="tree-gpa-input">내 평균 내신 (${scale}등급제, 1.00~${maxGpa.toFixed(2)})</label>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
            <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
              <input id="tree-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${gpa.toFixed(2)}" inputmode="decimal" data-action="input-gpa" />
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
            <span class="tree-field-label">생기부 강점 체크 (해당하는 항목을 모두 눌러 주세요 · 선택 사항)</span>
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
          <span>${isHakjong ? "학생부종합" : "학생부교과"} 색깔 판정 결과 보기 (${countForType.toLocaleString()}개 학과)</span>
          ${ICONS.chevronRight}
        </button>
      </section>
    </div>
  `;
}

/**
 * 논술·실기·특기자 등 공식 입결 데이터 없는 전형: '준비 중' + 쉬운 설명 + 입학처 링크
 */
export function renderTreePrepDynamicArea(state, data) {
  const { tree } = state;
  const univs = filterPrepUniversities(data.universities, tree.prepRegion, tree.prepQuery);
  const limit = tree.prepLimit || 16;
  const visible = univs.slice(0, limit);

  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
      <h2 class="section-title" style="margin:0;">전국 대학 입학처 바로가기 (${univs.length}개 캠퍼스)</h2>
      ${
        tree.prepRegion !== "전체" || tree.prepQuery
          ? `<button type="button" class="link-btn" data-action="tree-prep-reset">조건 초기화</button>`
          : ""
      }
    </div>

    ${
      visible.length === 0
        ? `<div class="card empty-state-card">
            <p style="font-weight:800; margin:0; color:var(--primary);">조건에 맞는 대학이 없어요.</p>
            <p class="source-caption" style="margin:0;">검색어를 지우거나 지역을 '전체'로 바꿔 보세요.</p>
          </div>`
        : `<div class="pending-grid">
            ${visible
              .map(
                (u) => `
              <div class="pending-card">
                <div>
                  <div style="font-weight:800; color:var(--primary);">${escapeHtml(formatCampusName(u))}</div>
                  <div class="source-caption">${escapeHtml(u.region)} · ${escapeHtml(u.sido)} · ${escapeHtml(u.type)}</div>
                </div>
                <a class="link-btn tree-link-btn" href="${escapeHtml(u.admissionUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(u.name)} 입학처 새 창에서 열기">
                  <span>입학처</span>
                  ${ICONS.externalLink}
                </a>
              </div>`
              )
              .join("")}
          </div>`
    }

    ${
      univs.length > limit
        ? `<button type="button" class="btn-secondary no-print" style="width:100%;" data-action="tree-prep-more">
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
    whatIsIt: "해당 전형의 공식 입결 데이터가 아직 수록되지 않았어요.",
    whyPending: "지어낸 숫자를 넣지 않기 위해 '준비 중'으로 안내하고 있어요.",
    howToCheck: "아래 대학 입학처 바로가기에서 공식 모집요강과 전년도 입시결과를 확인해 주세요.",
  };

  return `
    <div class="tree-stage">
      ${renderProgressBar(tree)}

      <section class="tree-prep-hero">
        <span class="tier-badge badge-pending">${escapeHtml(info.badge)}</span>
        <h1 class="tree-question-title" style="margin-top:10px;">${escapeHtml(info.title)}</h1>
        <p class="tree-question-sub">지어낸 숫자는 넣지 않고, 쉬운 설명과 대학 입학처 공식 링크를 먼저 안내해 드려요.</p>
      </section>

      <section class="card stack" aria-label="${escapeHtml(tree.susiType)} 쉬운 설명">
        <div class="tree-explain-block">
          <h2 class="section-title" style="margin:0 0 6px;">${escapeHtml(tree.susiType)} 전형이 뭔가요?</h2>
          <p style="margin:0;">${escapeHtml(info.whatIsIt)}</p>
        </div>
        <div class="tree-explain-block">
          <h3 style="margin:0 0 6px; font-size:1.05rem; color:var(--primary);">왜 숫자가 안 나오나요?</h3>
          <p style="margin:0;">${escapeHtml(info.whyPending)}</p>
        </div>
        <div class="tree-explain-block">
          <h3 style="margin:0 0 6px; font-size:1.05rem; color:var(--primary);">어떻게 확인하면 좋나요?</h3>
          <p style="margin:0;">${escapeHtml(info.howToCheck)}</p>
        </div>
      </section>

      <section class="card stack" aria-label="대학 입학처 링크 찾기">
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

      <!-- 수시 외부 공식 자료 링크 (서울시교육청 · 대학어디가) -->
      ${renderExternalLinksSection("susi", { susiType: tree.susiType })}

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-secondary" data-action="tree-back">다른 수시 전형 고르기</button>
        <button type="button" class="btn-secondary" data-action="tree-reset">처음으로 돌아가기</button>
        <button type="button" class="btn-primary" data-action="enter-virtual-mode">
          <span>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</span>
        </button>
      </div>
    </div>
  `;
}

function renderTreeSusiCard({ row, eval: ev }, state) {
  const isSaved = state.savedIds.includes(row.id);
  const { label50, label70, shortCut70 } = getCutMetricLabels(row, "susi");
  const scale5Sub =
    state.scale === "5" && ev.cut70In5
      ? ` <span class="source-caption">(5등급 약 ${ev.cut70In5.low.toFixed(1)}~${ev.cut70In5.high.toFixed(1)})</span>`
      : "";
  const rightGaugeLabel = ev.isComprehensive ? "교과선 여유 (서류 확인)" : "여유 (안정)";
  const leftGaugeLabel = ev.isComprehensive ? "도전권" : "도전 (상향)";

  return `
    <article class="result-card result-card-${ev.tier}">
      <div class="result-head">
        <div>
          <div class="result-univ">${escapeHtml(row.univName)} · ${escapeHtml(row.region)}</div>
          <h3 class="result-dept">${escapeHtml(row.dept)}</h3>
          <div class="result-submeta">
            <span>${escapeHtml(row.admissionName)} · ${row.year}학년도 공식</span>
            ${ev.isComprehensive ? `<span class="hakjong-pill">학종 · 서류 확인 필수</span>` : ""}
          </div>
        </div>
        <span class="tier-badge tier-badge-lg badge-${ev.tier}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="verdict-box verdict-${ev.tier}">
        ${escapeHtml(ev.diffText)}
        ${ev.extraNote ? `<div style="font-weight:500; margin-top:4px;">${escapeHtml(ev.extraNote)}</div>` : ""}
      </div>

      <div class="gauge-wrap" aria-label="합격선 대비 내 위치">
        <div class="gauge-track">
          <div class="gauge-center-line" title="작년 기준선"></div>
          <div class="gauge-pin pin-${ev.tier}" style="left: ${ev.barPct}%;" title="내 내신 위치"></div>
        </div>
        <div class="gauge-labels">
          <span>${leftGaugeLabel}</span>
          <span>작년 ${escapeHtml(shortCut70)} ${row.cut70.toFixed(2)}</span>
          <span>${rightGaugeLabel}</span>
        </div>
      </div>

      <div class="metrics-row">
        <div class="metric-cell">
          <span class="metric-label">${escapeHtml(label50)}</span>
          <span class="metric-val">${row.cut50.toFixed(2)}등급</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">${escapeHtml(label70)}</span>
          <span class="metric-val">${row.cut70.toFixed(2)}등급${scale5Sub}</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">경쟁률 · 충원</span>
          <span class="metric-val">${row.competitionRate != null ? `${row.competitionRate}:1` : "-"}${row.waitlistRank != null ? ` · 예비${row.waitlistRank}` : ""}</span>
        </div>
      </div>

      <div class="result-footer">
        <span class="source-caption">출처: ${escapeHtml(row.univName)} 입학처 (${row.year} · ${escapeHtml(row.cutLabel)})</span>
        <div style="display:flex; gap:6px; align-items:center;">
          <a class="link-btn" href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(row.univName)} 입학처 공식 자료 새 창에서 열기">입학처</a>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${row.id}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderTreeJeongsiCard({ row, eval: ev }, state) {
  const isSaved = state.savedIds.includes(row.id);
  const { label50, label70, shortCut70 } = getCutMetricLabels(row, "jeongsi");

  return `
    <article class="result-card result-card-${ev.tier}">
      <div class="result-head">
        <div>
          <div class="result-univ">${escapeHtml(row.univName)} · ${escapeHtml(row.region)} · ${escapeHtml(formatGroupBadge(row.group))}</div>
          <h3 class="result-dept">${escapeHtml(row.dept)}</h3>
          <div class="result-submeta">${escapeHtml(row.admissionName)} · ${row.year}학년도 공식</div>
        </div>
        <span class="tier-badge tier-badge-lg badge-${ev.tier}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="verdict-box verdict-${ev.tier}">
        ${escapeHtml(ev.diffText)}
        ${
          ev.englishWarning
            ? `<div style="font-weight:700; margin-top:6px; color:var(--reach-ink);">⚠ ${escapeHtml(ev.englishWarningText)}</div>`
            : ""
        }
      </div>

      <div class="gauge-wrap" aria-label="정시 합격선 대비 내 위치">
        <div class="gauge-track">
          <div class="gauge-center-line" title="작년 기준선 백분위"></div>
          <div class="gauge-pin pin-${ev.tier}" style="left: ${ev.barPct}%;" title="내 백분위 위치"></div>
        </div>
        <div class="gauge-labels">
          <span>도전 (상향)</span>
          <span>작년 ${escapeHtml(shortCut70)} ${row.cut70.toFixed(1)}%</span>
          <span>여유 (안정)</span>
        </div>
      </div>

      <div class="metrics-row">
        <div class="metric-cell">
          <span class="metric-label">${escapeHtml(label50)}</span>
          <span class="metric-val">${row.cut50.toFixed(1)}%</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">${escapeHtml(label70)}</span>
          <span class="metric-val">${row.cut70.toFixed(1)}%</span>
        </div>
        <div class="metric-cell">
          <span class="metric-label">경쟁률 · 영어평균</span>
          <span class="metric-val">${row.competitionRate != null ? `${row.competitionRate}:1` : "-"}${row.engAvg != null ? ` · 영${row.engAvg}` : ""}</span>
        </div>
      </div>

      <div class="result-footer">
        <span class="source-caption">출처: ${escapeHtml(row.univName)} 입학처 (${row.year} · ${escapeHtml(row.cutLabel)})</span>
        <div style="display:flex; gap:6px; align-items:center;">
          <a class="link-btn" href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(row.univName)} 입학처 공식 자료 새 창에서 열기">입학처</a>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${row.id}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * 4단계(결과) 동적 영역 — 검색/필터/담기 시 입력창 유지하며 부분 갱신
 */
export function renderTreeResultDynamicArea(state, data) {
  const { tree } = state;

  if (tree.path === "susi" && !hasTreeDataForSusiType(data.susi, tree.susiType)) {
    return renderTreePrepDynamicArea(state, data);
  }

  const isJeongsi = tree.path === "jeongsi";
  const isHakjong = !isJeongsi && tree.susiType === "학종";
  const res = isJeongsi ? evaluateTreeJeongsi(state, data) : evaluateTreeSusi(state, data);

  const tileLabels = isHakjong
    ? [
        ["safe", `${HAKJONG_TIER_META.safe.symbol} ${HAKJONG_TIER_META.safe.label}`],
        ["appropriate", `${HAKJONG_TIER_META.appropriate.symbol} ${HAKJONG_TIER_META.appropriate.label}`],
        ["bold", `${HAKJONG_TIER_META.bold.symbol} ${HAKJONG_TIER_META.bold.label}`],
        ["reach", `${HAKJONG_TIER_META.reach.symbol} ${HAKJONG_TIER_META.reach.label}`],
      ]
    : [
        ["safe", "● 안정"],
        ["appropriate", "◆ 적정"],
        ["bold", "▲ 소신"],
        ["reach", "★ 상향"],
      ];

  const limit = tree.limit || 30;
  const visible = res.filtered.slice(0, limit);
  const hasFilter =
    tree.region !== "전체" ||
    tree.tier !== "전체" ||
    (isJeongsi && tree.group !== "전체") ||
    !tree.onlyMyTrack ||
    Boolean(tree.query);

  return `
    <!-- 4색 판정 타일 -->
    <div class="tier-summary-grid no-print" role="group" aria-label="합격 가능성 색깔별 필터">
      ${tileLabels
        .map(([k, label]) => {
          const cnt = res.tierCounts[k];
          const selected = tree.tier === k;
          return `
            <button type="button" class="tier-tile tier-tile-${k} ${selected ? "is-selected" : ""}" data-action="tree-tier" data-val="${selected ? "전체" : k}" aria-pressed="${selected}">
              <span class="tier-badge badge-${k}">${label}</span>
              <span class="tier-count">${cnt}개</span>
            </button>
          `;
        })
        .join("")}
    </div>

    <section aria-label="색깔 판정 결과 목록">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
        <h2 class="section-title" style="margin:0;">색깔 판정 결과 (${res.filtered.length}개 학과)</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;" class="no-print">
          ${tree.tier !== "전체" ? `<button type="button" class="link-btn" data-action="tree-tier" data-val="전체">색깔 필터 해제</button>` : ""}
          ${hasFilter ? `<button type="button" class="link-btn" data-action="tree-reset-filters">필터 초기화</button>` : ""}
        </div>
      </div>

      ${
        visible.length === 0
          ? `<div class="card empty-state-card">
              <p style="font-weight:800; font-size:1.1rem; margin:0; color:var(--primary);">조건에 맞는 학과가 없어요.</p>
              <p class="source-caption" style="margin:0;">
                ${
                  tree.region === "제주"
                    ? "제주 권역은 아직 공식 입결 파일 수집 준비 중이에요. 지역을 '전체'로 바꾸거나 가상 탐색 모드에서 제주대 입학처 링크를 확인해 보세요."
                    : "검색어를 줄이거나 지역·색깔 필터를 '전체'로 바꿔서 확인해 보세요."
                }
              </p>
              ${
                hasFilter
                  ? `<div class="empty-actions"><button type="button" class="btn-secondary" data-action="tree-reset-filters">필터 전체 초기화</button></div>`
                  : ""
              }
            </div>`
          : `<div class="results-list">
              ${visible
                .map((item) =>
                  isJeongsi ? renderTreeJeongsiCard(item, state) : renderTreeSusiCard(item, state)
                )
                .join("")}
            </div>`
      }

      ${
        res.filtered.length > limit
          ? `<div style="margin-top:16px;" class="no-print">
              <button type="button" class="btn-secondary" style="width:100%;" data-action="tree-load-more">
                더 보기 (${res.filtered.length - limit}개 학과 남음)
              </button>
            </div>`
          : ""
      }
    </section>
  `;
}

/**
 * 4단계: 색깔 판정 결과 화면 (학생부교과 / 학생부종합 / 정시)
 */
function renderVerdictResultStep(state, data) {
  const { tree, scale, gpa, pct, engGrade, track } = state;
  const isJeongsi = tree.path === "jeongsi";
  const isHakjong = !isJeongsi && tree.susiType === "학종";
  const title = isJeongsi
    ? "정시 색깔 판정 결과"
    : isHakjong
      ? "수시 학생부종합(학종) 색깔 판정 결과"
      : "수시 학생부교과 색깔 판정 결과";

  const summaryLine = isJeongsi
    ? `국·수·탐 평균 ${pct.toFixed(1)}% · 영어 ${engGrade}등급 · ${track}`
    : `${scale}등급제 ${gpa.toFixed(2)}등급 · ${track} · ${isHakjong ? "학생부종합만 보기" : "학생부교과만 보기"}`;

  const strengthSummary = isHakjong ? summarizeHakjongStrengths(tree.hakjongStrengths) : null;

  return `
    <div class="tree-stage">
      ${renderProgressBar(tree)}

      <!-- 선택 요약 헤더 -->
      <section class="tree-result-banner" aria-label="입력 요약">
        <div class="tree-result-banner-main">
          <h1 class="tree-result-title">${escapeHtml(title)}</h1>
          <p class="tree-result-summary tabular">${escapeHtml(summaryLine)}</p>
          <p class="tree-result-disclaimer">합격 보장 아님 · 작년 입학처 공식 입결 기준 참고용</p>
        </div>
        <div class="tree-result-banner-actions no-print">
          <button type="button" class="tree-banner-btn" data-action="tree-edit-input">성적 다시 입력</button>
          <button type="button" class="tree-banner-btn" data-action="tree-reset">전형 다시 고르기</button>
        </div>
      </section>

      ${
        isHakjong && strengthSummary
          ? `
        <section class="card tree-strength-summary" aria-label="생기부 강점 체크 요약">
          <div style="font-weight:800; color:var(--primary); font-size:1.05rem;">${escapeHtml(strengthSummary.headline)}</div>
          <p style="margin:6px 0 0; font-size:var(--text-sm);">${escapeHtml(strengthSummary.advice)}</p>
          ${
            strengthSummary.checkedItems.length > 0
              ? `<ul class="tree-strength-list">
                  ${strengthSummary.checkedItems.map((s) => `<li>✓ ${escapeHtml(s.title)}</li>`).join("")}
                </ul>`
              : ""
          }
          <p class="source-caption" style="margin:8px 0 0;">
            <strong>학종 안내</strong> — ${escapeHtml(GLOSSARY.hakjongTop.plain)}
          </p>
        </section>
      `
          : ""
      }

      <!-- 쉬운 색깔 설명 -->
      <div class="concept-box">
        ${
          isHakjong
            ? `<strong>색깔 읽는 법 (학종)</strong> — 초록(교과선 상위)·파랑(교과선 적정)·주황(교과선 하단)·빨강(도전권). 학종은 내신 숫자만으로 '안정'을 단정하지 않아요.`
            : `<strong>색깔 읽는 법</strong> — 초록(안정)·파랑(적정)·주황(소신)·빨강(상향). <strong>70%컷</strong>은 합격한 10명 중 7명이 넘은 기준선이에요.`
        }
      </div>

      <!-- 지역 · 검색 · (정시 모집군) 간단 필터 -->
      <section class="filter-panel no-print" aria-label="결과 필터">
        <div class="search-input-wrap">
          ${ICONS.search}
          <label class="sr-only" for="tree-result-search">대학명, 학과명, 초성 검색</label>
          <input type="search" id="tree-result-search" class="search-input" value="${escapeHtml(tree.query)}" placeholder="대학명·학과명·초성 검색 (예: 경북대, 간호, ㅂㅅㄷ)" data-action="tree-search" />
          <button type="button" id="tree-result-search-clear" class="search-clear-btn" data-action="tree-clear-search" aria-label="검색어 지우기" ${tree.query ? "" : "hidden"}>×</button>
        </div>

        <div>
          <span class="field-label-dark">지역 선택 (지방대 포함 전국 8권역)</span>
          <div class="region-scroll" role="group" aria-label="지역 필터">
            ${TREE_REGIONS.map(
              (r) =>
                `<button type="button" class="filter-chip ${tree.region === r ? "is-active" : ""}" data-action="tree-region" data-val="${r}" aria-pressed="${tree.region === r}">${r}</button>`
            ).join("")}
          </div>
        </div>

        <div class="inline-controls">
          <div>
            <label class="field-label-dark" for="tree-track-select">계열 보기</label>
            <select id="tree-track-select" class="select-light" data-action="tree-track-toggle">
              <option value="mine" ${tree.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track)}·공통)만</option>
              <option value="all" ${!tree.onlyMyTrack ? "selected" : ""}>문과·이과 전체 보기</option>
            </select>
          </div>
          ${
            isJeongsi
              ? `
            <div>
              <label class="field-label-dark" for="tree-group-select">모집군 (가/나/다군)</label>
              <select id="tree-group-select" class="select-light" data-action="tree-group">
                <option value="전체" ${tree.group === "전체" ? "selected" : ""}>가·나·다군 전체</option>
                <option value="가" ${tree.group === "가" ? "selected" : ""}>가군만</option>
                <option value="나" ${tree.group === "나" ? "selected" : ""}>나군만</option>
                <option value="다" ${tree.group === "다" ? "selected" : ""}>다군만</option>
                <option value="미표기" ${tree.group === "미표기" ? "selected" : ""}>군 미표기 (요강확인)</option>
              </select>
            </div>
          `
              : ""
          }
        </div>
      </section>

      <div id="tree-result-dynamic" class="stack">
        ${renderTreeResultDynamicArea(state, data)}
      </div>

      <!-- 전형별 외부 공식 자료 링크 (서울시교육청 · 대학어디가) -->
      ${renderExternalLinksSection(isJeongsi ? "jeongsi" : "susi", isJeongsi ? {} : { susiType: tree.susiType })}

      <!-- 하단 연결 버튼 -->
      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-primary" data-nav="summary">
          ${ICONS.report}
          <span>상담 요약 카드 보기 (담아둔 대학 ${state.savedIds.length}개)</span>
        </button>
        <button type="button" class="btn-secondary" data-action="tree-open-virtual-detail">
          ${ICONS.compass}
          <span>가상 탐색 모드에서 더 자세히 보기</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * 입시 트리 메인 렌더러
 */
export function renderTreeView(state, data) {
  const { tree } = state;
  if (!tree || tree.step === "root") {
    return renderRootStep(data);
  }
  if (tree.step === "susi-type") {
    return renderSusiTypeStep(data);
  }
  if (tree.step === "input") {
    return renderInputStep(state, data);
  }
  // result
  if (tree.path === "susi" && !hasTreeDataForSusiType(data.susi, tree.susiType)) {
    return renderPrepResultStep(state, data);
  }
  return renderVerdictResultStep(state, data);
}
