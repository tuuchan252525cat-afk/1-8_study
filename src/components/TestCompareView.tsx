import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  calcRatePercent,
  calculatePerSubjectComparison,
  calculateRateDeltaAgainstBaseline,
  formatSignedRate,
  getDefaultComparableBaselineRecord,
  getRecordSubjectAverage,
  resolveRecordMaxScore,
} from '../utils/privacyRankings';
import { getSubjectBadgeStyle } from '../constants/subjects';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  GitCompare,
  Sparkles,
  Trophy,
  AlertCircle,
} from 'lucide-react';

export const TestCompareView: React.FC = () => {
  const {
    myAllRecords,
    activeTestTitle,
    periodicTests,
    allSubjects,
    compareSelection,
    registerGrowthForRanking,
    setCurrentTab,
    setActiveTestTitle,
  } = useApp();

  const sortedRecords = useMemo(() => {
    return [...myAllRecords].sort((a, b) => {
      const dateCmp = (a.testDate || '').localeCompare(b.testDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.testTitle || '').localeCompare(b.testTitle || '');
    });
  }, [myAllRecords]);

  const [baseTitle, setBaseTitle] = useState<string>('');
  const [targetTitle, setTargetTitle] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Initialize / synchronize baseTitle and targetTitle cleanly when records or preselection change
  useEffect(() => {
    if (sortedRecords.length === 0) {
      setBaseTitle('');
      setTargetTitle('');
      return;
    }

    const titles = new Set(sortedRecords.map((r) => r.testTitle));
    const preferredTarget =
      (compareSelection?.targetTitle && titles.has(compareSelection.targetTitle)
        ? compareSelection.targetTitle
        : '') ||
      (targetTitle && titles.has(targetTitle) ? targetTitle : '') ||
      (activeTestTitle && titles.has(activeTestTitle) ? activeTestTitle : '') ||
      sortedRecords[sortedRecords.length - 1].testTitle;

    const targetRec = sortedRecords.find((r) => r.testTitle === preferredTarget) || sortedRecords[sortedRecords.length - 1];

    let preferredBase =
      compareSelection?.baseTitle &&
      titles.has(compareSelection.baseTitle) &&
      compareSelection.baseTitle !== targetRec.testTitle
        ? compareSelection.baseTitle
        : '';

    if (!preferredBase && baseTitle && titles.has(baseTitle) && baseTitle !== targetRec.testTitle && !compareSelection?.targetTitle) {
      preferredBase = baseTitle;
    }

    if (
      !preferredBase &&
      targetRec.registeredGrowth?.baseTestTitle &&
      titles.has(targetRec.registeredGrowth.baseTestTitle) &&
      targetRec.registeredGrowth.baseTestTitle !== targetRec.testTitle
    ) {
      preferredBase = targetRec.registeredGrowth.baseTestTitle;
    }

    if (!preferredBase) {
      const defaultBase = getDefaultComparableBaselineRecord(targetRec, sortedRecords);
      preferredBase = defaultBase?.testTitle || '';
    }

    setTargetTitle(targetRec.testTitle);
    setBaseTitle(preferredBase);
  }, [sortedRecords, compareSelection, activeTestTitle]);

  const baseRecord = useMemo(
    () => sortedRecords.find((r) => r.testTitle === baseTitle) || null,
    [sortedRecords, baseTitle]
  );

  const targetRecord = useMemo(
    () => sortedRecords.find((r) => r.testTitle === targetTitle) || null,
    [sortedRecords, targetTitle]
  );

  const handleBaseChange = (nextBase: string) => {
    setSaveMessage(null);
    if (nextBase === targetTitle && baseTitle) {
      setTargetTitle(baseTitle);
    }
    setBaseTitle(nextBase);
  };

  const handleTargetChange = (nextTarget: string) => {
    setSaveMessage(null);
    if (nextTarget === baseTitle && targetTitle) {
      setBaseTitle(targetTitle);
    }
    setTargetTitle(nextTarget);
  };

  const handleSwap = () => {
    if (!baseTitle || !targetTitle) return;
    setSaveMessage(null);
    setBaseTitle(targetTitle);
    setTargetTitle(baseTitle);
  };

  const growthRate = useMemo(
    () => calculateRateDeltaAgainstBaseline(targetRecord, baseRecord),
    [targetRecord, baseRecord]
  );

  const subjectRows = useMemo(
    () => calculatePerSubjectComparison(baseRecord, targetRecord, allSubjects),
    [baseRecord, targetRecord, allSubjects]
  );

  const isTargetPublished = useMemo(() => {
    if (!targetRecord) return false;
    const sched = periodicTests.find(
      (p) => p.title.trim() === targetRecord.testTitle.trim()
    );
    return Boolean(sched?.isPublished);
  }, [periodicTests, targetRecord]);

  const existingRegistration = targetRecord?.registeredGrowth ?? null;
  const isCurrentPairRegistered = Boolean(
    existingRegistration &&
      baseRecord &&
      targetRecord &&
      existingRegistration.baseTestTitle.trim() === baseRecord.testTitle.trim() &&
      existingRegistration.targetTestTitle.trim() === targetRecord.testTitle.trim() &&
      growthRate !== null &&
      Math.abs(existingRegistration.growthRate - growthRate) < 0.05
  );

  const handleRegister = async () => {
    if (!baseRecord || !targetRecord || isSaving) return;
    setIsSaving(true);
    setSaveMessage(null);
    const res = await registerGrowthForRanking(baseRecord.testTitle, targetRecord.testTitle);
    setIsSaving(false);
    if (res.success && res.registration) {
      setActiveTestTitle(targetRecord.testTitle);
      setSaveMessage({
        type: 'success',
        text: `「${targetRecord.testTitle}」の成長率（${formatSignedRate(res.registration.growthRate)}）をランキングに登録しました！`,
      });
    } else {
      setSaveMessage({
        type: 'error',
        text: res.error || '成長率の登録に失敗しました。',
      });
    }
  };

  if (sortedRecords.length < 2) {
    return (
      <div className="space-y-5">
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/90 shadow-xs text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#f4f8f5] border border-[#1c603a]/20 text-[#1c603a] flex items-center justify-center mx-auto">
            <GitCompare className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-black text-slate-900">テスト比較・成長率ランキング登録</h2>
            <p className="text-xs sm:text-sm font-semibold text-stone-500 max-w-md mx-auto leading-relaxed">
              テスト同士を比較するには、2回分以上のテスト記録が必要です。まずは成績ページからテスト結果を登録してください。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCurrentTab('home')}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs sm:text-sm font-black shadow-xs transition-colors cursor-pointer"
          >
            <BarChart3 className="w-4 h-4" />
            <span>成績ページで点数を記録する</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  const baseMax = baseRecord ? resolveRecordMaxScore(baseRecord) : 100;
  const targetMax = targetRecord ? resolveRecordMaxScore(targetRecord) : 100;
  const baseRate = baseRecord ? calcRatePercent(baseRecord.totalScore, baseMax) ?? 0 : 0;
  const targetRate = targetRecord ? calcRatePercent(targetRecord.totalScore, targetMax) ?? 0 : 0;
  const baseAvg = baseRecord ? getRecordSubjectAverage(baseRecord) : 0;
  const targetAvg = targetRecord ? getRecordSubjectAverage(targetRecord) : 0;

  const isPositive = growthRate !== null && growthRate > 0.05;
  const isNegative = growthRate !== null && growthRate < -0.05;

  return (
    <div className="space-y-5">
      {/* Intro Banner */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1c603a] text-white flex items-center justify-center shrink-0 shadow-xs">
              <GitCompare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900">
                テスト比較・成長率ランキング登録
              </h2>
              <p className="text-xs font-semibold text-stone-500 mt-0.5">
                過去のテストと今回のテストの得点率を比較し、成長度ランキングに掲載する成長率を選べます
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (targetRecord) setActiveTestTitle(targetRecord.testTitle);
              setCurrentTab('home');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#f4f8f5] hover:bg-[#e7f1ea] text-[#1c603a] border border-[#1c603a]/20 text-xs font-black transition-colors cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>成績・ランキングへ</span>
          </button>
        </div>

        {/* Area 1: Two Test Selectors */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-end">
          <label className="block bg-[#fdfbf7] rounded-2xl p-3.5 border border-stone-200/90">
            <span className="block text-[11px] font-black text-stone-500 mb-1.5">
              基準テスト（過去のテスト）
            </span>
            <select
              aria-label="基準テスト（過去のテスト）"
              value={baseTitle}
              onChange={(e) => handleBaseChange(e.target.value)}
              className="w-full text-sm font-black text-slate-900 bg-white border border-stone-300 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#1c603a] cursor-pointer"
            >
              {sortedRecords.map((rec) => {
                const avg = getRecordSubjectAverage(rec).toFixed(1);
                return (
                  <option key={`base-${rec.id || rec.testTitle}`} value={rec.testTitle}>
                    {rec.testTitle}（平均{avg}点）
                  </option>
                );
              })}
            </select>
          </label>

          <button
            type="button"
            onClick={handleSwap}
            className="mx-auto w-10 h-10 rounded-2xl bg-stone-100 hover:bg-[#f4f8f5] text-stone-600 hover:text-[#1c603a] border border-stone-200 flex items-center justify-center transition-colors cursor-pointer shrink-0 md:mb-2.5"
            title="基準テストと対象テストを入れ替える"
            aria-label="基準テストと対象テストを入れ替える"
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>

          <label className="block bg-[#f4f8f5] rounded-2xl p-3.5 border border-[#1c603a]/30">
            <span className="block text-[11px] font-black text-[#1c603a] mb-1.5">
              対象テスト（今回のテスト）
            </span>
            <select
              aria-label="対象テスト（今回のテスト）"
              value={targetTitle}
              onChange={(e) => handleTargetChange(e.target.value)}
              className="w-full text-sm font-black text-slate-900 bg-white border border-[#1c603a]/40 rounded-xl px-3 py-2.5 focus:outline-none focus:border-[#1c603a] cursor-pointer"
            >
              {sortedRecords.map((rec) => {
                const avg = getRecordSubjectAverage(rec).toFixed(1);
                return (
                  <option key={`target-${rec.id || rec.testTitle}`} value={rec.testTitle}>
                    {rec.testTitle}（平均{avg}点）
                  </option>
                );
              })}
            </select>
          </label>
        </div>
      </div>

      {/* Area 2: Comparison Summary Card + Ranking Registration */}
      {baseRecord && targetRecord && growthRate !== null && (
        <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-5">
          {/* Growth Rate Hero Box */}
          <div className="bg-[#fdfbf7] rounded-3xl p-5 sm:p-6 border border-stone-200/90 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#1c603a] text-[11px] font-black">
              <Sparkles className="w-3.5 h-3.5" />
              <span>総合得点率の上昇率（成長率）</span>
            </div>
            <div
              className={`text-4xl sm:text-5xl font-black tabular-nums tracking-tight ${
                isPositive
                  ? 'text-[#1c603a]'
                  : isNegative
                  ? 'text-rose-600'
                  : 'text-slate-800'
              }`}
            >
              {formatSignedRate(growthRate)}
            </div>
            <p className="text-xs font-bold text-stone-500 flex items-center justify-center gap-1.5 flex-wrap">
              <span className="text-slate-700 font-black">{baseRecord.testTitle}</span>
              <ArrowRight className="w-3.5 h-3.5 text-stone-400" />
              <span className="text-[#1c603a] font-black">{targetRecord.testTitle}</span>
            </p>
          </div>

          {/* Side-by-side Totals / Rates / Averages */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Base Test Card */}
            <div className="bg-[#fdfbf7] rounded-2xl p-4 sm:p-5 border border-stone-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-stone-500 bg-stone-200/70 px-2.5 py-0.5 rounded-lg">
                  基準テスト
                </span>
                <span className="text-xs font-black text-slate-700 truncate">
                  {baseRecord.testTitle}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="bg-white rounded-xl p-2.5 border border-stone-200/70">
                  <span className="block text-[10px] font-bold text-stone-400">合計 / 満点</span>
                  <span className="block text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
                    {baseRecord.totalScore}
                    <span className="text-[11px] font-bold text-stone-400">/{baseMax}</span>
                  </span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-stone-200/70">
                  <span className="block text-[10px] font-bold text-stone-400">総合得点率</span>
                  <span className="block text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
                    {baseRate.toFixed(1)}%
                  </span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-stone-200/70">
                  <span className="block text-[10px] font-bold text-stone-400">全教科平均</span>
                  <span className="block text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
                    {baseAvg.toFixed(1)}点
                  </span>
                </div>
              </div>
            </div>

            {/* Target Test Card */}
            <div className="bg-[#f4f8f5] rounded-2xl p-4 sm:p-5 border border-[#1c603a]/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-white bg-[#1c603a] px-2.5 py-0.5 rounded-lg">
                  対象テスト
                </span>
                <span className="text-xs font-black text-[#1c603a] truncate">
                  {targetRecord.testTitle}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="bg-white rounded-xl p-2.5 border border-[#1c603a]/20">
                  <span className="block text-[10px] font-bold text-stone-400">合計 / 満点</span>
                  <span className="block text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
                    {targetRecord.totalScore}
                    <span className="text-[11px] font-bold text-stone-400">/{targetMax}</span>
                  </span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#1c603a]/20">
                  <span className="block text-[10px] font-bold text-stone-400">総合得点率</span>
                  <span className="block text-sm sm:text-base font-black text-[#1c603a] tabular-nums mt-0.5">
                    {targetRate.toFixed(1)}%
                  </span>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-[#1c603a]/20">
                  <span className="block text-[10px] font-bold text-stone-400">全教科平均</span>
                  <span className="block text-sm sm:text-base font-black text-slate-900 tabular-nums mt-0.5">
                    {targetAvg.toFixed(1)}点
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Registration Button & Badge */}
          <div className="pt-2 border-t border-stone-100 flex flex-col items-center gap-3">
            <div className="flex flex-wrap items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={handleRegister}
                disabled={isSaving}
                className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-sm font-black shadow-sm transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <Trophy className="w-4 h-4" />
                <span>
                  {isSaving ? '登録中...' : 'この成長率をランキングに登録する'}
                </span>
              </button>

              {isCurrentPairRegistered && (
                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-emerald-50 text-[#1c603a] border border-emerald-200 text-xs font-black">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>✓ ランキング登録済み</span>
                </span>
              )}
            </div>

            {existingRegistration && !isCurrentPairRegistered && (
              <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-1.5 rounded-xl text-center">
                現在「{existingRegistration.baseTestTitle}」比（
                {formatSignedRate(existingRegistration.growthRate)}
                ）が登録済みです。登録すると対象テストの成長率が上書き更新されます。
              </p>
            )}

            <p className="text-[11px] font-semibold text-stone-500 text-center">
              {isTargetPublished
                ? `「${targetRecord.testTitle}」は現在公開中のため、登録した成長率は TAB 3（成長度ランキング）に反映されます。`
                : `「${targetRecord.testTitle}」は現在集計中（非公開）です。登録内容は保存され、管理者が公開すると TAB 3 に掲載されます。`}
            </p>

            {saveMessage && (
              <div
                role="status"
                className={`w-full max-w-xl px-4 py-3 rounded-2xl text-xs font-black flex items-center justify-center gap-2 border ${
                  saveMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-[#1c603a]'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {saveMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{saveMessage.text}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Area 3: Per-Subject Horizontal Card Comparison List */}
      {baseRecord && targetRecord && (
        <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                教科別の得点率比較
              </h3>
              <p className="text-xs font-semibold text-stone-500 mt-0.5">
                各教科の得点率（%）と前回からの変化を一覧で確認できます
              </p>
            </div>
            <span className="text-xs font-black text-[#1c603a] bg-[#f4f8f5] border border-[#1c603a]/20 px-3 py-1 rounded-xl shrink-0">
              {subjectRows.length}教科
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {subjectRows.map((row) => {
              const badge = getSubjectBadgeStyle(row.subjectKey);
              const isRowPositive = row.rateDiff !== null && row.rateDiff > 0.05;
              const isRowNegative = row.rateDiff !== null && row.rateDiff < -0.05;

              return (
                <div
                  key={row.subjectKey}
                  className="bg-[#fdfbf7] rounded-2xl p-3.5 sm:px-5 sm:py-4 border border-stone-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  {/* Subject Identity */}
                  <div className="flex items-center gap-3 min-w-[130px]">
                    <span
                      className={`text-[10px] font-black px-2 py-1 rounded-lg border shrink-0 ${badge.badgeClass}`}
                    >
                      {badge.code}
                    </span>
                    <span className="text-sm sm:text-base font-black text-slate-900">
                      {row.subjectLabel}
                    </span>
                  </div>

                  {/* Base Rate -> Target Rate */}
                  <div className="flex items-center justify-between sm:justify-center gap-3 sm:gap-5 flex-1">
                    <div className="text-left sm:text-center min-w-[88px]">
                      <span className="block text-[10px] font-bold text-stone-400">
                        基準テスト
                      </span>
                      {row.baseRate !== null ? (
                        <>
                          <span className="block text-base sm:text-lg font-black text-slate-800 tabular-nums">
                            {row.baseRate.toFixed(1)}%
                          </span>
                          <span className="block text-[10px] font-bold text-stone-400 tabular-nums">
                            {row.baseScore}/{row.baseMaxScore}点
                          </span>
                        </>
                      ) : (
                        <span className="block text-xs font-bold text-stone-400 mt-0.5">
                          対象外
                        </span>
                      )}
                    </div>

                    <ArrowRight className="w-4 h-4 text-stone-400 shrink-0" />

                    <div className="text-right sm:text-center min-w-[88px]">
                      <span className="block text-[10px] font-bold text-[#1c603a]">
                        対象テスト
                      </span>
                      {row.targetRate !== null ? (
                        <>
                          <span className="block text-base sm:text-lg font-black text-slate-900 tabular-nums">
                            {row.targetRate.toFixed(1)}%
                          </span>
                          <span className="block text-[10px] font-bold text-stone-400 tabular-nums">
                            {row.targetScore}/{row.targetMaxScore}点
                          </span>
                        </>
                      ) : (
                        <span className="block text-xs font-bold text-stone-400 mt-0.5">
                          対象外
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Rate Difference Badge */}
                  <div className="flex sm:justify-end">
                    {row.rateDiff !== null ? (
                      <span
                        className={`inline-flex items-center justify-center min-w-[84px] px-3 py-1.5 rounded-xl text-xs sm:text-sm font-black tabular-nums border ${
                          isRowPositive
                            ? 'bg-emerald-50 text-[#1c603a] border-emerald-200'
                            : isRowNegative
                            ? 'bg-rose-50 text-rose-600 border-rose-200'
                            : 'bg-stone-100 text-slate-700 border-stone-200'
                        }`}
                      >
                        {formatSignedRate(row.rateDiff)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-center min-w-[84px] px-3 py-1.5 rounded-xl text-xs font-bold bg-stone-100 text-stone-400 border border-stone-200">
                        ---
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
