import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  PUBLIC_TOP_LIMIT,
  calcSubjectAverage,
  formatSignedRate,
  getComparableBaselineRecords,
  getDefaultComparableBaselineRecord,
  calculateRateDeltaAgainstBaseline,
  getRecordSubjectAverage,
} from '../utils/privacyRankings';
import { TrendingUp, Award, Edit3, Lock, BookOpen } from 'lucide-react';

interface Props {
  onOpenScoreInput: () => void;
}

export const PersonalStandingCard: React.FC<Props> = ({ onOpenScoreInput }) => {
  const {
    currentStudent,
    personalStanding,
    activeTestTitle,
    isActiveTestPublished,
    myAllRecords,
    openComparePage,
  } = useApp();

  const myActiveRecord = useMemo(() => {
    const trimmed = activeTestTitle.trim();
    if (!trimmed) return null;
    return myAllRecords.find((r) => r.testTitle.trim() === trimmed) || null;
  }, [myAllRecords, activeTestTitle]);

  const comparableRecords = useMemo(
    () => getComparableBaselineRecords(myActiveRecord, myAllRecords),
    [myActiveRecord, myAllRecords]
  );

  const defaultBaselineRecord = useMemo(
    () => getDefaultComparableBaselineRecord(myActiveRecord, myAllRecords),
    [myActiveRecord, myAllRecords]
  );

  const registeredBaseTitle = myActiveRecord?.registeredGrowth?.baseTestTitle || '';

  const [selectedBaselineTitle, setSelectedBaselineTitle] = useState<string>(
    () => registeredBaseTitle || defaultBaselineRecord?.testTitle || ''
  );

  useEffect(() => {
    if (
      registeredBaseTitle &&
      comparableRecords.some((rec) => rec.testTitle === registeredBaseTitle)
    ) {
      setSelectedBaselineTitle(registeredBaseTitle);
      return;
    }
    const stillValid = comparableRecords.some(
      (rec) => rec.testTitle === selectedBaselineTitle
    );
    if (!stillValid) {
      setSelectedBaselineTitle(defaultBaselineRecord?.testTitle || '');
    }
  }, [activeTestTitle, registeredBaseTitle, comparableRecords, defaultBaselineRecord, selectedBaselineTitle]);

  if (!currentStudent) return null;

  const selectedBaselineRecord =
    comparableRecords.find((rec) => rec.testTitle === selectedBaselineTitle) ||
    defaultBaselineRecord ||
    null;

  const selectableRateDelta = calculateRateDeltaAgainstBaseline(
    myActiveRecord,
    selectedBaselineRecord
  );

  const hasScore =
    personalStanding.totalMaxScore !== undefined ||
    personalStanding.rank > 0 ||
    personalStanding.totalScore > 0;
  const hasComparableBaseline = comparableRecords.length > 0 && selectableRateDelta !== null;
  const effectiveGrowthDelta = selectableRateDelta ?? 0;
  const isPositiveGrowth = hasComparableBaseline && effectiveGrowthDelta > 0.05;
  const isNegativeGrowth = hasComparableBaseline && effectiveGrowthDelta < -0.05;
  const totalMaxScore = personalStanding.totalMaxScore || 500;
  const scoreRate =
    personalStanding.scoreRate !== undefined
      ? personalStanding.scoreRate
      : Math.round((personalStanding.totalScore / totalMaxScore) * 1000) / 10;
  const averageScore =
    personalStanding.averageScore !== undefined
      ? personalStanding.averageScore
      : calcSubjectAverage(
          personalStanding.totalScore,
          personalStanding.subjectCount || Math.max(1, Math.round(totalMaxScore / 100))
        );
  const averageScoreLabel = averageScore.toFixed(1);

  const rankDisplay =
    isActiveTestPublished && personalStanding.rank > 0
      ? `${personalStanding.rank}位`
      : '集計中';
  const totalCount = isActiveTestPublished
    ? Math.max(personalStanding.totalParticipants, hasScore ? 1 : 0)
    : 0;

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs relative overflow-hidden">
      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4 border-b border-stone-100">
        <div className="flex items-center gap-3">
          <span
            className={`w-11 h-11 rounded-2xl flex items-center justify-center text-white font-black shadow-xs shrink-0 ${
              currentStudent.role === 'teacher' || currentStudent.role === 'admin'
                ? 'text-xs'
                : 'text-base'
            }`}
            style={{ backgroundColor: currentStudent.avatarColor }}
          >
            {currentStudent.role === 'admin'
              ? '管理'
              : currentStudent.role === 'teacher'
              ? '先生'
              : currentStudent.attendanceNumber}
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-black text-slate-900 text-lg">
                {currentStudent.nickname}
              </span>
              <span className="text-xs text-stone-500 font-bold bg-stone-100 px-2 py-0.5 rounded-md">
                {currentStudent.role === 'admin'
                  ? '管理者アカウント'
                  : currentStudent.role === 'teacher'
                  ? '先生用アカウント'
                  : `出席番号 ${currentStudent.attendanceNumber}番`}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-[#1c603a] bg-[#f4f8f5] border border-[#1c603a]/20 px-2 py-0.5 rounded-md">
                <Lock className="w-3 h-3" />
                <span>非公開 · ログイン中の本人のみ表示</span>
              </span>
            </div>
            <div className="text-[11px] text-[#1c603a] font-extrabold tracking-wide mt-0.5 flex items-center gap-1">
              <span>◎ 1-8 SITE</span>
              <span aria-hidden="true">·</span>
              <span>マイスコアレポート</span>
            </div>
          </div>
        </div>

        <button
          onClick={onOpenScoreInput}
          className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs transition-all cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>点数を入力・変更</span>
        </button>
      </div>

      {/* Explicit Personal Standing Banner (Visible ONLY to Logged-in User) */}
      {hasScore && (
        <div className="mb-4 px-4 py-3 rounded-2xl bg-[#f4f8f5] border border-[#1c603a]/25 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-slate-900 tabular-nums">
            <Lock className="w-4 h-4 text-[#1c603a] shrink-0" />
            {isActiveTestPublished ? (
              <span>
                あなたの記録：
                <span className="text-[#1c603a] text-base">{personalStanding.totalScore}点</span>
                （現在 <span className="text-[#1c603a]">{rankDisplay}</span> / 記録数 {totalCount}件中 · 全教科平均：<span className="text-[#1c603a]">{averageScoreLabel}点</span>）
              </span>
            ) : (
              <span>
                あなたの記録：
                <span className="text-[#1c603a] text-base">{personalStanding.totalScore}点</span>
                （全教科平均：<span className="text-[#1c603a]">{averageScoreLabel}点</span> · 得点率 <span className="text-[#1c603a]">{scoreRate}%</span>）
              </span>
            )}
          </div>
          {!isActiveTestPublished ? (
            <span className="text-[11px] font-bold text-amber-800">
              ※ 順位・全体ランキングは管理者が公開するまで非表示です
            </span>
          ) : (
            personalStanding.rank > PUBLIC_TOP_LIMIT && (
              <span className="text-[11px] font-bold text-stone-600">
                ※ 全体公開ランキングは上位{PUBLIC_TOP_LIMIT}名のみ表示（あなたの順位は本人のみ確認可能）
              </span>
            )
          )}
        </div>
      )}

      {hasScore ? (
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Card 1: 総合順位 */}
            <div className="bg-[#fdfbf7] rounded-2xl p-4 border border-stone-200/80 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-stone-500 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-amber-100 flex items-center justify-center text-amber-700">
                    <Award className="w-4 h-4" />
                  </div>
                  <span className="font-black text-slate-800 text-xs">総合順位</span>
                </div>
                {isActiveTestPublished && (
                  <span className="text-[11px] font-bold text-stone-400">
                    {totalCount}件中
                  </span>
                )}
              </div>
              <div>
                {!isActiveTestPublished ? (
                  <>
                    <div className="text-lg font-black text-amber-700 mt-1">
                      集計中（公開待ち）
                    </div>
                    <p className="text-[11px] text-stone-500 font-bold mt-1.5">
                      ◎ 管理者が公開するとクラス内順位が表示されます
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-3xl font-black text-slate-900 tabular-nums">
                        {personalStanding.rank > 0 ? personalStanding.rank : '-'}
                      </span>
                      <span className="text-xs font-black text-slate-600">位</span>
                    </div>
                    <p className="text-[11px] text-[#1c603a] font-extrabold mt-1.5 flex items-center gap-1">
                      {personalStanding.rank > 0 && totalCount > 0 ? (
                        <span>◎ 上位 {Math.round((personalStanding.rank / totalCount) * 100)}% 以内</span>
                      ) : (
                        <span>◎ 順位を集計しています</span>
                      )}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Card 2: 成長度（比較対象テストを手動選択可能） */}
            <div className="bg-[#fdfbf7] rounded-2xl p-4 border border-stone-200/80 shadow-2xs flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <span className="font-black text-slate-800 text-xs">成長度（比較選択）</span>
                </div>
                {isActiveTestPublished && personalStanding.growthRank && (
                  <span className="text-[11px] font-extrabold text-[#1c603a]">
                    上昇率 {personalStanding.growthRank}位
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                  {hasComparableBaseline ? (
                    <span
                      className={`text-3xl font-black tabular-nums ${
                        isPositiveGrowth
                          ? 'text-[#1c603a]'
                          : isNegativeGrowth
                          ? 'text-rose-600'
                          : 'text-slate-800'
                      }`}
                    >
                      {formatSignedRate(effectiveGrowthDelta)}
                    </span>
                  ) : (
                    <span className="text-2xl font-black text-stone-400 tabular-nums">
                      ---
                    </span>
                  )}
                </div>

                <div className="mt-2.5 space-y-2.5">
                  {hasComparableBaseline ? (
                    <>
                      <label className="block">
                        <span className="text-[10px] font-black text-stone-500 flex items-center justify-between gap-1 mb-1">
                          <span>比較対象のテストを選択</span>
                          {myActiveRecord?.registeredGrowth && (
                            <span className="text-[10px] font-black text-[#1c603a]">
                              {selectedBaselineRecord?.testTitle ===
                              myActiveRecord.registeredGrowth.baseTestTitle
                                ? '✓ 登録中の基準'
                                : '別テスト登録中'}
                            </span>
                          )}
                        </span>
                        <select
                          aria-label="比較対象のテストを選択"
                          value={selectedBaselineRecord?.testTitle || ''}
                          onChange={(e) => setSelectedBaselineTitle(e.target.value)}
                          className="w-full text-[11px] font-bold text-slate-800 bg-white border border-stone-300 rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-[#1c603a] cursor-pointer"
                        >
                          {comparableRecords.map((rec) => {
                            const avg = getRecordSubjectAverage(rec).toFixed(1);
                            return (
                              <option key={rec.id || rec.testTitle} value={rec.testTitle}>
                                {rec.testTitle} (平均{avg}点)
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          openComparePage(activeTestTitle, selectedBaselineRecord?.testTitle)
                        }
                        className={`w-full py-3.5 px-4 rounded-xl text-white text-sm sm:text-base font-bold shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 transition-all duration-150 cursor-pointer flex flex-col items-center justify-center text-center ${
                          myActiveRecord?.registeredGrowth
                            ? 'bg-gradient-to-r from-[#155331] to-[#1c603a] hover:from-[#124529] hover:to-[#175131] ring-2 ring-emerald-200/80'
                            : 'bg-gradient-to-r from-[#1c603a] to-[#247a4a] hover:from-[#164d2e] hover:to-[#1c603a]'
                        }`}
                      >
                        {myActiveRecord?.registeredGrowth ? (
                          <>
                            <span className="leading-snug">
                              ✅ 登録済み（比較ページで変更）
                            </span>
                            <span className="text-[11px] font-bold text-emerald-100 mt-0.5 leading-tight">
                              基準：{myActiveRecord.registeredGrowth.baseTestTitle}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="leading-snug">
                              📊 比較してランキングに登録する
                            </span>
                            <span className="text-[11px] font-bold text-emerald-100 mt-0.5 leading-tight">
                              教科別の得点率推移を確認して登録 →
                            </span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <p className="text-[11px] text-stone-500 font-bold mt-1">
                      比較データなし（他回の記録を追加すると比較できます）
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Card 3: 合計得点 */}
            <div className="bg-[#fdfbf7] rounded-2xl p-4 border border-stone-200/80 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-stone-500 mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-sky-100 flex items-center justify-center text-sky-700">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <span className="font-black text-slate-800 text-xs">合計得点</span>
                </div>
                <span className="text-[11px] font-black text-[#1c603a] tabular-nums">
                  得点率 {scoreRate}%
                </span>
              </div>
              <div>
                <div className="flex items-baseline gap-1.5 mt-1 flex-wrap">
                  <span className="text-3xl font-black text-slate-900 tabular-nums">
                    {personalStanding.totalScore}
                  </span>
                  <span className="text-xs font-black text-slate-500 tabular-nums">
                    / {totalMaxScore}点満点
                  </span>
                </div>
                <div className="text-[11px] text-[#1c603a] font-black mt-1 tabular-nums">
                  全教科平均：{averageScoreLabel}点
                </div>
                {isActiveTestPublished && (
                  <div className="text-[11px] text-stone-500 font-bold mt-0.5 flex items-center gap-1.5 tabular-nums">
                    {personalStanding.classAverage !== undefined && (
                      <>
                        <span>TOP {PUBLIC_TOP_LIMIT}平均: {personalStanding.classAverage}点</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>最高: {personalStanding.classMax ?? personalStanding.totalScore}点</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Compact Full-Width Guidance Bar for Test Comparison & Ranking Registration */}
          {hasComparableBaseline && (
            <div className="px-4 py-3 rounded-2xl bg-[#f4f8f5] border border-[#1c603a]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-slate-800">
                <TrendingUp className="w-4 h-4 text-[#1c603a] shrink-0" />
                {myActiveRecord?.registeredGrowth ? (
                  <span>
                    成長度ランキングに登録済みです（基準：
                    <span className="text-[#1c603a]">
                      {myActiveRecord.registeredGrowth.baseTestTitle}
                    </span>
                    ）
                  </span>
                ) : (
                  <span>
                    過去のテストと詳しく比較して「成長度ランキング」に登録できます
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  openComparePage(activeTestTitle, selectedBaselineRecord?.testTitle)
                }
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs sm:text-sm font-black shadow-xs hover:shadow-sm transition-all cursor-pointer shrink-0 text-center"
              >
                {myActiveRecord?.registeredGrowth
                  ? '✅ 比較・登録内容を変更 →'
                  : '比較・ランキング登録へ →'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-[#fdfbf7] rounded-2xl p-6 text-center border border-stone-200/80">
          <div className="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center mx-auto mb-2 text-stone-500">
            <Lock className="w-5 h-5" />
          </div>
          <p className="text-sm font-black text-slate-800">
            {activeTestTitle
              ? `${activeTestTitle} の点数がまだ登録されていません`
              : '定期テストがまだ登録されていません'}
          </p>
          <p className="text-xs text-stone-500 font-medium mt-1">
            {isActiveTestPublished
              ? `点数を記録すると、あなた専用の順位（記録数 ${personalStanding.totalParticipants}件中）と成長度が表示されます。`
              : '点数を記録すると、あなたの合計得点・全教科平均・成長度を確認できます。'}
          </p>
          <button
            onClick={onOpenScoreInput}
            className="mt-3.5 px-5 py-2.5 text-xs font-black text-white bg-[#1c603a] hover:bg-[#154a2c] rounded-2xl transition-colors cursor-pointer shadow-xs"
          >
            今すぐ点数を記録する
          </button>
        </div>
      )}
    </div>
  );
};
