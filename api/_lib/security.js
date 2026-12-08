export const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MB
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;  // 15 MB
export const FAIL_CACHE_MS = 45 * 1000;           // 45 seconds

const failedCache = new Map();

export function getSingleParam(val) {
  if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0].trim() : '';
  return typeof val === 'string' ? val.trim() : '';
}

export function isSafeHttpUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isRecentlyFailed(key) {
  const ts = failedCache.get(key);
  if (!ts) return false;
  if (Date.now() - ts < FAIL_CACHE_MS) return true;
  failedCache.delete(key);
  return false;
}

export function markFailed(key) {
  if (failedCache.size > 500) failedCache.clear();
  failedCache.set(key, Date.now());
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}