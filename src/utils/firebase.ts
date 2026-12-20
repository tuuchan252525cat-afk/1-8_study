import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  writeBatch,
  query,
  where,
  orderBy,
  limit,
  getCountFromServer,
  Firestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import {
  QUOTA_LIMIT_MESSAGE,
  FIRESTORE_CACHE_TTL_MS,
  FIRESTORE_STUDENTS_CACHE_TTL_MS,
  QUOTA_COOLDOWN_MS,
  FIRESTORE_CACHE_KEYS,
  getCachedEntry,
  getStaleCachedData,
  setCachedEntry,
  invalidateCacheKey,
  invalidateCachePrefix,
  readQuotaCooldownUntil,
  writeQuotaCooldownUntil,
  hasSessionCheckedConnection,
  markSessionCheckedConnection,
} from './firestoreCache';

export { QUOTA_LIMIT_MESSAGE };
import { FIRESTORE_CHUNK_SIZE, splitStringIntoChunks } from './fileProcessing';
import {
  PUBLIC_TOP_LIMIT,
  AnonymousRankEntry,
  AnonymousGrowthEntry,
  calcRatePercent,
  calcSubjectAverage,
  getRecordSubjectCount,
  resolveRecordMaxScore,
  calculateRateDeltaAgainstBaseline,
  calculateAnonymousRankingsFromEntries,
  calculateAnonymousGrowthFromEntries,
} from './privacyRankings';
import {
  normalizeSubjectMaxScores,
  normalizeEnabledSubjects,
  applyOfficialMaxScoresToRecord,
} from '../constants/subjects';
import {
  Student,
  StudyMaterial,
  StudentPrediction,
  WeeklyQuiz,
  TestRecord,
  GrowthRegistration,
  ForumPost,
  QuizResult,
  PeriodicTestSchedule,
} from '../types';

/**
 * Firebase configuration for 1-8 SITE.
 * Supports overriding via Vite environment variables (VITE_FIREBASE_*)
 * and falls back cleanly to firebase-applet-config.json.
 */
const env = (import.meta as any)?.env || {};
export const FIREBASE_CONFIG = {
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseAppletConfig.projectId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseAppletConfig.appId,
  apiKey: env.VITE_FIREBASE_API_KEY || firebaseAppletConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseAppletConfig.authDomain,
  firestoreDatabaseId: env.VITE_FIREBASE_DATABASE_ID || firebaseAppletConfig.firestoreDatabaseId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseAppletConfig.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseAppletConfig.messagingSenderId,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || firebaseAppletConfig.measurementId || '',
  oAuthClientId: firebaseAppletConfig.oAuthClientId || '',
  recaptchaSiteKey: firebaseAppletConfig.recaptchaSiteKey || '',
};

// 1. Initialize Firebase App (Singleton)
const app = !getApps().length ? initializeApp(FIREBASE_CONFIG) : getApp();

// Enable Firestore IndexedDB offline cache (cache-first reads across reloads/tabs)
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    FIREBASE_CONFIG.firestoreDatabaseId
  );
} catch {
  dbInstance = getFirestore(app, FIREBASE_CONFIG.firestoreDatabaseId);
}
export const db: Firestore = dbInstance;
export const auth = getAuth(app);

let firestoreQuotaExceededUntil = readQuotaCooldownUntil();
let hasLoggedQuotaWarning = false;

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const code = typeof err === 'object' && err !== null ? String((err as any).code || '') : '';
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as any).message)
        : String(err);
  return (
    code === 'resource-exhausted' ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded') ||
    msg.includes('Free daily read units') ||
    msg.includes('Free daily write units')
  );
}

export function isFirestoreQuotaExceeded(): boolean {
  const effectiveUntil = Math.max(firestoreQuotaExceededUntil, readQuotaCooldownUntil());
  if (effectiveUntil === 0) return false;
  if (Date.now() > effectiveUntil) {
    firestoreQuotaExceededUntil = 0;
    writeQuotaCooldownUntil(0);
    hasLoggedQuotaWarning = false;
    return false;
  }
  firestoreQuotaExceededUntil = effectiveUntil;
  return true;
}

export function markFirestoreQuotaExceeded(err?: unknown): void {
  firestoreQuotaExceededUntil = Date.now() + QUOTA_COOLDOWN_MS;
  writeQuotaCooldownUntil(firestoreQuotaExceededUntil);
  if (!hasLoggedQuotaWarning) {
    hasLoggedQuotaWarning = true;
    console.warn(
      '[Firebase] Firestore daily quota limit reached; serving cached data.',
      err instanceof Error ? err.message : err || ''
    );
  }
}

export function resetFirestoreQuotaFlag(): void {
  firestoreQuotaExceededUntil = 0;
  writeQuotaCooldownUntil(0);
  hasLoggedQuotaWarning = false;
}

function handleFirestoreReadIssue(context: string, err: unknown): void {
  if (isQuotaExceededError(err)) {
    markFirestoreQuotaExceeded(err);
    return;
  }
  console.warn(`[Firebase] ${context}:`, err instanceof Error ? err.message : String(err));
}

// Validate initial Firestore server connectivity once per browser session (avoids burning reads on reload)
async function validateFirestoreConnection() {
  if (isFirestoreQuotaExceeded() || hasSessionCheckedConnection()) return;
  markSessionCheckedConnection();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaExceededError(error)) {
      markFirestoreQuotaExceeded(error);
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Please check your Firebase configuration: client is offline.');
    }
  }
}
validateFirestoreConnection();

export const COLLECTIONS = {
  MATERIALS: 'materials',
  QUIZZES: 'quizzes',
  TEST_RECORDS: 'testRecords',
  TEST_LEADERBOARDS: 'testLeaderboards',
  GROWTH_LEADERBOARDS: 'growthLeaderboards',
  DELETED_TESTS: 'deletedTests',
  POSTS: 'posts',
  CUSTOM_SUBJECTS: 'customSubjects',
  QUIZ_SUBMISSIONS: 'quizSubmissions',
  STUDENTS: 'students',
  STUDENT_PREDICTIONS: 'student_predictions',
  PERIODIC_TESTS: 'periodicTests',
} as const;

/**
 * Recursively strips `undefined` values from an object.
 * CRITICAL: Firestore `setDoc()` immediately throws `Unsupported field value: undefined`
 * if any property in the document is `undefined` (e.g. imageUrl on a PDF, or optional formulas).
 */
export function sanitizeForFirestore(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForFirestore).filter((item) => item !== undefined);
  }
  if (typeof obj === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        clean[k] = sanitizeForFirestore(v);
      }
    }
    return clean;
  }
  return obj;
}

const isLegacyMockId = (id?: string) =>
  !id ||
  id === 'mat-math-1' ||
  id === 'mat-eng-1' ||
  id === 'mat-chem-1' ||
  id === 'test-doc';

// In-memory cache for reassembled chunked files (avoids repeated Firestore reads and keeps localStorage tiny)
const reassembledChunkCache = new Map<string, string>();

export function cacheReassembledFileData(
  collectionName: 'materials' | 'student_predictions',
  docId: string,
  dataUrl: string
): void {
  if (docId && dataUrl) {
    reassembledChunkCache.set(`${collectionName}:${docId}`, dataUrl);
  }
}

export function getCachedReassembledFileData(
  collectionName: 'materials' | 'student_predictions',
  docId: string
): string | undefined {
  return reassembledChunkCache.get(`${collectionName}:${docId}`);
}

/**
 * Deletes all chunk documents in `{collectionName}/{docId}/chunks`.
 */
