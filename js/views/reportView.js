/**
 * 상담 요약 (#report) — APP100.md §3C + LAYOUT2.md (전체 폭 표 · 밝은 종이 A4 1장 인쇄 · 글로 복사)
 * - 모든 숫자는 data/lamp-tree.json, js/core/lampTree.js, lampProcess.js, myScore.js 및 nonsul.json 에서만 나온다.
 * - 날짜는 고3(2027) 3월 24일, 6월 3일, 8월 25일, 수능 11월 18일만 쓰고 나머지는 "학교 일정 확인".
 * - 학생 이름·학교·등수는 출력·복사하지 않는다. 인라인 style 0개.
 */

import { to5, to9, lampRow, advice } from "../core/lampTree.js";
import { STEP, card } from "../core/lampProcess.js";
import { gap } from "../core/myScore.js";
import { getKstDateParts } from "../core/calendar.js";
import { getComparisonCsvFilename } from "../core/compare.js";
import { buildShareLink, SHARE_PRIVACY_WARNING } from "../core/shareCodec.js";
import { computeAdmissionMetrics, buildExternalAiPrompt } from "../core/aiJudge.js";
import { buildUnivIdMap, resolveLampUnivId } from "./findView.js";
import { buildProcessRec, stepHasData } from "./lampProcessSection.js";
import {
  store,
  ensureStoreInitialized,
  fmtUnivCampus,
  getScoreSourceInfo,
  getEffectiveG5,
  getValidSnFromStore,
  removeConsultByKey,
} from "../core/lampStore.js";
import { renderV2FooterStrip, updateScoreStripDom } from "./v2Shell.js";
import { escapeHtml } from "../icons.js";

function getKstTodayIso() {
  return getKstDateParts(new Date()).isoDate;
}

const OFFICIAL_G3_DATES = {
  "3-1 봄 모의": "2027년 3월 24일",
  "3-1 6월 모의": "2027년 6월 3일",
  "3-2 마지막 모의": "2027년 8월 25일",
  "원서 쓰기": "수능 2027년 11월 18일 (원서 일정은 학교 일정 확인)",
};

function fmt9(v) {
  return Number(v).toFixed(2);
}

