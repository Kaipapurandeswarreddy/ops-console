const TOKEN_KEY = 'ambigo_ops_token';
const API_KEY_KEY = 'ambigo_api_key';
const API_BASE_KEY = 'ambigo_api_base';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(t) { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

export function getEnvApiBase() {
  return (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
}

const LEGACY_API_URLS = new Set([
  'https://go-backend-viu3.onrender.com',
  'https://go-backend-1-7gdj.onrender.com',
  'https://ambigo-server-559193701066.asia-south1.run.app',
]);

export function getApiBase() {
  const envUrl = getEnvApiBase();
  const stored = (localStorage.getItem(API_BASE_KEY) || '').trim().replace(/\/+$/, '');

  // If VITE_API_URL is configured and browser localStorage is unset or holds
  // an earlier default (localhost or a legacy backend host), use envUrl.
  if (envUrl && (!stored || stored === 'http://localhost:8080' || stored === 'https://localhost:8080' || (LEGACY_API_URLS.has(stored) && stored !== envUrl))) {
    return envUrl;
  }
  return stored || envUrl || 'http://localhost:8080';
}
export function setApiBase(v) {
  if (v && v.trim()) {
    localStorage.setItem(API_BASE_KEY, v.trim().replace(/\/+$/, ''));
  } else {
    localStorage.removeItem(API_BASE_KEY);
  }
}
export function resetApiBase() { localStorage.removeItem(API_BASE_KEY); }
export function isApiBaseOverridden() {
  const stored = (localStorage.getItem(API_BASE_KEY) || '').trim().replace(/\/+$/, '');
  const envUrl = getEnvApiBase();
  if (!stored || stored === 'http://localhost:8080' || stored === envUrl || LEGACY_API_URLS.has(stored)) {
    return false;
  }
  return true;
}

export function getApiKey() {
  return (localStorage.getItem(API_KEY_KEY) || import.meta.env.VITE_API_KEY || 'fnw4ua8bdueu5vckkhg56jaq8xy9m8').trim();
}
export function setApiKey(v) { if (v && v.trim()) localStorage.setItem(API_KEY_KEY, v.trim()); else localStorage.removeItem(API_KEY_KEY); }

export function getAdminSocketUrl() {
  const base = getApiBase();
  const wsProto = base.startsWith('https') ? 'wss:' : 'ws:';
  const url = new URL(`${base.replace(/^https?:/, wsProto)}/ws`);
  url.searchParams.set('token', getToken() || '');
  url.searchParams.set('api_key', getApiKey());
  return url.toString();
}

export function getCentrifugeUrl() {
  const base = getApiBase();
  const wsProto = base.startsWith('https') ? 'wss:' : 'ws:';
  const url = new URL(`${base.replace(/^https?:/, wsProto)}/connection/websocket`);
  url.searchParams.set('api_key', getApiKey());
  return url.toString();
}

let onUnauthorized = null;
export function setOnUnauthorized(fn) { onUnauthorized = fn; }

const inFlight = new Map();
const SAFE_READ_POST_RE = /\/(?:list(?:\/all)?|counter|check|summary|transactions|status)(?:$|\?)|\/api\/v2\/admin\/analytics\//;

function isDedupeEligible(method, path, dedupe) {
  if (dedupe === false) return false;
  if (dedupe === true) return true;
  if (method === 'GET') return true;
  if (method === 'POST' && SAFE_READ_POST_RE.test(path)) return true;
  return false;
}

function clonePayload(res) {
  if (res.data == null || res.data instanceof Blob || typeof structuredClone !== 'function') {
    return res;
  }
  return { ...res, data: structuredClone(res.data) };
}

function abortError() {
  return typeof DOMException !== 'undefined'
    ? new DOMException('The operation was aborted.', 'AbortError')
    : Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
}

export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

async function executeFetch(base, path, { method, headers, body, signal, responseType, token }) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body,
    signal,
  });

  const serverTime = res.headers.get('X-Server-Time') || '';
  if (res.ok && responseType === 'blob') {
    return { data: await res.blob(), serverTime };
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }

  if (!res.ok) {
    if (res.status === 401 && token && token === getToken() && !signal?.aborted && onUnauthorized) onUnauthorized();
    const detail = data && (data.detail || data.error) ? (data.detail || data.error) : `Request failed (HTTP ${res.status})`;
    throw new ApiError(detail, data && data.code, res.status);
  }
  return { data, serverTime };
}

// All backend endpoints live behind the global API-key middleware, so the
// X-API-Key header is required in addition to the admin Bearer token.
export async function apiWithMeta(path, { method = 'POST', body, apiKey, signal, responseType = 'json', dedupe } = {}) {
  const upperMethod = String(method || 'POST').toUpperCase();
  const base = getApiBase();
  const headers = { 'Content-Type': 'application/json' };
  const key = apiKey !== undefined ? apiKey : getApiKey();
  if (key) headers['X-API-Key'] = key;
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const serializedBody = body === undefined ? undefined : JSON.stringify(body);

  if (!isDedupeEligible(upperMethod, path, dedupe)) {
    return executeFetch(base, path, { method: upperMethod, headers, body: serializedBody, signal, responseType, token });
  }

  if (signal?.aborted) {
    throw abortError();
  }

  const cacheKey = `${upperMethod}|${base}${path}|${responseType}|${key || ''}|${token || ''}|${serializedBody || ''}`;
  let entry = inFlight.get(cacheKey);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, waiters: 0, promise: null };
    entry.promise = executeFetch(base, path, {
      method: upperMethod,
      headers,
      body: serializedBody,
      signal: controller.signal,
      responseType,
      token,
    }).finally(() => {
      if (inFlight.get(cacheKey) === entry) {
        inFlight.delete(cacheKey);
      }
    });
    inFlight.set(cacheKey, entry);
  }

  entry.waiters += 1;
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      entry.waiters -= 1;
      if (entry.waiters <= 0) {
        if (inFlight.get(cacheKey) === entry) inFlight.delete(cacheKey);
        entry.controller.abort();
      }
      reject(abortError());
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    entry.promise.then(
      (result) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        entry.waiters -= 1;
        resolve(clonePayload(result));
      },
      (err) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        entry.waiters -= 1;
        reject(err);
      },
    );
  });
}

export async function api(path, opts) {
  const { data } = await apiWithMeta(path, opts);
  return data;
}
