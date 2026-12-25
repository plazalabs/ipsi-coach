/**
 * 목표 역산 (바텀업) 화면 렌더링 뷰
 * - 한 화면 한 질문: "어느 대학·학과에 가고 싶나요?"
 * - 대학·학과 검색(초성·캠퍼스 지원) + 인기 목표 큰 버튼 (서울대 의예과, 상명대 천안 등)
 * - 선택 시 전형별 필요 성적 카드 3종 (교과 / 학종 / 정시) + '이 과목 들어야 해요' (2028 대교협 권장과목)
 * - 디자인: 진학사·메가스터디·EBS 카드 위계 참고 + 더 단순하게 + Stitch 시안 색상 토큰 유지
 */

import {
  POPULAR_TARGETS,
  buildTargetCatalog,
  searchTargetCatalog,
  buildTargetReverseProfile,
} from "../core/bottomup.js";
import { renderExternalLinksSection } from "../core/externalLinks.js";
import { ICONS, escapeHtml } from "../icons.js";

let cachedCatalogRef = null;
let cachedCatalog = [];

function getCatalog(data) {
  if (cachedCatalogRef !== data) {
    cachedCatalog = buildTargetCatalog(data);
    cachedCatalogRef = data;
  }
  return cachedCatalog;
}

function formatGroupText(group) {
  if (!group || group === "미표기") return "모집군 요강확인";
  return `${group}군`;
}

/**
 * 검색 결과 동적 영역 (한글 IME 조합 유지를 위해 부분 갱신)
 */
