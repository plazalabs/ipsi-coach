/**
 * 쉬운 첫 화면 — 물어보기(#ask) · 잘 모르겠어요(길잡이) 화면 — WONSUMMER STUDIO
 * - 주소가 비어 있으면 언제나 이 화면이 열린다.
 * - 처음에는 검색칸("가천대 2.5" + 보기)과 "잘 모르겠어요"(시작하기) 두 가지만 보인다.
 * - 계산은 순수 함수 js/core/lampAsk.js 와 js/core/lampGuide.js 를 그대로 호출한다.
 */

import { escapeHtml } from "../icons.js";
import { GLOSSARY } from "../core/glossary.js";
import { to5, to9, FIELD } from "../core/lampTree.js";
import { ask } from "../core/lampAsk.js";
import { YEARS, YEAR_LABEL, BANDS, FIELDS, guide, yearSub, asksRank } from "../core/lampGuide.js";
import { expandTargetSearchBlob, matchIndexedBlob } from "../core/search.js";
import { renderSafeExternalLink } from "../core/security.js";
import {
  store,
  ensureStoreInitialized,
  getEffectiveG5,
  getValidSnFromStore,
  getRowGoalKey,
  fmtUnivCampus,
  applyExampleScores,
  resetAllScoresAndPlans,
  saveRememberedStateIfEnabled,
} from "../core/lampStore.js";
import {
  findNoCutMajors,
  buildUnivIdMap,
  resolveLampUnivId,
  renderDetailBodyHtml,
  renderOfficial2027FoldSection,
  mountFindDetailEvents,
} from "./findView.js";
import { renderV2FooterStrip, updateScoreStripDom } from "./v2Shell.js";

const KIND_LABELS = { 0: "교과", 1: "종합", 2: "정시" };
// 인문·상경 낱말에 걸리지만 이과 과목을 찾는 학과 (lampGuide.js 와 같은 기준)
const FIELD_MIXED_RE = /수학|과학|물리|화학|생물|생명|지구|환경|컴퓨터|기술|간호|보건/;
const QUAL_NAMES = {
  1: "농어촌",
  2: "특성화고",
  3: "기회균형",
  4: "장애·특수교육",
  5: "특별전형",
  6: "지역인재",
  8: "실기·특기자",
};

const GLOSSARY_TERMS = [
  { word: "수능최저", key: "suneungMin" },
  { word: "70%선", key: "cut70" },
  { word: "석차", key: "rankPercentile" },
  { word: "교과", key: "gyogwa" },
  { word: "종합", key: "hakjong" },
];

let cachedMatchFor = null;
let cachedMatchFn = null;

export function getAskMatchFn(data) {
  const D = data?.lampTree;
  const U = data?.universities || [];
  if (cachedMatchFor === D && cachedMatchFn) return cachedMatchFn;
  const ids = buildUnivIdMap(U);
  const cache = new Map();
  const fn = (r, t, u) => {
    let v = cache.get(r);
    if (!v) {
      const n = D.univ[r[0]][0];
      const id = resolveLampUnivId(n, r[9], ids);
      v = { id, b: expandTargetSearchBlob(n + " " + (r[9] || "") + " " + r[3], id) };
      cache.set(r, v);
    }
    if (u && !u.has(v.id)) return false;
    // "공학 2.5"처럼 끌리는 쪽을 적으면 학과 이름 글자가 아니라 길잡이와 같은 계열 기준으로 찾는다
    const fields = t.filter((x) => FIELD[x.raw]);
    if (fields.length > 0) {
      if (!fields.every((x) => FIELD[x.raw].test(r[3]) && !((x.raw === "인문" || x.raw === "상경") && FIELD_MIXED_RE.test(r[3])))) return false;
      const rest = t.filter((x) => !FIELD[x.raw]);
      return rest.length === 0 || matchIndexedBlob(v.b, rest);
    }
    return !t.length || matchIndexedBlob(v.b, t);
  };
  cachedMatchFor = D;
  cachedMatchFn = fn;
  return fn;
}

function annotateGlossaryHtml(rawText) {
  let html = escapeHtml(rawText);
  for (const { word, key } of GLOSSARY_TERMS) {
    const entry = GLOSSARY[key];
    if (!entry) continue;
    const escapedWord = escapeHtml(word);
    const btn = `<button type="button" class="v2-glos-term" data-ask-glos="${escapeHtml(key)}">${escapedWord}</button>`;
    html = html.replace(escapedWord, btn);
  }
  return html;
}

function getAskScoreInput() {
  return {
    g5: getEffectiveG5(),
    pct: store.pct,
    sn: getValidSnFromStore(),
    quals: store.quals,
  };
}

function fmtLampWord(lamp) {
  if (lamp === "on") return "안쪽";
  if (lamp === "near") return "거의";
  if (lamp === "off") return "모자람";
  return "자료 둘";
}

function fmtLampTone(lamp) {
  if (lamp === "on") return "is-on";
  if (lamp === "near") return "is-near";
  if (lamp === "off") return "is-off";
  return "is-q";
}

function fmtDiffText(gap, isJeongsi) {
  if (gap == null || !Number.isFinite(gap)) return "";
  const sign = gap >= 0 ? "+" : "";
  return isJeongsi ? `${sign}${gap.toFixed(1)}%p` : `${sign}${gap.toFixed(2)}`;
}

function buildSimilarSuggestions(query, data) {
  const D = data?.lampTree;
  const U = data?.universities || [];
  const raw = String(query || "")
    .replace(/[0-9.%]/g, " ")
    .replace(/등급제|등급|내신|백분위|수시|정시|교과|종합|학종/g, " ")
    .trim();
  const out = [];
  const seen = new Set();
  const push = (label, q) => {
    if (!label || seen.has(label) || out.length >= 5) return;
    seen.add(label);
    out.push({ label, q });
  };

  if (raw && D) {
    const tokens = raw.split(/\s+/).filter((t) => t.length >= 1);
    const firstChar = raw[0] || "";
    for (const u of U) {
      const short = u.name.replace(/대학교$/g, "대");
      if (tokens.some((t) => short.includes(t) || t.includes(short.slice(0, 2))) || (firstChar && short.startsWith(firstChar))) {
        push(short, short);
      }
      if (out.length >= 5) break;
    }
    if (out.length < 5) {
      for (const r of D.row) {
        if (tokens.some((t) => r[3].includes(t))) {
          push(r[3], r[3]);
          if (out.length >= 5) break;
        }
      }
    }
  }
  const defaults = [
    { label: "가천대 2.5", q: "가천대 2.5" },
    { label: "경기 간호 3", q: "경기 간호 3" },
    { label: "부산대 백분위 85", q: "부산대 백분위 85" },
    { label: "서울대 컴공", q: "서울대 컴공" },
    { label: "고려대 신소재 1.4", q: "고려대 신소재 1.4" },
  ];
  for (const d of defaults) push(d.label, d.q);
  return out;
}

