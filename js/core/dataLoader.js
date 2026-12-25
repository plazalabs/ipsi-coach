/**
 * 대용량 입결 JSON 분할 로딩 · 스키마 검증 · 부분 실패 격리 로더 모듈 (P1-05)
 * - 개별 데이터 파일(예: 달력 JSON) 단독 실패 시 전체 앱 차단 금지, 해당 메뉴만 부분 실패 + 재시도 안내
 * - HTTP 상태·JSON 파싱·스키마 검증을 모든 fetch에 적용
 * - 5↔9 환산기·용어사전 등 로컬 기능은 네트워크 실패와 무관하게 정상 동작 유지
 */

import { validateDatasetSchema } from "./security.js";

const SUSI_TYPE_CANONICAL = {
  교과: "교과",
  학종: "학종",
  논술: "논술",
  실기: "실기",
  "실기·특기자": "실기",
  특기자: "실기",
};

export const CORE_DATASET_SPECS = Object.freeze([
  { key: "universities", url: "./data/universities.json", label: "전국 대학 목록" },
  { key: "cutoffsMeta", url: "./data/cutoffs-meta.json", label: "입결 분할 매니페스트" },
  { key: "inquiry2028", url: "./data/inquiry-2028.json", label: "2028 탐구 참고표" },
  { key: "strategyRules", url: "./data/strategy-rules.json", label: "전략 진단 규칙" },
  { key: "recommendedSubjects", url: "./data/recommended-subjects-2028.json", label: "2028 권장과목" },
  { key: "holisticReview", url: "./data/holistic-review-2027.json", label: "2027 학종 서류평가" },
  { key: "calendarSchedule", url: "./data/calendar-schedule.json", label: "학생부·입시 달력" },
]);

export function normalizeSusiChunkType(susiType) {
  return SUSI_TYPE_CANONICAL[susiType] || null;
}

