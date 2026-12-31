/**
 * 내 성적 (#my) — APP100.md §3A + LAYOUT2.md (60% 입력 / 40% 결과 · 내부 스크롤)
 * - 모든 계산은 js/core/myScore.js, js/core/lampTree.js, js/core/lampProcess.js 에만 의존한다.
 * - 과목별 성적은 판단 순서 탭(store.proc.finRows / midRows)과 같은 자료를 공유한다.
 * - 저장하지 않고 주소에도 넣지 않는다. 이름·학교 칸 없음. 인라인 style 0개.
 */

import { to5, to9 } from "../core/lampTree.js";
import { gradeOf } from "../core/lampProcess.js";
import { gradeOfRow, englishUp } from "../core/myScore.js";
import {
  store,
  ensureStoreInitialized,
  getAllFinalSubjectRows,
  getScoreSourceInfo,
  getValidSnFromStore,
  resetAllScoresAndPlans,
} from "../core/lampStore.js";
import { renderV2FooterStrip, updateScoreStripDom } from "./v2Shell.js";
import { escapeHtml } from "../icons.js";

const TERMS = ["1-1", "1-2", "2-1", "2-2", "3-1"];
const MOCK_FIELDS = [
  { key: "kor", label: "국어" },
  { key: "math", label: "수학" },
  { key: "eng", label: "영어" },
  { key: "soc", label: "통합사회" },
  { key: "sci", label: "통합과학" },
  { key: "hist", label: "한국사 (선택)" },
];

function getRowsList(term, examType) {
  const map = examType === "mid" ? store.proc.midRows : store.proc.finRows;
  if (!map[term]) map[term] = [];
  return map[term];
}

function renderAvgInputPane(info) {
  return `
    <div class="v2-my-card">
      <h2 class="v2-card-title">내신 평균 직접 넣기</h2>
      <p class="v2-card-sub">5등급제나 9등급제 어느 쪽을 넣어도 다른 쪽이 바로 환산됩니다(대진대 2028 환산표 어림).</p>
      ${
        info.fromSubjects
          ? `<p class="v2-warn-inline" role="status">과목별 최종 성적(${info.count}과목)이 들어 있어 과목별 평균 5등급제 ${escapeHtml(info.g5.toFixed(2))} (9등급제 약 ${escapeHtml(info.g9.toFixed(2))})이 우선 적용됩니다.</p>`
          : ""
      }
      <div class="v2-dual-input-grid">
        <label class="v2-field">
          <span class="v2-field-label">5등급제 평균 (1.00 ~ 5.00)</span>
          <input
            type="number"
            min="1"
            max="5"
            step="0.01"
            class="v2-input v2-input--lg"
            id="v2-my-g5"
            data-v2-my-avg="g5"
            value="${escapeHtml(store.manualInput5)}"
            placeholder="예: 2.50"
          />
        </label>
        <label class="v2-field">
          <span class="v2-field-label">9등급제 평균 (1.00 ~ 9.00)</span>
          <input
            type="number"
            min="1"
            max="9"
            step="0.01"
            class="v2-input v2-input--lg"
            id="v2-my-g9"
            data-v2-my-avg="g9"
            value="${escapeHtml(store.manualInput9)}"
            placeholder="예: 4.11"
          />
        </label>
      </div>

      <div class="v2-pct-row">
        <label class="v2-field">
          <span class="v2-field-label">정시 백분위 평균 (0 ~ 100 · 선택)</span>
          <input
            type="number"
            min="0"
            max="100"
            step="0.5"
            class="v2-input"
            id="v2-my-pct"
            data-v2-my-pct="true"
            value="${escapeHtml(store.pct != null ? String(store.pct) : "")}"
            placeholder="예: 75"
          />
        </label>
      </div>
    </div>
  `;
}

