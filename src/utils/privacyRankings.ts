/**
 * Privacy-preserving ranking and distribution calculations for ClassHub.
 * CRITICAL RULE: Public ranking functions MUST NEVER expose student numbers,
 * real names, or nicknames, and public periodic test rankings MUST only
 * include top scorers within PUBLIC_TOP_LIMIT.
 */

export const PUBLIC_TOP_LIMIT = 5;

export interface ScoreItem {
  studentNumber: number;
  score: number;
  maxScore?: number;
}

export interface AnonymousRankEntry {
  rank: number;
  score: number;
  maxScore?: number;
  scoreRate?: number;
  subjectCount?: number;
  averageScore?: number;
}

export interface AnonymousGrowthEntry {
  rank: number;
  rateDelta: number;
  delta?: number;
  hasDifferentMax?: boolean;
}

export interface TopScoreSummaryResult {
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

export interface ScoreDistributionBin {
  range: string;
  min: number;
  max: number;
  count: number;
  percentage: number;
}

function getEffectiveRatio(item: ScoreItem): number {
  if (item.maxScore && item.maxScore > 0) {
    return item.score / item.maxScore;
  }
  return item.score;
}

function hasMultipleMaxScores(items: ScoreItem[]): boolean {
  const maxSet = new Set<number>();
  for (const item of items) {
    if (item.maxScore && item.maxScore > 0) {
      maxSet.add(item.maxScore);
    }
  }
  return maxSet.size > 1;
}

export function calcRatePercent(score: number, maxScore?: number): number | undefined {
  if (!maxScore || maxScore <= 0) return undefined;
  return Math.round((score / maxScore) * 1000) / 10;
}

export interface RecordLike {
  id?: string;
  testTitle?: string;
  testDate?: string;
  totalScore: number;
  totalMaxScore?: number;
  subjectCount?: number;
  averageScore?: number;
  subjectDetails?: Array<{ subjectKey?: string; subject?: string; score?: number; maxScore?: number }>;
  scores?: Record<string, number | undefined>;
  maxScores?: Record<string, number | undefined>;
}

export function resolveRecordMaxScore(record: RecordLike): number {
  if (typeof record.totalMaxScore === 'number' && record.totalMaxScore > 0) {
    return record.totalMaxScore;
  }
  if (Array.isArray(record.subjectDetails) && record.subjectDetails.length > 0) {
    const sum = record.subjectDetails.reduce((acc, d) => acc + (Number(d?.maxScore) || 100), 0);
    if (sum > 0) return sum;
  }
  if (record.scores && typeof record.scores === 'object') {
    const keys = Object.keys(record.scores).filter(
      (k) => record.scores![k] !== undefined && record.scores![k] !== null
    );
    if (keys.length > 0) {
      return keys.reduce((acc, k) => acc + (Number(record.maxScores?.[k] ?? 100) || 100), 0);
    }
  }
  return 500;
}

export function getRecordSubjectCount(record: RecordLike): number {
  if (typeof record.subjectCount === 'number' && record.subjectCount >= 1) {
    return Math.floor(record.subjectCount);
  }
  if (Array.isArray(record.subjectDetails) && record.subjectDetails.length > 0) {
    return record.subjectDetails.length;
  }
  if (record.scores && typeof record.scores === 'object') {
    const count = Object.keys(record.scores).filter(
      (k) => record.scores![k] !== undefined && record.scores![k] !== null
    ).length;
    if (count >= 1) return count;
  }
  const fallbackMax = resolveRecordMaxScore(record);
  return Math.max(1, Math.round(fallbackMax / 100));
}

export function calcSubjectAverage(totalScore: number, subjectCount: number): number {
  const safeCount = Math.max(1, subjectCount);
  const val = Math.round((totalScore / safeCount) * 10) / 10;
  return Object.is(val, -0) ? 0 : val;
}

export function getRecordSubjectAverage(record: RecordLike): number {
  if (typeof record.averageScore === 'number' && Number.isFinite(record.averageScore)) {
    return Math.round(record.averageScore * 10) / 10;
  }
  const count = getRecordSubjectCount(record);
  return calcSubjectAverage(record.totalScore, count);
}

export function formatSignedRate(rate: number): string {
  const rounded = Math.round(rate * 10) / 10;
  const safe = Object.is(rounded, -0) || Math.abs(rounded) < 0.05 ? 0 : rounded;
  const fixed = safe.toFixed(1);
  return safe > 0 ? `+${fixed}%` : `${fixed}%`;
}

/**
 * Finds the baseline test record with the lowest all-subject average score across
 * all records for a single student. Ties break by lowest total score rate, then oldest date.
 */
export function findLowestAverageBaselineRecord<T extends RecordLike>(records: T[]): T | null {
  if (!records || records.length === 0) return null;

  let best = records[0];
  let bestAvg = best.totalScore / Math.max(1, getRecordSubjectCount(best));
  let bestRate = (best.totalScore / Math.max(1, resolveRecordMaxScore(best))) * 100;
  let bestDate = best.testDate || '';

  for (let i = 1; i < records.length; i++) {
    const curr = records[i];
    const currAvg = curr.totalScore / Math.max(1, getRecordSubjectCount(curr));
    const currRate = (curr.totalScore / Math.max(1, resolveRecordMaxScore(curr))) * 100;
    const currDate = curr.testDate || '';

    if (currAvg < bestAvg - 1e-9) {
      best = curr;
      bestAvg = currAvg;
      bestRate = currRate;
      bestDate = currDate;
    } else if (Math.abs(currAvg - bestAvg) <= 1e-9) {
      if (currRate < bestRate - 1e-9) {
        best = curr;
        bestAvg = currAvg;
        bestRate = currRate;
        bestDate = currDate;
      } else if (Math.abs(currRate - bestRate) <= 1e-9 && currDate < bestDate) {
        best = curr;
        bestAvg = currAvg;
        bestRate = currRate;
        bestDate = currDate;
      }
    }
  }

  return best;
}

/**
 * Calculates total score-rate growth (percentage points) compared against the student's
 * lowest all-subject average test record. Returns 0.0 when only 1 record exists or when
 * the target record is itself the lowest-average baseline.
 */
export function calculateLowestAverageRateDelta<T extends RecordLike>(
  targetRecord: T,
  allStudentRecords: T[]
): { rateDelta: number; baselineTestTitle: string | null } {
  if (!allStudentRecords || allStudentRecords.length <= 1) {
    return {
      rateDelta: 0,
      baselineTestTitle: targetRecord?.testTitle || null,
    };
  }

  const baseline = findLowestAverageBaselineRecord(allStudentRecords);
  if (!baseline) {
    return { rateDelta: 0, baselineTestTitle: null };
  }

  const isSameRecord =
    baseline === targetRecord ||
    (Boolean(baseline.id) && Boolean(targetRecord.id) && baseline.id === targetRecord.id) ||
    (Boolean(baseline.testTitle) &&
      Boolean(targetRecord.testTitle) &&
      baseline.testTitle === targetRecord.testTitle);

  if (isSameRecord) {
    return {
      rateDelta: 0,
      baselineTestTitle: baseline.testTitle || null,
    };
  }

  const currMax = Math.max(1, resolveRecordMaxScore(targetRecord));
  const baseMax = Math.max(1, resolveRecordMaxScore(baseline));
  const currRate = (targetRecord.totalScore / currMax) * 100;
  const baseRate = (baseline.totalScore / baseMax) * 100;
  const rounded = Math.round((currRate - baseRate) * 10) / 10;

  return {
    rateDelta: Object.is(rounded, -0) || Math.abs(rounded) < 0.05 ? 0 : rounded,
    baselineTestTitle: baseline.testTitle || null,
  };
}

/**
 * Returns all other test records belonging to the student excluding `targetRecord`.
 */
export function getComparableBaselineRecords<T extends RecordLike>(
  targetRecord: T | null | undefined,
  allStudentRecords: T[]
): T[] {
  if (!targetRecord || !allStudentRecords || allStudentRecords.length === 0) return [];
  return allStudentRecords.filter((rec) => {
    if (rec === targetRecord) return false;
    if (rec.id && targetRecord.id && rec.id === targetRecord.id) return false;
    if (rec.testTitle && targetRecord.testTitle && rec.testTitle === targetRecord.testTitle) {
      return false;
    }
    return true;
  });
}

/**
 * Picks the default comparison baseline among a student's OTHER test records
 * (lowest all-subject average score among comparable tests, or null if none exist).
 */
export function getDefaultComparableBaselineRecord<T extends RecordLike>(
  targetRecord: T | null | undefined,
  allStudentRecords: T[]
): T | null {
  const others = getComparableBaselineRecords(targetRecord, allStudentRecords);
  if (others.length === 0) return null;
  return findLowestAverageBaselineRecord(others);
}

/**
 * Calculates total score-rate delta (targetRate% - baselineRate%) against an explicit baseline record.
 * Returns null if baselineRecord is missing.
 */
export function calculateRateDeltaAgainstBaseline<T extends RecordLike>(
  targetRecord: T | null | undefined,
  baselineRecord: T | null | undefined
): number | null {
  if (!targetRecord || !baselineRecord) return null;
  const currMax = Math.max(1, resolveRecordMaxScore(targetRecord));
  const baseMax = Math.max(1, resolveRecordMaxScore(baselineRecord));
  const currRate = (targetRecord.totalScore / currMax) * 100;
  const baseRate = (baselineRecord.totalScore / baseMax) * 100;
  const rounded = Math.round((currRate - baseRate) * 10) / 10;
  return Object.is(rounded, -0) || Math.abs(rounded) < 0.05 ? 0 : rounded;
}

export interface SubjectRateComparisonRow {
  subjectKey: string;
  subjectLabel: string;
  hasBase: boolean;
  hasTarget: boolean;
  baseScore: number | null;
  baseMaxScore: number | null;
  baseRate: number | null;
  targetScore: number | null;
  targetMaxScore: number | null;
  targetRate: number | null;
  rateDiff: number | null;
}

const DEFAULT_SUBJECT_LABEL_MAP: Record<string, string> = {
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

const DEFAULT_ORDERED_SUBJECT_KEYS = Object.keys(DEFAULT_SUBJECT_LABEL_MAP);

function extractSubjectScoreMap(
  record: RecordLike | null | undefined,
  labelLookup: Map<string, string>
): Map<string, { label: string; score: number; maxScore: number }> {
  const map = new Map<string, { label: string; score: number; maxScore: number }>();
  if (!record) return map;

  if (Array.isArray(record.subjectDetails) && record.subjectDetails.length > 0) {
    for (const detail of record.subjectDetails) {
      if (!detail || typeof detail.score !== 'number') continue;
      const key = detail.subjectKey || detail.subject || '';
      if (!key) continue;
      const maxScore = Math.max(1, Number(detail.maxScore) || 100);
      const label = detail.subject || labelLookup.get(key) || DEFAULT_SUBJECT_LABEL_MAP[key] || key;
      map.set(key, { label, score: detail.score, maxScore });
    }
  }

  if (record.scores && typeof record.scores === 'object') {
    for (const [key, rawScore] of Object.entries(record.scores)) {
      if (rawScore === undefined || rawScore === null || map.has(key)) continue;
      const score = Number(rawScore);
      if (!Number.isFinite(score)) continue;
      const maxScore = Math.max(1, Number(record.maxScores?.[key] ?? 100) || 100);
      const label = labelLookup.get(key) || DEFAULT_SUBJECT_LABEL_MAP[key] || key;
      map.set(key, { label, score, maxScore });
    }
  }

  return map;
}

/**
 * Compares per-subject achievement rates (%) between a baseline test record and a target test record.
 * Strictly computes percentage rates and percentage-point differences (never raw score point diffs).
 */
export function calculatePerSubjectComparison<T extends RecordLike>(
  baseRecord: T | null | undefined,
  targetRecord: T | null | undefined,
  orderedSubjects: Array<{ key: string; label: string }> = []
): SubjectRateComparisonRow[] {
  const labelLookup = new Map<string, string>(Object.entries(DEFAULT_SUBJECT_LABEL_MAP));
  orderedSubjects.forEach((s) => {
    if (s?.key && s?.label) labelLookup.set(s.key, s.label);
  });

  const baseMap = extractSubjectScoreMap(baseRecord, labelLookup);
  const targetMap = extractSubjectScoreMap(targetRecord, labelLookup);

  const orderedKeys: string[] = [];
  const seen = new Set<string>();

  const pushIfPresent = (key: string) => {
    if (!seen.has(key) && (baseMap.has(key) || targetMap.has(key))) {
      seen.add(key);
      orderedKeys.push(key);
    }
  };

  const preferredOrder =
    orderedSubjects.length > 0
      ? orderedSubjects.map((s) => s.key)
      : DEFAULT_ORDERED_SUBJECT_KEYS;

  preferredOrder.forEach(pushIfPresent);
  DEFAULT_ORDERED_SUBJECT_KEYS.forEach(pushIfPresent);
  baseMap.forEach((_v, k) => pushIfPresent(k));
  targetMap.forEach((_v, k) => pushIfPresent(k));

  return orderedKeys.map((subjectKey) => {
    const baseEntry = baseMap.get(subjectKey);
    const targetEntry = targetMap.get(subjectKey);
    const subjectLabel =
      targetEntry?.label ||
      baseEntry?.label ||
      labelLookup.get(subjectKey) ||
      DEFAULT_SUBJECT_LABEL_MAP[subjectKey] ||
      subjectKey;

    const baseRate = baseEntry ? calcRatePercent(baseEntry.score, baseEntry.maxScore) ?? null : null;
    const targetRate = targetEntry
      ? calcRatePercent(targetEntry.score, targetEntry.maxScore) ?? null
      : null;

    let rateDiff: number | null = null;
    if (baseEntry && targetEntry) {
      const exactDiff =
        (targetEntry.score / Math.max(1, targetEntry.maxScore)) * 100 -
        (baseEntry.score / Math.max(1, baseEntry.maxScore)) * 100;
      const rounded = Math.round(exactDiff * 10) / 10;
      rateDiff = Object.is(rounded, -0) || Math.abs(rounded) < 0.05 ? 0 : rounded;
    }

    return {
      subjectKey,
      subjectLabel,
      hasBase: Boolean(baseEntry),
      hasTarget: Boolean(targetEntry),
      baseScore: baseEntry ? baseEntry.score : null,
      baseMaxScore: baseEntry ? baseEntry.maxScore : null,
      baseRate,
      targetScore: targetEntry ? targetEntry.score : null,
      targetMaxScore: targetEntry ? targetEntry.maxScore : null,
      targetRate,
      rateDiff,
    };
  });
}

/**
 * Restricts a public ranking list strictly to TOP-N (rank <= limit, max `limit` items).
 */
export function limitTopRankings(
  rankings: AnonymousRankEntry[],
  limit = PUBLIC_TOP_LIMIT
): AnonymousRankEntry[] {
  if (!rankings || rankings.length === 0) return [];
  return rankings.filter((r) => r.rank >= 1 && r.rank <= limit).slice(0, limit);
}

/**
 * Restricts a public growth ranking list strictly to TOP-N (rank <= limit, max `limit` items).
 */
export function limitTopGrowthRankings(
  rankings: AnonymousGrowthEntry[],
  limit = PUBLIC_TOP_LIMIT
): AnonymousGrowthEntry[] {
  if (!rankings || rankings.length === 0) return [];
  return rankings.filter((r) => r.rank >= 1 && r.rank <= limit).slice(0, limit);
}

/**
 * Ranks already-anonymized top leaderboard entries fetched via server-side LIMIT.
 * Guarantees strictly <= limit entries and rank <= limit.
 */
export function calculateAnonymousRankingsFromEntries(
  entries: Array<{
    score: number;
    maxScore: number;
    scoreRate: number;
    subjectCount?: number;
    averageScore?: number;
  }>,
  limit = PUBLIC_TOP_LIMIT
): AnonymousRankEntry[] {
  if (!entries || entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => {
    const rateDiff = b.scoreRate - a.scoreRate;
    if (Math.abs(rateDiff) > 1e-9) return rateDiff;
    return b.score - a.score;
  });

  const result: AnonymousRankEntry[] = [];
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].scoreRate < sorted[i - 1].scoreRate - 1e-9) {
      currentRank = i + 1;
    }
    if (currentRank > limit || result.length >= limit) break;
    const item = sorted[i];
    const resolvedAvg =
      typeof item.averageScore === 'number'
        ? Math.round(item.averageScore * 10) / 10
        : typeof item.subjectCount === 'number' && item.subjectCount >= 1
          ? calcSubjectAverage(item.score, item.subjectCount)
          : undefined;
    result.push({
      rank: currentRank,
      score: item.score,
      maxScore: item.maxScore,
      scoreRate: item.scoreRate,
      subjectCount: item.subjectCount,
      averageScore: resolvedAvg,
    });
  }
  return result;
}

