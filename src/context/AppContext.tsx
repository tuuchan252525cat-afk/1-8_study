import React, { createContext, useContext, useState, useEffect, useMemo, useRef, ReactNode } from 'react';
import {
  Student,
  TestRecord,
  GrowthRegistration,
  WeeklyQuiz,
  QuizQuestion,
  QuizResult,
  StudyMaterial,
  StudentPrediction,
  ForumPost,
  AnonymousRankItem,
  AnonymousGrowthItem,
  PersonalStanding,
  ScoreDistributionBin,
  TopScoreSummary,
  SubjectScores,
  SubjectScoreDetail,
  PeriodicTestSchedule,
  AdminTestSummary,
} from '../types';
import {
  INITIAL_STUDENTS,
  INITIAL_TEST_RECORDS,
  INITIAL_QUIZZES,
  INITIAL_QUIZ_SUBMISSIONS,
  INITIAL_MATERIALS,
  INITIAL_POSTS,
} from '../data/initialData';
import {
  PUBLIC_TOP_LIMIT,
  calcRatePercent,
  calcSubjectAverage,
  getRecordSubjectCount,
  getRecordSubjectAverage,
  calculateLowestAverageRateDelta,
  calculateRateDeltaAgainstBaseline,
  resolveRecordMaxScore,
  calculateAnonymousRankings,
  calculatePersonalStanding,
  limitTopRankings,
  limitTopGrowthRankings,
  calculateTopScoreSummary,
} from '../utils/privacyRankings';
import { getPersistentItem, setPersistentItem } from '../utils/dbStorage';
import {
  SubjectOption,
  DEFAULT_SUBJECTS,
  createSubjectOption,
  getSubjectLabel,
  normalizeSubjectMaxScores,
  normalizeEnabledSubjects,
  getOfficialSubjectMaxScore,
  applyOfficialMaxScoresToRecord,
} from '../constants/subjects';
import {
  getAppBasePath,
  getTabFromLocation,
  getTabUrl,
  VALID_TABS,
  isStaticDeployment,
} from '../utils/navigation';
import { FIRESTORE_CHUNK_SIZE } from '../utils/fileProcessing';
import {
  AdminTestRankingsResult,
  buildAdminTestRankings,
  mergeAdminTestRecords,
} from '../utils/adminRankings';

import {
  saveMaterialToCloud,
  deleteMaterialFromCloud,
  saveStudentToCloud,
  fetchStudentsFromCloud,
  saveStudentPredictionToCloud,
  deleteStudentPredictionFromCloud,
  saveQuizToCloud,
  deleteQuizFromCloud,
  fetchQuizzesFromCloud,
  saveQuizSubmissionToCloud,
  fetchQuizSubmissionsFromCloud,
  savePeriodicTestToCloud,
  setPeriodicTestPublishedInCloud,
  renamePeriodicTestInCloud,
  fetchTestSubmissionCountsFromCloud,
  fetchAdminTestRecordsFromCloud,
  fetchPeriodicTestsFromCloud,
  fetchDeletedTestTitlesFromCloud,
  clearDeletedTestTombstone,
  cascadeDeleteTestFromCloud,
  savePostToCloud,
  deletePostFromCloud,
  fetchPostsFromCloud,
  saveTestRecordToCloud,
  registerGrowthForLeaderboardInCloud,
  syncTestRecordToAnonymousLeaderboards,
  fetchMyTestRecordsFromCloud,
  fetchLeaderboardTestTitles,
  fetchPublicTopLeaderboard,
  fetchPublicTopGrowthLeaderboard,
  fetchMyServerRankStanding,
  isOctoberPost,
  isFirestoreQuotaExceeded,
  resetFirestoreQuotaFlag,
  QUOTA_LIMIT_MESSAGE,
} from '../utils/firebase';

import { AppTab } from '../types';
export type { AppTab };

interface AppContextType {
  // Auth & Student / Admin State
  students: Student[];
  currentStudent: Student | null;
  currentStudentNum: number;
  isLoggedIn: boolean;
  isAdmin: boolean;
  login: (attendanceNumber: number, password?: string) => { success: boolean; error?: string };
  loginAdmin: (password: string) => Promise<{ success: boolean; error?: string }>;
  setupAdmin: (password: string) => Promise<{ success: boolean; error?: string }>;
  fetchAdminStatus: () => Promise<{ configured: boolean }>;
  logout: () => void;
  updateNickname: (newNickname: string) => void;
  updatePassword: (password: string) => void;
  switchStudentDemo: (attendanceNumber: number) => void;

  // Custom Subjects Management
  customSubjects: SubjectOption[];
  allSubjects: SubjectOption[];
  addCustomSubject: (name: string) => SubjectOption;
  deleteCustomSubject: (key: string) => void;

  // Test & Score Management
  testRecords: TestRecord[];
  myAllRecords: TestRecord[];
  periodicTests: PeriodicTestSchedule[];
  availableTestTitles: string[];
  activeTestTitle: string;
  setActiveTestTitle: (title: string) => void;
  isActiveTestPublished: boolean;
  adminTests: AdminTestSummary[];
  refreshAdminTests: (forceRefresh?: boolean) => Promise<void>;
  fetchAdminTopStudents: (
    testTitle: string,
    forceRefresh?: boolean
  ) => Promise<AdminTestRankingsResult>;
  saveMyScore: (
    testTitle: string,
    testDate: string,
    scores: SubjectScores,
    maxScores?: SubjectScores
  ) => void;
  addPeriodicTest: (
    title: string,
    date: string,
    subjectMaxScores?: Record<string, number>,
    enabledSubjects?: string[]
  ) => Promise<void>;
  updatePeriodicTest: (
    testId: string,
    oldTitle: string,
    newTitle: string,
    newDate: string,
    subjectMaxScores?: Record<string, number>,
    enabledSubjects?: string[]
  ) => Promise<void>;
  togglePeriodicTestPublish: (testId: string, title: string, isPublished: boolean, date?: string) => Promise<void>;
  deletePeriodicTest: (testId: string, testTitle?: string) => Promise<void>;

  // Privacy Protected Rankings (Public TOP-N Only & Personal)
  anonymousRankings: AnonymousRankItem[];
  anonymousGrowthRankings: AnonymousGrowthItem[];
  topScoreSummary: TopScoreSummary | null;
  personalStanding: PersonalStanding;
  scoreDistribution: ScoreDistributionBin[];
  registerGrowthForRanking: (
    baseTestTitle: string,
    targetTestTitle: string
  ) => Promise<{ success: boolean; registration?: GrowthRegistration; error?: string }>;
  compareSelection: { baseTitle?: string; targetTitle?: string } | null;
  openComparePage: (targetTitle?: string, baseTitle?: string) => void;

  // Quizzes (English & Mizo-Blue)
  quizzes: WeeklyQuiz[];
  quizSubmissions: QuizResult[];
  submitQuiz: (quizId: string, answers: number[]) => { score: number; bestScore: number; attemptCount: number; maxScore: number; rank: number; total: number };
  getQuizAnonymousRankings: (quizId: string) => AnonymousRankItem[];
  getMyQuizStanding: (quizId: string) => { myScore: number | null; bestScore: number | null; attemptCount: number; maxScore: number | null; completedAt: string | null; myRank: number | null; total: number; avg: number } | null;
  updateQuiz: (quiz: WeeklyQuiz) => Promise<void>;
  addQuiz: (quiz: WeeklyQuiz) => Promise<void>;
  deleteQuiz: (quizId: string) => Promise<void>;
  updateQuizQuestion: (quizId: string, qIndex: number, question: QuizQuestion) => Promise<void>;
  addQuizQuestion: (quizId: string, question: QuizQuestion) => Promise<void>;
  deleteQuizQuestion: (quizId: string, questionId: string) => Promise<void>;

  // Study Materials
  materials: StudyMaterial[];
  addMaterial: (material: Omit<StudyMaterial, 'id' | 'createdAt' | 'downloadCount' | 'authorNickname'>) => Promise<void>;
  incrementMaterialDownload: (materialId: string) => void;
  updateMaterial: (materialId: string, updated: Partial<StudyMaterial>) => void;
  deleteMaterial: (materialId: string) => void;

  // Student Test Predictions
  studentPredictions: StudentPrediction[];
  addStudentPrediction: (prediction: Omit<StudentPrediction, 'id' | 'createdAt' | 'downloadCount' | 'authorNickname' | 'authorStudentNumber'>) => Promise<void>;
  deleteStudentPrediction: (predictionId: string) => Promise<void>;

  // Forum (Board)
  posts: ForumPost[];
  addPost: (subjectTag: string, title: string, content: string) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  addComment: (postId: string, content: string) => Promise<void>;
  toggleReaction: (postId: string, reactionType: 'like' | 'heart' | 'lightbulb') => void;

  // Navigation
  currentTab: AppTab;
  setCurrentTab: (tab: AppTab) => void;
  editSectionHint: 'quizzes' | 'periodic' | 'subjects' | null;
  setEditSectionHint: (section: 'quizzes' | 'periodic' | 'subjects' | null) => void;

  // Anti-Data-Loss & Cloud Sync Tools
  isStorageHydrated: boolean;
  syncWithServer: () => Promise<void>;
  exportBackupJson: () => void;
  importBackupJson: (file: File) => Promise<{ success: boolean; count: number; error?: string }>;