async function deleteAllChunksForDoc(
  collectionName: 'materials' | 'student_predictions',
  docId: string
): Promise<void> {
  const chunksColRef = collection(db, collectionName, docId, 'chunks');
  const snap = await getDocs(chunksColRef);
  if (snap.empty) return;

  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 100) {
    const batch = writeBatch(db);
    docs.slice(i, i + 100).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

/**
 * Saves a StudyMaterial or StudentPrediction to Firestore.
 * If `pdfUrl` or `imageUrl` exceeds 700,000 characters, splits it into
 * 700,000-char chunks in `{collectionName}/{docId}/chunks/{index}` and stores
 * only metadata (`isChunked`, `totalChunks`, `chunkedField`) on the parent doc.
 */
async function saveDocumentWithChunking(
  collectionName: 'materials' | 'student_predictions',
  material: StudyMaterial
): Promise<void> {
  const docId = toSafeFirestoreId(material.id);
  const rawPdf = material.pdfUrl || '';
  const rawImg = material.imageUrl || '';
  const targetField: 'pdfUrl' | 'imageUrl' | null =
    rawPdf.length > FIRESTORE_CHUNK_SIZE
      ? 'pdfUrl'
      : rawImg.length > FIRESTORE_CHUNK_SIZE
        ? 'imageUrl'
        : null;

  const parentDocRef = doc(db, collectionName, docId);

  if (targetField) {
    const rawContent = targetField === 'pdfUrl' ? rawPdf : rawImg;
    const chunks = splitStringIntoChunks(rawContent, FIRESTORE_CHUNK_SIZE);

    // Cache locally so the uploader can preview immediately without re-downloading chunks
    cacheReassembledFileData(collectionName, docId, rawContent);

    const parentData: Record<string, any> = {
      ...material,
      id: docId,
      isChunked: true,
      totalChunks: chunks.length,
      chunkedField: targetField,
      mimeType:
        material.mimeType ||
        (targetField === 'pdfUrl' ? 'application/pdf' : 'image/jpeg'),
    };
    delete parentData.pdfUrl;
    delete parentData.imageUrl;

    // 1. Clean any stale chunks first, then write new chunks in batches of 4 (~2.8MB/batch)
    await deleteAllChunksForDoc(collectionName, docId);
    for (let i = 0; i < chunks.length; i += 4) {
      const batch = writeBatch(db);
      const slice = chunks.slice(i, i + 4);
      slice.forEach((chunkData, offset) => {
        const index = i + offset;
        const chunkRef = doc(db, collectionName, docId, 'chunks', String(index));
        batch.set(chunkRef, { index, data: chunkData });
      });
      await batch.commit();
    }

    // 2. Save parent document after all chunks are safely written
    const sanitizedParent = sanitizeForFirestore(parentData);
    await setDoc(parentDocRef, sanitizedParent);
    return;
  }

  // Non-chunked (fits comfortably within 700,000 chars)
  const payload = sanitizeForFirestore({
    ...material,
    id: docId,
    isChunked: false,
    totalChunks: 0,
  });
  await setDoc(parentDocRef, payload, { merge: true });
}

/**
 * Fetches and reassembles chunked file data from `{collectionName}/{docId}/chunks`
 * sorted by `index` ascending. Caches reassembled Data URL in memory.
 */
export async function resolveMaterialFileData(
  material: StudyMaterial,
  collectionName: 'materials' | 'student_predictions' = 'materials'
): Promise<string | undefined> {
  const direct =
    material.fileType === 'pdf'
      ? material.pdfUrl || material.imageUrl
      : material.imageUrl || material.pdfUrl;

  if (direct) return direct;

  const docId = toSafeFirestoreId(material.id);
  const cached = getCachedReassembledFileData(collectionName, docId);
  if (cached) return cached;

  if (!material.isChunked && !material.totalChunks) {
    return undefined;
  }

  const chunksColRef = collection(db, collectionName, docId, 'chunks');
  const snap = await getDocs(chunksColRef);
  if (snap.empty) {
    throw new Error('分割されたファイルデータが見つかりませんでした。');
  }

  const parts = snap.docs
    .map((d) => {
      const data = d.data();
      return {
        index: typeof data.index === 'number' ? data.index : Number(d.id),
        data: String(data.data || ''),
      };
    })
    .sort((a, b) => a.index - b.index);

  if (material.totalChunks && parts.length < material.totalChunks) {
    throw new Error(
      `ファイルデータの一部が不足しています (${parts.length}/${material.totalChunks})。`
    );
  }

  const joined = parts.map((p) => p.data).join('');
  cacheReassembledFileData(collectionName, docId, joined);
  return joined;
}

/**
 * Saves a study material directly to Firebase Firestore (with automatic 700KB chunk splitting for files up to 5MB).
 */
export async function saveMaterialToCloud(material: StudyMaterial): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    await saveDocumentWithChunking(COLLECTIONS.MATERIALS, material);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.MATERIALS);
    console.info(`[Firebase] Successfully saved material to Firestore: ${material.id} (${material.title})`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to save material to Firestore:', errorMsg, material);
    throw new Error(`Firestore保存エラー: ${errorMsg}`);
  }
}

/**
 * Deletes a study material and its chunk subcollection from Firebase Firestore.
 */
export async function deleteMaterialFromCloud(materialId: string): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(materialId);
    await deleteAllChunksForDoc(COLLECTIONS.MATERIALS, docId);
    await deleteDoc(doc(db, COLLECTIONS.MATERIALS, docId));
    reassembledChunkCache.delete(`${COLLECTIONS.MATERIALS}:${docId}`);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.MATERIALS);
    console.info(`[Firebase] Deleted material from Firestore: ${materialId}`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to delete material from Firestore:', errorMsg);
    throw new Error(`Firestore削除エラー: ${errorMsg}`);
  }
}

/**
 * Fetches all study materials from Firebase Firestore once (with TTL local cache).
 */
export async function fetchMaterialsFromCloud(forceRefresh = false): Promise<StudyMaterial[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<StudyMaterial[]>(FIRESTORE_CACHE_KEYS.MATERIALS, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<StudyMaterial[]>(FIRESTORE_CACHE_KEYS.MATERIALS) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.MATERIALS), limit(100)));
    const list: StudyMaterial[] = [];
    snap.forEach((d) => {
      const item = d.data() as StudyMaterial;
      if (item && item.id && !isLegacyMockId(item.id)) {
        list.push(item);
      }
    });
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    setCachedEntry(FIRESTORE_CACHE_KEYS.MATERIALS, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching materials from cloud', err);
    return getStaleCachedData<StudyMaterial[]>(FIRESTORE_CACHE_KEYS.MATERIALS) || [];
  }
}

/**
 * Subscribes to real-time updates for study materials across all devices (PCs, tablets, smartphones).
 */
export function subscribeToMaterials(
  onUpdate: (materials: StudyMaterial[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.MATERIALS), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: StudyMaterial[] = [];
        snapshot.forEach((d) => {
          const item = d.data() as StudyMaterial;
          if (item && item.id && !isLegacyMockId(item.id)) {
            list.push(item);
          }
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('materials subscription', error);
        if (onError) {
          onError(
            new Error(
              isQuotaExceededError(error)
                ? 'Firestoreの日次読み取り上限に達しました（ローカル・サーバー保存で継続動作中）'
                : `リアルタイム同期エラー: ${error.message}`
            )
          );
        }
      }
    );
    return unsubscribe;
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach materials listener', e);
    return () => {};
  }
}

/**
 * Saves or updates student account profile (nickname, password, etc.) in Firebase Firestore.
 * Keyed by attendanceNumber as a string (e.g., "5").
 */
export async function saveStudentToCloud(studentData: Partial<Student> & { attendanceNumber: number }): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const payload = sanitizeForFirestore({
      attendanceNumber: studentData.attendanceNumber,
      nickname: studentData.nickname,
      password: studentData.password,
      hasCustomPassword: studentData.hasCustomPassword,
      avatarColor: studentData.avatarColor,
      role: studentData.role,
      updatedAt: new Date().toISOString(),
    });
    const docRef = doc(db, COLLECTIONS.STUDENTS, String(studentData.attendanceNumber));
    await setDoc(docRef, payload, { merge: true });
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.STUDENTS);
    console.info(`[Firebase] Saved account #${studentData.attendanceNumber} to cloud:`, studentData.nickname);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn(`[Firebase] Failed to save account #${studentData.attendanceNumber}:`, errorMsg);
    throw new Error(`アカウントのクラウド保存エラー: ${errorMsg}`);
  }
}

/**
 * Fetches all student & teacher account profiles from Firebase Firestore once (with 15-min TTL local cache).
 */
export async function fetchStudentsFromCloud(forceRefresh = false): Promise<Partial<Student>[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<Partial<Student>[]>(
      FIRESTORE_CACHE_KEYS.STUDENTS,
      FIRESTORE_STUDENTS_CACHE_TTL_MS
    );
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<Partial<Student>[]>(FIRESTORE_CACHE_KEYS.STUDENTS) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.STUDENTS), limit(60)));
    const list: Partial<Student>[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data && data.attendanceNumber) {
        list.push({
          attendanceNumber: Number(data.attendanceNumber),
          nickname: data.nickname,
          password: data.password,
          hasCustomPassword: data.hasCustomPassword,
          avatarColor: data.avatarColor,
          role: data.role,
        });
      }
    });
    setCachedEntry(FIRESTORE_CACHE_KEYS.STUDENTS, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching students from cloud', err);
    return getStaleCachedData<Partial<Student>[]>(FIRESTORE_CACHE_KEYS.STUDENTS) || [];
  }
}

/**
 * Subscribes to real-time updates for student & teacher accounts across all devices.
 */
export function subscribeToStudents(
  onUpdate: (students: Partial<Student>[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.STUDENTS), limit(60));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Partial<Student>[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data && data.attendanceNumber) {
            list.push({
              attendanceNumber: Number(data.attendanceNumber),
              nickname: data.nickname,
              password: data.password,
              hasCustomPassword: data.hasCustomPassword,
              avatarColor: data.avatarColor,
              role: data.role,
            });
          }
        });
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('students subscription', error);
        if (onError) {
          onError(new Error(`生徒データ同期エラー: ${error.message}`));
        }
      }
    );
    return unsubscribe;
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach students listener', e);
    return () => {};
  }
}

/**
 * Saves a student-created test prediction to Firebase Firestore (with automatic chunk splitting for files up to 5MB).
 */
export async function saveStudentPredictionToCloud(prediction: StudentPrediction): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    await saveDocumentWithChunking(COLLECTIONS.STUDENT_PREDICTIONS, prediction);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.STUDENT_PREDICTIONS);
    console.info(`[Firebase] Saved student prediction to Firestore: ${prediction.id} (${prediction.title})`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to save student prediction to Firestore:', errorMsg);
    throw new Error(`予想問題のクラウド保存エラー: ${errorMsg}`);
  }
}

