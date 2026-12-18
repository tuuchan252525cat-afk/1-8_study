import { SubjectScoreDetail, SubjectScores, TestRecord } from '../types';

export interface SubjectOption {
  key: string;
  label: string;
  shortLabel: string;
  isCustom?: boolean;
}

export const DEFAULT_SUBJECTS: SubjectOption[] = [
  { key: 'japanese', label: '国語', shortLabel: '国' },
  { key: 'math', label: '数学', shortLabel: '数' },
  { key: 'english', label: '英語', shortLabel: '英' },
  { key: 'geography', label: '地理', shortLabel: '地' },
  { key: 'history', label: '歴史', shortLabel: '歴' },
  { key: 'biology', label: '生物', shortLabel: '生' },
  { key: 'chemistry', label: '化学', shortLabel: '化' },
  { key: 'physics', label: '物理', shortLabel: '物' },
  { key: 'home', label: '家庭', shortLabel: '家' },
  { key: 'kimiron', label: 'きみろん', shortLabel: 'き' },
  { key: 'other', label: 'その他', shortLabel: '他' },
];

export const ALL_SUBJECTS = DEFAULT_SUBJECTS;

export const SUBJECT_MAP: Record<string, string> = {
  japanese: '国語',
  math: '数学',
  english: '英語',
  geography: '地理',
  history: '歴史',
  biology: '生物',
  chemistry: '化学',
  physics: '物理',
  home: '家庭',
  kimiron: 'きみろん',
  other: 'その他',
};

export const STANDARD_LABEL_TO_KEY: Record<string, string> = Object.fromEntries(
  DEFAULT_SUBJECTS.map((s) => [s.label, s.key])
);

export const DEFAULT_SUBJECT_MAX_SCORE = 100;

export const DEFAULT_ENABLED_SUBJECT_LABELS: string[] = DEFAULT_SUBJECTS.map((s) => s.label);
export const FIVE_MAIN_SUBJECT_LABELS: string[] = ['国語', '数学', '英語', '地理', '歴史'];

export interface SubjectBadgeStyle {
  code: string;
  shortName: string;
  badgeClass: string;
}

