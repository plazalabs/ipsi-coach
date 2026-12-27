/**
 * 대용량 입결 JSON 분할 로딩 · 전 행 스키마 검증 · 원자적 청크 병합 · 부분 실패 격리 로더 모듈 (P1-05 / P1-06)
 *
 * [P0 행 유실 방지 설계 — 2차 감사 P1-05]
 * - 각 조각(chunk)의 검증된 데이터와 매니페스트 버전(schemaVersion·verifiedAt·sha256)을 chunkStore에 개별 보관한다.
 * - Promise.allSettled로 조각을 수집하므로 일부 조각이 실패해도 앞서 성공한 조각의 행이 절대 버려지지 않는다.
 * - 요청 범위의 모든 조각이 동일 매니페스트 버전으로 수집·검증·중복검사·행수 일치 검증을 통과한 시점에만
 *   원자적으로 병합 결과를 dataRef에 교체하고 status를 "ready"로 전환한다.
 * - 조각이 하나라도 누락·불일치·실패하면 절대 "ready" 상태를 반환하지 않으며, 재시도 시 누락 조각만 보완해
 *   매니페스트 총 행 수와 중복 없음(0건)을 보장한다.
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
  { key: "officialRequirements2027", url: "./data/official-requirements-2027.json", label: "2027 공식 지원요건 매니페스트" },
  { key: "officialRequirements2027Index", url: "./data/official-requirements-2027-index.json", label: "2027 공식 지원요건 검색 색인" },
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

export async function fetchValidatedJson(url, datasetKey, fetchFn = defaultFetchJson, schemaOptions = {}) {
  const json = await fetchFn(url);
  const check = validateDatasetSchema(datasetKey, json, schemaOptions);
  if (!check.valid) {
    throw new Error(`데이터 스키마 오류 — ${check.error}`);
  }
  return json;
}

export function createInitialLoadStatus() {
  const status = {
    susi: { status: "idle", error: null, loadedChunks: 0, totalChunks: 0, failedFiles: [] },
    jeongsi: { status: "idle", error: null, loadedChunks: 0, totalChunks: 0, failedFiles: [] },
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

function getManifestVersion(meta, kind) {
  if (!meta) return `no-meta:${kind}`;
  const sha = kind === "susi" ? meta.susiSha256 || "" : meta.jeongsiSha256 || "";
  const total = kind === "susi" ? meta.susiTotal ?? "" : meta.jeongsiTotal ?? "";
  return `${meta.schemaVersion || "1"}|${meta.verifiedAt || ""}|${total}|${sha}`;
}

export function createChunkLoader(dataRef, fetchJson = defaultFetchJson, statusRef = null) {
  // 조각별 검증 완료 데이터를 버전과 함께 보관 (부분 실패 시 앞서 성공한 조각 보존!)
  const chunkStore = new Map(); // file -> { rows, version, expectedRows, kind }
  const inFlight = new Map(); // file -> Promise
  let activeSusiVersion = null;
  let activeJeongsiVersion = null;
  let allSusiReady = false;
  let jeongsiReady = false;

  function getValidUnivIdSet() {
    if (!Array.isArray(dataRef.universities) || dataRef.universities.length === 0) return null;
    return new Set(dataRef.universities.map((u) => u.id));
  }

  function syncManifestVersion(kind) {
    const version = getManifestVersion(dataRef.cutoffsMeta, kind);
    if (kind === "susi") {
      if (activeSusiVersion !== null && activeSusiVersion !== version) {
        for (const [k, v] of chunkStore.entries()) {
          if (v.kind === "susi") chunkStore.delete(k);
        }
        allSusiReady = false;
      }
      activeSusiVersion = version;
    } else {
      if (activeJeongsiVersion !== null && activeJeongsiVersion !== version) {
        for (const [k, v] of chunkStore.entries()) {
          if (v.kind === "jeongsi") chunkStore.delete(k);
        }
        jeongsiReady = false;
      }
      activeJeongsiVersion = version;
    }
    return version;
  }

  function hasValidChunk(file, version) {
    const entry = chunkStore.get(file);
    return Boolean(entry && entry.version === version && Array.isArray(entry.rows));
  }

  async function fetchChunkOnce(chunkMeta, datasetKey, version) {
    const url = chunkMeta.file;
    if (hasValidChunk(url, version)) {
      return chunkStore.get(url);
    }
    if (inFlight.has(url)) {
      return inFlight.get(url);
    }

    const schemaOptions = { validUnivIds: getValidUnivIdSet() };
    const promise = fetchValidatedJson(url, datasetKey, fetchJson, schemaOptions)
      .then((rows) => {
        if (!Array.isArray(rows)) {
          throw new Error(`${url}: 배열 형식이 아닙니다.`);
        }
        if (typeof chunkMeta.rows === "number" && rows.length !== chunkMeta.rows) {
          throw new Error(`${url}: 행 수 불일치(기대 ${chunkMeta.rows}행, 실제 ${rows.length}행)`);
        }
        const entry = {
          file: url,
          kind: datasetKey,
          version,
          expectedRows: typeof chunkMeta.rows === "number" ? chunkMeta.rows : rows.length,
          rows,
        };
        chunkStore.set(url, entry);
        inFlight.delete(url);
        return entry;
      })
      .catch((err) => {
        inFlight.delete(url);
        throw err;
      });

    inFlight.set(url, promise);
    return promise;
  }

  /**
   * 완료된 조각 목록을 매니페스트 순서대로 원자적 병합·중복 검증·총 행수 검증
   */
  function mergeVerifiedChunks(orderedChunkMetas, version, expectedExactTotal = null) {
    const merged = [];
    const seenIds = new Set();
    let sumExpected = 0;

    for (const meta of orderedChunkMetas) {
      const entry = chunkStore.get(meta.file);
      if (!entry || entry.version !== version) {
        return { ok: false, error: `조각 누락 또는 버전 불일치: ${meta.file}` };
      }
      if (typeof meta.rows === "number" && entry.rows.length !== meta.rows) {
        return { ok: false, error: `조각 행 수 불일치: ${meta.file} (${entry.rows.length}/${meta.rows})` };
      }
      sumExpected += typeof meta.rows === "number" ? meta.rows : entry.rows.length;
      for (let i = 0; i < entry.rows.length; i++) {
        const r = entry.rows[i];
        if (!r || !r.id) {
          return { ok: false, error: `유효하지 않은 행 ID: ${meta.file}[${i}]` };
        }
        if (seenIds.has(r.id)) {
          return { ok: false, error: `조각 간 중복 행 ID 발견: ${r.id} (${meta.file})` };
        }
        seenIds.add(r.id);
        merged.push(r);
      }
    }

    if (merged.length !== sumExpected) {
      return { ok: false, error: `병합 행 수 불일치(기대 ${sumExpected}, 실제 ${merged.length})` };
    }
    if (typeof expectedExactTotal === "number" && merged.length !== expectedExactTotal) {
      return { ok: false, error: `매니페스트 전체 행 수 불일치(매니페스트 ${expectedExactTotal}, 병합 ${merged.length})` };
    }
    return { ok: true, rows: merged };
  }

  async function ensureSusiType(susiType) {
    const version = syncManifestVersion("susi");
    if (allSusiReady && isAllSusiReady()) return dataRef.susi;

    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) {
      return ensureAllSusi();
    }

    const canon = normalizeSusiChunkType(susiType);
    const targetChunks = canon ? chunks.filter((c) => c.admissionType === canon) : chunks;
    const pending = targetChunks.filter((c) => !hasValidChunk(c.file, version));

    if (pending.length > 0 && statusRef) {
      statusRef.susi = {
        status: "loading",
        error: null,
        loadedChunks: targetChunks.length - pending.length,
        totalChunks: targetChunks.length,
        failedFiles: [],
      };
    }

    if (pending.length > 0) {
      const settled = await Promise.allSettled(pending.map((c) => fetchChunkOnce(c, "susi", version)));
      const failed = [];
      for (let i = 0; i < settled.length; i++) {
        if (settled[i].status === "rejected") {
          failed.push({
            file: pending[i].file,
            error: settled[i].reason?.message || String(settled[i].reason),
          });
        }
      }
      if (failed.length > 0) {
        const readyCount = targetChunks.filter((c) => hasValidChunk(c.file, version)).length;
        const msg = `수시 조각 ${failed.length}/${targetChunks.length}개 적재 실패 (${failed.map((f) => f.file).join(", ")})`;
        if (statusRef) {
          statusRef.susi = {
            status: "error",
            error: msg,
            loadedChunks: readyCount,
            totalChunks: targetChunks.length,
            failedFiles: failed.map((f) => f.file),
          };
        }
        throw new Error(msg);
      }
    }

    // 요청 전형 조각 모두 완료 확인 -> 현재 버전에서 완료된 모든 수시 조각을 원자적 병합
    const allCompletedChunks = chunks.filter((c) => hasValidChunk(c.file, version));
    const isFull = allCompletedChunks.length === chunks.length;
    const expectedFullTotal = isFull && typeof dataRef.cutoffsMeta?.susiTotal === "number" ? dataRef.cutoffsMeta.susiTotal : null;
    const mergedRes = mergeVerifiedChunks(allCompletedChunks, version, expectedFullTotal);

    if (!mergedRes.ok) {
      allSusiReady = false;
      if (statusRef) {
        statusRef.susi = {
          status: "error",
          error: mergedRes.error,
          loadedChunks: allCompletedChunks.length,
          totalChunks: chunks.length,
          failedFiles: [],
        };
      }
      throw new Error(mergedRes.error);
    }

    dataRef.susi = mergedRes.rows;
    allSusiReady = isFull;
    if (statusRef) {
      statusRef.susi = {
        status: "ready",
        error: null,
        loadedChunks: targetChunks.length,
        totalChunks: targetChunks.length,
        failedFiles: [],
        version,
        rowCount: dataRef.susi.length,
      };
    }
    return dataRef.susi;
  }

  async function ensureAllSusi() {
    const version = syncManifestVersion("susi");
    if (allSusiReady && isAllSusiReady()) return dataRef.susi;

    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) {
      if (statusRef) statusRef.susi = { status: "loading", error: null, loadedChunks: 0, totalChunks: 1, failedFiles: [] };
      try {
        const singleMeta = { file: "./data/susi-cutoffs.json", rows: dataRef.cutoffsMeta?.susiTotal };
        const entry = await fetchChunkOnce(singleMeta, "susi", version);
        dataRef.susi = entry.rows.slice();
        allSusiReady = true;
        if (statusRef) {
          statusRef.susi = { status: "ready", error: null, loadedChunks: 1, totalChunks: 1, failedFiles: [], version, rowCount: dataRef.susi.length };
        }
        return dataRef.susi;
      } catch (err) {
        allSusiReady = false;
        const msg = err?.message || String(err);
        if (statusRef) statusRef.susi = { status: "error", error: msg, loadedChunks: 0, totalChunks: 1, failedFiles: ["./data/susi-cutoffs.json"] };
        throw err;
      }
    }

    const pending = chunks.filter((c) => !hasValidChunk(c.file, version));
    if (statusRef) {
      statusRef.susi = {
        status: "loading",
        error: null,
        loadedChunks: chunks.length - pending.length,
        totalChunks: chunks.length,
        failedFiles: [],
      };
    }

    if (pending.length > 0) {
      const settled = await Promise.allSettled(pending.map((c) => fetchChunkOnce(c, "susi", version)));
      const failed = [];
      for (let i = 0; i < settled.length; i++) {
        if (settled[i].status === "rejected") {
          failed.push({
            file: pending[i].file,
            error: settled[i].reason?.message || String(settled[i].reason),
          });
        }
      }
      if (failed.length > 0) {
        allSusiReady = false;
        const readyCount = chunks.filter((c) => hasValidChunk(c.file, version)).length;
        const msg = `수시 전체 조각 중 ${failed.length}/${chunks.length}개 적재 실패 (${failed.map((f) => f.file).join(", ")})`;
        if (statusRef) {
          statusRef.susi = {
            status: "error",
            error: msg,
            loadedChunks: readyCount,
            totalChunks: chunks.length,
            failedFiles: failed.map((f) => f.file),
          };
        }
        throw new Error(msg);
      }
    }

    const expectedTotal = typeof dataRef.cutoffsMeta?.susiTotal === "number" ? dataRef.cutoffsMeta.susiTotal : null;
    const mergedRes = mergeVerifiedChunks(chunks, version, expectedTotal);
    if (!mergedRes.ok) {
      allSusiReady = false;
      if (statusRef) {
        statusRef.susi = { status: "error", error: mergedRes.error, loadedChunks: chunks.length, totalChunks: chunks.length, failedFiles: [] };
      }
      throw new Error(mergedRes.error);
    }

    dataRef.susi = mergedRes.rows;
    allSusiReady = true;
    if (statusRef) {
      statusRef.susi = {
        status: "ready",
        error: null,
        loadedChunks: chunks.length,
        totalChunks: chunks.length,
        failedFiles: [],
        version,
        rowCount: dataRef.susi.length,
      };
    }
    return dataRef.susi;
  }

  async function ensureJeongsi() {
    const version = syncManifestVersion("jeongsi");
    if (jeongsiReady && isJeongsiReady()) return dataRef.jeongsi;

    const chunks = dataRef.cutoffsMeta?.jeongsiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) {
      if (statusRef) statusRef.jeongsi = { status: "loading", error: null, loadedChunks: 0, totalChunks: 1, failedFiles: [] };
      try {
        const singleMeta = { file: "./data/jeongsi-cutoffs.json", rows: dataRef.cutoffsMeta?.jeongsiTotal };
        const entry = await fetchChunkOnce(singleMeta, "jeongsi", version);
        dataRef.jeongsi = entry.rows.slice();
        jeongsiReady = true;
        if (statusRef) {
          statusRef.jeongsi = { status: "ready", error: null, loadedChunks: 1, totalChunks: 1, failedFiles: [], version, rowCount: dataRef.jeongsi.length };
        }
        return dataRef.jeongsi;
      } catch (err) {
        jeongsiReady = false;
        const msg = err?.message || String(err);
        if (statusRef) statusRef.jeongsi = { status: "error", error: msg, loadedChunks: 0, totalChunks: 1, failedFiles: ["./data/jeongsi-cutoffs.json"] };
        throw err;
      }
    }

    const pending = chunks.filter((c) => !hasValidChunk(c.file, version));
    if (statusRef) {
      statusRef.jeongsi = {
        status: "loading",
        error: null,
        loadedChunks: chunks.length - pending.length,
        totalChunks: chunks.length,
        failedFiles: [],
      };
    }

    if (pending.length > 0) {
      const settled = await Promise.allSettled(pending.map((c) => fetchChunkOnce(c, "jeongsi", version)));
      const failed = [];
      for (let i = 0; i < settled.length; i++) {
        if (settled[i].status === "rejected") {
          failed.push({
            file: pending[i].file,
            error: settled[i].reason?.message || String(settled[i].reason),
          });
        }
      }
      if (failed.length > 0) {
        jeongsiReady = false;
        const readyCount = chunks.filter((c) => hasValidChunk(c.file, version)).length;
        const msg = `정시 전체 조각 중 ${failed.length}/${chunks.length}개 적재 실패 (${failed.map((f) => f.file).join(", ")})`;
        if (statusRef) {
          statusRef.jeongsi = {
            status: "error",
            error: msg,
            loadedChunks: readyCount,
            totalChunks: chunks.length,
            failedFiles: failed.map((f) => f.file),
          };
        }
        throw new Error(msg);
      }
    }

    const expectedTotal = typeof dataRef.cutoffsMeta?.jeongsiTotal === "number" ? dataRef.cutoffsMeta.jeongsiTotal : null;
    const mergedRes = mergeVerifiedChunks(chunks, version, expectedTotal);
    if (!mergedRes.ok) {
      jeongsiReady = false;
      if (statusRef) {
        statusRef.jeongsi = { status: "error", error: mergedRes.error, loadedChunks: chunks.length, totalChunks: chunks.length, failedFiles: [] };
      }
      throw new Error(mergedRes.error);
    }

    dataRef.jeongsi = mergedRes.rows;
    jeongsiReady = true;
    if (statusRef) {
      statusRef.jeongsi = {
        status: "ready",
        error: null,
        loadedChunks: chunks.length,
        totalChunks: chunks.length,
        failedFiles: [],
        version,
        rowCount: dataRef.jeongsi.length,
      };
    }
    return dataRef.jeongsi;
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
    const version = getManifestVersion(dataRef.cutoffsMeta, "susi");
    if (allSusiReady && activeSusiVersion === version) return true;
    const canon = normalizeSusiChunkType(susiType);
    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) return dataRef.susi.length > 0;
    const targetChunks = canon ? chunks.filter((c) => c.admissionType === canon) : chunks;
    return targetChunks.every((c) => hasValidChunk(c.file, version));
  }

  function isAllSusiReady() {
    const version = getManifestVersion(dataRef.cutoffsMeta, "susi");
    const chunks = dataRef.cutoffsMeta?.susiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) return allSusiReady && activeSusiVersion === version;
    const expectedTotal = typeof dataRef.cutoffsMeta?.susiTotal === "number" ? dataRef.cutoffsMeta.susiTotal : null;
    return (
      allSusiReady &&
      activeSusiVersion === version &&
      chunks.every((c) => hasValidChunk(c.file, version)) &&
      (expectedTotal === null || dataRef.susi.length === expectedTotal)
    );
  }

  function isJeongsiReady() {
    const version = getManifestVersion(dataRef.cutoffsMeta, "jeongsi");
    const chunks = dataRef.cutoffsMeta?.jeongsiChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) return jeongsiReady && activeJeongsiVersion === version;
    const expectedTotal = typeof dataRef.cutoffsMeta?.jeongsiTotal === "number" ? dataRef.cutoffsMeta.jeongsiTotal : null;
    return (
      jeongsiReady &&
      activeJeongsiVersion === version &&
      chunks.every((c) => hasValidChunk(c.file, version)) &&
      (expectedTotal === null || dataRef.jeongsi.length === expectedTotal)
    );
  }

  function getDiagnostics() {
    return {
      cachedChunkFiles: Array.from(chunkStore.keys()),
      activeSusiVersion,
      activeJeongsiVersion,
      susiRowCount: Array.isArray(dataRef.susi) ? dataRef.susi.length : 0,
      jeongsiRowCount: Array.isArray(dataRef.jeongsi) ? dataRef.jeongsi.length : 0,
      allSusiReady: isAllSusiReady(),
      jeongsiReady: isJeongsiReady(),
    };
  }

  return {
    ensureSusiType,
    ensureAllSusi,
    ensureJeongsi,
    ensureAll,
    isSusiTypeReady,
    isAllSusiReady,
    isJeongsiReady,
    getDiagnostics,
  };
}