/**
 * Deletes a student prediction and its chunk subcollection from Firebase Firestore.
 */
export async function deleteStudentPredictionFromCloud(predictionId: string): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(predictionId);
    await deleteAllChunksForDoc(COLLECTIONS.STUDENT_PREDICTIONS, docId);
    await deleteDoc(doc(db, COLLECTIONS.STUDENT_PREDICTIONS, docId));
    reassembledChunkCache.delete(`${COLLECTIONS.STUDENT_PREDICTIONS}:${docId}`);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.STUDENT_PREDICTIONS);
    console.info(`[Firebase] Deleted student prediction from Firestore: ${predictionId}`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to delete student prediction from Firestore:', errorMsg);
    throw new Error(`予想問題の削除エラー: ${errorMsg}`);
  }
}

/**
 * Fetches all student predictions from Firebase Firestore (with TTL local cache).
 */
export async function fetchStudentPredictionsFromCloud(forceRefresh = false): Promise<StudentPrediction[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<StudentPrediction[]>(
      FIRESTORE_CACHE_KEYS.STUDENT_PREDICTIONS,
      FIRESTORE_CACHE_TTL_MS
    );
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<StudentPrediction[]>(FIRESTORE_CACHE_KEYS.STUDENT_PREDICTIONS) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.STUDENT_PREDICTIONS), limit(100)));
    const list: StudentPrediction[] = [];
    snap.forEach((d) => {
      const item = d.data() as StudentPrediction;
      if (item && item.id) {
        list.push(item);
      }
    });
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    setCachedEntry(FIRESTORE_CACHE_KEYS.STUDENT_PREDICTIONS, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching student predictions from cloud', err);
    return getStaleCachedData<StudentPrediction[]>(FIRESTORE_CACHE_KEYS.STUDENT_PREDICTIONS) || [];
  }
}

/**
 * Subscribes to real-time updates for student predictions across all devices.
 */
export function subscribeToStudentPredictions(
  onUpdate: (predictions: StudentPrediction[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.STUDENT_PREDICTIONS), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: StudentPrediction[] = [];
        snapshot.forEach((d) => {
          const item = d.data() as StudentPrediction;
          if (item && item.id) {
            list.push(item);
          }
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('student predictions subscription', error);
        if (onError) {
          onError(new Error(`予想問題リアルタイム同期エラー: ${error.message}`));
        }
      }
    );
    return unsubscribe;
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach student predictions listener', e);
    return () => {};
  }
}

/**
 * Saves or updates a WeeklyQuiz directly in Firebase Firestore (`quizzes` collection).
 */
export async function saveQuizToCloud(quiz: WeeklyQuiz): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const payload = sanitizeForFirestore({
      ...quiz,
      updatedAt: new Date().toISOString(),
    });
    const docRef = doc(db, COLLECTIONS.QUIZZES, quiz.id);
    await setDoc(docRef, payload, { merge: true });
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.QUIZZES);
    console.info(`[Firebase] Saved quiz to Firestore: ${quiz.id} (${quiz.title})`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to save quiz to Firestore:', errorMsg, quiz);
    throw new Error(`小テストのクラウド保存エラー: ${errorMsg}`);
  }
}

/**
 * Deletes a WeeklyQuiz from Firebase Firestore (`quizzes` collection).
 */
export async function deleteQuizFromCloud(quizId: string): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docRef = doc(db, COLLECTIONS.QUIZZES, quizId);
    await deleteDoc(docRef);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.QUIZZES);
    console.info(`[Firebase] Deleted quiz from Firestore: ${quizId}`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to delete quiz from Firestore:', errorMsg);
    throw new Error(`小テストの削除エラー: ${errorMsg}`);
  }
}

/**
 * Fetches all WeeklyQuizzes from Firebase Firestore once (with TTL local cache).
 */
export async function fetchQuizzesFromCloud(forceRefresh = false): Promise<WeeklyQuiz[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<WeeklyQuiz[]>(FIRESTORE_CACHE_KEYS.QUIZZES, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<WeeklyQuiz[]>(FIRESTORE_CACHE_KEYS.QUIZZES) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.QUIZZES), limit(100)));
    const list: WeeklyQuiz[] = [];
    snap.forEach((d) => {
      const item = d.data() as WeeklyQuiz;
      if (item && item.id && Array.isArray(item.questions)) {
        list.push(item);
      }
    });
    setCachedEntry(FIRESTORE_CACHE_KEYS.QUIZZES, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching quizzes from cloud', err);
    return getStaleCachedData<WeeklyQuiz[]>(FIRESTORE_CACHE_KEYS.QUIZZES) || [];
  }
}

/**
 * Subscribes to real-time updates for WeeklyQuizzes across all devices.
 */
export function subscribeToQuizzes(
  onUpdate: (quizzes: WeeklyQuiz[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.QUIZZES), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: WeeklyQuiz[] = [];
        snapshot.forEach((d) => {
          const item = d.data() as WeeklyQuiz;
          if (item && item.id && Array.isArray(item.questions)) {
            list.push(item);
          }
        });
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('quizzes subscription', error);
        if (onError) {
          onError(new Error(`小テストリアルタイム同期エラー: ${error.message}`));
        }
      }
    );
    return unsubscribe;
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach quizzes listener', e);
    return () => {};
  }
}

/**
 * Normalizes a Firestore doc ID so it always satisfies `^[a-zA-Z0-9_-]+$` and <= 128 chars.
 */
function toSafeFirestoreId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

/**
 * Saves a student's quiz result (bestScore, attemptCount, category, quizTitle) to Firebase Firestore.
 */
export async function saveQuizSubmissionToCloud(submission: QuizResult): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(`${submission.quizId}_student_${submission.studentNumber}`);
    const payload = sanitizeForFirestore({
      ...submission,
      id: docId,
      updatedAt: new Date().toISOString(),
    });
    const docRef = doc(db, COLLECTIONS.QUIZ_SUBMISSIONS, docId);
    await setDoc(docRef, payload, { merge: true });
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.QUIZ_SUBMISSIONS);
  } catch (err: any) {
    handleFirestoreReadIssue('Failed to save quiz submission', err);
  }
}

/**
 * Fetches all quiz submissions from Firebase Firestore once (with TTL local cache).
 */
export async function fetchQuizSubmissionsFromCloud(forceRefresh = false): Promise<QuizResult[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<QuizResult[]>(
      FIRESTORE_CACHE_KEYS.QUIZ_SUBMISSIONS,
      FIRESTORE_CACHE_TTL_MS
    );
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<QuizResult[]>(FIRESTORE_CACHE_KEYS.QUIZ_SUBMISSIONS) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.QUIZ_SUBMISSIONS), limit(200)));
    const list: QuizResult[] = [];
    snap.forEach((d) => {
      const item = d.data() as QuizResult;
      if (item && item.quizId && item.studentNumber) {
        list.push({
          ...item,
          id: item.id || d.id,
        });
      }
    });
    setCachedEntry(FIRESTORE_CACHE_KEYS.QUIZ_SUBMISSIONS, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching quiz submissions', err);
    return getStaleCachedData<QuizResult[]>(FIRESTORE_CACHE_KEYS.QUIZ_SUBMISSIONS) || [];
  }
}

/**
 * Subscribes to real-time updates for quiz submissions across all devices.
 */
export function subscribeToQuizSubmissions(
  onUpdate: (submissions: QuizResult[]) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.QUIZ_SUBMISSIONS), limit(200));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: QuizResult[] = [];
        snapshot.forEach((d) => {
          const item = d.data() as QuizResult;
          if (item && item.quizId && item.studentNumber) {
            list.push({
              ...item,
              id: item.id || d.id,
            });
          }
        });
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('quizSubmissions subscription', error);
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach quizSubmissions listener', e);
    return () => {};
  }
}

/**
 * Saves or updates a periodic test schedule in Firebase Firestore.
 * Newly created tests default to `isPublished: false`.
 */
export async function savePeriodicTestToCloud(schedule: PeriodicTestSchedule): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(schedule.id);
    const isPublished = Boolean(schedule.isPublished);
    const normalizedMaxScores = normalizeSubjectMaxScores(schedule.subjectMaxScores);
    const normalizedEnabledSubjects = normalizeEnabledSubjects(schedule.enabledSubjects);
    const payload = sanitizeForFirestore({
      ...schedule,
      id: docId,
      isPublished,
      subjectMaxScores: normalizedMaxScores,
      enabledSubjects: normalizedEnabledSubjects,
    });
    const docRef = doc(db, COLLECTIONS.PERIODIC_TESTS, docId);
    await setDoc(docRef, payload, { merge: true });

    const safeLbId = toTestLeaderboardId(schedule.title);
    const nowIso = new Date().toISOString();
    await Promise.all([
      setDoc(
        doc(db, COLLECTIONS.TEST_LEADERBOARDS, safeLbId),
        sanitizeForFirestore({
          id: safeLbId,
          testTitle: schedule.title.slice(0, 128),
          isPublished,
          updatedAt: nowIso,
        }),
        { merge: true }
      ),
      setDoc(
        doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, safeLbId),
        sanitizeForFirestore({
          id: safeLbId,
          testTitle: schedule.title.slice(0, 128),
          isPublished,
          updatedAt: nowIso,
        }),
        { merge: true }
      ),
    ]);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    console.warn('[Firebase] Failed to save periodic test schedule:', err?.message || err);
    throw new Error(`定期テスト日程のクラウド保存エラー: ${err?.message || err}`);
  }
}