/**
 * Ranks already-anonymized top growth leaderboard entries fetched via server-side LIMIT.
 * Strictly ranks by total score-rate growth (percentage points) only.
 */
export function calculateAnonymousGrowthFromEntries(
  entries: Array<{ rateDelta: number; delta?: number; hasDifferentMax?: boolean }>,
  limit = PUBLIC_TOP_LIMIT
): AnonymousGrowthEntry[] {
  if (!entries || entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => b.rateDelta - a.rateDelta);

  const result: AnonymousGrowthEntry[] = [];
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].rateDelta < sorted[i - 1].rateDelta - 1e-9) {
      currentRank = i + 1;
    }
    if (currentRank > limit || result.length >= limit) break;
    result.push({
      rank: currentRank,
      rateDelta: sorted[i].rateDelta,
    });
  }
  return result;
}

/**
 * Computes summary metrics strictly from the TOP-N public entries.
 * Never touches or infers lower-ranked students' scores.
 */
export function calculateTopScoreSummary(
  topItems: AnonymousRankEntry[],
  limit = PUBLIC_TOP_LIMIT
): TopScoreSummaryResult | null {
  const limited = limitTopRankings(topItems, limit);
  if (limited.length === 0) return null;

  const topCount = limited.length;
  const totalScoreSum = limited.reduce((acc, item) => acc + item.score, 0);
  const rates = limited.map((item) => {
    if (item.scoreRate !== undefined) return item.scoreRate;
    const max = item.maxScore && item.maxScore > 0 ? item.maxScore : 500;
    return Math.round((item.score / max) * 1000) / 10;
  });
  const totalRateSum = rates.reduce((acc, r) => acc + r, 0);

  const first = limited[0];
  const last = limited[limited.length - 1];
  const firstMax = first.maxScore && first.maxScore > 0 ? first.maxScore : 500;
  const lastMax = last.maxScore && last.maxScore > 0 ? last.maxScore : 500;

  return {
    topCount,
    topLimit: limit,
    topAverageScore: Math.round((totalScoreSum / topCount) * 10) / 10,
    topAverageRate: Math.round((totalRateSum / topCount) * 10) / 10,
    topMaxScore: first.score,
    topMaxTotal: firstMax,
    topMaxRate: rates[0],
    topCutoffScore: last.score,
    topCutoffTotal: lastMax,
    topCutoffRate: rates[rates.length - 1],
  };
}

