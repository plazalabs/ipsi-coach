import { convert5To9Range, convert9To5Range } from "../core/converter.js";
import { evaluateSusi, evaluateJeongsi } from "../core/evaluator.js";
import { evaluateStrategy } from "../core/strategy.js";
import { STANDARD_DISCLAIMER } from "../core/summary.js";
import { ICONS, escapeHtml } from "../icons.js";

export function getSavedEvaluatedItems(state, data) {
  const susiMap = new Map(data.susi.map((r) => [r.id, r]));
  const jeongsiMap = new Map(data.jeongsi.map((r) => [r.id, r]));
  const items = [];

  for (const id of state.savedIds) {
    if (susiMap.has(id)) {
      const row = susiMap.get(id);
      items.push({ kind: "susi", row, eval: evaluateSusi(state.gpa, state.scale, row) });
    } else if (jeongsiMap.has(id)) {
      const row = jeongsiMap.get(id);
      items.push({ kind: "jeongsi", row, eval: evaluateJeongsi(state.pct, state.engGrade, row) });
    }
  }
  return items;
}

export function renderSummaryView(state, data) {
  const today = new Date().toISOString().slice(0, 10);
  const savedItems = getSavedEvaluatedItems(state, data);
  const conv = state.scale === "5" ? convert5To9Range(state.gpa) : convert9To5Range(state.gpa);
  const convLabel =
    state.scale === "5"
      ? `9등급 약 ${conv.low.toFixed(2)}~${conv.high.toFixed(2)}`
      : `5등급 약 ${conv.low.toFixed(2)}~${conv.high.toFixed(2)}`;

  const strategyResult = evaluateStrategy(
    {
      scale: state.scale,
      gpa: state.gpa,
      gradeYear: state.gradeYear,
      track: state.track,
      ...state.strategy,
    },
    data.inquiry2028
  );

  return `
    <div class="stack">
      <div class="page-header no-print">
        <h1 class="page-title">상담 요약 카드 (한 장 요약)</h1>
        <p class="page-subtitle">입력한 성적과 담아둔 대학 판정, 전략 진단을 한 장으로 정리했어요. 바로 인쇄하거나 공유할 수 있어요.</p>
      </div>

      <!-- 상단 출력·공유 버튼 3개 -->
      <div class="action-bar no-print">
        <button type="button" class="btn-primary" data-action="print-summary">
          ${ICONS.print}
          <span>A4 인쇄 / PDF 저장</span>
        </button>
        <button type="button" class="btn-secondary" data-action="copy-share-url">
          ${ICONS.link}
          <span>공유 링크 복사</span>
        </button>
        <button type="button" class="btn-secondary" data-action="copy-summary-text">
          ${ICONS.copy}
          <span>카톡용 요약 텍스트 복사</span>
        </button>
      </div>

      <!-- 인쇄/공유용 한 장 요약 시트 -->
      <section class="summary-sheet" aria-label="입시 상담 한 장 요약 카드">
        <header class="summary-sheet-header">
          <div>
            <h2 style="margin:0; font-size:1.45rem; color:var(--primary); font-weight:800;">입시코치 상담 요약 카드</h2>
            <div class="source-caption">작성일: ${today} · 전국 대학 공식 입결 기반 참고 예측</div>
          </div>
          <span class="tier-badge badge-appropriate">합격 보장 아님 · 작년 기준</span>
        </header>

        <!-- 학생 성적 요약 KPI -->
        <div class="summary-kpi-grid">
          <div class="summary-kpi">
            <div class="metric-label">학년 · 계열</div>
            <div class="metric-val">${escapeHtml(state.gradeYear)} · ${escapeHtml(state.track)}</div>
          </div>
          <div class="summary-kpi">
            <div class="metric-label">입력 내신 (${state.scale}등급제)</div>
            <div class="metric-val">${state.gpa.toFixed(2)}등급</div>
          </div>
          <div class="summary-kpi">
            <div class="metric-label">환산 추정 구간</div>
            <div class="metric-val">${convLabel}</div>
          </div>
          <div class="summary-kpi">
            <div class="metric-label">수능·모고 백분위</div>
            <div class="metric-val">${state.pct.toFixed(1)}% (영${state.engGrade})</div>
          </div>
        </div>

        <!-- 담아둔 관심 대학 판정표 -->
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:8px;">
            <h3 style="margin:0; font-size:1.15rem; color:var(--primary);">담아둔 관심 대학·학과 판정 (${savedItems.length}/8개)</h3>
            ${
              savedItems.length > 0
                ? `<button type="button" class="link-btn no-print" data-action="clear-saved">목록 비우기</button>`
                : ""
            }
          </div>

          ${
            savedItems.length === 0
              ? `<div class="notice-bar notice-info" style="flex-direction:column; align-items:stretch; gap:12px;">
                  <div>
                    아직 담아둔 대학이 없어요. <strong>수시 대학</strong>이나 <strong>정시 대학</strong> 화면에서 <strong>[+ 요약에 담기]</strong> 버튼을 누르면 여기에 자동으로 정리돼요.
                  </div>
                  <div class="empty-actions no-print" style="justify-content:flex-start;">
                    <button type="button" class="btn-secondary" data-nav="susi">수시 가능 대학 담으러 가기</button>
                    <button type="button" class="btn-secondary" data-nav="jeongsi">정시 가능 대학 담으러 가기</button>
                  </div>
                </div>`
              : `<div class="data-table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>판정</th>
                        <th>대학 · 지역</th>
                        <th>학과 · 전형</th>
                        <th>작년 기준선</th>
                        <th>비교 결과</th>
                        <th class="no-print">삭제</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${savedItems
                        .map(
                          (item) => `
                        <tr>
                          <td><span class="tier-badge badge-${item.eval.tier}">${item.eval.tierMeta.symbol} ${escapeHtml(item.eval.tierMeta.label)}</span></td>
                          <td><strong>${escapeHtml(item.row.univName)}</strong><br /><span class="source-caption">${escapeHtml(item.row.region)}</span></td>
                          <td>
                            ${escapeHtml(item.row.dept)}<br />
                            <span class="source-caption">${escapeHtml(item.row.admissionName)}${item.eval.isComprehensive ? " · 서류/세특 확인 필수" : ""}</span>
                          </td>
                          <td class="tabular">
                            ${
                              item.kind === "susi"
                                ? `${item.row.cut70.toFixed(2)}등급`
                                : `${item.row.cut70.toFixed(1)}%`
                            }<br />
                            <span class="source-caption">${item.row.year}학년도 (등급 ${escapeHtml(item.row.confidenceGrade || "A")})</span>
                          </td>
                          <td>${escapeHtml(item.eval.diffText)}</td>
                          <td class="no-print">
                            <button type="button" class="link-btn" data-action="toggle-save" data-id="${item.row.id}" aria-label="${escapeHtml(item.row.univName)} ${escapeHtml(item.row.dept)} 빼기">빼기</button>
                          </td>
                        </tr>`
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>`
          }
        </div>

        <!-- 전략 진단 핵심 요약 -->
        <div>
          <h3 style="margin:0 0 10px; font-size:1.15rem; color:var(--primary);">전략 진단 핵심 요약 (결정 4개 · 2028 탐구)</h3>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${strategyResult.decisions
              .map(
                (d) => `
              <div style="padding:10px 12px; border-radius:10px; background:var(--surface-low); border-left:4px solid var(--${d.status === "safe" ? "safe" : d.status === "bold" ? "bold" : d.status === "reach" ? "reach" : "appropriate"});">
                <div style="font-weight:800; color:var(--primary); font-size:0.9375rem;">${escapeHtml(d.title)} · <span style="font-weight:600; color:var(--on-surface-muted);">${escapeHtml(d.badgeText)}</span></div>
                <div style="font-size:0.9375rem; margin-top:2px;">${escapeHtml(d.headline)}</div>
              </div>`
              )
              .join("")}
          </div>
        </div>

        <!-- 하단 고정 출처 및 면책 고지 -->
        <footer style="padding-top:12px; border-top:1px solid var(--outline); font-size:var(--text-sm); color:var(--on-surface-muted); line-height:1.55;">
          <div><strong>신뢰등급 안내</strong>: 등급 A = 대학 입학처 공식 발표 입결 · 등급 B = 설명회 책자 전사(미검증) · 등급 C = 현장 설명회 경험 기준선(미검증)</div>
          <div style="margin-top:6px;">${escapeHtml(STANDARD_DISCLAIMER)}</div>
        </footer>
      </section>
    </div>
  `;
}