function fmtPct(v) {
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function fmtDualCut(v9) {
  if (v9 == null || !Number.isFinite(Number(v9)) || Number(v9) <= 0) return "요강 확인";
  const n = Number(v9);
  return `5등급제 ${to5(n).toFixed(2)} (9등급제 ${fmt9(n)})`;
}

function fmtSigned(d, isPct) {
  if (d == null || !Number.isFinite(d)) return "";
  const abs = isPct ? Math.abs(d).toFixed(1) : Math.abs(d).toFixed(2);
  if (d > 0) return `+${abs}`;
  if (d < 0) return `-${abs}`;
  return isPct ? "0.0" : "0.00";
}

function fmtMinText(r, D) {
  const i = r[8];
  if (i === -3) return "수능 선발";
  if (i === -1) return "최저 없음";
  if (i < 0) return "요강 확인";
  const txt = String(D.min[i]?.[0] || "").trim();
  return txt || "요강 확인";
}

function stepDateText(stepName) {
  return OFFICIAL_G3_DATES[stepName] || "학교 일정 확인";
}

function buildStatusSummaryLine() {
  const info = getScoreSourceInfo();
  const parts = [];
  if (info.g5 != null) {
    parts.push(`내신 5등급제 ${info.g5.toFixed(2)} (9등급제 약 ${info.g9.toFixed(2)})`);
  } else {
    parts.push("내신 미입력");
  }
  const sn = store.snInputs;
  if (sn.kor || sn.math || sn.eng) {
    const m = [];
    if (sn.kor) m.push(`국${sn.kor}`);
    if (sn.math) m.push(`수${sn.math}`);
    if (sn.eng) m.push(`영${sn.eng}`);
    if (sn.soc) m.push(`사${sn.soc}`);
    if (sn.sci) m.push(`과${sn.sci}`);
    parts.push(`모의 ${m.join(" ")}`);
  }
  if (store.pct != null) {
    parts.push(`정시 백분위 ${fmtPct(store.pct)}`);
  }
  parts.push(`들은 과목 ${store.taken.size}개`);
  parts.push(`기준 ${getKstTodayIso()}`);
  return parts.join(" · ");
}

function buildDefaultTodos(D) {
  if (!D) {
    return [
      "내 성적 화면에서 평균이나 과목별 성적을 넣기 (학교 일정 확인)",
      "대학 찾기에서 비교할 학과를 상담에 담기 (최대 6곳)",
      "판단 순서 탭에서 이번 학기 시점을 골라 다음 계획 확인 (학교 일정 확인)",
    ];
  }
  let stepIdx = Math.max(0, Math.min(STEP.length - 1, store.proc.stepIdx || 0));
  const rec = buildProcessRec(store);
  const goalRows = store.goals.map((g) => g.row).filter(Boolean);
  let c = card(STEP[stepIdx][0], rec, goalRows, D);
  // 고른 시점에 성적이 없으면, 성적이 들어간 가장 늦은 시점의 판단을 쓴다
  if (!stepHasData(STEP[stepIdx][0], STEP[stepIdx][1], rec)) {
    for (let i = STEP.length - 1; i >= 0; i--) {
      if (stepHasData(STEP[i][0], STEP[i][1], rec)) {
        stepIdx = i;
        c = card(STEP[i][0], rec, goalRows, D);
        break;
      }
    }
  }
  const stepName = STEP[stepIdx][0];

  const lines = [];
  if (Array.isArray(c.todo) && c.todo.length > 0) {
    for (const t of c.todo.slice(0, 2)) {
      lines.push(t);
    }
  } else if (Array.isArray(c.miss) && c.miss.length > 0) {
    lines.push(`${stepName}: ${c.miss.join(", ")} 입력 후 판단 순서 확인 (${stepDateText(stepName)})`);
  }

  const nextLabel = c.next || "원서 쓰기";
  lines.push(`다음 시점(${nextLabel}): ${stepDateText(nextLabel)}`);

  while (lines.length < 3) {
    if (lines.length === 1) {
      lines.push("목표 대학 입학처 최신 모집요강에서 반영교과·수능최저 원문 확인 (학교 일정 확인)");
    } else {
      lines.push("수능 2027년 11월 18일 기준 학기별 점검 (학교 일정 확인)");
    }
  }
  return lines.slice(0, 3);
}

function getEditableTodos(D) {
  if (Array.isArray(store.reportTodos) && store.reportTodos.length === 3) {
    return store.reportTodos;
  }
  // 손으로 고치기 전에는 저장하지 않아서, 성적이 바뀌면 함께 바뀐다
  return buildDefaultTodos(D);
}

function buildConsultRowsModel(D) {
  const s = {
    g5: getEffectiveG5(),
    pct: store.pct,
    taken: store.taken,
    quals: store.quals,
    sn: getValidSnFromStore(),
  };

  return store.consults.map((item) => {
    if (item.kind === "nonsul" && item.nonsulRow) {
      const nr = item.nonsulRow;
      const univDisplay = nr.campus && nr.campus !== "본교" ? `${nr.univName} ${nr.campus}` : nr.univName;
      return {
        key: item.key,
        univDept: `${univDisplay} ${nr.dept}`,
        track: nr.admissionName || "논술",
        quotaText: nr.quota != null ? `${nr.quota}명` : "",
        cut70: nr.cut70 != null ? fmtDualCut(nr.cut70) : "요강 확인",
        cut50: nr.cut50 != null ? fmtDualCut(nr.cut50) : "",
        diff: nr.competitionRate != null ? `경쟁률 ${Number(nr.competitionRate).toFixed(2)}:1` : "요강 확인",
        minText: "요강 확인",
        checkNote: "논술은 시험으로 뽑습니다. 경쟁률은 2026학년도입니다.",
        source: nr.source || "",
      };
    }

    const r = item.row;
    if (!r || !D) {
      return {
        key: item.key,
        univDept: "자료 확인",
        track: "—",
        quotaText: "",
        cut70: "요강 확인",
        cut50: "",
        diff: "—",
        minText: "요강 확인",
        checkNote: "자료 확인",
        source: "",
      };
    }
    const isJeongsi = r[1] === 2;
    const hasScore = isJeongsi ? s.pct != null : s.g5 != null;
    const gInfo = gap(r, s);
    const diffStr = fmtSigned(gInfo.d, isJeongsi);
    const diffText = diffStr ? `${gInfo.word} (${diffStr})` : gInfo.word;
    const L = hasScore ? lampRow(r, s, D) : lampRow(r, { ...s, g5: 5, pct: 0 }, D);
    const checkNote = hasScore
      ? advice(L, s, D)
      : isJeongsi
        ? "백분위를 넣으면 수능 전구를 확인합니다."
        : "내신을 넣으면 네 전구를 확인합니다.";
    const trackName = D.track[r[2]][0];
    const trackLabel = isJeongsi && r[10] ? `${trackName} · ${r[10]}` : trackName;

    return {
      key: item.key,
      univDept: `${fmtUnivCampus(r, D)} ${r[3]}`,
      track: trackLabel,
      quotaText: r[4] ? `${r[4]}명` : "",
      cut70: isJeongsi ? `백분위 ${fmtPct(r[6])}` : fmtDualCut(r[6]),
      cut50: r[5] ? (isJeongsi ? `백분위 ${fmtPct(r[5])}` : fmtDualCut(r[5])) : "",
      diff: diffText,
      minText: fmtMinText(r, D),
      checkNote,
      source: D.src?.[r[13]] || "",
    };
  });
}

function escapeCsvCell(val) {
  if (val === null || val === undefined) return "";
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildReportCsv(D) {
  const rows = buildConsultRowsModel(D);
  const headers = ["대학·학과", "전형", "모집인원", "작년 70%선", "작년 50%선", "내 성적과 차이", "수능최저", "확인할 점", "출처"];
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [r.univDept, r.track, r.quotaText || "요강 확인", r.cut70, r.cut50 || "요강 확인", r.diff, r.minText, r.checkNote, r.source || "요강 확인"]
        .map(escapeCsvCell)
        .join(",")
    );
  }
  return `\uFEFF${lines.join("\n")}`;
}