export async function defaultFetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} (${url})`);
  }
  const ct = res.headers?.get?.("content-type") || "";
  if (ct && !ct.includes("json") && !ct.includes("text/plain") && !ct.includes("octet-stream")) {
    throw new Error(`예상치 못한 응답 형식(${ct}): ${url}`);
  }
  return res.json();
}

export async function fetchValidatedJson(url, datasetKey, fetchFn = defaultFetchJson) {
  const json = await fetchFn(url);
  const check = validateDatasetSchema(datasetKey, json);
  if (!check.valid) {
    throw new Error(`데이터 스키마 오류 — ${check.error}`);
  }
  return json;
}

export function createInitialLoadStatus() {
  const status = {
    susi: { status: "idle", error: null },
    jeongsi: { status: "idle", error: null },
  };
  for (const spec of CORE_DATASET_SPECS) {
    status[spec.key] = { status: "idle", error: null, url: spec.url, label: spec.label };
  }
  return status;
}

/**
 * 핵심 경량 데이터셋을 독립적으로(Promise.allSettled) 적재해 부분 실패를 격리한다.
 * 예: calendar-schedule.json이 404여도 universities/cutoffsMeta/트리/수시/정시는 정상 동작.
 */
export async function loadCoreDatasets(dataRef, statusRef, fetchFn = defaultFetchJson) {
  const tasks = CORE_DATASET_SPECS.map(async (spec) => {
    statusRef[spec.key] = { status: "loading", error: null, url: spec.url, label: spec.label };
    try {
      const payload = await fetchValidatedJson(spec.url, spec.key, fetchFn);
      dataRef[spec.key] = payload;
      statusRef[spec.key] = {
        status: "ready",
        error: null,
        url: spec.url,
        label: spec.label,
        loadedAt: new Date().toISOString(),
      };
      return { key: spec.key, ok: true };
    } catch (err) {
      dataRef[spec.key] = spec.key === "universities" ? [] : null;
      statusRef[spec.key] = {
        status: "error",
        error: err?.message || String(err),
        url: spec.url,
        label: spec.label,
      };
      return { key: spec.key, ok: false, error: err?.message || String(err) };
    }
  });

  const settled = await Promise.all(tasks);
  return {
    loadedKeys: settled.filter((r) => r.ok).map((r) => r.key),
    failedKeys: settled.filter((r) => !r.ok).map((r) => ({ key: r.key, error: r.error })),
  };
}

/**
 * 실패한 단일 핵심 데이터셋 재시도
 */
export async function retryCoreDataset(datasetKey, dataRef, statusRef, fetchFn = defaultFetchJson) {
  const spec = CORE_DATASET_SPECS.find((s) => s.key === datasetKey);
  if (!spec) return { ok: false, error: `알 수 없는 데이터셋: ${datasetKey}` };
  statusRef[spec.key] = { status: "loading", error: null, url: spec.url, label: spec.label };
  try {
    const payload = await fetchValidatedJson(spec.url, spec.key, fetchFn);
    dataRef[spec.key] = payload;
    statusRef[spec.key] = {
      status: "ready",
      error: null,
      url: spec.url,
      label: spec.label,
      loadedAt: new Date().toISOString(),
    };
    return { ok: true };
  } catch (err) {
    statusRef[spec.key] = {
      status: "error",
      error: err?.message || String(err),
      url: spec.url,
      label: spec.label,
    };
    return { ok: false, error: err?.message || String(err) };
  }
}

export function createChunkLoader(dataRef, fetchJson = defaultFetchJson, statusRef = null) {
  const loadedFiles = new Set();
  const inFlight = new Map();
  let allSusiLoaded = false;
  let jeongsiLoaded = false;

  async function fetchOnce(url, datasetKey) {
    if (loadedFiles.has(url)) return null;
    if (inFlight.has(url)) return inFlight.get(url);
    const promise = fetchValidatedJson(url, datasetKey, fetchJson)
      .then((rows) => {
        loadedFiles.add(url);
        inFlight.delete(url);
        return Array.isArray(rows) ? rows : [];
      })
      .catch((err) => {
        inFlight.delete(url);
        throw err;
      });
    inFlight.set(url, promise);
    return promise;
  }

  function appendUnique(targetArr, rows) {
    if (!rows || rows.length === 0) return;
    const existing = new Set(targetArr.map((r) => r.id));
    for (const r of rows) {
      if (r && r.id && !existing.has(r.id)) {
        targetArr.push(r);
        existing.add(r.id);
      }
    }
  }

  async function ensureSusiType(susiType) {
    if (allSusiLoaded) return dataRef.susi;
    const canon = normalizeSusiChunkType(susiType);
    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) {
      return ensureAllSusi();
    }
    const targetChunks = canon ? chunks.filter((c) => c.admissionType === canon) : chunks;
    const pending = targetChunks.filter((c) => !loadedFiles.has(c.file));
    if (pending.length === 0) return dataRef.susi;

    if (statusRef) statusRef.susi = { status: "loading", error: null };
    try {
      const results = await Promise.all(pending.map((c) => fetchOnce(c.file, "susi")));
      for (const rows of results) {
        appendUnique(dataRef.susi, rows);
      }
      if (chunks.every((c) => loadedFiles.has(c.file))) {
        allSusiLoaded = true;
      }
      if (statusRef) statusRef.susi = { status: "ready", error: null };
      return dataRef.susi;
    } catch (err) {
      if (statusRef) statusRef.susi = { status: "error", error: err?.message || String(err) };
      throw err;
    }
  }

  async function ensureAllSusi() {
    if (allSusiLoaded) return dataRef.susi;
    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (statusRef) statusRef.susi = { status: "loading", error: null };
    try {
      if (!Array.isArray(chunks) || chunks.length === 0) {
        const rows = await fetchOnce("./data/susi-cutoffs.json", "susi");
        appendUnique(dataRef.susi, rows);
        allSusiLoaded = true;
        if (statusRef) statusRef.susi = { status: "ready", error: null };
        return dataRef.susi;
      }
      const pending = chunks.filter((c) => !loadedFiles.has(c.file));
      if (pending.length > 0) {
        const results = await Promise.all(pending.map((c) => fetchOnce(c.file, "susi")));
        for (const rows of results) {
          appendUnique(dataRef.susi, rows);
        }
      }
      allSusiLoaded = true;
      if (statusRef) statusRef.susi = { status: "ready", error: null };
      return dataRef.susi;
    } catch (err) {
      if (statusRef) statusRef.susi = { status: "error", error: err?.message || String(err) };
      throw err;
    }
  }

  async function ensureJeongsi() {
    if (jeongsiLoaded) return dataRef.jeongsi;
    const chunks = dataRef.cutoffsMeta?.jeongsiChunks;
    if (statusRef) statusRef.jeongsi = { status: "loading", error: null };
    try {
      if (!Array.isArray(chunks) || chunks.length === 0) {
        const rows = await fetchOnce("./data/jeongsi-cutoffs.json", "jeongsi");
        appendUnique(dataRef.jeongsi, rows);
        jeongsiLoaded = true;
        if (statusRef) statusRef.jeongsi = { status: "ready", error: null };
        return dataRef.jeongsi;
      }
      const pending = chunks.filter((c) => !loadedFiles.has(c.file));
      if (pending.length > 0) {
        const results = await Promise.all(pending.map((c) => fetchOnce(c.file, "jeongsi")));
        for (const rows of results) {
          appendUnique(dataRef.jeongsi, rows);
        }
      }
      jeongsiLoaded = true;
      if (statusRef) statusRef.jeongsi = { status: "ready", error: null };
      return dataRef.jeongsi;
    } catch (err) {
      if (statusRef) statusRef.jeongsi = { status: "error", error: err?.message || String(err) };
      throw err;
    }
  }

  async function ensureAll() {
    const settled = await Promise.allSettled([ensureAllSusi(), ensureJeongsi()]);
    return {
      susiOk: settled[0].status === "fulfilled",
      jeongsiOk: settled[1].status === "fulfilled",
      susiError: settled[0].status === "rejected" ? String(settled[0].reason?.message || settled[0].reason) : null,
      jeongsiError: settled[1].status === "rejected" ? String(settled[1].reason?.message || settled[1].reason) : null,
    };
  }

  function isSusiTypeReady(susiType) {
    if (allSusiLoaded) return true;
    const canon = normalizeSusiChunkType(susiType);
    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) return dataRef.susi.length > 0;
    const targetChunks = canon ? chunks.filter((c) => c.admissionType === canon) : chunks;
    return targetChunks.every((c) => loadedFiles.has(c.file));
  }

  function isAllSusiReady() {
    return allSusiLoaded;
  }

  function isJeongsiReady() {
    return jeongsiLoaded;
  }

  return {
    ensureSusiType,
    ensureAllSusi,
    ensureJeongsi,
    ensureAll,
    isSusiTypeReady,
    isAllSusiReady,
    isJeongsiReady,
  };
}