/**
 * Computes an anonymous ranking list.
 * Strips all student identifiers.
 * Uses standard competition ranking (1224).
 */
export function calculateAnonymousRankings(items: ScoreItem[]): AnonymousRankEntry[] {
  if (!items || items.length === 0) return [];

  const useRateSort = hasMultipleMaxScores(items);

  const sorted = [...items].sort((a, b) => {
    if (useRateSort) {
      const diff = getEffectiveRatio(b) - getEffectiveRatio(a);
      if (Math.abs(diff) > 1e-9) return diff;
    }
    return b.score - a.score;
  });

  const result: AnonymousRankEntry[] = [];
  let currentRank = 1;

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const prevMetric = useRateSort ? getEffectiveRatio(sorted[i - 1]) : sorted[i - 1].score;
      const currMetric = useRateSort ? getEffectiveRatio(sorted[i]) : sorted[i].score;
      if (currMetric < prevMetric - 1e-9) {
        currentRank = i + 1;
      }
    }
    result.push({
      rank: currentRank,
      score: sorted[i].score,
      maxScore: sorted[i].maxScore,
      scoreRate: calcRatePercent(sorted[i].score, sorted[i].maxScore),
    });
  }

  return result;
}

/**
 * Computes personal standing for the current logged-in student.
 * This is ONLY displayed in the student's private view / my-page.
 */