function buildCopyText(D) {
  const statusLine = buildStatusSummaryLine();
  const rows = buildConsultRowsModel(D);
  const todos = getEditableTodos(D);

  const lines = [
    "[WONSUMMER STUDIO 입시코치 · 상담 요약]",
    `지금 위치: ${statusLine}`,
    "",
    `[담은 학과 비교 (${rows.length}/6)]`,
  ];

  if (rows.length === 0) {
    lines.push("- 담은 학과 없음 (대학 찾기에서 상담에 담기를 누르세요)");
  } else {
    rows.forEach((r, idx) => {
      const cut50Part = r.cut50 ? ` | 50%선: ${r.cut50}` : "";
      const quotaPart = r.quotaText ? ` | 모집: ${r.quotaText}` : "";
      const srcPart = r.source ? ` | 출처: ${r.source}` : "";
      lines.push(
        `${idx + 1}. ${r.univDept} | ${r.track}${quotaPart} | 작년 70%선: ${r.cut70}${cut50Part} | 차이: ${r.diff} | 최저: ${r.minText} | 확인: ${r.checkNote}${srcPart}`
      );
    });
  }

  lines.push("");
  lines.push("[다음에 할 일]");
  todos.forEach((t, idx) => {
    const clean = String(t || "").trim();
    if (clean) lines.push(`${idx + 1}. ${clean}`);
  });
  lines.push("");
  lines.push("※ 작년 선은 2026학년도 숫자이고 대학마다 내신을 세는 방법이 달라 어림입니다.");
  lines.push("※ 켜진 불은 2026학년도 합격선 안쪽이라는 뜻이고, 합격한다는 뜻이 아닙니다.");
  return lines.join("\n");
}