function renderSubjectInputPane(D) {
  const term = store.myTerm || "1-1";
  const examType = store.myExamType || "fin";
  const rows = getRowsList(term, examType);
  const subjList = D?.subj ? [...D.subj, "한국사"] : ["공통국어", "공통수학", "공통영어", "통합사회", "통합과학", "한국사"];
  const datalistOpts = subjList.map((s) => `<option value="${escapeHtml(s)}"></option>`).join("");

  const termBtns = TERMS.map((t) => {
    const finCnt = (store.proc.finRows[t] || []).length;
    const midCnt = (store.proc.midRows[t] || []).length;
    const badge = finCnt + midCnt > 0 ? ` (${finCnt + midCnt})` : "";
    return `
      <button
        type="button"
        class="lt-chip${term === t ? " is-active" : ""}"
        data-v2-my-term="${t}"
        aria-pressed="${term === t ? "true" : "false"}"
      >${escapeHtml(t)}${escapeHtml(badge)}</button>`;
  }).join("");

  const rowsHtml =
    rows.length > 0
      ? rows
          .map((row, idx) => {
            const parsedRow = {
              name: row.name,
              rank: row.rank !== "" ? Number(row.rank) : null,
              n: row.n !== "" ? Number(row.n) : null,
              g: row.g !== "" && row.g != null ? Number(row.g) : null,
            };
            const rankValid = parsedRow.rank >= 1 && parsedRow.n >= parsedRow.rank;
            const autoG = rankValid ? gradeOf(parsedRow.rank, parsedRow.n) : null;
            const gOpts = [`<option value="">선택</option>`];
            for (let g = 1; g <= 5; g++) {
              gOpts.push(`<option value="${g}"${String(row.g) === String(g) ? " selected" : ""}>${g}등급</option>`);
            }
            const gradeCell =
              examType === "mid"
                ? `<td class="lt-tbl-grade" data-lt-th="등급">${autoG != null ? `${autoG}등급` : "—"}</td>`
                : `<td class="lt-tbl-grade" data-lt-th="등급">${
                    autoG != null
                      ? `${autoG}등급`
                      : `<select class="lt-tbl-select" data-v2-my-sub="g" data-v2-my-idx="${idx}" aria-label="과목 ${idx + 1} 등급">${gOpts.join("")}</select>`
                  }</td>`;

            return `
              <tr data-v2-my-row="${idx}">
                <td>
                  <input
                    type="text"
                    list="v2-my-subj-list"
                    class="lt-tbl-input"
                    data-v2-my-sub="name"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.name || "")}"
                    placeholder="과목명"
                    aria-label="과목 ${idx + 1} 이름"
                  />
                </td>
                <td data-lt-th="석차">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="rank"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.rank ?? "")}"
                    placeholder="석차"
                    aria-label="과목 ${idx + 1} 석차"
                  />
                </td>
                <td data-lt-th="수강자">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="n"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.n ?? "")}"
                    placeholder="수강자 수"
                    aria-label="과목 ${idx + 1} 수강자 수"
                  />
                </td>
                ${gradeCell}
                <td data-lt-th="학점">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    class="lt-tbl-input"
                    data-v2-my-sub="c"
                    data-v2-my-idx="${idx}"
                    value="${escapeHtml(row.c ?? "")}"
                    placeholder="선택"
                    aria-label="과목 ${idx + 1} 학점"
                  />
                </td>
                <td>
                  <button type="button" class="lt-row-del-btn" data-v2-my-sub-del="${idx}" aria-label="과목 줄 삭제">×</button>
                </td>
              </tr>`;
          })
          .join("")
      : `<tr><td colspan="6" class="lt-tbl-empty">아래 '+ 과목 추가'를 눌러 학기 과목 성적을 넣으세요. 판단 순서 탭과 자동 공유됩니다.</td></tr>`;

  return `
    <div class="v2-my-card">
      <div class="v2-my-sub-head">
        <div class="lt-chip-row" role="group" aria-label="학기 선택">${termBtns}</div>
        <div class="lt-kind-group" role="group" aria-label="시험 구분">
          <button type="button" class="lt-seg-btn${examType === "fin" ? " is-active" : ""}" data-v2-my-exam="fin" aria-pressed="${examType === "fin" ? "true" : "false"}">최종 성적</button>
          <button type="button" class="lt-seg-btn${examType === "mid" ? " is-active" : ""}" data-v2-my-exam="mid" aria-pressed="${examType === "mid" ? "true" : "false"}">중간고사</button>
        </div>
        <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-my-sub-add="true">+ 과목 추가</button>
      </div>
      <p class="v2-card-sub">석차와 수강자 수를 넣으면 5등급제 정수 등급이 자동 계산됩니다. 등급만 알면 직접 고르세요(소수 등급 없음).</p>
      <div class="lt-tbl-wrap">
        <table class="lt-proc-table">
          <thead>
            <tr>
              <th scope="col">과목</th>
              <th scope="col">석차</th>
              <th scope="col">수강자 수</th>
              <th scope="col">등급</th>
              <th scope="col">학점</th>
              <th scope="col"><span class="sr-only">삭제</span></th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <datalist id="v2-my-subj-list">${datalistOpts}</datalist>
    </div>
  `;
}

