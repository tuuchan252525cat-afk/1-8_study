import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SUBJECTS,
  DEFAULT_ENABLED_SUBJECT_LABELS,
  FIVE_MAIN_SUBJECT_LABELS,
  normalizeEnabledSubjects,
  getEnabledSubjectOptions,
  getSubjectBadgeStyle,
  normalizeSubjectMaxScores,
} from '../constants/subjects';

describe('subjects configuration helpers', () => {
  it('defaults undefined or empty enabledSubjects to all standard 11 subjects', () => {
    assert.deepEqual(normalizeEnabledSubjects(undefined), DEFAULT_ENABLED_SUBJECT_LABELS);
    assert.deepEqual(normalizeEnabledSubjects([]), DEFAULT_ENABLED_SUBJECT_LABELS);
    assert.deepEqual(normalizeEnabledSubjects(null), DEFAULT_ENABLED_SUBJECT_LABELS);
  });

  it('normalizes both Japanese labels and English subject keys in canonical display order', () => {
    const result = normalizeEnabledSubjects(['english', '国語', 'math', 'unknown_subj']);
    assert.deepEqual(result, ['国語', '数学', '英語']);
  });

  it('returns SubjectOption entries strictly filtered by admin enabledSubjects', () => {
    const opts = getEnabledSubjectOptions(FIVE_MAIN_SUBJECT_LABELS);
    assert.equal(opts.length, 5);
    assert.deepEqual(
      opts.map((o) => o.key),
      ['japanese', 'math', 'english', 'geography', 'history']
    );
  });

  it('provides distinct pastel badge styles for every standard subject', () => {
    DEFAULT_SUBJECTS.forEach((subj) => {
      const style = getSubjectBadgeStyle(subj.key);
      assert.ok(style.code.length >= 2);
      assert.equal(style.shortName, subj.label);
      assert.ok(style.badgeClass.includes('bg-'));
      assert.ok(style.badgeClass.includes('text-'));
    });
  });

  it('normalizes per-subject max scores with fallback 100', () => {
    const normalized = normalizeSubjectMaxScores({
      国語: 150,
      math: 200,
      英語: -10,
    });
    assert.equal(normalized['国語'], 150);
    assert.equal(normalized['数学'], 200);
    assert.equal(normalized['英語'], 100);
    assert.equal(normalized['物理'], 100);
  });
});