/**
 * Toggles the publication state (`isPublished`) for a periodic test and its anonymous leaderboards.
 */
export async function setPeriodicTestPublishedInCloud(
  testId: string,
  testTitle: string,
  isPublished: boolean,
  date = ''
): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const trimmedTitle = (testTitle || '').trim();
    const safeDocId =
      testId && !testId.startsWith('record-only-')
        ? toSafeFirestoreId(testId)
        : toSafeFirestoreId(`periodic_${toTestLeaderboardId(trimmedTitle)}`);
    const nowIso = new Date().toISOString();

    await setDoc(
      doc(db, COLLECTIONS.PERIODIC_TESTS, safeDocId),
      sanitizeForFirestore({
        id: safeDocId,
        title: trimmedTitle,
        date,
        isPublished: Boolean(isPublished),
        updatedAt: nowIso,
      }),
      { merge: true }
    );

    if (trimmedTitle) {
      const safeLbId = toTestLeaderboardId(trimmedTitle);
      await Promise.all([
        setDoc(
          doc(db, COLLECTIONS.TEST_LEADERBOARDS, safeLbId),
          sanitizeForFirestore({
            id: safeLbId,
            testTitle: trimmedTitle.slice(0, 128),
            isPublished: Boolean(isPublished),
            updatedAt: nowIso,
          }),
          { merge: true }
        ),
        setDoc(
          doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, safeLbId),
          sanitizeForFirestore({
            id: safeLbId,
            testTitle: trimmedTitle.slice(0, 128),
            isPublished: Boolean(isPublished),
            updatedAt: nowIso,
          }),
          { merge: true }
        ),
      ]);
    }
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS);
    invalidateCachePrefix('fs_cache_top_');
    invalidateCachePrefix('fs_cache_standing_');
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    console.warn('[Firebase] Failed to update test publication status:', err?.message || err);
    throw new Error(`公開設定の更新エラー: ${err?.message || err}`);
  }
}

/**
 * Edits a periodic test's title and/or date, migrating associated testRecords and leaderboards if renamed.
 */
export async function renamePeriodicTestInCloud(
  testId: string,
  oldTitle: string,
  newTitle: string,
  newDate: string,
  isPublished: boolean,
  subjectMaxScores?: Record<string, number>,
  enabledSubjects?: string[]
): Promise<void> {
  const trimmedOld = (oldTitle || '').trim();
  const trimmedNew = (newTitle || '').trim();
  if (!trimmedNew || isFirestoreQuotaExceeded()) return;
  try {
    const docId =
      testId && !testId.startsWith('record-only-')
        ? toSafeFirestoreId(testId)
        : toSafeFirestoreId(`periodic_${toTestLeaderboardId(trimmedNew)}`);
    const nowIso = new Date().toISOString();
    const normalizedMaxScores = normalizeSubjectMaxScores(subjectMaxScores);
    const normalizedEnabledSubjects = normalizeEnabledSubjects(enabledSubjects);

    await setDoc(
      doc(db, COLLECTIONS.PERIODIC_TESTS, docId),
      sanitizeForFirestore({
        id: docId,
        title: trimmedNew,
        date: newDate,
        isPublished: Boolean(isPublished),
        subjectMaxScores: normalizedMaxScores,
        enabledSubjects: normalizedEnabledSubjects,
        updatedAt: nowIso,
      }),
      { merge: true }
    );

    const newSafeLbId = toTestLeaderboardId(trimmedNew);
    await Promise.all([
      setDoc(
        doc(db, COLLECTIONS.TEST_LEADERBOARDS, newSafeLbId),
        sanitizeForFirestore({
          id: newSafeLbId,
          testTitle: trimmedNew.slice(0, 128),
          isPublished: Boolean(isPublished),
          updatedAt: nowIso,
        }),
        { merge: true }
      ),
      setDoc(
        doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, newSafeLbId),
        sanitizeForFirestore({
          id: newSafeLbId,
          testTitle: trimmedNew.slice(0, 128),
          isPublished: Boolean(isPublished),
          updatedAt: nowIso,
        }),
        { merge: true }
      ),
    ]);

    // Query all testRecords matching trimmedOld or trimmedNew to migrate/recalculate official max scores
    const titlesToMatch = Array.from(new Set([trimmedOld, trimmedNew].filter(Boolean)));
    const docMap = new Map<string, any>();
    for (const t of titlesToMatch) {
      const snap = await getDocs(
        query(collection(db, COLLECTIONS.TEST_RECORDS), where('testTitle', '==', t))
      );
      snap.docs.forEach((d) => docMap.set(d.id, d));
    }

    const matchedDocs = Array.from(docMap.values());
    const recalculatedById = new Map<string, TestRecord>();
    const affectedStudentNumbers = new Set<number>();

    for (let i = 0; i < matchedDocs.length; i += 100) {
      const batch = writeBatch(db);
      const chunk = matchedDocs.slice(i, i + 100);
      chunk.forEach((d) => {
        const raw = d.data() as TestRecord;
        const updatedRecord = applyOfficialMaxScoresToRecord(
          {
            ...raw,
            id: raw.id || d.id,
            testTitle: trimmedNew,
            testDate: newDate || raw.testDate,
            updatedAt: nowIso,
          },
          normalizedMaxScores,
          { clampScoresToMax: false }
        );
        recalculatedById.set(d.id, updatedRecord);
        if (typeof updatedRecord.studentNumber === 'number') {
          affectedStudentNumbers.add(updatedRecord.studentNumber);
        }

        batch.set(
          d.ref,
          sanitizeForFirestore({
            testTitle: updatedRecord.testTitle,
            testDate: updatedRecord.testDate,
            maxScores: updatedRecord.maxScores,
            subjectDetails: updatedRecord.subjectDetails,
            subjectCount: updatedRecord.subjectCount,
            averageScore: updatedRecord.averageScore,
            totalScore: updatedRecord.totalScore,
            totalMaxScore: updatedRecord.totalMaxScore,
            updatedAt: nowIso,
          }),
          { merge: true }
        );

        if (typeof updatedRecord.studentNumber === 'number') {
          const opaqueId = toOpaqueLeaderboardEntryId(trimmedNew, updatedRecord.studentNumber);
          const maxScore = Math.max(1, resolveRecordMaxScore(updatedRecord));
          const scoreRate = calcRatePercent(updatedRecord.totalScore, maxScore) ?? 0;
          const subjectCount = getRecordSubjectCount(updatedRecord);
          const averageScore = calcSubjectAverage(updatedRecord.totalScore, subjectCount);
          batch.set(
            doc(db, COLLECTIONS.TEST_LEADERBOARDS, newSafeLbId, 'entries', opaqueId),
            sanitizeForFirestore({
              score: updatedRecord.totalScore,
              maxScore,
              scoreRate,
              subjectCount,
              averageScore,
              updatedAt: nowIso,
            }),
            { merge: true }
          );
        }
      });
      await batch.commit();
    }

    // Update ONLY explicitly registered growthLeaderboards entries for affected students
    for (const studentNum of affectedStudentNumbers) {
      try {
        const studentSnap = await getDocs(
          query(collection(db, COLLECTIONS.TEST_RECORDS), where('studentNumber', '==', studentNum))
        );
        const studentRecords: TestRecord[] = [];
        studentSnap.forEach((d) => {
          const override = recalculatedById.get(d.id);
          if (override) {
            studentRecords.push(override);
          } else {
            const raw = d.data() as TestRecord;
            if (raw && raw.testTitle) {
              studentRecords.push({ ...raw, id: raw.id || d.id });
            }
          }
        });

        for (const rec of studentRecords) {
          if (!rec.registeredGrowth) continue;
          const updatedTargetTitle =
            trimmedOld && rec.registeredGrowth.targetTestTitle === trimmedOld
              ? trimmedNew
              : rec.registeredGrowth.targetTestTitle || rec.testTitle;
          const updatedBaseTitle =
            trimmedOld && rec.registeredGrowth.baseTestTitle === trimmedOld
              ? trimmedNew
              : rec.registeredGrowth.baseTestTitle;
          const baseRec = studentRecords.find((r) => r.testTitle.trim() === updatedBaseTitle.trim());
          const recalculatedRate =
            baseRec ? calculateRateDeltaAgainstBaseline(rec, baseRec) : null;
          const nextGrowthRate = recalculatedRate ?? rec.registeredGrowth.growthRate;
          const updatedReg: GrowthRegistration = {
            ...rec.registeredGrowth,
            baseTestTitle: updatedBaseTitle,
            targetTestTitle: updatedTargetTitle,
            growthRate: nextGrowthRate,
          };

          await setDoc(
            doc(db, COLLECTIONS.TEST_RECORDS, toSafeFirestoreId(rec.id)),
            sanitizeForFirestore({ registeredGrowth: updatedReg, updatedAt: nowIso }),
            { merge: true }
          );

          const lbId = toTestLeaderboardId(rec.testTitle);
          const opaqueId = toOpaqueLeaderboardEntryId(rec.testTitle, studentNum);
          await setDoc(
            doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, lbId, 'entries', opaqueId),
            sanitizeForFirestore({
              rateDelta: nextGrowthRate,
              growthRate: nextGrowthRate,
              isRegistered: true,
              registeredAt: updatedReg.registeredAt || nowIso,
              updatedAt: nowIso,
            }),
            { merge: true }
          );
        }
      } catch (e) {
        console.warn(`[Firebase] Non-fatal growth recalc notice for student #${studentNum}:`, e);
      }
    }

    if (trimmedOld && trimmedOld !== trimmedNew) {
      const oldSafeLbId = toTestLeaderboardId(trimmedOld);
      const [oldEntries, oldGrowthEntries] = await Promise.all([
        getDocs(collection(db, COLLECTIONS.TEST_LEADERBOARDS, oldSafeLbId, 'entries')).catch(() => null),
        getDocs(collection(db, COLLECTIONS.GROWTH_LEADERBOARDS, oldSafeLbId, 'entries')).catch(() => null),
      ]);
      const cleanupRefs: any[] = [
        doc(db, COLLECTIONS.TEST_LEADERBOARDS, oldSafeLbId),
        doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, oldSafeLbId),
      ];
      if (oldEntries && !oldEntries.empty) {
        oldEntries.docs.forEach((d) => cleanupRefs.push(d.ref));
      }
      if (oldGrowthEntries && !oldGrowthEntries.empty) {
        oldGrowthEntries.docs.forEach((d) => cleanupRefs.push(d.ref));
      }
      await deleteDocRefsInBatches(cleanupRefs);
    }
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS);
    invalidateCachePrefix('fs_cache_admin_records_');
    invalidateCachePrefix('fs_cache_test_records_');
    invalidateCachePrefix('fs_cache_top_');
    invalidateCachePrefix('fs_cache_standing_');
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    console.warn('[Firebase] Failed to rename/edit periodic test:', err?.message || err);
    throw new Error(`定期テストの編集エラー: ${err?.message || err}`);
  }
}

