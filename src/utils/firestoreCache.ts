export const QUOTA_LIMIT_MESSAGE =
  '現在アクセス集中（通信上限）のため一時的に最新データの取得を制限しています';

export const FIRESTORE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const FIRESTORE_STUDENTS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const QUOTA_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

const QUOTA_COOLDOWN_STORAGE_KEY = 'classhub_fs_quota_until_v1';
const CONNECTION_CHECK_SESSION_KEY = 'classhub_fs_conn_checked_v1';
const MEMORY_CACHE = new Map<string, string>();

export const FIRESTORE_CACHE_KEYS = {
  STUDENTS: 'fs_cache_students_v1',
  PERIODIC_TESTS: 'fs_cache_periodic_tests_v1',
  POSTS: 'fs_cache_posts_v1',
  QUIZZES: 'fs_cache_quizzes_v1',
  QUIZ_SUBMISSIONS: 'fs_cache_quiz_submissions_v1',
  DELETED_TEST_TITLES: 'fs_cache_deleted_tests_v1',
  LEADERBOARD_TITLES: 'fs_cache_lb_titles_v1',
  MATERIALS: 'fs_cache_materials_v1',
  STUDENT_PREDICTIONS: 'fs_cache_student_predictions_v1',
  SUBMISSION_COUNTS: 'fs_cache_submission_counts_v1',
  ADMIN_TEST_RECORDS: (testKey: string) => `fs_cache_admin_records_${testKey}_v1`,
  MY_TEST_RECORDS: (studentNumber: number) => `fs_cache_test_records_s${studentNumber}_v1`,
  TOP_RANKINGS: (testKey: string) => `fs_cache_top_ranks_${testKey}_v1`,
  TOP_GROWTH: (testKey: string) => `fs_cache_top_growth_${testKey}_v1`,
  RANK_STANDING: (testKey: string, scoreKey: string, growthKey: string) =>
    `fs_cache_standing_${testKey}_${scoreKey}_${growthKey}_v1`,
} as const;

interface CachedEnvelope<T> {
  cachedAt: number;
  data: T;
}

function getStorageSafe(kind: 'local' | 'session'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const store = kind === 'local' ? window.localStorage : window.sessionStorage;
    if (!store) return null;
    return store;
  } catch {
    return null;
  }
}

function readRawKey(key: string): string | null {
  const local = getStorageSafe('local');
  if (local) {
    try {
      const val = local.getItem(key);
      if (val !== null) return val;
    } catch {
      // ignore
    }
  }
  const session = getStorageSafe('session');
  if (session) {
    try {
      const val = session.getItem(key);
      if (val !== null) return val;
    } catch {
      // ignore
    }
  }
  return MEMORY_CACHE.get(key) ?? null;
}

function writeRawKey(key: string, value: string): void {
  MEMORY_CACHE.set(key, value);
  const local = getStorageSafe('local');
  if (local) {
    try {
      local.setItem(key, value);
      return;
    } catch {
      // fallback to sessionStorage if localStorage quota exceeded
    }
  }
  const session = getStorageSafe('session');
  if (session) {
    try {
      session.setItem(key, value);
    } catch {
      // keep in MEMORY_CACHE
    }
  }
}

function removeRawKey(key: string): void {
  MEMORY_CACHE.delete(key);
  const local = getStorageSafe('local');
  if (local) {
    try {
      local.removeItem(key);
    } catch {
      // ignore
    }
  }
  const session = getStorageSafe('session');
  if (session) {
    try {
      session.removeItem(key);
    } catch {
      // ignore
    }
  }
}

export function getCachedEntry<T>(
  key: string,
  ttlMs: number = FIRESTORE_CACHE_TTL_MS,
  nowMs: number = Date.now()
): { hit: true; data: T } | { hit: false; staleData?: T } {
  const raw = readRawKey(key);
  if (!raw) return { hit: false };
  try {
    const parsed = JSON.parse(raw) as CachedEnvelope<T>;
    if (!parsed || typeof parsed.cachedAt !== 'number' || !('data' in parsed)) {
      return { hit: false };
    }
    if (nowMs - parsed.cachedAt <= ttlMs) {
      return { hit: true, data: parsed.data };
    }
    return { hit: false, staleData: parsed.data };
  } catch {
    return { hit: false };
  }
}

export function getStaleCachedData<T>(key: string): T | undefined {
  const raw = readRawKey(key);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as CachedEnvelope<T>;
    if (!parsed || !('data' in parsed)) return undefined;
    return parsed.data;
  } catch {
    return undefined;
  }
}

export function setCachedEntry<T>(
  key: string,
  data: T,
  nowMs: number = Date.now()
): void {
  try {
    const envelope: CachedEnvelope<T> = {
      cachedAt: nowMs,
      data,
    };
    writeRawKey(key, JSON.stringify(envelope));
  } catch {
    // ignore serialization issues
  }
}

export function invalidateCacheKey(key: string): void {
  removeRawKey(key);
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of Array.from(MEMORY_CACHE.keys())) {
    if (key.startsWith(prefix)) {
      MEMORY_CACHE.delete(key);
    }
  }
  const clearMatching = (store: Storage | null) => {
    if (!store) return;
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        if (k && k.startsWith(prefix)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => store.removeItem(k));
    } catch {
      // ignore
    }
  };
  clearMatching(getStorageSafe('local'));
  clearMatching(getStorageSafe('session'));
}

export function readQuotaCooldownUntil(): number {
  const session = getStorageSafe('session');
  if (session) {
    try {
      const val = Number(session.getItem(QUOTA_COOLDOWN_STORAGE_KEY) || 0);
      if (Number.isFinite(val) && val > 0) return val;
    } catch {
      // ignore
    }
  }
  const mem = Number(MEMORY_CACHE.get(QUOTA_COOLDOWN_STORAGE_KEY) || 0);
  return Number.isFinite(mem) ? mem : 0;
}

export function writeQuotaCooldownUntil(untilMs: number): void {
  if (untilMs <= 0) {
    MEMORY_CACHE.delete(QUOTA_COOLDOWN_STORAGE_KEY);
    const session = getStorageSafe('session');
    if (session) {
      try {
        session.removeItem(QUOTA_COOLDOWN_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    return;
  }
  MEMORY_CACHE.set(QUOTA_COOLDOWN_STORAGE_KEY, String(untilMs));
  const session = getStorageSafe('session');
  if (session) {
    try {
      session.setItem(QUOTA_COOLDOWN_STORAGE_KEY, String(untilMs));
    } catch {
      // ignore
    }
  }
}

export function hasSessionCheckedConnection(): boolean {
  const session = getStorageSafe('session');
  if (session) {
    try {
      return session.getItem(CONNECTION_CHECK_SESSION_KEY) === '1';
    } catch {
      // ignore
    }
  }
  return MEMORY_CACHE.get(CONNECTION_CHECK_SESSION_KEY) === '1';
}

export function markSessionCheckedConnection(): void {
  MEMORY_CACHE.set(CONNECTION_CHECK_SESSION_KEY, '1');
  const session = getStorageSafe('session');
  if (session) {
    try {
      session.setItem(CONNECTION_CHECK_SESSION_KEY, '1');
    } catch {
      // ignore
    }
  }
}

export function clearAllFirestoreCaches(): void {
  invalidateCachePrefix('fs_cache_');
}
