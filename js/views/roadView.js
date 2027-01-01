/**
 * 3년 길 지도 (#road): 노선도 화면
 * - 계산은 순수 함수 js/core/lampRoad.js 의 road, firstOpen, stopById 를 그대로 쓴다.
 * - 성적과 lamp-tree.json 자료를 쓰지 않으므로 자료가 오기 전에도 바로 그린다.
 */

import { escapeHtml } from "../icons.js";
import { road, firstOpen, stopById, STOPS } from "../core/lampRoad.js";
import { YEARS, YEAR_LABEL, asksRank } from "../core/lampGuide.js";
import { store } from "../core/lampStore.js";
import { renderV2FooterStrip } from "./v2Shell.js";

const ROAD_YEARS = YEARS.filter((y) => y !== "모름");
const TOTAL_STOPS = STOPS.length;

function renderBulbSvg(st) {
  if (st === "past") {
    return `
      <svg class="v2-road-bulb-svg" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
        <circle cx="18" cy="18" r="15" fill="#1E1B16" stroke="#F4B936" stroke-width="2.4" />
        <path d="M11.5 18.5L16 23L25 13.5" fill="none" stroke="#F4B936" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>`;
  }
  if (st === "now") {
    return `
      <svg class="v2-road-bulb-svg is-now" viewBox="0 0 44 44" width="42" height="42" aria-hidden="true">
        <circle cx="22" cy="22" r="20" fill="#F4B936" fill-opacity="0.22" />
        <circle cx="22" cy="22" r="15" fill="#F4B936" stroke="#F4B936" stroke-width="2" />
        <path d="M22 13.5C18.7 13.5 16.5 15.8 16.5 18.7C16.5 20.6 17.5 22 18.7 23.2C19.3 23.8 19.6 24.4 19.6 25.2H24.4C24.4 24.4 24.7 23.8 25.3 23.2C26.5 22 27.5 20.6 27.5 18.7C27.5 15.8 25.3 13.5 22 13.5Z" fill="#151310" />
        <rect x="19.6" y="26.6" width="4.8" height="2.4" rx="1" fill="#151310" />
      </svg>`;
  }
  return `
    <svg class="v2-road-bulb-svg" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="#1A1713" stroke="#4A453D" stroke-width="2.2" />
      <circle cx="18" cy="18" r="4.5" fill="none" stroke="#8C8375" stroke-width="1.8" />
    </svg>`;
}

function renderTurnWireSvg() {
  return `
    <div class="v2-road-turn" aria-hidden="true">
      <svg viewBox="0 0 40 60" width="40" height="60" fill="none">
        <path d="M0 24H22C28 24 32 28 32 34V54" stroke="#4A453D" stroke-width="2.5" stroke-linecap="round" />
        <path d="M26 48L32 55L38 48" stroke="#4A453D" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>`;
}

function renderUnivGateSvg() {
  return `
    <div class="v2-road-gate" aria-label="대학 도착">
      <svg class="v2-road-gate-svg" viewBox="0 0 56 48" width="52" height="44" fill="none" aria-hidden="true">
        <path d="M6 16L28 6L50 16H6Z" stroke="#F4B936" stroke-width="2" fill="#231E15" stroke-linejoin="round" />
        <line x1="12" y1="16" x2="12" y2="38" stroke="#F4B936" stroke-width="2.2" />
        <line x1="22" y1="16" x2="22" y2="38" stroke="#F4B936" stroke-width="2.2" />
        <line x1="34" y1="16" x2="34" y2="38" stroke="#F4B936" stroke-width="2.2" />
        <line x1="44" y1="16" x2="44" y2="38" stroke="#F4B936" stroke-width="2.2" />
        <rect x="6" y="38" width="44" height="4" rx="1.5" fill="#F4B936" />
      </svg>
      <span class="v2-road-gate-label">대학</span>
    </div>`;
}

function statusText(st) {
  if (st === "past") return "지남";
  if (st === "now") return "지금 여기";
  return "앞으로";
}

