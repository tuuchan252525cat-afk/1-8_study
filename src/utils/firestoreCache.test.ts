import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUOTA_LIMIT_MESSAGE,
  FIRESTORE_CACHE_TTL_MS,
  FIRESTORE_CACHE_KEYS,
  getCachedEntry,
  getStaleCachedData,
  setCachedEntry,
  invalidateCacheKey,
  invalidateCachePrefix,
  readQuotaCooldownUntil,
  writeQuotaCooldownUntil,
  clearAllFirestoreCaches,
} from './firestoreCache';

test('QUOTA_LIMIT_MESSAGE matches required Japanese user-facing notice', () => {
  assert.equal(
    QUOTA_LIMIT_MESSAGE,
    '現在アクセス集中（通信上限）のため一時的に最新データの取得を制限しています'
  );
});

test('TTL cache returns hit within TTL and preserves staleData after expiration', () => {
  clearAllFirestoreCaches();
  const t0 = 1_000_000;
  const sample = [{ id: 'p1', title: '1学期期末テスト' }];

  setCachedEntry(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS, sample, t0);

  const hit = getCachedEntry<typeof sample>(
    FIRESTORE_CACHE_KEYS.PERIODIC_TESTS,
    FIRESTORE_CACHE_TTL_MS,
    t0 + 60_000
  );
  assert.equal(hit.hit, true);
  if (hit.hit) {
    assert.deepEqual(hit.data, sample);
  }

  const expired = getCachedEntry<typeof sample>(
    FIRESTORE_CACHE_KEYS.PERIODIC_TESTS,
    FIRESTORE_CACHE_TTL_MS,
    t0 + FIRESTORE_CACHE_TTL_MS + 1
  );
  assert.equal(expired.hit, false);
  if (!expired.hit) {
    assert.deepEqual(expired.staleData, sample);
  }
  assert.deepEqual(getStaleCachedData<typeof sample>(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS), sample);
});

test('invalidateCacheKey and invalidateCachePrefix selectively clear cached entries', () => {
  clearAllFirestoreCaches();
  setCachedEntry(FIRESTORE_CACHE_KEYS.POSTS, [{ id: 'post-1' }], 5000);
  setCachedEntry(FIRESTORE_CACHE_KEYS.TOP_RANKINGS('test_abc'), [{ rank: 1 }], 5000);
  setCachedEntry(FIRESTORE_CACHE_KEYS.TOP_GROWTH('test_abc'), [{ rank: 1 }], 5000);

  invalidateCacheKey(FIRESTORE_CACHE_KEYS.POSTS);
  assert.equal(getCachedEntry(FIRESTORE_CACHE_KEYS.POSTS, FIRESTORE_CACHE_TTL_MS, 5100).hit, false);
  assert.equal(
    getCachedEntry(FIRESTORE_CACHE_KEYS.TOP_RANKINGS('test_abc'), FIRESTORE_CACHE_TTL_MS, 5100).hit,
    true
  );

  invalidateCachePrefix('fs_cache_top_');
  assert.equal(
    getCachedEntry(FIRESTORE_CACHE_KEYS.TOP_RANKINGS('test_abc'), FIRESTORE_CACHE_TTL_MS, 5100).hit,
    false
  );
  assert.equal(
    getCachedEntry(FIRESTORE_CACHE_KEYS.TOP_GROWTH('test_abc'), FIRESTORE_CACHE_TTL_MS, 5100).hit,
    false
  );
});

test('quota cooldown timestamp persists and resets cleanly', () => {
  writeQuotaCooldownUntil(0);
  assert.equal(readQuotaCooldownUntil(), 0);

  const until = Date.now() + 300_000;
  writeQuotaCooldownUntil(until);
  assert.equal(readQuotaCooldownUntil(), until);

  writeQuotaCooldownUntil(0);
  assert.equal(readQuotaCooldownUntil(), 0);
});
