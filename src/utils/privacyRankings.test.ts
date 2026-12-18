import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAnonymousRankings,
  calculatePersonalStanding,
  calculateAnonymousGrowthRankings,
  calculatePersonalGrowth,
  calculateDistribution,
  calcSubjectAverage,
  findLowestAverageBaselineRecord,
  calculateLowestAverageRateDelta,
  getComparableBaselineRecords,
  getDefaultComparableBaselineRecord,
  calculateRateDeltaAgainstBaseline,
  calculatePerSubjectComparison,
  calculateAnonymousGrowthFromEntries,
  formatSignedRate,
} from './privacyRankings.js';

test('calculateAnonymousRankings returns strictly rank and score with NO user identifier', () => {
  const mockScores = [
    { studentNumber: 1, score: 85 },
    { studentNumber: 2, score: 95 },
    { studentNumber: 3, score: 95 },
    { studentNumber: 4, score: 70 },
  ];

  const rankings = calculateAnonymousRankings(mockScores);

  assert.equal(rankings.length, 4);
  for (const item of rankings) {
    assert.equal('studentNumber' in item, false);
    assert.equal('nickname' in item, false);
    assert.equal(typeof item.rank, 'number');
    assert.equal(typeof item.score, 'number');
  }

  assert.equal(rankings[0].rank, 1);
  assert.equal(rankings[0].score, 95);
  assert.equal(rankings[1].rank, 1);
  assert.equal(rankings[1].score, 95);
  assert.equal(rankings[2].rank, 3);
  assert.equal(rankings[2].score, 85);
  assert.equal(rankings[3].rank, 4);
  assert.equal(rankings[3].score, 70);
});

test('calculatePersonalStanding returns private standing only for the target student', () => {
  const mockScores = [
    { studentNumber: 10, score: 90 },
    { studentNumber: 12, score: 80 },
    { studentNumber: 14, score: 70 },
  ];

  const standing = calculatePersonalStanding(mockScores, 12);

  assert.equal(standing.myScore, 80);
  assert.equal(standing.myRank, 2);
  assert.equal(standing.totalParticipants, 3);
  assert.equal(standing.classMax, 90);
  assert.equal(standing.classMin, 70);
  assert.equal(standing.classAverage, 80);
  assert.equal(standing.percentile, 67);
});

test('calculateAnonymousGrowthRankings outputs rank and delta with NO identities', () => {
  const prev = [
    { studentNumber: 1, score: 70 },
    { studentNumber: 2, score: 80 },
    { studentNumber: 3, score: 90 },
  ];
  const curr = [
    { studentNumber: 1, score: 88 },
    { studentNumber: 2, score: 85 },
    { studentNumber: 3, score: 88 },
  ];

  const growthList = calculateAnonymousGrowthRankings(prev, curr);

  assert.equal(growthList.length, 3);
  assert.equal('studentNumber' in growthList[0], false);
  assert.equal(growthList[0].rank, 1);
  assert.equal(growthList[0].delta, 18);
  assert.equal(growthList[1].rank, 2);
  assert.equal(growthList[1].delta, 5);
  assert.equal(growthList[2].rank, 3);
  assert.equal(growthList[2].delta, -2);
});

test('calculatePersonalGrowth outputs personal growth stats for target student', () => {
  const prev = [
    { studentNumber: 1, score: 70 },
    { studentNumber: 2, score: 80 },
  ];
  const curr = [
    { studentNumber: 1, score: 88 },
    { studentNumber: 2, score: 85 },
  ];

  const growth = calculatePersonalGrowth(prev, curr, 1);
  assert.equal(growth.growthDelta, 18);
  assert.equal(growth.growthRank, 1);
  assert.equal(growth.prevScore, 70);
  assert.equal(growth.currScore, 88);
});

test('calculateDistribution generates proper histogram frequency counts', () => {
  const scores = [95, 92, 88, 85, 75, 65, 55, 40];
  const distribution = calculateDistribution(scores, 100);

  const totalCount = distribution.reduce((sum, b) => sum + b.count, 0);
  assert.equal(totalCount, 8);

  const topBucket = distribution.find((b) => b.range === '90 - 100点');
  assert.equal(topBucket?.count, 2);
});