  // Cloud Sync & Reliability
  cloudSyncStatus: 'connected' | 'syncing' | 'error';
  cloudSyncError: string | null;
  retryCloudSync: () => Promise<void>;
  refreshScoresData: () => Promise<void>;
  refreshQuizzesData: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEYS = {
  CURRENT_STUDENT_NUM: 'classhub_current_student',
  STUDENTS: 'classhub_students',
  TEST_RECORDS: 'classhub_test_records',
  QUIZ_SUBMISSIONS: 'classhub_quiz_submissions',
  QUIZZES: 'classhub_quizzes',
  MATERIALS: 'classhub_materials',
  POSTS: 'classhub_posts',
  PASSWORDS: 'classhub_passwords',
  ACTIVE_TEST: 'classhub_active_test',
  PERIODIC_TESTS: 'classhub_periodic_tests',
  DELETED_TEST_TITLES: 'classhub_deleted_test_titles',
  CUSTOM_SUBJECTS: 'classhub_custom_subjects',
};

function mergeForumPost(existing: ForumPost | undefined, incoming: ForumPost): ForumPost {
  if (!existing) return incoming;
  const commentMap = new Map<string, ForumPost['comments'][number]>();
  (existing.comments || []).forEach((c) => {
    if (c?.id) commentMap.set(c.id, c);
  });
  (incoming.comments || []).forEach((c) => {
    if (c?.id) commentMap.set(c.id, c);
  });
  const mergedComments = Array.from(commentMap.values()).sort((a, b) =>
    (a.createdAt || '').localeCompare(b.createdAt || '')
  );
  return {
    ...existing,
    ...incoming,
    createdAtMs: Math.max(
      existing.createdAtMs || Date.parse(existing.createdAt) || 0,
      incoming.createdAtMs || Date.parse(incoming.createdAt) || 0
    ),
    reactions: {
      like: Math.max(existing.reactions?.like || 0, incoming.reactions?.like || 0),
      heart: Math.max(existing.reactions?.heart || 0, incoming.reactions?.heart || 0),
      lightbulb: Math.max(existing.reactions?.lightbulb || 0, incoming.reactions?.lightbulb || 0),
    },
    comments: mergedComments,
  };
}

function getStudentFallbackLabel(attendanceNumber: number): string {
  if (attendanceNumber === 101) return '先生（担任）';
  if (attendanceNumber === 102) return '先生（副担任）';
  return `出席番号${attendanceNumber}番`;
}

function getRecordMaxScore(r: TestRecord): number {
  return resolveRecordMaxScore(r);
}

function mergeTestRecord(existing: TestRecord | undefined, incoming: TestRecord): TestRecord {
  if (!existing) return incoming;
  const existingUpdated = existing.updatedAt || '';
  const incomingUpdated = incoming.updatedAt || '';
  if (incomingUpdated && existingUpdated) {
    return incomingUpdated >= existingUpdated ? incoming : existing;
  }
  if (incomingUpdated && !existingUpdated) return incoming;
  if (!incomingUpdated && existingUpdated) return existing;
  if (incoming.totalMaxScore && !existing.totalMaxScore) return incoming;
  return existing;
}

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // 1. Current Student & Admin Auth State
  const [students, setStudents] = useState<Student[]>(INITIAL_STUDENTS);
  const [currentStudentNum, setCurrentStudentNum] = useState<number>(1);
  const [passwords, setPasswords] = useState<Record<number, string>>({});
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminSession, setAdminSession] = useState<{ nickname: string } | null>(null);
  const [adminTests, setAdminTests] = useState<AdminTestSummary[]>([]);

  // 2. Main Content States
  const [customSubjects, setCustomSubjects] = useState<SubjectOption[]>([]);
  const [testRecords, setTestRecords] = useState<TestRecord[]>([]);
  const [periodicTests, setPeriodicTests] = useState<PeriodicTestSchedule[]>([]);
  const [deletedTestTitles, setDeletedTestTitles] = useState<string[]>([]);
  const deletedTestTitlesRef = useRef<Set<string>>(new Set());
  const [activeTestTitle, setActiveTestTitle] = useState<string>('');
  const [quizzes, setQuizzes] = useState<WeeklyQuiz[]>(INITIAL_QUIZZES);
  const [quizSubmissions, setQuizSubmissions] = useState<QuizResult[]>([]);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [studentPredictions, setStudentPredictions] = useState<StudentPrediction[]>([]);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [editSectionHint, setEditSectionHint] = useState<'quizzes' | 'periodic' | 'subjects' | null>(null);
  const [compareSelection, setCompareSelection] = useState<{
    baseTitle?: string;
    targetTitle?: string;
  } | null>(null);

  // Cloud Sync & Reliability State (surfaces Firestore connection & save issues directly on UI)
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'connected' | 'syncing' | 'error'>('syncing');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  // Privacy-isolated TOP-N public rankings & server-side standing counts
  const [leaderboardTestTitles, setLeaderboardTestTitles] = useState<string[]>([]);
  const [cloudTopRankings, setCloudTopRankings] = useState<AnonymousRankItem[]>([]);
  const [cloudTopGrowthRankings, setCloudTopGrowthRankings] = useState<AnonymousGrowthItem[]>([]);
  const [serverStandingCounts, setServerStandingCounts] = useState<{
    totalParticipants: number;
    myRank: number | null;
    growthRank: number | null;
    serverTopRankings: AnonymousRankItem[];
    serverTopGrowthRankings: AnonymousGrowthItem[];
    serverGrowthRateDelta?: number | null;
    serverSubjectCount?: number | null;
    serverAverageScore?: number | null;
  }>({
    totalParticipants: 0,
    myRank: null,
    growthRank: null,
    serverTopRankings: [],
    serverTopGrowthRankings: [],
  });
  const [standingRefreshTick, setStandingRefreshTick] = useState(0);

  // Hydration status guard: prevents React initial empty state from wiping persisted data
  const isHydratedRef = useRef<boolean>(false);
  const hasSyncedCloudQuizzesRef = useRef<boolean>(false);
  const syncedLeaderboardSigRef = useRef<Map<string, string>>(new Map());
  const lastForcedStandingTickRef = useRef<number>(0);
  const [isStorageHydrated, setIsStorageHydrated] = useState<boolean>(false);

  // Async Storage Hydration on Mount: Loads from IndexedDB & Server Storage first,
  // and fetches student login profiles once (without double-reading subscribed collections).
  useEffect(() => {
    let isMounted = true;
    const hydrateStorage = async () => {
      try {
        const savedStudents = await getPersistentItem<Student[]>(STORAGE_KEYS.STUDENTS, INITIAL_STUDENTS);
        const savedNum = await getPersistentItem<number>(STORAGE_KEYS.CURRENT_STUDENT_NUM, 1);
        const savedPasses = await getPersistentItem<Record<number, string>>(STORAGE_KEYS.PASSWORDS, {});
        const savedLoggedIn = await getPersistentItem<boolean>('classhub_is_logged_in', false);
        const sessionAdminToken =
          typeof window !== 'undefined'
            ? window.sessionStorage.getItem('classhub_admin_token')
            : null;
        const storedAdminToken =
          sessionAdminToken ||
          (await getPersistentItem<string | null>('classhub_admin_token', null));

        // A. Load from client storage (IndexedDB / localStorage)
        const localRecords = await getPersistentItem<TestRecord[]>(STORAGE_KEYS.TEST_RECORDS, INITIAL_TEST_RECORDS);
        const localMaterials = await getPersistentItem<StudyMaterial[]>(STORAGE_KEYS.MATERIALS, []);
        const rawLocalPosts = await getPersistentItem<ForumPost[]>(STORAGE_KEYS.POSTS, INITIAL_POSTS);
        const localPosts = (rawLocalPosts || []).filter((p) => p && !isOctoberPost(p));
        const localSubs = await getPersistentItem<QuizResult[]>(STORAGE_KEYS.QUIZ_SUBMISSIONS, INITIAL_QUIZ_SUBMISSIONS);
        const localActiveTest = await getPersistentItem<string>(STORAGE_KEYS.ACTIVE_TEST, '');
        const localDeletedTitles = await getPersistentItem<string[]>(STORAGE_KEYS.DELETED_TEST_TITLES, []);
        const localQuizzes = await getPersistentItem<WeeklyQuiz[]>(STORAGE_KEYS.QUIZZES, INITIAL_QUIZZES);
        const localCustomSubjects = await getPersistentItem<SubjectOption[]>(STORAGE_KEYS.CUSTOM_SUBJECTS, []);
        const localPeriodicTests = await getPersistentItem<PeriodicTestSchedule[]>(STORAGE_KEYS.PERIODIC_TESTS, []);
        const localPredictions = await getPersistentItem<StudentPrediction[]>('classhub_student_predictions', []);

        // B. Fetch Express server persistent storage
        let serverData: any = null;
        if (!isStaticDeployment()) {
          try {
            const res = await fetch(`/api/data?studentNumber=${encodeURIComponent(String(savedNum))}`);
            if (res.ok) {
              serverData = await res.json();
            }
          } catch (e) {
            console.warn('Server storage fetch notice:', e);
          }
        }

        // Fetch student login profiles once on boot (used by LoginView for password validation)
        let cloudStudents: Partial<Student>[] = [];
        try {
          cloudStudents = await fetchStudentsFromCloud();
        } catch (e) {
          console.warn('Firebase cloud students fetch notice:', e);
        }

        const mergedPasses: Record<number, string> = { ...savedPasses };
        const mergedStudents = INITIAL_STUDENTS.map((s) => {
          const localObj = (savedStudents || []).find((ls) => ls.attendanceNumber === s.attendanceNumber);
          const cloudObj = cloudStudents.find((cs) => cs.attendanceNumber === s.attendanceNumber);

          let nickname = localObj?.nickname || s.nickname;
          let password = mergedPasses[s.attendanceNumber] || s.password || '0000';
          let hasCustomPassword = localObj?.hasCustomPassword || Boolean(mergedPasses[s.attendanceNumber]);
          let avatarColor = localObj?.avatarColor || s.avatarColor;
          let role = localObj?.role || s.role;

          if (cloudObj) {
            if (cloudObj.nickname) nickname = cloudObj.nickname;
            if (cloudObj.password) {
              password = cloudObj.password;
              mergedPasses[s.attendanceNumber] = cloudObj.password;
              hasCustomPassword = true;
            }
            if (cloudObj.hasCustomPassword !== undefined) {
              hasCustomPassword = cloudObj.hasCustomPassword;
            }
            if (cloudObj.avatarColor) avatarColor = cloudObj.avatarColor;
            if (cloudObj.role) role = cloudObj.role;
          }

          return {
            ...s,
            nickname,
            password,
            hasCustomPassword,
            avatarColor,
            role,
          };
        });

        const mergedPredictions = [...(localPredictions || [])].sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        );

        const isLegacySample = (id?: string) =>
          !id || id === 'mat-math-1' || id === 'mat-eng-1' || id === 'mat-chem-1' || id === 'test-doc';

        const materialsMap = new Map<string, StudyMaterial>();
        (serverData?.materials || []).forEach((m: StudyMaterial) => {
          if (m?.id && !isLegacySample(m.id)) materialsMap.set(m.id, m);
        });
        (localMaterials || []).forEach((m) => {
          if (m?.id && !isLegacySample(m.id)) materialsMap.set(m.id, m);
        });
        const mergedMaterials = Array.from(materialsMap.values());

        const migrateQuizTitle = (q: WeeklyQuiz): WeeklyQuiz =>
          q.id === 'quiz-eng-w4' && q.title === '第4週 英単語ターゲット 500演習'
            ? { ...q, title: 'LEAP テスト' }
            : q;

        const quizzesMap = new Map<string, WeeklyQuiz>();
        (serverData?.quizzes || []).forEach((q: WeeklyQuiz) => {
          if (q?.id) quizzesMap.set(q.id, migrateQuizTitle(q));
        });
        (localQuizzes || []).forEach((q) => {
          if (q?.id) quizzesMap.set(q.id, migrateQuizTitle(q));
        });
        const localOrServerQuizzes = Array.from(quizzesMap.values());
        const mergedQuizzes = localOrServerQuizzes.length > 0 ? localOrServerQuizzes : INITIAL_QUIZZES;

        const deletedSet = new Set<string>(
          [
            ...(localDeletedTitles || []),
            ...(Array.isArray(serverData?.deletedTestTitles) ? serverData.deletedTestTitles : []),
          ]
            .map((t) => (typeof t === 'string' ? t.trim() : ''))
            .filter(Boolean)
        );
        const mergedDeletedTitles = Array.from(deletedSet);
        deletedTestTitlesRef.current = deletedSet;

        const recordsMap = new Map<string, TestRecord>();
        [...(serverData?.testRecords || []), ...(localRecords || [])].forEach((r: TestRecord) => {
          if (!r?.id || !r?.testTitle || r?.studentNumber !== savedNum) return;
          if (deletedSet.has(r.testTitle.trim())) return;
          const dedupKey = `${r.testTitle}__${r.studentNumber}`;
          recordsMap.set(dedupKey, mergeTestRecord(recordsMap.get(dedupKey), r));
        });
        const mergedRecords = Array.from(recordsMap.values());

        const postsMap = new Map<string, ForumPost>();
        [...(serverData?.posts || []), ...(localPosts || [])].forEach((p: ForumPost) => {
          if (!p?.id || isOctoberPost(p)) return;
          postsMap.set(p.id, mergeForumPost(postsMap.get(p.id), p));
        });
        const mergedPosts = Array.from(postsMap.values())
          .filter((p) => !isOctoberPost(p))
          .sort(
            (a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0)
          );

        const mergeQuizSubmission = (prevItem: QuizResult | undefined, nextItem: QuizResult): QuizResult => {
          if (!prevItem) return nextItem;
          const prevAttempts = prevItem.attemptCount ?? 1;
          const nextAttempts = nextItem.attemptCount ?? 1;
          const prevBest = prevItem.bestScore ?? prevItem.score;
          const nextBest = nextItem.bestScore ?? nextItem.score;
          const useNext =
            nextAttempts > prevAttempts ||
            (nextAttempts === prevAttempts && (nextItem.completedAt || '') >= (prevItem.completedAt || ''));
          const chosen = useNext ? nextItem : prevItem;
          return {
            ...chosen,
            bestScore: Math.max(prevBest, nextBest),
            attemptCount: Math.max(prevAttempts, nextAttempts),
          };
        };

        const subsMap = new Map<string, QuizResult>();
        [...(serverData?.quizSubmissions || []), ...(localSubs || [])].forEach((s: QuizResult) => {
          if (!s?.quizId || !s?.studentNumber) return;
          const key = `${s.quizId}_student_${s.studentNumber}`;
          subsMap.set(key, mergeQuizSubmission(subsMap.get(key), s));
        });
        const mergedSubs = Array.from(subsMap.values());

        const periodicMap = new Map<string, PeriodicTestSchedule>();
        [...(localPeriodicTests || []), ...(serverData?.periodicTests || [])].forEach((p: PeriodicTestSchedule) => {
          if (p?.id && p?.title && !deletedSet.has(p.title.trim())) {
            periodicMap.set(p.id, {
              ...p,
              subjectMaxScores: normalizeSubjectMaxScores(p.subjectMaxScores),
              enabledSubjects: normalizeEnabledSubjects(p.enabledSubjects),
            });
          }
        });
        const mergedPeriodicTests = Array.from(periodicMap.values()).sort((a, b) =>
          (a.date || '').localeCompare(b.date || '')
        );

        const subjectsMap = new Map<string, SubjectOption>();
        (serverData?.customSubjects || []).forEach((s: SubjectOption) => { if (s?.key) subjectsMap.set(s.key, s); });
        (localCustomSubjects || []).forEach((s) => { if (s?.key) subjectsMap.set(s.key, s); });
        const mergedSubjects = Array.from(subjectsMap.values());

        const resolvedInitialActiveTest =
          localActiveTest && !deletedSet.has(localActiveTest)
            ? localActiveTest
            : mergedPeriodicTests[0]?.title || mergedRecords[0]?.testTitle || '';

        let restoredAdminToken: string | null = null;
        if (storedAdminToken) {
          if (isStaticDeployment()) {
            if (storedAdminToken === '__static_admin__') {
              restoredAdminToken = storedAdminToken;
            }
          } else if (storedAdminToken !== '__static_admin__') {
            try {
              const verifyRes = await fetch('/api/admin/verify', {
                headers: { Authorization: `Bearer ${storedAdminToken}` },
              });
              if (verifyRes.ok) {
                restoredAdminToken = storedAdminToken;
              }
            } catch {
              // ignore network errors during startup verification
            }
          }
        }

        if (!restoredAdminToken && typeof window !== 'undefined') {
          window.sessionStorage.removeItem('classhub_admin_token');
          setPersistentItem('classhub_admin_token', null);
          setPersistentItem('classhub_admin_session', null);
        }

        if (isMounted) {
          setStudents(mergedStudents);
          if (restoredAdminToken) {
            setCurrentStudentNum(999);
            setAdminToken(restoredAdminToken);
            setAdminSession({ nickname: 'クラス管理者' });
            setIsLoggedIn(true);
          } else {
            setCurrentStudentNum(savedNum === 999 ? 1 : savedNum);
            setAdminToken(null);
            setAdminSession(null);
            setIsLoggedIn(savedNum === 999 ? false : savedLoggedIn);
          }
          setPasswords(mergedPasses);
          setDeletedTestTitles(mergedDeletedTitles);
          setPersistentItem(STORAGE_KEYS.DELETED_TEST_TITLES, mergedDeletedTitles);
          setTestRecords(mergedRecords);
          setPeriodicTests(mergedPeriodicTests);
          setMaterials(mergedMaterials);
          setStudentPredictions(mergedPredictions);
          setPosts(mergedPosts);
          setQuizSubmissions(mergedSubs);
          setActiveTestTitle(resolvedInitialActiveTest);
          setQuizzes(mergedQuizzes.length > 0 ? mergedQuizzes : INITIAL_QUIZZES);
          setCustomSubjects(mergedSubjects);

          if (isFirestoreQuotaExceeded()) {
            setCloudSyncStatus('error');
            setCloudSyncError(QUOTA_LIMIT_MESSAGE);
          } else {
            setCloudSyncStatus('connected');
            setCloudSyncError(null);
          }

          // Mark hydration complete! Now effects can safely write updates
          isHydratedRef.current = true;
          setIsStorageHydrated(true);

          if (!isStaticDeployment()) {
            fetch('/api/data/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                studentNumber: savedNum,
                materials: mergedMaterials,
                quizzes: mergedQuizzes,
                testRecords: mergedRecords,
                periodicTests: mergedPeriodicTests,
                deletedTestTitles: mergedDeletedTitles,
                posts: mergedPosts,
                customSubjects: mergedSubjects,
                quizSubmissions: mergedSubs,
              }),
            }).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('Error hydrating storage:', err);
        isHydratedRef.current = true;
        setIsStorageHydrated(true);
      }
    };
    hydrateStorage();
    return () => { isMounted = false; };
  }, []);

  // One-time cloud fetches for quizzes, quizSubmissions, deletedTestTitles, and leaderboard test titles (ONLY after login)
  useEffect(() => {
    if (!isStorageHydrated || !isLoggedIn || isFirestoreQuotaExceeded()) return;
    let cancelled = false;

    const loadAuthenticatedMetadata = async () => {
      const [cloudQuizzes, cloudSubs, cloudDeletedTitles, lbTitles] = await Promise.all([
        fetchQuizzesFromCloud().catch(() => [] as WeeklyQuiz[]),
        fetchQuizSubmissionsFromCloud().catch(() => [] as QuizResult[]),
        fetchDeletedTestTitlesFromCloud().catch(() => [] as string[]),
        fetchLeaderboardTestTitles().catch(() => [] as string[]),
      ]);

      if (cancelled) return;

      if (cloudDeletedTitles.length > 0) {
        const normalized = Array.from(new Set(cloudDeletedTitles.map((t) => t.trim()).filter(Boolean)));
        setDeletedTestTitles((prev) => {
          const merged = Array.from(new Set([...prev, ...normalized]));
          deletedTestTitlesRef.current = new Set(merged);
          if (isHydratedRef.current) {
            setPersistentItem(STORAGE_KEYS.DELETED_TEST_TITLES, merged);
          }
          return merged;
        });
        const delSet = new Set(normalized);
        setPeriodicTests((prev) => prev.filter((p) => !delSet.has(p.title.trim())));
        setTestRecords((prev) => prev.filter((r) => !delSet.has(r.testTitle.trim())));
      }

      if (cloudQuizzes.length > 0) {
        const migrated = cloudQuizzes.map((q) => {
          const next =
            q.id === 'quiz-eng-w4' && q.title === '第4週 英単語ターゲット 500演習'
              ? { ...q, title: 'LEAP テスト' }
              : q;
          if (next.title !== q.title && !isFirestoreQuotaExceeded()) {
            saveQuizToCloud(next).catch(() => {});
          }
          return next;
        });
        hasSyncedCloudQuizzesRef.current = true;
        setQuizzes(migrated);
        if (isHydratedRef.current) {
          setPersistentItem(STORAGE_KEYS.QUIZZES, migrated);
        }
      } else if (!hasSyncedCloudQuizzesRef.current && !isFirestoreQuotaExceeded()) {
        hasSyncedCloudQuizzesRef.current = true;
      }

      if (cloudSubs.length > 0) {
        setQuizSubmissions((prev) => {
          const map = new Map<string, QuizResult>();
          [...prev, ...cloudSubs].forEach((s) => {
            if (!s?.quizId || !s?.studentNumber) return;
            const key = `${s.quizId}_student_${s.studentNumber}`;
            const existing = map.get(key);
            if (!existing) {
              map.set(key, s);
            } else {
              const prevAttempts = existing.attemptCount ?? 1;
              const nextAttempts = s.attemptCount ?? 1;
              const useNext =
                nextAttempts > prevAttempts ||
                (nextAttempts === prevAttempts && (s.completedAt || '') >= (existing.completedAt || ''));
              const chosen = useNext ? s : existing;
              map.set(key, {
                ...chosen,
                bestScore: Math.max(existing.bestScore ?? existing.score, s.bestScore ?? s.score),
                attemptCount: Math.max(prevAttempts, nextAttempts),
              });
            }
          });
          const merged = Array.from(map.values());
          if (isHydratedRef.current) {
            setPersistentItem(STORAGE_KEYS.QUIZ_SUBMISSIONS, merged);
          }
          return merged;
        });
      }

      if (lbTitles.length > 0) {
        const filtered = lbTitles.filter((t) => !deletedTestTitlesRef.current.has(t));
        if (filtered.length > 0) {
          setLeaderboardTestTitles((prev) => Array.from(new Set([...prev, ...filtered])));
        }
      }

      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      }
    };

    loadAuthenticatedMetadata();
    return () => {
      cancelled = true;
    };
  }, [isStorageHydrated, isLoggedIn]);

  // Keep deletedTestTitlesRef synchronized
  useEffect(() => {
    deletedTestTitlesRef.current = new Set(deletedTestTitles);
    if (isHydratedRef.current) {
      setPersistentItem(STORAGE_KEYS.DELETED_TEST_TITLES, deletedTestTitles);
    }
  }, [deletedTestTitles]);

  // One-time TTL-cached fetch for Periodic Test Schedules (avoids persistent onSnapshot reads)
  useEffect(() => {
    if (!isStorageHydrated || !isLoggedIn) return;
    let cancelled = false;

    const loadPeriodicTests = async () => {
      try {
        const cloudList = await fetchPeriodicTestsFromCloud(false);
        if (cancelled) return;
        if (isFirestoreQuotaExceeded()) {
          setCloudSyncStatus('error');
          setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        }
        if (!cloudList || cloudList.length === 0) return;
        const filteredCloud = cloudList
          .filter((p) => p?.title && !deletedTestTitlesRef.current.has(p.title.trim()))
          .map((p) => ({
            ...p,
            subjectMaxScores: normalizeSubjectMaxScores(p.subjectMaxScores),
            enabledSubjects: normalizeEnabledSubjects(p.enabledSubjects),
          }));
        setPeriodicTests((prev) => {
          if (filteredCloud.length === 0 && prev.length === 0) return prev;
          if (isHydratedRef.current) {
            setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, filteredCloud);
          }
          return filteredCloud;
        });
      } catch (e) {
        if (!cancelled && isFirestoreQuotaExceeded()) {
          setCloudSyncStatus('error');
          setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        }
      }
    };

    loadPeriodicTests();
    return () => {
      cancelled = true;
    };
  }, [isStorageHydrated, isLoggedIn]);

  // One-time TTL-cached fetch ONLY for the logged-in student's own Test Records (skipped for admin #999)
  useEffect(() => {
    if (!isStorageHydrated || !isLoggedIn || !currentStudentNum || currentStudentNum === 999 || Boolean(adminSession)) return;
    let cancelled = false;

    // Purge any stale records belonging to other accounts when switching accounts
    setTestRecords((prev) => prev.filter((r) => r.studentNumber === currentStudentNum));

    // Fetch own records for current account from Express server
    if (!isStaticDeployment()) {
      fetch(`/api/data?studentNumber=${encodeURIComponent(String(currentStudentNum))}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !Array.isArray(data?.testRecords)) return;
          setTestRecords((prev) => {
            const map = new Map<string, TestRecord>();
            [...prev, ...data.testRecords].forEach((r: TestRecord) => {
              if (!r?.id || !r?.testTitle || r.studentNumber !== currentStudentNum) return;
              if (deletedTestTitlesRef.current.has(r.testTitle.trim())) return;
              const key = `${r.testTitle}__${r.studentNumber}`;
              map.set(key, mergeTestRecord(map.get(key), r));
            });
            return Array.from(map.values());
          });
        })
        .catch(() => {});
    }

    fetchMyTestRecordsFromCloud(currentStudentNum, false)
      .then((cloudList) => {
        if (cancelled) return;
        if (isFirestoreQuotaExceeded()) {
          setCloudSyncStatus('error');
          setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        }
        if (!cloudList || cloudList.length === 0) return;
        const cloudFiltered = cloudList.filter(
          (r) => r?.testTitle && !deletedTestTitlesRef.current.has(r.testTitle.trim())
        );
        setTestRecords((prev) => {
          const ownPrev = prev.filter(
            (r) => r.studentNumber === currentStudentNum && !deletedTestTitlesRef.current.has(r.testTitle.trim())
          );
          if (cloudFiltered.length === 0 && ownPrev.length === 0) return ownPrev;
          const map = new Map<string, TestRecord>();
          [...ownPrev, ...cloudFiltered].forEach((r) => {
            if (!r?.id || !r?.testTitle || r.studentNumber !== currentStudentNum) return;
            const key = `${r.testTitle}__${r.studentNumber}`;
            map.set(key, mergeTestRecord(map.get(key), r));
          });
          const merged = Array.from(map.values());
          if (isHydratedRef.current) {
            setPersistentItem(STORAGE_KEYS.TEST_RECORDS, merged);
          }
          return merged;
        });
      })
      .catch(() => {
        if (!cancelled && isFirestoreQuotaExceeded()) {
          setCloudSyncStatus('error');
          setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isStorageHydrated, isLoggedIn, currentStudentNum, adminSession]);

  const isActiveTestPublished = useMemo(() => {
    if (!activeTestTitle) return false;
    const matched = periodicTests.find((p) => p.title.trim() === activeTestTitle.trim());
    return Boolean(matched?.isPublished);
  }, [periodicTests, activeTestTitle]);

  // One-time TTL-cached fetch for Forum Posts (replaces persistent onSnapshot reads)
  useEffect(() => {
    if (!isStorageHydrated || !isLoggedIn) return;
    let cancelled = false;

    fetchPostsFromCloud(false)
      .then((cloudList) => {
        if (cancelled) return;
        if (isFirestoreQuotaExceeded()) {
          setCloudSyncStatus('error');
          setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        } else {
          setCloudSyncStatus('connected');
          setCloudSyncError(null);
        }
        if (!cloudList || cloudList.length === 0) return;
        setPosts((prev) => {
          const filteredCloud = cloudList.filter((p) => p && !isOctoberPost(p));
          const cloudIdSet = new Set(filteredCloud.map((c) => c.id));
          const map = new Map<string, ForumPost>();
          filteredCloud.forEach((p) => {
            if (p?.id) map.set(p.id, p);
          });
          prev.forEach((p) => {
            if (!p?.id || isOctoberPost(p)) return;
            if (cloudIdSet.has(p.id)) {
              map.set(p.id, mergeForumPost(map.get(p.id), p));
            } else if (p.createdAtMs && Date.now() - p.createdAtMs < 60000) {
              map.set(p.id, p);
            }
          });
          const merged = Array.from(map.values()).sort(
            (a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0)
          );
          if (isHydratedRef.current) {
            setPersistentItem(STORAGE_KEYS.POSTS, merged);
          }
          return merged;
        });
      })
      .catch(() => {
        if (!cancelled && isFirestoreQuotaExceeded()) {
          setCloudSyncStatus('error');
          setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isStorageHydrated, isLoggedIn]);

  // Persistent State Effects (GUARDED: never overwrite storage before hydration completes!)
  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.STUDENTS, students);
  }, [students]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.CURRENT_STUDENT_NUM, currentStudentNum);
  }, [currentStudentNum]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.PASSWORDS, passwords);
  }, [passwords]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem('classhub_is_logged_in', isLoggedIn);
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    if (currentStudentNum === 999 || Boolean(adminSession)) return;
    const ownOnly = testRecords.filter(
      (r) => r.studentNumber === currentStudentNum && !deletedTestTitlesRef.current.has(r.testTitle.trim())
    );
    setPersistentItem(STORAGE_KEYS.TEST_RECORDS, ownOnly);
    if (!isStaticDeployment() && ownOnly.length > 0) {
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentNumber: currentStudentNum, testRecords: ownOnly }),
      }).catch(() => {});
    }
  }, [testRecords, currentStudentNum, adminSession]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.QUIZ_SUBMISSIONS, quizSubmissions);
    if (!isStaticDeployment()) {
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizSubmissions }),
      }).catch(() => {});
    }
  }, [quizSubmissions]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.QUIZZES, quizzes);
    if (!isStaticDeployment()) {
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quizzes }),
      }).catch(() => {});
    }
  }, [quizzes]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.MATERIALS, materials);
    if (!isStaticDeployment()) {
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ materials }),
      }).catch(() => {});
    }
  }, [materials]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.POSTS, posts);
    if (!isStaticDeployment()) {
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ posts }),
      }).catch(() => {});
    }
  }, [posts]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.ACTIVE_TEST, activeTestTitle);
  }, [activeTestTitle]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, periodicTests);
  }, [periodicTests]);

  useEffect(() => {
    if (!isHydratedRef.current) return;
    setPersistentItem(STORAGE_KEYS.CUSTOM_SUBJECTS, customSubjects);
    if (!isStaticDeployment()) {
      fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customSubjects }),
      }).catch(() => {});
    }
  }, [customSubjects]);

  // Current logged in student or admin object
  const isAdmin = useMemo(() => {
    if (adminSession) return true;
    const found = students.find((s) => s.attendanceNumber === currentStudentNum);
    return found?.role === 'admin';
  }, [adminSession, students, currentStudentNum]);

  const currentStudent = useMemo((): Student | null => {
    if (adminSession) {
      return {
        attendanceNumber: 999,
        nickname: adminSession.nickname || 'クラス管理者',
        avatarColor: '#1c603a',
        role: 'admin',
      };
    }
    return students.find((s) => s.attendanceNumber === currentStudentNum) || null;
  }, [adminSession, students, currentStudentNum]);

  // Navigation State
  const [currentTab, setCurrentTabState] = useState<AppTab>(() => {
    return getTabFromLocation();
  });

  const setCurrentTab = (tab: AppTab) => {
    setCurrentTabState(tab);
    if (typeof window !== 'undefined') {
      const targetUrl = getTabUrl(tab);
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (currentUrl !== targetUrl) {
        window.history.pushState({ tab }, '', targetUrl);
      }
    }
  };

  const openComparePage = (targetTitle?: string, baseTitle?: string) => {
    setCompareSelection({ targetTitle, baseTitle });
    setCurrentTab('compare');
  };

  useEffect(() => {
    // 1. If page was opened directly at /edit, /admin, or /compare without hash,
    // normalize URL to #/edit, #/admin, or #/compare so refreshes never 404
    if (typeof window !== 'undefined') {
      const cleanPath = window.location.pathname.replace(/\/+$/, '');
      if (cleanPath.endsWith('/edit') && !window.location.hash) {
        const base = getAppBasePath();
        window.history.replaceState({ tab: 'edit' }, '', `${base}#/edit`);
      } else if (cleanPath.endsWith('/admin') && !window.location.hash) {
        const base = getAppBasePath();
        window.history.replaceState({ tab: 'admin' }, '', `${base}#/admin`);
      } else if (cleanPath.endsWith('/compare') && !window.location.hash) {
        const base = getAppBasePath();
        window.history.replaceState({ tab: 'compare' }, '', `${base}#/compare`);
      }
    }

    // 2. Popstate and hashchange listeners for browser back/forward buttons
    const handleLocationChange = (e?: Event) => {
      const popState = typeof PopStateEvent !== 'undefined' && e instanceof PopStateEvent ? e : undefined;
      if (popState?.state?.tab && VALID_TABS.includes(popState.state.tab as AppTab)) {
        setCurrentTabState(popState.state.tab as AppTab);
        return;
      }
      const detectedTab = getTabFromLocation();
      setCurrentTabState(detectedTab);
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const login = (attendanceNumber: number, password?: string) => {
    const student = students.find((s) => s.attendanceNumber === attendanceNumber);
    if (!student || student.role === 'admin') {
      return { success: false, error: '指定された出席番号またはアカウントが存在しません' };
    }

    const expectedPass = passwords[attendanceNumber] || student.password || '0000';
    if (!password || password.trim() !== expectedPass) {
      return { success: false, error: 'パスワードが正しくありません。（初期パスワード: 0000）' };
    }

    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('classhub_admin_token');
    }
    setPersistentItem('classhub_admin_token', null);
    setPersistentItem('classhub_admin_session', null);
    setAdminToken(null);
    setAdminSession(null);
    setCurrentStudentNum(attendanceNumber);
    setIsLoggedIn(true);
    return { success: true };
  };

  const fetchAdminStatus = async (): Promise<{ configured: boolean }> => {
    if (isStaticDeployment()) {
      return { configured: true };
    }
    try {
      const res = await fetch('/api/admin/status');
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          return { configured: Boolean(data?.configured) };
        }
      }
    } catch {
      // ignore
    }
    return { configured: true };
  };

  const applyAdminSession = (token: string, nickname = 'クラス管理者') => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('classhub_admin_token', token);
    }
    setPersistentItem('classhub_admin_token', token);
    setPersistentItem('classhub_admin_session', { nickname });
    setAdminToken(token);
    setAdminSession({ nickname });
    setCurrentStudentNum(999);
    setIsLoggedIn(true);
    if (currentTab !== 'edit' && currentTab !== 'admin') {
      setCurrentTab('admin');
    }
  };

  const verifyStaticAdminPassword = async (password: string): Promise<boolean> => {
    const expectedHash = '61324e7a41a0b400a35fce078959ec44c5a800f25aa5495be1ed776517e31a59';
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(password);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return hex === expectedHash;
    }
    return false;
  };

  const loginAdmin = async (
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    const trimmedPass = password.trim();
    if (!trimmedPass) {
      return { success: false, error: '管理者パスワードを入力してください。' };
    }

    if (isStaticDeployment()) {
      const ok = await verifyStaticAdminPassword(trimmedPass);
      if (!ok) {
        return { success: false, error: '管理者パスワードが正しくありません。' };
      }
      applyAdminSession('__static_admin__', 'クラス管理者');
      return { success: true };
    }

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: trimmedPass }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 || !contentType.includes('application/json')) {
        // Fallback when served without Express backend
        const ok = await verifyStaticAdminPassword(trimmedPass);
        if (!ok) {
          return { success: false, error: '管理者パスワードが正しくありません。' };
        }
        applyAdminSession('__static_admin__', 'クラス管理者');
        return { success: true };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        return { success: false, error: data?.error || '管理者パスワードが正しくありません。' };
      }
      applyAdminSession(data.token, data.admin?.nickname);
      return { success: true };
    } catch {
      return { success: false, error: 'サーバー通信エラーが発生しました。' };
    }
  };

  const setupAdmin = async (
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    const trimmedPass = password.trim();
    if (trimmedPass.length < 6) {
      return { success: false, error: 'パスワードは6文字以上で設定してください。' };
    }

    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: trimmedPass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        return { success: false, error: data?.error || '管理者パスワードの設定に失敗しました。' };
      }
      applyAdminSession(data.token, data.admin?.nickname);
      return { success: true };
    } catch {
      return { success: false, error: 'サーバー通信エラーが発生しました。' };
    }
  };

  const logout = () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('classhub_admin_token');
    }
    setPersistentItem('classhub_admin_token', null);
    setPersistentItem('classhub_admin_session', null);
    setIsLoggedIn(false);
    setAdminToken(null);
    setAdminSession(null);
    setAdminTests([]);
    if (currentStudentNum === 999) {
      setCurrentStudentNum(1);
    }
    if (currentTab === 'admin' || currentTab === 'edit') {
      setCurrentTab('portal');
    }
  };

  const switchStudentDemo = (attendanceNumber: number) => {
    setCurrentStudentNum(attendanceNumber);
  };

  const updateNickname = async (newNickname: string) => {
    if (!currentStudentNum) return;
    const trimmed = newNickname.trim();
    if (!trimmed) return;

    // Update local React state & IndexedDB
    setStudents((prev) => {
      const next = prev.map((s) =>
        s.attendanceNumber === currentStudentNum ? { ...s, nickname: trimmed } : s
      );
      setPersistentItem(STORAGE_KEYS.STUDENTS, next);
      return next;
    });

    // Update authorNickname for materials and posts authored by current student
    setMaterials((prev) =>
      prev.map((m) =>
        m.authorStudentNumber === currentStudentNum ? { ...m, authorNickname: trimmed } : m
      )
    );

    const updatedPostsToSync: ForumPost[] = [];
    setPosts((prev) =>
      prev.map((p) => {
        const isPostAuthor = p.studentNumber === currentStudentNum;
        let hasCommentChange = false;
        const updatedComments = p.comments.map((c) => {
          if (c.studentNumber === currentStudentNum && c.authorNickname !== trimmed) {
            hasCommentChange = true;
            return { ...c, authorNickname: trimmed };
          }
          return c;
        });
        if ((isPostAuthor && p.authorNickname !== trimmed) || hasCommentChange) {
          const updated = {
            ...p,
            authorNickname: isPostAuthor ? trimmed : p.authorNickname,
            comments: updatedComments,
          };
          updatedPostsToSync.push(updated);
          return updated;
        }
        return p;
      })
    );
    updatedPostsToSync.forEach((p) => {
      savePostToCloud(p).catch(() => {});
    });

    // Save to Firebase Firestore Cloud
    try {
      await saveStudentToCloud({
        attendanceNumber: currentStudentNum,
        nickname: trimmed,
        password: passwords[currentStudentNum] || currentStudent?.password || '0000',
        avatarColor: currentStudent?.avatarColor,
        role: currentStudent?.role,
      });
    } catch (e) {
      console.warn('Failed to sync nickname to Firestore:', e);
    }
  };

  const updatePassword = async (newPassword: string) => {
    if (!currentStudentNum) return;
    const trimmed = newPassword.trim();
    if (!trimmed) return;

    // Update local passwords & students state
    setPasswords((prev) => {
      const next = { ...prev, [currentStudentNum]: trimmed };
      setPersistentItem(STORAGE_KEYS.PASSWORDS, next);
      return next;
    });

    setStudents((prev) => {
      const next = prev.map((s) =>
        s.attendanceNumber === currentStudentNum
          ? { ...s, password: trimmed, hasCustomPassword: true }
          : s
      );
      setPersistentItem(STORAGE_KEYS.STUDENTS, next);
      return next;
    });

    // Save to Firebase Firestore Cloud
    try {
      await saveStudentToCloud({
        attendanceNumber: currentStudentNum,
        nickname: currentStudent?.nickname || getStudentFallbackLabel(currentStudentNum),
        password: trimmed,
        hasCustomPassword: true,
        avatarColor: currentStudent?.avatarColor,
        role: currentStudent?.role,
      });
    } catch (e) {
      console.warn('Failed to sync password to Firestore:', e);
    }
  };

  // Custom Subjects Management
  const addCustomSubject = (name: string): SubjectOption => {
    const trimmed = name.trim();
    if (!trimmed) return createSubjectOption('新規教科');

    const existingCustom = customSubjects.find(
      (s) => s.label.toLowerCase() === trimmed.toLowerCase()
    );
    if (existingCustom) return existingCustom;

    const existingDefault = DEFAULT_SUBJECTS.find(
      (s) => s.label.toLowerCase() === trimmed.toLowerCase()
    );
    if (existingDefault) return existingDefault;

    const newSubj = createSubjectOption(trimmed);
    setCustomSubjects((prev) => [...prev, newSubj]);
    return newSubj;
  };

  const deleteCustomSubject = (key: string) => {
    setCustomSubjects((prev) => prev.filter((s) => s.key !== key));
  };

  const allSubjects = useMemo(() => {
    return [...DEFAULT_SUBJECTS, ...customSubjects];
  }, [customSubjects]);

  const periodicScheduleByTitle = useMemo(() => {
    const map = new Map<string, PeriodicTestSchedule>();
    periodicTests.forEach((p) => {
      if (p?.title) {
        map.set(p.title.trim(), p);
      }
    });
    return map;
  }, [periodicTests]);

  // Score Management
  const myAllRecords = useMemo(() => {
    return testRecords
      .filter(
        (r) => r.studentNumber === currentStudentNum && !deletedTestTitlesRef.current.has(r.testTitle.trim())
      )
      .map((r) => {
        const schedule = periodicScheduleByTitle.get(r.testTitle.trim());
        if (!schedule) return r;
        return applyOfficialMaxScoresToRecord(r, schedule.subjectMaxScores, {
          clampScoresToMax: false,
          customSubjects,
        });
      });
  }, [testRecords, currentStudentNum, deletedTestTitles, periodicScheduleByTitle, customSubjects]);

  const myActiveTestRecord = useMemo(() => {
    return myAllRecords.find((r) => r.testTitle === activeTestTitle);
  }, [myAllRecords, activeTestTitle]);

  const myActiveGrowth = useMemo(() => {
    if (!myActiveTestRecord) return null;
    return calculateLowestAverageRateDelta(myActiveTestRecord, myAllRecords);
  }, [myActiveTestRecord, myAllRecords]);

  const myRegisteredGrowth = useMemo(() => {
    return myActiveTestRecord?.registeredGrowth ?? null;
  }, [myActiveTestRecord]);

  const myRegisteredGrowthRate = useMemo(() => {
    return myRegisteredGrowth ? myRegisteredGrowth.growthRate : null;
  }, [myRegisteredGrowth]);

  const myActiveScoreRate = useMemo(() => {
    if (!myActiveTestRecord) return null;
    return calcRatePercent(myActiveTestRecord.totalScore, getRecordMaxScore(myActiveTestRecord)) ?? null;
  }, [myActiveTestRecord]);

  // Mirror only the logged-in student's own test records when values actually change (persisted sig prevents redundant writes on reload)
  useEffect(() => {
    if (
      !isHydratedRef.current ||
      !isLoggedIn ||
      !currentStudentNum ||
      currentStudentNum === 999 ||
      Boolean(adminSession) ||
      isFirestoreQuotaExceeded()
    ) {
      return;
    }
    const sigStorageKey = `classhub_synced_lb_sigs_s${currentStudentNum}_v2`;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const storedRaw = window.localStorage.getItem(sigStorageKey);
        if (storedRaw) {
          const parsed = JSON.parse(storedRaw) as Record<string, string>;
          Object.entries(parsed).forEach(([k, v]) => {
            if (!syncedLeaderboardSigRef.current.has(k)) {
              syncedLeaderboardSigRef.current.set(k, v);
            }
          });
        }
      } catch {
        // ignore
      }
    }

    const ownRecords = [...myAllRecords].sort((a, b) =>
      (a.testDate || '').localeCompare(b.testDate || '')
    );
    let hasNewSync = false;
    ownRecords.forEach((rec) => {
      const reg = rec.registeredGrowth;
      const maxScore = getRecordMaxScore(rec);
      const sigKey = `${currentStudentNum}::${rec.testTitle.trim()}`;
      const sigVal = `${rec.totalScore}:${maxScore}:${reg ? reg.growthRate : 'none'}`;
      if (syncedLeaderboardSigRef.current.get(sigKey) === sigVal) {
        return;
      }
      syncedLeaderboardSigRef.current.set(sigKey, sigVal);
      hasNewSync = true;
      syncTestRecordToAnonymousLeaderboards(
        rec,
        reg ? { rateDelta: reg.growthRate, registeredAt: reg.registeredAt } : null
      ).catch(() => {});
    });

    if (hasNewSync && typeof window !== 'undefined' && window.localStorage) {
      try {
        const obj: Record<string, string> = {};
        syncedLeaderboardSigRef.current.forEach((v, k) => {
          if (k.startsWith(`${currentStudentNum}::`)) obj[k] = v;
        });
        window.localStorage.setItem(sigStorageKey, JSON.stringify(obj));
      } catch {
        // ignore
      }
    }
  }, [myAllRecords, currentStudentNum, isLoggedIn, adminSession]);

  // Fetch TOP-N public rankings, server-side rank standing & participant count (TTL cached, primitive dependencies)
  useEffect(() => {
    if (!isLoggedIn || !activeTestTitle || deletedTestTitlesRef.current.has(activeTestTitle) || !isActiveTestPublished) {
      setCloudTopRankings([]);
      setCloudTopGrowthRankings([]);
      setServerStandingCounts({
        totalParticipants: 0,
        myRank: null,
        growthRank: null,
        serverTopRankings: [],
        serverTopGrowthRankings: [],
      });
      return;
    }
    let cancelled = false;
    const forceRefresh = standingRefreshTick > lastForcedStandingTickRef.current;
    if (forceRefresh) {
      lastForcedStandingTickRef.current = standingRefreshTick;
    }

    const loadStanding = async () => {
      const [cloudStanding, topRanks, topGrowth, serverRes] = await Promise.all([
        fetchMyServerRankStanding(activeTestTitle, myActiveScoreRate, myRegisteredGrowthRate, forceRefresh),
        fetchPublicTopLeaderboard(activeTestTitle, PUBLIC_TOP_LIMIT, forceRefresh),
        fetchPublicTopGrowthLeaderboard(activeTestTitle, PUBLIC_TOP_LIMIT, forceRefresh),
        !isStaticDeployment()
          ? fetch(
              `/api/data/rankings?testTitle=${encodeURIComponent(activeTestTitle)}&studentNumber=${encodeURIComponent(
                String(currentStudentNum)
              )}&limit=${PUBLIC_TOP_LIMIT}`
            )
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      if (cancelled) return;

      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      }

      setCloudTopRankings(limitTopRankings(topRanks, PUBLIC_TOP_LIMIT));
      setCloudTopGrowthRankings(limitTopGrowthRankings(topGrowth, PUBLIC_TOP_LIMIT));

      if (Array.isArray(serverRes?.testTitles) && serverRes.testTitles.length > 0) {
        const filteredTitles = serverRes.testTitles.filter(
          (t: string) => typeof t === 'string' && !deletedTestTitlesRef.current.has(t.trim())
        );
        if (filteredTitles.length > 0) {
          setLeaderboardTestTitles((prev) => Array.from(new Set([...prev, ...filteredTitles])));
        }
      }

      if (serverRes && serverRes.isPublished === false) {
        setServerStandingCounts({
          totalParticipants: 0,
          myRank: null,
          growthRank: null,
          serverTopRankings: [],
          serverTopGrowthRankings: [],
        });
        return;
      }

      const serverTotal = Number(serverRes?.totalParticipants) || 0;
      const serverMyRank =
        typeof serverRes?.myStanding?.myRank === 'number' ? serverRes.myStanding.myRank : null;
      const serverGrowthRank =
        typeof serverRes?.myStanding?.growthRank === 'number'
          ? serverRes.myStanding.growthRank
          : null;

      setServerStandingCounts({
        totalParticipants: Math.max(cloudStanding.totalParticipants, serverTotal),
        myRank: cloudStanding.myRank ?? serverMyRank,
        growthRank: cloudStanding.growthRank ?? serverGrowthRank,
        serverTopRankings: Array.isArray(serverRes?.topRankings) ? serverRes.topRankings : [],
        serverTopGrowthRankings: Array.isArray(serverRes?.topGrowthRankings)
          ? serverRes.topGrowthRankings
          : [],
        serverGrowthRateDelta:
          typeof serverRes?.myStanding?.growthRateDelta === 'number'
            ? serverRes.myStanding.growthRateDelta
            : null,
        serverSubjectCount:
          typeof serverRes?.myStanding?.subjectCount === 'number'
            ? serverRes.myStanding.subjectCount
            : null,
        serverAverageScore:
          typeof serverRes?.myStanding?.averageScore === 'number'
            ? serverRes.myStanding.averageScore
            : null,
      });
    };

    loadStanding();
    return () => {
      cancelled = true;
    };
  }, [
    isLoggedIn,
    activeTestTitle,
    isActiveTestPublished,
    currentStudentNum,
    myActiveScoreRate,
    myRegisteredGrowthRate,
    standingRefreshTick,
  ]);

  const saveMyScore = (
    testTitle: string,
    testDate: string,
    scores: SubjectScores,
    maxScores?: SubjectScores
  ) => {
    if (!currentStudentNum) return;

    const trimmedTitle = testTitle.trim();
    const matchedSchedule = periodicScheduleByTitle.get(trimmedTitle);
    const officialScheduleMaxScores = matchedSchedule?.subjectMaxScores;
    const existingRecord = testRecords.find(
      (r) => r.testTitle === testTitle && r.studentNumber === currentStudentNum
    );

    const normalizedScores: SubjectScores = {};
    const normalizedMaxScores: SubjectScores = {};
    const subjectDetails: SubjectScoreDetail[] = [];

    Object.entries(scores).forEach(([key, rawVal]) => {
      if (rawVal === undefined || rawVal === null) return;
      const label = getSubjectLabel(key, customSubjects);
      const existingDetailMax = existingRecord?.subjectDetails?.find(
        (d) => d.subjectKey === key || d.subject === label
      )?.maxScore;
      const fallbackMax =
        maxScores?.[key] ?? existingRecord?.maxScores?.[key] ?? existingDetailMax;
      const maxVal = officialScheduleMaxScores
        ? getOfficialSubjectMaxScore(officialScheduleMaxScores, key, label, fallbackMax)
        : Math.max(1, Math.floor(Number(fallbackMax) || 100));
      const clampedScore = Math.max(0, Math.min(maxVal, Math.floor(Number(rawVal) || 0)));
      normalizedScores[key] = clampedScore;
      normalizedMaxScores[key] = maxVal;
      subjectDetails.push({
        subjectKey: key,
        subject: label,
        score: clampedScore,
        maxScore: maxVal,
      });
    });

    const total: number = subjectDetails.reduce((acc, d) => acc + d.score, 0);
    const totalMax: number = Math.max(1, subjectDetails.reduce((acc, d) => acc + d.maxScore, 0));
    const subjectCount = Math.max(1, subjectDetails.length);
    const averageScore = calcSubjectAverage(total, subjectCount);
    const nowIso = new Date().toISOString();

    const existingReg = existingRecord?.registeredGrowth;
    let updatedReg: GrowthRegistration | undefined = existingReg;
    if (existingReg) {
      const baseRec = myAllRecords.find(
        (r) => r.testTitle.trim() === existingReg.baseTestTitle.trim()
      );
      const recalculated = baseRec
        ? calculateRateDeltaAgainstBaseline(
            {
              ...existingRecord,
              testDate,
              scores: normalizedScores,
              maxScores: normalizedMaxScores,
              subjectDetails,
              subjectCount,
              averageScore,
              totalScore: total,
              totalMaxScore: totalMax,
            },
            baseRec
          )
        : null;
      updatedReg = {
        ...existingReg,
        growthRate: recalculated ?? existingReg.growthRate,
      };
    }

    const nextRecord: TestRecord = existingRecord
      ? {
          ...existingRecord,
          testDate,
          scores: normalizedScores,
          maxScores: normalizedMaxScores,
          subjectDetails,
          subjectCount,
          averageScore,
          totalScore: total,
          totalMaxScore: totalMax,
          updatedAt: nowIso,
          ...(updatedReg ? { registeredGrowth: updatedReg } : {}),
        }
      : {
          id: `custom-test-${Date.now()}-${currentStudentNum}`,
          testTitle,
          testDate,
          studentNumber: currentStudentNum,
          scores: normalizedScores,
          maxScores: normalizedMaxScores,
          subjectDetails,
          subjectCount,
          averageScore,
          totalScore: total,
          totalMaxScore: totalMax,
          updatedAt: nowIso,
        };

    setTestRecords((prev) => {
      const ownPrev = prev.filter((r) => r.studentNumber === currentStudentNum);
      const existingIndex = ownPrev.findIndex(
        (r) => r.testTitle === testTitle && r.studentNumber === currentStudentNum
      );
      if (existingIndex >= 0) {
        const updated = [...ownPrev];
        updated[existingIndex] = { ...nextRecord, id: updated[existingIndex].id };
        return updated;
      }
      return [nextRecord, ...ownPrev];
    });

    setLeaderboardTestTitles((prev) => Array.from(new Set([...prev, testTitle])));

    saveTestRecordToCloud(
      nextRecord,
      updatedReg
        ? { rateDelta: updatedReg.growthRate, registeredAt: updatedReg.registeredAt }
        : null
    )
      .then(() => {
        setStandingRefreshTick((t) => t + 1);
      })
      .catch((e) => {
        console.warn('Test record cloud save notice:', e);
      });
  };

  const registerGrowthForRanking = async (
    baseTestTitle: string,
    targetTestTitle: string
  ): Promise<{ success: boolean; registration?: GrowthRegistration; error?: string }> => {
    if (!currentStudentNum || currentStudentNum === 999) {
      return { success: false, error: '生徒アカウントでログインしてください。' };
    }
    const baseRec = myAllRecords.find((r) => r.testTitle.trim() === baseTestTitle.trim());
    const targetRec = myAllRecords.find((r) => r.testTitle.trim() === targetTestTitle.trim());
    if (!baseRec || !targetRec) {
      return { success: false, error: '比較対象のテスト記録が見つかりません。' };
    }
    if (baseRec.testTitle.trim() === targetRec.testTitle.trim()) {
      return { success: false, error: '異なる2つのテストを選択してください。' };
    }

    const growthRate = calculateRateDeltaAgainstBaseline(targetRec, baseRec);
    if (growthRate === null) {
      return { success: false, error: '成長率を計算できませんでした。' };
    }

    const nowIso = new Date().toISOString();
    const registration: GrowthRegistration = {
      baseTestId: baseRec.id,
      baseTestTitle: baseRec.testTitle,
      targetTestId: targetRec.id,
      targetTestTitle: targetRec.testTitle,
      growthRate,
      registeredAt: nowIso,
    };

    const updatedTargetRecord: TestRecord = {
      ...targetRec,
      registeredGrowth: registration,
      updatedAt: nowIso,
    };

    // Pre-mark leaderboard signature to prevent duplicate write inside effect
    const sigKey = `${currentStudentNum}::${updatedTargetRecord.testTitle.trim()}`;
    const maxScore = getRecordMaxScore(updatedTargetRecord);
    syncedLeaderboardSigRef.current.set(
      sigKey,
      `${updatedTargetRecord.totalScore}:${maxScore}:${registration.growthRate}`
    );

    const updatedRecords = testRecords.some((r) => r.id === updatedTargetRecord.id || (r.testTitle === updatedTargetRecord.testTitle && r.studentNumber === currentStudentNum))
      ? testRecords.map((r) =>
          r.id === updatedTargetRecord.id ||
          (r.testTitle === updatedTargetRecord.testTitle && r.studentNumber === currentStudentNum)
            ? updatedTargetRecord
            : r
        )
      : [updatedTargetRecord, ...testRecords];

    setTestRecords(updatedRecords);
    const ownOnly = updatedRecords.filter(
      (r) => r.studentNumber === currentStudentNum && !deletedTestTitlesRef.current.has(r.testTitle.trim())
    );
    setPersistentItem(STORAGE_KEYS.TEST_RECORDS, ownOnly);

    try {
      if (!isStaticDeployment()) {
        await fetch('/api/data/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            studentNumber: currentStudentNum,
            testRecords: ownOnly,
          }),
        }).catch(() => {});
      }

      await registerGrowthForLeaderboardInCloud(updatedTargetRecord, registration);
      setStandingRefreshTick((t) => t + 1);
      return { success: true, registration };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'ランキング登録中にエラーが発生しました。',
      };
    }
  };

  const availableTestTitles = useMemo(() => {
    const deletedSet = new Set(deletedTestTitles);
    const set = new Set<string>();
    periodicTests.forEach((p) => {
      if (p.title && !deletedSet.has(p.title.trim())) set.add(p.title.trim());
    });
    leaderboardTestTitles.forEach((t) => {
      if (t && !deletedSet.has(t.trim())) set.add(t.trim());
    });
    testRecords.forEach((r) => {
      if (r.testTitle && !deletedSet.has(r.testTitle.trim())) set.add(r.testTitle.trim());
    });
    return Array.from(set);
  }, [periodicTests, leaderboardTestTitles, testRecords, deletedTestTitles]);

  // Keep activeTestTitle valid whenever availableTestTitles changes (e.g. after deletion)
  useEffect(() => {
    if (!isStorageHydrated) return;
    if (availableTestTitles.length === 0) {
      if (activeTestTitle !== '') setActiveTestTitle('');
      return;
    }
    if (!activeTestTitle || !availableTestTitles.includes(activeTestTitle)) {
      setActiveTestTitle(availableTestTitles[0]);
    }
  }, [isStorageHydrated, availableTestTitles, activeTestTitle]);

  // Anonymous TOP-N Rankings (strictly <= PUBLIC_TOP_LIMIT; empty when unpublished)
  const anonymousRankings = useMemo((): AnonymousRankItem[] => {
    if (!isActiveTestPublished) return [];
    if (cloudTopRankings.length > 0) {
      return limitTopRankings(cloudTopRankings, PUBLIC_TOP_LIMIT);
    }
    if (serverStandingCounts.serverTopRankings.length > 0) {
      return limitTopRankings(serverStandingCounts.serverTopRankings, PUBLIC_TOP_LIMIT);
    }
    if (myActiveTestRecord) {
      const maxScore = getRecordMaxScore(myActiveTestRecord);
      const subjectCount = getRecordSubjectCount(myActiveTestRecord);
      const averageScore = getRecordSubjectAverage(myActiveTestRecord);
      return [
        {
          rank: 1,
          score: myActiveTestRecord.totalScore,
          maxScore,
          scoreRate: calcRatePercent(myActiveTestRecord.totalScore, maxScore),
          subjectCount,
          averageScore,
        },
      ];
    }
    return [];
  }, [isActiveTestPublished, cloudTopRankings, serverStandingCounts.serverTopRankings, myActiveTestRecord]);

  // Anonymous TOP-N Growth Rankings (strictly <= PUBLIC_TOP_LIMIT; ONLY explicitly registered entries; empty when unpublished)
  const anonymousGrowthRankings = useMemo((): AnonymousGrowthItem[] => {
    if (!isActiveTestPublished) return [];
    if (cloudTopGrowthRankings.length > 0) {
      return limitTopGrowthRankings(cloudTopGrowthRankings, PUBLIC_TOP_LIMIT);
    }
    if (serverStandingCounts.serverTopGrowthRankings.length > 0) {
      return limitTopGrowthRankings(serverStandingCounts.serverTopGrowthRankings, PUBLIC_TOP_LIMIT);
    }
    if (myRegisteredGrowth) {
      return [
        {
          rank: 1,
          rateDelta: myRegisteredGrowth.growthRate,
        },
      ];
    }
    return [];
  }, [
    isActiveTestPublished,
    cloudTopGrowthRankings,
    serverStandingCounts.serverTopGrowthRankings,
    myRegisteredGrowth,
  ]);

  // TOP-N Summary for TAB 2 (never computed from lower-tier or unpublished student records)
  const topScoreSummary = useMemo((): TopScoreSummary | null => {
    if (!isActiveTestPublished) return null;
    return calculateTopScoreSummary(anonymousRankings, PUBLIC_TOP_LIMIT);
  }, [isActiveTestPublished, anonymousRankings]);

  // Personal Standing (Private to logged-in student only; rank/counts hidden while unpublished)
  const personalStanding = useMemo((): PersonalStanding => {
    if (!myActiveTestRecord) {
      return {
        studentNumber: currentStudentNum,
        totalScore: 0,
        rank: 0,
        totalParticipants: isActiveTestPublished ? serverStandingCounts.totalParticipants : 0,
        classMax: isActiveTestPublished ? topScoreSummary?.topMaxScore : undefined,
        classMaxTotal: isActiveTestPublished ? topScoreSummary?.topMaxTotal : undefined,
      };
    }

    const myMax = getRecordMaxScore(myActiveTestRecord);
    const myRate = calcRatePercent(myActiveTestRecord.totalScore, myMax);
    const subjectCount =
      (isActiveTestPublished ? serverStandingCounts.serverSubjectCount : null) ??
      getRecordSubjectCount(myActiveTestRecord);
    const averageScore =
      (isActiveTestPublished ? serverStandingCounts.serverAverageScore : null) ??
      getRecordSubjectAverage(myActiveTestRecord);

    const hasRegisteredGrowth = Boolean(myRegisteredGrowth);
    const growthRateDelta = hasRegisteredGrowth
      ? myRegisteredGrowth!.growthRate
      : (myActiveGrowth?.rateDelta ?? 0);
    const baselineTestTitle = hasRegisteredGrowth
      ? myRegisteredGrowth!.baseTestTitle
      : (myActiveGrowth?.baselineTestTitle ?? undefined);

    if (!isActiveTestPublished) {
      return {
        studentNumber: currentStudentNum,
        totalScore: myActiveTestRecord.totalScore,
        totalMaxScore: myMax,
        scoreRate: myRate,
        subjectCount,
        averageScore,
        rank: 0,
        totalParticipants: 0,
        growthRateDelta,
        growthRank: undefined,
        baselineTestTitle,
        hasRegisteredGrowth,
      };
    }

    const totalParticipants = Math.max(
      serverStandingCounts.totalParticipants,
      anonymousRankings.length,
      1
    );

    let resolvedRank = serverStandingCounts.myRank ?? 0;
    if (!resolvedRank) {
      const matchedTop = anonymousRankings.find(
        (item) =>
          item.score === myActiveTestRecord.totalScore &&
          (item.scoreRate === undefined || myRate === undefined || Math.abs(item.scoreRate - myRate) < 0.05)
      );
      if (matchedTop) {
        resolvedRank = matchedTop.rank;
      } else if (totalParticipants === 1) {
        resolvedRank = 1;
      }
    }

    let resolvedGrowthRank: number | undefined = undefined;
    if (hasRegisteredGrowth) {
      resolvedGrowthRank = serverStandingCounts.growthRank ?? undefined;
      if (!resolvedGrowthRank) {
        const matchedGrowth = anonymousGrowthRankings.find(
          (item) => Math.abs(item.rateDelta - growthRateDelta) < 0.05
        );
        if (matchedGrowth) {
          resolvedGrowthRank = matchedGrowth.rank;
        } else if (anonymousGrowthRankings.length === 1) {
          resolvedGrowthRank = 1;
        }
      }
    }

    return {
      studentNumber: currentStudentNum,
      totalScore: myActiveTestRecord.totalScore,
      totalMaxScore: myMax,
      scoreRate: myRate,
      subjectCount,
      averageScore,
      rank: resolvedRank,
      totalParticipants,
      classAverage: topScoreSummary?.topAverageScore,
      classAverageRate: topScoreSummary?.topAverageRate,
      classMax: topScoreSummary?.topMaxScore ?? myActiveTestRecord.totalScore,
      classMaxTotal: topScoreSummary?.topMaxTotal ?? myMax,
      growthRateDelta,
      growthRank: resolvedGrowthRank,
      baselineTestTitle,
      hasRegisteredGrowth,
    };
  }, [
    isActiveTestPublished,
    currentStudentNum,
    myActiveTestRecord,
    myActiveGrowth,
    myRegisteredGrowth,
    serverStandingCounts,
    anonymousRankings,
    anonymousGrowthRankings,
    topScoreSummary,
  ]);

  // Deprecated whole-class distribution removed for privacy
  const scoreDistribution: ScoreDistributionBin[] = [];

  // Quiz Handling (Cloud-synced bestScore, attemptCount, category, quizTitle)
  const submitQuiz = (quizId: string, answers: number[]) => {
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz || !currentStudentNum) {
      return { score: 0, bestScore: 0, attemptCount: 1, maxScore: 5, rank: 0, total: 0 };
    }

    let correctCount = 0;
    quiz.questions.forEach((q, idx) => {
      if (answers[idx] === q.correctIndex) {
        correctCount += 1;
      }
    });

    const existingSub = quizSubmissions.find(
      (s) => s.quizId === quizId && s.studentNumber === currentStudentNum
    );
    const prevBest = existingSub ? (existingSub.bestScore ?? existingSub.score) : 0;
    const prevAttempts = existingSub ? (existingSub.attemptCount ?? 1) : 0;
    const nextBest = Math.max(prevBest, correctCount);
    const nextAttempts = prevAttempts + 1;

    const newSubmission: QuizResult = {
      id: `${quizId}_student_${currentStudentNum}`,
      quizId,
      quizTitle: quiz.title,
      category: quiz.category,
      studentNumber: currentStudentNum,
      score: correctCount,
      bestScore: nextBest,
      maxScore: quiz.questions.length,
      attemptCount: nextAttempts,
      answers,
      completedAt: new Date().toISOString(),
    };

    setQuizSubmissions((prev) => {
      const filtered = prev.filter(
        (s) => !(s.quizId === quizId && s.studentNumber === currentStudentNum)
      );
      const next = [newSubmission, ...filtered];
      setPersistentItem(STORAGE_KEYS.QUIZ_SUBMISSIONS, next);
      return next;
    });

    // Save to Firebase Firestore asynchronously
    saveQuizSubmissionToCloud(newSubmission).catch(() => {});

    const allQuizSubs = quizSubmissions.filter((s) => s.quizId === quizId);
    const updatedSubs = [
      newSubmission,
      ...allQuizSubs.filter((s) => s.studentNumber !== currentStudentNum),
    ];
    const items = updatedSubs.map((s) => ({
      studentNumber: s.studentNumber,
      score: s.bestScore ?? s.score,
    }));
    const standing = calculatePersonalStanding(items, currentStudentNum);

    return {
      score: correctCount,
      bestScore: nextBest,
      attemptCount: nextAttempts,
      maxScore: quiz.questions.length,
      rank: standing.myRank || 1,
      total: standing.totalParticipants,
    };
  };

  const getQuizAnonymousRankings = (quizId: string): AnonymousRankItem[] => {
    const subs = quizSubmissions.filter((s) => s.quizId === quizId);
    const items = subs.map((s) => ({
      studentNumber: s.studentNumber,
      score: s.bestScore ?? s.score,
    }));
    return calculateAnonymousRankings(items);
  };

  const getMyQuizStanding = (quizId: string) => {
    const subs = quizSubmissions.filter((s) => s.quizId === quizId);
    const mySub = subs.find((s) => s.studentNumber === currentStudentNum);
    const items = subs.map((s) => ({
      studentNumber: s.studentNumber,
      score: s.bestScore ?? s.score,
    }));
    const standing = calculatePersonalStanding(items, currentStudentNum);
    return {
      myScore: mySub ? (mySub.bestScore ?? mySub.score) : standing.myScore,
      bestScore: mySub ? (mySub.bestScore ?? mySub.score) : null,
      attemptCount: mySub ? (mySub.attemptCount ?? 1) : 0,
      maxScore: mySub ? mySub.maxScore : null,
      completedAt: mySub ? mySub.completedAt : null,
      myRank: standing.myRank,
      total: standing.totalParticipants,
      avg: standing.classAverage,
    };
  };

  // Materials with double-layer persistent IndexedDB & server-side JSON backup & Firebase real-time chunked sync
  const addMaterial = async (
    material: Omit<StudyMaterial, 'id' | 'createdAt' | 'downloadCount' | 'authorNickname'>
  ) => {
    const author = currentStudent?.nickname || getStudentFallbackLabel(currentStudentNum);

    const nowMs = Date.now();
    const rawPdf = material.pdfUrl || '';
    const rawImg = material.imageUrl || '';
    const chunkedField: 'pdfUrl' | 'imageUrl' | undefined =
      rawPdf.length > FIRESTORE_CHUNK_SIZE
        ? 'pdfUrl'
        : rawImg.length > FIRESTORE_CHUNK_SIZE
          ? 'imageUrl'
          : undefined;
    const totalChunks = chunkedField
      ? Math.ceil((chunkedField === 'pdfUrl' ? rawPdf.length : rawImg.length) / FIRESTORE_CHUNK_SIZE)
      : 0;

    const fullMat: StudyMaterial = {
      ...material,
      id: `mat-user-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date(nowMs).toISOString().slice(0, 10),
      createdAtMs: nowMs,
      downloadCount: 0,
      authorNickname: author,
      isChunked: Boolean(chunkedField),
      totalChunks,
      chunkedField,
    };

    const lightweightMat: StudyMaterial = chunkedField
      ? {
          ...fullMat,
          imageUrl: undefined,
          pdfUrl: undefined,
        }
      : fullMat;

    // 1. Persist directly to Firebase Cloud Firestore (automatically splits >700KB into chunks subcollection)
    setCloudSyncStatus('syncing');
    try {
      await saveMaterialToCloud(fullMat);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);

      // Update local state and IndexedDB with lightweight metadata (reassembled file cached in memory)
      setMaterials((prev) => {
        const nextList = [lightweightMat, ...prev.filter((m) => m.id !== lightweightMat.id)];
        setPersistentItem(STORAGE_KEYS.MATERIALS, nextList);
        return nextList;
      });
    } catch (e: any) {
      const msg = e?.message || 'Firebaseクラウドへの保存に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      console.error('Cloud material save error:', e);
      throw new Error(msg);
    }

    // 2. Also persist metadata to server-side JSON storage if running with Express backend
    if (!isStaticDeployment()) {
      try {
        await fetch('/api/data/materials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(lightweightMat),
        });
      } catch (err) {
        console.warn('Server material persist notice:', err);
      }
    }
  };

  const incrementMaterialDownload = (materialId: string) => {
    setMaterials((prev) =>
      prev.map((m) => (m.id === materialId ? { ...m, downloadCount: m.downloadCount + 1 } : m))
    );
  };

  const updateMaterial = (materialId: string, updated: Partial<StudyMaterial>) => {
    setMaterials((prev) => {
      const next = prev.map((m) => (m.id === materialId ? { ...m, ...updated } : m));
      setPersistentItem(STORAGE_KEYS.MATERIALS, next);
      const target = next.find((m) => m.id === materialId);
      if (target) {
        saveMaterialToCloud(target).catch(() => {});
        if (!isStaticDeployment()) {
          fetch('/api/data/materials', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(target),
          }).catch(() => {});
        }
      }
      return next;
    });
  };

  const deleteMaterial = async (materialId: string) => {
    // Delete from Firebase Cloud Firestore (including chunks subcollection)
    setCloudSyncStatus('syncing');
    try {
      await deleteMaterialFromCloud(materialId);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);

      setMaterials((prev) => {
        const filtered = prev.filter((m) => m.id !== materialId);
        setPersistentItem(STORAGE_KEYS.MATERIALS, filtered);
        return filtered;
      });
    } catch (e: any) {
      const msg = e?.message || 'Firebaseクラウドからの削除に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      console.error('Cloud material delete error:', e);
      throw new Error(msg);
    }

    if (!isStaticDeployment()) {
      try {
        await fetch(`/api/data/materials/${encodeURIComponent(materialId)}`, {
          method: 'DELETE',
        });
      } catch (e) {
        console.warn('Server material delete notice:', e);
      }
    }
  };

  // Student Test Predictions Management
  const addStudentPrediction = async (
    prediction: Omit<StudentPrediction, 'id' | 'createdAt' | 'downloadCount' | 'authorNickname' | 'authorStudentNumber'>
  ) => {
    const author = currentStudent?.nickname || getStudentFallbackLabel(currentStudentNum);

    const nowMs = Date.now();
    const rawPdf = prediction.pdfUrl || '';
    const rawImg = prediction.imageUrl || '';
    const chunkedField: 'pdfUrl' | 'imageUrl' | undefined =
      rawPdf.length > FIRESTORE_CHUNK_SIZE
        ? 'pdfUrl'
        : rawImg.length > FIRESTORE_CHUNK_SIZE
          ? 'imageUrl'
          : undefined;
    const totalChunks = chunkedField
      ? Math.ceil((chunkedField === 'pdfUrl' ? rawPdf.length : rawImg.length) / FIRESTORE_CHUNK_SIZE)
      : 0;

    const fullPred: StudentPrediction = {
      ...prediction,
      id: `pred-user-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date(nowMs).toISOString().slice(0, 10),
      createdAtMs: nowMs,
      downloadCount: 0,
      authorNickname: author,
      authorStudentNumber: currentStudentNum,
      isChunked: Boolean(chunkedField),
      totalChunks,
      chunkedField,
    };

    const lightweightPred: StudentPrediction = chunkedField
      ? {
          ...fullPred,
          imageUrl: undefined,
          pdfUrl: undefined,
        }
      : fullPred;

    setCloudSyncStatus('syncing');
    try {
      await saveStudentPredictionToCloud(fullPred);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);

      setStudentPredictions((prev) => {
        const nextList = [lightweightPred, ...prev.filter((p) => p.id !== lightweightPred.id)];
        setPersistentItem('classhub_student_predictions', nextList);
        return nextList;
      });
    } catch (e: any) {
      const msg = e?.message || '予想問題のクラウド保存に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  const deleteStudentPrediction = async (predictionId: string) => {
    setCloudSyncStatus('syncing');
    try {
      await deleteStudentPredictionFromCloud(predictionId);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);

      setStudentPredictions((prev) => {
        const nextList = prev.filter((p) => p.id !== predictionId);
        setPersistentItem('classhub_student_predictions', nextList);
        return nextList;
      });
    } catch (e: any) {
      const msg = e?.message || '予想問題の削除に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  // Re-fetch forum posts and periodic test schedules from Firestore manually (bypasses TTL cache)
  const retryCloudSync = async () => {
    resetFirestoreQuotaFlag();
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      const [cloudPosts, cloudTests] = await Promise.all([
        fetchPostsFromCloud(true),
        fetchPeriodicTestsFromCloud(true),
      ]);

      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
        return;
      }

      if (cloudTests.length > 0) {
        const filtered = cloudTests.filter((p) => p?.title && !deletedTestTitlesRef.current.has(p.title.trim()));
        setPeriodicTests(filtered);
        if (isHydratedRef.current) {
          setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, filtered);
        }
      }

      setPosts((prev) => {
        const map = new Map<string, ForumPost>();
        prev.forEach((p) => {
          if (p?.id) map.set(p.id, p);
        });
        cloudPosts.forEach((p) => {
          if (p?.id) map.set(p.id, mergeForumPost(map.get(p.id), p));
        });
        const merged = Array.from(map.values()).sort(
          (a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0)
        );
        if (isHydratedRef.current) {
          setPersistentItem(STORAGE_KEYS.POSTS, merged);
        }
        return merged;
      });

      setCloudSyncStatus('connected');
    } catch {
      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      } else {
        setCloudSyncStatus('error');
        setCloudSyncError('最新データの取得に失敗しました（キャッシュを表示中）');
      }
    }
  };

  // Manual refresh for Scores & Rankings view (bypasses TTL cache on explicit user click)
  const refreshScoresData = async () => {
    resetFirestoreQuotaFlag();
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      const [cloudTests, cloudDeleted, cloudLbTitles, cloudOwnRecords] = await Promise.all([
        fetchPeriodicTestsFromCloud(true),
        fetchDeletedTestTitlesFromCloud(true),
        fetchLeaderboardTestTitles(true),
        currentStudentNum && currentStudentNum !== 999 && !adminSession
          ? fetchMyTestRecordsFromCloud(currentStudentNum, true)
          : Promise.resolve([] as TestRecord[]),
      ]);

      if (cloudDeleted.length > 0) {
        const normalizedDel = Array.from(new Set(cloudDeleted.map((t) => t.trim()).filter(Boolean)));
        setDeletedTestTitles((prev) => {
          const merged = Array.from(new Set([...prev, ...normalizedDel]));
          deletedTestTitlesRef.current = new Set(merged);
          return merged;
        });
      }

      if (cloudTests.length > 0) {
        const filtered = cloudTests.filter((p) => p?.title && !deletedTestTitlesRef.current.has(p.title.trim()));
        setPeriodicTests(filtered);
        if (isHydratedRef.current) {
          setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, filtered);
        }
      }

      if (cloudLbTitles.length > 0) {
        const filteredTitles = cloudLbTitles.filter((t) => !deletedTestTitlesRef.current.has(t));
        setLeaderboardTestTitles((prev) => Array.from(new Set([...prev, ...filteredTitles])));
      }

      if (cloudOwnRecords.length > 0 && currentStudentNum && currentStudentNum !== 999) {
        setTestRecords((prev) => {
          const ownPrev = prev.filter(
            (r) => r.studentNumber === currentStudentNum && !deletedTestTitlesRef.current.has(r.testTitle.trim())
          );
          const map = new Map<string, TestRecord>();
          [...ownPrev, ...cloudOwnRecords].forEach((r) => {
            if (!r?.id || !r?.testTitle || r.studentNumber !== currentStudentNum) return;
            const key = `${r.testTitle}__${r.studentNumber}`;
            map.set(key, mergeTestRecord(map.get(key), r));
          });
          return Array.from(map.values());
        });
      }

      setStandingRefreshTick((t) => t + 1);

      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      } else {
        setCloudSyncStatus('connected');
      }
    } catch {
      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      }
    }
  };

  // Manual refresh for Quizzes & Submissions view (bypasses TTL cache on explicit user click)
  const refreshQuizzesData = async () => {
    resetFirestoreQuotaFlag();
    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      const [cloudQuizzes, cloudSubs] = await Promise.all([
        fetchQuizzesFromCloud(true),
        fetchQuizSubmissionsFromCloud(true),
      ]);

      if (cloudQuizzes.length > 0) {
        setQuizzes(cloudQuizzes);
        if (isHydratedRef.current) {
          setPersistentItem(STORAGE_KEYS.QUIZZES, cloudQuizzes);
        }
      }

      if (cloudSubs.length > 0) {
        setQuizSubmissions((prev) => {
          const map = new Map<string, QuizResult>();
          [...prev, ...cloudSubs].forEach((s) => {
            if (!s?.quizId || !s?.studentNumber) return;
            const key = `${s.quizId}_student_${s.studentNumber}`;
            const existing = map.get(key);
            if (!existing) {
              map.set(key, s);
            } else {
              const prevAttempts = existing.attemptCount ?? 1;
              const nextAttempts = s.attemptCount ?? 1;
              const chosen = nextAttempts >= prevAttempts ? s : existing;
              map.set(key, {
                ...chosen,
                bestScore: Math.max(existing.bestScore ?? existing.score, s.bestScore ?? s.score),
                attemptCount: Math.max(prevAttempts, nextAttempts),
              });
            }
          });
          return Array.from(map.values());
        });
      }

      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      } else {
        setCloudSyncStatus('connected');
      }
    } catch {
      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      }
    }
  };

  // Forum (Cloud-first Firestore + IndexedDB + Server JSON)
  const addPost = async (subjectTag: string, title: string, content: string) => {
    if (!currentStudentNum) return;
    const author = currentStudent?.nickname || getStudentFallbackLabel(currentStudentNum);
    const nowMs = Date.now();
    const newPost: ForumPost = {
      id: `post-user-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      studentNumber: currentStudentNum,
      authorNickname: author,
      subjectTag,
      title,
      content,
      createdAt: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
      reactions: { like: 0, heart: 0, lightbulb: 0 },
      comments: [],
    };

    setPosts((prev) => {
      const next = [newPost, ...prev.filter((p) => p.id !== newPost.id)];
      setPersistentItem(STORAGE_KEYS.POSTS, next);
      return next;
    });

    setCloudSyncStatus('syncing');
    try {
      await savePostToCloud(newPost);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
    } catch (e: any) {
      const msg = e?.message || '掲示板投稿のクラウド保存に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  const deletePost = async (postId: string) => {
    setPosts((prev) => {
      const next = prev.filter((p) => p.id !== postId);
      setPersistentItem(STORAGE_KEYS.POSTS, next);
      return next;
    });
    try {
      await deletePostFromCloud(postId);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
    } catch (e: any) {
      const msg = e?.message || '掲示板投稿の削除に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  const addComment = async (postId: string, content: string) => {
    if (!currentStudentNum || !content.trim()) return;
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const author = currentStudent?.nickname || getStudentFallbackLabel(currentStudentNum);
    const newComment = {
      id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      studentNumber: currentStudentNum,
      authorNickname: author,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    };
    const updatedPost: ForumPost = {
      ...target,
      comments: [...(target.comments || []), newComment],
    };

    setPosts((prev) => {
      const next = prev.map((p) => (p.id === postId ? updatedPost : p));
      setPersistentItem(STORAGE_KEYS.POSTS, next);
      return next;
    });

    try {
      await savePostToCloud(updatedPost);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
    } catch (e: any) {
      const msg = e?.message || '返信のクラウド保存に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
    }
  };

  const toggleReaction = (postId: string, reactionType: 'like' | 'heart' | 'lightbulb') => {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const updatedPost: ForumPost = {
      ...target,
      reactions: {
        ...target.reactions,
        [reactionType]: (target.reactions?.[reactionType] || 0) + 1,
      },
    };

    setPosts((prev) => {
      const next = prev.map((p) => (p.id === postId ? updatedPost : p));
      setPersistentItem(STORAGE_KEYS.POSTS, next);
      return next;
    });

    savePostToCloud(updatedPost).catch((e) => {
      console.warn('Reaction cloud sync warning:', e);
    });
  };

  // Admin: Refresh test summaries (submission counts & publication state) — uses TTL cache unless forceRefresh = true
  const refreshAdminTests = async (forceRefresh = false) => {
    if (!isAdmin) {
      setAdminTests([]);
      return;
    }

    if (forceRefresh) {
      resetFirestoreQuotaFlag();
    }

    const deletedSet = new Set(deletedTestTitlesRef.current);
    const mergedMap = new Map<string, AdminTestSummary>();

    periodicTests.forEach((p) => {
      const title = (p.title || '').trim();
      if (!title || deletedSet.has(title)) return;
      mergedMap.set(title, {
        id: p.id,
        title,
        date: p.date || '',
        isPublished: Boolean(p.isPublished),
        submittedCount: 0,
        createdAt: p.createdAt,
        hasSchedule: true,
        subjectMaxScores: normalizeSubjectMaxScores(p.subjectMaxScores),
        enabledSubjects: normalizeEnabledSubjects(p.enabledSubjects),
      });
    });

    availableTestTitles.forEach((rawTitle) => {
      const title = rawTitle.trim();
      if (!title || deletedSet.has(title) || mergedMap.has(title)) return;
      mergedMap.set(title, {
        id: `record-only-${title}`,
        title,
        date: '',
        isPublished: false,
        submittedCount: 0,
        hasSchedule: false,
        subjectMaxScores: normalizeSubjectMaxScores(undefined),
        enabledSubjects: normalizeEnabledSubjects(undefined),
      });
    });

    if (!isStaticDeployment() && adminToken) {
      try {
        const res = await fetch('/api/admin/tests', {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.tests)) {
            data.tests.forEach((item: AdminTestSummary) => {
              const title = (item?.title || '').trim();
              if (!title || deletedSet.has(title)) return;
              const existing = mergedMap.get(title);
              mergedMap.set(title, {
                id: item.id || existing?.id || `record-only-${title}`,
                title,
                date: item.date || existing?.date || '',
                isPublished: Boolean(existing ? existing.isPublished || item.isPublished : item.isPublished),
                submittedCount: Math.max(existing?.submittedCount || 0, Number(item.submittedCount) || 0),
                createdAt: item.createdAt || existing?.createdAt,
                hasSchedule: Boolean(item.hasSchedule ?? existing?.hasSchedule),
                subjectMaxScores: normalizeSubjectMaxScores(
                  item.subjectMaxScores ?? existing?.subjectMaxScores
                ),
                enabledSubjects: normalizeEnabledSubjects(
                  item.enabledSubjects ?? existing?.enabledSubjects
                ),
              });
            });
          }
        }
      } catch (e) {
        console.warn('Admin tests server fetch notice:', e);
      }
    }

    try {
      const titles = Array.from(mergedMap.keys());
      const cloudCounts = await fetchTestSubmissionCountsFromCloud(titles, forceRefresh);
      titles.forEach((title) => {
        const current = mergedMap.get(title);
        if (current) {
          mergedMap.set(title, {
            ...current,
            submittedCount: Math.max(current.submittedCount, cloudCounts[title] || 0),
          });
        }
      });
      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      }
    } catch (e) {
      console.warn('Admin Firestore count notice:', e);
    }

    const sorted = Array.from(mergedMap.values()).sort((a, b) =>
      (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99')
    );
    setAdminTests(sorted);
  };

  useEffect(() => {
    if (isAdmin && isStorageHydrated) {
      refreshAdminTests(false);
    }
  }, [isAdmin, isStorageHydrated, periodicTests.length, availableTestTitles.length]);

  // Admin-only: fetch rankings WITH attendance numbers on demand (never called on mount)
  const fetchAdminTopStudents = async (
    testTitle: string,
    forceRefresh = false
  ): Promise<AdminTestRankingsResult> => {
    if (!isAdmin) {
      throw new Error('管理者権限が必要です。');
    }
    const trimmedTitle = testTitle.trim();
    if (!trimmedTitle) {
      return { scoreRows: [], growthRows: [], totalParticipants: 0, growthParticipants: 0 };
    }

    if (forceRefresh) {
      resetFirestoreQuotaFlag();
    }

    let serverRecords: TestRecord[] = [];
    if (!isStaticDeployment() && adminToken) {
      try {
        const res = await fetch(
          `/api/admin/tests/records?testTitle=${encodeURIComponent(trimmedTitle)}`,
          {
            headers: { Authorization: `Bearer ${adminToken}` },
          }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.records)) {
            serverRecords = data.records;
          }
        }
      } catch (e) {
        console.warn('Admin test records server fetch notice:', e);
      }
    }

    let cloudRecords: TestRecord[] = [];
    try {
      cloudRecords = await fetchAdminTestRecordsFromCloud(trimmedTitle, forceRefresh);
      if (isFirestoreQuotaExceeded()) {
        setCloudSyncStatus('error');
        setCloudSyncError(QUOTA_LIMIT_MESSAGE);
      }
    } catch (e) {
      console.warn('Admin Firestore records fetch notice:', e);
    }

    const merged = mergeAdminTestRecords(serverRecords, cloudRecords, trimmedTitle);

    // Apply official admin subjectMaxScores so rates/averages match current schedule config
    const matchedSchedule = periodicTests.find((p) => p.title.trim() === trimmedTitle);
    const normalizedRecords = matchedSchedule
      ? merged.map((r) =>
          applyOfficialMaxScoresToRecord(r, matchedSchedule.subjectMaxScores, {
            clampScoresToMax: false,
            customSubjects,
          })
        )
      : merged;

    return buildAdminTestRankings(normalizedRecords, trimmedTitle, students);
  };

  // Editing functions for /admin & /edit (newly created tests default to isPublished: false)
  const addPeriodicTest = async (
    title: string,
    date: string,
    subjectMaxScores?: Record<string, number>,
    enabledSubjects?: string[]
  ) => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    deletedTestTitlesRef.current.delete(trimmedTitle);
    setDeletedTestTitles((prev) => {
      const next = prev.filter((t) => t !== trimmedTitle);
      setPersistentItem(STORAGE_KEYS.DELETED_TEST_TITLES, next);
      return next;
    });

    setActiveTestTitle(trimmedTitle);

    const existing = periodicTests.find((p) => p.title === trimmedTitle);
    const normalizedMaxScores = normalizeSubjectMaxScores(
      subjectMaxScores ?? existing?.subjectMaxScores
    );
    const normalizedEnabledSubjects = normalizeEnabledSubjects(
      enabledSubjects ?? existing?.enabledSubjects
    );
    const schedule: PeriodicTestSchedule = {
      id: existing ? existing.id : `periodic-${Date.now()}`,
      title: trimmedTitle,
      date: date || '',
      isPublished: existing ? Boolean(existing.isPublished) : false,
      createdAt: existing?.createdAt || new Date().toISOString(),
      subjectMaxScores: normalizedMaxScores,
      enabledSubjects: normalizedEnabledSubjects,
    };

    let nextSchedules: PeriodicTestSchedule[] = [];
    setPeriodicTests((prev) => {
      nextSchedules = [...prev.filter((p) => p.id !== schedule.id), schedule].sort((a, b) =>
        (a.date || '').localeCompare(b.date || '')
      );
      setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, nextSchedules);
      return nextSchedules;
    });

    try {
      await clearDeletedTestTombstone(trimmedTitle);
      await savePeriodicTestToCloud(schedule);
    } catch (e) {
      console.warn('Periodic test cloud save notice:', e);
    }

    if (!isStaticDeployment() && adminToken) {
      try {
        await fetch('/api/admin/tests', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify(schedule),
        });
      } catch (e) {
        console.warn('Periodic test server save notice:', e);
      }
    }
    await refreshAdminTests();
  };

  const updatePeriodicTest = async (
    testId: string,
    oldTitle: string,
    newTitle: string,
    newDate: string,
    subjectMaxScores?: Record<string, number>,
    enabledSubjects?: string[]
  ) => {
    const trimmedOld = oldTitle.trim();
    const trimmedNew = newTitle.trim();
    if (!trimmedNew) return;

    const existing = periodicTests.find(
      (p) => p.id === testId || (trimmedOld && p.title.trim() === trimmedOld)
    );
    const currentPublished = Boolean(existing?.isPublished);
    const resolvedId =
      testId && !testId.startsWith('record-only-')
        ? testId
        : existing?.id || `periodic-${Date.now()}`;
    const normalizedMaxScores = normalizeSubjectMaxScores(
      subjectMaxScores ?? existing?.subjectMaxScores
    );
    const normalizedEnabledSubjects = normalizeEnabledSubjects(
      enabledSubjects ?? existing?.enabledSubjects
    );

    const updatedSchedule: PeriodicTestSchedule = {
      id: resolvedId,
      title: trimmedNew,
      date: newDate || '',
      isPublished: currentPublished,
      createdAt: existing?.createdAt || new Date().toISOString(),
      subjectMaxScores: normalizedMaxScores,
      enabledSubjects: normalizedEnabledSubjects,
    };

    deletedTestTitlesRef.current.delete(trimmedNew);
    setDeletedTestTitles((prev) => prev.filter((t) => t !== trimmedNew));

    setPeriodicTests((prev) => {
      const next = [
        ...prev.filter(
          (p) => p.id !== resolvedId && p.title.trim() !== trimmedOld && p.title.trim() !== trimmedNew
        ),
        updatedSchedule,
      ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, next);
      return next;
    });

    setTestRecords((prev) => {
      let didUpdate = false;
      const next = prev.map((r) => {
        const titleMatch =
          (trimmedOld && r.testTitle.trim() === trimmedOld) || r.testTitle.trim() === trimmedNew;
        if (!titleMatch) return r;
        didUpdate = true;
        const renamed = {
          ...r,
          testTitle: trimmedNew,
          testDate: newDate || r.testDate,
        };
        return applyOfficialMaxScoresToRecord(renamed, normalizedMaxScores, {
          clampScoresToMax: false,
          customSubjects,
          touchUpdatedAt: true,
        });
      });
      if (didUpdate) {
        setPersistentItem(
          STORAGE_KEYS.TEST_RECORDS,
          next.filter((r) => r.studentNumber === currentStudentNum)
        );
      }
      return didUpdate ? next : prev;
    });

    if (trimmedOld && trimmedOld !== trimmedNew) {
      setLeaderboardTestTitles((prev) =>
        prev.map((t) => (t.trim() === trimmedOld ? trimmedNew : t))
      );
      if (activeTestTitle === trimmedOld) {
        setActiveTestTitle(trimmedNew);
      }
    }

    await clearDeletedTestTombstone(trimmedNew);
    await renamePeriodicTestInCloud(
      resolvedId,
      trimmedOld,
      trimmedNew,
      newDate,
      currentPublished,
      normalizedMaxScores,
      normalizedEnabledSubjects
    );

    if (!isStaticDeployment() && adminToken) {
      await fetch('/api/admin/tests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          id: resolvedId,
          title: trimmedNew,
          oldTitle: trimmedOld,
          date: newDate,
          isPublished: currentPublished,
          subjectMaxScores: normalizedMaxScores,
          enabledSubjects: normalizedEnabledSubjects,
        }),
      });
    }
    setStandingRefreshTick((t) => t + 1);
    await refreshAdminTests();
  };

  const togglePeriodicTestPublish = async (
    testId: string,
    title: string,
    isPublished: boolean,
    date = ''
  ) => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const existing = periodicTests.find(
      (p) => (testId && p.id === testId) || p.title.trim() === trimmedTitle
    );
    const resolvedId =
      existing?.id ||
      (testId && !testId.startsWith('record-only-') ? testId : `periodic-${Date.now()}`);
    const resolvedDate = date || existing?.date || '';
    const normalizedMaxScores = normalizeSubjectMaxScores(existing?.subjectMaxScores);
    const normalizedEnabledSubjects = normalizeEnabledSubjects(existing?.enabledSubjects);

    const updatedSchedule: PeriodicTestSchedule = {
      id: resolvedId,
      title: trimmedTitle,
      date: resolvedDate,
      isPublished: Boolean(isPublished),
      createdAt: existing?.createdAt || new Date().toISOString(),
      subjectMaxScores: normalizedMaxScores,
      enabledSubjects: normalizedEnabledSubjects,
    };

    setPeriodicTests((prev) => {
      const next = [
        ...prev.filter((p) => p.id !== resolvedId && p.title.trim() !== trimmedTitle),
        updatedSchedule,
      ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, next);
      return next;
    });

    await setPeriodicTestPublishedInCloud(resolvedId, trimmedTitle, Boolean(isPublished), resolvedDate);

    if (!isStaticDeployment() && adminToken) {
      await fetch('/api/admin/tests/publish', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          testId: resolvedId,
          title: trimmedTitle,
          date: resolvedDate,
          isPublished: Boolean(isPublished),
        }),
      });
    }

    setStandingRefreshTick((t) => t + 1);
    await refreshAdminTests();
  };

  const deletePeriodicTest = async (testId: string, testTitle?: string) => {
    const matchedSchedule = testId ? periodicTests.find((p) => p.id === testId) : undefined;
    const targetTitle = (testTitle || matchedSchedule?.title || '').trim();
    const targetId = (testId || matchedSchedule?.id || '').trim();

    if (targetTitle) {
      deletedTestTitlesRef.current.add(targetTitle);
      setDeletedTestTitles((prev) => {
        const next = Array.from(new Set([...prev, targetTitle]));
        setPersistentItem(STORAGE_KEYS.DELETED_TEST_TITLES, next);
        return next;
      });
    }

    let remainingPeriodic: PeriodicTestSchedule[] = [];
    setPeriodicTests((prev) => {
      remainingPeriodic = prev.filter((p) => {
        if (targetId && p.id === targetId) return false;
        if (targetTitle && p.title.trim() === targetTitle) return false;
        return true;
      });
      setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, remainingPeriodic);
      return remainingPeriodic;
    });

    if (targetTitle) {
      let remainingOwnRecords: TestRecord[] = [];
      setTestRecords((prev) => {
        const filtered = prev.filter((r) => r.testTitle.trim() !== targetTitle);
        remainingOwnRecords = filtered.filter((r) => r.studentNumber === currentStudentNum);
        setPersistentItem(STORAGE_KEYS.TEST_RECORDS, remainingOwnRecords);
        return filtered;
      });
      setLeaderboardTestTitles((prev) => prev.filter((t) => t.trim() !== targetTitle));

      if (activeTestTitle === targetTitle) {
        setCloudTopRankings([]);
        setCloudTopGrowthRankings([]);
        setServerStandingCounts({
          totalParticipants: 0,
          myRank: null,
          growthRank: null,
          serverTopRankings: [],
          serverTopGrowthRankings: [],
        });
      }
    }

    setCloudSyncStatus('syncing');
    let cloudError: Error | null = null;
    try {
      await cascadeDeleteTestFromCloud(targetTitle, targetId || undefined);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
    } catch (e: any) {
      cloudError = e instanceof Error ? e : new Error(String(e));
      setCloudSyncStatus('error');
      setCloudSyncError(cloudError.message || 'テストおよび関連成績データの削除に失敗しました');
    }

    if (!isStaticDeployment() && adminToken) {
      try {
        const params = new URLSearchParams();
        if (targetTitle) params.set('title', targetTitle);
        if (targetId) params.set('testId', targetId);
        await fetch(`/api/data/tests?${params.toString()}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch (e) {
        console.warn('Server test cascade delete notice:', e);
      }
    }

    await refreshAdminTests();

    if (cloudError) {
      throw cloudError;
    }
  };

  const updateQuiz = async (updated: WeeklyQuiz) => {
    setCloudSyncStatus('syncing');
    try {
      await saveQuizToCloud(updated);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
      hasSyncedCloudQuizzesRef.current = true;

      setQuizzes((prev) => {
        const next = prev.map((q) => (q.id === updated.id ? updated : q));
        setPersistentItem(STORAGE_KEYS.QUIZZES, next);
        return next;
      });
    } catch (e: any) {
      const msg = e?.message || '小テストのクラウド保存に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  const addQuiz = async (newQuiz: WeeklyQuiz) => {
    setCloudSyncStatus('syncing');
    try {
      await saveQuizToCloud(newQuiz);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
      hasSyncedCloudQuizzesRef.current = true;

      setQuizzes((prev) => {
        const next = [...prev.filter((q) => q.id !== newQuiz.id), newQuiz];
        setPersistentItem(STORAGE_KEYS.QUIZZES, next);
        return next;
      });
    } catch (e: any) {
      const msg = e?.message || '新規小テストのクラウド保存に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  const deleteQuiz = async (quizId: string) => {
    setCloudSyncStatus('syncing');
    try {
      await deleteQuizFromCloud(quizId);
      setCloudSyncStatus('connected');
      setCloudSyncError(null);
      hasSyncedCloudQuizzesRef.current = true;

      setQuizzes((prev) => {
        const next = prev.filter((q) => q.id !== quizId);
        setPersistentItem(STORAGE_KEYS.QUIZZES, next);
        return next;
      });
    } catch (e: any) {
      const msg = e?.message || '小テストのクラウド削除に失敗しました';
      setCloudSyncStatus('error');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  };

  const updateQuizQuestion = async (quizId: string, qIndex: number, question: QuizQuestion) => {
    const target = quizzes.find((q) => q.id === quizId);
    if (!target) return;
    const updatedQuestions = [...target.questions];
    updatedQuestions[qIndex] = question;
    await updateQuiz({ ...target, questions: updatedQuestions });
  };

  const addQuizQuestion = async (quizId: string, question: QuizQuestion) => {
    const target = quizzes.find((q) => q.id === quizId);
    if (!target) return;
    await updateQuiz({ ...target, questions: [...target.questions, question] });
  };

  const deleteQuizQuestion = async (quizId: string, questionId: string) => {
    const target = quizzes.find((q) => q.id === quizId);
    if (!target) return;
    await updateQuiz({
      ...target,
      questions: target.questions.filter((item) => item.id !== questionId),
    });
  };

  // Sync With Server Manual Trigger
  const syncWithServer = async () => {
    if (isStaticDeployment()) return;
    try {
      const res = await fetch('/api/data');
      if (res.ok) {
        const serverData = await res.json();
        if (Array.isArray(serverData.materials)) {
          setMaterials((prev) => {
            const map = new Map<string, StudyMaterial>();
            prev.forEach((m) => map.set(m.id, m));
            serverData.materials.forEach((m: StudyMaterial) => map.set(m.id, m));
            const merged = Array.from(map.values());
            setPersistentItem(STORAGE_KEYS.MATERIALS, merged);
            return merged;
          });
        }
        if (Array.isArray(serverData.posts)) {
          setPosts((prev) => {
            const map = new Map<string, ForumPost>();
            prev.forEach((p) => { if (p?.id) map.set(p.id, p); });
            serverData.posts.forEach((p: ForumPost) => {
              if (p?.id) {
                const mergedPost = mergeForumPost(map.get(p.id), p);
                map.set(p.id, mergedPost);
                savePostToCloud(mergedPost).catch(() => {});
              }
            });
            const merged = Array.from(map.values()).sort(
              (a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0)
            );
            setPersistentItem(STORAGE_KEYS.POSTS, merged);
            return merged;
          });
        }
      }
    } catch (e) {
      console.warn('Manual sync notice:', e);
    }
  };

  // Export full JSON backup file (protects user data indefinitely)
  const exportBackupJson = () => {
    const backupData = {
      version: '1-8-site-backup-v3',
      exportedAt: new Date().toISOString(),
      materials,
      studentPredictions,
      periodicTests,
      quizzes,
      testRecords,
      posts,
      customSubjects,
      quizSubmissions,
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ichihachi_materials_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Import and restore from backup JSON file
  const importBackupJson = async (file: File): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        return { success: false, count: 0, error: 'バックアップファイルの形式が無効です。' };
      }

      let count = 0;
      if (Array.isArray(parsed.materials)) {
        setMaterials((prev) => {
          const map = new Map<string, StudyMaterial>();
          prev.forEach((m) => map.set(m.id, m));
          parsed.materials.forEach((m: StudyMaterial) => {
            if (m && m.id) {
              map.set(m.id, m);
              saveMaterialToCloud(m).catch(() => {});
              count += 1;
            }
          });
          const merged = Array.from(map.values());
          setPersistentItem(STORAGE_KEYS.MATERIALS, merged);
          return merged;
        });
      }

      if (Array.isArray(parsed.posts)) {
        setPosts((prev) => {
          const map = new Map<string, ForumPost>();
          prev.forEach((p) => { if (p?.id) map.set(p.id, p); });
          parsed.posts.forEach((p: ForumPost) => {
            if (p && p.id && p.title) {
              const mergedPost = mergeForumPost(map.get(p.id), p);
              map.set(p.id, mergedPost);
              savePostToCloud(mergedPost).catch(() => {});
              count += 1;
            }
          });
          const merged = Array.from(map.values()).sort(
            (a, b) => (b.createdAtMs || Date.parse(b.createdAt) || 0) - (a.createdAtMs || Date.parse(a.createdAt) || 0)
          );
          setPersistentItem(STORAGE_KEYS.POSTS, merged);
          return merged;
        });
      }

      if (Array.isArray(parsed.studentPredictions)) {
        setStudentPredictions((prev) => {
          const map = new Map<string, StudentPrediction>();
          prev.forEach((p) => { if (p?.id) map.set(p.id, p); });
          parsed.studentPredictions.forEach((p: StudentPrediction) => {
            if (p && p.id) {
              map.set(p.id, p);
              saveStudentPredictionToCloud(p).catch(() => {});
              count += 1;
            }
          });
          const merged = Array.from(map.values());
          setPersistentItem('classhub_student_predictions', merged);
          return merged;
        });
      }

      if (Array.isArray(parsed.periodicTests)) {
        setPeriodicTests((prev) => {
          const map = new Map<string, PeriodicTestSchedule>();
          prev.forEach((p) => { if (p?.id) map.set(p.id, p); });
          parsed.periodicTests.forEach((p: PeriodicTestSchedule) => {
            if (p && p.id && p.title) {
              const normalizedSchedule: PeriodicTestSchedule = {
                ...p,
                subjectMaxScores: normalizeSubjectMaxScores(p.subjectMaxScores),
                enabledSubjects: normalizeEnabledSubjects(p.enabledSubjects),
              };
              map.set(p.id, normalizedSchedule);
              savePeriodicTestToCloud(normalizedSchedule).catch(() => {});
            }
          });
          const merged = Array.from(map.values()).sort((a, b) =>
            (a.date || '').localeCompare(b.date || '')
          );
          setPersistentItem(STORAGE_KEYS.PERIODIC_TESTS, merged);
          return merged;
        });
      }

      if (Array.isArray(parsed.quizzes) && parsed.quizzes.length > 0) {
        setQuizzes(parsed.quizzes);
        setPersistentItem(STORAGE_KEYS.QUIZZES, parsed.quizzes);
        parsed.quizzes.forEach((q: WeeklyQuiz) => {
          if (q?.id) saveQuizToCloud(q).catch(() => {});
        });
      }

      // Sync to server storage if backend exists (admin-authenticated)
      if (!isStaticDeployment() && adminToken) {
        try {
          await fetch('/api/data/restore', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify(parsed),
          });
        } catch (e) {
          console.warn('Server restore notice:', e);
        }
      }

      return { success: true, count };
    } catch (err: any) {
      return { success: false, count: 0, error: err.message || '復元処理に失敗しました。' };
    }
  };

  return (
    <AppContext.Provider
      value={{
        students,
        currentStudent,
        currentStudentNum,
        isLoggedIn,
        isAdmin,
        login,
        loginAdmin,
        setupAdmin,
        fetchAdminStatus,
        logout,
        updateNickname,
        updatePassword,
        switchStudentDemo,
        customSubjects,
        allSubjects,
        addCustomSubject,
        deleteCustomSubject,
        testRecords,
        myAllRecords,
        periodicTests,
        availableTestTitles,
        activeTestTitle,
        setActiveTestTitle,
        isActiveTestPublished,
        adminTests,
        refreshAdminTests,
        fetchAdminTopStudents,
        saveMyScore,
        addPeriodicTest,
        updatePeriodicTest,
        togglePeriodicTestPublish,
        deletePeriodicTest,
        anonymousRankings,
        anonymousGrowthRankings,
        topScoreSummary,
        personalStanding,
        scoreDistribution,
        registerGrowthForRanking,
        compareSelection,
        openComparePage,
        quizzes,
        quizSubmissions,
        submitQuiz,
        getQuizAnonymousRankings,
        getMyQuizStanding,
        updateQuiz,
        addQuiz,
        deleteQuiz,
        updateQuizQuestion,
        addQuizQuestion,
        deleteQuizQuestion,
        materials,
        addMaterial,
        incrementMaterialDownload,
        updateMaterial,
        deleteMaterial,
        studentPredictions,
        addStudentPrediction,
        deleteStudentPrediction,
        posts,
        addPost,
        deletePost,
        addComment,
        toggleReaction,
        currentTab,
        setCurrentTab,
        editSectionHint,
        setEditSectionHint,
        isStorageHydrated,
        syncWithServer,
        exportBackupJson,
        importBackupJson,
        cloudSyncStatus,
        cloudSyncError,
        retryCloudSync,
        refreshScoresData,
        refreshQuizzesData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
