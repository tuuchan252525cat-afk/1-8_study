import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { PersonalStandingCard } from './PersonalStandingCard';
import { ScoreInputModal } from './ScoreInputModal';
import { PUBLIC_TOP_LIMIT, calcSubjectAverage, formatSignedRate } from '../utils/privacyRankings';
import { Plus, Award, Trophy, ShieldCheck, Clock, RefreshCw } from 'lucide-react';

export const ScoreManagementView: React.FC = () => {
  const {
    availableTestTitles,
    activeTestTitle,
    setActiveTestTitle,
    isActiveTestPublished,
    anonymousRankings,
    anonymousGrowthRankings,
    topScoreSummary,
    personalStanding,
    refreshScoresData,
    openComparePage,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'ranks' | 'comparison' | 'growth'>('ranks');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshScoresData();
    } finally {
      setIsRefreshing(false);
    }
  };

  const isPubliclyOpen = Boolean(activeTestTitle) && isActiveTestPublished;

  // Defensive UI-level guard: never render rank > PUBLIC_TOP_LIMIT or unpublished entries in DOM
  const visibleTopRankings = isPubliclyOpen
    ? anonymousRankings
        .filter((item) => item.rank >= 1 && item.rank <= PUBLIC_TOP_LIMIT)
        .slice(0, PUBLIC_TOP_LIMIT)
    : [];

  const visibleTopGrowthRankings = isPubliclyOpen
    ? anonymousGrowthRankings
        .filter((item) => item.rank >= 1 && item.rank <= PUBLIC_TOP_LIMIT)
        .slice(0, PUBLIC_TOP_LIMIT)
    : [];

  const totalRecordCount = isPubliclyOpen
    ? Math.max(personalStanding.totalParticipants, visibleTopRankings.length)
    : 0;

  return (
    <div className="space-y-6">
      {/* 1. Private Personal Standing Card (Visible ONLY to Logged-in User) */}
      <PersonalStandingCard onOpenScoreInput={() => setIsModalOpen(true)} />

      {/* 2. Main TOP-N Public Rankings & Summary Section */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-6">
        {/* Test Selector and Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-100">
          <div>
            <span className="block text-[11px] font-black text-stone-400 uppercase tracking-wider mb-1">
              TARGET TEST
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={activeTestTitle}
                onChange={(e) => setActiveTestTitle(e.target.value)}
                disabled={availableTestTitles.length === 0}
                className="text-sm font-black text-slate-900 bg-[#fdfbf7] border border-stone-300 rounded-2xl py-2 px-3.5 focus:outline-none focus:border-[#1c603a] cursor-pointer shadow-2xs disabled:opacity-60"
              >
                {availableTestTitles.length === 0 ? (
                  <option value="">登録されているテストがありません</option>
                ) : (
                  availableTestTitles.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))
                )}
              </select>
              {activeTestTitle && !isActiveTestPublished ? (
                <span className="text-xs text-amber-800 font-black bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl">
                  集計中（非公開）
                </span>
              ) : (
                <span className="text-xs text-stone-500 font-bold bg-stone-100 px-2.5 py-1 rounded-xl tabular-nums">
                  {totalRecordCount}件の記録
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black transition-all cursor-pointer border border-stone-200 disabled:opacity-60"
              title="最新のテスト日程・順位を取得"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#1c603a] ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>更新</span>
            </button>

            <button
              onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white border border-stone-300 hover:border-[#1c603a] text-slate-900 hover:text-[#1c603a] text-xs font-black transition-all cursor-pointer shadow-2xs"
            >
              <Plus className="w-4 h-4 text-[#1c603a]" />
              <span>点数を記録・追加</span>
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            onClick={() => setActiveTab('ranks')}
            className={`py-3 px-2 sm:px-4 rounded-2xl border-2 transition-all cursor-pointer text-center ${
              activeTab === 'ranks'
                ? 'border-[#1c603a] bg-[#1c603a] text-white shadow-xs'
                : 'border-stone-200 bg-white hover:bg-stone-50 text-slate-700'
            }`}
          >
            <span className="block text-[10px] font-black tracking-wider uppercase opacity-80">
              TAB 1
            </span>
            <span className="block text-xs sm:text-sm font-black mt-0.5 truncate">
              総合順位表
            </span>
          </button>

          <button
            onClick={() => setActiveTab('comparison')}
            className={`py-3 px-2 sm:px-4 rounded-2xl border-2 transition-all cursor-pointer text-center ${
              activeTab === 'comparison'
                ? 'border-[#1c603a] bg-[#1c603a] text-white shadow-xs'
                : 'border-stone-200 bg-white hover:bg-stone-50 text-slate-700'
            }`}
          >
            <span className="block text-[10px] font-black tracking-wider uppercase opacity-80">
              TAB 2
            </span>
            <span className="block text-xs sm:text-sm font-black mt-0.5 truncate">
              上位スコア比較
            </span>
          </button>

          <button
            onClick={() => setActiveTab('growth')}
            className={`py-3 px-2 sm:px-4 rounded-2xl border-2 transition-all cursor-pointer text-center ${
              activeTab === 'growth'
                ? 'border-[#1c603a] bg-[#1c603a] text-white shadow-xs'
                : 'border-stone-200 bg-white hover:bg-stone-50 text-slate-700'
            }`}
          >
            <span className="block text-[10px] font-black tracking-wider uppercase opacity-80">
              TAB 3
            </span>
            <span className="block text-xs sm:text-sm font-black mt-0.5 truncate">
              成長度ランキング
            </span>
          </button>
        </div>

        {/* Tab 1: Anonymous TOP-N Rankings List */}
        {activeTab === 'ranks' && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 mb-3 px-1 font-bold">
              <span className="text-slate-800 flex items-center gap-1">
                <span>◎ 匿名順位一覧（氏名・出席番号は完全非公開）</span>
              </span>
              <span className="text-[#1c603a] bg-[#f4f8f5] border border-[#1c603a]/20 px-2.5 py-0.5 rounded-lg font-black">
                上位{PUBLIC_TOP_LIMIT}名限定公開（TOP {PUBLIC_TOP_LIMIT}）
              </span>
            </div>

            {activeTestTitle && !isActiveTestPublished ? (
              <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-amber-200/80 space-y-3">
                <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <Clock className="w-6 h-6" />
                </div>
                <p className="text-sm font-black text-slate-900">
                  現在、管理者が成績を集計中です。公開されるまでお待ちください
                </p>
                <p className="text-xs text-stone-500 font-medium">
                  ご自身の点数の記録・確認や全教科平均・成長度の確認は上の「マイスコアレポート」からいつでも行えます。
                </p>
              </div>
            ) : visibleTopRankings.length === 0 ? (
              <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-stone-200 space-y-3">
                <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <Award className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-black text-slate-800">
                    {activeTestTitle
                      ? `「${activeTestTitle}」の記録がまだありません`
                      : '定期テストがまだ登録されていません'}
                  </p>
                  <p className="text-xs text-stone-500 mt-1">
                    「点数を記録・追加」ボタンからテスト結果を保存すると、成績上位者のランキングが公開されます。
                  </p>
                </div>
                <button
                  onClick={() => setIsModalOpen(true)}
                  className="px-5 py-2.5 bg-[#1c603a] hover:bg-[#154a2c] text-white font-black text-xs rounded-2xl transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>点数を記録する</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(() => {
                  let userRankShown = false;
                  return visibleTopRankings.map((item, index) => {
                    const itemMax = item.maxScore && item.maxScore > 0 ? item.maxScore : 500;
                    const itemRate =
                      item.scoreRate !== undefined
                        ? item.scoreRate
                        : Math.round((item.score / itemMax) * 1000) / 10;
                    const itemAvg =
                      typeof item.averageScore === 'number'
                        ? item.averageScore
                        : typeof item.subjectCount === 'number' && item.subjectCount >= 1
                          ? calcSubjectAverage(item.score, item.subjectCount)
                          : undefined;

                    const isMatch =
                      personalStanding.rank > 0 &&
                      personalStanding.rank <= PUBLIC_TOP_LIMIT &&
                      personalStanding.rank === item.rank &&
                      personalStanding.totalScore === item.score &&
                      (!personalStanding.totalMaxScore ||
                        !item.maxScore ||
                        personalStanding.totalMaxScore === item.maxScore);
                    const isMyScore = isMatch && !userRankShown;
                    if (isMyScore) userRankShown = true;

                    const isTop3 = item.rank <= 3;

                    return (
                      <div
                        key={`rank-${index}-${item.score}-${itemMax}`}
                        className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center gap-3.5 ${
                          isMyScore
                            ? 'bg-[#f4f8f5] border-[#1c603a] ring-2 ring-[#1c603a]/20 shadow-xs'
                            : 'bg-white hover:bg-[#fdfbf7] border-stone-200/90 shadow-2xs'
                        }`}
                      >
                        <div
                          className={`w-11 h-11 rounded-2xl flex flex-col items-center justify-center font-black text-xs shrink-0 shadow-2xs ${
                            item.rank === 1
                              ? 'bg-amber-400 text-amber-950 ring-2 ring-amber-300'
                              : item.rank === 2
                              ? 'bg-stone-300 text-slate-800'
                              : item.rank === 3
                              ? 'bg-amber-700/20 text-amber-900 border border-amber-600/30'
                              : 'bg-stone-100 text-slate-700 border border-stone-200'
                          }`}
                        >
                          <span className="text-[9px] leading-none opacity-80">RANK</span>
                          <span className="text-sm font-black leading-none mt-0.5">{item.rank}</span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] font-black text-stone-400 uppercase tracking-tight">
                            TOTAL SCORE
                          </div>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                              {item.score}{' '}
                              <span className="text-xs font-bold text-stone-500">
                                / {itemMax}点
                              </span>
                            </span>
                            {isMyScore && (
                              <span className="text-[10px] font-black text-white bg-[#1c603a] px-2 py-0.5 rounded-md">
                                あなた
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-500 font-bold mt-0.5 flex items-center gap-1 flex-wrap tabular-nums">
                            <span>◎ 1年8組</span>
                            <span aria-hidden="true">·</span>
                            <span>得点率 {itemRate}%</span>
                            {itemAvg !== undefined && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#1c603a] font-black">
                                  全教科平均 {itemAvg.toFixed(1)}点
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="w-20 sm:w-28 flex flex-col items-end gap-1 shrink-0">
                          <div className="w-full bg-stone-100 h-2.5 rounded-full overflow-hidden p-0.5 border border-stone-200">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                isMyScore
                                  ? 'bg-[#1c603a]'
                                  : isTop3
                                  ? 'bg-amber-400'
                                  : 'bg-slate-700'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(5, itemRate))}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Top Scorers Comparison & Average Summary (No lower-tier distribution) */}
        {activeTab === 'comparison' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 font-bold bg-[#fdfbf7] p-3.5 rounded-2xl border border-stone-200/80">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#1c603a] shrink-0" />
                <span>
                  ◎ プライバシー保護のため、上位者（TOP {PUBLIC_TOP_LIMIT}）のみのスコア比較と平均点サマリーを表示しています。
                </span>
              </div>
              <span className="text-[#1c603a] bg-[#f4f8f5] border border-[#1c603a]/20 px-2 py-0.5 rounded-lg font-black text-[11px]">
                上位{PUBLIC_TOP_LIMIT}名限定公開（TOP {PUBLIC_TOP_LIMIT}）
              </span>
            </div>

            {activeTestTitle && !isActiveTestPublished ? (
              <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-amber-200/80 space-y-3">
                <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <Clock className="w-5 h-5" />
                </div>
                <p className="text-sm font-black text-slate-900">
                  現在、管理者が成績を集計中です。公開されるまでお待ちください
                </p>
                <p className="text-xs text-stone-500 font-medium">
                  管理者が公開を承認すると、上位{PUBLIC_TOP_LIMIT}名のスコア比較とサマリーが表示されます。
                </p>
              </div>
            ) : !topScoreSummary || visibleTopRankings.length === 0 ? (
              <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-stone-200 space-y-2">
                <div className="w-11 h-11 rounded-full bg-emerald-50 text-[#1c603a] flex items-center justify-center mx-auto">
                  <Trophy className="w-5 h-5" />
                </div>
                <p className="text-sm font-black text-slate-800">
                  {activeTestTitle
                    ? `「${activeTestTitle}」の上位スコアデータがまだありません`
                    : '定期テストがまだ登録されていません'}
                </p>
                <p className="text-xs text-stone-500">
                  点数を記録すると、成績上位者（TOP {PUBLIC_TOP_LIMIT}）の平均点サマリーと比較グラフが表示されます。
                </p>
              </div>
            ) : (
              <>
                {/* Top-N Summary Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-[#fdfbf7] rounded-2xl p-4 border border-stone-200/90 shadow-2xs">
                    <span className="text-[11px] font-black text-stone-500 block">
                      TOP {topScoreSummary.topCount} 平均点
                    </span>
                    <div className="text-2xl font-black text-[#1c603a] mt-1 tabular-nums">
                      {topScoreSummary.topAverageScore}
                      <span className="text-xs font-bold text-stone-500 ml-1">点</span>
                    </div>
                    <span className="text-[11px] font-bold text-stone-500 mt-0.5 block tabular-nums">
                      平均得点率 {topScoreSummary.topAverageRate}%
                    </span>
                  </div>

                  <div className="bg-[#fdfbf7] rounded-2xl p-4 border border-stone-200/90 shadow-2xs">
                    <span className="text-[11px] font-black text-stone-500 block">
                      トップ 1位スコア
                    </span>
                    <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
                      {topScoreSummary.topMaxScore}
                      <span className="text-xs font-bold text-stone-500 ml-1">
                        / {topScoreSummary.topMaxTotal}点
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-amber-700 mt-0.5 block tabular-nums">
                      最高得点率 {topScoreSummary.topMaxRate}%
                    </span>
                  </div>

                  <div className="bg-[#fdfbf7] rounded-2xl p-4 border border-stone-200/90 shadow-2xs">
                    <span className="text-[11px] font-black text-stone-500 block">
                      TOP {topScoreSummary.topCount} ボーダーライン
                    </span>
                    <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
                      {topScoreSummary.topCutoffScore}
                      <span className="text-xs font-bold text-stone-500 ml-1">
                        / {topScoreSummary.topCutoffTotal}点
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-stone-500 mt-0.5 block tabular-nums">
                      入賞ライン {topScoreSummary.topCutoffRate}%
                    </span>
                  </div>
                </div>

                {/* Anonymous Comparison Bars for TOP-N ONLY */}
                <div className="space-y-2.5 pt-1">
                  {(() => {
                    let userBarShown = false;
                    return visibleTopRankings.map((item, idx) => {
                      const itemMax = item.maxScore && item.maxScore > 0 ? item.maxScore : 500;
                      const itemRate =
                        item.scoreRate !== undefined
                          ? item.scoreRate
                          : Math.round((item.score / itemMax) * 1000) / 10;

                      const isMatch =
                        personalStanding.rank > 0 &&
                        personalStanding.rank <= PUBLIC_TOP_LIMIT &&
                        personalStanding.rank === item.rank &&
                        personalStanding.totalScore === item.score;
                      const isMyBar = isMatch && !userBarShown;
                      if (isMyBar) userBarShown = true;

                      return (
                        <div
                          key={`cmp-${idx}-${item.rank}-${item.score}`}
                          className={`p-3.5 rounded-2xl border transition-all ${
                            isMyBar
                              ? 'bg-[#f4f8f5] border-[#1c603a] ring-2 ring-[#1c603a]/20'
                              : 'bg-[#fdfbf7] border-stone-200/80'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-black px-2 py-0.5 rounded-md text-[11px] ${
                                  item.rank === 1
                                    ? 'bg-amber-400 text-amber-950'
                                    : item.rank <= 3
                                    ? 'bg-stone-200 text-slate-800'
                                    : 'bg-stone-100 text-slate-700'
                                }`}
                              >
                                {item.rank}位
                              </span>
                              <span className="font-black text-slate-800">
                                匿名上位メンバー
                              </span>
                              {isMyBar && (
                                <span className="text-[10px] font-black text-white bg-[#1c603a] px-2 py-0.5 rounded-md">
                                  あなた
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-slate-900 font-black text-xs sm:text-sm tabular-nums">
                              {item.score} / {itemMax}点 ({itemRate}%)
                            </span>
                          </div>
                          <div className="w-full bg-stone-200/80 h-3 rounded-full overflow-hidden p-0.5">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                isMyBar
                                  ? 'bg-[#1c603a]'
                                  : item.rank === 1
                                  ? 'bg-amber-400'
                                  : 'bg-slate-700'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(4, itemRate))}%` }}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 3: TOP-N Growth Rankings */}
        {activeTab === 'growth' && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 font-bold mb-3 px-1">
              <span className="text-slate-800">
                ◎ テスト比較ページ登録ベース · 総合得点率上昇ランキング（氏名・出席番号は完全非公開）
              </span>
              <span className="text-[#1c603a] bg-[#f4f8f5] border border-[#1c603a]/20 px-2.5 py-0.5 rounded-lg font-black">
                上位{PUBLIC_TOP_LIMIT}名限定公開（TOP {PUBLIC_TOP_LIMIT}）
              </span>
            </div>

            {activeTestTitle && !isActiveTestPublished ? (
              <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-amber-200/80 space-y-3">
                <div className="w-11 h-11 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <Clock className="w-5 h-5" />
                </div>
                <p className="text-sm font-black text-slate-900">
                  現在、管理者が成績を集計中です。公開されるまでお待ちください
                </p>
                <p className="text-xs text-stone-500 font-medium">
                  ご自身の成長度確認やランキングへの成長率登録は「テスト比較」ページから行えます。
                </p>
              </div>
            ) : visibleTopGrowthRankings.length === 0 ? (
              <div className="p-8 text-center bg-[#fdfbf7] rounded-3xl border border-stone-200 space-y-3">
                <p className="text-sm font-black text-slate-800">
                  比較ページから成長率を登録した生徒のみ表示されます
                </p>
                <p className="text-xs text-stone-500">
                  過去のテストと比較して成長率を登録すると、匿名ランキング（TOP {PUBLIC_TOP_LIMIT}）に掲載されます。
                </p>
                <button
                  type="button"
                  onClick={() => openComparePage(activeTestTitle)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black transition-colors cursor-pointer shadow-xs"
                >
                  <span>📊 テスト比較ページで登録する →</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(() => {
                  let userGrowthShown = false;
                  return visibleTopGrowthRankings.map((item, index) => {
                    const isMatch =
                      personalStanding.growthRank !== undefined &&
                      personalStanding.growthRank <= PUBLIC_TOP_LIMIT &&
                      personalStanding.growthRank === item.rank &&
                      personalStanding.growthRateDelta !== undefined &&
                      Math.abs(personalStanding.growthRateDelta - item.rateDelta) < 0.05;
                    const isMyGrowth = isMatch && !userGrowthShown;
                    if (isMyGrowth) userGrowthShown = true;

                    const isPositiveRate = item.rateDelta > 0.05;
                    const isNegativeRate = item.rateDelta < -0.05;

                    return (
                      <div
                        key={`growth-${index}`}
                        className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center justify-between ${
                          isMyGrowth
                            ? 'bg-[#f4f8f5] border-[#1c603a] ring-2 ring-[#1c603a]/20 shadow-xs'
                            : 'bg-white hover:bg-[#fdfbf7] border-stone-200/90 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-2xl flex flex-col items-center justify-center font-black text-xs shrink-0 ${
                              item.rank === 1
                                ? 'bg-emerald-500 text-white shadow-2xs'
                                : 'bg-stone-100 text-slate-700 border border-stone-200'
                            }`}
                          >
                            <span className="text-[9px] leading-none opacity-80">UP</span>
                            <span className="text-xs font-black leading-none mt-0.5">{item.rank}位</span>
                          </div>

                          <div>
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span
                                className={`text-lg font-black tabular-nums ${
                                  isPositiveRate
                                    ? 'text-[#1c603a]'
                                    : isNegativeRate
                                    ? 'text-rose-600'
                                    : 'text-slate-800'
                                }`}
                              >
                                {formatSignedRate(item.rateDelta)}
                              </span>
                              {isMyGrowth && (
                                <span className="text-[10px] font-black text-white bg-[#1c603a] px-2 py-0.5 rounded-md ml-1">
                                  あなた
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-stone-500 font-bold block mt-0.5">
                              ◎ 登録されたテスト比較による得点率上昇
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Score Input Modal */}
      {isModalOpen && <ScoreInputModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />}
    </div>
  );
};