function findNoCutoff2027AndUnivs(query, res, data) {
  const cleanQ = String(query || "")
    .replace(/\b\d+(?:\.\d+)?\b/g, " ")
    .replace(/등급제|등급|내신|백분위|수시|정시|교과|종합|학종/g, " ")
    .trim();
  if (!cleanQ) return { noCutMajors: [], noDataUnivs: [] };

  const noCutMajors = findNoCutMajors(query, data, 6);

  const noDataUnivs = [];
  const U = data?.universities || [];
  const qNorm = cleanQ.toLowerCase().replace(/\s+/g, "");
  for (const u of U) {
    if (u.hasSusiData || u.hasJeongsiData) continue;
    const n1 = u.name.toLowerCase();
    const n2 = n1.replace(/대학교$/g, "대");
    if (n1.startsWith(qNorm) || n2.startsWith(qNorm) || qNorm.startsWith(n2)) {
      noDataUnivs.push(u);
      if (noDataUnivs.length >= 4) break;
    }
  }
  return { noCutMajors, noDataUnivs };
}

function buildAskHeadline(res) {
  if (res.ask.bad) {
    return `${res.ask.bad}는 등급으로 읽을 수 없습니다. 1에서 9 사이로 적어 주세요`;
  }
  const kindLabel = KIND_LABELS[res.ask.kind] || "교과";
  const parts = [];
  if (res.ask.univ) parts.push(res.ask.univ);
  else if (res.ask.region) parts.push(res.ask.region);
  if (res.ask.dept) parts.push(res.ask.dept);
  const scope = parts.join(" ").trim();
  const prefix = scope ? `${scope} ${kindLabel}` : kindLabel;

  if (res.total === 0) {
    return `${scope ? `${scope} ` : ""}조건에 맞는 작년 70%선 자료가 없습니다`;
  }
  if (res.has) {
    return `${prefix} 학과 ${res.total}곳 중 ${res.n.on}곳이 작년 70%선 안쪽입니다`;
  }
  return `${prefix} 학과 ${res.total}곳의 작년 70%선입니다`;
}

function renderHomePane() {
  const today = new Date();
  return `
    <div class="v2-ask-home">
      <div class="v2-ask-home-grid v2-start">
        <section class="v2-ask-card v2-ask-card--guide v2-start-main" aria-labelledby="v2-ask-guide-title">
          <h2 id="v2-ask-guide-title" class="v2-start-q">지금 몇 학년인가요?</h2>
          <div class="v2-start-years" id="v2-ask-guide-start">
            ${YEARS.filter((y) => y !== "모름")
              .map(
                (y) => `
              <button type="button" class="v2-start-btn" data-start-year="${escapeHtml(y)}">
                <strong>${escapeHtml(YEAR_LABEL[y])}</strong>
                <span>${escapeHtml(yearSub(y, today))}</span>
              </button>`
              )
              .join("")}
          </div>
          <div class="v2-start-road-row">
            <button type="button" class="lt-action-btn v2-start-road-btn" data-nav="road">3년 길 지도 보기</button>
          </div>
          <p class="v2-ask-help">세 번만 누르면 지금 할 일이 나옵니다. 성적을 몰라도 됩니다.</p>
        </section>

        <section class="v2-ask-card v2-ask-card--search" aria-labelledby="v2-ask-search-title">
          <h2 id="v2-ask-search-title" class="v2-ask-card-title">대학 이름이나 등급을 알면 바로 찾기</h2>
          <form class="v2-ask-form" id="v2-ask-form">
            <label for="v2-ask-q" class="sr-only">대학, 학과, 지역, 등급 입력</label>
            <input
              type="search"
              id="v2-ask-q"
              class="v2-input v2-ask-input"
              value="${escapeHtml(store.askQuery)}"
              placeholder="가천대 2.5"
              autocomplete="off"
            />
            <button type="submit" class="lt-action-btn lt-action-btn--save v2-ask-go-btn" id="v2-ask-go">보기</button>
          </form>
          <p class="v2-ask-help">대학, 학과, 지역, 등급을 띄어 쓰면 됩니다. 예: 경기 간호 3</p>
        </section>
      </div>
    </div>
  `;
}

function renderAskRowHtml(item, res, D, selectedKey) {
  const r = item.row;
  const isJeongsi = res.ask.kind === 2;
  const key = `lamp|${getRowGoalKey(r)}`;
  const isSel = selectedKey === key;
  const univDisp = fmtUnivCampus(r, D);
  const deptLabel = res.ask.univ ? (r[9] ? `${r[3]} (${r[9]})` : r[3]) : `${univDisp} ${r[3]}`;
  const trackName = D.track[r[2]][0];
  const recBadge = item.rec ? `<span class="v2-ask-rec-badge">학교 추천</span>` : "";
  const statusWord = res.has ? fmtLampWord(item.lamp) : "성적 미입력";
  const diffStr = res.has ? fmtDiffText(item.gap, isJeongsi) : "";
  const cutStr = isJeongsi
    ? `백분위 ${Number(item.cut).toFixed(1)}`
    : `5등급제 ${item.cut5.toFixed(2)} (9등급제 ${Number(item.cut).toFixed(2)})`;
  const toneCls = res.has ? fmtLampTone(item.lamp) : "is-q";

  return `
    <tr class="v2-ask-tr${isSel ? " is-selected" : ""}" data-ask-row="${escapeHtml(key)}">
      <td class="v2-ask-td-dept">
        <div class="v2-ask-dept-main">
          <strong>${escapeHtml(deptLabel)}</strong>
          ${recBadge}
        </div>
        <span class="v2-ask-track-sub">${escapeHtml(trackName)}${item.more > 0 ? ` 외 ${item.more}개 전형` : ""}</span>
      </td>
      <td class="v2-ask-td-status">
        <span class="v2-gap-chip ${toneCls}">${escapeHtml(statusWord)}${diffStr ? ` ${escapeHtml(diffStr)}` : ""}</span>
      </td>
      <td class="v2-ask-td-cut tabular">${escapeHtml(cutStr)}</td>
      <td class="v2-ask-td-act">
        <button type="button" class="lt-action-btn v2-ask-detail-btn" data-ask-detail="${escapeHtml(key)}">자세히</button>
      </td>
    </tr>
  `;
}

function buildAskDetailItem(key, allItems, data) {
  const D = data?.lampTree;
  if (!D || !key) return null;
  if (key.startsWith("req2027|")) {
    const [, uid, dept] = key.split("|");
    return { kind: "req2027", key, uid, dept };
  }
  const hit = allItems.find((x) => `lamp|${getRowGoalKey(x.row)}` === key);
  if (!hit) return null;
  const r = hit.row;
  const uidMap = buildUnivIdMap(data?.universities || []);
  const uName = D.univ[r[0]][0];
  const uid = resolveLampUnivId(uName, r[9] || "", uidMap);
  return {
    kind: "lamp",
    key,
    r,
    entry: {
      rowIdx: D.row.indexOf(r),
      uid,
      uName,
      univDisplay: fmtUnivCampus(r, D),
      region: D.univ[r[0]][1],
      trackName: D.track[r[2]][0],
    },
    gInfo: {
      cut5: r[1] === 2 ? null : to5(r[6]),
      cut9: r[6],
      d: hit.gap,
      st: hit.lamp,
      word: hit.gap == null ? "내신 넣기" : fmtLampWord(hit.lamp),
    },
  };
}

