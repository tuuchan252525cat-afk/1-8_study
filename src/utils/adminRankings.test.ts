import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminTestRankings,
  mergeAdminTestRecords,
  formatAdminTopCopyText,
  buildAdminRankingsCsv,
} from './adminRankings';
import type { TestRecord } from '../types';

const makeRecord = (overrides: Partial<TestRecord> & { studentNumber: number; totalScore: number }): TestRecord => ({
  id: `rec-${overrides.studentNumber}-${overrides.testTitle || '2学期期末テスト'}`,
  testTitle: '2学期期末テスト',
  testDate: '2026-12-10',
  scores: { japanese: 80, math: 80, english: 80 },
  totalMaxScore: 500,
  subjectCount: 5,
  ...overrides,
});

test('buildAdminTestRankings ranks total scores and registered growth with attendance numbers and nicknames', () => {
  const students = [
    { attendanceNumber: 5, nickname: 'たろう' },
    { attendanceNumber: 12, nickname: 'はなこ' },
    { attendanceNumber: 18, nickname: 'けんた' },
  ];
  const records: TestRecord[] = [
    makeRecord({
      studentNumber: 5,
      totalScore: 410,
      registeredGrowth: {
        baseTestId: 'b1',
        baseTestTitle: '2学期中間テスト',
        targetTestId: 't1',
        targetTestTitle: '2学期期末テスト',
        growthRate: 12.5,
        registeredAt: '2026-12-11T00:00:00Z',
      },
    }),
    makeRecord({
      studentNumber: 12,
      totalScore: 440,
      // No registered growth -> must NOT appear in growthRows
    }),
    makeRecord({
      studentNumber: 18,
      totalScore: 390,
      registeredGrowth: {
        baseTestId: 'b2',
        baseTestTitle: '1学期期末テスト',
        targetTestId: 't1',
        targetTestTitle: '2学期期末テスト',
        growthRate: 18.2,
        registeredAt: '2026-12-12T00:00:00Z',
      },
    }),
  ];

  const result = buildAdminTestRankings(records, '2学期期末テスト', students);
  assert.equal(result.totalParticipants, 3);
  assert.equal(result.growthParticipants, 2);

  assert.equal(result.scoreRows[0].rank, 1);
  assert.equal(result.scoreRows[0].studentNumber, 12);
  assert.equal(result.scoreRows[0].nickname, 'はなこ');
  assert.equal(result.scoreRows[0].scoreRate, 88);
  assert.equal(result.scoreRows[0].growthRate, null);

  assert.equal(result.scoreRows[1].rank, 2);
  assert.equal(result.scoreRows[1].studentNumber, 5);
  assert.equal(result.scoreRows[1].growthRate, 12.5);
  assert.equal(result.scoreRows[1].growthRank, 2);

  assert.equal(result.growthRows[0].rank, 1);
  assert.equal(result.growthRows[0].studentNumber, 18);
  assert.equal(result.growthRows[0].growthRate, 18.2);
  assert.equal(result.growthRows[0].baseTestTitle, '1学期期末テスト');
});

test('mergeAdminTestRecords deduplicates by studentNumber keeping newer updatedAt and excluding admin 999', () => {
  const older = makeRecord({
    studentNumber: 5,
    totalScore: 350,
    updatedAt: '2026-12-10T10:00:00Z',
  });
  const newer = makeRecord({
    studentNumber: 5,
    totalScore: 400,
    updatedAt: '2026-12-11T10:00:00Z',
  });
  const adminRec = makeRecord({
    studentNumber: 999,
    totalScore: 500,
    updatedAt: '2026-12-12T10:00:00Z',
  });

  const merged = mergeAdminTestRecords([older, adminRec], [newer], '2学期期末テスト');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].totalScore, 400);
});

test('formatAdminTopCopyText and buildAdminRankingsCsv format cleanly and neutralize CSV formula injection', () => {
  const records: TestRecord[] = [
    makeRecord({
      studentNumber: 7,
      totalScore: 450,
      registeredGrowth: {
        baseTestId: 'b1',
        baseTestTitle: '2学期中間テスト',
        targetTestId: 't1',
        targetTestTitle: '2学期期末テスト',
        growthRate: 10.4,
        registeredAt: '2026-12-12T00:00:00Z',
      },
    }),
  ];
  const students = [{ attendanceNumber: 7, nickname: '=SUM(A1:A2)' }];
  const result = buildAdminTestRankings(records, '2学期期末テスト', students);

  const copyText = formatAdminTopCopyText(
    '2学期期末テスト',
    result.scoreRows,
    result.growthRows,
    5
  );
  assert.match(copyText, /【2学期期末テスト 総合上位5名】 1位: 7番 \(450点\)/);
  assert.match(copyText, /【2学期期末テスト 成績上昇率上位5名】 1位: 7番 \(\+10\.4% \/ 2学期中間テスト比\)/);

  const csv = buildAdminRankingsCsv(result.scoreRows, 5);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('順位,出席番号,表示名,合計得点,満点,得点率(%),全教科平均点,成長率(%),比較元テスト名,成長率順位'));
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});
