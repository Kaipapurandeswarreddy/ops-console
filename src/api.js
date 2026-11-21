const TOKEN_KEY = 'ambigo_ops_token';
const API_KEY_KEY = 'ambigo_api_key';
const API_BASE_KEY = 'ambigo_api_base';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(t) { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

export function getEnvApiBase() {
  return (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
}

export function getApiBase() {
  const envUrl = getEnvApiBase();
  const stored = (localStorage.getItem(API_BASE_KEY) || '').trim().replace(/\/+$/, '');

  // If VITE_API_URL is configured (e.g. Render production URL) and the browser's
  // localStorage has the stale default 'http://localhost:8080' (or is unset),
  // prioritize the environment URL so .env changes take effect immediately.
  if (envUrl && (!stored || stored === 'http://localhost:8080' || stored === 'https://localhost:8080')) {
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
  const stored = localStorage.getItem(API_BASE_KEY);
  return Boolean(stored && stored !== 'http://localhost:8080');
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

let onUnauthorized = null;
export function setOnUnauthorized(fn) { onUnauthorized = fn; }

export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

// All backend endpoints live behind the global API-key middleware, so the
// X-API-Key header is required in addition to the admin Bearer token.
export async function api(path, { method = 'POST', body, apiKey, signal, responseType = 'json' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const key = apiKey !== undefined ? apiKey : getApiKey();
  if (key) headers['X-API-Key'] = key;
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${getApiBase()}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  if (res.ok && responseType === 'blob') return res.blob();
  let data = null;
  try { data = await res.json(); } catch { /* empty or non-JSON body */ }

  if (!res.ok) {
    if (res.status === 401 && token && token === getToken() && !signal?.aborted && onUnauthorized) onUnauthorized();
    const detail = data && (data.detail || data.error) ? (data.detail || data.error) : `Request failed (HTTP ${res.status})`;
    throw new ApiError(detail, data && data.code, res.status);
  }
  return data;
}
