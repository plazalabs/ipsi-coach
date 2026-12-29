/**
 * 기본 보안 · 출력 문맥 검증 · 외부 URL 허용 정책 · 전 행 스키마 검증 · 저장 상태 회복 모듈 (P1-05 / P1-06)
 * - 데이터 필드의 ID·숫자·URL·지표 단위/범위를 전 행 대상으로 엄격 검증
 * - 외부 링크는 URL 파싱 후 HTTPS + 신뢰 가능한 공식/진학 원문 도메인 허용 정책 적용
 * - 출처 URL에 문제가 있으면 링크 생성 대신 안전 안내 텍스트로 대체 (정책 우회 금지)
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
  "iphak.jcoresystem.kr",
  "www.namseoul.net",
  "ibsi.hnu.kr",
];

const BLOCKED_HOSTS = new Set([
  "jinhak.com",
  "www.jinhak.com",
]);

const VALID_METRIC_UNITS = new Set(["등급", "%", "점", "%p", "명"]);
const VALID_SUSI_TYPES = new Set(["교과", "학종", "논술", "실기", "실기·특기자"]);
const VALID_JEONGSI_GROUPS = new Set(["가", "나", "다", "군외", "미표기"]);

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
    const fallback = opts.fallbackText || "출처 링크 직접 확인 필요";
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
  return /^u_[A-Za-z0-9_~-]{1,32}$/.test(s) ? s : null;
}

export function sanitizeFiniteNumber(val, min, max, fallback = null) {
  if (val === null || val === undefined || val === "") return fallback;
  if (typeof val === "string" && val.trim() === "") return fallback;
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

  if (raw.scale === "5" || raw.scale === "9" || raw.scale === null) {
    out.scale = raw.scale;
  } else if (raw.scale !== undefined) {
    recovered = true;
  }

  const validGradeYears = ["", "중3", "고1", "고2-1", "고2-여름", "고2-2", "고3"];
  if (typeof raw.gradeYear === "string" && validGradeYears.includes(raw.gradeYear)) {
    out.gradeYear = raw.gradeYear;
  } else if (raw.gradeYear !== undefined) {
    recovered = true;
  }

  if (raw.track === "" || raw.track === "문과" || raw.track === "이과") {
    out.track = raw.track;
  } else if (raw.track !== undefined) {
    recovered = true;
  }

  // 체제별 별도 입력 내신 복원 (범위 밖 값은 미입력으로 처리, 조용한 교차 재사용 방지)
  const rawG5 = raw.gpaByScale?.["5"] ?? (out.scale === "5" ? raw.gpa : null);
  const rawG9 = raw.gpaByScale?.["9"] ?? (out.scale === "9" ? raw.gpa : null);
  const g5Num = rawG5 === null || rawG5 === undefined || rawG5 === "" ? null : Number(rawG5);
  const g9Num = rawG9 === null || rawG9 === undefined || rawG9 === "" ? null : Number(rawG9);
  const g5 = g5Num !== null && Number.isFinite(g5Num) && g5Num >= 1.0 && g5Num <= 5.0 ? Math.round(g5Num * 100) / 100 : null;
  const g9 = g9Num !== null && Number.isFinite(g9Num) && g9Num >= 1.0 && g9Num <= 9.0 ? Math.round(g9Num * 100) / 100 : null;
  if ((rawG5 != null && rawG5 !== "" && g5 === null) || (rawG9 != null && rawG9 !== "" && g9 === null)) {
    recovered = true;
  }
  out.gpaByScale = { "5": g5, "9": g9 };
  out.gpa = out.scale === "5" ? g5 : out.scale === "9" ? g9 : null;

  if (raw.pct !== undefined && raw.pct !== null && raw.pct !== "") {
    const pctVal = sanitizeFiniteNumber(raw.pct, 0, 100, null);
    if (pctVal === null) recovered = true;
    out.pct = pctVal;
  } else {
    out.pct = defaultState.pct;
  }

  if (raw.engGrade !== undefined && raw.engGrade !== null && raw.engGrade !== "") {
    const engVal = sanitizeFiniteNumber(raw.engGrade, 1, 9, null);
    if (engVal === null) recovered = true;
    out.engGrade = engVal !== null ? Math.round(engVal) : defaultState.engGrade;
  } else {
    out.engGrade = defaultState.engGrade;
  }

  if (raw.subjPct && typeof raw.subjPct === "object") {
    out.subjPct = {
      kor: sanitizeFiniteNumber(raw.subjPct.kor, 0, 100, defaultState.subjPct?.kor ?? null),
      math: sanitizeFiniteNumber(raw.subjPct.math, 0, 100, defaultState.subjPct?.math ?? null),
      inq: sanitizeFiniteNumber(raw.subjPct.inq, 0, 100, defaultState.subjPct?.inq ?? null),
    };
  }

  out.isExampleScoreMode = false;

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
      } else {
        recovered = true;
      }
    }
    out.compareIds = cleanCompare;
  } else if (raw.compareIds !== undefined) {
    recovered = true;
    out.compareIds = [];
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
      onlyMyTrack: typeof raw.susiFilter.onlyMyTrack === "boolean" ? raw.susiFilter.onlyMyTrack : out.susiFilter.onlyMyTrack,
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
      onlyMyTrack: typeof raw.jeongsiFilter.onlyMyTrack === "boolean" ? raw.jeongsiFilter.onlyMyTrack : out.jeongsiFilter.onlyMyTrack,
      query: typeof raw.jeongsiFilter.query === "string" ? raw.jeongsiFilter.query.slice(0, 80) : "",
    };
  }

  if (raw.conv && typeof raw.conv === "object") {
    const rank = Math.round(sanitizeFiniteNumber(raw.conv.rank, 1, 50000, out.conv.rank));
    const total = Math.round(sanitizeFiniteNumber(raw.conv.total, 1, 50000, out.conv.total));
    const tieCount = Math.round(sanitizeFiniteNumber(raw.conv.tieCount, 1, 50000, out.conv.tieCount || 1));
    const val5 = sanitizeFiniteNumber(raw.conv.val5, 1, 5, out.conv.val5);
    const val9 = sanitizeFiniteNumber(raw.conv.val9, 1, 9, out.conv.val9);
    out.conv = {
      mode: ["rank", "5to9", "9to5"].includes(raw.conv.mode) ? raw.conv.mode : out.conv.mode,
      rankSystem: raw.conv.rankSystem === "5" ? "5" : "9",
      val5,
      val9,
      val5Input: val5 != null ? val5.toFixed(2) : "",
      val9Input: val9 != null ? val9.toFixed(2) : "",
      rank,
      total,
      tieCount,
      rankInput: String(rank),
      tieInput: String(tieCount),
      totalInput: String(total),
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

function validateMetricsArray(metrics, kind, rowId) {
  if (!Array.isArray(metrics)) {
    return `${rowId}: metrics가 배열이 아닙니다.`;
  }
  for (let j = 0; j < metrics.length; j++) {
    const m = metrics[j];
    if (!m || typeof m !== "object") {
      return `${rowId}: metrics[${j}]가 객체가 아닙니다.`;
    }
    if (typeof m.statKind !== "string" || m.statKind.trim() === "") {
      return `${rowId}: metrics[${j}].statKind가 비어 있습니다.`;
    }
    if (typeof m.value !== "number" || !Number.isFinite(m.value)) {
      return `${rowId}: metrics[${j}].value가 유효한 숫자가 아닙니다.`;
    }
    if (typeof m.unit !== "string" || !VALID_METRIC_UNITS.has(m.unit)) {
      return `${rowId}: metrics[${j}].unit(${String(m.unit)})이 허용 단위가 아닙니다.`;
    }
    if (m.unit === "등급" && (m.value < 1 || m.value > 9)) {
      return `${rowId}: metrics[${j}] 등급 범위(1~9) 이탈 (${m.value})`;
    }
    if (m.unit === "%" && (m.value < 0 || m.value > 100)) {
      return `${rowId}: metrics[${j}] 백분위 범위(0~100) 이탈 (${m.value})`;
    }
    if (m.unit === "점") {
      if (m.value < 0) return `${rowId}: metrics[${j}] 점수 음수 (${m.value})`;
      if (typeof m.scaleMax === "number" && Number.isFinite(m.scaleMax) && m.value > m.scaleMax + 1e-6) {
        return `${rowId}: metrics[${j}] 점수 만점(${m.scaleMax}) 초과 (${m.value})`;
      }
    }
    if (kind === "susi" && m.unit === "%") {
      return `${rowId}: 수시 행에 부적절한 백분위(%) 지표가 포함되었습니다.`;
    }
  }
  return null;
}

function validateChunkMetaArray(chunks, label) {
  if (!Array.isArray(chunks)) return `${label}: 청크 배열이 아닙니다.`;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (!c || typeof c !== "object") return `${label}[${i}]: 객체가 아닙니다.`;
    if (typeof c.file !== "string" || !c.file.startsWith("./data/")) {
      return `${label}[${i}]: 유효하지 않은 file 경로`;
    }
    if (typeof c.rows !== "number" || !Number.isInteger(c.rows) || c.rows <= 0) {
      return `${label}[${i}]: rows가 양의 정수가 아닙니다.`;
    }
    if (typeof c.bytes !== "number" || !Number.isInteger(c.bytes) || c.bytes <= 0) {
      return `${label}[${i}]: bytes가 양의 정수가 아닙니다.`;
    }
    if (c.sha256 !== undefined && (typeof c.sha256 !== "string" || !/^[0-9a-f]{64}$/i.test(c.sha256))) {
      return `${label}[${i}]: sha256 형식이 올바르지 않습니다.`;
    }
  }
  return null;
}

/**
 * 데이터셋 JSON 로드 후 전 행 엄격 런타임 스키마 검증 (P1-05 / P1-06)
 * - 첫 행만 검사하지 않고 뒤쪽 행의 필수 타입·지표 단위·범위·ID 의존성까지 전수 검사한다.
 */
