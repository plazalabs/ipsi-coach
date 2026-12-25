import {
  evaluateJeongsi,
  summarizeTiers,
  matchKoreanSearch,
  TIER_META,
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

function formatGroupBadge(group) {
  if (!group || group === "미표기") return "모집군 요강확인";
  return `${group}군`;
}

export function renderJeongsiResultsSection(state, data) {
  const { pct, engGrade, track, jeongsiFilter } = state;

  const baseRows = data.jeongsi.filter((row) => {
    if (jeongsiFilter.region !== "전체" && row.region !== jeongsiFilter.region) return false;
    if (jeongsiFilter.group !== "전체" && row.group !== jeongsiFilter.group) return false;
    if (jeongsiFilter.onlyMyTrack && row.track !== "공통" && row.track !== track) return false;
    if (jeongsiFilter.query) {
      const target = `${row.univName} ${row.dept} ${row.college} ${row.region} ${row.admissionName}`;
      if (!matchKoreanSearch(target, jeongsiFilter.query)) return false;
    }
    return true;
  });

  const evaluatedAll = baseRows.map((row) => ({
    row,
    eval: evaluateJeongsi(pct, engGrade, row),
  }));

  const tierCounts = summarizeTiers(evaluatedAll);

  const filtered = evaluatedAll
    .filter((item) => jeongsiFilter.tier === "전체" || item.eval.tier === jeongsiFilter.tier)
    .sort((a, b) => {
      const oDiff = TIER_META[a.eval.tier].order - TIER_META[b.eval.tier].order;
      if (oDiff !== 0) return oDiff;
      return Math.abs(a.eval.diffFromCut70) - Math.abs(b.eval.diffFromCut70);
    });

  const displayLimit = jeongsiFilter.limit || 40;
  const visibleRows = filtered.slice(0, displayLimit);

  const pendingUnivs = data.universities.filter((u) => {
    if (u.hasJeongsiData) return false;
    if (jeongsiFilter.region !== "전체" && u.region !== jeongsiFilter.region) return false;
    if (jeongsiFilter.query && !matchKoreanSearch(`${u.name} ${u.campus} ${u.region} ${u.sido}`, jeongsiFilter.query)) {
      return false;
    }
    return true;
  });

  const hasActiveFilter =
    jeongsiFilter.region !== "전체" ||
    jeongsiFilter.group !== "전체" ||
    jeongsiFilter.tier !== "전체" ||
    !jeongsiFilter.onlyMyTrack ||
    Boolean(jeongsiFilter.query);

  const emptyDetail =
    jeongsiFilter.region === "제주"
      ? "제주 권역은 아직 공식 정시 입결 파일 수집 준비 중이에요. 아래 '정시 데이터 준비 중인 대학'에서 제주대학교 입학처 바로가기를 확인할 수 있어요."
      : "검색어를 줄이거나 지역·모집군·색깔 필터를 '전체'로 바꿔서 다시 확인해 보세요.";

  return `
    <!-- 색깔별 바로가기 타일 -->
    <div class="tier-summary-grid no-print" role="group" aria-label="정시 합격 가능성 색깔별 필터">
      ${[
        ["safe", "● 안정", tierCounts.safe],
        ["appropriate", "◆ 적정", tierCounts.appropriate],
        ["bold", "▲ 소신", tierCounts.bold],
        ["reach", "★ 상향", tierCounts.reach],
      ]
        .map(([k, label, cnt]) => {
          const selected = jeongsiFilter.tier === k;
          return `
        <button type="button" class="tier-tile tier-tile-${k} ${selected ? "is-selected" : ""}" data-action="jeongsi-tier-btn" data-val="${selected ? "전체" : k}" aria-pressed="${selected}">
          <span class="tier-badge badge-${k}">${label}</span>
          <span class="tier-count">${cnt}개</span>
        </button>`;
        })
        .join("")}
    </div>

    <!-- 결과 목록 -->
    <section aria-label="정시 판정 결과 목록">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
        <h2 class="section-title" style="margin:0;">공식 정시 입결 판정 (${filtered.length}개 학과)</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;" class="no-print">
          ${
            jeongsiFilter.tier !== "전체"
              ? `<button type="button" class="link-btn" data-action="jeongsi-tier-btn" data-val="전체">색깔 필터 해제</button>`
              : ""
          }
          ${
            hasActiveFilter
              ? `<button type="button" class="link-btn" data-action="jeongsi-reset-filters">필터 초기화</button>`
              : ""
          }
        </div>
      </div>

      ${
        visibleRows.length === 0
          ? `<div class="card empty-state-card">
              <p style="font-weight:800; font-size:1.1rem; margin:0; color:var(--primary);">조건에 맞는 공식 정시 입결 학과가 없어요.</p>
              <p class="source-caption" style="margin:0;">${escapeHtml(emptyDetail)}</p>
              ${
                hasActiveFilter
                  ? `<div class="empty-actions">
                      <button type="button" class="btn-secondary" data-action="jeongsi-reset-filters">필터 전체 초기화</button>
                    </div>`
                  : ""
              }
            </div>`
          : `<div class="results-list">
              ${visibleRows.map((item) => renderJeongsiCard(item, state)).join("")}
            </div>`
      }

      ${
        filtered.length > displayLimit
          ? `<div style="margin-top:16px;" class="no-print">
              <button type="button" class="btn-secondary" style="width:100%;" data-action="jeongsi-load-more">
                더 보기 (${filtered.length - displayLimit}개 학과 남음)
              </button>
            </div>`
          : ""
      }
    </section>

    <!-- 데이터 준비 중 대학 -->
    <section class="card" aria-label="정시 데이터 준비 중 대학">
      <h2 class="section-title">정시 데이터 준비 중인 대학 (${pendingUnivs.length}개 캠퍼스)</h2>
      <p class="source-caption" style="margin: 0 0 14px;">
        공식 입결이 아직 정제되지 않은 전국 대학은 임의 수치를 넣지 않고 <strong>데이터 준비 중</strong>으로 안내해요.
      </p>
      ${
        pendingUnivs.length === 0
          ? `<p class="source-caption" style="margin:0; padding:12px; background:var(--surface-low); border-radius:8px;">
              현재 검색·지역 조건에 해당하는 '정시 데이터 준비 중' 대학은 없어요.
            </p>`
          : `<div class="pending-grid">
              ${pendingUnivs
                .slice(0, jeongsiFilter.showAllPending ? 250 : 10)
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
              pendingUnivs.length > 10 && !jeongsiFilter.showAllPending
                ? `<button type="button" class="btn-secondary no-print" style="width:100%; margin-top:12px;" data-action="jeongsi-show-all-pending">
                    데이터 준비 중 대학 더 보기 (${pendingUnivs.length}개 전체)
                  </button>`
                : ""
            }`
      }
    </section>
  `;
}

export function renderJeongsiView(state, data) {
  const { pct, engGrade, track, jeongsiFilter, subjPct } = state;

  return `
    <div class="stack">
      <div class="page-header">
        <h1 class="page-title">정시 가능 대학 찾기</h1>
        <p class="page-subtitle">수능·모의고사 백분위를 넣으면 전국 대학 정시 합격선과 바로 비교해요.</p>
      </div>

      <!-- 백분위 + 영어 등급 입력 카드 -->
      <section class="card no-print" aria-label="수능 백분위 입력">
        <div class="input-grid-2">
          <div>
            <label class="field-label-dark" for="jeongsi-pct-input">국·수·탐 평균 백분위 (0~100)</label>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="-1" aria-label="백분위 1점 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="jeongsi-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${pct.toFixed(1)}" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="1" aria-label="백분위 1점 올리기">+</button>
            </div>
          </div>

          <div>
            <label class="field-label-dark" for="jeongsi-eng-select">영어 등급 (절대평가 1~9등급)</label>
            <select id="jeongsi-eng-select" class="select-light" style="min-height:56px; font-size:1.1rem;" data-action="set-eng">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                .map((g) => `<option value="${g}" ${engGrade === g ? "selected" : ""}>영어 ${g}등급</option>`)
                .join("")}
            </select>
          </div>
        </div>

        <!-- 과목별 개별 백분위 빠른 계산기 -->
        <details style="margin-top:10px;">
          <summary class="details-summary-btn">
            국어 · 수학 · 탐구 과목별로 따로 입력해서 평균 계산하기
          </summary>
          <div class="inline-controls" style="margin-top:10px;">
            <div>
              <label class="field-label-dark" for="pct-kor">국어 백분위</label>
              <input id="pct-kor" type="number" min="0" max="100" value="${subjPct.kor}" class="select-light" data-action="subj-pct" data-subj="kor" />
            </div>
            <div>
              <label class="field-label-dark" for="pct-math">수학 백분위</label>
              <input id="pct-math" type="number" min="0" max="100" value="${subjPct.math}" class="select-light" data-action="subj-pct" data-subj="math" />
            </div>
            <div>
              <label class="field-label-dark" for="pct-inq">탐구 평균 백분위</label>
              <input id="pct-inq" type="number" min="0" max="100" value="${subjPct.inq}" class="select-light" data-action="subj-pct" data-subj="inq" />
            </div>
          </div>
        </details>
      </section>

      <!-- 쉬운 용어 풀이 + 면책 고지 -->
      <div class="concept-box">
        <strong>수능 백분위</strong> — ${escapeHtml(GLOSSARY.percentile.plain)}<br />
        <strong>모집군 (가·나·다군)</strong> — ${escapeHtml(GLOSSARY.recruitmentGroup.plain)}<br />
        <strong>합격 보장 아님 · 작년 기준</strong> — 대학마다 국·수·탐 반영 비율과 영어 감점이 달라요. 최종 지원 전 입학처 환산점수를 꼭 확인하세요.
      </div>

      <!-- 지역 · 모집군 · 검색 필터 -->
      <section class="filter-panel no-print" aria-label="정시 필터">
        <div class="search-input-wrap">
          ${ICONS.search}
          <label class="sr-only" for="jeongsi-search">정시 대학명, 학과명, 초성 검색</label>
          <input type="search" id="jeongsi-search" class="search-input" value="${escapeHtml(jeongsiFilter.query)}" placeholder="대학명·학과명·초성 검색 (예: 강원대, 공주대, ㅈㅂㄷ)" data-action="jeongsi-search" />
          <button type="button" id="jeongsi-search-clear" class="search-clear-btn" data-action="jeongsi-clear-search" aria-label="검색어 지우기" ${jeongsiFilter.query ? "" : "hidden"}>×</button>
        </div>

        <div>
          <span class="field-label-dark">지역 선택 (지방대 포함 전국 8권역)</span>
          <div class="region-scroll" role="group" aria-label="정시 지역 필터">
            ${REGIONS.map(
              (r) =>
                `<button type="button" class="filter-chip ${jeongsiFilter.region === r ? "is-active" : ""}" data-action="jeongsi-region" data-val="${r}" aria-pressed="${jeongsiFilter.region === r}">${r}</button>`
            ).join("")}
          </div>
        </div>

        <div class="inline-controls">
          <div>
            <label class="field-label-dark" for="jeongsi-group-select">모집군 (가/나/다군)</label>
            <select id="jeongsi-group-select" class="select-light" data-action="jeongsi-group">
              <option value="전체" ${jeongsiFilter.group === "전체" ? "selected" : ""}>가·나·다군 전체</option>
              <option value="가" ${jeongsiFilter.group === "가" ? "selected" : ""}>가군만</option>
              <option value="나" ${jeongsiFilter.group === "나" ? "selected" : ""}>나군만</option>
              <option value="다" ${jeongsiFilter.group === "다" ? "selected" : ""}>다군만</option>
              <option value="미표기" ${jeongsiFilter.group === "미표기" ? "selected" : ""}>군 미표기 (요강확인)</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="jeongsi-track-select">계열 보기</label>
            <select id="jeongsi-track-select" class="select-light" data-action="jeongsi-track-toggle">
              <option value="mine" ${jeongsiFilter.onlyMyTrack ? "selected" : ""}>내 계열(${escapeHtml(track)}·공통)만</option>
              <option value="all" ${!jeongsiFilter.onlyMyTrack ? "selected" : ""}>문과·이과 전체 보기</option>
            </select>
          </div>
          <div>
            <label class="field-label-dark" for="jeongsi-tier-select">합격 가능성 색깔</label>
            <select id="jeongsi-tier-select" class="select-light" data-action="jeongsi-tier">
              <option value="전체" ${jeongsiFilter.tier === "전체" ? "selected" : ""}>전체 보기</option>
              <option value="safe" ${jeongsiFilter.tier === "safe" ? "selected" : ""}>초록 · 안정</option>
              <option value="appropriate" ${jeongsiFilter.tier === "appropriate" ? "selected" : ""}>파랑 · 적정</option>
              <option value="bold" ${jeongsiFilter.tier === "bold" ? "selected" : ""}>주황 · 소신</option>
              <option value="reach" ${jeongsiFilter.tier === "reach" ? "selected" : ""}>빨강 · 상향</option>
            </select>
          </div>
        </div>
      </section>

      <div id="jeongsi-dynamic-area" class="stack">
        ${renderJeongsiResultsSection(state, data)}
      </div>

      <!-- 정시 외부 공식 자료 링크 (서울시교육청 · 대학어디가) -->
      ${renderExternalLinksSection("jeongsi")}
    </div>
  `;
}

function renderJeongsiCard({ row, eval: ev }, state) {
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