export function calculatePersonalStanding(
  items: ScoreItem[],
  studentNumber: number
): {
  myScore: number | null;
  myMaxScore: number | null;
  myScoreRate: number | null;
  myRank: number | null;
  totalParticipants: number;
  classAverage: number;
  classAverageRate: number | null;
  classMax: number;
  classMaxTotal: number | null;
  classMin: number;
  percentile: number | null;
} {
  if (!items || items.length === 0) {
    return {
      myScore: null,
      myMaxScore: null,
      myScoreRate: null,
      myRank: null,
      totalParticipants: 0,
      classAverage: 0,
      classAverageRate: null,
      classMax: 0,
      classMaxTotal: null,
      classMin: 0,
      percentile: null,
    };
  }

  const useRateSort = hasMultipleMaxScores(items);

  const sorted = [...items].sort((a, b) => {
    if (useRateSort) {
      const diff = getEffectiveRatio(b) - getEffectiveRatio(a);
      if (Math.abs(diff) > 1e-9) return diff;
    }
    return b.score - a.score;
  });

  const total = sorted.length;
  const sum = sorted.reduce((acc, curr) => acc + curr.score, 0);
  const classAverage = Math.round((sum / total) * 10) / 10;

  const rateItems = sorted.filter((i) => i.maxScore && i.maxScore > 0);
  const classAverageRate =
    rateItems.length > 0
      ? Math.round(
          (rateItems.reduce((acc, i) => acc + (i.score / (i.maxScore as number)) * 100, 0) /
            rateItems.length) *
            10
        ) / 10
      : null;

  const maxScoreSorted = [...items].sort((a, b) => b.score - a.score);
  const classMax = maxScoreSorted[0].score;
  const classMaxTotal = maxScoreSorted[0].maxScore ?? null;
  const classMin = maxScoreSorted[maxScoreSorted.length - 1].score;

  let myScore: number | null = null;
  let myMaxScore: number | null = null;
  let myScoreRate: number | null = null;
  let myRank: number | null = null;
  let currentRank = 1;

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const prevMetric = useRateSort ? getEffectiveRatio(sorted[i - 1]) : sorted[i - 1].score;
      const currMetric = useRateSort ? getEffectiveRatio(sorted[i]) : sorted[i].score;
      if (currMetric < prevMetric - 1e-9) {
        currentRank = i + 1;
      }
    }
    if (sorted[i].studentNumber === studentNumber) {
      myScore = sorted[i].score;
      myMaxScore = sorted[i].maxScore ?? null;
      myScoreRate = calcRatePercent(sorted[i].score, sorted[i].maxScore) ?? null;
      myRank = currentRank;
      break;
    }
  }

  const percentile = myRank !== null ? Math.round(((total - myRank + 1) / total) * 100) : null;

  return {
    myScore,
    myMaxScore,
    myScoreRate,
    myRank,
    totalParticipants: total,
    classAverage,
    classAverageRate,
    classMax,
    classMaxTotal,
    classMin,
    percentile,
  };
}