export function validateDatasetSchema(datasetKey, payload, options = {}) {
  if (payload == null || typeof payload !== "object") {
    return { valid: false, error: `${datasetKey}: JSON 객체/배열이 아닙니다.` };
  }

  switch (datasetKey) {
    case "universities": {
      if (!Array.isArray(payload) || payload.length === 0) {
        return { valid: false, error: "universities: 비어 있거나 배열이 아닙니다." };
      }
      const seen = new Set();
      for (let i = 0; i < payload.length; i++) {
        const u = payload[i];
        if (!u || typeof u !== "object") {
          return { valid: false, error: `universities[${i}]: 객체가 아닙니다.` };
        }
        const uid = sanitizeUnivId(u.id);
        if (!uid) {
          return { valid: false, error: `universities[${i}]: 잘못된 대학 ID(${String(u.id)})` };
        }
        if (seen.has(uid)) {
          return { valid: false, error: `universities[${i}]: 중복 대학 ID(${uid})` };
        }
        seen.add(uid);
        if (typeof u.name !== "string" || !u.name.trim() || typeof u.region !== "string" || !u.region.trim()) {
          return { valid: false, error: `universities[${i}](${uid}): 필수 필드(name, region) 누락` };
        }
      }
      return { valid: true };
    }

    case "cutoffsMeta": {
      if (Array.isArray(payload) || typeof payload.susiTotal !== "number" || typeof payload.jeongsiTotal !== "number") {
        return { valid: false, error: "cutoffsMeta: 메타 통계 구조가 올바르지 않습니다." };
      }
      if (payload.susiChunks !== undefined) {
        const err = validateChunkMetaArray(payload.susiChunks, "cutoffsMeta.susiChunks");
        if (err) return { valid: false, error: err };
      }
      if (payload.jeongsiChunks !== undefined) {
        const err = validateChunkMetaArray(payload.jeongsiChunks, "cutoffsMeta.jeongsiChunks");
        if (err) return { valid: false, error: err };
      }
      return { valid: true };
    }

    case "susi":
    case "jeongsi": {
      if (!Array.isArray(payload)) {
        return { valid: false, error: `${datasetKey}: 배열 형식이 아닙니다.` };
      }
      const expectedPrefix = `${datasetKey}_`;
      const validUnivIds = options.validUnivIds instanceof Set && options.validUnivIds.size > 0 ? options.validUnivIds : null;
      const seenIds = new Set();

      for (let i = 0; i < payload.length; i++) {
        const row = payload[i];
        if (!row || typeof row !== "object") {
          return { valid: false, error: `${datasetKey}[${i}]: 행이 객체가 아닙니다.` };
        }
        const rid = sanitizeRowId(row.id);
        if (!rid || !rid.startsWith(expectedPrefix)) {
          return { valid: false, error: `${datasetKey}[${i}]: 유효하지 않은 id(${String(row.id)})` };
        }
        if (seenIds.has(rid)) {
          return { valid: false, error: `${datasetKey}[${i}]: 중복 id(${rid})` };
        }
        seenIds.add(rid);

        const uid = sanitizeUnivId(row.univId);
        if (!uid) {
          return { valid: false, error: `${datasetKey}[${i}](${rid}): 유효하지 않은 univId(${String(row.univId)})` };
        }
        if (validUnivIds && !validUnivIds.has(uid)) {
          return { valid: false, error: `${datasetKey}[${i}](${rid}): 알 수 없는 univId 참조(${uid})` };
        }
        if (typeof row.dept !== "string" || !row.dept.trim()) {
          return { valid: false, error: `${datasetKey}[${i}](${rid}): dept 누락` };
        }
        if (typeof row.univName !== "string" || !row.univName.trim()) {
          return { valid: false, error: `${datasetKey}[${i}](${rid}): univName 누락` };
        }
        if (typeof row.year !== "number" || !Number.isInteger(row.year) || row.year < 2020 || row.year > 2030) {
          return { valid: false, error: `${datasetKey}[${i}](${rid}): 유효하지 않은 year(${String(row.year)})` };
        }

        if (datasetKey === "susi") {
          if (typeof row.admissionType !== "string" || !VALID_SUSI_TYPES.has(row.admissionType)) {
            return { valid: false, error: `susi[${i}](${rid}): 유효하지 않은 admissionType(${String(row.admissionType)})` };
          }
          if (row.cut50 !== null && row.cut50 !== undefined && (typeof row.cut50 !== "number" || !Number.isFinite(row.cut50) || row.cut50 < 1 || row.cut50 > 9)) {
            return { valid: false, error: `susi[${i}](${rid}): cut50 범위 오류(${String(row.cut50)})` };
          }
          if (row.cut70 !== null && row.cut70 !== undefined && (typeof row.cut70 !== "number" || !Number.isFinite(row.cut70) || row.cut70 < 1 || row.cut70 > 9)) {
            return { valid: false, error: `susi[${i}](${rid}): cut70 범위 오류(${String(row.cut70)})` };
          }
        } else {
          if (typeof row.group !== "string" || !VALID_JEONGSI_GROUPS.has(row.group)) {
            return { valid: false, error: `jeongsi[${i}](${rid}): 유효하지 않은 group(${String(row.group)})` };
          }
          if (row.cut50 !== null && row.cut50 !== undefined && (typeof row.cut50 !== "number" || !Number.isFinite(row.cut50) || row.cut50 < 0 || row.cut50 > 100)) {
            return { valid: false, error: `jeongsi[${i}](${rid}): cut50 범위 오류(${String(row.cut50)})` };
          }
          if (row.cut70 !== null && row.cut70 !== undefined && (typeof row.cut70 !== "number" || !Number.isFinite(row.cut70) || row.cut70 < 0 || row.cut70 > 100)) {
            return { valid: false, error: `jeongsi[${i}](${rid}): cut70 범위 오류(${String(row.cut70)})` };
          }
        }

        if (row.metrics !== undefined) {
          const mErr = validateMetricsArray(row.metrics, datasetKey, rid);
          if (mErr) return { valid: false, error: mErr };
        }
      }
      return { valid: true };
    }

    case "inquiry2028": {
      if (!Array.isArray(payload.universities)) {
        return { valid: false, error: "inquiry2028: universities 배열이 없습니다." };
      }
      for (let i = 0; i < payload.universities.length; i++) {
        const u = payload.universities[i];
        const nm = u?.name || u?.univName;
        if (!u || typeof u !== "object" || typeof nm !== "string" || !nm.trim()) {
          return { valid: false, error: `inquiry2028.universities[${i}]: 필수 대학명(name) 누락` };
        }
      }
      return { valid: true };
    }

    case "strategyRules": {
      if (!Array.isArray(payload.decisions)) {
        return { valid: false, error: "strategyRules: decisions 배열이 없습니다." };
      }
      for (let i = 0; i < payload.decisions.length; i++) {
        const d = payload.decisions[i];
        if (!d || typeof d !== "object" || typeof d.id !== "string") {
          return { valid: false, error: `strategyRules.decisions[${i}]: 필수 id 누락` };
        }
      }
      return { valid: true };
    }

    case "recommendedSubjects": {
      if (!Array.isArray(payload.entries)) {
        return { valid: false, error: "recommendedSubjects: entries 배열이 없습니다." };
      }
      for (let i = 0; i < payload.entries.length; i++) {
        const e = payload.entries[i];
        if (!e || typeof e !== "object" || typeof e.univName !== "string" || typeof e.dept !== "string") {
          return { valid: false, error: `recommendedSubjects.entries[${i}]: 필수 univName/dept 누락` };
        }
      }
      return { valid: true };
    }

    case "holisticReview": {
      if (!Array.isArray(payload.universities) || !Array.isArray(payload.rows)) {
        return { valid: false, error: "holisticReview: universities/rows 배열이 없습니다." };
      }
      for (let i = 0; i < payload.universities.length; i++) {
        const u = payload.universities[i];
        if (!u || typeof u !== "object" || typeof u.univLabel !== "string") {
          return { valid: false, error: `holisticReview.universities[${i}]: univLabel 누락` };
        }
      }
      for (let i = 0; i < payload.rows.length; i++) {
        const r = payload.rows[i];
        if (!r || typeof r !== "object" || typeof r.element !== "string") {
          return { valid: false, error: `holisticReview.rows[${i}]: element 누락` };
        }
      }
      return { valid: true };
    }

    case "calendarSchedule": {
      if (!Array.isArray(payload.months) || payload.months.length !== 12) {
        return { valid: false, error: "calendarSchedule: 12개월 months 배열이 누락되었습니다." };
      }
      for (let i = 0; i < payload.months.length; i++) {
        const m = payload.months[i];
        if (!m || typeof m !== "object" || typeof m.month !== "number" || !m.tasks || !Array.isArray(m.commonEvents)) {
          return { valid: false, error: `calendarSchedule.months[${i}]: 월별 필수 구조 누락` };
        }
      }
      return { valid: true };
    }

    case "officialRequirements2027": {
      if (!payload.meta || typeof payload.meta !== "object") {
        return { valid: false, error: "officialRequirements2027: meta 구조가 누락되었습니다." };
      }
      if (!Array.isArray(payload.chunks) || payload.chunks.length === 0) {
        return { valid: false, error: "officialRequirements2027: chunks 매니페스트가 누락되었습니다." };
      }
      if (!payload.sources || typeof payload.sources !== "object" || Array.isArray(payload.sources)) {
        return { valid: false, error: "officialRequirements2027: sources 사전이 누락되었습니다." };
      }
      if (!payload.campusToChunk || typeof payload.campusToChunk !== "object") {
        return { valid: false, error: "officialRequirements2027: campusToChunk 매핑이 누락되었습니다." };
      }
      if (payload.meta.admissionYear !== 2027 || typeof payload.meta.totalKeys !== "number" || payload.meta.totalKeys <= 0) {
        return { valid: false, error: "officialRequirements2027: admissionYear/totalKeys 메타가 올바르지 않습니다." };
      }
      let sumKeys = 0;
      for (let i = 0; i < payload.chunks.length; i++) {
        const c = payload.chunks[i];
        if (!c || typeof c !== "object" || typeof c.file !== "string" || !c.file.startsWith("./data/")) {
          return { valid: false, error: `officialRequirements2027.chunks[${i}]: 유효하지 않은 file 경로` };
        }
        if (typeof c.keys !== "number" || !Number.isInteger(c.keys) || c.keys <= 0) {
          return { valid: false, error: `officialRequirements2027.chunks[${i}]: keys가 양의 정수가 아닙니다.` };
        }
        if (typeof c.bytes !== "number" || !Number.isInteger(c.bytes) || c.bytes <= 0) {
          return { valid: false, error: `officialRequirements2027.chunks[${i}]: bytes가 양의 정수가 아닙니다.` };
        }
        if (c.sha256 !== undefined && (typeof c.sha256 !== "string" || !/^[0-9a-f]{64}$/i.test(c.sha256))) {
          return { valid: false, error: `officialRequirements2027.chunks[${i}]: sha256 형식이 올바르지 않습니다.` };
        }
        sumKeys += c.keys;
      }
      if (sumKeys !== payload.meta.totalKeys) {
        return { valid: false, error: `officialRequirements2027: 청크 키 합계(${sumKeys})와 meta.totalKeys(${payload.meta.totalKeys}) 불일치` };
      }
      return { valid: true };
    }

    case "officialRequirements2027Index": {
      if (payload.admissionYear !== 2027 || !Array.isArray(payload.majors) || payload.majors.length === 0) {
        return { valid: false, error: "officialRequirements2027Index: majors 배열이 누락되었습니다." };
      }
      const validCat = new Set(["verified_complete", "verified_some"]);
      for (let i = 0; i < payload.majors.length; i++) {
        const m = payload.majors[i];
        if (!Array.isArray(m) || m.length < 5) {
          return { valid: false, error: `officialRequirements2027Index.majors[${i}]: 배열 구조 오류` };
        }
        if (!sanitizeUnivId(m[0]) || typeof m[1] !== "string" || !m[1].trim() || !Array.isArray(m[4])) {
          return { valid: false, error: `officialRequirements2027Index.majors[${i}]: campusId/dept/tracks 오류` };
        }
        for (let j = 0; j < m[4].length; j++) {
          const t = m[4][j];
          if (!Array.isArray(t) || t.length < 4 || !validCat.has(t[3])) {
            return { valid: false, error: `officialRequirements2027Index.majors[${i}].tracks[${j}]: catalogStatus 오류` };
          }
        }
      }
      return { valid: true };
    }

    case "officialRequirements2027Chunk": {
      if (payload.admissionYear !== 2027 || !Array.isArray(payload.factNames) || !Array.isArray(payload.factPool) || !Array.isArray(payload.records)) {
        return { valid: false, error: "officialRequirements2027Chunk: 필수 구조(factNames/factPool/records) 누락" };
      }
      const validCat = new Set(["verified_complete", "verified_some"]);
      const validFactSt = new Set(["verified", "not_applicable", "unknown"]);
      for (let i = 0; i < payload.factPool.length; i++) {
        const fp = payload.factPool[i];
        if (!fp || typeof fp !== "object" || !validFactSt.has(fp.s)) {
          return { valid: false, error: `officialRequirements2027Chunk.factPool[${i}]: 잘못된 fact status` };
        }
      }
      const seenKeys = new Set();
      for (let i = 0; i < payload.records.length; i++) {
        const r = payload.records[i];
        if (!r || !Array.isArray(r.k) || r.k.length !== 6 || !Array.isArray(r.f) || r.f.length !== payload.factNames.length) {
          return { valid: false, error: `officialRequirements2027Chunk.records[${i}]: 키/팩트 배열 길이 오류` };
        }
        if (!sanitizeUnivId(r.k[0]) || r.k[3] !== 2027 || !validCat.has(r.cs)) {
          return { valid: false, error: `officialRequirements2027Chunk.records[${i}]: campusId/year/catalogStatus 오류` };
        }
        const kStr = r.k.join("|");
        if (seenKeys.has(kStr)) {
          return { valid: false, error: `officialRequirements2027Chunk.records[${i}]: 중복 6-튜플 키(${kStr})` };
        }
        seenKeys.add(kStr);
        for (let j = 0; j < r.f.length; j++) {
          const idx = r.f[j];
          if (!Number.isInteger(idx) || idx < 0 || idx >= payload.factPool.length) {
            return { valid: false, error: `officialRequirements2027Chunk.records[${i}]: factPool 인덱스 범위 초과` };
          }
        }
      }
      return { valid: true };
    }

    default:
      return { valid: true };
  }
}