test('calcSubjectAverage and formatSignedRate round to 1 decimal place cleanly', () => {
  assert.equal(calcSubjectAverage(680, 8), 85.0);
  assert.equal(calcSubjectAverage(400, 6), 66.7);
  assert.equal(formatSignedRate(12.5), '+12.5%');
  assert.equal(formatSignedRate(0), '0.0%');
  assert.equal(formatSignedRate(-0.01), '0.0%');
  assert.equal(formatSignedRate(-2.0), '-2.0%');
});

test('findLowestAverageBaselineRecord picks lowest average and breaks ties by lowest rate then oldest date', () => {
  const records = [
    { id: 'r1', testTitle: '1学期期末', testDate: '2026-07-01', totalScore: 400, totalMaxScore: 500, subjectCount: 5 }, // avg 80, rate 80%
    { id: 'r2', testTitle: '1学期中間', testDate: '2026-05-20', totalScore: 350, totalMaxScore: 500, subjectCount: 5 }, // avg 70, rate 70%
    { id: 'r3', testTitle: '2学期中間', testDate: '2026-10-15', totalScore: 560, totalMaxScore: 900, subjectCount: 8 }, // avg 70, rate 62.2%
  ];
  const baseline = findLowestAverageBaselineRecord(records);
  assert.equal(baseline?.id, 'r3');

  // Same average and same rate -> oldest date wins
  const tied = [
    { id: 't2', testTitle: '後', testDate: '2026-10-01', totalScore: 350, totalMaxScore: 500, subjectCount: 5 },
    { id: 't1', testTitle: '先', testDate: '2026-05-01', totalScore: 350, totalMaxScore: 500, subjectCount: 5 },
  ];
  assert.equal(findLowestAverageBaselineRecord(tied)?.id, 't1');
});

test('calculateLowestAverageRateDelta returns 0 for single or baseline test and rate diff otherwise', () => {
  const single = [{ id: 'a', testTitle: 'Test A', testDate: '2026-05-01', totalScore: 350, totalMaxScore: 500, subjectCount: 5 }];
  assert.equal(calculateLowestAverageRateDelta(single[0], single).rateDelta, 0);

  const r1 = { id: 'a', testTitle: 'Test A', testDate: '2026-05-01', totalScore: 350, totalMaxScore: 500, subjectCount: 5 }; // avg 70, 70%
  const r2 = { id: 'b', testTitle: 'Test B', testDate: '2026-07-01', totalScore: 680, totalMaxScore: 800, subjectCount: 8 }; // avg 85, 85%
  const r3 = { id: 'c', testTitle: 'Test C', testDate: '2026-10-01', totalScore: 400, totalMaxScore: 500, subjectCount: 5 }; // avg 80, 80%
  const all = [r1, r2, r3];

  assert.equal(calculateLowestAverageRateDelta(r1, all).rateDelta, 0);
  assert.equal(calculateLowestAverageRateDelta(r2, all).rateDelta, 15);
  assert.equal(calculateLowestAverageRateDelta(r3, all).rateDelta, 10);
});

test('calculateAnonymousGrowthFromEntries sorts strictly by rateDelta without requiring delta', () => {
  const ranked = calculateAnonymousGrowthFromEntries([
    { rateDelta: 5.2 },
    { rateDelta: 15.0 },
    { rateDelta: 15.0 },
    { rateDelta: 0.0 },
  ]);
  assert.equal(ranked.length, 4);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].rateDelta, 15.0);
  assert.equal('delta' in ranked[0], false);
  assert.equal(ranked[1].rank, 1);
  assert.equal(ranked[2].rank, 3);
  assert.equal(ranked[2].rateDelta, 5.2);
  assert.equal(ranked[3].rank, 4);
  assert.equal(ranked[3].rateDelta, 0.0);
});