/**
 * Calculates anonymous growth rankings based on difference between 2 test attempts.
 * Uses score-rate delta when tests have differing total max scores.
 * Returns only { rank, delta, rateDelta } without identifiers.
 */
export function calculateAnonymousGrowthRankings(
  prevItems: ScoreItem[],
  currItems: ScoreItem[]
): AnonymousGrowthEntry[] {
  const prevMap = new Map<number, ScoreItem>();
  prevItems.forEach((item) => prevMap.set(item.studentNumber, item));

  const deltas: { delta: number; rateDelta?: number; hasDifferentMax: boolean }[] = [];

  currItems.forEach((curr) => {
    const prev = prevMap.get(curr.studentNumber);
    if (prev) {
      const delta = curr.score - prev.score;
      const prevMax = prev.maxScore && prev.maxScore > 0 ? prev.maxScore : undefined;
      const currMax = curr.maxScore && curr.maxScore > 0 ? curr.maxScore : undefined;
      const hasDifferentMax = Boolean(prevMax && currMax && prevMax !== currMax);
      const rateDelta =
        prevMax && currMax
          ? Math.round(((curr.score / currMax) * 100 - (prev.score / prevMax) * 100) * 10) / 10
          : undefined;
      deltas.push({ delta, rateDelta, hasDifferentMax });
    }
  });

  if (deltas.length === 0) return [];

  const anyDifferentMax = deltas.some((d) => d.hasDifferentMax && d.rateDelta !== undefined);

  deltas.sort((a, b) => {
    if (anyDifferentMax && a.rateDelta !== undefined && b.rateDelta !== undefined) {
      if (Math.abs(b.rateDelta - a.rateDelta) > 1e-9) return b.rateDelta - a.rateDelta;
    }
    return b.delta - a.delta;
  });

  const result: AnonymousGrowthEntry[] = [];
  let currentRank = 1;

  for (let i = 0; i < deltas.length; i++) {
    if (i > 0) {
      const prevMetric =
        anyDifferentMax && deltas[i - 1].rateDelta !== undefined
          ? (deltas[i - 1].rateDelta as number)
          : deltas[i - 1].delta;
      const currMetric =
        anyDifferentMax && deltas[i].rateDelta !== undefined
          ? (deltas[i].rateDelta as number)
          : deltas[i].delta;
      if (currMetric < prevMetric - 1e-9) {
        currentRank = i + 1;
      }
    }
    result.push({
      rank: currentRank,
      delta: deltas[i].delta,
      rateDelta: deltas[i].rateDelta ?? 0,
      hasDifferentMax: deltas[i].hasDifferentMax,
    });
  }

  return result;
}