function buildReportJsonPayload(D) {
  const rows = buildConsultRowsModel(D);
  const todos = getEditableTodos(D);
  const info = getScoreSourceInfo();
  return {
    exportedAt: getKstTodayIso(),
    scoreSummary: {
      gpa5: info.g5 != null ? Number(info.g5.toFixed(2)) : null,
      gpa9Approx: info.g9 != null ? Number(info.g9.toFixed(2)) : null,
      jeongsiPct: store.pct != null ? Number(store.pct) : null,
      mockGrades: { ...store.snInputs },
      takenSubjects: [...store.taken],
    },
    comparedMajors: rows.map((r) => ({
      univDept: r.univDept,
      track: r.track,
      quota: r.quotaText || null,
      cut70: r.cut70,
      cut50: r.cut50 || null,
      diff: r.diff,
      minReq: r.minText,
      checkNote: r.checkNote,
      source: r.source || null,
    })),
    nextTodos: todos,
    notice: "작년 선은 2026학년도 숫자이고 대학마다 내신을 세는 방법이 달라 어림입니다. 합격 예측이 아닙니다.",
  };
}

function buildReportAiPrompt(D, data) {
  const firstLamp = store.consults.find((c) => c.kind !== "nonsul" && c.row);
  if (firstLamp && D) {
    const r = firstLamp.row;
    const isJeongsi = r[1] === 2;
    const g5 = getEffectiveG5();
    const score = isJeongsi ? store.pct : g5;
    const univIdMap = buildUnivIdMap(data);
    const uid = resolveLampUnivId(D.univ[r[0]]?.[0] || "", univIdMap);
    const rowObj = {
      id: firstLamp.key,
      univId: uid || "",
      univName: fmtUnivCampus(r, D),
      dept: r[3],
      admissionName: D.track[r[2]]?.[0] || "",
      admissionType: r[1] === 0 ? "교과" : r[1] === 1 ? "종합" : "정시",
      cut70: r[6],
      cut50: r[5] || null,
      quota: r[4] || null,
      suneungMin: fmtMinText(r, D),
      year: 2026,
      source: D.src?.[r[13]] || "",
    };
    const metrics = computeAdmissionMetrics({
      category: isJeongsi ? "jeongsi" : "susi",
      row: rowObj,
      studentScore: score,
      scoreScale: isJeongsi ? "pct" : "5grade",
      cutoffScale: isJeongsi ? "pct" : "9grade",
      historyRows: [rowObj],
      data,
      student: { g5, pct: store.pct, sn: getValidSnFromStore() },
    });
    const basePrompt = buildExternalAiPrompt(metrics, { studentNote: "" });
    if (store.consults.length <= 1) return basePrompt;
    return `${basePrompt}\n\n[함께 비교 중인 전체 목록 (${store.consults.length}곳)]\n${buildCopyText(D)}`;
  }
  return [
    "아래는 학생의 현재 기록과 비교 목록입니다. 합격 여부를 단정하지 말고, 모집요강에서 추가로 확인할 항목과 준비 순서를 정리해 주세요.",
    "",
    buildCopyText(D),
  ].join("\n");
}

function renderCompareCardsHtml(rows) {
  return `
    <div class="v2-report-cards" id="v2-report-cards">
      ${rows
        .map(
          (r) => `
        <article class="v2-report-card">
          <div class="v2-report-card-head">
            <div>
              <h3 class="v2-report-card-title">${escapeHtml(r.univDept)}</h3>
              <p class="v2-report-card-sub">${escapeHtml(r.track)}${r.quotaText ? ` · 모집 ${escapeHtml(r.quotaText)}` : ""}</p>
            </div>
            <button type="button" class="lt-row-del-btn v2-report-no-print" data-v2-report-del="${escapeHtml(r.key)}" aria-label="${escapeHtml(r.univDept)} 상담에서 빼기">×</button>
          </div>
          <dl class="v2-report-card-dl">
            <div><dt>작년 70%선</dt><dd>${escapeHtml(r.cut70)}${r.cut50 ? ` <span class="v2-rt-sub">(50%선 ${escapeHtml(r.cut50)})</span>` : ""}</dd></div>
            <div class="v2-score-sensitive"><dt>내 성적과 차이</dt><dd>${escapeHtml(r.diff)}</dd></div>
            <div><dt>수능최저</dt><dd>${escapeHtml(r.minText)}</dd></div>
            <div><dt>확인할 점</dt><dd>${escapeHtml(r.checkNote)}${r.source ? ` <span class="v2-rt-sub">출처: ${escapeHtml(r.source)}</span>` : ""}</dd></div>
          </dl>
        </article>`
        )
        .join("")}
    </div>
    <p class="v2-report-note">작년 선은 2026학년도 숫자이고 대학마다 내신을 세는 방법이 달라 어림입니다.</p>`;
}

