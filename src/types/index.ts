export type SubjectKey =
  | 'japanese'
  | 'math'
  | 'english'
  | 'geography'
  | 'history'
  | 'biology'
  | 'chemistry'
  | 'physics'
  | 'home'
  | 'kimiron'
  | 'other';

export interface Student {
  attendanceNumber: number; // 1 to 40 (students), 101 to 102 (teachers), 999 (admin)
  nickname: string;
  avatarColor: string;
  role?: 'student' | 'teacher' | 'admin';
  email?: string;
  hasCustomPassword?: boolean;
  password?: string;
}

export interface AdminTestSummary {
  id: string;
  title: string;
  date: string;
  isPublished: boolean;
  submittedCount: number;
  subjectMaxScores?: Record<string, number>;
  enabledSubjects?: string[];
  createdAt?: string;
  hasSchedule?: boolean;
}

export interface SubjectScores {
  japanese?: number;
  math?: number;
  english?: number;
  geography?: number;
  history?: number;
  biology?: number;
  chemistry?: number;
  physics?: number;
  home?: number;
  kimiron?: number;
  other?: number;
  [key: string]: number | undefined;
}

export interface SubjectScoreDetail {
  subjectKey: string;
  subject: string;
  score: number;
  maxScore: number;
}

export interface GrowthRegistration {
  baseTestId: string;
  baseTestTitle: string;
  targetTestId: string;
  targetTestTitle: string;
  growthRate: number;
  registeredAt: string;
}

export interface TestRecord {
  id: string;
  testTitle: string;
  testDate: string;
  studentNumber: number;
  scores: SubjectScores;
  maxScores?: SubjectScores;
  subjectDetails?: SubjectScoreDetail[];
  subjectCount?: number;
  averageScore?: number;
  totalScore: number;
  totalMaxScore?: number;
  updatedAt?: string;
  registeredGrowth?: GrowthRegistration;
}

export interface AnonymousRankItem {
  rank: number;
  score: number;
  maxScore?: number;
  scoreRate?: number;
  subjectCount?: number;
  averageScore?: number;
  isCurrentUser?: boolean; // Only used locally in user's highlight if configured, but public array contains NO student id
}

export interface AnonymousGrowthItem {
  rank: number;
  rateDelta: number; // percentage-point change e.g. +12.5
  delta?: number; // legacy optional field, never displayed
  hasDifferentMax?: boolean;
}

export interface DistributionBin {
  range: string;
  min: number;
  max: number;
  count: number;
  percentage: number;
  containsUserScore?: boolean;
}

export type ScoreDistributionBin = DistributionBin;

export interface TopScoreSummary {
  topCount: number;
  topLimit: number;
  topAverageScore: number;
  topAverageRate: number;
  topMaxScore: number;
  topMaxTotal: number;
  topMaxRate: number;
  topCutoffScore: number;
  topCutoffTotal: number;
  topCutoffRate: number;
}

export interface PersonalStanding {
  studentNumber: number;
  totalScore: number;
  totalMaxScore?: number;
  scoreRate?: number;
  subjectCount?: number;
  averageScore?: number;
  rank: number;
  totalParticipants: number;
  classAverage?: number;
  classAverageRate?: number;
  classMax?: number;
  classMaxTotal?: number;
  growthRateDelta?: number;
  growthRank?: number;
  baselineTestTitle?: string;
  hasRegisteredGrowth?: boolean;
  hasDifferentMax?: boolean;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AiTrendAnalysis {
  subject: string;
  unit: string;
  keywords: string[];
  trends: string[];
}

export interface AiPredictedQuestion {
  id: number;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface AiAnalysisResult {
  analysis: AiTrendAnalysis;
  predicted_questions: AiPredictedQuestion[];
}

export interface WeeklyQuiz {
  id: string;
  title: string;
  category: 'english' | 'mizoblue' | 'ai_predicted' | (string & {});
  weekLabel: string;
  description: string;
  durationMinutes: number;
  questions: QuizQuestion[];
  createdAuthor?: string;
  aiAnalysisSummary?: AiTrendAnalysis;
}

export interface QuizResult {
  id: string;
  quizId: string;
  quizTitle?: string;
  category?: string;
  studentNumber: number;
  score: number;
  bestScore?: number;
  maxScore: number;
  attemptCount?: number;
  answers: number[];
  completedAt: string;
}

export interface PeriodicTestSchedule {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  isPublished?: boolean;
  subjectMaxScores?: Record<string, number>;
  enabledSubjects?: string[];
  createdAt?: string;
}

export type AppTab =
  | 'portal'
  | 'home'
  | 'scores'
  | 'tests'
  | 'compare'
  | 'quiz'
  | 'ai_analyzer'
  | 'periodic_predicted'
  | 'materials'
  | 'forum'
  | 'mypage'
  | 'edit'
  | 'admin';

export type MaterialSubject = 'all' | string;

export interface MaterialDocumentSection {
  title: string;
  content: string;
  keyPoints?: string[];
  formula?: string;
}

export interface StudyMaterial {
  id: string;
  title: string;
  subject: MaterialSubject;
  description: string;
  fileType: 'pdf' | 'image' | 'summary';
  fileSize: string;
  authorNickname: string;
  authorStudentNumber?: number;
  createdAt: string;
  createdAtMs?: number;
  downloadCount: number;
  contentPreview?: string;
  imageUrl?: string;
  pdfUrl?: string;
  isChunked?: boolean;
  totalChunks?: number;
  chunkedField?: 'imageUrl' | 'pdfUrl';
  mimeType?: string;
  documentSections?: MaterialDocumentSection[];
}

export type StudentPrediction = StudyMaterial;

export interface ForumComment {
  id: string;
  authorNickname: string;
  studentNumber: number;
  content: string;
  createdAt: string;
}

export interface ForumPost {
  id: string;
  studentNumber: number;
  authorNickname: string;
  subjectTag: string;
  title: string;
  content: string;
  createdAt: string;
  createdAtMs?: number;
  reactions: {
    like: number;
    heart: number;
    lightbulb: number;
  };
  comments: ForumComment[];
}

export interface DriveFolder {
  name: string;
  url: string;
}

export interface DriveMaterial {
  id: string;
  title: string;
  fileName: string;
  subject: string;
  mimeType: string;
  sizeMB: number | string | null;
  updatedAt: string;
  previewUrl: string;
  viewUrl: string;
}

export interface DriveMaterialsResponse {
  rootFolderUrl: string;
  folders: DriveFolder[];
  materials: DriveMaterial[];
}

