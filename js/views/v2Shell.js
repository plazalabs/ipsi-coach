/**
 * 앱 전체 전구판 공통 셸 (성적 띠 · 28px 하단 안내줄 · 출처 모달) — WONSUMMER STUDIO
 */

import {
  store,
  getScoreSourceInfo,
  getValidSnFromStore,
} from "../core/lampStore.js";
import { escapeHtml } from "../icons.js";

export const V2_DISCLAIMER_LINE =
  "켜진 불은 2026학년도 합격선 안쪽이라는 뜻이고, 합격한다는 뜻이 아닙니다.";

export const V2_SOURCE_ITEMS = [
  {
    title: "합격선 (2026학년도)",
    desc: "수시(교과·종합)는 입시코치 자료(대학 입학처 공식 공시·어디가 연계) 기준, 정시는 전국 동일 기준인 대입정보포털 어디가 70% 백분위 기준입니다. 논술 경쟁률은 2026학년도 수시 입결 자료입니다.",
  },
  {
    title: "권장과목 및 수능최저 (2028학년도)",
    desc: "한국대학교육협의회(대교협) 2028학년도 대학입학전형 권장과목·수능최저 자료집(github.com/kaoruko-dot/univ-2028 정리본)을 바탕으로 정리했습니다.",
  },
  {
    title: "5등급제 ↔ 9등급제 환산",
    desc: "대진대 2028 환산표를 기준으로 양 끝 구간을 선형 보간한 어림값이며 공식 환산표가 아닙니다. 대학별 산출 방식에 따라 차이가 날 수 있습니다.",
  },
  {
    title: "과목 고르기 및 판단 순서 기준",
    desc: "34%와 66%는 5등급제 2등급·3등급 누적 비율선이며, 중간고사 등급 선 근접 폭(10등, 적은 과목 10%, 큰 학교 5%)은 참고용 규칙입니다. 학교 개설 과목과 일정은 각 학교 공지를 확인하세요.",
  },
];

export function renderScoreStripHtml() {
  const info = getScoreSourceInfo();
  const sn = getValidSnFromStore();
  const goalCount = store.goals.length;
  const hasG5 = info.g5 != null;
  const hasPct = store.pct != null;

  if (!hasG5 && !hasPct && !sn) {
    return `
      <span class="v2-strip-empty">성적을 넣으면 불이 켜집니다</span>
      <button type="button" class="v2-strip-btn" data-nav="my">성적 넣기</button>
    `;
  }

  const parts = [];
  if (hasG5) {
    parts.push(
      `<span class="v2-strip-item">내신 <strong>5등급제 ${escapeHtml(info.g5.toFixed(2))}</strong> <span class="v2-strip-sub">(9등급제 약 ${escapeHtml(info.g9.toFixed(2))})</span></span>`
    );
  } else if (hasPct) {
    parts.push(
      `<span class="v2-strip-item">정시 <strong>백분위 ${escapeHtml(String(store.pct))}</strong></span>`
    );
  }

  if (sn) {
    parts.push(
      `<span class="v2-strip-item v2-strip-hide-sm">모의 <strong>국${sn.kor} 수${sn.math} 영${sn.eng}</strong></span>`
    );
  }

  if (goalCount > 0) {
    parts.push(
      `<span class="v2-strip-item v2-strip-hide-sm">목표 <strong>${goalCount}곳</strong></span>`
    );
  }

  return `
    <div class="v2-strip-items">${parts.join('<span class="v2-strip-sep" aria-hidden="true">|</span>')}</div>
    <button type="button" class="v2-strip-btn" data-nav="my">성적 고치기</button>
  `;
}

export function updateScoreStripDom() {
  const el = document.getElementById("v2-score-strip");
  if (el) {
    el.innerHTML = renderScoreStripHtml();
  }
}

export function renderV2FooterStrip(extraText = "") {
  return `
    <footer class="v2-foot-strip" aria-label="안내 및 출처">
      <p class="v2-foot-text">
        <span>${escapeHtml(V2_DISCLAIMER_LINE)}</span>
        ${extraText ? `<span class="v2-foot-extra"> · ${escapeHtml(extraText)}</span>` : ""}
      </p>
      <button type="button" class="v2-foot-src-btn" data-v2-open-source="true">숫자 출처</button>
    </footer>
  `;
}

export function renderSourceModalBodyHtml() {
  return `
    <div class="v2-src-list">
      ${V2_SOURCE_ITEMS.map(
        (it) => `
          <section class="v2-src-item">
            <h3 class="v2-src-title">${escapeHtml(it.title)}</h3>
            <p class="v2-src-desc">${escapeHtml(it.desc)}</p>
          </section>`
      ).join("")}
      <p class="v2-src-foot">제작: WONSUMMER STUDIO · 모든 입력값은 브라우저 메모리에만 머물며 저장되지 않습니다.</p>
    </div>
  `;
}
