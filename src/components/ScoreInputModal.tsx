import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { X, Check, Edit3, AlertCircle } from 'lucide-react';
import { SubjectScores } from '../types';
import {
  DEFAULT_SUBJECT_MAX_SCORE,
  getEnabledSubjectOptions,
  getOfficialSubjectMaxScore,
  getSubjectBadgeStyle,
} from '../constants/subjects';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const ScoreInputModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const {
    availableTestTitles,
    periodicTests,
    activeTestTitle,
    saveMyScore,
    testRecords,
    currentStudent,
  } = useApp();

  const [testTitle, setTestTitle] = useState(activeTestTitle || availableTestTitles[0] || '');
  const [testDate, setTestDate] = useState('2026-10-18');

  const [subjectScores, setSubjectScores] = useState<Record<string, number>>({});
  // Draft input strings so users can clear & retype numbers cleanly without jumping
  const [scoreInputs, setScoreInputs] = useState<Record<string, string>>({});

  const [validationNotice, setValidationNotice] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const lastInitKeyRef = useRef<string>('');

  const selectedSchedule = useMemo(
    () => periodicTests.find((p) => p.title.trim() === testTitle.trim()),
    [periodicTests, testTitle]
  );

  const existingRecord = useMemo(
    () =>
      currentStudent
        ? testRecords.find(
            (r) => r.testTitle === testTitle && r.studentNumber === currentStudent.attendanceNumber
          )
        : undefined,
    [testRecords, testTitle, currentStudent]
  );

  // Target subjects are strictly fixed to the admin-configured schedule.
  // For legacy tests without an admin schedule yet, keep already-registered subjects if present.
  const targetSubjects = useMemo(() => {
    if (selectedSchedule) {
      return getEnabledSubjectOptions(selectedSchedule.enabledSubjects);
    }
    if (existingRecord?.scores) {
      const registeredKeys = new Set(
        Object.entries(existingRecord.scores)
          .filter(([, v]) => v !== undefined && v !== null)
          .map(([k]) => k)
      );
      if (registeredKeys.size > 0) {
        const standardMatches = getEnabledSubjectOptions(undefined).filter((s) =>
          registeredKeys.has(s.key)
        );
        const extraRegistered = (existingRecord.subjectDetails || [])
          .filter((d) => registeredKeys.has(d.subjectKey) && !standardMatches.some((s) => s.key === d.subjectKey))
          .map((d) => ({
            key: d.subjectKey,
            label: d.subject || d.subjectKey,
            shortLabel: (d.subject || d.subjectKey).slice(0, 1) || '他',
            isCustom: true,
          }));
        const combined = [...standardMatches, ...extraRegistered];
        if (combined.length > 0) return combined;
      }
    }
    return getEnabledSubjectOptions(undefined);
  }, [selectedSchedule, existingRecord]);

  const getSubjectOfficialMax = (subjKey: string, subjLabel: string) => {
    if (selectedSchedule?.subjectMaxScores) {
      return getOfficialSubjectMaxScore(selectedSchedule.subjectMaxScores, subjKey, subjLabel);
    }
    const existingDetailMax = existingRecord?.subjectDetails?.find(
      (d) => d.subjectKey === subjKey || d.subject === subjLabel
    )?.maxScore;
    const storedMax = existingRecord?.maxScores?.[subjKey as keyof SubjectScores] ?? existingDetailMax;
    const parsed = Math.floor(Number(storedMax));
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : DEFAULT_SUBJECT_MAX_SCORE;
  };

  // Reset initialization marker when modal closes
  useEffect(() => {
    if (!isOpen) {
      lastInitKeyRef.current = '';
      setValidationNotice(null);
    }
  }, [isOpen]);

  // Keep selected testTitle strictly synchronized with availableTestTitles
  useEffect(() => {
    if (availableTestTitles.length === 0) {
      if (testTitle !== '') setTestTitle('');
      return;
    }
    if (!testTitle || !availableTestTitles.includes(testTitle)) {
      const nextTitle =
        activeTestTitle && availableTestTitles.includes(activeTestTitle)
          ? activeTestTitle
          : availableTestTitles[0];
      setTestTitle(nextTitle);
    }
  }, [isOpen, availableTestTitles, activeTestTitle, testTitle]);

  // Sync score inputs when modal opens or selected test / student / schedule changes
  useEffect(() => {
    if (!isOpen || !currentStudent) return;

    const enabledSig = targetSubjects.map((s) => s.key).join(',');
    const initKey = `${testTitle}::${currentStudent.attendanceNumber}::${
      existingRecord?.updatedAt || existingRecord?.id || 'none'
    }::${enabledSig}`;
    if (lastInitKeyRef.current === initKey) {
      return;
    }

    lastInitKeyRef.current = initKey;

    if (existingRecord?.testDate) {
      setTestDate(existingRecord.testDate);
    } else if (selectedSchedule?.date) {
      setTestDate(selectedSchedule.date);
    }

    const newScores: Record<string, number> = {};
    const newScoreInputs: Record<string, string> = {};

    targetSubjects.forEach((subj) => {
      const officialMax = getSubjectOfficialMax(subj.key, subj.label);
      const val = existingRecord?.scores?.[subj.key as keyof SubjectScores];
      if (val !== undefined && val !== null) {
        const clampedScore = Math.max(0, Math.min(officialMax, Math.floor(Number(val) || 0)));
        newScores[subj.key] = clampedScore;
        newScoreInputs[subj.key] = String(clampedScore);
      } else {
        newScores[subj.key] = 0;
        newScoreInputs[subj.key] = '';
      }
    });

    setSubjectScores(newScores);
    setScoreInputs(newScoreInputs);
    setValidationNotice(null);
  }, [isOpen, testTitle, existingRecord, currentStudent, selectedSchedule, targetSubjects]);

  // Clamp edited scores only when an admin schedule explicitly specifies max scores
  useEffect(() => {
    if (!isOpen || !selectedSchedule?.subjectMaxScores) return;
    setSubjectScores((prev) => {
      let changed = false;
      const next = { ...prev };
      targetSubjects.forEach((subj) => {
        const officialMax = getSubjectOfficialMax(subj.key, subj.label);
        if ((next[subj.key] ?? 0) > officialMax) {
          next[subj.key] = officialMax;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
    setScoreInputs((prev) => {
      let changed = false;
      const next = { ...prev };
      targetSubjects.forEach((subj) => {
        const officialMax = getSubjectOfficialMax(subj.key, subj.label);
        const raw = next[subj.key];
        if (raw !== undefined && raw !== '' && Number(raw) > officialMax) {
          next[subj.key] = String(officialMax);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [isOpen, selectedSchedule?.subjectMaxScores, targetSubjects]);

  if (!isOpen) return null;

  const handleScoreInputChange = (key: string, raw: string, label: string) => {
    if (raw === '') {
      setScoreInputs((prev) => ({ ...prev, [key]: '' }));
      setSubjectScores((prev) => ({ ...prev, [key]: 0 }));
      setValidationNotice(null);
      return;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;

    const maxVal = getSubjectOfficialMax(key, label);
    if (parsed < 0) {
      setSubjectScores((prev) => ({ ...prev, [key]: 0 }));
      setScoreInputs((prev) => ({ ...prev, [key]: '0' }));
      setValidationNotice(`「${label}」の得点は0点以上で入力してください。`);
      return;
    }

    if (parsed > maxVal) {
      setSubjectScores((prev) => ({ ...prev, [key]: maxVal }));
      setScoreInputs((prev) => ({ ...prev, [key]: String(maxVal) }));
      setValidationNotice(
        `「${label}」の得点が満点（${maxVal}点）を超えたため、上限値（${maxVal}点）に調整しました。`
      );
      return;
    }

    const floored = Math.floor(parsed);
    setSubjectScores((prev) => ({ ...prev, [key]: floored }));
    setScoreInputs((prev) => ({ ...prev, [key]: String(floored) }));
    setValidationNotice(null);
  };

  const handleScoreBlur = (key: string) => {
    const raw = scoreInputs[key];
    if (raw === undefined || raw.trim() === '') {
      setScoreInputs((prev) => ({ ...prev, [key]: '' }));
      setSubjectScores((prev) => ({ ...prev, [key]: 0 }));
      return;
    }
    const parsed = Math.floor(Number(raw));
    if (Number.isFinite(parsed)) {
      setScoreInputs((prev) => ({ ...prev, [key]: String(Math.max(0, parsed)) }));
    }
  };

  const targetCount = targetSubjects.length;

  const maxTotalScore = targetSubjects.reduce<number>(
    (acc, subj) => acc + getSubjectOfficialMax(subj.key, subj.label),
    0
  );

  const currentTotalScore = targetSubjects.reduce<number>(
    (acc, subj) =>
      acc +
      Math.min(
        subjectScores[subj.key] ?? 0,
        getSubjectOfficialMax(subj.key, subj.label)
      ),
    0
  );

  const liveScoreRate =
    maxTotalScore > 0 ? Math.round((currentTotalScore / maxTotalScore) * 1000) / 10 : 0;
  const liveAverageScore =
    targetCount > 0 ? Math.round((currentTotalScore / targetCount) * 10) / 10 : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTitle || !availableTestTitles.includes(testTitle)) {
      setValidationNotice(
        '対象の定期テストが選択されていません。管理者によりテストが登録されるのをお待ちください。'
      );
      return;
    }
    if (targetCount === 0) {
      setValidationNotice('対象教科が設定されていません。管理者の設定をお待ちください。');
      return;
    }

    const finalScores: SubjectScores = {};
    const finalMaxScores: SubjectScores = {};
    targetSubjects.forEach((subj) => {
      const maxVal = getSubjectOfficialMax(subj.key, subj.label);
      const scoreVal = Math.max(0, Math.min(maxVal, Math.floor(subjectScores[subj.key] ?? 0)));
      finalScores[subj.key as keyof SubjectScores] = scoreVal;
      finalMaxScores[subj.key as keyof SubjectScores] = maxVal;
    });

    saveMyScore(testTitle, testDate, finalScores, finalMaxScores);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[#fdfbf7] rounded-3xl p-5 sm:p-7 shadow-xl border border-stone-200/90 my-4">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 text-stone-400 hover:text-slate-800 rounded-full hover:bg-stone-100 transition-colors cursor-pointer"
          aria-label="閉じる"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-2 pr-10">
          <div className="w-10 h-10 rounded-2xl bg-[#1c603a] text-white flex items-center justify-center font-black shadow-2xs shrink-0">
            <Edit3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900">成績を記録・入力</h2>
            <div className="text-[11px] font-black text-[#1c603a] tracking-wide">
              ◎ 1-8 SITE · SCORE RECORDING
            </div>
          </div>
        </div>

        <p className="text-xs text-stone-500 mb-5 leading-relaxed font-medium">
          対象テストの各教科の得点を入力してください。（教科・満点は管理者の設定に準拠します）
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Top Test & Date Selectors */}
          <div className="bg-white rounded-2xl p-4 border border-stone-200/90 shadow-2xs grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5">
                対象の定期テスト・模試
              </label>
              <select
                value={testTitle}
                onChange={(e) => setTestTitle(e.target.value)}
                disabled={availableTestTitles.length === 0}
                className="w-full text-xs sm:text-sm font-black border border-stone-300 rounded-xl p-2.5 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a] cursor-pointer disabled:opacity-60"
              >
                {availableTestTitles.length === 0 ? (
                  <option value="">テストがまだ登録されていません</option>
                ) : (
                  availableTestTitles.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5">実施日</label>
              <input
                type="date"
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className="w-full text-xs sm:text-sm font-bold border border-stone-300 rounded-xl p-2.5 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a]"
                required
              />
            </div>
          </div>

          {/* Live Summary Card: Total, Score Rate, All-Subject Average */}
          <div className="bg-[#1c603a] text-white rounded-2xl p-4 sm:p-5 border border-[#185533] shadow-xs space-y-2.5">
            <div className="flex items-center justify-between text-xs text-emerald-100">
              <span className="font-black text-amber-300">◎ 合計得点（リアルタイム集計）</span>
              <span className="font-black bg-white/15 px-2.5 py-0.5 rounded-full text-[11px] tabular-nums">
                対象 {targetCount}教科
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <div className="text-2xl sm:text-3xl font-black tabular-nums tracking-tight">
                {currentTotalScore}{' '}
                <span className="text-xs sm:text-sm font-bold text-emerald-200">
                  / {maxTotalScore}点満点
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs font-bold text-emerald-100 tabular-nums">
                <span className="bg-black/15 px-2.5 py-1 rounded-xl">
                  得点率 <strong className="text-white font-black">{liveScoreRate.toFixed(1)}%</strong>
                </span>
                <span className="bg-black/15 px-2.5 py-1 rounded-xl">
                  全教科平均 <strong className="text-white font-black">{liveAverageScore.toFixed(1)}点</strong>
                </span>
              </div>
            </div>
          </div>

          {validationNotice && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{validationNotice}</span>
            </div>
          )}

          {/* Horizontal Card List of Admin-Configured Subjects */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black text-slate-800">
                ◎ 対象教科の得点入力（全{targetCount}教科）
              </span>
              <span className="text-[11px] font-bold text-stone-500">
                ※ 0〜満点の範囲で入力
              </span>
            </div>

            {targetSubjects.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-white border border-dashed border-stone-300 text-xs font-bold text-stone-500">
                対象教科が設定されていません。管理者の設定をお待ちください。
              </div>
            ) : (
              <div className="space-y-2.5 sm:space-y-3">
                {targetSubjects.map((subj) => {
                  const maxVal = getSubjectOfficialMax(subj.key, subj.label);
                  const badge = getSubjectBadgeStyle(subj.key);

                  return (
                    <div
                      key={subj.key}
                      className="bg-white rounded-2xl p-3.5 sm:p-4 border border-stone-200/90 shadow-2xs flex items-center gap-3.5 sm:gap-4 transition-all focus-within:border-[#1c603a] focus-within:ring-2 focus-within:ring-[#1c603a]/15"
                    >
                      {/* Left: Rounded-square pastel badge */}
                      <div
                        className={`w-16 h-16 sm:w-18 sm:h-18 rounded-xl border shrink-0 flex flex-col items-center justify-center font-black shadow-2xs ${badge.badgeClass}`}
                      >
                        <span className="text-[10px] tracking-wider font-extrabold uppercase opacity-80 leading-none">
                          {badge.code}
                        </span>
                        <span className="text-sm sm:text-base font-black mt-1 leading-tight">
                          {badge.shortName}
                        </span>
                      </div>

                      {/* Center: Subject name + official max sub-label */}
                      <div className="flex-1 min-w-0">
                        <div className="text-base sm:text-lg font-black text-slate-900 truncate">
                          {subj.label}
                        </div>
                        <div className="text-xs font-bold text-stone-500 mt-0.5 tabular-nums">
                          満点：{maxVal}点（管理者設定）
                        </div>
                      </div>

                      {/* Right: Tap-friendly numeric input + fixed denominator */}
                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={maxVal}
                          placeholder="0"
                          value={scoreInputs[subj.key] ?? ''}
                          onChange={(e) =>
                            handleScoreInputChange(subj.key, e.target.value, subj.label)
                          }
                          onBlur={() => handleScoreBlur(subj.key)}
                          onFocus={(e) => e.currentTarget.select()}
                          aria-label={`${subj.label}の得点`}
                          className="w-20 sm:w-24 text-center text-base sm:text-lg font-black text-slate-900 border-2 border-stone-200 rounded-xl py-2 px-2 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a] tabular-nums transition-colors"
                        />
                        <span className="text-xs sm:text-sm font-black text-stone-600 tabular-nums whitespace-nowrap select-none">
                          / {maxVal}点
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action Footer */}
          <div className="pt-4 flex items-center justify-end gap-3 border-t border-stone-200/80">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-black text-stone-600 hover:text-slate-800 rounded-2xl hover:bg-stone-100 transition-colors cursor-pointer"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={savedSuccess || targetCount === 0 || !testTitle}
              className="px-6 py-2.5 text-xs sm:text-sm font-black text-white bg-[#1c603a] hover:bg-[#154a2c] rounded-2xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savedSuccess ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span>保存完了！</span>
                </>
              ) : (
                <span>成績を保存する</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