function renderStopCardHtml(stop, st, isMobileInline = false) {
  const isFirst = stop.id <= 1;
  const isLast = stop.id >= TOTAL_STOPS;
  return `
    <div class="v2-road-card${isMobileInline ? " v2-road-card--inline" : ""}">
      <div class="v2-road-card-nav">
        <button type="button" class="v2-road-nav-btn" data-road-step="-1"${isFirst ? " disabled" : ""}>이전</button>
        <span class="v2-road-card-pos" aria-label="전체 ${TOTAL_STOPS}곳 중 ${stop.id}번째">${stop.id} / ${TOTAL_STOPS}</span>
        <button type="button" class="v2-road-nav-btn" data-road-step="1"${isLast ? " disabled" : ""}>다음</button>
      </div>

      <div class="v2-road-card-meta">
        <span class="v2-road-meta-zone">${escapeHtml(stop.zone)}</span>
        <span class="v2-road-meta-sep" aria-hidden="true">·</span>
        <span class="v2-road-meta-when">${escapeHtml(stop.when)}</span>
        <span class="v2-road-meta-st is-${escapeHtml(st)}">${escapeHtml(statusText(st))}</span>
      </div>

      <h2 class="v2-road-card-name">${escapeHtml(stop.name)}</h2>
      <p class="v2-road-card-why">${escapeHtml(stop.why)}</p>

      <div class="v2-road-todo-box">
        <span class="v2-road-box-label">이번에 할 일 하나</span>
        <p class="v2-road-todo-text">${escapeHtml(stop.todo)}</p>
      </div>

      <div class="v2-road-parent-box">
        <span class="v2-road-box-label">부모님이 도울 일</span>
        <p class="v2-road-parent-text">${escapeHtml(stop.parent)}</p>
      </div>

      <div class="v2-road-card-foot">
        <button type="button" class="lt-action-btn lt-action-btn--save v2-road-open-btn" data-road-open-id="${stop.id}">
          ${escapeHtml(stop.open.label)}
        </button>
      </div>
    </div>
  `;
}

export function renderRoadView() {
  const today = new Date();
  const map = road(store.guideYear, today);
  const activeId = store.roadOpen ?? firstOpen(store.guideYear, today);
  const activeStop = stopById(activeId) || stopById(1);
  let activeSt = "next";
  for (const z of map.zones) {
    const found = z.stops.find((s) => s.id === activeStop.id);
    if (found) {
      activeSt = found.st;
      break;
    }
  }

  const yearBtnsHtml = ROAD_YEARS.map((y) => {
    const active = store.guideYear === y;
    return `
      <button
        type="button"
        class="v2-road-year-btn${active ? " is-active" : ""}"
        data-road-year="${escapeHtml(y)}"
        aria-pressed="${active ? "true" : "false"}"
      >${escapeHtml(YEAR_LABEL[y])}</button>`;
  }).join("");

  const zonesHtml = map.zones
    .map((z, zIdx) => {
      const hasNow = z.stops.some((s) => s.st === "now");
      const isLastZone = zIdx === map.zones.length - 1;
      const countClass = `v2-road-stops--n${z.stops.length}`;

      const stopsHtml = z.stops
        .map((s) => {
          const isSelected = s.id === activeStop.id;
          return `
            <div class="v2-road-node${isSelected ? " is-selected" : ""}">
              <button
                type="button"
                class="v2-road-stop is-${escapeHtml(s.st)}${isSelected ? " is-selected" : ""}"
                data-road-stop="${s.id}"
                aria-pressed="${isSelected ? "true" : "false"}"
              >
                <span class="v2-road-stop-bulb">
                  ${renderBulbSvg(s.st)}
                  ${s.st === "now" ? '<span class="v2-road-now-tag">지금 여기</span>' : ""}
                </span>
                <span class="v2-road-stop-text">
                  <span class="v2-road-stop-name">${escapeHtml(s.name)}</span>
                  <span class="v2-road-stop-when">${escapeHtml(s.when)}</span>
                  <span class="sr-only">(${escapeHtml(statusText(s.st))})</span>
                </span>
              </button>
              ${isSelected ? `<div class="v2-road-mobile-card">${renderStopCardHtml(s, s.st, true)}</div>` : ""}
            </div>`;
        })
        .join("");

      return `
        <section class="v2-road-row${hasNow ? " is-current-zone" : ""}" aria-label="${escapeHtml(z.name)} 구간">
          <div class="v2-road-zone-name">${escapeHtml(z.name)}</div>
          <div class="v2-road-track">
            <div class="v2-road-wire" aria-hidden="true"></div>
            <div class="v2-road-stops ${countClass}">
              ${stopsHtml}
            </div>
            <div class="v2-road-end">
              ${isLastZone ? renderUnivGateSvg() : renderTurnWireSvg()}
            </div>
          </div>
        </section>`;
    })
    .join("");

  return `
    <section class="v2-view v2-road-view" id="v2-road-root" aria-label="3년 길 지도">
      <header class="v2-road-bar">
        <h1 class="v2-road-title">3년 길 지도</h1>
        <div class="v2-road-years" role="group" aria-label="학년 고르기">
          ${yearBtnsHtml}
        </div>
        ${map.note ? `<p class="v2-road-note">${escapeHtml(map.note)}</p>` : ""}
      </header>

      <div class="v2-road-body">
        <div class="v2-road-map" role="region" aria-label="학년별 정거장 노선도">
          ${zonesHtml}
        </div>

        <aside class="v2-road-aside" aria-label="고른 정거장 안내">
          ${renderStopCardHtml(activeStop, activeSt, false)}
        </aside>
      </div>

      ${renderV2FooterStrip("", "노란 불은 지금 자리를 뜻합니다. 정확한 날짜는 학교와 대학 공지에서 확인하세요.")}
    </section>
  `;
}