function renderReq2027OnlyDetail(item, data, isMobileSheet) {
  const u = (data?.universities || []).find((x) => x.id === item.uid);
  const univDisp = u ? (u.campus && u.campus !== "본교" ? `${u.name} (${u.campus})` : u.name) : item.uid;
  const closeBtn = isMobileSheet
    ? `<button type="button" class="lt-action-btn" data-ask-close-sheet="true">닫기</button>`
    : "";
  const portalHtml = u?.admissionUrl
    ? `<div class="v2-detail-portal">${renderSafeExternalLink(u.admissionUrl, `${univDisp} 입학처 바로가기 ↗`, { className: "lt-action-btn" })}</div>`
    : "";
  return `
    <div class="v2-detail-card">
      <div class="v2-detail-head">
        <div>
          <p class="v2-detail-meta">합격선 자료 없음 · 2027 요강 수록</p>
          <h2 class="v2-detail-title">${escapeHtml(univDisp)} ${escapeHtml(item.dept)}</h2>
        </div>
        ${closeBtn}
      </div>
      <p class="v2-card-sub">작년 70%선 자료가 없는 학과(신설·통합 등)입니다. 아래 2027 공식 모집요강을 확인하세요.</p>
      ${portalHtml}
      ${renderOfficial2027FoldSection(item.uid, item.dept, univDisp, data)}
    </div>
  `;
}

function renderSearchResultPane(data) {
  const D = data?.lampTree;
  const U = data?.universities || [];
  const s = getAskScoreInput();
  const match = getAskMatchFn(data);
  const res = ask(store.askQuery, { D, U, s, match, base: store.askBase });
  const headline = buildAskHeadline(res);
  const allItems = [...res.top, ...res.rest];
  const visibleItems = store.askShowRest ? allItems : res.top;
  const extraInfo = findNoCutoff2027AndUnivs(store.askQuery, res, data);
  const sampleBtnLabel = store.myDemo ? "예시 지우기" : "예시 성적 넣기";

  const assumedHtml =
    res.ask.assumed && res.me.g5 != null
      ? `
        <div class="v2-ask-assumed">
          <span>${
            res.ask.scale === "5"
              ? `5등급제 ${res.me.g5.toFixed(2)}(9등급제 약 ${res.me.g9.toFixed(2)})로 읽었습니다`
              : `9등급제 ${res.me.g9.toFixed(2)}(5등급제 약 ${res.me.g5.toFixed(2)})로 읽었습니다`
          }</span>
          <button type="button" class="lt-action-btn" data-ask-toggle-base="true">
            ${res.ask.scale === "5" ? "9등급제로 바꾸기" : "5등급제로 바꾸기"}
          </button>
        </div>`
      : "";

  const applyScoreBtn =
    res.ask.g5 != null || res.ask.pct != null
      ? `<button type="button" class="lt-action-btn lt-action-btn--save" data-ask-apply-score="true">내 성적으로 넣기</button>`
      : "";

  const notices = [];
  if (res.switched) {
    notices.push(`교과 자료가 없어 ${KIND_LABELS[res.ask.kind]}으로 보여 드립니다.`);
  }
  if (res.nodata && res.nodata.length > 0) {
    const names = res.nodata.map((k) => KIND_LABELS[k]).join("·");
    notices.push(`${names}는 합격선 자료가 없거나 뽑지 않습니다.`);
  }

  const qualKeys = Object.keys(res.hid || {})
    .map(Number)
    .filter((k) => QUAL_NAMES[k]);
  for (const activeQ of store.quals) {
    if (QUAL_NAMES[activeQ] && !qualKeys.includes(activeQ)) qualKeys.push(activeQ);
  }
  qualKeys.sort((a, b) => a - b);

  const qualPanelHtml =
    store.askShowQualPanel && qualKeys.length > 0
      ? `
        <div class="v2-ask-qual-panel" id="v2-ask-qual-panel">
          <span class="v2-card-sub">자격 제한 전형 고르기(해당되는 것만 켜세요):</span>
          <div class="lt-chip-row">
            ${qualKeys
              .map((q) => {
                const on = store.quals.has(q);
                const cnt = res.hid[q] || 0;
                return `<button type="button" class="lt-chip${on ? " is-active" : ""}" data-ask-qual="${q}" aria-pressed="${on ? "true" : "false"}">${escapeHtml(QUAL_NAMES[q])}${cnt > 0 ? ` (${cnt})` : ""}</button>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

  const zeroHtml =
    res.total === 0
      ? `
        <div class="v2-ask-zero">
          <p class="v2-card-sub">비슷한 대학이나 학과로 바로 찾아볼까요?</p>
          <div class="lt-chip-row">
            ${buildSimilarSuggestions(store.askQuery, data)
              .map((sg) => `<button type="button" class="lt-chip" data-ask-suggest="${escapeHtml(sg.q)}">${escapeHtml(sg.label)}</button>`)
              .join("")}
          </div>
        </div>`
      : "";

  const noCutHtml =
    extraInfo.noCutMajors.length > 0 || extraInfo.noDataUnivs.length > 0
      ? `
        <div class="v2-ask-extra" id="v2-ask-extra">
          ${
            extraInfo.noCutMajors.length > 0
              ? `
            <h3 class="v2-ask-extra-title">합격선 자료 없음, 2027 요강 있음</h3>
            <ul class="v2-ask-extra-list">
              ${extraInfo.noCutMajors
                .map((m) => {
                  const rKey = `req2027|${m.univId}|${m.dept}`;
                  return `
                  <li class="v2-ask-extra-row">
                    <span><strong>${escapeHtml(m.univName)} ${escapeHtml(m.dept)}</strong> · 이 이름으로는 작년 합격선이 없습니다</span>
                    <button type="button" class="lt-action-btn" data-ask-detail="${escapeHtml(rKey)}">요강 보기</button>
                  </li>`;
                })
                .join("")}
            </ul>`
              : ""
          }
          ${
            extraInfo.noDataUnivs.length > 0
              ? `
            <h3 class="v2-ask-extra-title">입결 자료가 없는 대학 안내</h3>
            <ul class="v2-ask-extra-list">
              ${extraInfo.noDataUnivs
                .map(
                  (u) => `
                <li class="v2-ask-extra-row">
                  <span><strong>${escapeHtml(u.name)}</strong> (${escapeHtml(u.region)} · ${escapeHtml(u.type)}) — 수시·정시 공개 입결 미수록</span>
                  ${u.admissionUrl ? renderSafeExternalLink(u.admissionUrl, "입학처 ↗", { className: "lt-action-btn" }) : ""}
                </li>`
                )
                .join("")}
            </ul>`
              : ""
          }
        </div>`
      : "";

  const detailItem = buildAskDetailItem(store.askSelectedKey, allItems, data);
  let detailHtml = "";
  if (detailItem) {
    if (detailItem.kind === "req2027") {
      detailHtml = renderReq2027OnlyDetail(detailItem, data, false);
    } else {
      const scoreObj = {
        g5: res.me.g5,
        pct: res.me.pct,
        taken: store.taken,
        quals: store.quals,
        sn: store.snInputs ? getValidSnFromStore() : null,
      };
      detailHtml = `
        <div class="v2-ask-detail-top">
          <button type="button" class="lt-action-btn" data-ask-open-tree="${escapeHtml(detailItem.r[3])}">테크트리로 보기</button>
          <button type="button" class="lt-action-btn" data-ask-close-detail="true">닫기</button>
        </div>
        ${renderDetailBodyHtml(detailItem, scoreObj, data, false)}
      `;
    }
  }

  return `
    <div class="lt-ctrl-bar v2-ask-bar">
      <form class="v2-ask-form v2-ask-form--compact" id="v2-ask-form">
        <label for="v2-ask-q" class="sr-only">대학, 학과, 지역, 등급 검색</label>
        <input
          type="search"
          id="v2-ask-q"
          class="v2-input v2-ask-input"
          value="${escapeHtml(store.askQuery)}"
          placeholder="가천대 2.5"
          autocomplete="off"
        />
        <button type="submit" class="lt-action-btn lt-action-btn--save" id="v2-ask-go">보기</button>
        <button type="button" class="lt-action-btn" data-ask-start-guide="true">잘 모르겠어요</button>
        <button type="button" class="lt-action-btn" data-v2-sample-fill="true">${escapeHtml(sampleBtnLabel)}</button>
        <button type="button" class="lt-action-btn" data-ask-go-home="true">처음</button>
      </form>
    </div>

    <div class="v2-ask-workspace${detailItem ? " has-detail" : ""}">
      <div class="lt-pane v2-ask-left">
        <div class="v2-ask-answer-head">
          <h2 class="v2-ask-headline" id="v2-ask-headline">${escapeHtml(headline)}</h2>
          <div class="v2-ask-answer-actions">
            ${assumedHtml}
            ${applyScoreBtn}
          </div>
          ${notices.map((msg) => `<p class="v2-ask-notice">${escapeHtml(msg)}</p>`).join("")}
        </div>

        ${
          res.total > 0
            ? `
          <div class="v2-ask-table-wrap">
            <table class="v2-ask-table">
              <thead>
                <tr>
                  <th scope="col">${res.ask.univ ? "학과" : "대학 · 학과"}</th>
                  <th scope="col">작년 선과 차이</th>
                  <th scope="col">${res.ask.kind === 2 ? "작년 70% 백분위" : "작년 70%선"}</th>
                  <th scope="col">자세히</th>
                </tr>
              </thead>
              <tbody>
                ${visibleItems.map((it) => renderAskRowHtml(it, res, D, store.askSelectedKey)).join("")}
              </tbody>
            </table>
          </div>`
            : zeroHtml
        }

        <div class="v2-ask-footer-btns">
          ${
            res.rest.length > 0 && !store.askShowRest
              ? `<button type="button" class="lt-action-btn lt-action-btn--save" data-ask-show-rest="true">${res.rest.length}곳 더 보기</button>`
              : ""
          }
          ${res.others
            .map(
              (o) =>
                `<button type="button" class="lt-action-btn" data-ask-switch-kind="${o.kind}">${escapeHtml(KIND_LABELS[o.kind])} ${o.total}곳 보기</button>`
            )
            .join("")}
          ${
            res.hidden > 0 || store.quals.size > 0
              ? `<button type="button" class="lt-action-btn${store.askShowQualPanel ? " is-active" : ""}" data-ask-toggle-quals="true">자격 전형 ${res.hidden}줄 보기</button>`
              : ""
          }
        </div>

        ${qualPanelHtml}
        ${noCutHtml}
      </div>

      ${
        detailItem
          ? `<aside class="lt-pane v2-ask-right" id="v2-ask-right" aria-label="고른 학과 상세">${detailHtml}</aside>`
          : ""
      }
    </div>

    <div class="v2-find-sheet" id="v2-ask-sheet" ${detailItem && store.askMobileDetailOpen ? "" : "hidden"} role="dialog" aria-modal="true" aria-label="학과 상세">
      <div class="v2-find-sheet-backdrop" data-ask-close-sheet="true"></div>
      <div class="v2-find-sheet-panel" id="v2-ask-sheet-panel">${
        detailItem
          ? detailItem.kind === "req2027"
            ? renderReq2027OnlyDetail(detailItem, data, true)
            : renderDetailBodyHtml(
                detailItem,
                { g5: res.me.g5, pct: res.me.pct, taken: store.taken, quals: store.quals, sn: getValidSnFromStore() },
                data,
                true
              )
          : ""
      }</div>
    </div>
  `;
}