function renderReportInnerHtml(D) {
  const statusLine = buildStatusSummaryLine();
  const rows = buildConsultRowsModel(D);
  const todos = getEditableTodos(D);
  const isCards = store.reportCompareMode === "cards";

  const shareBannerHtml = store.reportShareNotice
    ? `
      <div class="v2-report-share-banner v2-report-no-print" role="status">
        <span>${escapeHtml(store.reportShareNotice)}</span>
        <button type="button" class="lt-action-btn" data-v2-report-dismiss-share="true">닫기</button>
      </div>`
    : "";

  const compareContentHtml =
    rows.length === 0
      ? `
        <div class="v2-report-empty">
          <p>대학 찾기에서 상담에 담기를 누르세요</p>
          <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-report-go-find="true">대학 찾기로 가기</button>
        </div>`
      : isCards
        ? renderCompareCardsHtml(rows)
        : `
        <div class="v2-report-table-wrap">
          <table class="v2-report-table">
            <thead>
              <tr>
                <th scope="col">대학·학과</th>
                <th scope="col">전형</th>
                <th scope="col">작년 70%선</th>
                <th scope="col" class="v2-score-sensitive">내 성적과 차이</th>
                <th scope="col">수능최저</th>
                <th scope="col">확인할 점</th>
                <th scope="col" class="v2-report-del-col"><span class="sr-only">빼기</span></th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr>
                  <td class="v2-rt-univ"><strong>${escapeHtml(r.univDept)}</strong></td>
                  <td>
                    <span>${escapeHtml(r.track)}</span>
                    ${r.quotaText ? `<span class="v2-rt-sub">모집 ${escapeHtml(r.quotaText)}</span>` : ""}
                  </td>
                  <td class="v2-rt-num">
                    <span>${escapeHtml(r.cut70)}</span>
                    ${r.cut50 ? `<span class="v2-rt-sub">50%선 ${escapeHtml(r.cut50)}</span>` : ""}
                  </td>
                  <td class="v2-rt-num v2-score-sensitive">${escapeHtml(r.diff)}</td>
                  <td>${escapeHtml(r.minText)}</td>
                  <td class="v2-rt-note">
                    <span>${escapeHtml(r.checkNote)}</span>
                    ${r.source ? `<span class="v2-rt-sub">출처: ${escapeHtml(r.source)}</span>` : ""}
                  </td>
                  <td class="v2-report-del-col">
                    <button type="button" class="lt-row-del-btn" data-v2-report-del="${escapeHtml(r.key)}" aria-label="${escapeHtml(r.univDept)} 상담에서 빼기">×</button>
                  </td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
        <p class="v2-report-note">작년 선은 2026학년도 숫자이고 대학마다 내신을 세는 방법이 달라 어림입니다.</p>`;

  const todosHtml = todos
    .map(
      (txt, idx) => `
      <div class="v2-report-todo-row">
        <span class="v2-report-todo-num">${idx + 1}</span>
        <label class="sr-only" for="v2-report-todo-${idx}">다음에 할 일 ${idx + 1}</label>
        <input
          type="text"
          id="v2-report-todo-${idx}"
          class="v2-input v2-report-todo-input"
          data-v2-report-todo="${idx}"
          value="${escapeHtml(txt)}"
        />
        <span class="v2-report-todo-print" data-v2-report-todo-print="${idx}">${escapeHtml(txt)}</span>
      </div>`
    )
    .join("");

  return `
    <div class="v2-print-header" aria-hidden="true">
      <div class="v2-print-brand">WONSUMMER STUDIO · 입시코치 상담 요약</div>
      <div class="v2-print-status v2-score-sensitive">${escapeHtml(statusLine)}</div>
    </div>

    ${shareBannerHtml}

    <div class="v2-report-section">
      <div class="v2-report-sec-head">
        <h2>담은 학과 비교 (${rows.length}/6)</h2>
        <div class="v2-report-sec-btns v2-report-no-print">
          ${
            rows.length > 0
              ? `
            <div class="lt-seg v2-report-view-seg" role="group" aria-label="비교 보기 방식">
              <button type="button" class="lt-seg-btn${!isCards ? " is-active" : ""}" data-v2-report-mode="table" aria-pressed="${!isCards ? "true" : "false"}">표 보기</button>
              <button type="button" class="lt-seg-btn${isCards ? " is-active" : ""}" data-v2-report-mode="cards" aria-pressed="${isCards ? "true" : "false"}">비교 카드</button>
            </div>`
              : ""
          }
          ${
            rows.length > 0 && rows.length < 6
              ? `<button type="button" class="lt-action-btn" data-v2-report-go-find="true">+ 학과 더 담기</button>`
              : ""
          }
          ${
            rows.length > 0
              ? `<button type="button" class="lt-action-btn" data-v2-report-clear="true">목록 비우기</button>`
              : ""
          }
        </div>
      </div>
      ${compareContentHtml}
    </div>

    <div class="v2-report-section">
      <div class="v2-report-sec-head">
        <h2>다음에 할 일 (최대 3줄)</h2>
        <button type="button" class="lt-action-btn v2-report-no-print" data-v2-report-reset-todos="true">판단 순서에서 다시 불러오기</button>
      </div>
      <p class="v2-report-date-hint">고3(2027) 일정: 3월 24일 · 6월 3일 · 8월 25일 · 수능 11월 18일 (나머지는 학교 일정 확인)</p>
      <div class="v2-report-todo-list">${todosHtml}</div>
    </div>

    <details class="v2-detail-fold v2-report-no-print" id="v2-report-share-fold"${store.reportShareIncludeScores ? " open" : ""}>
      <summary class="v2-detail-fold-sum">공유 링크 · AI 글 · JSON 내보내기</summary>
      <div class="v2-detail-fold-body v2-report-export-body">
        <div class="v2-report-export-row">
          <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-report-share-copy="safe">공유 링크 복사 (성적 제외)</button>
          <button type="button" class="lt-action-btn" data-v2-report-ai-copy="true">AI에 붙일 글 복사</button>
          <button type="button" class="lt-action-btn" data-v2-report-json-copy="true">JSON 복사</button>
          <button type="button" class="lt-action-btn" data-v2-report-json-dl="true">JSON 받기</button>
          <button type="button" class="lt-action-btn" data-v2-report-csv-copy="true">비교 CSV 복사</button>
        </div>
        <div class="v2-report-share-opt">
          <label class="v2-my-remember-label">
            <input type="checkbox" data-v2-report-share-scores="true"${store.reportShareIncludeScores ? " checked" : ""} />
            <span>성적도 함께 넣기 (기본 꺼짐)</span>
          </label>
          ${
            store.reportShareIncludeScores
              ? `
            <p class="v2-report-share-warn" role="alert">${escapeHtml(SHARE_PRIVACY_WARNING)}</p>
            <button type="button" class="lt-action-btn" data-v2-report-share-copy="with-scores">한 번 더 확인: 성적 포함 링크 복사</button>`
              : `<p class="v2-card-sub">기본 공유 링크에는 담은 학과 목록만 들어가며 성적 숫자는 들어가지 않습니다.</p>`
          }
        </div>
        <div class="v2-report-share-opt">
          <label class="v2-my-remember-label">
            <input type="checkbox" data-v2-report-hide-print="true"${store.reportHideScoresOnPrint ? " checked" : ""} />
            <span>인쇄할 때 성적 가리기</span>
          </label>
        </div>
      </div>
    </details>

    <div class="v2-print-footer" aria-hidden="true">
      켜진 불은 2026학년도 합격선 안쪽이라는 뜻이고, 합격한다는 뜻이 아닙니다. · 작년 선은 2026학년도 숫자이고 대학마다 내신을 세는 방법이 달라 어림입니다.
    </div>
  `;
}

