import { TestRecord } from '../types';
import {
  PUBLIC_TOP_LIMIT,
  calcRatePercent,
  calcSubjectAverage,
  getRecordSubjectCount,
  resolveRecordMaxScore,
  formatSignedRate,
} from './privacyRankings';

export interface AdminScoreRankRow {
  rank: number;
  studentNumber: number;
  nickname: string;
  totalScore: number;
  maxScore: number;
  scoreRate: number;
  subjectCount: number;
  averageScore: number;
  growthRate: number | null;
  baseTestTitle: string | null;
  growthRank: number | null;
}

export interface AdminGrowthRankRow {
  rank: number;
  studentNumber: number;
  nickname: string;
  growthRate: number;
  baseTestTitle: string;
  totalScore: number;
  maxScore: number;
  scoreRate: number;
}

export interface AdminTestRankingsResult {
  scoreRows: AdminScoreRankRow[];
  growthRows: AdminGrowthRankRow[];
  totalParticipants: number;
  growthParticipants: number;
}

function getFallbackNickname(studentNumber: number): string {
  if (studentNumber === 101) return '先生（担任）';
  if (studentNumber === 102) return '先生（副担任）';
  return `出席番号${studentNumber}番`;
}

function pickNewerRecord(existing: TestRecord | undefined, incoming: TestRecord): TestRecord {
  if (!existing) return incoming;
  const existingUpdated = existing.updatedAt || '';
  const incomingUpdated = incoming.updatedAt || '';
  if (incomingUpdated && existingUpdated) {
    return incomingUpdated >= existingUpdated ? incoming : existing;
  }
  if (incomingUpdated && !existingUpdated) return incoming;
  if (!incomingUpdated && existingUpdated) return existing;
  if (incoming.registeredGrowth && !existing.registeredGrowth) return incoming;
  return existing;
}

/**
 * Merges two arrays of TestRecord for a single test title, deduplicating by studentNumber
 * (keeping the newest updated record for each student).
 */
export function mergeAdminTestRecords(
  primary: TestRecord[],
  secondary: TestRecord[],
  testTitle: string
): TestRecord[] {
  const trimmedTitle = testTitle.trim();
  const byStudent = new Map<number, TestRecord>();
  for (const rec of [...primary, ...secondary]) {
    if (!rec || typeof rec.testTitle !== 'string') continue;
    if (trimmedTitle && rec.testTitle.trim() !== trimmedTitle) continue;
    const studentNum = Number(rec.studentNumber);
    if (!Number.isFinite(studentNum) || studentNum <= 0 || studentNum === 999) continue;
    byStudent.set(studentNum, pickNewerRecord(byStudent.get(studentNum), rec));
  }
  return Array.from(byStudent.values());
}

/**
 * Admin-only ranking builder.
 * Computes BOTH full total-score rankings and explicit comparison-registered growth rankings
 * with attendance numbers and display names (for pre-publication & post-publication admin review).
 */
export function buildAdminTestRankings(
  records: TestRecord[],
  testTitle: string,
  students: Array<{ attendanceNumber: number; nickname: string }> = []
): AdminTestRankingsResult {
  const trimmedTitle = testTitle.trim();
  const nicknameMap = new Map<number, string>();
  students.forEach((s) => {
    if (s && Number.isFinite(s.attendanceNumber) && s.nickname) {
      nicknameMap.set(s.attendanceNumber, s.nickname);
    }
  });

  const deduped = mergeAdminTestRecords(records, [], trimmedTitle);

  // 1. Build growth ranking rows (strictly from explicit registeredGrowth matching this test)
  const growthCandidates: Array<{
    studentNumber: number;
    nickname: string;
    growthRate: number;
    baseTestTitle: string;
    totalScore: number;
    maxScore: number;
    scoreRate: number;
  }> = [];

  for (const r of deduped) {
    const reg = r.registeredGrowth;
    if (
      reg &&
      typeof reg.growthRate === 'number' &&
      Number.isFinite(reg.growthRate) &&
      (!reg.targetTestTitle || reg.targetTestTitle.trim() === trimmedTitle)
    ) {
      const rounded = Math.round(reg.growthRate * 10) / 10;
      const safeRate = Object.is(rounded, -0) || Math.abs(rounded) < 0.05 ? 0 : rounded;
      const maxScore = resolveRecordMaxScore(r);
      const scoreRate = calcRatePercent(r.totalScore, maxScore) ?? 0;
      growthCandidates.push({
        studentNumber: r.studentNumber,
        nickname: nicknameMap.get(r.studentNumber) || getFallbackNickname(r.studentNumber),
        growthRate: safeRate,
        baseTestTitle: (reg.baseTestTitle || '比較元テスト未設定').trim(),
        totalScore: r.totalScore,
        maxScore,
        scoreRate,
      });
    }
  }

  growthCandidates.sort((a, b) => {
    if (Math.abs(b.growthRate - a.growthRate) > 1e-9) return b.growthRate - a.growthRate;
    return a.studentNumber - b.studentNumber;
  });

  const growthRows: AdminGrowthRankRow[] = [];
  const growthByStudent = new Map<number, { rank: number; growthRate: number; baseTestTitle: string }>();
  let currentGrowthRank = 1;
  for (let i = 0; i < growthCandidates.length; i++) {
    if (i > 0 && growthCandidates[i].growthRate < growthCandidates[i - 1].growthRate - 1e-9) {
      currentGrowthRank = i + 1;
    }
    const item = growthCandidates[i];
    growthRows.push({
      rank: currentGrowthRank,
      ...item,
    });
    growthByStudent.set(item.studentNumber, {
      rank: currentGrowthRank,
      growthRate: item.growthRate,
      baseTestTitle: item.baseTestTitle,
    });
  }

  // 2. Build total-score ranking rows
  const scoreCandidates = deduped.map((r) => {
    const totalScore = Number(r.totalScore) || 0;
    const maxScore = resolveRecordMaxScore(r);
    const scoreRate = calcRatePercent(totalScore, maxScore) ?? 0;
    const subjectCount = getRecordSubjectCount(r);
    const averageScore =
      typeof r.averageScore === 'number' && Number.isFinite(r.averageScore)
        ? Math.round(r.averageScore * 10) / 10
        : calcSubjectAverage(totalScore, subjectCount);
    const growthInfo = growthByStudent.get(r.studentNumber);
    return {
      studentNumber: r.studentNumber,
      nickname: nicknameMap.get(r.studentNumber) || getFallbackNickname(r.studentNumber),
      totalScore,
      maxScore,
      scoreRate,
      subjectCount,
      averageScore,
      growthRate: growthInfo ? growthInfo.growthRate : null,
      baseTestTitle: growthInfo ? growthInfo.baseTestTitle : null,
      growthRank: growthInfo ? growthInfo.rank : null,
    };
  });

  scoreCandidates.sort((a, b) => {
    if (Math.abs(b.scoreRate - a.scoreRate) > 1e-9) return b.scoreRate - a.scoreRate;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.studentNumber - b.studentNumber;
  });

  const scoreRows: AdminScoreRankRow[] = [];
  let currentScoreRank = 1;
  for (let i = 0; i < scoreCandidates.length; i++) {
    if (i > 0 && scoreCandidates[i].scoreRate < scoreCandidates[i - 1].scoreRate - 1e-9) {
      currentScoreRank = i + 1;
    }
    scoreRows.push({
      rank: currentScoreRank,
      ...scoreCandidates[i],
    });
  }

  return {
    scoreRows,
    growthRows,
    totalParticipants: scoreRows.length,
    growthParticipants: growthRows.length,
  };
}