function getGuideInput() {
  const year = store.guideYear || "모름";
  const field = store.guideField || "모름";
  const regions = store.guideRegion ? new Set([store.guideRegion]) : null;
  if (!asksRank(year, new Date())) return { year, band: "?", g5: null, field, regions: null };
  const storedG5 = getEffectiveG5();
  let g5 = null;
  if (store.guideExactMode) g5 = readGuideExact();
  else if (store.guideBand === "?" && storedG5 != null) g5 = storedG5;
  return { year, band: g5 != null ? "?" : store.guideBand || "?", g5, field, regions };
}

function readGuideExact() {
  const n = Number(store.guideExactInput);
  if (store.guideExactInput === "" || !Number.isFinite(n)) return null;
  if (store.guideExactScale === "5") return n >= 1 && n <= 5 ? Math.round(n * 100) / 100 : null;
  return n >= 1 && n <= 9 ? to5(n) : null;
}

function buildParentSummaryText(g, D) {
  const lines = [];
  lines.push(`[입시코치 정리] 학년: ${g.label}${g.exam ? ` (${g.exam}학년도 대입 · ${g.scale || "5"}등급제)` : ""}`);
  if (g.pos) {
    const rangeTxt = g.pos.exact
      ? `5등급제 ${g.pos.lo.toFixed(2)} (9등급제 약 ${g.pos.lo9.toFixed(2)})`
      : `5등급제 ${g.pos.lo.toFixed(2)}~${g.pos.hi.toFixed(2)} (9등급제 약 ${g.pos.lo9.toFixed(2)}~${g.pos.hi9.toFixed(2)})`;
    const cntTxt = g.pos.openHi.on === g.pos.openLo.on ? `${g.pos.openLo.on}곳` : `${g.pos.openHi.on}곳에서 ${g.pos.openLo.on}곳`;
    lines.push(`지금 위치: ${rangeTxt}. 내신으로 뽑는 전형에서 작년 합격선(70%선) 안쪽 학과가 있는 대학은 ${g.pos.openLo.all}곳 중 ${cntTxt}입니다.`);
  } else {
    lines.push(`지금 위치: ${g.head}.`);
  }
  lines.push(`지금 할 일: 1) ${g.todo[0]} 2) ${g.todo[1]} 3) ${g.todo[2]}`);
  if (g.subj) {
    const recs = g.subj.etc.map((x) => x.name).join(", ");
    lines.push(`과목 참고: 수능 공통(${g.subj.suneung.join("·")})${recs ? ` / 자주 나오는 과목(${recs})` : ""}`);
  }
  if (g.dataNote) lines.push(g.dataNote);
  lines.push("작년 70%선 참고 자료이며 최종 기준은 대학 모집요강을 확인합니다.");
  return lines.slice(0, 6).join("\n");
}

function renderStrategyFoldHtml(data) {
  const rules = data?.strategyRules;
  if (!rules || !Array.isArray(rules.decisions) || rules.decisions.length === 0) return "";
  return `
    <details class="v2-detail-fold v2-guide-strategy" data-guide-strategy="true">
      <summary class="v2-detail-fold-sum">입시 전략 참고 체크 (${escapeHtml(rules.provenance || "참고 기준")})</summary>
      <div class="v2-detail-fold-body">
        ${rules.caveat ? `<p class="v2-card-sub">${escapeHtml(rules.caveat)}</p>` : ""}
        <div class="v2-guide-strat-grid">
          ${rules.decisions
            .map(
              (d) => `
            <article class="v2-guide-strat-card">
              <h4>${escapeHtml(d.title)}</h4>
              <p>${escapeHtml(d.plainSummary)}</p>
            </article>`
            )
            .join("")}
        </div>
      </div>
    </details>
  `;
}