export function renderReportView(data) {
  const D = data?.lampTree;
  if (D) ensureStoreInitialized(D);
  const statusLine = buildStatusSummaryLine();
  const hidePrintCls = store.reportHideScoresOnPrint ? " is-hide-scores-print" : "";

  return `
    <section class="v2-view${hidePrintCls}" id="v2-report-root" aria-label="상담 요약">
      <h1 class="sr-only">상담 요약</h1>
      <div class="lt-ctrl-bar v2-report-ctrl-bar" id="v2-report-ctrl-bar">
        <div class="lt-ctrl-row v2-report-ctrl-row">
          <div class="v2-report-banner" id="v2-report-banner" role="status">${escapeHtml(statusLine)}</div>
          <div class="lt-ctrl-btns v2-report-actions">
            <button type="button" class="lt-action-btn lt-action-btn--save" data-v2-report-print="true">밝은 종이로 인쇄</button>
            <button type="button" class="lt-action-btn" data-v2-report-copy="true">${store.reportCopied ? "복사됨" : "글로 복사"}</button>
            <button type="button" class="lt-action-btn" data-v2-report-csv-copy="true">비교 CSV 복사</button>
            <button type="button" class="lt-action-btn" data-v2-report-csv="true">표 파일 저장</button>
          </div>
        </div>
      </div>

      <div class="lt-pane v2-report-body" id="v2-report-body">
        ${renderReportInnerHtml(D)}
        <div class="v2-report-copy-fallback" id="v2-report-copy-fallback" hidden>
          <p class="v2-card-sub">클립보드 복사가 막혀 아래 글을 직접 복사할 수 있습니다.</p>
          <textarea class="v2-report-copy-ta" id="v2-report-copy-ta" rows="6" readonly aria-label="상담 요약 복사 글"></textarea>
        </div>
      </div>

      ${renderV2FooterStrip()}
    </section>
  `;
}

