import {
  evaluateSusi,
  summarizeTiers,
  matchKoreanSearch,
  TIER_META,
  HAKJONG_TIER_META,
  getCutMetricLabels,
} from "../core/evaluator.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { ICONS, escapeHtml } from "../icons.js";

const REGIONS = [
  "전체",
  "부산·울산·경남",
  "대구·경북",
  "대전·세종·충청",
  "광주·전라",
  "강원",
  "경기·인천",
  "서울",
  "제주",
];

function formatPendingName(u) {
  return u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name;
}

export function renderSusiResultsSection(state, data) {
  const { scale, gpa, track, susiFilter } = state;
  const isHakjongOnly = susiFilter.admType === "학종";
  const tileLabels = isHakjongOnly
    ? [
        ["safe", HAKJONG_TIER_META.safe.symbol + " " + HAKJONG_TIER_META.safe.label],
        ["appropriate", HAKJONG_TIER_META.appropriate.symbol + " " + HAKJONG_TIER_META.appropriate.label],
        ["bold", HAKJONG_TIER_META.bold.symbol + " " + HAKJONG_TIER_META.bold.label],
        ["reach", HAKJONG_TIER_META.reach.symbol + " " + HAKJONG_TIER_META.reach.label],
      ]
    : susiFilter.admType === "교과"
      ? [
          ["safe", "● 안정"],
          ["appropriate", "◆ 적정"],
          ["bold", "▲ 소신"],
          ["reach", "★ 상향"],
        ]
      : [
          ["safe", "● 안정·교과상위"],
          ["appropriate", "◆ 적정"],
          ["bold", "▲ 소신"],
          ["reach", "★ 상향"],
        ];

  // 1. 조건 필터링 (지역, 계열, 전형, 검색)
  const baseRows = data.susi.filter((row) => {
    if (susiFilter.region !== "전체" && row.region !== susiFilter.region) return false;
    if (susiFilter.admType !== "전체" && row.admissionType !== susiFilter.admType) return false;
    if (susiFilter.onlyMyTrack && row.track !== "공통" && row.track !== track) return false;
    if (susiFilter.query) {
      const target = `${row.univName} ${row.dept} ${row.college} ${row.region} ${row.admissionName}`;
      if (!matchKoreanSearch(target, susiFilter.query)) return false;
    }
    return true;
  });

  // 2. 판정 계산
  const evaluatedAll = baseRows.map((row) => ({
    row,
    eval: evaluateSusi(gpa, scale, row),
  }));

  const tierCounts = summarizeTiers(evaluatedAll);

  // 3. 색깔 판정 필터 적용 + 합격선 가까운 순 정렬 (초록→파랑→주황→빨강)
  const filtered = evaluatedAll
    .filter((item) => susiFilter.tier === "전체" || item.eval.tier === susiFilter.tier)
    .sort((a, b) => {
      const oDiff = TIER_META[a.eval.tier].order - TIER_META[b.eval.tier].order;
      if (oDiff !== 0) return oDiff;
      return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
    });

  const displayLimit = susiFilter.limit || 40;
  const visibleRows = filtered.slice(0, displayLimit);

  // 4. 데이터 준비 중인 전국 대학 목록 (같은 지역·검색 조건 일치)
  const pendingUnivs = data.universities.filter((u) => {
    if (u.hasSusiData) return false;
    if (susiFilter.region !== "전체" && u.region !== susiFilter.region) return false;
    if (susiFilter.query && !matchKoreanSearch(`${u.name} ${u.campus} ${u.region} ${u.sido}`, susiFilter.query)) {
      return false;
    }
    return true;
  });

  const hasActiveFilter =
    susiFilter.region !== "전체" ||
    susiFilter.admType !== "전체" ||
    susiFilter.tier !== "전체" ||
    !susiFilter.onlyMyTrack ||
    Boolean(susiFilter.query);

  const emptyDetail =
    susiFilter.region === "제주"
      ? "제주 권역은 아직 공식 입결 파일 수집 준비 중이에요. 아래 '데이터 준비 중인 대학'에서 제주대학교 입학처 바로가기를 확인할 수 있어요."
      : "검색어를 줄이거나 지역·전형·색깔 필터를 '전체'로 바꿔서 다시 확인해 보세요.";

  return `
    <!-- 색깔별 바로가기 타일 -->
    <div class="tier-summary-grid no-print" role="group" aria-label="합격 가능성 색깔별 필터">
      ${tileLabels
        .map(([k, label]) => {
          const cnt = tierCounts[k];
          const selected = susiFilter.tier === k;
          return `
        <button type="button" class="tier-tile tier-tile-${k} ${selected ? "is-selected" : ""}" data-action="susi-tier-btn" data-val="${selected ? "전체" : k}" aria-pressed="${selected}">
          <span class="tier-badge badge-${k}">${label}</span>
          <span class="tier-count">${cnt}개</span>
        </button>`;
        })
        .join("")}
    </div>

    ${
      isHakjongOnly
        ? `<div class="notice-bar notice-info">
            <span>${ICONS.alert}</span>
            <span><strong>학종(학생부종합) 안내</strong> — ${escapeHtml(GLOSSARY.hakjongTop.plain)}</span>
          </div>`
        : ""
    }

    <!-- 결과 목록 -->
    <section aria-label="수시 판정 결과 목록">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
        <h2 class="section-title" style="margin:0;">공식 입결 판정 결과 (${filtered.length}개 학과)</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;" class="no-print">
          ${
            susiFilter.tier !== "전체"
              ? `<button type="button" class="link-btn" data-action="susi-tier-btn" data-val="전체">색깔 필터 해제</button>`
              : ""
          }
          ${
            hasActiveFilter
              ? `<button type="button" class="link-btn" data-action="susi-reset-filters">필터 초기화</button>`
              : ""
          }
        </div>
      </div>

      ${
        visibleRows.length === 0
          ? `<div class="card empty-state-card">
              <p style="font-weight:800; font-size:1.1rem; margin:0; color:var(--primary);">조건에 맞는 공식 입결 학과가 없어요.</p>
              <p class="source-caption" style="margin:0;">${escapeHtml(emptyDetail)}</p>
              ${
                hasActiveFilter
                  ? `<div class="empty-actions">
                      <button type="button" class="btn-secondary" data-action="susi-reset-filters">필터 전체 초기화</button>
                    </div>`
                  : ""
              }
            </div>`
          : `<div class="results-list">
              ${visibleRows.map((item) => renderSusiCard(item, state)).join("")}
            </div>`
      }

      ${
        filtered.length > displayLimit
          ? `<div style="margin-top:16px;" class="no-print">
              <button type="button" class="btn-secondary" style="width:100%;" data-action="susi-load-more">
                더 보기 (${filtered.length - displayLimit}개 학과 남음)
              </button>
            </div>`
          : ""
      }
    </section>

    <!-- 데이터 준비 중 전국 대학 섹션 -->
    <section class="card" aria-label="데이터 준비 중 대학 목록">
      <h2 class="section-title">데이터 준비 중인 대학 (${pendingUnivs.length}개 캠퍼스)</h2>
      <p class="source-caption" style="margin: 0 0 14px;">
        지어낸 숫자를 넣지 않기 위해, 아직 공식 입결 파일이 정제되지 않은 전국 대학은 <strong>데이터 준비 중</strong>으로 표시해요. 입학처 바로가기로 공식 입결을 확인할 수 있어요.
      </p>
      ${
        pendingUnivs.length === 0
          ? `<p class="source-caption" style="margin:0; padding:12px; background:var(--surface-low); border-radius:8px;">
              현재 검색·지역 조건에 해당하는 '데이터 준비 중' 대학은 없어요.
            </p>`
          : `<div class="pending-grid">
              ${pendingUnivs
                .slice(0, susiFilter.showAllPending ? 250 : 12)
                .map(
                  (u) => `
                <div class="pending-card">
                  <div>
                    <div style="font-weight:800; color:var(--primary);">${escapeHtml(formatPendingName(u))}</div>
                    <div class="source-caption">${escapeHtml(u.region)} · ${escapeHtml(u.sido)} · ${escapeHtml(u.type)}</div>
                  </div>
                  <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                    <span class="tier-badge badge-pending">데이터 준비 중</span>
                    ${
                      u.admissionUrl
                        ? `<a class="link-btn" href="${escapeHtml(u.admissionUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(u.name)} 입학처 새 창에서 열기">입학처</a>`
                        : ""
                    }
                  </div>
                </div>`
                )
                .join("")}
            </div>
            ${
              pendingUnivs.length > 12 && !susiFilter.showAllPending
                ? `<button type="button" class="btn-secondary no-print" style="width:100%; margin-top:12px;" data-action="susi-show-all-pending">
                    데이터 준비 중 대학 더 보기 (${pendingUnivs.length}개 전체)
                  </button>`
                : ""
            }`
      }
    </section>
  `;
}

