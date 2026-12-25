/**
 * 입시 트리(Admissions Tree) 첫 화면 및 단계별 위자드 뷰 (P0-01 / P0-02 / P0-03 / P1-06 / P2-07 / P2-08)
 * - 인라인 style 속성 0건 (엄격 CSP)
 * - '공식 입결 탐색 / 과거 지표 참고' 정책 공통 적용
 * - 수시 6회·정시 3회 안내에 적용 대상(일반 4년제) 및 특별법 대학 등 예외 명시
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
import { renderSafeExternalLink } from "../core/security.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { renderHolisticReviewSection } from "./holisticReviewSection.js";
import {
  clampPctClass,
  renderCutoffCard,
  renderAdvancedFilterPanel,
  renderPartialErrorCard,
  renderResultCaveatFooter,
} from "./cardHelpers.js";
import { ICONS, escapeHtml } from "../icons.js";

function formatCampusName(u) {
  return u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name;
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
    return { current: 3, total: 3, label: "3단계 · 공식 입결 탐색", trail: ["정시", "공식 입결"] };
  }
  const sub = SUSI_SUBTYPES.find((s) => s.id === tree.susiType);
  return {
    current: 4,
    total: 4,
    label: "4단계 · 공식 입결 탐색",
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
            : `<span class="tree-step-count tabular">${info.current} / ${info.total}</span>`
        }
      </div>
      <div class="tree-progress-track" role="progressbar" aria-valuenow="${info.current}" aria-valuemin="1" aria-valuemax="${info.total}" aria-label="${escapeHtml(info.label)}">
        <div class="tree-progress-fill w-pct-${pct}"></div>
      </div>
    </div>
  `;
}

function renderRootStep(data) {
  const susiTotal = data.cutoffsMeta?.susiTotal || (data.susi || []).length;
  const jeongsiTotal = data.cutoffsMeta?.jeongsiTotal || (data.jeongsi || []).length;
  const susiCampuses = data.cutoffsMeta?.susiCampusCount || new Set((data.susi || []).map((r) => r.univId)).size;
  const jeongsiCampuses = data.cutoffsMeta?.jeongsiCampusCount || new Set((data.jeongsi || []).map((r) => r.univId)).size;
  const univDirCount = (data.universities || []).length;

  return `
    <div class="tree-stage">
      ${renderProgressBar({ step: "root" })}

      <div class="tree-question-head">
        <h1 class="tree-question-title" tabindex="-1">어떤 전형으로 가나요?</h1>
        <p class="tree-question-sub">가장 먼저 수시와 정시 중 하나를 골라 공식 입결 원문과 과거 지표를 탐색해 보세요.</p>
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
            <span class="tree-hero-hint">일반 4년제 기준 최대 6회 지원(과기원 등 특별법 대학·산업대·전문대는 예외, 대교협 요강 확인).</span>
          </div>
          <div class="tree-hero-foot tabular">입결 ${susiTotal.toLocaleString()}건 · 수록 캠퍼스 ${susiCampuses}곳</div>
        </button>

        <button type="button" class="tree-hero-btn tree-hero-jeongsi" data-action="tree-choose-path" data-val="jeongsi">
          <div class="tree-hero-top">
            <span class="tree-hero-icon">${ICONS.examBig}</span>
            <span class="tree-hero-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
          </div>
          <div class="tree-hero-body">
            <span class="tree-hero-name">정시</span>
            <span class="tree-hero-tagline">수능 점수로 가는 길</span>
            <span class="tree-hero-hint">일반 4년제 가·나·다군 각 1곳 총 3회 지원(군외 특별법 대학·산업대·전문대는 예외).</span>
          </div>
          <div class="tree-hero-foot tabular">입결 ${jeongsiTotal.toLocaleString()}건 · 수록 캠퍼스 ${jeongsiCampuses}곳</div>
        </button>
      </div>

      <div class="tree-quick-grid" role="group" aria-label="목표 탐색, 시나리오 및 학생부 달력">
        <button type="button" class="tree-quick-btn tree-quick-bottomup" data-nav="bottomup">
          <span class="tree-quick-icon">${ICONS.target}</span>
          <span class="tree-quick-copy">
            <strong>목표 대학·학과 역산</strong>
            <span>상명대 천안·서울대 의대 등 희망 학과의 복수 전형 공식 입결과 2028 권장과목을 한눈에 봐요.</span>
          </span>
          <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>

        <button type="button" class="tree-quick-btn tree-quick-techtree" data-nav="techtree">
          <span class="tree-quick-icon">${ICONS.trendingUp}</span>
          <span class="tree-quick-copy">
            <strong>성적 올리기 테크트리</strong>
            <span>가상 성적 시나리오 참고 + 전형별 생기부·2027 학종 서류평가 요소를 확인해요.</span>
          </span>
          <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>

        <button type="button" class="tree-quick-btn tree-quick-calendar" data-nav="calendar">
          <span class="tree-quick-icon">${ICONS.calendar}</span>
          <span class="tree-quick-copy">
            <strong>학생부 달력 (고1·고2·고3)</strong>
            <span>서울(KST) 기준 유효기간·학년별 색깔 겹침 달력 + 공식 확정·예정 일정을 한눈에 봐요.</span>
          </span>
          <span class="tree-quick-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>

      <div class="tree-escape-wrap">
        <button type="button" class="tree-escape-btn" data-action="enter-virtual-mode">
          <span class="tree-escape-icon">${ICONS.compass}</span>
          <span class="tree-escape-text">
            <strong>잘 모르겠어요 — 그냥 내 등급으로 대학 찾기</strong>
            <span>수시·정시·공식 석차 계산기·전략 참고를 자유롭게 둘러보는 탐색 모드로 이동해요.</span>
          </span>
          <span class="tree-escape-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
        <p class="tree-footnote">
          공식 입결 탐색 · 과거 지표 참고 도구 | 대학 정보 ${univDirCount}개 캠퍼스(입결 미수록 포함) · 수시 입결 ${susiCampuses}곳 · 정시 입결 ${jeongsiCampuses}곳 · 합격 확률 제시 안 함
        </p>
      </div>
    </div>
  `;
}

function renderSusiTypeStep(data) {
  return `
    <div class="tree-stage">
      ${renderProgressBar({ step: "susi-type", path: "susi" })}

      <div class="tree-question-head">
        <h1 class="tree-question-title" tabindex="-1">수시 중 어떤 전형인가요?</h1>
        <p class="tree-question-sub">가장 가까운 전형 하나를 눌러 공식 입결 원문을 살펴보세요.</p>
      </div>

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
                ${hasData ? `입결 ${count.toLocaleString()}건` : "입결 데이터 준비 중 · 안내 보기"}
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
            <span>전형 상관없이 수시·정시 전체 공식 입결을 자유롭게 탐색할게요.</span>
          </span>
          <span class="tree-escape-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
        </button>
      </div>
    </div>
  `;
}

export function renderTreeInputHint(state) {
  const { tree, scale, gpa, pct, engGrade } = state;
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);
  if (tree.path === "jeongsi") {
    return `
      <div class="tree-live-hint">
        참고 입력: <strong>국·수·탐 평균 ${pct.toFixed(1)}%</strong> · <strong>영어 ${engGrade}등급</strong> · ${escapeHtml(state.track)} (대학별 환산기준 미확인 행은 직접 비교하지 않고 원문 지표만 열람해요)
      </div>
    `;
  }
  if (!hasGpa) {
    return `
      <div class="tree-live-hint">
        ${scale}등급제 평균 내신이 아직 입력되지 않았어요. 숫자를 입력하거나 바로 공식 입결 원문 탐색으로 이동할 수 있어요.
      </div>
    `;
  }
  if (scale === "5") {
    const conv = convert5To9Range(gpa);
    return `
      <div class="tree-live-hint tabular">
        5등급제 <strong>${gpa.toFixed(2)}등급</strong>의 9등급 참고 폭은 약 <strong>${conv.low.toFixed(2)} ~ ${conv.high.toFixed(2)}등급</strong>이에요 (<strong>공식 환산 아님 · 모델 ${escapeHtml(conv.modelVersion)}</strong>). 공시 척도·환산공식이 확인된 경우에도 양 끝 경계가 다르면 <strong>경계 · 단일 판정 보류</strong>로 표시해요.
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

  if (tree.path === "jeongsi") {
    return `
      <div class="tree-stage">
        ${renderProgressBar(tree)}

        <div class="tree-question-head">
          <h1 class="tree-question-title" tabindex="-1">수능(모의고사) 백분위가 몇 점인가요?</h1>
          <p class="tree-question-sub">국어·수학·탐구 평균 백분위(0~100%)를 참고 입력하고 전국 정시 공식 입결 원문을 탐색하세요.</p>
        </div>

        <section class="tree-input-card" aria-label="정시 수능 백분위 참고 입력">
          <div class="tree-field-group">
            <label class="tree-field-label" for="tree-pct-input">국·수·탐 평균 백분위 (% · 참고 입력)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-pct" data-delta="-1" aria-label="백분위 1% 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
                <input id="tree-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${pct.toFixed(1)}" inputmode="decimal" data-action="input-pct" />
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
              <select id="tree-eng-select" class="select-light select-tall" data-action="set-eng">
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
            <span>정시 공식 입결 탐색 결과 보기 (${(data.cutoffsMeta?.jeongsiTotal || (data.jeongsi || []).length).toLocaleString()}건)</span>
            ${ICONS.chevronRight}
          </button>
        </section>
      </div>
    `;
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
      ? "논술 전형은 대학별 논술 시험과 수능최저가 핵심이에요. 공개된 공식 원문 입결을 열람합니다."
      : isSilgi
        ? "실기·특기자 전형은 실기 성적 비중이 매우 커요. 공개된 공식 원문 입결을 열람합니다."
        : "대학별 반영교과·수능최저 기준을 확인하며 공식 입결 원문과 과거 지표를 탐색해요.";

  return `
    <div class="tree-stage">
      ${renderProgressBar(tree)}

      <div class="tree-question-head">
        <h1 class="tree-question-title" tabindex="-1">${escapeHtml(questionTitle)}</h1>
        <p class="tree-question-sub">${escapeHtml(questionSub)}</p>
      </div>

      <section class="tree-input-card" aria-label="${escapeHtml(subTitle)} 참고 내신 입력">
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
          <label class="tree-field-label" for="tree-gpa-input">내 평균 내신 (${scale}등급제, 1.00~${maxGpa.toFixed(2)})</label>
          <div class="big-number-row">
            <button type="button" class="stepper-btn stepper-btn-light tree-stepper" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
            <div class="big-input-wrap big-input-wrap-bordered tree-big-input">
              <input id="tree-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${hasGpa ? gpa.toFixed(2) : ""}" placeholder="${scale}등급 입력" inputmode="decimal" data-action="input-gpa" />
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
          <span>${escapeHtml(subTitle)} 공식 입결 탐색 결과 보기 (${countForType.toLocaleString()}건)</span>
          ${ICONS.chevronRight}
        </button>
      </section>
    </div>
  `;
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
    whatIsIt: "해당 전형의 공식 입결 데이터가 아직 로드되지 않았어요.",
    whyPending: "지어낸 숫자를 넣지 않기 위해 '준비 중'으로 안내하고 있어요.",
    howToCheck: "아래 대학 입학처 바로가기에서 공식 모집요강과 입시결과 원문을 확인해 주세요.",
  };

  return `
    <div class="tree-stage">
      ${renderProgressBar(tree)}

      <section class="tree-prep-hero">
        <span class="tier-badge badge-pending">${escapeHtml(info.badge)}</span>
        <h1 class="tree-question-title mt-10" tabindex="-1">${escapeHtml(info.title)}</h1>
        <p class="tree-question-sub">지어낸 숫자는 넣지 않고, 쉬운 설명과 대학 입학처 공식 링크를 먼저 안내해 드려요.</p>
      </section>

      <section class="card stack" aria-label="${escapeHtml(tree.susiType)} 쉬운 설명">
        <div class="tree-explain-block">
          <h2 class="section-title mb-6">${escapeHtml(tree.susiType)} 전형이 뭔가요?</h2>
          <p class="no-margin">${escapeHtml(info.whatIsIt)}</p>
        </div>
        <div class="tree-explain-block">
          <h3 class="sub-block-title">왜 숫자가 안 나오나요?</h3>
          <p class="no-margin">${escapeHtml(info.whyPending)}</p>
        </div>
        <div class="tree-explain-block">
          <h3 class="sub-block-title">어떻게 확인하면 좋나요?</h3>
          <p class="no-margin">${escapeHtml(info.howToCheck)}</p>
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

export function renderTreeResultDynamicArea(state, data) {
  const { tree } = state;
  const loadStatus = data?._loadStatus || {};

  if (tree.path === "jeongsi" && loadStatus.jeongsi?.status === "error" && (!data.jeongsi || data.jeongsi.length === 0)) {
    return renderPartialErrorCard("jeongsi", "정시 공식 입결", loadStatus.jeongsi.error);
  }
  if (tree.path === "susi" && loadStatus.susi?.status === "error" && (!data.susi || data.susi.length === 0)) {
    return renderPartialErrorCard("susi", "수시 공식 입결", loadStatus.susi.error);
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
    <!-- 동일 공식 확인 행 색 집계 (환산기준 미확인 행 제외) -->
    <div class="tier-summary-grid no-print" role="group" aria-label="동일 공식 확인 행 구간별 필터">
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
    </div>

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

    <section aria-label="공식 입결 탐색 결과 목록">
      <div class="section-head-between mb-12">
        <h2 class="section-title no-margin">공식 입결 탐색 결과 (${res.filtered.length.toLocaleString()}건 · 수록 캠퍼스 ${res.campusCount}곳)</h2>
        <div class="inline-actions-wrap no-print">
          ${tree.tier !== "전체" ? `<button type="button" class="link-btn" data-action="tree-tier" data-val="전체">구간 필터 해제</button>` : ""}
          ${hasFilter ? `<button type="button" class="link-btn" data-action="tree-reset-filters">필터 초기화</button>` : ""}
        </div>
      </div>

      ${
        visible.length === 0
          ? `<div class="card empty-state-card">
              <p class="empty-state-title">조건에 맞는 공식 입결 행이 없어요.</p>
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

    ${renderResultCaveatFooter()}
  `;
}

function renderVerdictResultStep(state, data) {
  const { tree, scale, gpa, pct, engGrade, track } = state;
  const isJeongsi = tree.path === "jeongsi";
  const isHakjong = !isJeongsi && tree.susiType === "학종";
  const isNonsul = !isJeongsi && tree.susiType === "논술";
  const isSilgi = !isJeongsi && tree.susiType === "실기·특기자";
  const hasGpa = typeof gpa === "number" && Number.isFinite(gpa);

  const title = isJeongsi
    ? "정시 공식 입결 탐색 결과"
    : isHakjong
      ? "수시 학생부종합(학종) 공식 입결 탐색 결과"
      : isNonsul
        ? "수시 논술 공식 입결 탐색 결과"
        : isSilgi
          ? "수시 실기·특기자 공식 입결 탐색 결과"
          : "수시 학생부교과 공식 입결 탐색 결과";

  const typeFilterLabel = isHakjong
    ? "학생부종합만 보기"
    : isNonsul
      ? "논술만 보기"
      : isSilgi
        ? "실기·특기자만 보기"
        : "학생부교과만 보기";

  const summaryLine = isJeongsi
    ? `참고 입력: 국·수·탐 평균 ${pct.toFixed(1)}% · 영어 ${engGrade}등급 · ${track}`
    : `참고 입력: ${scale}등급제 ${hasGpa ? `${gpa.toFixed(2)}등급` : "미입력"} · ${track} · ${typeFilterLabel}`;

  const strengthSummary = isHakjong ? summarizeHakjongStrengths(tree.hakjongStrengths) : null;

  return `
    <div class="tree-stage">
      ${renderProgressBar(tree)}

      <section class="tree-result-banner" aria-label="입력 요약">
        <div class="tree-result-banner-main">
          <h1 class="tree-result-title" tabindex="-1">${escapeHtml(title)}</h1>
          <p class="tree-result-summary tabular">${escapeHtml(summaryLine)}</p>
          <p class="tree-result-disclaimer">공식 입결 탐색 · 과거 지표 참고 | 대학별 환산기준 미확인 행은 직접 비교 불가로 원문 지표만 열람합니다</p>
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

      <div class="concept-box">
        ${
          isHakjong
            ? `<strong>학종 읽기 안내</strong> — 학종은 내신 숫자로 정량 비교하지 않고 <strong>교과 성적 참고</strong>로만 원문 지표를 표시해요. 아래 2027 학종 서류평가 요소·비율을 함께 확인하세요.`
            : isNonsul
              ? `<strong>논술 전형 참고 안내</strong> — 논술은 논술고사와 수능최저가 핵심이에요. 내신 컷은 <strong>단순 참고</strong>로 열람하고 컷이 빈 학과는 <strong>컷 미공개</strong>로 표시해요.`
              : isSilgi
                ? `<strong>실기·특기자 전형 참고 안내</strong> — 실기 비중이 매우 크므로 내신 컷은 <strong>단순 참고</strong>로만 열람하세요.`
                : `<strong>공식 입결 읽기 안내</strong> — ${escapeHtml(GLOSSARY.comparisonPolicy.plain)}`
        }
      </div>

      <section class="filter-panel no-print" aria-label="결과 필터">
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
          <div>
            <label class="field-label-dark" for="tree-year-select">입결 학년도 구분</label>
            <select id="tree-year-select" class="select-light" data-action="tree-year">
              <option value="전체" ${!tree.year || tree.year === "전체" ? "selected" : ""}>전체 학년도 (2026·2025·2024 구분 표기)</option>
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
                <option value="군외" ${tree.group === "군외" ? "selected" : ""}>군외 (과기원 등)</option>
                <option value="미표기" ${tree.group === "미표기" ? "selected" : ""}>군 미표기 (요강확인)</option>
              </select>
            </div>
          `
              : ""
          }
        </div>

        ${renderAdvancedFilterPanel("tree", tree, isJeongsi ? "jeongsi" : "susi")}
      </section>

      <div id="tree-result-dynamic" class="stack">
        ${renderTreeResultDynamicArea(state, data)}
      </div>

      ${isHakjong ? renderHolisticReviewSection(data.holisticReview, state.holisticUnivFilter || "전체") : ""}

      ${renderExternalLinksSection(isJeongsi ? "jeongsi" : "susi", isJeongsi ? {} : { susiType: tree.susiType })}

      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-primary" data-nav="summary">
          ${ICONS.report}
          <span>요약·비교 카드 보기 (담아둔 대학 ${state.savedIds.length}개)</span>
        </button>
        <button type="button" class="btn-secondary" data-action="tree-open-virtual-detail">
          ${ICONS.compass}
          <span>자유 탐색 모드에서 더 자세히 보기</span>
        </button>
      </div>
    </div>
  `;
}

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
  if (tree.path === "susi" && !hasTreeDataForSusiType(data.susi, tree.susiType, data.cutoffsMeta)) {
    return renderPrepResultStep(state, data);
  }
  return renderVerdictResultStep(state, data);
}
