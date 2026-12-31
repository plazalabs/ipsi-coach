/**
 * 외부 공식 입시 자료 링크 모듈 (P1-06 URL 허용 정책 및 CSP 인라인 스타일 제거 적용)
 * - 서울진로진학정보센터(jinhak.or.kr, 서울특별시교육청 운영): 확인된 대표 주소만 연결
 * - 대입정보포털 어디가(adiga.kr, 한국대학교육협의회 운영): 확인된 공식 URL만 연결
 * - 각 대학 입학처(universities.json 공식 admissionUrl): validateExternalUrl 검증 후 연결
 * - 민간 사설 사이트(jinhak.com) 혼동 연결 절대 금지
 */

import { ICONS, escapeHtml } from "../icons.js";
import { validateExternalUrl } from "./security.js";

export const EXTERNAL_LINK_CATALOG = Object.freeze({
  jinhakHome: Object.freeze({
    id: "jinhak_home",
    org: "서울시교육청 · 서울진로진학정보센터",
    domain: "jinhak.or.kr",
    url: "https://www.jinhak.or.kr",
    urlType: "representative",
    verifiedStatus: "대표 주소 확인 (세부 하위 URL 미확인으로 대표 주소 연결)",
    loginRequired: false,
  }),
  adigaHome: Object.freeze({
    id: "adiga_home",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr",
    urlType: "representative",
    verifiedStatus: "HTTP 200 확인",
    loginRequired: false,
  }),
  adigaAdmssInfo: Object.freeze({
    id: "adiga_admss_info",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/ucp/prc/uni/admssUnivView.do?menuId=PCPRCINF2000",
    urlType: "verified_subpage",
    verifiedStatus: "HTTP 200 확인 (전형정보 - 수시·정시 검색)",
    loginRequired: false,
  }),
  adigaCriteriaResult: Object.freeze({
    id: "adiga_criteria_result",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/uct/acd/ade/criteriaAndResultView.do?menuId=PCUCTACD2000",
    urlType: "verified_subpage",
    verifiedStatus: "HTTP 200 확인 (전형 평가기준 및 전년도 결과공개)",
    loginRequired: false,
  }),
  adigaSusiAnalysis: Object.freeze({
    id: "adiga_susi_analysis",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/sco/agu/univScoScaAnlsView.do?menuId=PCSCOAGU2000",
    urlType: "verified_subpage_login",
    verifiedStatus: "공식 사이트맵 확인 · 비로그인 시 로그인 페이지 302 이동 확인",
    loginRequired: true,
  }),
  adigaJeongsiAnalysis: Object.freeze({
    id: "adiga_jeongsi_analysis",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/sco/agu/univScoCatAnlsView.do?menuId=PCSCOAGU3000",
    urlType: "verified_subpage_login",
    verifiedStatus: "공식 사이트맵 확인 · 비로그인 시 로그인 페이지 302 이동 확인",
    loginRequired: true,
  }),
  adigaUnivInfo: Object.freeze({
    id: "adiga_univ_info",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/ucp/uvt/uni/univView.do?menuId=PCUVTINF2000",
    urlType: "verified_subpage",
    verifiedStatus: "HTTP 200 확인 (대학정보 - 일반대학)",
    loginRequired: false,
  }),
  adigaSchedule: Object.freeze({
    id: "adiga_schedule",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/uct/cas/scheduleView.do?menuId=PCUCTCAS1000",
    urlType: "verified_subpage",
    verifiedStatus: "HTTP 200 확인 (대입일정)",
    loginRequired: false,
  }),
  adigaArchive: Object.freeze({
    id: "adiga_archive",
    org: "대교협 · 대입정보포털 어디가",
    domain: "adiga.kr",
    url: "https://www.adiga.kr/uct/ces/archiveView.do?menuId=PCUCTCES1000",
    urlType: "verified_subpage",
    verifiedStatus: "HTTP 200 확인 (대입정보자료실)",
    loginRequired: false,
  }),
  moe2028: Object.freeze({
    id: "moe_2028",
    org: "교육부",
    domain: "moe.go.kr",
    url: "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=97551&lev=0",
    urlType: "verified_subpage",
    verifiedStatus: "교육부 2028 대입제도 개편 확정안",
    loginRequired: false,
  }),
});