/**
 * Admin-only helper: returns submitted record counts per test title from Firestore using server-side count().
 */
export async function fetchTestSubmissionCountsFromCloud(
  testTitles: string[],
  forceRefresh = false
): Promise<Record<string, number>> {
  const unique = Array.from(new Set(testTitles.map((t) => t.trim()).filter(Boolean)));
  if (unique.length === 0) return {};

  if (!forceRefresh) {
    const cached = getCachedEntry<Record<string, number>>(
      FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS,
      FIRESTORE_CACHE_TTL_MS
    );
    if (cached.hit && unique.every((t) => typeof cached.data[t] === 'number')) {
      return cached.data;
    }
  }

  const stale = getStaleCachedData<Record<string, number>>(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS) || {};
  if (isFirestoreQuotaExceeded()) return stale;

  const counts: Record<string, number> = { ...stale };
  await Promise.all(
    unique.map(async (title) => {
      if (isFirestoreQuotaExceeded()) {
        counts[title] = stale[title] ?? 0;
        return;
      }
      try {
        const snap = await getCountFromServer(
          query(collection(db, COLLECTIONS.TEST_RECORDS), where('testTitle', '==', title))
        );
        counts[title] = snap.data().count;
      } catch (err: any) {
        if (isQuotaExceededError(err)) {
          markFirestoreQuotaExceeded(err);
        }
        counts[title] = stale[title] ?? 0;
      }
    })
  );
  if (!isFirestoreQuotaExceeded()) {
    setCachedEntry(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS, counts);
  }
  return counts;
}

/**
 * Admin-only helper: fetches submitted testRecords for a SINGLE test title on demand
 * with TTL local caching so reopening the check modal uses zero extra Firestore reads.
 */
export async function fetchAdminTestRecordsFromCloud(
  testTitle: string,
  forceRefresh = false
): Promise<TestRecord[]> {
  const trimmedTitle = (testTitle || '').trim();
  if (!trimmedTitle) return [];

  const testKey = toTestLeaderboardId(trimmedTitle);
  const cacheKey = FIRESTORE_CACHE_KEYS.ADMIN_TEST_RECORDS(testKey);

  if (!forceRefresh) {
    const cached = getCachedEntry<TestRecord[]>(cacheKey, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }

  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<TestRecord[]>(cacheKey) || [];
  }

  try {
    const q = query(
      collection(db, COLLECTIONS.TEST_RECORDS),
      where('testTitle', '==', trimmedTitle),
      limit(100)
    );
    const snap = await getDocs(q);
    const list: TestRecord[] = [];
    snap.forEach((d) => {
      const item = d.data() as TestRecord;
      if (
        item &&
        typeof item.testTitle === 'string' &&
        item.testTitle.trim() === trimmedTitle &&
        Number.isFinite(Number(item.studentNumber)) &&
        Number(item.studentNumber) !== 999
      ) {
        list.push({
          ...item,
          id: item.id || d.id,
        });
      }
    });
    setCachedEntry(cacheKey, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Admin testRecords fetch', err);
    return getStaleCachedData<TestRecord[]>(cacheKey) || [];
  }
}

/**
 * Deletes a periodic test schedule from Firebase Firestore.
 */
export async function deletePeriodicTestFromCloud(testId: string): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docRef = doc(db, COLLECTIONS.PERIODIC_TESTS, toSafeFirestoreId(testId));
    await deleteDoc(docRef);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    console.warn('[Firebase] Failed to delete periodic test schedule:', err?.message || err);
    throw new Error(`定期テスト日程の削除エラー: ${err?.message || err}`);
  }
}

/**
 * Fetches all periodic test schedules from Firebase Firestore once (with TTL local cache).
 */
export async function fetchPeriodicTestsFromCloud(forceRefresh = false): Promise<PeriodicTestSchedule[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<PeriodicTestSchedule[]>(
      FIRESTORE_CACHE_KEYS.PERIODIC_TESTS,
      FIRESTORE_CACHE_TTL_MS
    );
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<PeriodicTestSchedule[]>(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.PERIODIC_TESTS), limit(50)));
    const list: PeriodicTestSchedule[] = [];
    snap.forEach((d) => {
      const item = d.data() as PeriodicTestSchedule;
      if (item && item.title) {
        list.push({
          ...item,
          id: item.id || d.id,
          date: item.date || '',
          isPublished: Boolean(item.isPublished),
          subjectMaxScores: normalizeSubjectMaxScores(item.subjectMaxScores),
          enabledSubjects: normalizeEnabledSubjects(item.enabledSubjects),
        });
      }
    });
    list.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    setCachedEntry(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching periodic tests', err);
    return getStaleCachedData<PeriodicTestSchedule[]>(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS) || [];
  }
}

/**
 * Subscribes to real-time updates for periodic test schedules.
 */
export function subscribeToPeriodicTests(
  onUpdate: (schedules: PeriodicTestSchedule[]) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.PERIODIC_TESTS), limit(50));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: PeriodicTestSchedule[] = [];
        snapshot.forEach((d) => {
          const item = d.data() as PeriodicTestSchedule;
          if (item && item.title) {
            list.push({
              ...item,
              id: item.id || d.id,
              date: item.date || '',
              isPublished: Boolean(item.isPublished),
              subjectMaxScores: normalizeSubjectMaxScores(item.subjectMaxScores),
              enabledSubjects: normalizeEnabledSubjects(item.enabledSubjects),
            });
          }
        });
        list.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('periodicTests subscription', error);
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach periodicTests listener', e);
    return () => {};
  }
}

export function isOctoberPost(p: { id?: string; createdAt?: string }): boolean {
  if (!p) return false;
  if (['post-1', 'post-2', 'post-3', 'post-4'].includes(p.id || '')) return true;
  const createdAt = p.createdAt || '';
  if (createdAt.includes('-10-') || createdAt.startsWith('2026-10')) {
    const d = new Date(createdAt);
    if (!isNaN(d.getTime()) && d.getFullYear() === 2026 && d.getMonth() === 9) {
      return true;
    }
  }
  return false;
}

function normalizeForumPost(raw: any, fallbackId?: string): ForumPost | null {
  if (!raw || !raw.title) return null;
  const id = raw.id || fallbackId;
  if (!id) return null;
  if (isOctoberPost({ id: String(id), createdAt: raw.createdAt })) {
    return null;
  }
  return {
    id: String(id),
    studentNumber: Number(raw.studentNumber) || 0,
    authorNickname: String(raw.authorNickname || '匿名'),
    subjectTag: String(raw.subjectTag || '質問'),
    title: String(raw.title),
    content: String(raw.content || ''),
    createdAt: String(raw.createdAt || new Date().toISOString()),
    createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : (Date.parse(raw.createdAt) || 0),
    reactions: {
      like: Number(raw.reactions?.like) || 0,
      heart: Number(raw.reactions?.heart) || 0,
      lightbulb: Number(raw.reactions?.lightbulb) || 0,
    },
    comments: Array.isArray(raw.comments) ? raw.comments : [],
  };
}

/**
 * Saves or updates a class forum post in Firebase Firestore (`posts` collection).
 * Throws an explicit error on failure so the UI can notify or retry instead of silently losing posts.
 */