test('selectable baseline comparison picks lowest-average other test by default and recalculates rate delta', () => {
  const t1 = { id: 't1', testTitle: '第1回 定期考査', testDate: '2026-05-15', totalScore: 360, totalMaxScore: 500, subjectCount: 5 }; // avg 72.0, 72.0%
  const t2 = { id: 't2', testTitle: '2学期中間テスト', testDate: '2026-10-15', totalScore: 400, totalMaxScore: 500, subjectCount: 5 }; // avg 80.0, 80.0%
  const t3 = { id: 't3', testTitle: '2学期期末テスト', testDate: '2026-11-25', totalScore: 440, totalMaxScore: 500, subjectCount: 5 }; // avg 88.0, 88.0%

  // Single record -> no comparable baseline -> null
  assert.equal(getComparableBaselineRecords(t1, [t1]).length, 0);
  assert.equal(getDefaultComparableBaselineRecord(t1, [t1]), null);
  assert.equal(calculateRateDeltaAgainstBaseline(t1, null), null);

  // Target t3 with all [t1, t2, t3] -> default comparable is t1 (+16.0%)
  const others = getComparableBaselineRecords(t3, [t1, t2, t3]);
  assert.equal(others.length, 2);
  const defaultBaseline = getDefaultComparableBaselineRecord(t3, [t1, t2, t3]);
  assert.equal(defaultBaseline?.id, 't1');
  assert.equal(calculateRateDeltaAgainstBaseline(t3, defaultBaseline), 16.0);

  // Manual selection of t2 -> +8.0%
  assert.equal(calculateRateDeltaAgainstBaseline(t3, t2), 8.0);

  // Target t1 (itself the lowest) still compares against lowest OTHER test t2 -> -8.0%
  const baselineForT1 = getDefaultComparableBaselineRecord(t1, [t1, t2, t3]);
  assert.equal(baselineForT1?.id, 't2');
  assert.equal(calculateRateDeltaAgainstBaseline(t1, baselineForT1), -8.0);
});

import {
  DEFAULT_SUBJECTS,
  normalizeSubjectMaxScores,
  getOfficialSubjectMaxScore,
  applyOfficialMaxScoresToRecord,
} from '../constants/subjects.js';
import type { TestRecord } from '../types/index.js';

test('normalizeSubjectMaxScores defaults all 11 standard subjects to 100 and accepts valid overrides', () => {
  const defaults = normalizeSubjectMaxScores();
  assert.equal(Object.keys(defaults).length, DEFAULT_SUBJECTS.length);
  for (const subj of DEFAULT_SUBJECTS) {
    assert.equal(defaults[subj.label], 100);
  }

  const overridden = normalizeSubjectMaxScores({
    国語: 150,
    math: 200,
    英語: -10,
    化学: 0,
  });
  assert.equal(overridden['国語'], 150);
  assert.equal(overridden['数学'], 200);
  assert.equal(overridden['英語'], 100);
  assert.equal(overridden['化学'], 100);
});

test('getOfficialSubjectMaxScore enforces admin schedule max for standard subjects and falls back for custom subjects', () => {
  const scheduleMax = normalizeSubjectMaxScores({ 数学: 200, 英語: 150 });

  // Standard subjects ignore client-provided customFallbackMax
  assert.equal(getOfficialSubjectMaxScore(scheduleMax, 'math', '数学', 999), 200);
  assert.equal(getOfficialSubjectMaxScore(scheduleMax, 'english', '英語', 50), 150);
  assert.equal(getOfficialSubjectMaxScore(scheduleMax, 'japanese', '国語', 300), 100);

  // Custom subject uses customFallbackMax when valid, otherwise defaults to 100
  assert.equal(getOfficialSubjectMaxScore(scheduleMax, 'custom_123', '情報Ⅰ', 50), 50);
  assert.equal(getOfficialSubjectMaxScore(scheduleMax, 'custom_123', '情報Ⅰ', undefined), 100);
});

