import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { countUnseenNew } from '../utils/newBadge';
import {
  BarChart3,
  Grid,
  FileCheck2,
  Bell,
  User,
  FolderDown,
  Plus,
  ChevronRight,
  CalendarClock,
  ShieldCheck,
} from 'lucide-react';

export const PortalHomeView: React.FC = () => {
  const {
    setCurrentTab,
    currentStudent,
    isAdmin,
    periodicTests,
    testRecords,
    materials,
    studentPredictions,
    posts,
  } = useApp();

  // Compute nearest upcoming periodic test from periodicTests (and fallback to testRecords dates)
  const nextExamInfo = useMemo(() => {
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const scheduleMap = new Map<string, { title: string; date: string; diffDays: number }>();

    const registerCandidate = (title: string, dateStr: string) => {
      if (!title || !dateStr) return;
      const match = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (!match) return;
      const y = Number(match[1]);
      const m = Number(match[2]) - 1;
      const d = Number(match[3]);
      const targetMidnight = new Date(y, m, d).getTime();
      const diffDays = Math.round((targetMidnight - todayMidnight) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0) {
        scheduleMap.set(`${title}__${dateStr}`, { title, date: dateStr, diffDays });
      }
    };

    testRecords.forEach((r) => registerCandidate(r.testTitle, r.testDate));
    periodicTests.forEach((p) => registerCandidate(p.title, p.date));

    const upcoming = Array.from(scheduleMap.values()).sort((a, b) => a.diffDays - b.diffDays);
    return upcoming[0] || null;
  }, [periodicTests, testRecords]);

  // Dynamic NEW badges (within 48h & unseen on this device)
  const newMaterialsCount = useMemo(() => countUnseenNew(materials, 'materials'), [materials]);
  const newPredictionsCount = useMemo(
    () => countUnseenNew(studentPredictions, 'student_predictions'),
    [studentPredictions]
  );
  const newForumCount = useMemo(() => countUnseenNew(posts, 'forum'), [posts]);

  const handleOpenPeriodicScheduleEdit = () => {
    if (!isAdmin) return;
    setCurrentTab('admin');
  };

  return (
    <div className="space-y-6 pb-8">
      {/* 1. Green Header Banner */}
      <div className="relative bg-[#1c603a] text-white rounded-3xl overflow-hidden shadow-lg border border-[#185533]">
        <div className="px-6 pt-8 pb-10 text-center relative z-10">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-emerald-100 text-xs font-bold mb-3 backdrop-blur-xs">
            <span>1年8組 学習・情報共有ポータル</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white flex items-center justify-center gap-2">
            <span>いちはちさいと</span>
            <span className="text-lg font-bold text-amber-300 align-super">2026</span>
          </h1>

          {currentStudent && (
            <div className="mt-4 inline-flex items-center gap-2 bg-white/15 px-3.5 py-1.5 rounded-2xl backdrop-blur-xs text-xs font-extrabold text-white">
              <span
                className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] text-white font-black"
                style={{ backgroundColor: currentStudent.avatarColor }}
              >
                {currentStudent.role === 'admin'
                  ? '管'
                  : currentStudent.role === 'teacher'
                  ? '先'
                  : currentStudent.attendanceNumber}
              </span>
              <span>ログイン中: {currentStudent.nickname}</span>
            </div>
          )}
        </div>

        {/* Wavy/Organic Divider Edge SVG at bottom of banner */}
        <div className="w-full overflow-hidden leading-none z-10 relative -mt-3">
          <svg
            className="relative block w-full h-6 text-[#f0ece1]"
            viewBox="0 0 1200 120"
            preserveAspectRatio="none"
            fill="currentColor"
          >
            <path d="M0,0 C150,90 350,-40 500,45 C650,110 900,10 1200,40 L1200,120 L0,120 Z"></path>
          </svg>
        </div>
      </div>

      {/* 2. Main Portal Card Grid */}
      <div className="bg-[#f0ece1] p-4 sm:p-6 rounded-3xl space-y-4 border border-stone-200/80 shadow-xs">
        {/* Top Bar: Periodic Test Countdown */}
        {(() => {
          const countdownBody = (
            <>
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                    isAdmin ? 'group-hover:scale-105 transition-transform' : ''
                  } ${
                    nextExamInfo && nextExamInfo.diffDays <= 7
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-sky-50 border-sky-200 text-sky-600'
                  }`}
                >
                  <CalendarClock className="w-6 h-6" />
                </div>

                <div className="min-w-0">
                  {nextExamInfo ? (
                    <>
                      <div className="text-[11px] font-bold text-slate-400">
                        実施予定日: {nextExamInfo.date.replace(/-/g, '/')}
                      </div>
                      <div className="text-sm sm:text-base font-black text-slate-900 truncate">
                        {nextExamInfo.diffDays === 0
                          ? `今日は「${nextExamInfo.title}」本番です！`
                          : `次の定期テスト（${nextExamInfo.title}）まで`}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-[11px] font-bold text-slate-400">
                        テストカウントダウン
                      </div>
                      <div className="text-sm sm:text-base font-black text-slate-900">
                        次の定期テスト日程は未登録です
                      </div>
                      <div className="text-xs font-semibold text-slate-500">
                        {isAdmin
                          ? 'タップして管理画面（/admin）から予定日を登録できます'
                          : '管理者により日程が登録されるとカウントダウンが表示されます'}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="shrink-0 flex items-center gap-2">
                {nextExamInfo ? (
                  <div
                    className={`px-3.5 py-2 rounded-2xl border text-center tabular-nums ${
                      nextExamInfo.diffDays === 0
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : nextExamInfo.diffDays <= 7
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-emerald-50 border-emerald-200 text-[#1c603a]'
                    }`}
                  >
                    {nextExamInfo.diffDays === 0 ? (
                      <span className="text-xs sm:text-sm font-black">当日！</span>
                    ) : (
                      <div className="flex items-baseline gap-0.5">
                        <span className="text-[11px] font-black">あと</span>
                        <span className="text-xl sm:text-2xl font-black leading-none">
                          {nextExamInfo.diffDays}
                        </span>
                        <span className="text-xs font-black">日</span>
                      </div>
                    )}
                  </div>
                ) : isAdmin ? (
                  <span className="px-3 py-1.5 rounded-xl bg-stone-100 group-hover:bg-[#1c603a] text-slate-700 group-hover:text-white text-xs font-black transition-colors whitespace-nowrap">
                    日程を登録
                  </span>
                ) : null}
                {isAdmin && (
                  <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-slate-700 transition-colors hidden sm:block" />
                )}
              </div>
            </>
          );

          return isAdmin ? (
            <button
              type="button"
              onClick={handleOpenPeriodicScheduleEdit}
              className="w-full bg-white hover:bg-stone-50 p-4 sm:p-5 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 flex items-center justify-between gap-3.5 text-left group cursor-pointer hover:border-[#1c603a] hover:shadow-md"
            >
              {countdownBody}
            </button>
          ) : (
            <div className="w-full bg-white p-4 sm:p-5 rounded-3xl border border-stone-200/80 shadow-sm flex items-center justify-between gap-3.5 text-left">
              {countdownBody}
            </div>
          );
        })()}

        {/* Row 1: Primary Full-Width Main Card (成績を記録・順位を確認する) */}
        <button
          type="button"
          onClick={() => setCurrentTab('home')}
          className="w-full bg-gradient-to-br from-[#f2f8f4] via-white to-[#eef6f0] hover:from-[#e9f4ed] hover:to-[#e6f3ea] p-5 sm:p-7 rounded-3xl border-2 border-[#1c603a]/70 hover:border-[#1c603a] shadow-sm hover:shadow-md transition-all duration-200 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4 group cursor-pointer"
        >
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[#1c603a] text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <BarChart3 className="w-7 h-7" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 group-hover:text-[#1c603a] transition-colors leading-snug">
                成績を記録・順位を確認する
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 mt-1 leading-relaxed">
                テスト結果の入力・マイスコアレポート・公開中の上位5位ランキングを確認する
              </p>
            </div>
          </div>

          <span className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-2xl bg-[#1c603a] group-hover:bg-[#154a2c] text-white text-xs sm:text-sm font-black shadow-xs transition-colors whitespace-nowrap shrink-0 self-start sm:self-center">
            <Plus className="w-4 h-4" />
            <span>点数を入力する</span>
            <ChevronRight className="w-4 h-4 opacity-80 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </button>

        {/* Row 2: 2-Column Cards (定期テスト予想問題一覧 & 小テスト) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
          {/* Card 2A: 定期テスト予想問題一覧 */}
          <button
            type="button"
            onClick={() => setCurrentTab('ai_analyzer')}
            className="bg-white hover:bg-sky-50/40 p-6 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 text-center flex flex-col items-center justify-center group cursor-pointer hover:border-sky-500 hover:shadow-md relative"
          >
            {newPredictionsCount > 0 && (
              <span className="absolute top-3.5 right-3.5 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shadow-2xs">
                NEW {newPredictionsCount}件
              </span>
            )}
            <div className="w-14 h-14 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600 mb-3 group-hover:scale-110 transition-transform">
              <FileCheck2 className="w-7 h-7" />
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-sky-700 transition-colors mb-1">
              定期テスト予想問題一覧
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              各教科の出題傾向分析・生徒作成予想問題
            </p>
          </button>

          {/* Card 2B: 小テスト */}
          <button
            type="button"
            onClick={() => setCurrentTab('quiz')}
            className="bg-white hover:bg-stone-50 p-6 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 text-center flex flex-col items-center justify-center group cursor-pointer hover:border-amber-500 hover:shadow-md"
          >
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mb-3 group-hover:scale-110 transition-transform">
              <Grid className="w-7 h-7" />
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-amber-700 transition-colors mb-1">
              小テスト
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              英単語＆ミゾブルー小テスト・AI予想問題を解く
            </p>
          </button>
        </div>

        {/* Row 3: 2-Column Cards (教材共有 & クラス掲示板) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
          {/* Card 3A: 教材共有 */}
          <button
            type="button"
            onClick={() => setCurrentTab('materials')}
            className="bg-white hover:bg-stone-50 p-6 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 text-center flex flex-col items-center justify-center group cursor-pointer hover:border-amber-500 hover:shadow-md relative"
          >
            {newMaterialsCount > 0 && (
              <span className="absolute top-3.5 right-3.5 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shadow-2xs">
                NEW {newMaterialsCount}
              </span>
            )}
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mb-3 group-hover:scale-110 transition-transform">
              <FolderDown className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-black text-slate-900 group-hover:text-amber-700 transition-colors mb-1 flex items-center gap-1.5">
              <span>教材共有</span>
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              Googleドライブ連携のプリント・ノート共有
            </p>
          </button>

          {/* Card 3B: クラス掲示板 */}
          <button
            type="button"
            onClick={() => setCurrentTab('forum')}
            className="bg-white hover:bg-stone-50 p-6 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 text-center flex flex-col items-center justify-center group cursor-pointer hover:border-slate-700 hover:shadow-md relative"
          >
            {newForumCount > 0 && (
              <span className="absolute top-3.5 right-3.5 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shadow-2xs">
                NEW {newForumCount}
              </span>
            )}
            <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-800 mb-3 group-hover:scale-110 transition-transform">
              <Bell className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-black text-slate-900 group-hover:text-slate-800 transition-colors mb-1">
              クラス掲示板
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              連絡事項・クラス内共有
            </p>
          </button>
        </div>

        {/* Row 4: マイページ & Admin-only Dashboard Card */}
        <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-4`}>
          {/* Card 4A: マイページ */}
          <button
            type="button"
            onClick={() => setCurrentTab('mypage')}
            className="bg-white hover:bg-stone-50 p-6 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 text-center flex flex-col items-center justify-center group cursor-pointer hover:border-slate-600 hover:shadow-md"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-3 group-hover:scale-110 transition-transform">
              <User className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-black text-slate-900 group-hover:text-slate-800 transition-colors mb-1">
              マイページ
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              アカウント・表示名・パスワード・個人の成績状況の確認
            </p>
          </button>

          {/* Card 4B: 管理者専用ダッシュボード (Hidden for regular students) */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setCurrentTab('admin')}
              className="bg-white hover:bg-stone-50 p-6 rounded-3xl border border-stone-200/80 shadow-sm transition-all duration-200 text-center flex flex-col items-center justify-center group cursor-pointer hover:border-[#1c603a] hover:shadow-md"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#1c603a] mb-3 group-hover:scale-110 transition-transform">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-black text-slate-900 group-hover:text-[#1c603a] transition-colors mb-1">
                管理者ダッシュボード
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                定期テスト日程管理・提出件数確認・成績公開承認 (/admin)
              </p>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

