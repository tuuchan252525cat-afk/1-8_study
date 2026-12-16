import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { AdminTestSummary } from '../types';
import { PUBLIC_TOP_LIMIT } from '../utils/privacyRankings';
import {
  ShieldCheck,
  Calendar,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Check,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  ArrowLeft,
  Edit3,
  Users,
  X,
  Loader2,
} from 'lucide-react';

export const AdminDashboardView: React.FC = () => {
  const {
    isAdmin,
    adminTests,
    refreshAdminTests,
    addPeriodicTest,
    updatePeriodicTest,
    togglePeriodicTestPublish,
    deletePeriodicTest,
    setCurrentTab,
    setEditSectionHint,
  } = useApp();

  const [newTestTitle, setNewTestTitle] = useState('');
  const [newTestDate, setNewTestDate] = useState('2026-11-15');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSavingNew, setIsSavingNew] = useState(false);
  const [togglingTestKey, setTogglingTestKey] = useState<string | null>(null);

  // Edit test modal state
  const [editingTest, setEditingTest] = useState<AdminTestSummary | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDate, setDraftDate] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete confirmation modal state
  const [pendingDeleteTest, setPendingDeleteTest] = useState<AdminTestSummary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isAdmin) {
      refreshAdminTests().catch(() => {});
    }
  }, [isAdmin, refreshAdminTests]);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-stone-200/90 shadow-xs text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900">管理者専用画面です</h2>
        <p className="text-xs font-semibold text-stone-500">
          この画面はクラス運営者（管理者）アカウントでのみ閲覧・操作できます。
        </p>
        <button
          type="button"
          onClick={() => setCurrentTab('portal')}
          className="px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black cursor-pointer inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>ポータルに戻る</span>
        </button>
      </div>
    );
  }

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshAdminTests();
      showNotice('提出件数と公開ステータスを最新に更新しました。', 'success');
    } catch {
      showNotice('最新データの取得に失敗しました。', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleAddTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTestTitle.trim();
    if (!trimmed || isSavingNew) return;
    setIsSavingNew(true);
    try {
      await addPeriodicTest(trimmed, newTestDate);
      setNewTestTitle('');
      showNotice(
        `「${trimmed}」を非公開（集計中）ステータスで登録しました。`,
        'success'
      );
    } catch (err: any) {
      showNotice(err?.message || 'テストの登録に失敗しました。', 'error');
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleTogglePublish = async (test: AdminTestSummary) => {
    const key = `${test.id}__${test.title}`;
    if (togglingTestKey) return;
    setTogglingTestKey(key);
    const nextState = !test.isPublished;
    try {
      await togglePeriodicTestPublish(test.id, test.title, nextState, test.date);
      showNotice(
        nextState
          ? `「${test.title}」を公開しました（上位${PUBLIC_TOP_LIMIT}位のランキングが即時表示されます）。`
          : `「${test.title}」を非公開（集計中）に切り替えました。`,
        'success'
      );
    } catch (err: any) {
      showNotice(err?.message || '公開ステータスの変更に失敗しました。', 'error');
    } finally {
      setTogglingTestKey(null);
    }
  };

  const handleOpenEdit = (test: AdminTestSummary) => {
    setEditingTest(test);
    setDraftTitle(test.title);
    setDraftDate(test.date || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTest || !draftTitle.trim() || isSavingEdit) return;
    setIsSavingEdit(true);
    try {
      await updatePeriodicTest(editingTest.id, editingTest.title, draftTitle.trim(), draftDate);
      setEditingTest(null);
      showNotice(`「${draftTitle.trim()}」のテスト情報を更新しました。`, 'success');
    } catch (err: any) {
      showNotice(err?.message || 'テスト情報の更新に失敗しました。', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteTest || isDeleting) return;
    const { id, title } = pendingDeleteTest;
    setIsDeleting(true);
    try {
      await deletePeriodicTest(id, title);
      setPendingDeleteTest(null);
      showNotice(
        `「${title}」と関連するすべての成績データを完全に削除しました。`,
        'success'
      );
    } catch (err: any) {
      setPendingDeleteTest(null);
      showNotice(err?.message || `「${title}」の削除に失敗しました。`, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const publishedCount = adminTests.filter((t) => t.isPublished).length;
  const totalSubmissions = adminTests.reduce((acc, t) => acc + t.submittedCount, 0);

  return (
    <div className="space-y-6">
      {/* 1. Top Admin Header */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#1c603a] text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[10px] font-black text-[#1c603a] uppercase tracking-wider mb-0.5">
              ◎ 1-8 SITE ADMIN DASHBOARD (/admin)
            </div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900">
              管理者専用ダッシュボード
            </h1>
            <p className="text-xs text-stone-500 mt-0.5 font-medium">
              定期テスト日程の管理・提出件数の確認・成績公開（TOP {PUBLIC_TOP_LIMIT}）の承認制御を行います。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black transition-all cursor-pointer border border-stone-200 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#1c603a] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>最新に更新</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditSectionHint('quizzes');
              setCurrentTab('edit');
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white hover:bg-stone-50 text-slate-800 text-xs font-black transition-all cursor-pointer border border-stone-300 shadow-2xs"
          >
            <Edit3 className="w-3.5 h-3.5 text-rose-600" />
            <span>小テスト・教科編集</span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentTab('portal')}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>ポータルへ</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs">
          <span className="text-[11px] font-black text-stone-500 block">登録テスト数</span>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {adminTests.length}
            <span className="text-xs font-bold text-stone-500 ml-1">件</span>
          </div>
        </div>
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs">
          <span className="text-[11px] font-black text-stone-500 block">公開中 / 集計中</span>
          <div className="text-2xl font-black text-[#1c603a] mt-1 tabular-nums">
            {publishedCount}
            <span className="text-xs font-bold text-stone-500 ml-1">
              件公開（非公開 {Math.max(0, adminTests.length - publishedCount)}件）
            </span>
          </div>
        </div>
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-2xs">
          <span className="text-[11px] font-black text-stone-500 block">累計成績提出件数</span>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">
            {totalSubmissions}
            <span className="text-xs font-bold text-stone-500 ml-1">件</span>
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`p-4 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 animate-fadeIn ${
            notice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-[#1c603a]'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="閉じる"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Periodic Test Management List & Approval Controls */}
      <div className="bg-[#f0ece1] p-4 sm:p-6 rounded-3xl border border-stone-200/80 shadow-xs space-y-5">
        <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/80 shadow-sm space-y-5">
          <div className="flex items-center gap-3.5 pb-4 border-b border-stone-100">
            <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                定期テスト日程・成績公開ステータス管理
              </h2>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                「公開する（上位{PUBLIC_TOP_LIMIT}位を公開）」を押すまで、一般生徒のランキング画面では集計中となり他者の点数・順位は一切表示されません。
              </p>
            </div>
          </div>

          {adminTests.length === 0 ? (
            <div className="p-6 text-center rounded-2xl bg-[#fdfbf7] border border-dashed border-stone-300 text-xs font-bold text-stone-500">
              登録されている定期テストはまだありません。下のフォームから新規追加してください。
            </div>
          ) : (
            <div className="space-y-3">
              {adminTests.map((test, idx) => {
                const toggleKey = `${test.id}__${test.title}`;
                const isToggling = togglingTestKey === toggleKey;

                return (
                  <div
                    key={test.id || test.title}
                    className={`p-4 sm:p-5 rounded-2xl border transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      test.isPublished
                        ? 'bg-[#f4f8f5] border-[#1c603a]/30'
                        : 'bg-[#fdfbf7] border-stone-200/90'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                      <span className="w-9 h-9 rounded-2xl bg-white border border-stone-200 text-slate-700 text-xs font-black flex items-center justify-center tabular-nums shrink-0 shadow-2xs">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                            {test.title}
                          </h3>
                          {test.isPublished ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1c603a] text-white text-[10px] font-black">
                              <Eye className="w-3 h-3" />
                              <span>公開中（TOP {PUBLIC_TOP_LIMIT}）</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black">
                              <EyeOff className="w-3 h-3" />
                              <span>非公開（集計中）</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-xs font-bold text-stone-500 flex-wrap tabular-nums">
                          <span>実施日: {test.date ? test.date.replace(/-/g, '/') : '未設定'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-slate-700">
                            <Users className="w-3.5 h-3.5 text-[#1c603a]" />
                            <span>提出件数: {test.submittedCount}件</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => handleTogglePublish(test)}
                        className={`px-4 py-2 rounded-2xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-2xs ${
                          test.isPublished
                            ? 'bg-white hover:bg-amber-50 text-amber-900 border border-amber-300'
                            : 'bg-[#1c603a] hover:bg-[#154a2c] text-white'
                        }`}
                      >
                        {isToggling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : test.isPublished ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {test.isPublished
                            ? '非公開（集計中）に戻す'
                            : `公開する（上位${PUBLIC_TOP_LIMIT}位を公開）`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(test)}
                        className="p-2.5 rounded-xl bg-white hover:bg-sky-50 text-slate-600 hover:text-sky-700 border border-stone-200 hover:border-sky-300 transition-colors cursor-pointer"
                        title="テスト名・実施日を編集"
                        aria-label={`${test.title}を編集`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingDeleteTest(test)}
                        className="p-2.5 rounded-xl bg-white hover:bg-rose-50 text-stone-500 hover:text-rose-600 border border-stone-200 hover:border-rose-200 transition-colors cursor-pointer"
                        title="このテストと関連成績データを削除"
                        aria-label={`${test.title}を削除`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add New Periodic Test Form */}
          <form
            onSubmit={handleAddTest}
            className="p-5 rounded-3xl bg-[#fdfbf7] border border-stone-200/90 space-y-4"
          >
            <div>
              <h3 className="text-sm font-black text-slate-900">＋ 新規定期テストを追加</h3>
              <p className="text-[11px] font-semibold text-stone-500 mt-0.5">
                ※ 新規追加時は「非公開（集計中）」で作成され、ホーム画面のテストカウントダウンにも連携されます。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  テスト名・考査名
                </label>
                <input
                  type="text"
                  placeholder="例: 2学期末考査（12月）"
                  value={newTestTitle}
                  onChange={(e) => setNewTestTitle(e.target.value)}
                  className="w-full text-sm font-semibold border border-stone-300 rounded-2xl p-3 bg-white focus:outline-none focus:border-[#1c603a]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">実施日</label>
                <input
                  type="date"
                  value={newTestDate}
                  onChange={(e) => setNewTestDate(e.target.value)}
                  className="w-full text-sm font-semibold border border-stone-300 rounded-2xl p-3 bg-white focus:outline-none focus:border-[#1c603a]"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSavingNew}
                className="px-6 py-3 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white font-black text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingNew ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>非公開で定期テストを追加</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Edit Periodic Test Modal */}
      {editingTest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
          onClick={() => !isSavingEdit && setEditingTest(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-stone-200 space-y-5"
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-slate-900">定期テスト情報の編集</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingTest(null)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-slate-700 cursor-pointer"
                aria-label="閉じる"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1.5">テスト名</label>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full text-sm font-bold border border-stone-300 rounded-2xl p-3 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1.5">実施日</label>
                <input
                  type="date"
                  value={draftDate}
                  onChange={(e) => setDraftDate(e.target.value)}
                  className="w-full text-sm font-bold border border-stone-300 rounded-2xl p-3 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditingTest(null)}
                className="px-5 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingEdit ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>変更を保存</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Periodic Test Confirmation Dialog */}
      {pendingDeleteTest && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn"
          onClick={() => !isDeleting && setPendingDeleteTest(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-stone-200 space-y-5"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">
                  定期テストを削除しますか？
                </h3>
                <p className="text-xs font-semibold text-slate-600 mt-1.5 leading-relaxed">
                  「<span className="text-slate-900 font-black">{pendingDeleteTest.title}</span>」を削除しますか？このテストに登録されているすべての成績データ（{pendingDeleteTest.submittedCount}件）も同時に削除され、元に戻せません。
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDeleteTest(null)}
                className="px-5 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black cursor-pointer disabled:opacity-50"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>削除する</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