/**
 * Calculates private growth details for a specific student.
 */
export function calculatePersonalGrowth(
  prevItems: ScoreItem[],
  currItems: ScoreItem[],
  studentNumber: number
): {
  growthDelta: number | null;
  growthRateDelta: number | null;
  hasDifferentMax: boolean;
  growthRank: number | null;
  prevScore: number | null;
  currScore: number | null;
  totalParticipants: number;
} {
  const prevMap = new Map<number, ScoreItem>();
  prevItems.forEach((item) => prevMap.set(item.studentNumber, item));

  const growthList: {
    studentNumber: number;
    delta: number;
    rateDelta?: number;
    hasDifferentMax: boolean;
    prev: number;
    curr: number;
  }[] = [];

  currItems.forEach((curr) => {
    const prev = prevMap.get(curr.studentNumber);
    if (prev) {
      const prevMax = prev.maxScore && prev.maxScore > 0 ? prev.maxScore : undefined;
      const currMax = curr.maxScore && curr.maxScore > 0 ? curr.maxScore : undefined;
      const hasDifferentMax = Boolean(prevMax && currMax && prevMax !== currMax);
      const rateDelta =
        prevMax && currMax
          ? Math.round(((curr.score / currMax) * 100 - (prev.score / prevMax) * 100) * 10) / 10
          : undefined;
      growthList.push({
        studentNumber: curr.studentNumber,
        delta: curr.score - prev.score,
        rateDelta,
        hasDifferentMax,
        prev: prev.score,
        curr: curr.score,
      });
    }
  });

  if (growthList.length === 0) {
    return {
      growthDelta: null,
      growthRateDelta: null,
      hasDifferentMax: false,
      growthRank: null,
      prevScore: null,
      currScore: null,
      totalParticipants: 0,
    };
  }

  const anyDifferentMax = growthList.some((d) => d.hasDifferentMax && d.rateDelta !== undefined);

  growthList.sort((a, b) => {
    if (anyDifferentMax && a.rateDelta !== undefined && b.rateDelta !== undefined) {
      if (Math.abs(b.rateDelta - a.rateDelta) > 1e-9) return b.rateDelta - a.rateDelta;
    }
    return b.delta - a.delta;
  });

  let growthRank: number | null = null;
  let growthDelta: number | null = null;
  let growthRateDelta: number | null = null;
  let hasDifferentMax = false;
  let prevScore: number | null = null;
  let currScore: number | null = null;
  let currentRank = 1;

  for (let i = 0; i < growthList.length; i++) {
    if (i > 0) {
      const prevMetric =
        anyDifferentMax && growthList[i - 1].rateDelta !== undefined
          ? (growthList[i - 1].rateDelta as number)
          : growthList[i - 1].delta;
      const currMetric =
        anyDifferentMax && growthList[i].rateDelta !== undefined
          ? (growthList[i].rateDelta as number)
          : growthList[i].delta;
      if (currMetric < prevMetric - 1e-9) {
        currentRank = i + 1;
      }
    }
    if (growthList[i].studentNumber === studentNumber) {
      growthRank = currentRank;
      growthDelta = growthList[i].delta;
      growthRateDelta = growthList[i].rateDelta ?? null;
      hasDifferentMax = growthList[i].hasDifferentMax;
      prevScore = growthList[i].prev;
      currScore = growthList[i].curr;
      break;
    }
  }

  return {
    growthDelta,
    growthRateDelta,
    hasDifferentMax,
    growthRank,
    prevScore,
    currScore,
    totalParticipants: growthList.length,
  };
}

