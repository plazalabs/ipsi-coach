import { evaluateStrategy } from "../core/strategy.js";
import { GLOSSARY } from "../core/glossary.js";
import { renderSafeExternalLink } from "../core/security.js";
import { renderPartialErrorCard, renderDocShell, renderDocSectionHead, sanitizeDisplayText } from "./cardHelpers.js";
import { escapeHtml } from "../icons.js";

export function renderStrategyView(state, data) {
  const loadStatus = data?._loadStatus || {};
  const inquiryFailed = loadStatus.inquiry2028?.status === "error";

  const profile = {
    scale: state.scale,
    gpa: state.gpa,
    gradeYear: state.gradeYear,
    track: state.track,
    targetZone: state.strategy.targetZone,
    mockBetterThanGpa: state.strategy.mockBetterThanGpa,
    jeongsiRoute: state.strategy.jeongsiRoute,
    scienceTrackHierarchyOk: state.strategy.scienceTrackHierarchyOk,
    careerElectivesCount: state.strategy.careerElectivesCount,
    tookGeometryAndCalc2: state.strategy.tookGeometryAndCalc2,
    selectedSeoulInquiryUnivs: state.strategy.selectedSeoulInquiryUnivs,
  };

  const result = evaluateStrategy(profile, data.inquiry2028);

  const stratBody = `
      <p class="quiet-note-line">
        <strong>참고 안내:</strong> 아래 항목은 현장 설명회·책자 기반 참고 자료이며 대학 공식 지원자격을 대신하지 않아요. 최종 기준은 반드시 아래 공식 입학처·대교협 요강을 확인해 주세요.
      </p>

      <section id="sec-strat-links" class="doc-section card" aria-label="최신 공식 계획 확인 링크">
        ${renderDocSectionHead("01", "최신 공식 계획 · 요강 확인처")}
        <div class="official-plan-links mt-10">
          ${result.officialPlanLinks
            .map((lnk) =>
              renderSafeExternalLink(lnk.url, `${lnk.label} ↗`, {
                className: "link-btn",
                ariaLabel: `${lnk.label} 새 창에서 열기`,
              })
            )
            .join("")}
        </div>
      </section>

      <section id="sec-strat-check" class="doc-section card no-print" aria-label="전략 참고 체크리스트">
        ${renderDocSectionHead("02", "현재 상황 체크하기")}

        <div class="check-row">
          <div>
            <strong>관심 대학 지역권</strong>
            <div class="source-caption">지방·거점국립대 중심인지, 수도권 주요권 중심인지 선택하세요.</div>
          </div>
          <div class="segmented segmented-light check-control-wide" role="group" aria-label="관심 대학 지역권 선택">
            <button type="button" class="seg-btn ${state.strategy.targetZone === "지방·전국" ? "is-active" : ""}" data-action="strat-set" data-key="targetZone" data-val="지방·전국" aria-pressed="${state.strategy.targetZone === "지방·전국"}">지방·전국</button>
            <button type="button" class="seg-btn ${state.strategy.targetZone === "수도권·인서울" ? "is-active" : ""}" data-action="strat-set" data-key="targetZone" data-val="수도권·인서울" aria-pressed="${state.strategy.targetZone === "수도권·인서울"}">수도권</button>
          </div>
        </div>

        <div class="check-row">
          <div>
            <strong>모의고사가 내신보다 강점인가요? (결정 1 · 추정 C)</strong>
            <div class="source-caption">${escapeHtml(GLOSSARY.mockExam.plain)}</div>
          </div>
          <button type="button" class="toggle-switch ${state.strategy.mockBetterThanGpa ? "is-on" : ""}" data-action="strat-toggle" data-key="mockBetterThanGpa" aria-pressed="${state.strategy.mockBetterThanGpa}">
            ${state.strategy.mockBetterThanGpa ? "예 (우위)" : "아니오"}
          </button>
        </div>

        <div class="check-row check-row-stacked">
          <div>
            <strong>정시(수능) 지원 고려 상태 (결정 2 · 2028 탐구 참고)</strong>
            <div class="source-caption">정시 병행 여부에 따라 참고 안내가 달라져요.</div>
          </div>
          <div class="segmented segmented-light segmented-3" role="group" aria-label="정시 지원 고려 상태 선택">
            <button type="button" class="seg-btn ${state.strategy.jeongsiRoute === "susi_only" ? "is-active" : ""}" data-action="strat-set" data-key="jeongsiRoute" data-val="susi_only" aria-pressed="${state.strategy.jeongsiRoute === "susi_only"}">수시만 집중</button>
            <button type="button" class="seg-btn ${state.strategy.jeongsiRoute === "keep_open" ? "is-active" : ""}" data-action="strat-set" data-key="jeongsiRoute" data-val="keep_open" aria-pressed="${state.strategy.jeongsiRoute === "keep_open"}">정시 열어둠</button>
            <button type="button" class="seg-btn ${state.strategy.jeongsiRoute === "jeongsi_fixed" ? "is-active" : ""}" data-action="strat-set" data-key="jeongsiRoute" data-val="jeongsi_fixed" aria-pressed="${state.strategy.jeongsiRoute === "jeongsi_fixed"}">정시 확정</button>
          </div>
        </div>

        ${
          state.track === "이과"
            ? `
          <div class="check-row">
            <div>
              <strong>이과 과학 위계 (물화 / 화생 / 물화생) 이수 여부 (결정 3 · 추정 C)</strong>
              <div class="source-caption">${escapeHtml(GLOSSARY.subjectHierarchy.plain)}</div>
            </div>
            <button type="button" class="toggle-switch ${state.strategy.scienceTrackHierarchyOk ? "is-on" : ""}" data-action="strat-toggle" data-key="scienceTrackHierarchyOk" aria-pressed="${state.strategy.scienceTrackHierarchyOk}">
              ${state.strategy.scienceTrackHierarchyOk ? "지키고 있음" : "미충족"}
            </button>
          </div>

          <div class="check-row">
            <div>
              <strong>기하 · 미적분Ⅱ 수강(또는 예정) 여부 (결정 3 · 추정 C)</strong>
              <div class="source-caption">이공계 다수 대학의 2028 권장과목(공식 자료)에서도 자주 제시돼요.</div>
            </div>
            <button type="button" class="toggle-switch ${state.strategy.tookGeometryAndCalc2 ? "is-on" : ""}" data-action="strat-toggle" data-key="tookGeometryAndCalc2" aria-pressed="${state.strategy.tookGeometryAndCalc2}">
              ${state.strategy.tookGeometryAndCalc2 ? "수강/예정" : "미수강"}
            </button>
          </div>

          <div class="check-row">
            <div>
              <label for="strat-career-select"><strong>이과 진로선택과목 개수 (추정 C 기준선)</strong></label>
              <div class="source-caption">${escapeHtml(GLOSSARY.careerElective.plain)}</div>
            </div>
            <select id="strat-career-select" class="select-light select-compact" data-action="strat-career-count">
              ${[0, 1, 2, 3, 4]
                .map((n) => `<option value="${n}" ${state.strategy.careerElectivesCount === n ? "selected" : ""}>${n}개</option>`)
                .join("")}
            </select>
          </div>
        `
            : state.track === "문과"
              ? `<div class="source-caption pt-12">현재 <strong>문과</strong>로 설정되어 있어 이과 과목 위계 체크는 해당 없음으로 표시돼요.</div>`
              : `<div class="source-caption pt-12">계열이 <strong>미선택</strong> 상태예요. 이과 과목 위계 체크는 계열을 이과로 선택하면 표시돼요.</div>`
        }
      </section>

      <details class="guide-disclosure no-print">
        <summary>내신 1.5 기준선 · 세특 · 출처 구분 뜻 보기</summary>
        <div class="guide-disclosure-body">
          <p class="no-margin"><strong>자료 출처 구분</strong> — ${escapeHtml(GLOSSARY.confidenceGrade.plain)}</p>
          <p class="no-margin"><strong>내신 1.5 기준선 (현장 설명회 참고)</strong> — ${escapeHtml(GLOSSARY.threshold15.plain)}</p>
          <p class="no-margin"><strong>세특 · 수행평가</strong> — ${escapeHtml(GLOSSARY.seteuk.plain)} ${escapeHtml(GLOSSARY.performanceEval.plain)}</p>
        </div>
      </details>

      <section id="sec-strat-result" class="doc-section stack" aria-label="전략 참고 진단 결과">
        ${renderDocSectionHead("03", "전략 참고 진단 결과 (근거 등급 표시)")}
        ${result.decisions
          .map(
            (d) => `
          <article class="decision-card decision-${escapeHtml(d.status)}" data-evidence-level="${escapeHtml(d.evidenceLevel)}">
            <div class="decision-head-row">
              <strong class="decision-title-text">${escapeHtml(d.title)}</strong>
              <span class="decision-meta">${escapeHtml(d.badgeText)}</span>
            </div>
            <div class="decision-headline-text">${escapeHtml(d.headline)}</div>
            <p class="decision-body-text">${escapeHtml(d.body)}</p>
          </article>`
          )
          .join("")}
      </section>

      ${
        inquiryFailed || !data.inquiry2028
          ? renderPartialErrorCard("inquiry2028", "2028 탐구 참고표", loadStatus.inquiry2028?.error)
          : `<section id="sec-strat-inquiry" class="doc-section card" aria-label="2028 탐구 반영 참고표">
              ${renderDocSectionHead("04", "2028 수능 탐구(통사·통과) 반영 참고표")}
              <p class="quiet-note-line mb-14">
                <strong>통합사회·통합과학 (통사·통과)</strong> — ${escapeHtml(GLOSSARY.integratedInquiry.plain)}<br />
                <span class="source-caption">출처: ${escapeHtml(sanitizeDisplayText(data.inquiry2028.source))} · <strong>[공개 책자 참고 · 요강 확인 필요]</strong> ${escapeHtml(sanitizeDisplayText(data.inquiry2028.caveat))}</span>
              </p>

              <div class="doc-table-card data-table-wrap">
                <table class="doc-table data-table">
                  <thead>
                    <tr>
                      <th>대학</th>
                      <th>2028 정시 탐구 반영 (추정 B)</th>
                      <th>정시 예외</th>
                      <th>2028 수시 최저 탐구 (추정 B)</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${data.inquiry2028.universities
                      .map(
                        (u) => `
                      <tr>
                        <td><strong>${escapeHtml(u.name)}</strong></td>
                        <td>${u.jeongsi_inquiry === "both" ? "통사·통과 모두 반영" : "<strong>한 과목만 반영</strong>"}</td>
                        <td>${u.jeongsi_note ? escapeHtml(u.jeongsi_note) : "-"}</td>
                        <td>${
                          u.susi_min_inquiry === "both_possible"
                            ? "모두 반영 가능"
                            : u.susi_min_inquiry === "one_only"
                              ? "한 과목만 가능"
                              : "없음 (요강 확인 필요)"
                        }</td>
                      </tr>`
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>
              <p class="source-caption mt-10">
                책자 정리 기준 카운트(참고용): 정시 모두 반영 ${result.inquiryCountCheck.actual.jeongsi_both}개 / 1과목 ${result.inquiryCountCheck.actual.jeongsi_one}개 · 수시 최저 모두 가능 ${result.inquiryCountCheck.actual.susi_both_possible}개 / 1과목 ${result.inquiryCountCheck.actual.susi_one_only}개 / 없음 ${result.inquiryCountCheck.actual.susi_none}개
              </p>
            </section>`
      }
  `;

  return renderDocShell({
    tocItems: [
      { id: "sec-strat-links", num: "01", label: "공식 확인처" },
      { id: "sec-strat-check", num: "02", label: "상황 체크" },
      { id: "sec-strat-result", num: "03", label: "참고 진단" },
      { id: "sec-strat-inquiry", num: "04", label: "2028 탐구표" },
    ],
    eyebrow: "입시 전략 참고 문서",
    title: "입시 전략 참고 체크",
    subtitle: "설명회 경험 기준선과 2028 탐구 참고표를 대학 공식 요강과 구분해 점검해요.",
    bodyHtml: stratBody,
  });
}
