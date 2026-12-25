/**
 * 기본 보안 · 출력 문맥 검증 · 외부 URL 허용 정책 · 저장 상태 스키마 검증 모듈 (P1-05 / P1-06)
 * - 데이터 필드의 ID·숫자·URL 타입을 출력 전에 이중 검증
 * - 외부 링크는 URL 파싱 후 HTTPS + 신뢰 가능한 공식/진학 원문 도메인 허용 정책 적용
 * - 출처 URL에 문제가 있으면 링크 생성 대신 안전 안내 텍스트로 대체
 * - 민간 사설 사이트(jinhak.com) 혼동 링크 차단
 */

import { escapeHtml } from "../icons.js";

const TRUSTED_SUFFIXES = [
  ".ac.kr",
  ".go.kr",
  ".or.kr",
  ".re.kr",
  ".hs.kr",
  ".ms.kr",
  ".sc.kr",
];

const TRUSTED_EXACT_OR_SUBDOMAINS = [
  "adiga.kr",
  "jinhak.or.kr",
  "kcue.or.kr",
  "jnue.kr",
  "handong.edu",
  "dongguk.edu",
  "skku.edu",
  "jinhak.esteacher.kr",
  "jinhakapply.com",
  "uwayapply.com",
];

const BLOCKED_HOSTS = new Set([
  "jinhak.com",
  "www.jinhak.com",
]);

export function isTrustedAdmissionsHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/\.$/, "");
  if (!h || h.includes("..") || BLOCKED_HOSTS.has(h)) return false;
  if (TRUSTED_SUFFIXES.some((suf) => h.endsWith(suf))) return true;
  if (TRUSTED_EXACT_OR_SUBDOMAINS.some((dom) => h === dom || h.endsWith(`.${dom}`))) return true;
  return false;
}

/**
 * 외부 URL 검증 (프로토콜 HTTPS 강제 + 자격증명/비표준 포트 차단 + 신뢰 도메인 허용 정책)
 */
export function validateExternalUrl(rawUrl, options = {}) {
  const str = String(rawUrl || "").trim();
  if (!str) {
    return { allowed: false, url: null, hostname: null, reason: "출처 URL이 비어 있어요" };
  }

  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    return { allowed: false, url: null, hostname: null, reason: "올바른 URL 형식이 아니에요" };
  }

  if (parsed.protocol !== "https:") {
    return {
      allowed: false,
      url: null,
      hostname: parsed.hostname || null,
      reason: "HTTPS 프로토콜이 아닌 링크는 보안상 차단해요",
    };
  }

  if (parsed.username || parsed.password) {
    return { allowed: false, url: null, hostname: parsed.hostname, reason: "인증 정보가 포함된 URL은 차단해요" };
  }

  if (parsed.port && parsed.port !== "443") {
    return { allowed: false, url: null, hostname: parsed.hostname, reason: "비표준 포트 URL은 차단해요" };
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) {
    return { allowed: false, url: null, hostname: host, reason: "공식 교육기관이 아닌 사설 도메인은 차단해요" };
  }

  if (options.skipDomainCheck !== true && !isTrustedAdmissionsHost(host)) {
    return {
      allowed: false,
      url: null,
      hostname: host,
      reason: `공식 입학처·공공 진학 도메인 외 출처(${host}) — 직접 링크 비활성화`,
    };
  }

  const cleanHref =
    !str.endsWith("/") && parsed.pathname === "/" && !parsed.search && !parsed.hash
      ? parsed.href.replace(/\/$/, "")
      : parsed.href;

  return {
    allowed: true,
    url: cleanHref,
    hostname: host,
    reason: null,
  };
}

/**
 * 안전 검증을 통과한 경우에만 <a> 링크를 생성, 실패 시 평문 안내 스팬 반환
 */
export function renderSafeExternalLink(rawUrl, label, opts = {}) {
  const v = validateExternalUrl(rawUrl, opts);
  if (!v.allowed) {
    const fallback = opts.fallbackText || "원문 링크 미검증(직접 확인)";
    return `<span class="source-untrusted" title="${escapeHtml(v.reason || "")}">${escapeHtml(fallback)}</span>`;
  }
  const cls = opts.className ? ` class="${escapeHtml(opts.className)}"` : "";
  const aria = opts.ariaLabel ? ` aria-label="${escapeHtml(opts.ariaLabel)}"` : "";
  const dataExt = opts.dataExtId ? ` data-ext-id="${escapeHtml(opts.dataExtId)}"` : "";
  const contentHtml = opts.innerHtml != null ? opts.innerHtml : escapeHtml(label);
  return `<a${cls} href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer"${aria}${dataExt}>${contentHtml}</a>`;
}

export function sanitizeRowId(id) {
  const s = String(id || "").trim();
  return /^(susi|jeongsi)_[A-Za-z0-9_-]{1,40}$/.test(s) ? s : null;
}

export function sanitizeUnivId(id) {
  const s = String(id || "").trim();
  return /^u_[A-Za-z0-9_-]{1,20}$/.test(s) ? s : null;
}