/**
 * Calculates distribution buckets (histogram) for arbitrary variable max scores.
 */
export function calculateDistribution(
  scores: number[],
  maxScore = 500
): ScoreDistributionBin[] {
  if (!scores || scores.length === 0) return [];

  const total = scores.length;
  const highestObserved = Math.max(...scores, 0);
  const targetMax = Math.max(maxScore > 0 ? maxScore : 500, highestObserved);

  if (targetMax === 100) {
    const binsConfig = [
      { range: '90 - 100点', min: 90, max: 100 },
      { range: '80 - 89点', min: 80, max: 89 },
      { range: '70 - 79点', min: 70, max: 79 },
      { range: '60 - 69点', min: 60, max: 69 },
      { range: '50 - 59点', min: 50, max: 59 },
      { range: '0 - 49点', min: 0, max: 49 },
    ];

    return binsConfig.map((b) => {
      const count = scores.filter((s) => s >= b.min && s <= b.max).length;
      return {
        ...b,
        count,
        percentage: Math.round((count / total) * 100),
      };
    });
  }

  // Dynamic 6-tier distribution for variable total max scores (e.g. 50, 250, 450, 500, 700)
  if (targetMax < 10) {
    return [
      {
        range: `0 - ${targetMax}点`,
        min: 0,
        max: targetMax,
        count: total,
        percentage: 100,
      },
    ];
  }

  const p90 = Math.round(targetMax * 0.9);
  const p80 = Math.round(targetMax * 0.8);
  const p70 = Math.round(targetMax * 0.7);
  const p60 = Math.round(targetMax * 0.6);
  const p50 = Math.round(targetMax * 0.5);

  const rawBins = [
    { min: p90, max: targetMax },
    { min: p80, max: p90 - 1 },
    { min: p70, max: p80 - 1 },
    { min: p60, max: p70 - 1 },
    { min: p50, max: p60 - 1 },
    { min: 0, max: p50 - 1 },
  ].filter((b) => b.min <= b.max);

  return rawBins.map((b) => {
    const count = scores.filter((s) => s >= b.min && s <= b.max).length;
    return {
      range: `${b.min} - ${b.max}点`,
      min: b.min,
      max: b.max,
      count,
      percentage: Math.round((count / total) * 100),
    };
  });
}