function openStopDestination(stop, callbacks) {
  if (!stop || !stop.open) return;
  const go = stop.open.go;
  if (go === "subject") {
    store.follow = { kind: "subject", step: "year", term: null, query: "", known: null };
    callbacks.onNavigate?.("follow");
    return;
  }
  if (go === "score") {
    const startStep = stop.id === 8 || stop.id === 11 ? "mock" : store.guideYear === "모름" ? "year" : "avg";
    store.follow = { kind: "score", step: startStep, term: null, query: "", known: null };
    callbacks.onNavigate?.("follow");
    return;
  }
  if (go === "guide") {
    if (!store.guideYear || store.guideYear === "모름") {
      store.guideYear = stop.zone === "예비 고1" ? "중3" : stop.zone;
    }
    store.askMode = "guide";
    store.guideStep = asksRank(store.guideYear, new Date()) ? "rank" : "field";
    callbacks.onNavigate?.("ask");
    return;
  }
  if (go === "find") {
    if (stop.id === 12) store.findKind = "jeongsi";
    callbacks.onNavigate?.("find");
    return;
  }
  if (go === "report") {
    callbacks.onNavigate?.("report");
    return;
  }
}

export function mountRoadView(container, data, callbacks = {}, opts = {}) {
  const root = container.querySelector("#v2-road-root");
  if (!root) return;

  const rerender = (focusSelector = null) => {
    container.innerHTML = renderRoadView();
    mountRoadView(container, data, callbacks, { skipInitialScroll: true });
    if (focusSelector) {
      const target = container.querySelector(focusSelector);
      if (target && typeof target.focus === "function") {
        target.focus({ preventScroll: false });
      }
    }
  };

  if (!opts.skipInitialScroll && typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 1023px)").matches) {
    const today = new Date();
    const activeId = store.roadOpen ?? firstOpen(store.guideYear, today);
    const activeBtn = root.querySelector(`[data-road-stop="${activeId}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      window.requestAnimationFrame(() => {
        activeBtn.scrollIntoView({ block: "center", behavior: "instant" });
      });
    }
  }

  root.addEventListener("click", (e) => {
    const yearBtn = e.target?.closest?.("[data-road-year]");
    if (yearBtn) {
      const y = yearBtn.getAttribute("data-road-year") || "모름";
      store.guideYear = y;
      store.roadOpen = firstOpen(y, new Date());
      rerender(`[data-road-year="${y}"]`);
      return;
    }

    const stopBtn = e.target?.closest?.("[data-road-stop]");
    if (stopBtn) {
      const id = Number(stopBtn.getAttribute("data-road-stop"));
      if (id >= 1 && id <= TOTAL_STOPS) {
        store.roadOpen = id;
        rerender(`[data-road-stop="${id}"]`);
      }
      return;
    }

    const stepBtn = e.target?.closest?.("[data-road-step]");
    if (stepBtn && !stepBtn.disabled) {
      const delta = Number(stepBtn.getAttribute("data-road-step") || 0);
      const today = new Date();
      const cur = store.roadOpen ?? firstOpen(store.guideYear, today);
      const next = Math.max(1, Math.min(TOTAL_STOPS, cur + delta));
      if (next !== cur) {
        store.roadOpen = next;
        rerender();
      }
      return;
    }

    const openBtn = e.target?.closest?.("[data-road-open-id]");
    if (openBtn) {
      const id = Number(openBtn.getAttribute("data-road-open-id"));
      const stop = stopById(id);
      if (stop) openStopDestination(stop, callbacks);
    }
  });

  root.addEventListener("keydown", (e) => {
    const stopBtn = e.target?.closest?.("[data-road-stop]");
    if (!stopBtn) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const cur = Number(stopBtn.getAttribute("data-road-stop")) || 1;
    const next = e.key === "ArrowRight" ? Math.min(TOTAL_STOPS, cur + 1) : Math.max(1, cur - 1);
    if (next !== cur) {
      store.roadOpen = next;
      rerender(`[data-road-stop="${next}"]`);
    }
  });
}