export async function savePostToCloud(post: ForumPost): Promise<void> {
  if (isOctoberPost(post)) {
    console.warn(`[Firebase] Ignored saving deleted October post: ${post.id}`);
    return;
  }
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(post.id);
    const payload = sanitizeForFirestore({
      ...post,
      id: docId,
      createdAtMs: post.createdAtMs || Date.parse(post.createdAt) || Date.now(),
      reactions: {
        like: Number(post.reactions?.like) || 0,
        heart: Number(post.reactions?.heart) || 0,
        lightbulb: Number(post.reactions?.lightbulb) || 0,
      },
      comments: Array.isArray(post.comments) ? post.comments : [],
    });
    const docRef = doc(db, COLLECTIONS.POSTS, docId);
    await setDoc(docRef, payload, { merge: true });
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.POSTS);
    console.info(`[Firebase] Saved forum post to Firestore: ${docId} (${post.title})`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to save forum post:', errorMsg);
    throw new Error(`掲示板のクラウド保存エラー: ${errorMsg}`);
  }
}

/**
 * Deletes a class forum post from Firebase Firestore (`posts` collection).
 */
export async function deletePostFromCloud(postId: string): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(postId);
    const docRef = doc(db, COLLECTIONS.POSTS, docId);
    await deleteDoc(docRef);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.POSTS);
    console.info(`[Firebase] Deleted forum post: ${docId}`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to delete forum post:', errorMsg);
    throw new Error(`掲示板のクラウド削除エラー: ${errorMsg}`);
  }
}

/**
 * Fetches all class forum posts from Firebase Firestore once (with TTL local cache).
 */
export async function fetchPostsFromCloud(forceRefresh = false): Promise<ForumPost[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<ForumPost[]>(FIRESTORE_CACHE_KEYS.POSTS, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<ForumPost[]>(FIRESTORE_CACHE_KEYS.POSTS) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.POSTS), limit(100)));
    const list: ForumPost[] = [];
    snap.forEach((d) => {
      const normalized = normalizeForumPost(d.data(), d.id);
      if (normalized) {
        list.push(normalized);
      }
    });
    list.sort((a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0));
    setCachedEntry(FIRESTORE_CACHE_KEYS.POSTS, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching forum posts', err);
    return getStaleCachedData<ForumPost[]>(FIRESTORE_CACHE_KEYS.POSTS) || [];
  }
}

/**
 * Subscribes to real-time updates for class forum posts across all devices.
 */
export function subscribeToPosts(
  onUpdate: (posts: ForumPost[]) => void,
  onError?: (error: Error) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.POSTS), limit(100));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: ForumPost[] = [];
        snapshot.forEach((d) => {
          const normalized = normalizeForumPost(d.data(), d.id);
          if (normalized) {
            list.push(normalized);
          }
        });
        list.sort((a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('posts subscription', error);
        if (onError) {
          onError(
            new Error(
              isQuotaExceededError(error)
                ? 'Firestoreの日次読み取り上限に達しました（ローカル・サーバー保存で継続動作中）'
                : `掲示板リアルタイム同期エラー: ${error.message}`
            )
          );
        }
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach posts listener', e);
    return () => {};
  }
}

function hashStringHex(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function toTestLeaderboardId(testTitle: string): string {
  return `test_${hashStringHex((testTitle || '').trim())}`;
}

export function toOpaqueLeaderboardEntryId(testTitle: string, studentNumber: number): string {
  return `entry_${hashStringHex(`classhub_1_8_anon_v1::${(testTitle || '').trim()}::${studentNumber}`)}`;
}

function getRecordMaxForLeaderboard(record: TestRecord): number {
  return resolveRecordMaxScore(record);
}

/**
 * Mirrors a single TestRecord (plus optional EXPLICITLY REGISTERED growth delta) to the anonymous
 * per-test leaderboard subcollections so public TOP-N queries never touch PII.
 */
export async function syncTestRecordToAnonymousLeaderboards(
  record: TestRecord,
  growthInfo?: { rateDelta: number; registeredAt?: string } | null
): Promise<void> {
  if (!record?.testTitle || record.studentNumber === undefined || isFirestoreQuotaExceeded()) return;
  try {
    const testId = toTestLeaderboardId(record.testTitle);
    const opaqueId = toOpaqueLeaderboardEntryId(record.testTitle, record.studentNumber);
    const maxScore = Math.max(1, getRecordMaxForLeaderboard(record));
    const scoreRate = calcRatePercent(record.totalScore, maxScore) ?? 0;
    const subjectCount = getRecordSubjectCount(record);
    const averageScore = calcSubjectAverage(record.totalScore, subjectCount);
    const nowIso = record.updatedAt || new Date().toISOString();

    await setDoc(
      doc(db, COLLECTIONS.TEST_LEADERBOARDS, testId),
      sanitizeForFirestore({
        id: testId,
        testTitle: record.testTitle.slice(0, 128),
        updatedAt: nowIso,
      }),
      { merge: true }
    );

    await setDoc(
      doc(db, COLLECTIONS.TEST_LEADERBOARDS, testId, 'entries', opaqueId),
      sanitizeForFirestore({
        score: record.totalScore,
        maxScore,
        scoreRate,
        subjectCount,
        averageScore,
        updatedAt: nowIso,
      }),
      { merge: true }
    );

    const registeredGrowth =
      growthInfo && typeof growthInfo.rateDelta === 'number'
        ? {
            rateDelta: growthInfo.rateDelta,
            registeredAt: growthInfo.registeredAt || nowIso,
          }
        : record.registeredGrowth
          ? {
              rateDelta: record.registeredGrowth.growthRate,
              registeredAt: record.registeredGrowth.registeredAt || nowIso,
            }
          : null;

    if (registeredGrowth && typeof registeredGrowth.rateDelta === 'number') {
      await setDoc(
        doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId),
        sanitizeForFirestore({
          id: testId,
          testTitle: record.testTitle.slice(0, 128),
          updatedAt: nowIso,
        }),
        { merge: true }
      );

      await setDoc(
        doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId, 'entries', opaqueId),
        sanitizeForFirestore({
          rateDelta: registeredGrowth.rateDelta,
          growthRate: registeredGrowth.rateDelta,
          isRegistered: true,
          registeredAt: registeredGrowth.registeredAt,
          updatedAt: nowIso,
        }),
        { merge: true }
      );
    }
  } catch (err: any) {
    handleFirestoreReadIssue('syncTestRecordToAnonymousLeaderboards', err);
  }
}

/**
 * Explicitly registers (or overwrites) a student's chosen comparison growth rate
 * onto their target TestRecord and anonymous `growthLeaderboards` entry.
 */
export async function registerGrowthForLeaderboardInCloud(
  targetRecord: TestRecord,
  registration: GrowthRegistration
): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(targetRecord.id);
    const nowIso = new Date().toISOString();
    const payload = sanitizeForFirestore({
      ...targetRecord,
      id: docId,
      registeredGrowth: registration,
      updatedAt: targetRecord.updatedAt || nowIso,
    });
    await setDoc(doc(db, COLLECTIONS.TEST_RECORDS, docId), payload, { merge: true });

    const testId = toTestLeaderboardId(targetRecord.testTitle);
    const opaqueId = toOpaqueLeaderboardEntryId(targetRecord.testTitle, targetRecord.studentNumber);

    await setDoc(
      doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId),
      sanitizeForFirestore({
        id: testId,
        testTitle: targetRecord.testTitle.slice(0, 128),
        updatedAt: nowIso,
      }),
      { merge: true }
    );

    await setDoc(
      doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId, 'entries', opaqueId),
      sanitizeForFirestore({
        rateDelta: registration.growthRate,
        growthRate: registration.growthRate,
        isRegistered: true,
        registeredAt: registration.registeredAt,
        updatedAt: nowIso,
      }),
      { merge: true }
    );

    invalidateCacheKey(FIRESTORE_CACHE_KEYS.MY_TEST_RECORDS(targetRecord.studentNumber));
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.ADMIN_TEST_RECORDS(testId));
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.TOP_GROWTH(testId));
    invalidateCachePrefix(`fs_cache_standing_${testId}_`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to register growth rate:', errorMsg);
    throw new Error(`成長率ランキング登録エラー: ${errorMsg}`);
  }
}

/**
 * Saves or updates a student's own test score record in Firebase Firestore
 * (`testRecords` collection) and updates their anonymous entry in `testLeaderboards`
 * (and `growthLeaderboards` ONLY if growth rate has been explicitly registered).
 */
export async function saveTestRecordToCloud(
  record: TestRecord,
  growthInfo?: { rateDelta: number; registeredAt?: string } | null
): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  try {
    const docId = toSafeFirestoreId(record.id);
    const payload = sanitizeForFirestore({
      ...record,
      id: docId,
      updatedAt: record.updatedAt || new Date().toISOString(),
    });
    const docRef = doc(db, COLLECTIONS.TEST_RECORDS, docId);
    await setDoc(docRef, payload, { merge: true });
    await syncTestRecordToAnonymousLeaderboards(record, growthInfo);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.MY_TEST_RECORDS(record.studentNumber));
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS);
    const testKey = toTestLeaderboardId(record.testTitle);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.ADMIN_TEST_RECORDS(testKey));
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.TOP_RANKINGS(testKey));
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.TOP_GROWTH(testKey));
    invalidateCachePrefix(`fs_cache_standing_${testKey}_`);
    console.info(`[Firebase] Saved test record and anonymous leaderboard entry: ${docId}`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    const errorMsg = err?.message || String(err);
    console.warn('[Firebase] Failed to save test record:', errorMsg);
    throw new Error(`成績データのクラウド保存エラー: ${errorMsg}`);
  }
}

