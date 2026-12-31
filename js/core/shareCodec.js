/**
 * 공유 링크(#share=...) 생성·복원 모듈 (성적 기본 제외 + 구형 #share= 호환)
 */

import { to5 } from "./lampTree.js";

export const SHARE_PRIVACY_WARNING =
  "공유 링크는 서버로 전송되지 않지만, 링크를 받은 사람이 복사하거나 메신저·브라우저 기록에 남을 수 있습니다. 성적은 처음부터 빠져 있으며, 넣을 때만 한 번 더 확인합니다.";

function parseStrictNumber(raw) {
  if (raw == null) return null;
  const t = String(raw).trim();
  if (!t || !/^[+-]?\d+(?:\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function sanitizeKey(raw) {
  return String(raw || "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 120);
}

/**
 * 상담 요약 공유 파라미터 생성 (기본: 성적 제외, 담은 목록만)
 */
export function encodeShareFragment(payload = {}, options = {}) {
  const includeScores = options.includeScores === true;
  const params = new URLSearchParams();
  params.set("v", "3");

  const keys = Array.isArray(payload.consultKeys)
    ? payload.consultKeys.map(sanitizeKey).filter(Boolean).slice(0, 6)
    : [];
  if (keys.length > 0) {
    params.set("keys", keys.join("~"));
  }

  if (includeScores) {
    if (typeof payload.g5 === "number" && Number.isFinite(payload.g5) && payload.g5 >= 1 && payload.g5 <= 5) {
      params.set("sc", "5");
      params.set("gpa", payload.g5.toFixed(2));
    }
    if (typeof payload.pct === "number" && Number.isFinite(payload.pct) && payload.pct >= 0 && payload.pct <= 100) {
      params.set("pct", payload.pct.toFixed(1));
    }
  }
  return params.toString();
}

export function buildShareLink(baseUrl, payload = {}, options = {}) {
  const cleanBase = String(baseUrl || "").split(/[?#]/)[0];
  return `${cleanBase}#share=${encodeShareFragment(payload, options)}`;
}

/**
 * 신형(#share=v=3&keys=...) 및 구형(#share=v=2&ids=...&sc=5&gpa=...) 모두 안전 복원
 */
export function decodeShareFragment(rawInput) {
  const raw = String(rawInput || "").trim();
  let qs = raw;
  if (qs.startsWith("#share=")) qs = qs.slice("#share=".length);
  else if (qs.startsWith("#")) qs = qs.slice(1);
  if (qs.startsWith("share=")) qs = qs.slice("share=".length);

  const params = new URLSearchParams(qs);
  const out = {
    consultKeys: [],
    legacyIds: [],
    g5: null,
    pct: null,
    scale: null,
    containsScores: false,
    hasData: false,
  };

  if (params.has("keys")) {
    out.consultKeys = params
      .get("keys")
      .split("~")
      .map(sanitizeKey)
      .filter(Boolean)
      .slice(0, 6);
    if (out.consultKeys.length > 0) out.hasData = true;
  }

  if (params.has("ids")) {
    out.legacyIds = params
      .get("ids")
      .split(",")
      .map(sanitizeKey)
      .filter(Boolean)
      .slice(0, 8);
    if (out.legacyIds.length > 0) out.hasData = true;
  }

  const sc = params.get("sc");
  if (sc === "5" || sc === "9") out.scale = sc;

  if (params.has("gpa")) {
    const n = parseStrictNumber(params.get("gpa"));
    const maxG = out.scale === "5" ? 5 : 9;
    if (n != null && n >= 1 && n <= maxG) {
      out.g5 = out.scale === "9" ? to5(n) : Math.round(n * 100) / 100;
      out.containsScores = true;
      out.hasData = true;
    }
  }

  if (params.has("pct")) {
    const n = parseStrictNumber(params.get("pct"));
    if (n != null && n >= 0 && n <= 100) {
      out.pct = Math.round(n * 10) / 10;
      out.containsScores = true;
      out.hasData = true;
    }
  }

  return out;
}