function renderResultPane(info) {
  const allFinRows = getAllFinalSubjectRows();
  const engInfo = englishUp(allFinRows);
  const snComplete = Boolean(getValidSnFromStore());
  const snFilled = ["kor", "math", "eng", "soc", "sci"].filter((k) => store.snInputs[k] !== "").length;

  const avgDisplayHtml =
    info.g5 != null
      ? `
        <div class="v2-big-gpa">
          <span class="v2-big-gpa-5">5등급제 <strong>${escapeHtml(info.g5.toFixed(2))}</strong></span>
          <span class="v2-big-gpa-9">9등급제 약 ${escapeHtml(info.g9.toFixed(2))}</span>
        </div>
        <p class="v2-gpa-meta">
          ${
            info.fromSubjects
              ? `과목별 최종 ${info.count}과목 기준 (${info.weighted ? "학점 가중" : "동일 비중"})${info.bothDiffer ? " · 평균 칸보다 과목별이 우선" : ""}`
              : "평균 직접 입력 기준"
          }
        </p>`
      : `
        <div class="v2-big-gpa is-empty">
          <span class="v2-big-gpa-5">내신 미입력</span>
          <span class="v2-big-gpa-9">왼쪽에 평균이나 과목별 성적을 넣으세요</span>
        </div>`;

  let engCardHtml = "";
  if (engInfo && engInfo.count > 0) {
    engCardHtml = `
      <div class="v2-eng-arrow">
        <span>5등급제 <strong>${escapeHtml(engInfo.now.g5.toFixed(2))}</strong> (9등급제 약 ${escapeHtml(engInfo.now.g9.toFixed(2))})</span>
        <span class="v2-arrow-sym" aria-hidden="true">→</span>
        <span class="v2-eng-after">5등급제 <strong>${escapeHtml(engInfo.then.g5.toFixed(2))}</strong> (9등급제 약 ${escapeHtml(engInfo.then.g9.toFixed(2))})</span>
      </div>
      <p class="v2-card-sub">영어 과목 ${engInfo.count}개를 한 등급씩 올리면 5등급제 평균이 <strong>${escapeHtml(engInfo.gain.toFixed(2))}</strong> 움직입니다(1등급은 그대로).</p>
    `;
  } else {
    engCardHtml = `<p class="v2-card-sub">과목별로 넣기에서 영어 과목 최종 성적을 넣으면 영어 1등급 상승 효과를 계산합니다.</p>`;
  }

  const mockSelects = MOCK_FIELDS.map(({ key, label }) => {
    const val = store.snInputs[key] || "";
    const opts = [`<option value="">${key === "hist" ? "안 넣음" : "미입력"}</option>`];
    for (let g = 1; g <= 9; g++) {
      opts.push(`<option value="${g}"${val === String(g) ? " selected" : ""}>${g}등급</option>`);
    }
    return `
      <label class="lt-csat-field">
        <span class="lt-csat-label">${escapeHtml(label)}</span>
        <select class="lt-csat-select" data-v2-my-sn="${escapeHtml(key)}" aria-label="모의고사 ${escapeHtml(label)} 등급">${opts.join("")}</select>
      </label>`;
  }).join("");

  return `
    <div class="v2-my-card v2-my-card--accent" id="v2-my-summary-card">
      <div class="v2-my-summary-head">
        <h2 class="v2-card-title">내신 평균</h2>
        <div class="v2-my-quick-links">
          <button type="button" class="lt-action-btn" data-nav="lamptree">테크트리 보기</button>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-nav="find">대학 찾기</button>
        </div>
      </div>
      ${avgDisplayHtml}
    </div>

    <div class="v2-my-card" id="v2-my-eng-card">
      <h2 class="v2-card-title">영어를 한 등급씩 올리면</h2>
      ${engCardHtml}
    </div>

    <div class="v2-my-card" id="v2-my-mock-card">
      <div class="v2-my-summary-head">
        <h2 class="v2-card-title">모의고사 등급 (6칸)</h2>
        <span class="v2-card-sub">${snComplete ? "최저 계산 반영 중" : `5과목 입력 시 최저 계산 (${snFilled}/5)`}</span>
      </div>
      <div class="v2-my-mock-grid">${mockSelects}</div>
      ${
        store.avgMode === "subj"
          ? `<label class="v2-field v2-field--mt">
              <span class="v2-field-label">정시 백분위 (0 ~ 100 · 선택)</span>
              <input type="number" min="0" max="100" step="0.5" class="v2-input" data-v2-my-pct="true" value="${escapeHtml(store.pct != null ? String(store.pct) : "")}" placeholder="예: 75" />
            </label>`
          : ""
      }
    </div>
  `;
}