export function renderSusiView(state, data) {
  const { scale, gpa, track, susiFilter } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;
  const isHakjongOnly = susiFilter.admType === "학종";

  return `
    <div class="stack">
      <div class="page-header">
        <h1 class="page-title">수시 가능 대학 찾기</h1>
        <p class="page-subtitle">내 내신 성적과 작년 대학 입학처 공식 합격선을 색깔로 바로 비교해요.</p>
      </div>

      <!-- 빠른 내신 수정 바 -->
      <section class="card no-print" aria-label="내신 등급 조절">
        <div class="input-grid-2">
          <div>
            <span class="field-label-dark">내신 체제</span>
            <div class="segmented segmented-light" role="group" aria-label="내신 체제">
              <button type="button" class="seg-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5" aria-pressed="${scale === "5"}">5등급제</button>
              <button type="button" class="seg-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9" aria-pressed="${scale === "9"}">9등급제</button>
            </div>
          </div>
          <div>
            <label class="field-label-dark" for="susi-gpa-input">내 평균 내신 (${scale}등급제)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="susi-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${gpa.toFixed(2)}" inputmode="decimal" data-action="input-gpa" />
                <span class="big-input-unit">등급</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
            </div>
          </div>
        </div>
      </section>

      <!-- 쉬운 용어 풀이 + 면책 고지 -->
      <div class="concept-box">
        <strong>70%컷</strong> — ${escapeHtml(GLOSSARY.cut70.plain)}<br />
        <strong>교과 vs 학종</strong> — 교과는 내신 숫자 중심, 학종은 내신+세특·과목 선택 종합 평가라 <strong>학종에는 '안정'을 쓰지 않고 '교과선 상위'로 표시</strong>해요.<br />
        <strong>합격 보장 아님 · 작년 기준</strong> — 실제 지원 전에는 꼭 대학 입학처 최신 모집요강을 확인하세요.
      </div>

      <!-- 지역 필터 + 검색 + 전형 필터 -->
      <section class="filter-panel no-print" aria-label="지역 및 전형 필터">
        <div class="search-input-wrap">
          ${ICONS.search}
          <label class="sr-only" for="susi-search">수시 대학명, 학과명, 초성 검색</label>
          <input type="search" id="susi-search" class="search-input" value="${escapeHtml(susiFilter.query)}" placeholder="대학명·학과명·초성 검색 (예: 경북대, 간호, ㄱㅂㄷ)" data-action="susi-search" />
          <button type="button" id="susi-search-clear" class="search-clear-btn" data-action="susi-clear-search" aria-label="검색어 지우기" ${susiFilter.query ? "" : "hidden"}>×</button>
        </div>

        <div>
          <span class="field-label-dark">지역 선택 (지방대 포함 전국 8권역)</span>
          <div class="region-scroll" role="group" aria-label="지역 필터">
            ${REGIONS.map(
              (r) =>
                `<button type="button" class="filter-chip ${susiFilter.region === r ? "is-active" : ""}" data-action="susi-region" data-val="${r}" aria-pressed="${susiFilter.region === r}">${r}</button>`
            ).join("")}
          </div>
        </div>

        <div class="inline-controls">
          <div>
            <label class="field-label-dark" for="susi-adm-select">전형 구분</label>
            <select id="susi-adm-select" class="select-light" data-action="susi-adm-type">
              <option value="전체" ${susiFilter.admType === "전체" ? "selected" : ""}>교과 + 학종 전체</option>
              <option value="교과" ${susiFilter.admType === "교과" ? "selected" : ""}>학생부교과 (내신 중심)</option>
              <option value="학종" ${susiFilter.admType === "학종" ? "selected" : ""}>학생부종합 (내신+세특)</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="susi-track-select">계열 보기</label>
            <select id="susi-track-select" class="select-light" data-action="susi-track-toggle">
              <option value="mine" ${susiFilter.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track)}·공통)만</option>
              <option value="all" ${!susiFilter.onlyMyTrack ? "selected" : ""}>문과·이과 전체 보기</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="susi-tier-select">합격 가능성 색깔</label>
            <select id="susi-tier-select" class="select-light" data-action="susi-tier">
              <option value="전체" ${susiFilter.tier === "전체" ? "selected" : ""}>전체 보기</option>
              <option value="safe" ${susiFilter.tier === "safe" ? "selected" : ""}>${isHakjongOnly ? "초록 · 교과선 상위" : "초록 · 안정 (학종: 교과선 상위)"}</option>
              <option value="appropriate" ${susiFilter.tier === "appropriate" ? "selected" : ""}>${isHakjongOnly ? "파랑 · 교과선 적정" : "파랑 · 적정"}</option>
              <option value="bold" ${susiFilter.tier === "bold" ? "selected" : ""}>${isHakjongOnly ? "주황 · 교과선 하단" : "주황 · 소신"}</option>
              <option value="reach" ${susiFilter.tier === "reach" ? "selected" : ""}>${isHakjongOnly ? "빨강 · 도전권" : "빨강 · 상향"}</option>
            </select>
          </div>
        </div>
      </section>

      <div id="susi-dynamic-area" class="stack">
        ${renderSusiResultsSection(state, data)}
      </div>

      <!-- 수시 외부 공식 자료 링크 (서울시교육청 · 대학어디가) -->
      ${renderExternalLinksSection("susi", { susiType: susiFilter.admType })}
    </div>
  `;
}

function renderSusiCard({ row, eval: ev }, state) {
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