export const OFFICIAL_SOURCE_LINKS = Object.freeze([
  Object.freeze({
    id: "adiga_plan",
    org: "대교협 어디가",
    label: "전형정보 · 시행계획 (수시·정시 검색)",
    url: EXTERNAL_LINK_CATALOG.adigaAdmssInfo.url,
  }),
  Object.freeze({
    id: "adiga_criteria",
    org: "대교협 어디가",
    label: "전형 평가기준 · 전년도 결과공개",
    url: EXTERNAL_LINK_CATALOG.adigaCriteriaResult.url,
  }),
  Object.freeze({
    id: "moe_2028",
    org: "교육부",
    label: "2028 대입제도 개편 확정안",
    url: EXTERNAL_LINK_CATALOG.moe2028.url,
  }),
  Object.freeze({
    id: "jinhak_home",
    org: "서울시교육청",
    label: "서울진로진학정보센터 (jinhak.or.kr)",
    url: EXTERNAL_LINK_CATALOG.jinhakHome.url,
  }),
  Object.freeze({
    id: "adiga_schedule",
    org: "대교협 어디가",
    label: "공식 대입일정",
    url: EXTERNAL_LINK_CATALOG.adigaSchedule.url,
  }),
  Object.freeze({
    id: "adiga_archive",
    org: "대교협 어디가",
    label: "대입정보자료실 (가이드북 · 자료집)",
    url: EXTERNAL_LINK_CATALOG.adigaArchive.url,
  }),
]);

