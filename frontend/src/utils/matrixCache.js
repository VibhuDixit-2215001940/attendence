/**
 * In-memory cache for Attendance Matrix pages (warm pages 1–3 after first paint).
 * Keyed by date range + filters + page so stale data is never reused across filters.
 */

const store = new Map();

export function matrixCacheKey({ startDate, endDate, page, pageSize, search, department, status }) {
  return [
    startDate || '',
    endDate || '',
    String(page || 1),
    String(pageSize || 25),
    (search || '').trim().toLowerCase(),
    department || 'All',
    status || '',
  ].join('|');
}

export function getMatrixCached(key) {
  return store.get(key) || null;
}

export function setMatrixCached(key, data) {
  if (!key || !data) return;
  store.set(key, data);
  // Bound memory: keep last ~12 pages
  if (store.size > 12) {
    const first = store.keys().next().value;
    store.delete(first);
  }
}

export function invalidateMatrixCache() {
  store.clear();
}

export function prefetchMatrixPages(apiGetMatrix, base, pages = [2, 3]) {
  const { startDate, endDate, pageSize, search, department, status } = base;
  return Promise.all(
    pages.map(async (page) => {
      const key = matrixCacheKey({ startDate, endDate, page, pageSize, search, department, status });
      if (store.has(key)) return store.get(key);
      try {
        const res = await apiGetMatrix(startDate, endDate, page, pageSize, search, department, status);
        setMatrixCached(key, res);
        return res;
      } catch {
        return null;
      }
    })
  );
}