export function sliceAdminRankingRows<T extends { rank: number }>(
  rows: T[],
  limitCount: number | null = PUBLIC_TOP_LIMIT
): T[] {
  if (limitCount === null) return rows;
  return rows.filter((r) => r.rank <= limitCount).slice(0, limitCount);
}

/**
 * Formats a concise clipboard summary of top students' attendance numbers.
 */
export function formatAdminTopCopyText(
  testTitle: string,
  scoreRows: AdminScoreRankRow[],
  growthRows: AdminGrowthRankRow[],
  limitCount: number | null = PUBLIC_TOP_LIMIT
): string {
  const displayTitle = testTitle.trim() || '定期テスト';
  const visibleScores = sliceAdminRankingRows(scoreRows, limitCount);
  const visibleGrowth = sliceAdminRankingRows(growthRows, limitCount);
  const scopeLabel = limitCount === null ? '全件' : `上位${limitCount}名`;

  const lines: string[] = [];
  if (visibleScores.length > 0) {
    const scoreSummary = visibleScores
      .map((r) => `${r.rank}位: ${r.studentNumber}番 (${r.totalScore}点)`)
      .join(' / ');
    lines.push(`【${displayTitle} 総合${scopeLabel}】 ${scoreSummary}`);
  } else {
    lines.push(`【${displayTitle} 総合${scopeLabel}】 該当データなし`);
  }

  if (visibleGrowth.length > 0) {
    const growthSummary = visibleGrowth
      .map(
        (r) =>
          `${r.rank}位: ${r.studentNumber}番 (${formatSignedRate(r.growthRate)} / ${r.baseTestTitle}比)`
      )
      .join(' / ');
    lines.push(`【${displayTitle} 成績上昇率${scopeLabel}】 ${growthSummary}`);
  }

  return lines.join('\n');
}

function escapeCsvField(value: string | number | null | undefined, neutralizeFormula = false): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (neutralizeFormula && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates UTF-8 CSV (with Excel BOM) containing rank, attendance number, display name,
 * total score, max score, score rate (%), all-subject average, growth rate (%), baseline test,
 * and growth rank.
 */
export function buildAdminRankingsCsv(
  scoreRows: AdminScoreRankRow[],
  limitCount: number | null = PUBLIC_TOP_LIMIT
): string {
  const visible = sliceAdminRankingRows(scoreRows, limitCount);
  const header = [
    '順位',
    '出席番号',
    '表示名',
    '合計得点',
    '満点',
    '得点率(%)',
    '全教科平均点',
    '成長率(%)',
    '比較元テスト名',
    '成長率順位',
  ].join(',');

  const body = visible.map((r) => {
    const growthRateStr = r.growthRate !== null ? r.growthRate.toFixed(1) : '';
    return [
      escapeCsvField(r.rank),
      escapeCsvField(`${r.studentNumber}番`),
      escapeCsvField(r.nickname, true),
      escapeCsvField(r.totalScore),
      escapeCsvField(r.maxScore),
      escapeCsvField(r.scoreRate.toFixed(1)),
      escapeCsvField(r.averageScore.toFixed(1)),
      escapeCsvField(growthRateStr),
      escapeCsvField(r.baseTestTitle ?? '', true),
      escapeCsvField(r.growthRank ?? ''),
    ].join(',');
  });

  return `\uFEFF${[header, ...body].join('\r\n')}`;
}