/**
 * Fetches ONLY the logged-in student's own test score records from Firestore (with TTL local cache).
 * Uses `where('studentNumber', '==', studentNumber)` so other students' raw records
 * are never transferred over the network.
 */
export async function fetchMyTestRecordsFromCloud(
  studentNumber: number,
  forceRefresh = false
): Promise<TestRecord[]> {
  if (!studentNumber || studentNumber === 999) return [];
  const cacheKey = FIRESTORE_CACHE_KEYS.MY_TEST_RECORDS(studentNumber);
  if (!forceRefresh) {
    const cached = getCachedEntry<TestRecord[]>(cacheKey, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<TestRecord[]>(cacheKey) || [];
  }
  try {
    const q = query(
      collection(db, COLLECTIONS.TEST_RECORDS),
      where('studentNumber', '==', studentNumber),
      limit(50)
    );
    const snap = await getDocs(q);
    const list: TestRecord[] = [];
    snap.forEach((d) => {
      const item = d.data() as TestRecord;
      if (item && item.testTitle && item.studentNumber === studentNumber) {
        list.push({
          ...item,
          id: item.id || d.id,
        });
      }
    });
    setCachedEntry(cacheKey, list);
    return list;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching own test records', err);
    return getStaleCachedData<TestRecord[]>(cacheKey) || [];
  }
}

/**
 * Subscribes ONLY to the logged-in student's own test records in Firestore.
 */
export function subscribeToMyTestRecords(
  studentNumber: number,
  onUpdate: (records: TestRecord[]) => void
): () => void {
  if (!studentNumber || isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(
      collection(db, COLLECTIONS.TEST_RECORDS),
      where('studentNumber', '==', studentNumber),
      limit(50)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const list: TestRecord[] = [];
        snapshot.forEach((d) => {
          const item = d.data() as TestRecord;
          if (item && item.testTitle && item.studentNumber === studentNumber) {
            list.push({
              ...item,
              id: item.id || d.id,
            });
          }
        });
        onUpdate(list);
      },
      (error) => {
        handleFirestoreReadIssue('own testRecords subscription', error);
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach own testRecords listener', e);
    return () => {};
  }
}

/**
 * Fetches available test titles from `testLeaderboards` metadata docs without downloading any scores (with TTL cache).
 */
export async function fetchLeaderboardTestTitles(forceRefresh = false): Promise<string[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<string[]>(
      FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES,
      FIRESTORE_CACHE_TTL_MS
    );
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<string[]>(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.TEST_LEADERBOARDS), limit(50)));
    const titles: string[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data && typeof data.testTitle === 'string' && data.testTitle.trim()) {
        titles.push(data.testTitle.trim());
      }
    });
    setCachedEntry(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES, titles);
    return titles;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching leaderboard test titles', err);
    return getStaleCachedData<string[]>(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES) || [];
  }
}

/**
 * Fetches ONLY the top `limitCount` anonymous score entries for a test via server-side orderBy + limit (with TTL cache).
 * Lower-ranked records are NEVER downloaded to the client.
 */
export async function fetchPublicTopLeaderboard(
  testTitle: string,
  limitCount = PUBLIC_TOP_LIMIT,
  forceRefresh = false
): Promise<AnonymousRankEntry[]> {
  if (!testTitle) return [];
  const testId = toTestLeaderboardId(testTitle);
  const cacheKey = FIRESTORE_CACHE_KEYS.TOP_RANKINGS(testId);
  if (!forceRefresh) {
    const cached = getCachedEntry<AnonymousRankEntry[]>(cacheKey, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<AnonymousRankEntry[]>(cacheKey) || [];
  }
  try {
    const q = query(
      collection(db, COLLECTIONS.TEST_LEADERBOARDS, testId, 'entries'),
      orderBy('scoreRate', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    const entries: Array<{
      score: number;
      maxScore: number;
      scoreRate: number;
      subjectCount?: number;
      averageScore?: number;
    }> = [];
    snap.forEach((d) => {
      const data = d.data();
      if (typeof data.score === 'number' && typeof data.maxScore === 'number' && typeof data.scoreRate === 'number') {
        const subjectCount =
          typeof data.subjectCount === 'number' && data.subjectCount >= 1
            ? Math.floor(data.subjectCount)
            : undefined;
        const averageScore =
          typeof data.averageScore === 'number'
            ? data.averageScore
            : subjectCount
              ? calcSubjectAverage(data.score, subjectCount)
              : undefined;
        entries.push({
          score: data.score,
          maxScore: data.maxScore,
          scoreRate: data.scoreRate,
          subjectCount,
          averageScore,
        });
      }
    });
    const ranked = calculateAnonymousRankingsFromEntries(entries, limitCount);
    setCachedEntry(cacheKey, ranked);
    return ranked;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching top leaderboard', err);
    return getStaleCachedData<AnonymousRankEntry[]>(cacheKey) || [];
  }
}

/**
 * Subscribes in real time ONLY to the top `limitCount` anonymous score entries for a test.
 */
export function subscribeToPublicTopLeaderboard(
  testTitle: string,
  limitCount: number,
  onUpdate: (rankings: AnonymousRankEntry[]) => void
): () => void {
  if (!testTitle || isFirestoreQuotaExceeded()) return () => {};
  try {
    const testId = toTestLeaderboardId(testTitle);
    const q = query(
      collection(db, COLLECTIONS.TEST_LEADERBOARDS, testId, 'entries'),
      orderBy('scoreRate', 'desc'),
      limit(limitCount)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const entries: Array<{
          score: number;
          maxScore: number;
          scoreRate: number;
          subjectCount?: number;
          averageScore?: number;
        }> = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (typeof data.score === 'number' && typeof data.maxScore === 'number' && typeof data.scoreRate === 'number') {
            const subjectCount =
              typeof data.subjectCount === 'number' && data.subjectCount >= 1
                ? Math.floor(data.subjectCount)
                : undefined;
            const averageScore =
              typeof data.averageScore === 'number'
                ? data.averageScore
                : subjectCount
                  ? calcSubjectAverage(data.score, subjectCount)
                  : undefined;
            entries.push({
              score: data.score,
              maxScore: data.maxScore,
              scoreRate: data.scoreRate,
              subjectCount,
              averageScore,
            });
          }
        });
        onUpdate(calculateAnonymousRankingsFromEntries(entries, limitCount));
      },
      (error) => {
        handleFirestoreReadIssue('top leaderboard subscription', error);
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach top leaderboard listener', e);
    return () => {};
  }
}

/**
 * Fetches ONLY the top `limitCount` explicitly-registered anonymous growth entries for a test via server-side orderBy('growthRate', 'desc') + limit.
 * Legacy auto-seeded docs without `growthRate` are automatically excluded by Firestore's single-field index.
 */
export async function fetchPublicTopGrowthLeaderboard(
  testTitle: string,
  limitCount = PUBLIC_TOP_LIMIT,
  forceRefresh = false
): Promise<AnonymousGrowthEntry[]> {
  if (!testTitle) return [];
  const testId = toTestLeaderboardId(testTitle);
  const cacheKey = FIRESTORE_CACHE_KEYS.TOP_GROWTH(testId);
  if (!forceRefresh) {
    const cached = getCachedEntry<AnonymousGrowthEntry[]>(cacheKey, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<AnonymousGrowthEntry[]>(cacheKey) || [];
  }
  try {
    const q = query(
      collection(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId, 'entries'),
      orderBy('growthRate', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    const entries: Array<{ rateDelta: number }> = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data.isRegistered !== false && typeof data.growthRate === 'number') {
        entries.push({
          rateDelta: data.growthRate,
        });
      }
    });
    const ranked = calculateAnonymousGrowthFromEntries(entries, limitCount);
    setCachedEntry(cacheKey, ranked);
    return ranked;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching top growth leaderboard', err);
    return getStaleCachedData<AnonymousGrowthEntry[]>(cacheKey) || [];
  }
}

/**
 * Subscribes in real time ONLY to the top `limitCount` explicitly-registered anonymous growth entries for a test.
 */
export function subscribeToPublicTopGrowthLeaderboard(
  testTitle: string,
  limitCount: number,
  onUpdate: (rankings: AnonymousGrowthEntry[]) => void
): () => void {
  if (!testTitle || isFirestoreQuotaExceeded()) return () => {};
  try {
    const testId = toTestLeaderboardId(testTitle);
    const q = query(
      collection(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId, 'entries'),
      orderBy('growthRate', 'desc'),
      limit(limitCount)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const entries: Array<{ rateDelta: number }> = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data.isRegistered !== false && typeof data.growthRate === 'number') {
            entries.push({
              rateDelta: data.growthRate,
            });
          }
        });
        onUpdate(calculateAnonymousGrowthFromEntries(entries, limitCount));
      },
      (error) => {
        handleFirestoreReadIssue('top growth leaderboard subscription', error);
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach top growth leaderboard listener', e);
    return () => {};
  }
}