export function renderMyScoreView(data) {
  const D = data?.lampTree;
  if (D) ensureStoreInitialized(D);
  const info = getScoreSourceInfo();
  const hasAny = info.g5 != null || store.pct != null || Object.values(store.snInputs).some(Boolean) || store.myDemo;

  return `
    <section class="v2-view" id="v2-my-root" aria-label="내 성적">
      <h1 class="sr-only">내 성적</h1>
      <div class="lt-ctrl-bar" id="v2-my-ctrl-bar">
        <div class="lt-ctrl-row">
          <div class="lt-kind-group" role="group" aria-label="성적 입력 방식 전환">
            <button type="button" class="lt-seg-btn${store.avgMode === "avg" ? " is-active" : ""}" data-v2-my-mode="avg" aria-pressed="${store.avgMode === "avg" ? "true" : "false"}">평균만 넣기</button>
            <button type="button" class="lt-seg-btn${store.avgMode === "subj" ? " is-active" : ""}" data-v2-my-mode="subj" aria-pressed="${store.avgMode === "subj" ? "true" : "false"}">과목별로 넣기</button>
          </div>
          ${
            store.myDemo
              ? `<span class="v2-demo-pill" role="status">지어낸 예시입니다</span>`
              : ""
          }
          <div class="lt-ctrl-btns">
            <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-my-demo="true">예시 넣어 보기</button>
            ${hasAny ? `<button type="button" class="lt-action-btn" data-v2-my-clear="true">모두 지우기</button>` : ""}
          </div>
        </div>
      </div>

      <div class="v2-my-workspace">
        <div class="lt-pane v2-my-left" id="v2-my-left">
          ${store.avgMode === "subj" ? renderSubjectInputPane(D) : renderAvgInputPane(info)}
        </div>
        <div class="lt-pane v2-my-right" id="v2-my-right">
          ${renderResultPane(info)}
        </div>
      </div>

      ${renderV2FooterStrip("입력값은 메모리에만 남고 저장되지 않습니다.")}
    </section>
  `;
}

