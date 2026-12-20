import React, { useState, useEffect, useCallback } from 'react';
import { AdminTestSummary } from '../types';
import { useApp } from '../context/AppContext';
import { PUBLIC_TOP_LIMIT, formatSignedRate } from '../utils/privacyRankings';
import {
  AdminTestRankingsResult,
  sliceAdminRankingRows,
  formatAdminTopCopyText,
  buildAdminRankingsCsv,
} from '../utils/adminRankings';
import {
  Trophy,
  TrendingUp,
  Copy,
  Check,
  Download,
  RefreshCw,
  X,
  Eye,
  EyeOff,
  Lock,
  Loader2,
  AlertCircle,
  Users,
} from 'lucide-react';

interface AdminTopStudentsModalProps {
  test: AdminTestSummary;
  onClose: () => void;
  onPublish?: (test: AdminTestSummary) => Promise<void>;
}

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
};

const toSafeFileSegment = (value: string): string => {
  return (value || 'test').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 48) || 'test';
};

export const AdminTopStudentsModal: React.FC<AdminTopStudentsModalProps> = ({
  test,
  onClose,
  onPublish,
}) => {
  const { isAdmin, fetchAdminTopStudents } = useApp();

  const [result, setResult] = useState<AdminTestRankingsResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showAll, setShowAll] = useState<boolean>(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const loadRankings = useCallback(
    async (forceRefresh = false) => {
      if (!isAdmin) return;
      if (forceRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);
      try {
        const data = await fetchAdminTopStudents(test.title, forceRefresh);
        setResult(data);
      } catch (err: any) {
        setErrorMessage(err?.message || '上位者データの取得に失敗しました。');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAdmin, fetchAdminTopStudents, test.title]
  );

  useEffect(() => {
    loadRankings(false);
  }, [loadRankings]);

  if (!isAdmin) return null;

  const limitCount = showAll ? null : PUBLIC_TOP_LIMIT;
  const visibleScores = result ? sliceAdminRankingRows(result.scoreRows, limitCount) : [];
  const visibleGrowth = result ? sliceAdminRankingRows(result.growthRows, limitCount) : [];

  const handleCopy = async () => {
    if (!result) return;
    const text = formatAdminTopCopyText(
      test.title,
      result.scoreRows,
      result.growthRows,
      limitCount
    );
    const ok = await copyTextToClipboard(text);
    setCopyStatus(ok ? 'copied' : 'failed');
    setTimeout(() => setCopyStatus('idle'), 2400);
  };

  const handleDownloadCsv = () => {
    if (!result || result.scoreRows.length === 0) return;
    const csv = buildAdminRankingsCsv(result.scoreRows, limitCount);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const scopeSuffix = showAll ? '全件' : `上位${PUBLIC_TOP_LIMIT}名`;
    link.href = url;
    link.setAttribute('download', `${toSafeFileSegment(test.title)}_${scopeSuffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePublishClick = async () => {
    if (!onPublish || isPublishing || test.isPublished) return;
    setIsPublishing(true);
    try {
      await onPublish(test);
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-fadeIn overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-top-students-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-stone-200 flex flex-col my-auto"
      >
        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-stone-100 flex items-start justify-between gap-3 sticky top-0 bg-white/95 backdrop-blur-xs z-10 rounded-t-3xl">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#1c603a] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-black">
                  <Lock className="w-3 h-3" />
                  <span>管理者専用 · 公開前チェック</span>
                </span>
                {test.isPublished ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1c603a] text-white text-[10px] font-black">
                    <Eye className="w-3 h-3" />
                    <span>公開中（TOP {PUBLIC_TOP_LIMIT}）</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black">
                    <EyeOff className="w-3 h-3" />
                    <span>非公開（集計中）</span>
                  </span>
                )}
              </div>
              <h2
                id="admin-top-students-title"
                className="text-base sm:text-lg font-black text-slate-900 mt-1 truncate"
              >
                {test.title} — 上位者（出席番号）確認
              </h2>
              <p className="text-[11px] font-semibold text-stone-500 mt-0.5">
                ※ 生徒画面には引き続き氏名・出席番号を一切表示しません（管理者のみ確認可能）。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-stone-400 hover:text-slate-700 hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar: Scope Toggle + Copy + CSV + Refresh */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#fdfbf7] border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex p-1 rounded-xl bg-white border border-stone-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setShowAll(false)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                  !showAll
                    ? 'bg-[#1c603a] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                上位{PUBLIC_TOP_LIMIT}名
              </button>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                  showAll
                    ? 'bg-[#1c603a] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                全件表示{result ? `（${result.totalParticipants}件）` : ''}
              </button>
            </div>

            {result && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-600 tabular-nums">
                <Users className="w-3.5 h-3.5 text-[#1c603a]" />
                <span>
                  提出 {result.totalParticipants}件 / 成長率登録 {result.growthParticipants}件
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleCopy}
              disabled={isLoading || !result || result.scoreRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c603a] hover:bg-[#154a2c] disabled:opacity-50 text-white text-xs font-black transition-all cursor-pointer shadow-2xs"
            >
              {copyStatus === 'copied' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-200" />
                  <span>コピーしました</span>
                </>
              ) : copyStatus === 'failed' ? (
                <>
                  <AlertCircle className="w-3.5 h-3.5 text-rose-200" />
                  <span>コピー失敗</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>上位者の出席番号をコピー</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={isLoading || !result || result.scoreRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-stone-50 disabled:opacity-50 text-slate-800 border border-stone-300 text-xs font-black transition-all cursor-pointer shadow-2xs"
            >
              <Download className="w-3.5 h-3.5 text-[#1c603a]" />
              <span>CSVでダウンロード</span>
            </button>

            <button
              type="button"
              onClick={() => loadRankings(true)}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-50 text-slate-700 border border-stone-200 text-xs font-black transition-all cursor-pointer"
              title="最新データを再取得"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#1c603a] ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">更新</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-6 flex-1">
          {errorMessage && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-xs font-bold text-stone-500">
              <Loader2 className="w-6 h-6 animate-spin text-[#1c603a]" />
              <span>「{test.title}」の成績データを集計しています...</span>
            </div>
          ) : (
            <>
              {/* Section 1: 総合得点 上位者一覧（TAB 1相当） */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Trophy className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900">
                      1. 総合得点 {showAll ? '全件' : `上位${PUBLIC_TOP_LIMIT}位`}一覧（TAB 1相当）
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-stone-500 tabular-nums">
                    {visibleScores.length}件表示
                  </span>
                </div>

                {visibleScores.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-[#fdfbf7] border border-dashed border-stone-300 text-xs font-bold text-stone-500">
                    このテストにはまだ成績データが登録されていません。
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-stone-200 shadow-2xs">
                    <table className="w-full text-left border-collapse min-w-[540px]">
                      <thead>
                        <tr className="bg-[#f4f8f5] text-[11px] font-black text-slate-700 border-b border-stone-200">
                          <th className="py-2.5 px-3 text-center w-16">順位</th>
                          <th className="py-2.5 px-3 w-24">出席番号</th>
                          <th className="py-2.5 px-3">表示名</th>
                          <th className="py-2.5 px-3 text-right">合計得点</th>
                          <th className="py-2.5 px-3 text-right">得点率</th>
                          <th className="py-2.5 px-3 text-right">全教科平均</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 text-xs">
                        {visibleScores.map((row) => (
                          <tr
                            key={`admin-score-${row.studentNumber}`}
                            className="bg-white hover:bg-[#fdfbf7] transition-colors"
                          >
                            <td className="py-3 px-3 text-center">
                              <span
                                className={`inline-flex items-center justify-center min-w-[38px] px-2 py-1 rounded-xl font-black text-[11px] tabular-nums ${
                                  row.rank === 1
                                    ? 'bg-amber-400 text-amber-950'
                                    : row.rank === 2
                                    ? 'bg-stone-300 text-slate-800'
                                    : row.rank === 3
                                    ? 'bg-amber-700/20 text-amber-900 border border-amber-600/30'
                                    : 'bg-stone-100 text-slate-700'
                                }`}
                              >
                                {row.rank}位
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#f4f8f5] border border-[#1c603a]/25 text-[#1c603a] font-black tabular-nums">
                                {row.studentNumber}番
                              </span>
                            </td>
                            <td className="py-3 px-3 font-bold text-slate-800">
                              {row.nickname}
                            </td>
                            <td className="py-3 px-3 text-right font-black text-slate-900 tabular-nums">
                              {row.totalScore}{' '}
                              <span className="text-[11px] font-bold text-stone-500">
                                / {row.maxScore}点
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-black text-[#1c603a] tabular-nums">
                              {row.scoreRate.toFixed(1)}%
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-slate-700 tabular-nums">
                              {row.averageScore.toFixed(1)}点
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section 2: 成績上昇率（成長度）上位者一覧（TAB 3相当） */}
              <section className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#1c603a] flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900">
                      2. 成績上昇率（成長度）{showAll ? '全件' : `上位${PUBLIC_TOP_LIMIT}位`}一覧（TAB 3相当）
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-stone-500 tabular-nums">
                    {visibleGrowth.length}件表示
                  </span>
                </div>

                {visibleGrowth.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-[#fdfbf7] border border-dashed border-stone-300 text-xs font-bold text-stone-500">
                    テスト比較ページから成長率を登録した生徒はまだいません。
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-stone-200 shadow-2xs">
                    <table className="w-full text-left border-collapse min-w-[540px]">
                      <thead>
                        <tr className="bg-[#f4f8f5] text-[11px] font-black text-slate-700 border-b border-stone-200">
                          <th className="py-2.5 px-3 text-center w-16">順位</th>
                          <th className="py-2.5 px-3 w-24">出席番号</th>
                          <th className="py-2.5 px-3">表示名</th>
                          <th className="py-2.5 px-3 text-right">登録された成長率</th>
                          <th className="py-2.5 px-3">比較元テスト名</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 text-xs">
                        {visibleGrowth.map((row) => {
                          const isPositive = row.growthRate > 0.05;
                          const isNegative = row.growthRate < -0.05;
                          return (
                            <tr
                              key={`admin-growth-${row.studentNumber}`}
                              className="bg-white hover:bg-[#fdfbf7] transition-colors"
                            >
                              <td className="py-3 px-3 text-center">
                                <span
                                  className={`inline-flex items-center justify-center min-w-[38px] px-2 py-1 rounded-xl font-black text-[11px] tabular-nums ${
                                    row.rank === 1
                                      ? 'bg-emerald-500 text-white'
                                      : 'bg-stone-100 text-slate-700'
                                  }`}
                                >
                                  {row.rank}位
                                </span>
                              </td>
                              <td className="py-3 px-3">
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#f4f8f5] border border-[#1c603a]/25 text-[#1c603a] font-black tabular-nums">
                                  {row.studentNumber}番
                                </span>
                              </td>
                              <td className="py-3 px-3 font-bold text-slate-800">
                                {row.nickname}
                              </td>
                              <td
                                className={`py-3 px-3 text-right font-black tabular-nums ${
                                  isPositive
                                    ? 'text-[#1c603a]'
                                    : isNegative
                                    ? 'text-rose-600'
                                    : 'text-slate-700'
                                }`}
                              >
                                {formatSignedRate(row.growthRate)}
                              </td>
                              <td className="py-3 px-3 font-bold text-stone-600">
                                {row.baseTestTitle}比
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 bg-[#fdfbf7] border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-2.5 rounded-b-3xl">
          <div className="text-[11px] font-bold text-stone-500">
            {test.isPublished
              ? `現在「上位${PUBLIC_TOP_LIMIT}位」が匿名で生徒画面に公開されています。`
              : `内容を確認後、下のボタンから「上位${PUBLIC_TOP_LIMIT}位」を匿名公開できます。`}
          </div>

          <div className="flex items-center gap-2 flex-wrap ml-auto">
            {!test.isPublished && onPublish && (
              <button
                type="button"
                disabled={isPublishing}
                onClick={handlePublishClick}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] disabled:opacity-60 text-white text-xs font-black shadow-xs transition-all cursor-pointer"
              >
                {isPublishing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>この内容で公開する（上位{PUBLIC_TOP_LIMIT}位）</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black transition-colors cursor-pointer"
            >
              閉じる
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