export function mountReportView(container, data, callbacks = {}) {
  const root = container.querySelector("#v2-report-root");
  if (!root) return;
  const D = data?.lampTree;

  const copyWithFallback = (text, btn, idleText, doneText = "복사됨") => {
    const showFallback = () => {
      const box = root.querySelector("#v2-report-copy-fallback");
      const ta = root.querySelector("#v2-report-copy-ta");
      if (box && ta) {
        ta.value = text;
        box.hidden = false;
        ta.focus();
        ta.select();
      }
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          if (btn) {
            btn.textContent = doneText;
            setTimeout(() => {
              if (document.body.contains(btn)) btn.textContent = idleText;
            }, 2000);
          }
          if (callbacks?.onToast) callbacks.onToast(doneText);
        })
        .catch(() => showFallback());
    } else {
      showFallback();
    }
  };

  const rerenderBody = () => {
    const fold = root.querySelector("#v2-report-share-fold");
    const wasShareOpen = Boolean(fold?.open);
    const body = root.querySelector("#v2-report-body");
    const banner = root.querySelector("#v2-report-banner");
    root.classList.toggle("is-hide-scores-print", Boolean(store.reportHideScoresOnPrint));
    if (banner) banner.textContent = buildStatusSummaryLine();
    if (body) {
      body.innerHTML =
        renderReportInnerHtml(D) +
        `<div class="v2-report-copy-fallback" id="v2-report-copy-fallback" hidden>
          <p class="v2-card-sub">클립보드 복사가 막혀 아래 글을 직접 복사할 수 있습니다.</p>
          <textarea class="v2-report-copy-ta" id="v2-report-copy-ta" rows="6" readonly aria-label="상담 요약 복사 글"></textarea>
        </div>`;
      const nextFold = body.querySelector("#v2-report-share-fold");
      if (nextFold && wasShareOpen) nextFold.open = true;
    }
    updateScoreStripDom();
  };

  root.addEventListener("input", (e) => {
    const inp = e.target?.closest?.("[data-v2-report-todo]");
    if (!inp) return;
    const idx = Number(inp.getAttribute("data-v2-report-todo"));
    if (!Array.isArray(store.reportTodos)) store.reportTodos = buildDefaultTodos(D);
    store.reportTodos[idx] = inp.value;
    const mirror = root.querySelector(`[data-v2-report-todo-print="${idx}"]`);
    if (mirror) mirror.textContent = inp.value;
  });

  root.addEventListener("change", (e) => {
    const shareScoresCb = e.target?.closest?.("[data-v2-report-share-scores]");
    if (shareScoresCb) {
      store.reportShareIncludeScores = Boolean(shareScoresCb.checked);
      rerenderBody();
      return;
    }
    const hidePrintCb = e.target?.closest?.("[data-v2-report-hide-print]");
    if (hidePrintCb) {
      store.reportHideScoresOnPrint = Boolean(hidePrintCb.checked);
      root.classList.toggle("is-hide-scores-print", store.reportHideScoresOnPrint);
      return;
    }
  });

  root.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("button");
    if (!btn) return;

    if (btn.hasAttribute("data-v2-report-dismiss-share")) {
      store.reportShareNotice = "";
      rerenderBody();
      return;
    }

    if (btn.hasAttribute("data-v2-report-mode")) {
      store.reportCompareMode = btn.getAttribute("data-v2-report-mode") === "cards" ? "cards" : "table";
      rerenderBody();
      return;
    }

    if (btn.hasAttribute("data-v2-report-go-find")) {
      if (callbacks?.onNavigate) callbacks.onNavigate("find");
      else window.location.hash = "#find";
      return;
    }

    if (btn.hasAttribute("data-v2-report-del")) {
      removeConsultByKey(btn.getAttribute("data-v2-report-del"));
      rerenderBody();
      return;
    }

    if (btn.hasAttribute("data-v2-report-clear")) {
      store.consults = [];
      rerenderBody();
      return;
    }

    if (btn.hasAttribute("data-v2-report-reset-todos")) {
      store.reportTodos = null;
      rerenderBody();
      return;
    }

    if (btn.hasAttribute("data-v2-report-print")) {
      window.print();
      return;
    }

    if (btn.hasAttribute("data-v2-report-csv-copy")) {
      const csv = buildReportCsv(D);
      copyWithFallback(csv, btn, "비교 CSV 복사", "CSV 복사됨");
      return;
    }

    if (btn.hasAttribute("data-v2-report-csv")) {
      const csv = buildReportCsv(D);
      try {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = getComparisonCsvFilename();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch {
        const box = root.querySelector("#v2-report-copy-fallback");
        const ta = root.querySelector("#v2-report-copy-ta");
        if (box && ta) {
          ta.value = csv;
          box.hidden = false;
        }
      }
      return;
    }

    if (btn.hasAttribute("data-v2-report-share-copy")) {
      const mode = btn.getAttribute("data-v2-report-share-copy");
      const includeScores = mode === "with-scores";
      const link = buildShareLink(
        window.location.href,
        {
          consultKeys: store.consults.map((c) => c.key),
          g5: getEffectiveG5(),
          pct: store.pct,
        },
        { includeScores }
      );
      const idleLabel = includeScores ? "한 번 더 확인: 성적 포함 링크 복사" : "공유 링크 복사 (성적 제외)";
      copyWithFallback(link, btn, idleLabel, includeScores ? "성적 포함 링크 복사됨" : "공유 링크 복사됨");
      return;
    }

    if (btn.hasAttribute("data-v2-report-ai-copy")) {
      const prompt = buildReportAiPrompt(D, data);
      copyWithFallback(prompt, btn, "AI에 붙일 글 복사", "AI 글 복사됨");
      return;
    }

    if (btn.hasAttribute("data-v2-report-json-copy")) {
      const jsonText = JSON.stringify(buildReportJsonPayload(D), null, 2);
      copyWithFallback(jsonText, btn, "JSON 복사", "JSON 복사됨");
      return;
    }

    if (btn.hasAttribute("data-v2-report-json-dl")) {
      const jsonText = JSON.stringify(buildReportJsonPayload(D), null, 2);
      try {
        const blob = new Blob([jsonText], { type: "application/json;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ipsi-coach-report-${getKstTodayIso()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch {
        const box = root.querySelector("#v2-report-copy-fallback");
        const ta = root.querySelector("#v2-report-copy-ta");
        if (box && ta) {
          ta.value = jsonText;
          box.hidden = false;
        }
      }
      return;
    }

    if (btn.hasAttribute("data-v2-report-copy")) {
      const text = buildCopyText(D);
      copyWithFallback(text, btn, "글로 복사", "복사됨");
    }
  });
}
