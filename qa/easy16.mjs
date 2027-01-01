#!/usr/bin/env node
/**
 * EASY.md §3 16항목 + §5 수동 3흐름 + 4개 해상도(2560/1920/1440/390) 헤드리스 크롬 E2E 시험
 * 실행: node qa/easy16.mjs [--screenshots <dir>]
 * - 새 패키지 없음 (Node 내장 http, WebSocket, child_process + 시스템 Chrome CDP)
 * - 16항목 중 하나라도 실패하면 0이 아닌 코드로 종료한다.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const ssIdx = args.indexOf("--screenshots");
const screenshotDir = ssIdx >= 0 && args[ssIdx + 1] ? path.resolve(args[ssIdx + 1]) : null;
if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });

const chromePath = [
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error("FAIL: headless Chrome not found");
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ics": "text/calendar",
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  if (urlPath === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.join(rootDir, rel);
  if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const chrome = spawn(
  chromePath,
  ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", "about:blank"],
  { stdio: ["ignore", "pipe", "pipe"] }
);

const results = [];
const consoleErrors = [];
let ws = null;

function record(id, name, ok, detail = "") {
  results.push({ id, name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${id}] ${name}${detail ? ` — ${detail}` : ""}`);
}

try {
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome DevTools timeout")), 20000);
    chrome.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
  });

  const listUrl = wsUrl.replace("ws://", "http://").split("/devtools/")[0] + "/json/list";
  const targets = await (await fetch(listUrl)).json();
  const pageTarget = targets.find((t) => t.type === "page");
  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));

  let msgId = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      consoleErrors.push(
        "EXCEPTION: " +
          (msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || "unknown")
      );
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
      consoleErrors.push("CONSOLE.ERROR: " + (msg.params.args || []).map((a) => a.value || a.description).join(" "));
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const cur = ++msgId;
      pending.set(cur, { resolve, reject });
      ws.send(JSON.stringify({ id: cur, method, params }));
    });

  const evalJs = async (expression) => {
    const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(
        "Eval error: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text)
      );
    }
    return res.result?.value;
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});

  // Override clipboard writeText in page so copy buttons work deterministically in headless mode
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.__copiedList = [];
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: (t) => {
              window.__copiedList.push(String(t));
              return Promise.resolve();
            }
          }
        });
      } catch {}
    `,
  });

  async function setVp(w, h, mobile = false) {
    await send("Emulation.setDeviceMetricsOverride", {
      width: w,
      height: h,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
    await sleep(80);
  }

  async function waitForSelector(sel, maxTries = 80) {
    for (let i = 0; i < maxTries; i++) {
      const ok = await evalJs(`Boolean(document.querySelector(${JSON.stringify(sel)}))`);
      if (ok) return true;
      await sleep(80);
    }
    return false;
  }

  async function gotoUrl(urlPath, waitSel) {
    await send("Page.navigate", { url: `${baseUrl}${urlPath}` });
    await sleep(150);
    const ok = await waitForSelector(waitSel, 100);
    await sleep(220);
    return ok;
  }

  async function saveShot(name) {
    if (!screenshotDir) return;
    const res = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(screenshotDir, `${name}.png`), Buffer.from(res.data, "base64"));
  }

  // =========================================================================
  // 0. 첫 화면(#ask) + 5메뉴 확인 + 수동 흐름 (a) "잘 모르겠어요" 모름 그대로
  // =========================================================================
  await setVp(1440, 900, false);
  await gotoUrl("/", "#v2-ask-q");

  const homeInfo = await evalJs(`({
    hash: location.hash,
    navs: [...document.querySelectorAll('.v2-nav .v2-nav-btn')].map((b) => b.textContent.trim()),
    mtabs: [...document.querySelectorAll('#v2-mobile-tabbar .v2-mtab-btn')].map((b) => b.textContent.trim()),
    moreItems: [...document.querySelectorAll('#v2-more-menu .v2-more-item')].map((b) => b.textContent.trim()),
    placeholder: document.querySelector('#v2-ask-q')?.placeholder || '',
    hasGo: Boolean(document.querySelector('#v2-ask-go')),
    hasStart: Boolean(document.querySelector('#v2-ask-guide-start')),
    cardCount: document.querySelectorAll('.v2-ask-card').length,
  })`);
  record(
    "M0",
    "빈 주소 첫 화면(#ask) + 5메뉴 + 더 보기 3항목",
    homeInfo.placeholder === "가천대 2.5" &&
      homeInfo.hasGo &&
      homeInfo.hasStart &&
      homeInfo.cardCount === 2 &&
      homeInfo.navs.join(",") === "물어보기,내 성적,대학 찾기,테크트리,상담 요약" &&
      homeInfo.mtabs.join(",") === "물어보기,내 성적,대학 찾기,테크트리,상담 요약" &&
      homeInfo.moreItems.join(",") === "학생부 달력,쉬운 용어,자료 출처",
    JSON.stringify(homeInfo)
  );
  await saveShot("ask_home_1440");

  // 수동 흐름 (a) + 항목 13 (전략 참고 규칙) + 쉬운 용어 점선 밑줄 팝업
  const yearNames = await evalJs(`[...document.querySelectorAll('[data-start-year] strong')].map((b) => b.textContent.trim()).join()`);
  record("START", "첫 질문은 예비 고1, 고1, 고2, 고3, 졸업생 (초등, 중학생 없음)", yearNames === "예비 고1,고1,고2,고3,졸업생", yearNames);
  for (const q of ['[data-start-year="고1"]', '[data-guide-band="?"]', '[data-guide-field="모름"]']) {
    await evalJs(`document.querySelector('${q}')?.click()`);
    await sleep(120);
  }
  await sleep(220);
  await saveShot("ask_guide_1440");
  const guideCheck = await evalJs(`(() => {
    const cards = document.querySelectorAll('.v2-guide-ans-card').length;
    const hasDiagram = Boolean(document.querySelector('.v2-report-diagram'));
    const todoCount = document.querySelectorAll('.v2-guide-todo-list li').length;
    const glosBtn = document.querySelector('[data-ask-glos]');
    if (glosBtn) glosBtn.click();
    const glosPopOpen = Boolean(document.querySelector('#v2-guide-glos-pop') && !document.querySelector('#v2-guide-glos-pop').hidden);
    const strat = document.querySelector('[data-guide-strategy]');
    if (strat) strat.open = true;
    const stratCards = document.querySelectorAll('.v2-guide-strat-card').length;
    const copyBtn = document.querySelector('[data-guide-copy-parent]');
    if (copyBtn) copyBtn.click();
    return {
      cards,
      hasDiagram,
      todoCount,
      glosPopOpen,
      stratCards,
      copiedParent: (window.__copiedList || []).slice(-1)[0]?.includes('[입시코치 정리]') || false,
    };
  })()`);
  record(
    "FLOW-A",
    "잘 모르겠어요 — 고1, 등수와 끌리는 쪽 모름이면 할 일 하나, 그다음 둘, 성적표 그림·점선 용어 팝업·부모님 글 복사",
    guideCheck.cards === 3 && guideCheck.hasDiagram && guideCheck.todoCount === 2 && guideCheck.glosPopOpen && guideCheck.copiedParent,
    JSON.stringify(guideCheck)
  );
  record(
    "ITEM-13",
    "13. 입시 전략 참고 규칙(data/strategy-rules.json) 접힌 칸",
    guideCheck.stratCards >= 4,
    `규칙 카드 ${guideCheck.stratCards}개`
  );

  // =========================================================================
  // 수동 흐름 (b): "가천대 2.5" 검색 + 항목 1, 2, 4, 5, 15 검증
  // =========================================================================
  await evalJs(`document.querySelector('[data-ask-go-home]')?.click()`);
  await sleep(150);
  await evalJs(`(() => {
    const inp = document.querySelector('#v2-ask-q');
    inp.value = '가천대 2.5';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#v2-ask-go').click();
  })()`);
  await sleep(300);

  const gachonCheck = await evalJs(`(() => {
    const headline = document.querySelector('#v2-ask-headline')?.textContent.trim() || '';
    const assumed = document.querySelector('.v2-ask-assumed')?.textContent.trim() || '';
    const bodyTxt = document.querySelector('.v2-ask-left')?.innerText || '';
    const rowCount = document.querySelectorAll('.v2-ask-tr').length;
    const moreBtn = document.querySelector('[data-ask-show-rest]')?.textContent.trim() || '';
    const qualBtn = document.querySelector('[data-ask-toggle-quals]')?.textContent.trim() || '';
    return { headline, assumed, rowCount, moreBtn, qualBtn, hasNodata: bodyTxt.includes('교과·정시는 합격선 자료가 없거나 뽑지 않습니다') };
  })()`);
  record(
    "FLOW-B",
    '가천대 2.5 한 줄 검색 (47곳 중 5곳 · 5등급제 2.50/4.11 · 10줄+37곳 더 보기 · 자격 12줄)',
    gachonCheck.headline.includes("가천대 종합 학과 47곳 중 5곳이 작년 70%선 안쪽입니다") &&
      gachonCheck.assumed.includes("5등급제 2.50(9등급제 약 4.11)로 읽었습니다") &&
      gachonCheck.assumed.includes("9등급제로 바꾸기") &&
      gachonCheck.rowCount === 10 &&
      gachonCheck.moreBtn.includes("37곳 더 보기") &&
      gachonCheck.qualBtn.includes("자격 전형 12줄 보기") &&
      gachonCheck.hasNodata,
    JSON.stringify(gachonCheck)
  );

  // 자세히 클릭 → 옆 상세 패널 + 입학처 바로가기(항목 15) + 상담에 담기
  await evalJs(`document.querySelector('[data-ask-detail]')?.click()`);
  await sleep(350);
  await saveShot("ask_gachon_1440");

  const askDetailCheck = await evalJs(`(() => {
    const right = document.querySelector('#v2-ask-right');
    const portal = right?.querySelector('a[href^="https://"]');
    const openBtn = right?.querySelector('[data-ask-open-tree]');
    return {
      open: Boolean(right),
      portalText: portal?.textContent.trim() || '',
      portalHref: portal?.href || '',
      hasOpenTree: Boolean(openBtn),
    };
  })()`);
  record(
    "ITEM-15",
    "15. 대학 입학처 바로가기 링크",
    askDetailCheck.open && askDetailCheck.portalHref.startsWith("https://") && askDetailCheck.portalText.includes("입학처"),
    JSON.stringify(askDetailCheck)
  );

  // 항목 4: 자격 전형 12줄 보기 클릭 → 개별 자격 칩 표시 및 토글
  await evalJs(`document.querySelector('[data-ask-toggle-quals]')?.click()`);
  await sleep(200);
  const qualToggleCheck = await evalJs(`(() => {
    const chips = [...document.querySelectorAll('[data-ask-qual]')].map((b) => b.textContent.trim());
    const first = document.querySelector('[data-ask-qual]');
    if (first) first.click();
    return { chipsCount: chips.length, chips };
  })()`);
  await sleep(200);
  const qualAfter = await evalJs(`document.querySelector('[data-ask-qual].is-active')?.textContent.trim() || ''`);
  // Turn qual back off
  await evalJs(`document.querySelector('[data-ask-qual].is-active')?.click()`);
  await sleep(150);
  record(
    "ITEM-4",
    "4. 자격 제한 전형(농어촌·지역인재·기회균형 등) 숨김·열기 토글",
    qualToggleCheck.chipsCount >= 1 && Boolean(qualAfter),
    `칩=${qualToggleCheck.chips.join(", ")}, 켠 칩=${qualAfter}`
  );

  // 항목 2: 과목 검색/추천 & 대학·학과 약어(설대 컴공 등)
  await evalJs(`(() => {
    const inp = document.querySelector('#v2-ask-q');
    inp.value = '설대 컴공';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#v2-ask-go').click();
  })()`);
  await sleep(250);
  const aliasCheck = await evalJs(`({
    headline: document.querySelector('#v2-ask-headline')?.textContent.trim() || '',
    tableText: document.querySelector('.v2-ask-table')?.innerText || '',
  })`);
  record(
    "ITEM-2",
    "2. 대학·학과 줄임말·오타 검색 (설대 컴공 → 서울대 컴퓨터공학부)",
    aliasCheck.headline.includes("1곳") && aliasCheck.tableText.includes("컴퓨터공학부"),
    `${aliasCheck.headline} | ${aliasCheck.tableText.replace(/\s+/g, " ").slice(0, 60)}`
  );

  // 항목 1 + 항목 5 + 항목 8 + 항목 9 + 항목 10 in #find
  await evalJs(`location.hash = '#find'`);
  await waitForSelector("#v2-find-q");
  await sleep(300);

  // 항목 1: 대학 찾기 한 줄 입력("가천대 2.5") → 자동 해석 + 내 성적으로 넣기
  await evalJs(`(() => {
    const inp = document.querySelector('#v2-find-q');
    inp.value = '가천대 2.5';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(300);
  const findParsed = await evalJs(`(() => {
    const bar = document.querySelector('.v2-find-parsed');
    const txt = bar?.innerText || '';
    const applyBtn = bar?.querySelector('[data-v2-find-apply-score]');
    if (applyBtn) applyBtn.click();
    return { hasBar: Boolean(bar), txt };
  })()`);
  await sleep(250);
  record(
    "ITEM-1",
    "1. 한 줄 검색 (대학+학과+등급 동시 인식 및 성적 반영)",
    findParsed.hasBar && findParsed.txt.includes("2.50"),
    findParsed.txt.replace(/\s+/g, " ").slice(0, 80)
  );

  // 항목 10: 더 거르기 고급 필터 열기 + 연도/계열/상태/전형세부이름 필터 조작
  await evalJs(`document.querySelector('[data-v2-find-adv-toggle]')?.click()`);
  await sleep(200);
  const advCheck = await evalJs(`(() => {
    const panel = document.querySelector('#v2-find-adv-panel');
    const open = Boolean(panel && !panel.hidden);
    const hasYear = Boolean(panel?.querySelector('[data-v2-find-year="2025"]'));
    const hasField = Boolean(panel?.querySelector('[data-v2-find-field="이과"]'));
    const hasStatus = Boolean(panel?.querySelector('[data-v2-find-status="on"]'));
    const hasTrackSub = Boolean(panel?.querySelector('[data-v2-find-tracksub]'));
    panel?.querySelector('[data-v2-find-field="이과"]')?.click();
    return { open, hasYear, hasField, hasStatus, hasTrackSub };
  })()`);
  await sleep(200);
  await evalJs(`document.querySelector('[data-v2-find-adv-reset]')?.click()`);
  await sleep(200);
  record(
    "ITEM-10",
    "10. 더 거르기 (연도·세부전형·계열·상태·정시 군 고급 필터)",
    advCheck.open && advCheck.hasYear && advCheck.hasField && advCheck.hasStatus && advCheck.hasTrackSub,
    JSON.stringify(advCheck)
  );

  // 항목 5: 입결 없는 2027 학과 / 입결 없는 대학 안내
  const noDataSampleName = await evalJs(`(async () => {
    const u = await (await fetch('./data/universities.json')).json();
    const hit = (u.universities || u).find((x) => !x.hasSusiData && !x.hasJeongsiData);
    return hit ? hit.name : '';
  })()`);
  if (noDataSampleName) {
    await evalJs(`(() => {
      const inp = document.querySelector('#v2-find-q');
      inp.value = ${JSON.stringify(noDataSampleName)};
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(300);
  }
  const extraCheck2 = await evalJs(`document.querySelector('#v2-find-extra')?.innerText || ''`);
  record(
    "ITEM-5",
    "5. 입결 없는 2027 학과·입결 미수록 대학 안내",
    extraCheck2.includes("미수록") || extraCheck2.includes("입결 자료가 없는 대학"),
    `미수록(${noDataSampleName})=${extraCheck2.replace(/\s+/g, " ").slice(0, 60)}`
  );

  // 가천대는 종합 전형이므로 종합 탭으로 전환 후 행 선택 → 항목 8, 9, 상담 담기 2건
  await evalJs(`(() => {
    document.querySelector('[data-v2-find-kind="jonghap"]')?.click();
  })()`);
  await sleep(200);
  await evalJs(`(() => {
    const inp = document.querySelector('#v2-find-q');
    inp.value = '가천대';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(300);
  await evalJs(`document.querySelector('#v2-find-tbody .v2-find-row')?.click()`);
  await sleep(350);

  const findDetailActions = await evalJs(`(() => {
    const beforeLen = (window.__copiedList || []).length;
    document.querySelector('[data-v2-detail-copy-consult]')?.click();
    document.querySelector('[data-v2-detail-copy-link]')?.click();
    const aiBtn = document.querySelector('[data-v2-detail-ai-copy]');
    if (aiBtn) {
      const fold = aiBtn.closest('details');
      if (fold) fold.open = true;
      aiBtn.click();
    }
    document.querySelector('[data-v2-detail-json-copy]')?.click();
    const addBtn = document.querySelector('[data-v2-find-consult]');
    if (addBtn && !addBtn.classList.contains('is-active')) addBtn.click();
    const copied = (window.__copiedList || []).slice(beforeLen);
    return {
      copiedCount: copied.length,
      hasConsultTxt: copied.some((x) => x.includes('가천대')),
      hasDirectLink: copied.some((x) => x.includes('#find?')),
      hasAiPrompt: copied.some((x) => x.length > 80),
      hasJson: copied.some((x) => x.trim().startsWith('{')),
    };
  })()`);
  await evalJs(`document.querySelectorAll('#v2-find-tbody .v2-find-row')[1]?.click()`);
  await sleep(250);
  await evalJs(`(() => {
    const addBtn = document.querySelector('[data-v2-find-consult]');
    if (addBtn && !addBtn.classList.contains('is-active')) addBtn.click();
  })()`);
  await sleep(150);

  record(
    "ITEM-9",
    "9. 학과 상세 상담 글 복사 + 바로 가는 주소(#find?u=...&d=...)",
    findDetailActions.hasConsultTxt && findDetailActions.hasDirectLink,
    JSON.stringify(findDetailActions)
  );
  record(
    "ITEM-8",
    "8. AI에 붙일 글 복사 + JSON 복사 (대학 찾기 상세)",
    findDetailActions.hasAiPrompt && findDetailActions.hasJson,
    `copied=${findDetailActions.copiedCount}`
  );

  // =========================================================================
  // 수동 흐름 (c) + 항목 12: 테크트리(#lamptree)
  // =========================================================================
  await evalJs(`location.hash = '#lamptree'`);
  await waitForSelector('[data-lt-mode="choose"]');
  await sleep(300);

  // 항목 12: 올려 보기 (수시 과목별 +1등급 클릭 → 새로 켜지는 대학 수 표시)
  await evalJs(`document.querySelector('[data-lt-toggle-sim]')?.click()`);
  await sleep(200);
  const simCheck = await evalJs(`(() => {
    const body = document.querySelector('.lt-sim-body');
    const chip = body?.querySelector('[data-lt-sim-key="ltSimKor"][data-lt-sim-val="1"]');
    if (chip) chip.click();
    return { open: Boolean(body), clickedChip: Boolean(chip) };
  })()`);
  await sleep(200);
  const simAfter = await evalJs(`document.querySelector('.lt-sim-result')?.innerText || ''`);
  await evalJs(`document.querySelector('[data-lt-toggle-sim]')?.click()`);
  record(
    "ITEM-12",
    "12. 올려 보기 (수시 과목별 · 정시 문항별 시뮬레이터)",
    simCheck.open && simCheck.clickedChip && simAfter.includes("새로 켜지는 대학"),
    simAfter.replace(/\s+/g, " ").slice(0, 100)
  );

  // 수동 흐름 (c): 과목 고르기 탭 → 1학년 1-1 공통국어 2등급, 공통수학 40등/200명, 공통수학 클릭 → 대수/기하 강조 → #my 자동 반영
  await evalJs(`document.querySelector('[data-lt-mode="choose"]')?.click()`);
  await sleep(300);
  const g1Setup = await evalJs(`(() => {
    const terms = [...document.querySelectorAll('[data-lt-term-fold]')].map((b) => b.getAttribute('data-lt-term-fold'));
    const has5Terms = ['1-1', '1-2', '2-1', '2-2', '3-1'].every((t) => terms.includes(t));
    const g1Text = document.querySelector('.lt-term-box--grade1')?.innerText || '';
    const hasG1Badge = g1Text.includes('공통, 이미 정해짐');
    const hasSciNoRank = g1Text.includes('등급 안 나옴');
    const korSel = document.querySelector('[data-lt-g1-term="1-1"][data-lt-g1-name="공통국어"][data-lt-g1-field="g"]');
    if (korSel) {
      korSel.value = '2';
      korSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const mathRank = document.querySelector('[data-lt-g1-term="1-1"][data-lt-g1-name="공통수학"][data-lt-g1-field="rank"]');
    const mathN = document.querySelector('[data-lt-g1-term="1-1"][data-lt-g1-name="공통수학"][data-lt-g1-field="n"]');
    if (mathRank) {
      mathRank.value = '40';
      mathRank.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (mathN) {
      mathN.value = '200';
      mathN.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const mathBtn = document.querySelector('[data-lt-g1-parent="공통수학"]');
    if (mathBtn) mathBtn.click();
    return { has5Terms, terms, hasG1Badge, hasSciNoRank };
  })()`);
  await sleep(250);
  const nextHighlight = await evalJs(`(() => {
    const cards = [...document.querySelectorAll('.lt-choose-card.is-next-highlight')].map((el) => el.innerText);
    const hasDaesu = cards.some((t) => t.includes('대수'));
    const hasGiha = cards.some((t) => t.includes('기하'));
    // Test 고2 button collapses 1-1/1-2
    const g2Btn = document.querySelector('[data-lt-choose-grade="고2"]');
    if (g2Btn) g2Btn.click();
    return { highlightCount: cards.length, hasDaesu, hasGiha };
  })()`);
  await sleep(180);
  const g2Collapsed = await evalJs(`Boolean(document.querySelector('.lt-term-box--grade1.is-collapsed'))`);
  await evalJs(`document.querySelector('[data-lt-choose-grade="고1"]')?.click()`);
  await sleep(150);

  // Switch to #my and verify 공통국어 + 공통수학 are ALREADY present!
  await evalJs(`location.hash = '#my'`);
  await waitForSelector("#v2-my-root");
  await sleep(250);
  await evalJs(`document.querySelector('[data-v2-my-mode="subj"]')?.click()`);
  await sleep(200);
  const mySynced = await evalJs(`(() => {
    const names = [...document.querySelectorAll('[data-v2-my-sub="name"]')].map((el) => el.value);
    const rightTxt = document.querySelector('#v2-my-right')?.innerText || '';
    return {
      hasKor: names.includes('공통국어'),
      hasMath: names.includes('공통수학'),
      names,
      hasAvg: rightTxt.includes('5등급제') && rightTxt.includes('9등급제'),
    };
  })()`);
  record(
    "FLOW-C",
    "1학년 칸(5학기·등급 안 나옴·공통수학→대수/기하 강조·고2 접기·내 성적 자동 반영)",
    g1Setup.has5Terms &&
      g1Setup.hasG1Badge &&
      g1Setup.hasSciNoRank &&
      nextHighlight.hasDaesu &&
      nextHighlight.hasGiha &&
      g2Collapsed &&
      mySynced.hasKor &&
      mySynced.hasMath &&
      mySynced.hasAvg,
    JSON.stringify({ g1Setup, nextHighlight, g2Collapsed, mySynced })
  );

  // =========================================================================
  // 항목 6 (기억하기 기본 OFF/ON + 전체 지우기), 항목 11 (5↔9 환산 + 백분위 막대), 항목 16 (예시 성적)
  // =========================================================================
  const myChecks = await evalJs(`(() => {
    // 1) Item 11: open converter fold, test out-of-range error + valid 5->9 + rulers
    const convFold = document.querySelector('#v2-my-conv-fold');
    if (convFold) convFold.open = true;
    const in5 = document.querySelector('[data-v2-conv="5"]');
    if (in5) {
      in5.value = '7';
      in5.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const errTxt = document.querySelector('.v2-my-conv-err')?.textContent.trim() || '';
    const in5b = document.querySelector('[data-v2-conv="5"]');
    if (in5b) {
      in5b.value = '2.5';
      in5b.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const out9 = document.querySelector('[data-v2-conv="9"]')?.value || '';
    const ruler5Count = document.querySelectorAll('.v2-ruler--5 > span').length;
    const ruler9Count = document.querySelectorAll('.v2-ruler--9 > span').length;

    // 2) Item 6: default remember OFF (button aria-pressed="false" + no localStorage)
    const beforeStorage = localStorage.getItem('ipsi_coach_easy_v1');
    const remBtn = document.querySelector('[data-v2-my-remember]');
    const defaultOff = Boolean(remBtn && remBtn.getAttribute('aria-pressed') === 'false' && beforeStorage === null);
    if (remBtn) remBtn.click();
    const afterOnStorage = localStorage.getItem('ipsi_coach_easy_v1');

    // 3) Item 16: sample fill button
    const sampleBtn = document.querySelector('[data-v2-my-demo]');
    if (sampleBtn) sampleBtn.click();
    return {
      errTxt,
      out9,
      ruler5Count,
      ruler9Count,
      defaultOff,
      savedWhenOn: Boolean(afterOnStorage && afterOnStorage.startsWith('{')),
    };
  })()`);
  await sleep(220);
  const sampleAfter = await evalJs(`({
    btnText: document.querySelector('[data-v2-my-demo]')?.textContent.trim() || '',
    demoPill: document.querySelector('.v2-demo-pill')?.textContent.trim() || '',
  })`);

  // Verify reload restores when remember ON, then clear all wipes storage
  await send("Page.reload", { ignoreCache: true });
  await waitForSelector("#v2-my-root");
  await sleep(250);
  const afterReload = await evalJs(`({
    remembered: document.querySelector('[data-v2-my-remember]')?.getAttribute('aria-pressed') === 'true',
    hasStored: Boolean(localStorage.getItem('ipsi_coach_easy_v1')),
  })`);
  await evalJs(`document.querySelector('[data-v2-my-clear]')?.click()`);
  await sleep(200);
  const afterClear = await evalJs(`({
    storageNull: localStorage.getItem('ipsi_coach_easy_v1') === null,
    remOff: document.querySelector('[data-v2-my-remember]')?.getAttribute('aria-pressed') === 'false',
  })`);

  record(
    "ITEM-11",
    "11. 5↔9등급 환산 + 범위 밖 오류 + 5·9등급 백분위 막대",
    myChecks.errTxt.includes("범위 밖") && Number(myChecks.out9) > 4.0 && myChecks.ruler5Count === 5 && myChecks.ruler9Count === 9,
    JSON.stringify({ errTxt: myChecks.errTxt, out9: myChecks.out9, r5: myChecks.ruler5Count, r9: myChecks.ruler9Count })
  );
  record(
    "ITEM-6",
    "6. 이 컴퓨터에 기억하기 (기본 꺼짐 · 켜면 새로고침 유지 · 전체 지우기)",
    myChecks.defaultOff && myChecks.savedWhenOn && afterReload.remembered && afterReload.hasStored && afterClear.storageNull && afterClear.remOff,
    JSON.stringify({ defaultOff: myChecks.defaultOff, afterReload, afterClear })
  );
  record(
    "ITEM-16",
    "16. 예시 성적 넣기 / 지우기 버튼",
    sampleAfter.btnText === "예시 지우기" && sampleAfter.demoPill.includes("예시"),
    JSON.stringify(sampleAfter)
  );

  // =========================================================================
  // 항목 7 (공유 링크 성적 제외 기본 + 성적 포함 2단 확인 + #share= 복원) & 항목 14 (비교 카드·CSV 복사·인쇄 성적 가리기)
  // =========================================================================
  await evalJs(`document.querySelector('[data-v2-my-demo]')?.click()`);
  await sleep(150);
  await evalJs(`location.hash = '#find'`);
  await waitForSelector("#v2-find-q");
  await sleep(250);
  await evalJs(`document.querySelector('[data-v2-find-kind="jonghap"]')?.click()`);
  await sleep(200);
  await evalJs(`(() => {
    const inp = document.querySelector('#v2-find-q');
    inp.value = '가천대';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(250);
  await evalJs(`document.querySelectorAll('#v2-find-tbody .v2-find-row')[0]?.click()`);
  await sleep(200);
  await evalJs(`(() => { const b = document.querySelector('[data-v2-find-consult]'); if (b && !b.classList.contains('is-active')) b.click(); })()`);
  await sleep(120);
  await evalJs(`document.querySelectorAll('#v2-find-tbody .v2-find-row')[1]?.click()`);
  await sleep(200);
  await evalJs(`(() => { const b = document.querySelector('[data-v2-find-consult]'); if (b && !b.classList.contains('is-active')) b.click(); })()`);
  await sleep(120);

  await evalJs(`location.hash = '#report'`);
  await waitForSelector("#v2-report-root");
  await sleep(250);

  const reportChecks = await evalJs(`(() => {
    const beforeLen = (window.__copiedList || []).length;
    document.querySelector('[data-v2-report-mode="cards"]')?.click();
    const cardsCount = document.querySelectorAll('#v2-report-cards .v2-report-card').length;
    document.querySelector('[data-v2-report-csv-copy]')?.click();
    const fold = document.querySelector('#v2-report-share-fold');
    if (fold) fold.open = true;
    document.querySelector('[data-v2-report-share-copy="safe"]')?.click();
    const cb = document.querySelector('[data-v2-report-share-scores]');
    if (cb) {
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const warnVisible = Boolean(document.querySelector('.v2-report-share-warn'));
    document.querySelector('[data-v2-report-share-copy="with-scores"]')?.click();
    const hideCb = document.querySelector('[data-v2-report-hide-print]');
    if (hideCb) {
      hideCb.checked = true;
      hideCb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const hasHideCls = document.querySelector('#v2-report-root')?.classList.contains('is-hide-scores-print') || false;
    document.querySelector('[data-v2-report-ai-copy]')?.click();
    document.querySelector('[data-v2-report-json-copy]')?.click();

    const copied = (window.__copiedList || []).slice(beforeLen);
    const safeLink = copied.find((x) => x.includes('#share=') && x.includes('keys=') && !x.includes('gpa=')) || '';
    const scoreLink = copied.find((x) => x.includes('#share=') && x.includes('gpa=')) || '';
    const hasCsv = copied.some((x) => x.includes('대학·학과,전형'));
    return {
      cardsCount,
      warnVisible,
      hasHideCls,
      safeLink,
      scoreLink,
      hasCsv,
    };
  })()`);

  const shareHash = reportChecks.safeLink ? "#" + reportChecks.safeLink.split("#")[1] : "";
  let shareRestoreOk = false;
  if (shareHash) {
    await gotoUrl(`/${shareHash}`, "#v2-report-root");
    const restored = await evalJs(`({
      banner: document.querySelector('.v2-report-share-banner')?.textContent.trim() || '',
      rows: document.querySelectorAll('#v2-report-body tbody tr, #v2-report-cards .v2-report-card').length,
    })`);
    shareRestoreOk = restored.banner.includes("공유 링크") && restored.rows >= 2;
  }

  record(
    "ITEM-7",
    "7. 공유 링크 (성적 제외 기본 · 성적 포함 2단 확인 · 링크 열기 복원)",
    Boolean(reportChecks.safeLink) && Boolean(reportChecks.scoreLink) && reportChecks.warnVisible && shareRestoreOk,
    `safe=${Boolean(reportChecks.safeLink)}, score=${Boolean(reportChecks.scoreLink)}, warn=${reportChecks.warnVisible}, restore=${shareRestoreOk}`
  );
  record(
    "ITEM-14",
    "14. 비교 카드 보기 · 비교 CSV 복사 · 인쇄할 때 성적 가리기",
    reportChecks.cardsCount >= 2 && reportChecks.hasCsv && reportChecks.hasHideCls,
    JSON.stringify({ cards: reportChecks.cardsCount, csv: reportChecks.hasCsv, hidePrint: reportChecks.hasHideCls })
  );

  // =========================================================================
  // 항목 3: 쉬운 용어 전역 검색 모달 + 길잡이 점선 용어 확인
  // =========================================================================
  await evalJs(`document.querySelector('[data-v2-open-glossary]')?.click()`);
  await sleep(180);
  const glossaryModalCheck = await evalJs(`(() => {
    const m = document.getElementById('glossary-modal');
    const isOpen = Boolean(m && !m.hidden);
    const inp = document.getElementById('glossary-search');
    if (inp) {
      inp.value = '70%';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const items = document.querySelectorAll('#glossary-list .glossary-item, #glossary-list article, #glossary-list li').length;
    const text = document.getElementById('glossary-list')?.innerText || '';
    document.getElementById('close-glossary-btn')?.click();
    return { open: isOpen, items, has70: text.includes('70%') };
  })()`);
  record(
    "ITEM-3",
    "3. 쉬운 용어 풀이 (더 보기 모달 검색 + 길잡이 점선 밑줄)",
    glossaryModalCheck.open && glossaryModalCheck.has70 && guideCheck.glosPopOpen,
    JSON.stringify(glossaryModalCheck)
  );

  // =========================================================================
  // 4개 해상도 레이아웃 · 폰트 · 명암비 · 터치높이 · 인라인 style · 금칙어 검사
  // =========================================================================
  const auditScript = `(() => {
    function parseRgb(str) {
      const m = String(str || '').match(/rgba?\\((\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?),\\s*(\\d+(?:\\.\\d+)?)(?:,\\s*(\\d+(?:\\.\\d+)?))?\\)/);
      if (!m) return [0, 0, 0, 0];
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    }
    function blend(fg, bg) {
      const a = fg[3];
      return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
    }
    function effectiveBg(el) {
      const layers = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] >= 0.999) break;
        cur = cur.parentElement;
      }
      layers.push([21, 19, 16, 1]);
      let c = layers[layers.length - 1];
      for (let i = layers.length - 2; i >= 0; i--) c = blend(layers[i], c);
      return c;
    }
    function lum([r, g, b]) {
      const s = [r, g, b].map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
    }
    function contrast(c1, c2) {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function isVis(el) {
      if (!el || el.closest('[hidden]') || el.closest('.sr-only')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      if (cs.position === 'absolute' && (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.width === '1px')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    }
    const smallFonts = [];
    const lowContrast = [];
    const smallTaps = [];
    const inlineStyles = [...document.querySelectorAll('[style]')].filter((el) => !el.closest('[hidden]')).map((el) => ({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 40), style: el.getAttribute('style') }));
    for (const el of document.querySelectorAll('body *')) {
      if (!isVis(el)) continue;
      const cs = getComputedStyle(el);
      const tag = el.tagName;
      const directText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
      const isCtrl = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON';
      if (directText || isCtrl) {
        const fsPx = parseFloat(cs.fontSize);
        if (fsPx < 14.95) {
          smallFonts.push({ tag, cls: (el.className || '').toString().slice(0, 50), fs: Number(fsPx.toFixed(1)), txt: (el.textContent || el.value || '').trim().slice(0, 25) });
        }
        const fgRaw = parseRgb(cs.color);
        const bg = effectiveBg(el);
        const fg = fgRaw[3] < 1 ? blend(fgRaw, bg) : fgRaw;
        const cr = contrast(fg, bg);
        if (cr < 4.49) {
          lowContrast.push({ tag, cls: (el.className || '').toString().slice(0, 50), cr: Number(cr.toFixed(2)), fg: cs.color, bg: bg.slice(0, 3).map(Math.round).join(','), txt: (el.textContent || el.value || '').trim().slice(0, 25) });
        }
      }
      if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || tag === 'SUMMARY' || (tag === 'INPUT' && el.type !== 'hidden' && el.type !== 'checkbox' && el.type !== 'radio')) {
        const r = el.getBoundingClientRect();
        if (r.height < 39.5) {
          smallTaps.push({ tag, cls: (el.className || '').toString().slice(0, 50), h: Number(r.height.toFixed(1)), txt: (el.textContent || el.placeholder || '').trim().slice(0, 25) });
        }
      }
    }
    const plain = (document.body.innerText || '').replace(/확률과\\s*통계/g, '');
    const forbidden = ['합격 가능', '안정', '적정', '소신', '상향', '하향', '확률'].filter((w) => plain.includes(w));
    return {
      scrollX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      scrollY: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
      smallFontsCount: smallFonts.length,
      smallFonts: smallFonts.slice(0, 8),
      lowContrastCount: lowContrast.length,
      lowContrast: lowContrast.slice(0, 8),
      smallTapsCount: smallTaps.length,
      smallTaps: smallTaps.slice(0, 8),
      inlineStyleCount: inlineStyles.length,
      inlineStyles: inlineStyles.slice(0, 6),
      forbidden,
    };
  })()`;

  const viewports = [
    { name: "2560x1440", w: 2560, h: 1440, mobile: false },
    { name: "1920x1080", w: 1920, h: 1080, mobile: false },
    { name: "1440x900", w: 1440, h: 900, mobile: false },
    { name: "390x844", w: 390, h: 844, mobile: true },
  ];

  const layoutIssues = [];
  for (const vp of viewports) {
    await setVp(vp.w, vp.h, vp.mobile);
    const routes = ["#ask", "#my", "#find", "#lamptree", "#report"];
    for (const r of routes) {
      await evalJs(`location.hash = ${JSON.stringify(r)}`);
      await sleep(280);

      // Capture 390 screenshots of #ask states
      if (vp.name === "390x844" && r === "#ask") {
        await evalJs(`document.querySelector('[data-ask-go-home]')?.click()`);
        await sleep(180);
        await saveShot("ask_home_390");
      }

      const a = await evalJs(auditScript);
      const desktopScrollFail = !vp.mobile && a.scrollY > 2;
      if (
        a.scrollX > 1 ||
        desktopScrollFail ||
        a.smallFontsCount > 0 ||
        a.lowContrastCount > 0 ||
        a.smallTapsCount > 0 ||
        a.inlineStyleCount > 0 ||
        a.forbidden.length > 0
      ) {
        layoutIssues.push({ vp: vp.name, route: r, ...a });
      }

      // Also check #ask search + guide states at 1440 and 390
      if ((vp.name === "1440x900" || vp.name === "390x844") && r === "#ask") {
        await evalJs(`(() => {
          const inp = document.querySelector('#v2-ask-q');
          if (inp) { inp.value = '가천대 2.5'; inp.dispatchEvent(new Event('input', { bubbles: true })); }
          document.querySelector('#v2-ask-go')?.click();
        })()`);
        await sleep(260);
        if (vp.name === "390x844") await saveShot("ask_gachon_390");
        const aSearch = await evalJs(auditScript);
        const sFail = !vp.mobile && aSearch.scrollY > 2;
        if (aSearch.scrollX > 1 || sFail || aSearch.smallFontsCount > 0 || aSearch.lowContrastCount > 0 || aSearch.smallTapsCount > 0 || aSearch.inlineStyleCount > 0 || aSearch.forbidden.length > 0) {
          layoutIssues.push({ vp: vp.name, route: "#ask:search", ...aSearch });
        }

        await evalJs(`document.querySelector('[data-ask-start-guide]')?.click()`);
        await sleep(120);
        for (const q of ['[data-start-year="고1"]', '[data-guide-band="3"]', '[data-guide-field="공학"]']) {
          await evalJs(`document.querySelector('${q}')?.click()`);
          await sleep(120);
        }
        await sleep(260);
        if (vp.name === "390x844") await saveShot("ask_guide_390");
        const aGuide = await evalJs(auditScript);
        const gFail = !vp.mobile && aGuide.scrollY > 2;
        if (aGuide.scrollX > 1 || gFail || aGuide.smallFontsCount > 0 || aGuide.lowContrastCount > 0 || aGuide.smallTapsCount > 0 || aGuide.inlineStyleCount > 0 || aGuide.forbidden.length > 0) {
          layoutIssues.push({ vp: vp.name, route: "#ask:guide", ...aGuide });
        }
      }
    }
  }

  record(
    "LAYOUT-ALL",
    "4개 해상도(2560/1920/1440/390) 가로밀림0 · 데스크톱 스크롤0 · 글자15+ · 명암비4.5+ · 높이40+ · 인라인0 · 금칙어0",
    layoutIssues.length === 0,
    layoutIssues.length === 0 ? "모두 0건" : JSON.stringify(layoutIssues.slice(0, 4))
  );
  if (layoutIssues.length > 0) {
    console.log("LAYOUT_ISSUES_DETAIL:", JSON.stringify(layoutIssues, null, 2));
  }

  record("CONSOLE", "콘솔 오류 0건", consoleErrors.length === 0, consoleErrors.join(" | "));
} finally {
  if (ws) {
    try {
      ws.close();
    } catch {}
  }
  chrome.kill("SIGKILL");
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n=== SUMMARY: ${results.length - failed.length}/${results.length} PASS ===`);
if (failed.length > 0) {
  process.exit(1);
}