const FIELD_SUB = {
  공학: "컴퓨터, 기계, 전기, 건축",
  자연: "수학, 물리, 생명, 환경",
  의약: "의대, 약대, 간호, 보건",
  인문: "국어, 영어, 역사, 사회",
  상경: "경영, 경제, 무역",
  모름: "아직 못 정했어요",
};

function guideStepNow() {
  const step = store.guideStep || "answer";
  return step === "rank" && !asksRank(store.guideYear, new Date()) ? "field" : step;
}

function renderGuideQuestion(step) {
  const hasRank = asksRank(store.guideYear, new Date());
  const total = hasRank ? 3 : 2;
  const storedG5 = getEffectiveG5();
  const title = step === "rank" ? "100명 중 몇 등쯤인가요?" : "끌리는 쪽이 있나요?";
  const sub =
    step === "rank"
      ? "과목 등수를 어림잡아 고르면 됩니다. 전교 등수여도 괜찮습니다."
      : "나중에 바꿔도 됩니다.";
  const opts =
    step === "rank"
      ? BANDS.map(
          (b) =>
            `<button type="button" class="v2-start-btn" data-guide-band="${escapeHtml(b.id)}"><strong>${escapeHtml(
              b.id === "?" ? "잘 모르겠어요" : b.label
            )}</strong></button>`
        ).join("")
      : FIELDS.map(
          (f) =>
            `<button type="button" class="v2-start-btn" data-guide-field="${escapeHtml(f)}"><strong>${escapeHtml(
              f === "모름" ? "잘 모르겠어요" : f
            )}</strong><span>${escapeHtml(FIELD_SUB[f])}</span></button>`
        ).join("");
  const exact =
    step === "rank"
      ? `
        <div class="v2-guide-exact-row">
          ${
            storedG5 != null
              ? `<button type="button" class="lt-action-btn" data-guide-use-mine="true">내 성적 평균으로 보기: 5등급제 ${storedG5.toFixed(2)} (9등급제 약 ${to9(storedG5).toFixed(2)})</button>`
              : ""
          }
          <button type="button" class="lt-action-btn${store.guideExactMode ? " is-active" : ""}" data-guide-exact-toggle="true">평균 등급 숫자를 알아요</button>
          ${
            store.guideExactMode
              ? `
            <div class="v2-guide-exact-box">
              <label class="sr-only" for="v2-guide-exact-scale">등급제 선택</label>
              <select id="v2-guide-exact-scale" class="lt-tbl-select" data-guide-exact-scale="true">
                <option value="5"${store.guideExactScale === "5" ? " selected" : ""}>5등급제</option>
                <option value="9"${store.guideExactScale === "9" ? " selected" : ""}>9등급제</option>
              </select>
              <label class="sr-only" for="v2-guide-exact-val">평균 등급</label>
              <input type="number" step="0.01" min="1" max="9" inputmode="decimal" id="v2-guide-exact-val" class="v2-input v2-guide-exact-in" value="${escapeHtml(store.guideExactInput)}" placeholder="예: 2.50" />
              <button type="button" class="lt-action-btn lt-action-btn--save" data-guide-exact-go="true">다음</button>
            </div>`
              : ""
          }
        </div>`
      : "";
  return `
    <div class="v2-ask-home">
      <div class="v2-ask-home-grid v2-start">
        <section class="v2-ask-card v2-ask-card--guide v2-start-main" aria-labelledby="v2-guide-q-title">
          <div class="v2-start-top">
            <button type="button" class="lt-action-btn" data-guide-back="true">뒤로</button>
            <span class="v2-start-count">${escapeHtml(YEAR_LABEL[store.guideYear] || "")} · 질문 ${step === "rank" ? 2 : total} / ${total}</span>
          </div>
          <h2 id="v2-guide-q-title" class="v2-start-q" tabindex="-1">${title}</h2>
          <div class="v2-start-years v2-start-years--three">${opts}</div>
          <p class="v2-ask-help">${sub}</p>
          ${exact}
        </section>
      </div>
    </div>
  `;
}