export function mountMyScoreView(container, data) {
  const root = container.querySelector("#v2-my-root");
  if (!root) return;
  const D = data?.lampTree;

  const syncCtrlButtons = (info) => {
    const hasAny = info.g5 != null || store.pct != null || Object.values(store.snInputs).some(Boolean) || store.myDemo;
    const ctrlBar = root.querySelector("#v2-my-ctrl-bar");
    if (!ctrlBar) return;
    const clearBtn = ctrlBar.querySelector("[data-v2-my-clear]");
    if (!hasAny && clearBtn) clearBtn.remove();
    else if (hasAny && !clearBtn) {
      const btns = ctrlBar.querySelector(".lt-ctrl-btns");
      if (btns) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "lt-action-btn";
        b.setAttribute("data-v2-my-clear", "true");
        b.textContent = "모두 지우기";
        btns.appendChild(b);
      }
    }
    const existingDemo = ctrlBar.querySelector(".v2-demo-pill");
    if (store.myDemo && !existingDemo) {
      const sp = document.createElement("span");
      sp.className = "v2-demo-pill";
      sp.setAttribute("role", "status");
      sp.textContent = "지어낸 예시입니다";
      ctrlBar.querySelector(".lt-ctrl-row")?.insertBefore(sp, ctrlBar.querySelector(".lt-ctrl-btns"));
    } else if (!store.myDemo && existingDemo) {
      existingDemo.remove();
    }
  };

  const rerenderAll = () => {
    const info = getScoreSourceInfo();
    const left = root.querySelector("#v2-my-left");
    const right = root.querySelector("#v2-my-right");
    if (left) left.innerHTML = store.avgMode === "subj" ? renderSubjectInputPane(D) : renderAvgInputPane(info);
    if (right) right.innerHTML = renderResultPane(info);
    root.querySelectorAll("[data-v2-my-mode]").forEach((b) => {
      const act = b.getAttribute("data-v2-my-mode") === store.avgMode;
      b.classList.toggle("is-active", act);
      b.setAttribute("aria-pressed", act ? "true" : "false");
    });
    syncCtrlButtons(info);
    updateScoreStripDom();
  };

  const refreshRightOnly = () => {
    const info = getScoreSourceInfo();
    const right = root.querySelector("#v2-my-right");
    if (right) right.innerHTML = renderResultPane(info);
    syncCtrlButtons(info);
    updateScoreStripDom();
  };

  root.addEventListener("input", (e) => {
    const avgEl = e.target?.closest?.("[data-v2-my-avg]");
    if (avgEl) {
      const which = avgEl.getAttribute("data-v2-my-avg");
      const raw = avgEl.value.trim();
      if (raw === "") {
        store.manualG5 = null;
        store.manualInput5 = "";
        store.manualInput9 = "";
        const other = root.querySelector(which === "g5" ? "#v2-my-g9" : "#v2-my-g5");
        if (other) other.value = "";
      } else {
        const num = Number(raw);
        if (which === "g5" && Number.isFinite(num) && num >= 1 && num <= 5) {
          store.manualG5 = +num.toFixed(2);
          store.manualInput5 = raw;
          store.manualInput9 = to9(store.manualG5).toFixed(2);
          const other = root.querySelector("#v2-my-g9");
          if (other) other.value = store.manualInput9;
        } else if (which === "g9" && Number.isFinite(num) && num >= 1 && num <= 9) {
          store.manualG5 = to5(num);
          store.manualInput9 = raw;
          store.manualInput5 = store.manualG5.toFixed(2);
          const other = root.querySelector("#v2-my-g5");
          if (other) other.value = store.manualInput5;
        }
      }
      refreshRightOnly();
      return;
    }

    const pctEl = e.target?.closest?.("[data-v2-my-pct]");
    if (pctEl) {
      const raw = pctEl.value.trim();
      if (raw === "") store.pct = null;
      else {
        const num = Number(raw);
        if (Number.isFinite(num) && num >= 0 && num <= 100) store.pct = num;
      }
      updateScoreStripDom();
      return;
    }

    const subInp = e.target?.closest?.("[data-v2-my-sub]");
    if (subInp && subInp.tagName === "INPUT") {
      const idx = Number(subInp.getAttribute("data-v2-my-idx"));
      const field = subInp.getAttribute("data-v2-my-sub");
      const list = getRowsList(store.myTerm, store.myExamType);
      if (list[idx]) {
        list[idx][field] = subInp.value;
        const tr = subInp.closest("tr");
        const gCell = tr?.querySelector(".lt-tbl-grade");
        if (gCell && (field === "rank" || field === "n")) {
          const g = gradeOfRow({
            rank: Number(list[idx].rank),
            n: Number(list[idx].n),
          });
          if (g != null) gCell.textContent = `${g}등급`;
        }
        refreshRightOnly();
      }
    }
  });

  root.addEventListener("change", (e) => {
    const subEl = e.target?.closest?.("[data-v2-my-sub]");
    if (subEl) {
      const idx = Number(subEl.getAttribute("data-v2-my-idx"));
      const field = subEl.getAttribute("data-v2-my-sub");
      const list = getRowsList(store.myTerm, store.myExamType);
      if (list[idx]) {
        list[idx][field] = subEl.value;
        rerenderAll();
      }
      return;
    }

    const snEl = e.target?.closest?.("[data-v2-my-sn]");
    if (snEl) {
      store.snInputs[snEl.getAttribute("data-v2-my-sn")] = snEl.value;
      refreshRightOnly();
    }
  });

  root.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("button");
    if (!btn) return;

    if (btn.hasAttribute("data-v2-my-mode")) {
      store.avgMode = btn.getAttribute("data-v2-my-mode") === "subj" ? "subj" : "avg";
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-term")) {
      store.myTerm = btn.getAttribute("data-v2-my-term") || "1-1";
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-exam")) {
      store.myExamType = btn.getAttribute("data-v2-my-exam") === "mid" ? "mid" : "fin";
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-sub-add")) {
      const list = getRowsList(store.myTerm, store.myExamType);
      list.push({ name: "", rank: "", n: "", g: "", c: "" });
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-sub-del")) {
      const idx = Number(btn.getAttribute("data-v2-my-sub-del"));
      const list = getRowsList(store.myTerm, store.myExamType);
      if (Number.isInteger(idx) && idx >= 0) {
        list.splice(idx, 1);
        rerenderAll();
      }
      return;
    }

    if (btn.hasAttribute("data-v2-my-demo")) {
      // mytest.mjs의 지어낸 예시 성적
      store.avgMode = "subj";
      store.myTerm = "1-1";
      store.myExamType = "fin";
      store.proc.finRows["1-1"] = [
        { name: "공통국어", rank: "60", n: "200", g: "", c: "" },
        { name: "공통수학", rank: "70", n: "200", g: "", c: "" },
        { name: "공통영어", rank: "90", n: "200", g: "", c: "" },
        { name: "영어Ⅰ", rank: "", n: "", g: "1", c: "" },
        { name: "한국사", rank: "", n: "", g: "3", c: "" },
      ];
      store.pct = 75;
      store.snInputs = { kor: "3", math: "4", eng: "3", soc: "3", sci: "3", hist: "2" };
      store.myDemo = true;
      rerenderAll();
      return;
    }

    if (btn.hasAttribute("data-v2-my-clear")) {
      resetAllScoresAndPlans();
      rerenderAll();
    }
  });
}