test('applyOfficialMaxScoresToRecord recalculates totalMaxScore, maxScores, subjectDetails, and averageScore', () => {
  const baseRecord: TestRecord = {
    id: 'rec-1',
    testTitle: '2学期中間テスト',
    testDate: '2026-10-15',
    studentNumber: 1,
    scores: { japanese: 90, math: 160, english: 120 },
    maxScores: { japanese: 100, math: 100, english: 100 },
    totalScore: 370,
    totalMaxScore: 300,
    subjectCount: 3,
    averageScore: 123.3,
  };

  // Admin recalculation mode (clampScoresToMax: false) updates maxScores & totalMaxScore without wiping scores
  const officialMax = normalizeSubjectMaxScores({ 国語: 100, 数学: 200, 英語: 150 });
  const recalculated = applyOfficialMaxScoresToRecord(baseRecord, officialMax, {
    clampScoresToMax: false,
  });

  assert.equal(recalculated.totalScore, 370);
  assert.equal(recalculated.totalMaxScore, 450);
  assert.equal(recalculated.maxScores?.math, 200);
  assert.equal(recalculated.maxScores?.english, 150);
  assert.equal(recalculated.subjectDetails?.find((d) => d.subjectKey === 'math')?.maxScore, 200);

  // Student submission mode (clampScoresToMax: true) enforces upper bound against official max
  const loweredMax = normalizeSubjectMaxScores({ 国語: 100, 数学: 100, 英語: 100 });
  const clamped = applyOfficialMaxScoresToRecord(baseRecord, loweredMax, {
    clampScoresToMax: true,
  });
  assert.equal(clamped.scores.math, 100);
  assert.equal(clamped.scores.english, 100);
  assert.equal(clamped.totalScore, 290);
  assert.equal(clamped.totalMaxScore, 300);
});

test('calculatePerSubjectComparison calculates achievement rates and rateDiff strictly in percentage points', () => {
  const baseRecord: TestRecord = {
    id: 'base-1',
    testTitle: '2学期中間テスト',
    testDate: '2026-10-15',
    studentNumber: 1,
    scores: { japanese: 80, math: 100, english: 70 },
    maxScores: { japanese: 100, math: 200, english: 100 },
    subjectDetails: [
      { subjectKey: 'japanese', subject: '国語', score: 80, maxScore: 100 },
      { subjectKey: 'math', subject: '数学', score: 100, maxScore: 200 },
      { subjectKey: 'english', subject: '英語', score: 70, maxScore: 100 },
    ],
    totalScore: 250,
    totalMaxScore: 400,
    subjectCount: 3,
    averageScore: 83.3,
  };

  const targetRecord: TestRecord = {
    id: 'target-1',
    testTitle: '2学期期末テスト',
    testDate: '2026-11-28',
    studentNumber: 1,
    scores: { japanese: 90, math: 150, chemistry: 88 },
    maxScores: { japanese: 100, math: 200, chemistry: 100 },
    subjectDetails: [
      { subjectKey: 'japanese', subject: '国語', score: 90, maxScore: 100 },
      { subjectKey: 'math', subject: '数学', score: 150, maxScore: 200 },
      { subjectKey: 'chemistry', subject: '化学', score: 88, maxScore: 100 },
    ],
    totalScore: 328,
    totalMaxScore: 400,
    subjectCount: 3,
    averageScore: 109.3,
  };

  const rows = calculatePerSubjectComparison(baseRecord, targetRecord);
  assert.equal(rows.length, 4);

  const jp = rows.find((r) => r.subjectKey === 'japanese')!;
  assert.equal(jp.baseRate, 80.0);
  assert.equal(jp.targetRate, 90.0);
  assert.equal(jp.rateDiff, 10.0);

  const math = rows.find((r) => r.subjectKey === 'math')!;
  assert.equal(math.baseRate, 50.0);
  assert.equal(math.targetRate, 75.0);
  assert.equal(math.rateDiff, 25.0);

  const eng = rows.find((r) => r.subjectKey === 'english')!;
  assert.equal(eng.hasBase, true);
  assert.equal(eng.hasTarget, false);
  assert.equal(eng.baseRate, 70.0);
  assert.equal(eng.targetRate, null);
  assert.equal(eng.rateDiff, null);

  const chem = rows.find((r) => r.subjectKey === 'chemistry')!;
  assert.equal(chem.hasBase, false);
  assert.equal(chem.hasTarget, true);
  assert.equal(chem.baseRate, null);
  assert.equal(chem.targetRate, 88.0);
  assert.equal(chem.rateDiff, null);
});