/**
 * Uses Firestore server-side aggregation `getCountFromServer()` to compute the logged-in
 * user's exact rank and total participant count without downloading any other student's score.
 */
export async function fetchMyServerRankStanding(
  testTitle: string,
  myScoreRate: number | null,
  myRegisteredGrowthRate: number | null,
  forceRefresh = false
): Promise<{
  totalParticipants: number;
  myRank: number | null;
  growthRank: number | null;
}> {
  if (!testTitle) {
    return { totalParticipants: 0, myRank: null, growthRank: null };
  }
  const testId = toTestLeaderboardId(testTitle);
  const cacheKey = FIRESTORE_CACHE_KEYS.RANK_STANDING(
    testId,
    myScoreRate === null ? 'none' : String(myScoreRate),
    myRegisteredGrowthRate === null ? 'none' : String(myRegisteredGrowthRate)
  );
  if (!forceRefresh) {
    const cached = getCachedEntry<{
      totalParticipants: number;
      myRank: number | null;
      growthRank: number | null;
    }>(cacheKey, FIRESTORE_CACHE_TTL_MS);
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return (
      getStaleCachedData<{
        totalParticipants: number;
        myRank: number | null;
        growthRank: number | null;
      }>(cacheKey) || { totalParticipants: 0, myRank: null, growthRank: null }
    );
  }
  try {
    const entriesCol = collection(db, COLLECTIONS.TEST_LEADERBOARDS, testId, 'entries');
    const totalSnap = await getCountFromServer(entriesCol);
    const totalParticipants = totalSnap.data().count;

    let myRank: number | null = null;
    if (myScoreRate !== null) {
      const aheadSnap = await getCountFromServer(
        query(entriesCol, where('scoreRate', '>', myScoreRate))
      );
      myRank = aheadSnap.data().count + 1;
    }

    let growthRank: number | null = null;
    if (myRegisteredGrowthRate !== null) {
      const growthCol = collection(db, COLLECTIONS.GROWTH_LEADERBOARDS, testId, 'entries');
      const aheadGrowthSnap = await getCountFromServer(
        query(growthCol, where('growthRate', '>', myRegisteredGrowthRate))
      );
      growthRank = aheadGrowthSnap.data().count + 1;
    }

    const result = { totalParticipants, myRank, growthRank };
    setCachedEntry(cacheKey, result);
    return result;
  } catch (err: any) {
    handleFirestoreReadIssue('Error counting server rank standing', err);
    return (
      getStaleCachedData<{
        totalParticipants: number;
        myRank: number | null;
        growthRank: number | null;
      }>(cacheKey) || { totalParticipants: 0, myRank: null, growthRank: null }
    );
  }
}

async function deleteDocRefsInBatches(refs: any[]): Promise<void> {
  for (let i = 0; i < refs.length; i += 100) {
    const batch = writeBatch(db);
    refs.slice(i, i + 100).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

/**
 * Fetches all deleted periodic test titles (tombstones) from Firestore (with TTL cache).
 */
export async function fetchDeletedTestTitlesFromCloud(forceRefresh = false): Promise<string[]> {
  if (!forceRefresh) {
    const cached = getCachedEntry<string[]>(
      FIRESTORE_CACHE_KEYS.DELETED_TEST_TITLES,
      FIRESTORE_CACHE_TTL_MS
    );
    if (cached.hit) return cached.data;
  }
  if (isFirestoreQuotaExceeded()) {
    return getStaleCachedData<string[]>(FIRESTORE_CACHE_KEYS.DELETED_TEST_TITLES) || [];
  }
  try {
    const snap = await getDocs(query(collection(db, COLLECTIONS.DELETED_TESTS), limit(50)));
    const titles: string[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (data && typeof data.title === 'string' && data.title.trim()) {
        titles.push(data.title.trim());
      }
    });
    setCachedEntry(FIRESTORE_CACHE_KEYS.DELETED_TEST_TITLES, titles);
    return titles;
  } catch (err: any) {
    handleFirestoreReadIssue('Error fetching deleted test titles', err);
    return getStaleCachedData<string[]>(FIRESTORE_CACHE_KEYS.DELETED_TEST_TITLES) || [];
  }
}

/**
 * Subscribes to real-time deleted periodic test tombstones so stale clients immediately purge them.
 */
export function subscribeToDeletedTestTitles(
  onUpdate: (titles: string[]) => void
): () => void {
  if (isFirestoreQuotaExceeded()) return () => {};
  try {
    const q = query(collection(db, COLLECTIONS.DELETED_TESTS), limit(50));
    return onSnapshot(
      q,
      (snapshot) => {
        const titles: string[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data && typeof data.title === 'string' && data.title.trim()) {
            titles.push(data.title.trim());
          }
        });
        onUpdate(titles);
      },
      (error) => {
        handleFirestoreReadIssue('deletedTests subscription', error);
      }
    );
  } catch (e: any) {
    handleFirestoreReadIssue('Failed to attach deletedTests listener', e);
    return () => {};
  }
}

/**
 * Removes a deleted-test tombstone when a periodic test with that name is newly registered.
 */
export async function clearDeletedTestTombstone(testTitle: string): Promise<void> {
  const trimmed = (testTitle || '').trim();
  if (!trimmed || isFirestoreQuotaExceeded()) return;
  try {
    const safeId = toTestLeaderboardId(trimmed);
    await deleteDoc(doc(db, COLLECTIONS.DELETED_TESTS, safeId));
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.DELETED_TEST_TITLES);
  } catch (err: any) {
    handleFirestoreReadIssue('Failed to clear deleted test tombstone', err);
  }
}

/**
 * Cascade-deletes a periodic test and ALL associated data from Firestore:
 * 1. Writes a tombstone to `deletedTests/{safeId}`
 * 2. Deletes `periodicTests` schedule docs (by ID and by matching title)
 * 3. Deletes ALL `testRecords` matching `testTitle` across all students
 * 4. Deletes ALL entries + parent doc in `testLeaderboards/{safeId}`
 * 5. Deletes ALL entries + parent doc in `growthLeaderboards/{safeId}`
 */
export async function cascadeDeleteTestFromCloud(
  testTitle: string,
  testId?: string
): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  const trimmedTitle = (testTitle || '').trim();
  const safeId = trimmedTitle ? toTestLeaderboardId(trimmedTitle) : '';

  try {
    if (trimmedTitle && safeId) {
      await setDoc(
        doc(db, COLLECTIONS.DELETED_TESTS, safeId),
        sanitizeForFirestore({
          id: safeId,
          title: trimmedTitle.slice(0, 128),
          deletedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    }

    const refsToDelete: any[] = [];

    if (testId) {
      refsToDelete.push(doc(db, COLLECTIONS.PERIODIC_TESTS, toSafeFirestoreId(testId)));
    }

    if (trimmedTitle) {
      const periodicSnap = await getDocs(
        query(collection(db, COLLECTIONS.PERIODIC_TESTS), where('title', '==', trimmedTitle))
      );
      periodicSnap.forEach((d) => refsToDelete.push(d.ref));

      const recordsSnap = await getDocs(
        query(collection(db, COLLECTIONS.TEST_RECORDS), where('testTitle', '==', trimmedTitle))
      );
      recordsSnap.forEach((d) => refsToDelete.push(d.ref));

      if (safeId) {
        const lbEntriesSnap = await getDocs(
          collection(db, COLLECTIONS.TEST_LEADERBOARDS, safeId, 'entries')
        );
        lbEntriesSnap.forEach((d) => refsToDelete.push(d.ref));
        refsToDelete.push(doc(db, COLLECTIONS.TEST_LEADERBOARDS, safeId));

        const growthEntriesSnap = await getDocs(
          collection(db, COLLECTIONS.GROWTH_LEADERBOARDS, safeId, 'entries')
        );
        growthEntriesSnap.forEach((d) => refsToDelete.push(d.ref));
        refsToDelete.push(doc(db, COLLECTIONS.GROWTH_LEADERBOARDS, safeId));
      }
    }

    if (refsToDelete.length > 0) {
      await deleteDocRefsInBatches(refsToDelete);
    }
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.DELETED_TEST_TITLES);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.PERIODIC_TESTS);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.LEADERBOARD_TITLES);
    invalidateCacheKey(FIRESTORE_CACHE_KEYS.SUBMISSION_COUNTS);
    invalidateCachePrefix('fs_cache_admin_records_');
    invalidateCachePrefix('fs_cache_test_records_');
    invalidateCachePrefix('fs_cache_top_');
    invalidateCachePrefix('fs_cache_standing_');
    console.info(`[Firebase] Cascade deleted test "${trimmedTitle || testId}" (${refsToDelete.length} docs)`);
  } catch (err: any) {
    if (isQuotaExceededError(err)) {
      markFirestoreQuotaExceeded(err);
      return;
    }
    console.warn('[Firebase] Cascade delete test error:', err?.message || err);
    throw new Error(`テストおよび関連成績データの削除エラー: ${err?.message || err}`);
  }
}