export function sanitizeFiniteNumber(val, min, max, fallback = null) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  if (typeof min === "number" && n < min) return min;
  if (typeof max === "number" && n > max) return max;
  return n;
}

/**
 * localStorage 등에서 읽어온 사용자 상태를 스키마 검증·복구한다. (P1-05)
 * 잘못된 타입(예: savedIds가 문자열/객체/숫자 등)이 들어와도 앱이 깨지지 않게 정제한다.
 */
export function sanitizeStoredState(raw, defaultState) {
  const out = structuredClone(defaultState);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { state: out, recovered: raw != null };
  }

  let recovered = false;

  if (raw.scale === "5" || raw.scale === "9") {
    out.scale = raw.scale;
  } else if (raw.scale !== undefined) {
    recovered = true;
  }

  const validGradeYears = ["중3", "고1", "고2-1", "고2-여름", "고2-2", "고3"];
  if (typeof raw.gradeYear === "string" && validGradeYears.includes(raw.gradeYear)) {
    out.gradeYear = raw.gradeYear;
  }

  if (raw.track === "문과" || raw.track === "이과") {
    out.track = raw.track;
  }

  // 체제별 별도 입력 내신 복원 (조용한 교차 재사용 방지)
  const g5 = sanitizeFiniteNumber(raw.gpaByScale?.["5"] ?? (out.scale === "5" ? raw.gpa : null), 1.0, 5.0, null);
  const g9 = sanitizeFiniteNumber(raw.gpaByScale?.["9"] ?? (out.scale === "9" ? raw.gpa : null), 1.0, 9.0, null);
  out.gpaByScale = { "5": g5, "9": g9 };
  out.gpa = out.scale === "5" ? g5 : g9;

  const pctVal = sanitizeFiniteNumber(raw.pct, 0, 100, defaultState.pct);
  out.pct = pctVal;

  const engVal = sanitizeFiniteNumber(raw.engGrade, 1, 9, defaultState.engGrade);
  out.engGrade = engVal !== null ? Math.round(engVal) : defaultState.engGrade;

  if (raw.subjPct && typeof raw.subjPct === "object") {
    out.subjPct = {
      kor: sanitizeFiniteNumber(raw.subjPct.kor, 0, 100, defaultState.subjPct.kor),
      math: sanitizeFiniteNumber(raw.subjPct.math, 0, 100, defaultState.subjPct.math),
      inq: sanitizeFiniteNumber(raw.subjPct.inq, 0, 100, defaultState.subjPct.inq),
    };
  }

  // savedIds 엄격 검증 (배열 아닌 타입·이상 ID 회복)
  if (Array.isArray(raw.savedIds)) {
    const cleanIds = [];
    const seen = new Set();
    for (const item of raw.savedIds) {
      const clean = sanitizeRowId(item);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        cleanIds.push(clean);
        if (cleanIds.length >= 8) break;
      } else {
        recovered = true;
      }
    }
    out.savedIds = cleanIds;
  } else if (raw.savedIds !== undefined) {
    recovered = true;
    out.savedIds = [];
  }

  // compareIds 검증 (최대 4개)
  if (Array.isArray(raw.compareIds)) {
    const cleanCompare = [];
    const seen = new Set();
    for (const item of raw.compareIds) {
      const clean = sanitizeRowId(item);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        cleanCompare.push(clean);
        if (cleanCompare.length >= 4) break;
      }
    }
    out.compareIds = cleanCompare;
  }

  if (typeof raw.persistSensitiveScores === "boolean") {
    out.persistSensitiveScores = raw.persistSensitiveScores;
  }

  if (raw.susiFilter && typeof raw.susiFilter === "object") {
    out.susiFilter = {
      ...out.susiFilter,
      region: typeof raw.susiFilter.region === "string" ? raw.susiFilter.region : "전체",
      admType: typeof raw.susiFilter.admType === "string" ? raw.susiFilter.admType : "전체",
      year: typeof raw.susiFilter.year === "string" ? raw.susiFilter.year : "전체",
      tier: typeof raw.susiFilter.tier === "string" ? raw.susiFilter.tier : "전체",
      onlyMyTrack: typeof raw.susiFilter.onlyMyTrack === "boolean" ? raw.susiFilter.onlyMyTrack : true,
      query: typeof raw.susiFilter.query === "string" ? raw.susiFilter.query.slice(0, 80) : "",
    };
  }

  if (raw.jeongsiFilter && typeof raw.jeongsiFilter === "object") {
    out.jeongsiFilter = {
      ...out.jeongsiFilter,
      region: typeof raw.jeongsiFilter.region === "string" ? raw.jeongsiFilter.region : "전체",
      group: typeof raw.jeongsiFilter.group === "string" ? raw.jeongsiFilter.group : "전체",
      year: typeof raw.jeongsiFilter.year === "string" ? raw.jeongsiFilter.year : "전체",
      tier: typeof raw.jeongsiFilter.tier === "string" ? raw.jeongsiFilter.tier : "전체",
      onlyMyTrack: typeof raw.jeongsiFilter.onlyMyTrack === "boolean" ? raw.jeongsiFilter.onlyMyTrack : true,
      query: typeof raw.jeongsiFilter.query === "string" ? raw.jeongsiFilter.query.slice(0, 80) : "",
    };
  }

  if (raw.conv && typeof raw.conv === "object") {
    out.conv = {
      mode: ["rank", "5to9", "9to5"].includes(raw.conv.mode) ? raw.conv.mode : out.conv.mode,
      val5: sanitizeFiniteNumber(raw.conv.val5, 1, 5, out.conv.val5),
      val9: sanitizeFiniteNumber(raw.conv.val9, 1, 9, out.conv.val9),
      rank: Math.round(sanitizeFiniteNumber(raw.conv.rank, 1, 5000, out.conv.rank)),
      total: Math.round(sanitizeFiniteNumber(raw.conv.total, 1, 5000, out.conv.total)),
      tieCount: Math.round(sanitizeFiniteNumber(raw.conv.tieCount, 1, 5000, out.conv.tieCount || 1)),
      unrecorded: Boolean(raw.conv.unrecorded),
    };
  }

  if (raw.strategy && typeof raw.strategy === "object") {
    out.strategy = {
      ...out.strategy,
      targetZone: ["지방·전국", "수도권·인서울"].includes(raw.strategy.targetZone)
        ? raw.strategy.targetZone
        : out.strategy.targetZone,
      mockBetterThanGpa: Boolean(raw.strategy.mockBetterThanGpa),
      jeongsiRoute: ["susi_only", "keep_open", "jeongsi_fixed"].includes(raw.strategy.jeongsiRoute)
        ? raw.strategy.jeongsiRoute
        : out.strategy.jeongsiRoute,
      scienceTrackHierarchyOk:
        typeof raw.strategy.scienceTrackHierarchyOk === "boolean"
          ? raw.strategy.scienceTrackHierarchyOk
          : out.strategy.scienceTrackHierarchyOk,
      careerElectivesCount: Math.round(
        sanitizeFiniteNumber(raw.strategy.careerElectivesCount, 0, 10, out.strategy.careerElectivesCount)
      ),
      tookGeometryAndCalc2:
        typeof raw.strategy.tookGeometryAndCalc2 === "boolean"
          ? raw.strategy.tookGeometryAndCalc2
          : out.strategy.tookGeometryAndCalc2,
      selectedSeoulInquiryUnivs: Array.isArray(raw.strategy.selectedSeoulInquiryUnivs)
        ? raw.strategy.selectedSeoulInquiryUnivs.filter((x) => typeof x === "string").slice(0, 14)
        : [],
    };
  }

  return { state: out, recovered };
}