export function getExternalLinksForContext(context, options = {}) {
  const C = EXTERNAL_LINK_CATALOG;

  if (context === "susi") {
    const typeText =
      options.susiType && options.susiType !== "전체"
        ? ` (${options.susiType})`
        : "";
    return {
      context: "susi",
      title: `수시 공식 자료 더 보기${typeText}`,
      subtitle:
        "서울시교육청(jinhak.or.kr)과 대교협 대학어디가(adiga.kr)에서 수시 자료와 전형 안내를 바로 확인할 수 있어요.",
      footnote:
        "서울진로진학정보센터는 대표 주소(jinhak.or.kr)로 연결돼요. 접속 후 대입·수시 자료실 메뉴를 이용해 주세요.",
      links: [
        {
          id: "susi_jinhak",
          kind: "edu",
          badge: "서울시교육청 · jinhak.or.kr",
          label: "교육청 자료 더 보기",
          tag: "수시 자료 · 대표 주소",
          desc: "서울진로진학정보센터에서 서울시교육청 수시 진학자료집과 설명회 자료를 확인해요.",
          url: C.jinhakHome.url,
          loginRequired: false,
        },
        {
          id: "susi_adiga_info",
          kind: "adiga",
          badge: "대교협 어디가 · adiga.kr",
          label: "대학어디가 수시 전형 보기",
          tag: "비로그인 바로 열람",
          desc: "전국 대학의 수시(교과·학종·논술·실기) 전형 방법과 모집요강을 바로 찾아봐요.",
          url: C.adigaAdmssInfo.url,
          loginRequired: false,
        },
        {
          id: "susi_adiga_score",
          kind: "adiga",
          badge: "대교협 어디가 · 로그인 필요",
          label: "대학어디가 수시 성적분석",
          tag: "로그인 후 이용",
          desc: "대학별 공식 환산식 기준 수시 성적분석과 연도별 입시결과를 대교협 포털에서 확인해요.",
          url: C.adigaSusiAnalysis.url,
          loginRequired: true,
        },
      ],
    };
  }

  if (context === "jeongsi") {
    return {
      context: "jeongsi",
      title: "정시 공식 자료 더 보기",
      subtitle:
        "서울시교육청(jinhak.or.kr)과 대교협 대학어디가(adiga.kr)에서 정시 전형결과와 환산 자료를 바로 확인할 수 있어요.",
      footnote:
        "서울진로진학정보센터는 대표 주소(jinhak.or.kr)로 연결돼요. 접속 후 대입·정시 자료실 메뉴를 이용해 주세요.",
      links: [
        {
          id: "jeongsi_jinhak",
          kind: "edu",
          badge: "서울시교육청 · jinhak.or.kr",
          label: "교육청 자료 더 보기",
          tag: "정시 자료 · 대표 주소",
          desc: "서울진로진학정보센터에서 서울시교육청 정시 진학자료집을 확인해요.",
          url: C.jinhakHome.url,
          loginRequired: false,
        },
        {
          id: "jeongsi_adiga_result",
          kind: "adiga",
          badge: "대교협 어디가 · adiga.kr",
          label: "대학어디가 정시 입결·평가기준 보기",
          tag: "비로그인 바로 열람",
          desc: "전국 대학의 전형 평가기준과 공식 정시·수시 결과공개 자료를 한눈에 봐요.",
          url: C.adigaCriteriaResult.url,
          loginRequired: false,
        },
        {
          id: "jeongsi_adiga_score",
          kind: "adiga",
          badge: "대교협 어디가 · 로그인 필요",
          label: "대학어디가 정시 성적분석",
          tag: "로그인 후 이용",
          desc: "대학별 공식 수능 환산식(영역별 가중치·영어 감점 포함)으로 대교협 포털에서 확인해요.",
          url: C.adigaJeongsiAnalysis.url,
          loginRequired: true,
        },
      ],
    };
  }

  if (context === "target") {
    const univ = options.univ || {};
    const univLabel = options.displayUniv || univ.name || "선택한 대학";
    const admCheck = validateExternalUrl(univ.admissionUrl);
    const webCheck = validateExternalUrl(univ.website);
    const univUrl = (admCheck.allowed && admCheck.url) || (webCheck.allowed && webCheck.url) || "";

    const links = [];
    if (univUrl) {
      links.push({
        id: "target_univ_admission",
        kind: "univ",
        badge: "대학 공식 입학처",
        label: `${univLabel} 입학처 바로가기`,
        tag: "최신 모집요강 · 공식 입결",
        desc: `${univLabel}의 최신 수시·정시 모집요강과 공식 입시결과 원문을 바로 확인해요.`,
        url: univUrl,
        loginRequired: false,
      });
    }

    links.push(
      {
        id: "target_jinhak_univ",
        kind: "edu",
        badge: "서울시교육청 · jinhak.or.kr",
        label: "교육청 자료 더 보기",
        tag: "대학별 자료 · 대표 주소",
        desc: "서울진로진학정보센터에서 서울시교육청의 대학별 전형 분석과 진학자료집을 찾아봐요.",
        url: C.jinhakHome.url,
        loginRequired: false,
      },
      {
        id: "target_adiga_univ",
        kind: "adiga",
        badge: "대교협 어디가 · adiga.kr",
        label: "대학어디가 대학별 정보 보기",
        tag: "비로그인 바로 열람",
        desc: `대입정보포털 어디가에서 ${univLabel}의 대학정보·모집요강·공식 결과를 확인해요.`,
        url: C.adigaUnivInfo.url,
        loginRequired: false,
      }
    );

    return {
      context: "target",
      title: `${univLabel} 공식 자료 더 보기`,
      subtitle:
        "대학 입학처 원문과 서울시교육청·대학어디가 공식 자료를 큰 버튼으로 바로 열어볼 수 있어요.",
      footnote:
        "서울진로진학정보센터는 대표 주소(jinhak.or.kr)로 연결돼요. 접속 후 대학진학정보·자료실에서 원하는 대학을 찾아보세요.",
      links,
    };
  }

  return {
    context: "calendar",
    title: "교육청 · 공식 대입 자료 더 보기",
    subtitle:
      "달력 일정과 함께 서울시교육청 진학자료집과 대학어디가 공식 대입일정을 바로 확인할 수 있어요.",
    footnote:
      "서울진로진학정보센터는 대표 주소(jinhak.or.kr)로 연결돼요. 접속 후 학년별·시기별 진학 자료실을 확인해 보세요.",
    links: [
      {
        id: "cal_jinhak",
        kind: "edu",
        badge: "서울시교육청 · jinhak.or.kr",
        label: "교육청 자료 더 보기",
        tag: "시기별 진학 자료 · 대표 주소",
        desc: "서울진로진학정보센터에서 서울시교육청 대입 자료집과 학부모 설명회 자료를 확인해요.",
        url: C.jinhakHome.url,
        loginRequired: false,
      },
      {
        id: "cal_adiga_schedule",
        kind: "adiga",
        badge: "대교협 어디가 · adiga.kr",
        label: "대학어디가 공식 대입일정 보기",
        tag: "비로그인 바로 열람",
        desc: "대입정보포털 어디가에서 수시·수능·정시 최신 공식 일정을 한눈에 확인해요.",
        url: C.adigaSchedule.url,
        loginRequired: false,
      },
      {
        id: "cal_adiga_archive",
        kind: "adiga",
        badge: "대교협 어디가 · adiga.kr",
        label: "대학어디가 대입정보자료실 보기",
        tag: "비로그인 바로 열람",
        desc: "한국대학교육협의회가 배포하는 공식 대입 가이드북과 자료집을 무료로 볼 수 있어요.",
        url: C.adigaArchive.url,
        loginRequired: false,
      },
    ],
  };
}