function renderGuidePane(data) {
  const D = data?.lampTree;
  const input = getGuideInput();
  const g = guide(input, D, new Date());
  const sampleBtnLabel = store.myDemo ? "예시 지우기" : "예시 성적 넣기";

  const posCardHtml = g.pos
    ? `
      <div class="v2-guide-pos-nums">
        <p class="v2-guide-big">
          ${
            g.pos.exact
              ? `5등급제 <strong>${g.pos.lo.toFixed(2)}</strong> (9등급제 약 ${g.pos.lo9.toFixed(2)})`
              : `5등급제 <strong>${g.pos.lo.toFixed(2)} ~ ${g.pos.hi.toFixed(2)}</strong> (9등급제 약 ${g.pos.lo9.toFixed(2)} ~ ${g.pos.hi9.toFixed(2)})`
          }
        </p>
        <p class="v2-card-sub">
          ${annotateGlossaryHtml(
            `작년 교과 70%선 안쪽 학과가 있는 대학: 전체 ${g.pos.openLo.all}곳 중 ${
              g.pos.exact ? `${g.pos.openLo.on}곳` : `${g.pos.openHi.on}~${g.pos.openLo.on}곳`
            }`
          )}
        </p>
      </div>`
    : `<p class="v2-card-sub">등수를 고르면 숫자가 나옵니다.</p>`;

  const diagramHtml = `
      <div class="v2-report-diagram" aria-label="성적표에서 석차와 수강자 수를 찾는 법">
        <p class="v2-guide-diag-title">성적표에서 ${annotateGlossaryHtml("석차")}와 수강자 수를 찾는 법</p>
        <div class="v2-diag-sheet">
          <div class="v2-diag-row v2-diag-head">
            <span>과목</span>
            <span class="v2-diag-hl">석차 (등수)</span>
            <span class="v2-diag-hl">수강자 수</span>
            <span>등급</span>
          </div>
          <div class="v2-diag-row">
            <span>공통수학</span>
            <span class="v2-diag-hl">42</span>
            <span class="v2-diag-hl">200</span>
            <span>2등급</span>
          </div>
          <div class="v2-diag-row">
            <span>공통영어</span>
            <span class="v2-diag-hl">68</span>
            <span class="v2-diag-hl">200</span>
            <span>2등급</span>
          </div>
        </div>
        <p class="v2-card-sub">성적표의 <strong>석차 / 수강자 수</strong> 두 숫자만 알면 내 성적 화면에서 5등급·9등급을 바로 계산합니다.</p>
      </div>`;

  const grade1Html = g.grade1
    ? `
      <div class="v2-guide-grade1">
        <p class="v2-guide-near-lbl">1학년 공통 과목 7개와 이어지는 2학년 과목</p>
        <ul class="v2-guide-g1-list">
          ${g.grade1
            .map(
              (x) => `
            <li>
              <strong>${escapeHtml(x.name)}</strong>
              ${x.rank ? "" : `<span class="v2-ask-rec-badge">등급 안 나옴</span>`}
              ${x.next.length > 0 ? `<span class="v2-guide-g1-next">→ ${escapeHtml(x.next.join(", "))}</span>` : ""}
            </li>`
            )
            .join("")}
        </ul>
      </div>`
    : "";

  const subjCardHtml = g.subj
    ? `
      <p class="v2-card-sub">수능 공통 범위: <strong>${escapeHtml(g.subj.suneung.join(", "))}</strong></p>
      ${
        g.subj.undecided
          ? `
            <p class="v2-guide-near-lbl">이과 쪽에서 자주 나오는 과목 (자료 대학 ${g.subj.of}곳 중)</p>
            <div class="lt-chip-row">${g.subj.etc.map((x) => `<span class="v2-guide-subj-pill">${escapeHtml(x.name)} (${x.n}곳)</span>`).join("")}</div>
            ${
              g.subj.mun && g.subj.mun.etc.length > 0
                ? `<p class="v2-guide-near-lbl">문과 쪽에서 자주 나오는 과목</p>
                   <div class="lt-chip-row">${g.subj.mun.etc.map((x) => `<span class="v2-guide-subj-pill">${escapeHtml(x.name)} (${x.n}곳)</span>`).join("")}</div>`
                : `<p class="v2-card-sub">문과 쪽은 대학 넷 중 한 곳 이상이 공통 지정한 선택 과목이 적습니다.</p>`
            }`
          : g.subj.few
            ? `<p class="v2-card-sub">이 계열은 대학 넷 중 한 곳 이상이 공통 지정한 선택 과목이 적습니다. 수능 공통 과목과 학교 개설 과목을 중심으로 고릅니다.</p>`
            : `<p class="v2-guide-near-lbl">자주 나오는 선택 과목 (자료 대학 ${g.subj.of}곳 중)</p>
               <div class="lt-chip-row">${g.subj.etc.map((x) => `<span class="v2-guide-subj-pill">${escapeHtml(x.name)} (${x.n}곳)</span>`).join("")}</div>`
      }
      ${input.year === "중3" ? "" : grade1Html}`
    : `<p class="v2-card-sub">과목 선택이 끝난 시기입니다. 이미 들은 과목 등급을 지키고, 목표 대학의 ${annotateGlossaryHtml("수능최저")}와 모집요강을 확인합니다.</p>`;

  const item = (x) =>
    `<li><strong>${escapeHtml(fmtUnivCampus(x.row, D))} ${escapeHtml(x.row[3])}</strong><span>5등급제 ${x.cut5.toFixed(2)} (9등급제 ${Number(x.cut9).toFixed(2)})</span></li>`;
  const order = ["서울", "경기·인천", "강원", "대전·세종·충청", "대구·경북", "부산·울산·경남", "광주·전라", "제주"];
  const regions = [...new Set(D.univ.map((u) => u[1]))].filter(Boolean).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const near = g.pos?.near;
  const asked = asksRank(input.year, new Date());
  const sideHtml = near
    ? `
      <h3 class="v2-card-title">예를 들면 이런 곳</h3>
      <div class="lt-chip-row" role="group" aria-label="지역 고르기">
        ${["", ...regions]
          .map(
            (r) =>
              `<button type="button" class="lt-chip${(store.guideRegion || "") === r ? " is-active" : ""}" data-guide-region="${escapeHtml(r)}" aria-pressed="${(store.guideRegion || "") === r ? "true" : "false"}">${escapeHtml(r || "전국")}</button>`
          )
          .join("")}
      </div>
      <p class="v2-guide-near-lbl">작년 합격선 안쪽</p>
      ${near.inside.length > 0 ? `<ul class="v2-guide-pick">${near.inside.map(item).join("")}</ul>` : `<p class="v2-card-sub">이 조건에는 안쪽 학과가 없습니다. 지역이나 끌리는 쪽을 바꿔 보세요.</p>`}
      ${near.above.length > 0 ? `<p class="v2-guide-near-lbl">조금만 올리면 닿는 곳</p><ul class="v2-guide-pick">${near.above.map(item).join("")}</ul>` : ""}
      <p class="v2-card-sub">${g.pos.exact ? "이 평균" : "고른 등수의 가운데"}에서 가까운 학과 가운데 모집인원이 많은 대학부터 보여 줍니다.</p>`
    : asked
      ? diagramHtml
      : input.year === "중3"
        ? grade1Html
        : `<h3 class="v2-card-title">정시 위치 보기</h3>
           <p class="v2-card-sub">수능 백분위를 알면 "가천대 백분위 80"처럼 물어보세요. 작년 정시 합격선과 견줘 드립니다.</p>`;

  const bandNow = BANDS.find((b) => b.id === input.band);
  const rankText =
    input.g5 != null ? `평균 5등급제 ${input.g5.toFixed(2)} (9등급제 약 ${to9(input.g5).toFixed(2)})` : bandNow && bandNow.id !== "?" ? bandNow.label : "등수 모름";

  return `
    <div class="lt-ctrl-bar v2-ask-bar">
      <div class="lt-ctrl-row v2-guide-topbar">
        <div class="v2-guide-top-acts">
          <button type="button" class="lt-action-btn" data-ask-go-home="true">${escapeHtml(YEAR_LABEL[input.year] || "학년")} 바꾸기</button>
          ${asked ? `<button type="button" class="lt-action-btn" data-guide-step="rank">${escapeHtml(rankText)} 바꾸기</button>` : ""}
          <button type="button" class="lt-action-btn" data-guide-step="field">${escapeHtml(input.field === "모름" ? "끌리는 쪽 모름" : input.field)} 바꾸기</button>
        </div>
        <div class="v2-guide-top-acts">
          <button type="button" class="lt-action-btn" data-v2-sample-fill="true">${escapeHtml(sampleBtnLabel)}</button>
          <button type="button" class="lt-action-btn" data-ask-go-home="true">처음으로</button>
        </div>
      </div>
    </div>

    <div class="v2-guide-scroll">
      <div class="v2-guide-wrap">
      <h2 class="v2-guide-head" id="v2-guide-head" tabindex="-1">${escapeHtml(g.head)}</h2>
      ${g.pos ? `<p class="v2-card-sub v2-guide-headsub">${annotateGlossaryHtml("내신으로 뽑는 교과 전형의 작년 70%선으로 셌습니다. 합격을 약속하는 숫자는 아닙니다.")}</p>` : ""}

      <section class="v2-guide-two" aria-label="한 줄 답">
        <article class="v2-my-card v2-guide-one">
          <h3 class="v2-card-title">지금 할 일 하나</h3>
          <p class="v2-guide-do">${escapeHtml(g.todo[0])}</p>
          <p class="v2-guide-why">${escapeHtml(g.why)}</p>
          <p class="v2-guide-near-lbl">그다음에 할 일</p>
          <ol class="v2-guide-todo-list">
            ${g.todo.slice(1).map((t) => `<li>${escapeHtml(t)}</li>`).join("")}
          </ol>
        </article>
        <article class="v2-my-card v2-guide-ans-card v2-guide-side">${sideHtml}</article>
      </section>

      <div id="v2-guide-glos-pop" class="v2-guide-glos-pop" hidden role="status"></div>

      <div class="v2-guide-actions">
        <button type="button" class="lt-action-btn lt-action-btn--save" data-guide-to-ask="true">${asked || input.year === "중3" ? "이 조건으로 대학 보기" : "정시로 대학 보기"}</button>
        <button type="button" class="lt-action-btn" data-guide-to-road="true">3년 길 지도에서 보기</button>
        <button type="button" class="lt-action-btn" data-guide-copy-parent="true">부모님께 보낼 글 복사</button>
        <button type="button" class="lt-action-btn" data-guide-print="true">인쇄</button>
      </div>

      <details class="v2-detail-fold v2-guide-more" data-guide-more="true"${store.guideMore ? " open" : ""}>
        <summary class="v2-detail-fold-sum">숫자와 과목 자세히 보기</summary>
        <div class="v2-detail-fold-body v2-guide-answers">
          <article class="v2-my-card v2-guide-ans-card">
            <h3 class="v2-card-title">지금 위치</h3>
            ${posCardHtml}
          </article>
          <article class="v2-my-card v2-guide-ans-card">
            <h3 class="v2-card-title">나중에 후회가 적은 과목</h3>
            ${subjCardHtml}
          </article>
        </div>
      </details>

      ${g.dataNote ? `<p class="v2-ask-notice v2-guide-datanote">${escapeHtml(g.dataNote)}</p>` : ""}
      ${renderStrategyFoldHtml(data)}
      </div>
    </div>
  `;
}