export function renderBottomupSearchResults(state, data) {
  const query = (state.bottomup?.query || "").trim();
  if (!query) {
    return `
      <div class="bu-search-hint">
        예시로 <strong>"상명대 천안"</strong>, <strong>"서울대 의대"</strong>, <strong>"부산대 의예"</strong>, <strong>"경북대 컴공"</strong>, 초성 <strong>"ㅂㅅㄷ"</strong>처럼 입력해 보세요.
      </div>
    `;
  }

  const catalog = getCatalog(data);
  const hits = searchTargetCatalog(catalog, query, 24);

  if (hits.length === 0) {
    return `
      <div class="card empty-state-card">
        <p style="font-weight:800; font-size:1.1rem; margin:0; color:var(--primary);">
          "${escapeHtml(query)}"에 맞는 대학·학과를 찾지 못했어요.
        </p>
        <p class="source-caption" style="margin:0;">
          대학 이름만 짧게 입력하거나(예: 상명대, 경북대, 서울대) 아래 인기 목표 버튼을 눌러 보세요.
        </p>
        <div class="empty-actions">
          <button type="button" class="btn-secondary" data-action="bu-clear-search">검색어 지우기</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="bu-results-head">
      <h2 class="section-title" style="margin:0;">검색 결과 (${hits.length}개${hits.length >= 24 ? "+" : ""})</h2>
      <span class="source-caption">학과를 누르면 전형별 필요 성적과 2028 권장과목이 바로 나와요.</span>
    </div>
    <div class="bu-search-list" role="list" aria-label="목표 대학·학과 검색 결과">
      ${hits
        .map((item) => {
          const trackBits = [];
          if (item.hasGyogwa) trackBits.push("교과 입결");
          if (item.hasHakjong) trackBits.push("학종 입결");
          if (item.hasJeongsi) trackBits.push("정시 입결");
          if (item.hasSubjects2028) trackBits.push("2028 권장과목");
          return `
            <button type="button" class="bu-search-item" data-action="bu-select-target" data-univ-id="${escapeHtml(item.univId)}" data-dept="${escapeHtml(item.dept)}">
              <div class="bu-search-item-main">
                <div class="bu-search-item-univ">${escapeHtml(item.displayUniv)} · ${escapeHtml(item.region)}</div>
                <div class="bu-search-item-dept">${escapeHtml(item.dept)}</div>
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

/**
 * 1) 전형별 필요 성적 카드 — 학생부교과
 */
function renderGyogwaCard(card, state) {
  if (!card.available) {
    return `
      <article class="bu-track-card bu-track-pending">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">수시 · 학생부교과</div>
            <h3 class="bu-track-title">내신 등급으로 가는 길</h3>
          </div>
          <span class="tier-badge badge-pending">데이터 준비 중</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card.reason)}</p>
        ${
          card.admissionUrl
            ? `<div class="bu-track-foot">
                <a class="link-btn tree-link-btn" href="${escapeHtml(card.admissionUrl)}" target="_blank" rel="noopener noreferrer">
                  <span>입학처에서 교과 입결 보기</span>
                  ${ICONS.externalLink}
                </a>
              </div>`
            : ""
        }
      </article>
    `;
  }

  const { row, eval: ev, cut70In5, labels, gapSentence } = card;
  const isSaved = state.savedIds.includes(row.id);

  return `
    <article class="bu-track-card bu-track-${ev.tier}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">수시 · 학생부교과</div>
          <h3 class="bu-track-title">${escapeHtml(row.admissionName)}</h3>
        </div>
        <span class="tier-badge tier-badge-lg badge-${ev.tier}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="bu-primary-metric">
        <span class="bu-primary-label">필요 내신 기준 (${escapeHtml(labels.shortCut70)})</span>
        <strong class="bu-primary-value tabular">${row.cut70.toFixed(2)}등급</strong>
        <span class="bu-primary-sub tabular">
          9등급 기준 (${escapeHtml(labels.label50)} ${row.cut50.toFixed(2)}) · 5등급 환산 약 ${cut70In5.low.toFixed(1)}~${cut70In5.high.toFixed(1)}등급
        </span>
      </div>

      <div class="verdict-box verdict-${ev.tier}">
        ${escapeHtml(gapSentence)}
      </div>

      <div class="gauge-wrap" aria-label="교과 합격선 대비 내 내신 위치">
        <div class="gauge-track">
          <div class="gauge-center-line" title="작년 기준선"></div>
          <div class="gauge-pin pin-${ev.tier}" style="left: ${ev.barPct}%;" title="내 현재 내신 위치"></div>
        </div>
        <div class="gauge-labels">
          <span>도전 (상향)</span>
          <span>기준선 ${row.cut70.toFixed(2)}</span>
          <span>여유 (안정)</span>
        </div>
      </div>

      <div class="bu-track-meta-row tabular">
        <span>경쟁률 ${row.competitionRate != null ? `${row.competitionRate}:1` : "-"}</span>
        <span>${row.year}학년도 공식</span>
      </div>

      <div class="bu-track-foot">
        <span class="source-caption">출처: ${escapeHtml(row.univName)} 입학처 (${row.year} · ${escapeHtml(row.cutLabel)})</span>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <a class="link-btn" href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener noreferrer">입학처</a>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${row.id}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * 2) 전형별 필요 성적 카드 — 학생부종합(학종: '안정' 표현 절대 금지)
 */
function renderHakjongCard(card, state) {
  if (!card.available) {
    return `
      <article class="bu-track-card bu-track-pending">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">수시 · 학생부종합 (학종)</div>
            <h3 class="bu-track-title">내신 + 생기부로 가는 길</h3>
          </div>
          <span class="tier-badge badge-pending">데이터 준비 중</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card.reason)}</p>
        <div class="bu-hakjong-mini-guide">
          <strong>학종 생기부 핵심 체크</strong>
          <ul>
            ${card.saenggibuChecklist.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
          </ul>
        </div>
        ${
          card.admissionUrl
            ? `<div class="bu-track-foot">
                <a class="link-btn tree-link-btn" href="${escapeHtml(card.admissionUrl)}" target="_blank" rel="noopener noreferrer">
                  <span>입학처에서 학종 입결 보기</span>
                  ${ICONS.externalLink}
                </a>
              </div>`
            : ""
        }
      </article>
    `;
  }

  const { row, eval: ev, cut70In5, labels, gapSentence, saenggibuChecklist } = card;
  const isSaved = state.savedIds.includes(row.id);

  return `
    <article class="bu-track-card bu-track-${ev.tier}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">수시 · 학생부종합 (학종)</div>
          <h3 class="bu-track-title">${escapeHtml(row.admissionName)}</h3>
        </div>
        <span class="tier-badge tier-badge-lg badge-${ev.tier}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="bu-primary-metric">
        <span class="bu-primary-label">참고 내신선 (${escapeHtml(labels.shortCut70)}) + 생기부</span>
        <strong class="bu-primary-value tabular">${row.cut70.toFixed(2)}등급</strong>
        <span class="bu-primary-sub tabular">
          9등급 기준 (${escapeHtml(labels.label50)} ${row.cut50.toFixed(2)}) · 5등급 환산 약 ${cut70In5.low.toFixed(1)}~${cut70In5.high.toFixed(1)}등급
        </span>
      </div>

      <div class="verdict-box verdict-${ev.tier}">
        ${escapeHtml(gapSentence)}
        <div style="font-weight:600; margin-top:4px;">학종은 내신 점수만으로 '안정'을 단정할 수 없어요. 세특·이수과목을 꼭 함께 보세요.</div>
      </div>

      <div class="gauge-wrap" aria-label="학종 참고 내신선 대비 내 위치">
        <div class="gauge-track">
          <div class="gauge-center-line" title="작년 참고 기준선"></div>
          <div class="gauge-pin pin-${ev.tier}" style="left: ${ev.barPct}%;" title="내 현재 내신 위치"></div>
        </div>
        <div class="gauge-labels">
          <span>도전권</span>
          <span>기준선 ${row.cut70.toFixed(2)}</span>
          <span>교과선 여유 (서류 확인)</span>
        </div>
      </div>

      <div class="bu-hakjong-mini-guide">
        <strong>생기부에서 꼭 챙길 것</strong>
        <ul>
          ${saenggibuChecklist.slice(0, 2).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
        </ul>
      </div>

      <div class="bu-track-foot">
        <span class="source-caption">출처: ${escapeHtml(row.univName)} 입학처 (${row.year} · ${escapeHtml(row.cutLabel)})</span>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <a class="link-btn" href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener noreferrer">입학처</a>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${row.id}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * 3) 전형별 필요 성적 카드 — 정시 (수능 백분위)
 */
function renderJeongsiCard(card, state) {
  if (!card.available) {
    return `
      <article class="bu-track-card bu-track-pending">
        <div class="bu-track-head">
          <div>
            <div class="bu-track-type">정시 · 수능 위주</div>
            <h3 class="bu-track-title">수능 백분위로 가는 길</h3>
          </div>
          <span class="tier-badge badge-pending">데이터 준비 중</span>
        </div>
        <p class="bu-track-empty-msg">${escapeHtml(card.reason)}</p>
        ${
          card.admissionUrl
            ? `<div class="bu-track-foot">
                <a class="link-btn tree-link-btn" href="${escapeHtml(card.admissionUrl)}" target="_blank" rel="noopener noreferrer">
                  <span>입학처에서 정시 입결 보기</span>
                  ${ICONS.externalLink}
                </a>
              </div>`
            : ""
        }
      </article>
    `;
  }

  const { row, eval: ev, labels, gapSentence, questionEstimate } = card;
  const isSaved = state.savedIds.includes(row.id);

  return `
    <article class="bu-track-card bu-track-${ev.tier}">
      <div class="bu-track-head">
        <div>
          <div class="bu-track-type">정시 · ${escapeHtml(formatGroupText(row.group))}</div>
          <h3 class="bu-track-title">${escapeHtml(row.admissionName)}</h3>
        </div>
        <span class="tier-badge tier-badge-lg badge-${ev.tier}">${ev.tierMeta.symbol} ${escapeHtml(ev.tierMeta.label)}</span>
      </div>

      <div class="bu-primary-metric">
        <span class="bu-primary-label">필요 수능 백분위 (${escapeHtml(labels.shortCut70)})</span>
        <strong class="bu-primary-value tabular">${row.cut70.toFixed(1)}%</strong>
        <span class="bu-primary-sub tabular">
          국·수·탐 평균 (${escapeHtml(labels.label50)} ${row.cut50.toFixed(1)}%${row.engAvg != null ? ` · 영어 평균 ${row.engAvg}등급` : ""})
        </span>
      </div>

      <div class="verdict-box verdict-${ev.tier}">
        ${escapeHtml(gapSentence)}
        ${
          questionEstimate && questionEstimate.totalQuestions > 0
            ? `<div style="font-weight:500; margin-top:4px;">※ 문제당 백분위 환산은 추정치예요 (난이도·배점에 따라 달라짐).</div>`
            : ""
        }
        ${
          ev.englishWarning
            ? `<div style="font-weight:700; margin-top:4px; color:var(--reach-ink);">⚠ ${escapeHtml(ev.englishWarningText)}</div>`
            : ""
        }
      </div>

      <div class="gauge-wrap" aria-label="정시 합격선 대비 내 백분위 위치">
        <div class="gauge-track">
          <div class="gauge-center-line" title="작년 기준선"></div>
          <div class="gauge-pin pin-${ev.tier}" style="left: ${ev.barPct}%;" title="내 현재 백분위 위치"></div>
        </div>
        <div class="gauge-labels">
          <span>도전 (상향)</span>
          <span>기준선 ${row.cut70.toFixed(1)}%</span>
          <span>여유 (안정)</span>
        </div>
      </div>

      <div class="bu-track-meta-row tabular">
        <span>경쟁률 ${row.competitionRate != null ? `${row.competitionRate}:1` : "-"}</span>
        <span>${row.year}학년도 공식</span>
      </div>

      <div class="bu-track-foot">
        <span class="source-caption">출처: ${escapeHtml(row.univName)} 입학처 (${row.year} · ${escapeHtml(row.cutLabel)})</span>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          <a class="link-btn" href="${escapeHtml(row.sourceUrl)}" target="_blank" rel="noopener noreferrer">입학처</a>
          <button type="button" class="save-btn ${isSaved ? "is-saved" : ""}" data-action="toggle-save" data-id="${row.id}" aria-pressed="${isSaved}">
            ${isSaved ? "담기 완료 ✓" : "+ 요약에 담기"}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * '이 과목 들어야 해요' (대교협 2028 핵심·권장과목 카드)
 */
function renderSubjects2028Section(subjects2028, univ) {
  const { status, matchLabel, entry, source, sourceUrl, notice, message } = subjects2028;

  let bodyHtml = "";
  if (status === "found" && entry) {
    const hasCore = Boolean(entry.core);
    const hasRec = Boolean(entry.recommended);

    bodyHtml = `
      <div class="bu-subj-match-note">
        매칭 기준: <strong>${escapeHtml(matchLabel)}</strong>
        ${entry.college ? ` · ${escapeHtml(entry.college)}` : ""}
        (${escapeHtml(entry.dept)})
      </div>

      <div class="bu-subj-grid">
        ${
          entry.isUnified
            ? `
          <div class="bu-subj-box bu-subj-box-unified">
            <div class="bu-subj-box-label">반영·권장과목 (대학 제시 통합)</div>
            <div class="bu-subj-box-val">${escapeHtml(entry.recommended || "진로·적성에 맞게 선택 이수")}</div>
          </div>
        `
            : `
          <div class="bu-subj-box bu-subj-box-core">
            <div class="bu-subj-box-label">핵심과목 (꼭 이수하길 권장)</div>
            <div class="bu-subj-box-val">${hasCore ? escapeHtml(entry.core) : "별도 지정 없음 (아래 권장과목 참고)"}</div>
          </div>
          <div class="bu-subj-box bu-subj-box-rec">
            <div class="bu-subj-box-label">권장과목 (가급적 이수 권장)</div>
            <div class="bu-subj-box-val">${hasRec ? escapeHtml(entry.recommended) : "별도 지정 없음 (진로에 맞게 선택)"}</div>
          </div>
        `
        }
      </div>

      ${
        entry.note
          ? `<div class="bu-subj-extra"><strong>세부 안내(비고):</strong> ${escapeHtml(entry.note)}</div>`
          : ""
      }
    `;
  } else {
    bodyHtml = `
      <div class="bu-subj-empty">
        <p style="margin:0; font-weight:700; color:var(--primary);">${escapeHtml(message)}</p>
        ${
          univ?.admissionUrl
            ? `<div style="margin-top:10px;">
                <a class="link-btn tree-link-btn" href="${escapeHtml(univ.admissionUrl)}" target="_blank" rel="noopener noreferrer">
                  <span>${escapeHtml(univ.name)} 입학처에서 2028 안내 확인</span>
                  ${ICONS.externalLink}
                </a>
              </div>`
            : ""
        }
      </div>
    `;
  }

  return `
    <section class="card bu-subjects-card" aria-label="2028 대교협 권장과목 안내">
      <div class="bu-subjects-head">
        <span class="bu-subjects-icon" aria-hidden="true">${ICONS.book}</span>
        <div>
          <h2 class="section-title" style="margin:0;">이 과목 들어야 해요 (2028 권장과목)</h2>
          <p class="source-caption" style="margin:4px 0 0;">고교학점제(2022 개정 교육과정)에서 목표 학과가 추천하는 선택과목이에요.</p>
        </div>
      </div>

      ${bodyHtml}

      <div class="notice-bar notice-info" style="margin-top:14px;">
        <span>${ICONS.alert}</span>
        <div>
          <strong>필수 이수 기준이 아닌 참고 자료예요.</strong> ${escapeHtml(notice)}<br />
          <span class="source-caption">
            출처: ${escapeHtml(source)}
            ${
              sourceUrl
                ? ` · <a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 배포처 보기</a>`
                : ""
            }
          </span>
        </div>
      </div>
    </section>
  `;
}

/**
 * 목표 선택 완료 상태: 전형별 필요 성적 카드 + 2028 이수과목 + 테크트리 연결
 */
function renderSelectedTargetDetail(profile, state) {
  const { scale, gpa, pct, engGrade } = state;
  const maxGpa = scale === "5" ? 5.0 : 9.0;

  return `
    <div class="tree-stage">
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="bu-clear-target">
            ${ICONS.arrowLeft}
            <span>다른 목표 학과 찾기</span>
          </button>
          <button type="button" class="tree-reset-link" data-action="tree-reset">입시 트리 처음</button>
        </div>
      </div>

      <!-- 목표 대학·학과 헤더 배너 -->
      <section class="tree-result-banner bu-target-banner" aria-label="선택한 목표 대학 및 학과">
        <div class="tree-result-banner-main">
          <div class="bu-banner-univ">${escapeHtml(profile.displayUniv)} · ${escapeHtml(profile.univ.region)}${profile.college ? ` · ${escapeHtml(profile.college)}` : ""}</div>
          <h1 class="tree-result-title">${escapeHtml(profile.dept)}</h1>
          <p class="tree-result-disclaimer">합격 보장 아님 · 작년 입학처 공식 입결 및 대교협 2028 자료집 기준 참고용</p>
        </div>
        <div class="tree-result-banner-actions no-print">
          ${
            profile.univ.admissionUrl
              ? `<a class="tree-banner-btn" href="${escapeHtml(profile.univ.admissionUrl)}" target="_blank" rel="noopener noreferrer">대학 입학처 ↗</a>`
              : ""
          }
          <button type="button" class="tree-banner-btn" data-nav="techtree">성적 올리기 테크트리</button>
        </div>
      </section>

      <!-- 내 현재 성적 빠른 조절 스트립 (진학사·메가스터디 상단 성적 바 단순화) -->
      <section class="card bu-my-score-strip no-print" aria-label="내 현재 성적과 바로 비교">
        <div class="bu-score-strip-head">
          <strong>내 현재 성적과 바로 비교해 보세요</strong>
          <span class="source-caption">숫자를 바꾸면 아래 전형별 판정이 즉시 바뀌어요.</span>
        </div>
        <div class="bu-score-strip-controls">
          <div class="bu-score-control-box">
            <div class="bu-score-label-row">
              <label for="bu-gpa-input">내 내신 (${scale}등급제)</label>
              <div class="bu-mini-toggle" role="group" aria-label="내신 체제">
                <button type="button" class="bu-mini-btn ${scale === "5" ? "is-active" : ""}" data-action="set-scale" data-val="5">5등급</button>
                <button type="button" class="bu-mini-btn ${scale === "9" ? "is-active" : ""}" data-action="set-scale" data-val="9">9등급</button>
              </div>
            </div>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="-0.1" aria-label="내신 0.1등급 올리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="bu-gpa-input" class="big-number-input" type="number" step="0.05" min="1.00" max="${maxGpa.toFixed(2)}" value="${gpa.toFixed(2)}" inputmode="decimal" data-action="input-gpa" />
                <span class="big-input-unit">등급</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-gpa" data-delta="0.1" aria-label="내신 0.1등급 내리기">+</button>
            </div>
          </div>

          <div class="bu-score-control-box">
            <div class="bu-score-label-row">
              <label for="bu-pct-input">내 수능 백분위 (국·수·탐 평균)</label>
              <span class="source-caption">영어 ${engGrade}등급</span>
            </div>
            <div class="big-number-row">
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="-1" aria-label="백분위 1점 내리기">−</button>
              <div class="big-input-wrap big-input-wrap-bordered">
                <input id="bu-pct-input" class="big-number-input" type="number" step="0.5" min="0" max="100" value="${pct.toFixed(1)}" inputmode="decimal" data-action="input-pct" />
                <span class="big-input-unit">%</span>
              </div>
              <button type="button" class="stepper-btn stepper-btn-light" data-action="step-pct" data-delta="1" aria-label="백분위 1점 올리기">+</button>
            </div>
          </div>
        </div>
      </section>

      <!-- 전형별 필요 성적 카드 3종 (교과 / 학종 / 정시) -->
      <section aria-label="전형별 필요 성적 카드">
        <h2 class="section-title">전형별로 이 성적이 필요해요</h2>
        <div id="bottomup-cards-dynamic" class="bu-tracks-grid">
          ${renderBottomupCardsOnly(profile, state)}
        </div>
      </section>

      <!-- 2028 대교협 권장과목 ('이 과목 들어야 해요') -->
      ${renderSubjects2028Section(profile.subjects2028, profile.univ)}

      <!-- 목표 대학 입학처 + 서울시교육청 대학별 자료 + 대학어디가 공식 링크 -->
      ${renderExternalLinksSection("target", { univ: profile.univ, displayUniv: profile.displayUniv })}

      <!-- 하단 액션 -->
      <div class="tree-result-footer-actions no-print">
        <button type="button" class="btn-primary" data-nav="techtree">
          ${ICONS.trendingUp}
          <span>성적을 올리면 어디까지 갈까요? (테크트리 보기)</span>
        </button>
        <button type="button" class="btn-secondary" data-action="bu-clear-target">
          <span>다른 대학·학과 검색하기</span>
        </button>
        <button type="button" class="btn-secondary" data-nav="summary">
          ${ICONS.report}
          <span>상담 요약 카드 보기 (담아둔 대학 ${state.savedIds.length}개)</span>
        </button>
      </div>
    </div>
  `;
}

/**
 * 목표 상세 화면 내 전형별 카드 영역만 부분 갱신 (내신/백분위 입력 시 포커스 유지)
 */
export function renderBottomupCardsOnly(profile, state) {
  return `
    ${renderGyogwaCard(profile.cards.gyogwa, state)}
    ${renderHakjongCard(profile.cards.hakjong, state)}
    ${renderJeongsiCard(profile.cards.jeongsi, state)}
  `;
}

/**
 * 목표 역산 메인 렌더러
 */
export function renderBottomupView(state, data) {
  const bu = state.bottomup || { query: "", selectedTarget: null };

  if (bu.selectedTarget) {
    const profile = buildTargetReverseProfile(bu.selectedTarget, state, data);
    if (profile) {
      return renderSelectedTargetDetail(profile, state);
    }
  }

  const totalDepts = getCatalog(data).length;
  const subjectsCount = data.recommendedSubjects?.meta?.totalEntries || 0;

  return `
    <div class="tree-stage">
      <div class="tree-top-bar no-print">
        <div class="tree-top-row">
          <button type="button" class="tree-back-btn" data-action="tree-reset">
            ${ICONS.arrowLeft}
            <span>입시 트리 처음</span>
          </button>
          <button type="button" class="tree-reset-link" data-nav="techtree">성적 올리기 테크트리 →</button>
        </div>
      </div>

      <div class="tree-question-head">
        <h1 class="tree-question-title">어느 대학·학과에 가고 싶나요?</h1>
        <p class="tree-question-sub">
          가고 싶은 대학과 학과를 고르면, 교과·학종·정시별로 필요한 성적과 2028 권장과목을 카드로 바로 보여드려요.
        </p>
      </div>

      <!-- 큰 대학·학과 검색 입력창 -->
      <section class="tree-input-card bu-search-card" aria-label="목표 대학·학과 검색">
        <label class="tree-field-label" for="bu-search-input">대학명·캠퍼스·학과 검색</label>
        <div class="search-input-wrap bu-big-search">
          ${ICONS.search}
          <input
            type="search"
            id="bu-search-input"
            class="search-input"
            value="${escapeHtml(bu.query || "")}"
            placeholder="예: 상명대 천안, 서울대 의대, 부산대 의예, 경북대 컴공"
            data-action="bu-search"
            autocomplete="off"
          />
          <button type="button" id="bu-search-clear" class="search-clear-btn" data-action="bu-clear-search" aria-label="검색어 지우기" ${bu.query ? "" : "hidden"}>×</button>
        </div>

        <div id="bottomup-search-results" class="stack">
          ${renderBottomupSearchResults(state, data)}
        </div>
      </section>

      <!-- 인기 목표 큰 버튼 -->
      <section aria-label="인기 목표 바로 보기">
        <div class="bu-popular-head">
          <h2 class="section-title" style="margin:0;">인기 목표 바로 눌러보기</h2>
          <span class="source-caption">버튼 하나만 누르면 전형별 필요 성적과 이수과목이 나와요.</span>
        </div>
        <div class="bu-popular-grid">
          ${POPULAR_TARGETS.map(
            (t) => `
            <button type="button" class="bu-popular-btn" data-action="bu-select-target" data-univ-id="${escapeHtml(t.univId)}" data-dept="${escapeHtml(t.dept)}">
              <div class="bu-popular-top">
                <span class="bu-popular-tag">${escapeHtml(t.tag)}</span>
                <span class="bu-popular-arrow" aria-hidden="true">${ICONS.chevronRight}</span>
              </div>
              <strong class="bu-popular-name">${escapeHtml(t.label)}</strong>
              <span class="bu-popular-sub">${escapeHtml(t.sub)}</span>
            </button>
          `
          ).join("")}
        </div>
      </section>

      <p class="tree-footnote">
        검색 가능 학과 ${totalDepts.toLocaleString()}개 · 대교협 2028 권장과목 ${subjectsCount.toLocaleString()}건 수록 · 지어낸 숫자 없이 공식 데이터만 안내해요.
      </p>
    </div>
  `;
}