const SUBJECT_BADGE_MAP: Record<string, SubjectBadgeStyle> = {
  japanese: {
    code: 'JPN',
    shortName: '国語',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  math: {
    code: 'MATH',
    shortName: '数学',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  english: {
    code: 'ENG',
    shortName: '英語',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  geography: {
    code: 'GEO',
    shortName: '地理',
    badgeClass: 'bg-lime-50 text-lime-800 border-lime-200',
  },
  history: {
    code: 'HIS',
    shortName: '歴史',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  biology: {
    code: 'BIO',
    shortName: '生物',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  chemistry: {
    code: 'CHEM',
    shortName: '化学',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  physics: {
    code: 'PHYS',
    shortName: '物理',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  home: {
    code: 'HOME',
    shortName: '家庭',
    badgeClass: 'bg-pink-50 text-pink-800 border-pink-200',
  },
  kimiron: {
    code: 'KIMI',
    shortName: 'きみろん',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  other: {
    code: 'ETC',
    shortName: 'その他',
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
  },
};

export function getSubjectBadgeStyle(subjectKey: string): SubjectBadgeStyle {
  return (
    SUBJECT_BADGE_MAP[subjectKey] || {
      code: 'SUBJ',
      shortName: SUBJECT_MAP[subjectKey] || subjectKey || '教科',
      badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
    }
  );
}

export function normalizeEnabledSubjects(raw?: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_ENABLED_SUBJECT_LABELS];
  }
  const selectedLabels = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (SUBJECT_MAP[trimmed]) {
      selectedLabels.add(SUBJECT_MAP[trimmed]);
    } else if (STANDARD_LABEL_TO_KEY[trimmed]) {
      selectedLabels.add(trimmed);
    }
  }
  const ordered = DEFAULT_SUBJECTS.filter((s) => selectedLabels.has(s.label)).map((s) => s.label);
  return ordered.length > 0 ? ordered : [...DEFAULT_ENABLED_SUBJECT_LABELS];
}

export function getEnabledSubjectOptions(enabledSubjects?: unknown): SubjectOption[] {
  const allowed = new Set(normalizeEnabledSubjects(enabledSubjects));
  return DEFAULT_SUBJECTS.filter((s) => allowed.has(s.label));
}

export const FIXED_SUBJECT_MAX_SCORES: Record<string, number> = {};

export function getFixedMaxScore(key: string): number | undefined {
  return FIXED_SUBJECT_MAX_SCORES[key];
}

export function getDefaultMaxScore(key: string): number {
  return FIXED_SUBJECT_MAX_SCORES[key] ?? DEFAULT_SUBJECT_MAX_SCORE;
}

export function getSubjectLabel(key: string, customSubjects: SubjectOption[] = []): string {
  if (SUBJECT_MAP[key]) return SUBJECT_MAP[key];
  const found = customSubjects.find((s) => s.key === key);
  if (found) return found.label;
  return key || 'その他';
}

export function createSubjectOption(name: string): SubjectOption {
  const trimmed = name.trim();
  const shortLabel = trimmed.slice(0, 1) || '新';
  const slugKey = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    key: slugKey,
    label: trimmed,
    shortLabel,
    isCustom: true,
  };
}

export function createDefaultSubjectMaxScores(): Record<string, number> {
  const map: Record<string, number> = {};
  DEFAULT_SUBJECTS.forEach((s) => {
    map[s.label] = DEFAULT_SUBJECT_MAX_SCORE;
  });
  return map;
}

export function normalizeSubjectMaxScores(
  raw?: Record<string, unknown> | null
): Record<string, number> {
  const normalized = createDefaultSubjectMaxScores();
  if (!raw || typeof raw !== 'object') {
    return normalized;
  }

  for (const subj of DEFAULT_SUBJECTS) {
    const candidate = raw[subj.label] ?? raw[subj.key];
    const parsed = Math.floor(Number(candidate));
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 10000) {
      normalized[subj.label] = parsed;
    }
  }

  return normalized;
}

export function isStandardSubject(subjectKey: string, subjectLabel?: string): boolean {
  if (Boolean(SUBJECT_MAP[subjectKey])) return true;
  if (subjectLabel && Boolean(STANDARD_LABEL_TO_KEY[subjectLabel])) return true;
  return false;
}

export function getOfficialSubjectMaxScore(
  subjectMaxScores: Record<string, number | undefined> | undefined,
  subjectKey: string,
  subjectLabel?: string,
  customFallbackMax?: number
): number {
  const resolvedLabel = SUBJECT_MAP[subjectKey] || subjectLabel || subjectKey;
  const resolvedKey = STANDARD_LABEL_TO_KEY[resolvedLabel] || subjectKey;

  if (subjectMaxScores && typeof subjectMaxScores === 'object') {
    const rawVal =
      subjectMaxScores[resolvedLabel] ??
      subjectMaxScores[resolvedKey] ??
      subjectMaxScores[subjectKey];
    const parsed = Math.floor(Number(rawVal));
    if (Number.isFinite(parsed) && parsed >= 1) {
      return parsed;
    }
  }

  if (isStandardSubject(subjectKey, subjectLabel)) {
    return DEFAULT_SUBJECT_MAX_SCORE;
  }

  const parsedCustom = Math.floor(Number(customFallbackMax));
  if (Number.isFinite(parsedCustom) && parsedCustom >= 1) {
    return parsedCustom;
  }
  return DEFAULT_SUBJECT_MAX_SCORE;
}

export function applyOfficialMaxScoresToRecord<T extends TestRecord>(
  record: T,
  subjectMaxScores: Record<string, number | undefined> | undefined,
  options?: {
    clampScoresToMax?: boolean;
    customSubjects?: SubjectOption[];
    touchUpdatedAt?: boolean;
  }
): T {
  const clampScoresToMax = options?.clampScoresToMax ?? false;
  const customSubjects = options?.customSubjects ?? [];

  const nextScores: SubjectScores = {};
  const nextMaxScores: SubjectScores = {};
  const nextDetails: SubjectScoreDetail[] = [];

  if (record.scores && typeof record.scores === 'object') {
    Object.entries(record.scores).forEach(([key, rawScore]) => {
      if (rawScore === undefined || rawScore === null) return;
      const existingDetail = record.subjectDetails?.find(
        (d) => d.subjectKey === key || d.subject === getSubjectLabel(key, customSubjects)
      );
      const label = existingDetail?.subject || getSubjectLabel(key, customSubjects);
      const fallbackCustomMax = record.maxScores?.[key] ?? existingDetail?.maxScore;
      const officialMax = getOfficialSubjectMaxScore(
        subjectMaxScores,
        key,
        label,
        fallbackCustomMax
      );
      const numericScore = Math.max(0, Math.floor(Number(rawScore) || 0));
      const finalScore = clampScoresToMax ? Math.min(officialMax, numericScore) : numericScore;

      nextScores[key] = finalScore;
      nextMaxScores[key] = officialMax;
      nextDetails.push({
        subjectKey: key,
        subject: label,
        score: finalScore,
        maxScore: officialMax,
      });
    });
  }

  if (nextDetails.length === 0) {
    return record;
  }

  const totalScore = nextDetails.reduce((acc, d) => acc + d.score, 0);
  const totalMaxScore = Math.max(
    1,
    nextDetails.reduce((acc, d) => acc + d.maxScore, 0)
  );
  const subjectCount = Math.max(1, nextDetails.length);
  const avgVal = Math.round((totalScore / subjectCount) * 10) / 10;
  const averageScore = Object.is(avgVal, -0) ? 0 : avgVal;

  return {
    ...record,
    scores: nextScores,
    maxScores: nextMaxScores,
    subjectDetails: nextDetails,
    subjectCount,
    averageScore,
    totalScore,
    totalMaxScore,
    ...(options?.touchUpdatedAt ? { updatedAt: new Date().toISOString() } : {}),
  };
}