export function renderAskView(data) {
  const D = data?.lampTree;
  if (D) ensureStoreInitialized(D);

  const isLoading = !D && data?.lampTreeStatus !== "error";
  const isError = !D && data?.lampTreeStatus === "error";

  let bodyHtml = "";
  if (isLoading) {
    bodyHtml = `<div class="v2-stub-body"><p>입시 자료를 불러오고 있습니다…</p></div>`;
  } else if (isError) {
    bodyHtml = `<div class="v2-stub-body"><p>자료를 불러오지 못했습니다.</p><button type="button" class="lt-action-btn lt-action-btn--save" data-ask-retry="true">다시 불러오기</button></div>`;
  } else if (store.askMode === "search") {
    bodyHtml = renderSearchResultPane(data);
  } else if (store.askMode === "guide") {
    const step = guideStepNow();
    bodyHtml = step === "answer" ? renderGuidePane(data) : renderGuideQuestion(step);
  } else {
    bodyHtml = renderHomePane();
  }

  return `
    <section class="v2-view" id="v2-ask-root" aria-label="물어보기">
      <h1 class="sr-only">입시코치 물어보기</h1>
      ${bodyHtml}
      ${renderV2FooterStrip()}
    </section>
  `;
}

export function mountAskView(container, data, callbacks = {}) {
  const root = container.querySelector("#v2-ask-root");
  if (!root) return;

  const rerender = () => {
    container.innerHTML = renderAskView(data);
    mountAskView(container, data, callbacks);
    updateScoreStripDom();
  };

  const goStep = (step) => {
    store.askMode = "guide";
    store.guideStep = step;
    rerender();
    container.querySelector("#v2-guide-q-title, #v2-guide-head")?.focus?.({ preventScroll: true });
  };
  root.querySelector("[data-guide-more]")?.addEventListener("toggle", (e) => {
    store.guideMore = e.target.open;
  });

  // Lazy load official 2027 & history chunks when detail is open
  if (store.askMode === "search" && store.askSelectedKey && data?.lampTree) {
    const D = data.lampTree;
    let uid = "";
    if (store.askSelectedKey.startsWith("req2027|")) {
      uid = store.askSelectedKey.split("|")[1] || "";
    } else {
      const s = getAskScoreInput();
      const res = ask(store.askQuery, { D, U: data.universities || [], s, match: getAskMatchFn(data), base: store.askBase });
      const item = buildAskDetailItem(store.askSelectedKey, [...res.top, ...res.rest], data);
      uid = item?.entry?.uid || "";
    }
    if (uid && callbacks.onEnsureOfficialCampus) {
      Promise.resolve(callbacks.onEnsureOfficialCampus(uid)).then((loaded) => {
        if (loaded && document.body.contains(root)) rerender();
      });
    }
    if (callbacks.onEnsureHistoryPool) {
      const s = getAskScoreInput();
      const res = ask(store.askQuery, { D, U: data.universities || [], s, match: getAskMatchFn(data), base: store.askBase });
      const poolType = res.ask.kind === 2 ? "jeongsi" : res.ask.kind === 1 ? "학종" : "교과";
      Promise.resolve(callbacks.onEnsureHistoryPool(poolType)).then((loaded) => {
        if (loaded && document.body.contains(root)) rerender();
      });
    }
  }

  // Bind shared detail panel buttons (goals, consults, rec choice, AI copy, direct link)
  const rightPane = root.querySelector("#v2-ask-right");
  const sheetPanel = root.querySelector("#v2-ask-sheet-panel");
  if (rightPane) mountFindDetailEvents(rightPane, data, rerender, callbacks);
  if (sheetPanel) mountFindDetailEvents(sheetPanel, data, rerender, callbacks);

  const form = root.querySelector("#v2-ask-form");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = root.querySelector("#v2-ask-q");
      store.askQuery = inp ? inp.value.trim() : store.askQuery;
      store.askMode = "search";
      store.askShowRest = false;
      store.askSelectedKey = null;
      store.askMobileDetailOpen = false;
      rerender();
    });
  }

  root.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "v2-ask-q") {
      store.askQuery = t.value;
      return;
    }
    if (t.id === "v2-guide-exact-val") {
      store.guideExactInput = t.value; // 다시 그리면 적던 칸을 놓치므로 '다음'을 누를 때 읽는다
    }
  });

  root.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("[data-guide-exact-scale]")) {
      store.guideExactScale = t.value === "9" ? "9" : "5";
    }
  });

  root.addEventListener("click", (e) => {
    const retryBtn = e.target?.closest?.("[data-ask-retry]");
    if (retryBtn) {
      callbacks.onRetry?.();
      return;
    }

    const sampleBtn = e.target?.closest?.("[data-v2-sample-fill]");
    if (sampleBtn) {
      if (store.myDemo) {
        resetAllScoresAndPlans();
        callbacks.onToast?.("예시 성적을 지웠습니다.");
      } else {
        applyExampleScores();
        callbacks.onToast?.("지어낸 예시 성적(5등급제 2.50 · 백분위 78)을 넣었습니다.");
      }
      rerender();
      return;
    }

    const startGuide = e.target?.closest?.("[data-ask-start-guide]");
    if (startGuide) {
      // 잘 모르겠어요 = 첫 화면의 학년 질문부터
      store.askMode = "home";
      store.askSelectedKey = null;
      store.askMobileDetailOpen = false;
      rerender();
      return;
    }
    const startYear = e.target?.closest?.("[data-start-year]");
    if (startYear) {
      store.guideYear = startYear.getAttribute("data-start-year") || "모름";
      store.roadOpen = null;
      goStep(asksRank(store.guideYear, new Date()) ? "rank" : "field");
      return;
    }
    const stepBtn = e.target?.closest?.("[data-guide-step]");
    if (stepBtn) {
      goStep(stepBtn.getAttribute("data-guide-step"));
      return;
    }
    const backBtn = e.target?.closest?.("[data-guide-back]");
    if (backBtn) {
      if (guideStepNow() === "field" && asksRank(store.guideYear, new Date())) goStep("rank");
      else {
        store.askMode = "home";
        rerender();
      }
      return;
    }
    const regionBtn = e.target?.closest?.("[data-guide-region]");
    if (regionBtn) {
      store.guideRegion = regionBtn.getAttribute("data-guide-region") || "";
      const keep = root.querySelector(".v2-guide-scroll")?.scrollTop || 0;
      rerender();
      const sc = container.querySelector(".v2-guide-scroll");
      if (sc) sc.scrollTop = keep;
      return;
    }
    const mineBtn = e.target?.closest?.("[data-guide-use-mine]");
    if (mineBtn) {
      store.guideExactMode = false;
      store.guideBand = "?";
      goStep("field");
      return;
    }
    const exactGo = e.target?.closest?.("[data-guide-exact-go]");
    if (exactGo) {
      if (readGuideExact() == null) callbacks.onToast?.(store.guideExactScale === "5" ? "5등급제는 1에서 5 사이로 적어 주세요." : "9등급제는 1에서 9 사이로 적어 주세요.");
      else goStep("field");
      return;
    }

    const goHome = e.target?.closest?.("[data-ask-go-home]");
    if (goHome) {
      store.askMode = "home";
      store.askSelectedKey = null;
      store.askMobileDetailOpen = false;
      rerender();
      return;
    }

    const toggleBase = e.target?.closest?.("[data-ask-toggle-base]");
    if (toggleBase) {
      store.askBase = store.askBase === "5" ? "9" : "5";
      rerender();
      return;
    }

    const applyScore = e.target?.closest?.("[data-ask-apply-score]");
    if (applyScore && data?.lampTree) {
      const res = ask(store.askQuery, {
        D: data.lampTree,
        U: data.universities || [],
        s: getAskScoreInput(),
        match: getAskMatchFn(data),
        base: store.askBase,
      });
      if (res.ask.g5 != null) {
        store.manualG5 = res.ask.g5;
        store.manualInput5 = res.ask.g5.toFixed(2);
        store.manualInput9 = to9(res.ask.g5).toFixed(2);
      }
      if (res.ask.pct != null) {
        store.pct = res.ask.pct;
      }
      saveRememberedStateIfEnabled();
      updateScoreStripDom();
      callbacks.onToast?.("내 성적에 넣었습니다.");
      return;
    }

    const showRest = e.target?.closest?.("[data-ask-show-rest]");
    if (showRest) {
      store.askShowRest = true;
      rerender();
      return;
    }

    const switchKind = e.target?.closest?.("[data-ask-switch-kind]");
    if (switchKind) {
      const k = Number(switchKind.getAttribute("data-ask-switch-kind"));
      const cleaned = store.askQuery.replace(/학생부|교과전형|교과|학종|종합전형|종합|정시/g, " ").replace(/\s+/g, " ").trim();
      store.askQuery = `${cleaned} ${KIND_LABELS[k] || "교과"}`.trim();
      store.askShowRest = false;
      store.askSelectedKey = null;
      rerender();
      return;
    }

    const toggleQuals = e.target?.closest?.("[data-ask-toggle-quals]");
    if (toggleQuals) {
      store.askShowQualPanel = !store.askShowQualPanel;
      rerender();
      return;
    }

    const qualChip = e.target?.closest?.("[data-ask-qual]");
    if (qualChip) {
      const q = Number(qualChip.getAttribute("data-ask-qual"));
      if (store.quals.has(q)) store.quals.delete(q);
      else store.quals.add(q);
      rerender();
      return;
    }

    const suggestBtn = e.target?.closest?.("[data-ask-suggest]");
    if (suggestBtn) {
      store.askQuery = suggestBtn.getAttribute("data-ask-suggest") || "";
      store.askMode = "search";
      store.askShowRest = false;
      store.askSelectedKey = null;
      rerender();
      return;
    }

    const detailBtn = e.target?.closest?.("[data-ask-detail]");
    if (detailBtn) {
      const key = detailBtn.getAttribute("data-ask-detail");
      store.askSelectedKey = key;
      store.askMobileDetailOpen = window.innerWidth < 1024;
      rerender();
      return;
    }

    const closeDetail = e.target?.closest?.("[data-ask-close-detail], [data-ask-close-sheet]");
    if (closeDetail) {
      store.askSelectedKey = null;
      store.askMobileDetailOpen = false;
      rerender();
      return;
    }

    const openTree = e.target?.closest?.("[data-ask-open-tree]");
    if (openTree) {
      const dept = openTree.getAttribute("data-ask-open-tree") || "";
      store.dept = dept;
      store.activeTab = "board";
      callbacks.onNavigate?.("lamptree");
      return;
    }

    // Guide controls
    const gBand = e.target?.closest?.("[data-guide-band]");
    if (gBand) {
      store.guideExactMode = false;
      store.guideBand = gBand.getAttribute("data-guide-band") || "?";
      goStep("field");
      return;
    }
    const gExact = e.target?.closest?.("[data-guide-exact-toggle]");
    if (gExact) {
      store.guideExactMode = !store.guideExactMode;
      rerender();
      return;
    }
    const gField = e.target?.closest?.("[data-guide-field]");
    if (gField) {
      store.guideField = gField.getAttribute("data-guide-field") || "모름";
      goStep("answer");
      return;
    }
    const glosBtn = e.target?.closest?.("[data-ask-glos]");
    if (glosBtn) {
      const key = glosBtn.getAttribute("data-ask-glos");
      const entry = GLOSSARY[key];
      const pop = root.querySelector("#v2-guide-glos-pop");
      if (entry && pop) {
        pop.textContent = `${entry.term}: ${entry.plain}`;
        pop.hidden = false;
      }
      return;
    }
    const toAskBtn = e.target?.closest?.("[data-guide-to-ask]");
    if (toAskBtn) {
      const inp = getGuideInput();
      const parts = [];
      if (inp.regions) parts.push(store.guideRegion.split("·")[0]);
      if (inp.field && inp.field !== "모름") parts.push(inp.field);
      const b = BANDS.find((x) => x.id === inp.band);
      const g5Val = inp.g5 ?? (b && b.lo != null ? Math.round(((b.lo + b.hi) / 2) * 100) / 100 : null);
      if (g5Val != null) parts.push(g5Val.toFixed(2));
      if (!asksRank(inp.year, new Date()) && inp.year !== "중3") parts.push("정시");
      store.askQuery = parts.join(" ").trim() || (inp.year === "중3" ? "가천대" : "가천대 2.5");
      store.askBase = "5";
      store.askMode = "search";
      store.askShowRest = false;
      store.askSelectedKey = null;
      rerender();
      return;
    }
    const toRoadBtn = e.target?.closest?.("[data-guide-to-road]");
    if (toRoadBtn) {
      store.roadOpen = null;
      callbacks.onNavigate?.("road");
      return;
    }
    const copyParent = e.target?.closest?.("[data-guide-copy-parent]");
    if (copyParent && data?.lampTree) {
      const g = guide(getGuideInput(), data.lampTree, new Date());
      const txt = buildParentSummaryText(g, data.lampTree);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
      callbacks.onToast?.("부모님께 보낼 글을 복사했습니다.");
      return;
    }
    const printBtn = e.target?.closest?.("[data-guide-print]");
    if (printBtn) {
      const more = root.querySelector("[data-guide-more]");
      if (more) more.open = true;
      window.print();
    }
  });
}