export function renderExternalLinksSection(context, options = {}) {
  const block = getExternalLinksForContext(context, options);

  return `
    <section class="card ext-links-card no-print" data-ext-links="${escapeHtml(block.context)}" aria-label="${escapeHtml(block.title)}">
      <div class="ext-links-head">
        <div class="ext-links-title-row">
          <span class="ext-links-icon" aria-hidden="true">${ICONS.book}</span>
          <div>
            <h2 class="section-title no-margin">${escapeHtml(block.title)}</h2>
            <p class="ext-links-sub">${escapeHtml(block.subtitle)}</p>
          </div>
        </div>
      </div>

      <div class="ext-links-grid">
        ${block.links
          .map((item) => {
            const checked = validateExternalUrl(item.url);
            if (!checked.allowed) {
              return `<div class="ext-link-btn ext-link-disabled"><strong class="ext-link-label">${escapeHtml(item.label)}</strong><span class="ext-link-desc">링크 정책 확인 필요</span></div>`;
            }
            return `
          <a
            class="ext-link-btn ext-link-${escapeHtml(item.kind)}"
            href="${escapeHtml(checked.url)}"
            target="_blank"
            rel="noopener noreferrer"
            data-ext-id="${escapeHtml(item.id)}"
            aria-label="${escapeHtml(item.label)} (${escapeHtml(item.badge)}, 새 창에서 열기)"
          >
            <div class="ext-link-top">
              <span class="ext-link-badge ext-badge-${escapeHtml(item.kind)}">${escapeHtml(item.badge)}</span>
              <span class="ext-link-out" aria-hidden="true">${ICONS.externalLink}</span>
            </div>
            <strong class="ext-link-label">${escapeHtml(item.label)}</strong>
            <span class="ext-link-desc">${escapeHtml(item.desc)}</span>
            <span class="ext-link-foot">${escapeHtml(item.tag)} · 새 창 열기</span>
          </a>
        `;
          })
          .join("")}
      </div>

      <p class="source-caption ext-links-footnote">${escapeHtml(block.footnote)}</p>
    </section>
  `;
}