/**
 * 데이터셋 JSON 로드 후 런타임 스키마 검증 (P1-05 / P1-06)
 */
export function validateDatasetSchema(datasetKey, payload) {
  if (payload == null || typeof payload !== "object") {
    return { valid: false, error: `${datasetKey}: JSON 객체/배열이 아닙니다.` };
  }

  switch (datasetKey) {
    case "universities":
      if (!Array.isArray(payload) || payload.length === 0) {
        return { valid: false, error: "universities: 비어 있거나 배열이 아닙니다." };
      }
      if (!payload[0].id || !payload[0].name || !payload[0].region) {
        return { valid: false, error: "universities: 필수 필드(id, name, region)가 누락되었습니다." };
      }
      return { valid: true };

    case "cutoffsMeta":
      if (Array.isArray(payload) || typeof payload.susiTotal !== "number" || typeof payload.jeongsiTotal !== "number") {
        return { valid: false, error: "cutoffsMeta: 메타 통계 구조가 올바르지 않습니다." };
      }
      return { valid: true };

    case "susi":
    case "jeongsi":
      if (!Array.isArray(payload)) {
        return { valid: false, error: `${datasetKey}: 배열 형식이 아닙니다.` };
      }
      if (payload.length > 0 && (!payload[0].id || !payload[0].univId || !payload[0].dept)) {
        return { valid: false, error: `${datasetKey}: 필수 필드(id, univId, dept)가 누락되었습니다.` };
      }
      return { valid: true };

    case "inquiry2028":
      if (!Array.isArray(payload.universities)) {
        return { valid: false, error: "inquiry2028: universities 배열이 없습니다." };
      }
      return { valid: true };

    case "strategyRules":
      if (!Array.isArray(payload.decisions)) {
        return { valid: false, error: "strategyRules: decisions 배열이 없습니다." };
      }
      return { valid: true };

    case "recommendedSubjects":
      if (!Array.isArray(payload.entries)) {
        return { valid: false, error: "recommendedSubjects: entries 배열이 없습니다." };
      }
      return { valid: true };

    case "holisticReview":
      if (!Array.isArray(payload.universities) || !Array.isArray(payload.rows)) {
        return { valid: false, error: "holisticReview: universities/rows 배열이 없습니다." };
      }
      return { valid: true };

    case "calendarSchedule":
      if (!Array.isArray(payload.months) || payload.months.length !== 12) {
        return { valid: false, error: "calendarSchedule: 12개월 months 배열이 누락되었습니다." };
      }
      return { valid: true };

    default:
      return { valid: true };
  }
}
