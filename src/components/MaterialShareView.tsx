import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { DriveFolder, DriveMaterial } from '../types';
import { getLastSeenAt, markSectionSeen, isItemUnseenNew } from '../utils/newBadge';
import {
  MATERIAL_SUBJECT_TABS,
  MATERIAL_FOLDER_SUBJECTS,
  isGasApiUrlConfigured,
  normalizeGasMaterialsPayload,
  resolveSubjectFolderLink,
  formatDriveSizeMB,
  formatDriveUpdatedAt,
  getDriveFileKind,
} from '../utils/gasMaterials';
import {
  FileText,
  Image as ImageIcon,
  File,
  Plus,
  X,
  Maximize2,
  BookOpen,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Search,
  ArrowUpDown,
  ChevronRight,
  Eye,
  FolderOpen,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

const MATERIALS_GAS_API_URL =
  import.meta.env.VITE_MATERIALS_GAS_URL ||
  'https://script.google.com/macros/s/AKfycbzjsgDc3Yq7n9QeWHuXCCaaCi02p8GhYcK30ljVWPZT_wQMCw0mDw6pQdSMPfiixB79TA/exec';

export const MaterialShareView: React.FC = () => {
  const { setCurrentTab, isAdmin } = useApp();

  const [driveMaterials, setDriveMaterials] = useState<DriveMaterial[]>([]);
  const [driveFolders, setDriveFolders] = useState<DriveFolder[]>([]);
  const [rootFolderUrl, setRootFolderUrl] = useState<string>('');

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [refreshSuccessNotice, setRefreshSuccessNotice] = useState<boolean>(false);

  const [activeSubject, setActiveSubject] = useState<string>('すべて');
  const [activeMaterialId, setActiveMaterialId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [isAddGuideOpen, setIsAddGuideOpen] = useState<boolean>(false);
  const [isMobileDetailOpen, setIsMobileDetailOpen] = useState<boolean>(false);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState<boolean>(false);

  const initialLastSeenRef = useRef<number>(getLastSeenAt('materials'));

  const isApiConfigured = isGasApiUrlConfigured(MATERIALS_GAS_API_URL);

  const fetchDriveMaterials = useCallback(async (showSuccessBanner = false) => {
    if (!isGasApiUrlConfigured(MATERIALS_GAS_API_URL)) {
      setDriveMaterials([]);
      setDriveFolders([]);
      setRootFolderUrl('');
      setFetchError(null);
      setHasLoadedOnce(true);
      return;
    }

    setIsLoading(true);
    setFetchError(null);

    try {
      const response = await fetch(MATERIALS_GAS_API_URL, {
        method: 'GET',
        redirect: 'follow',
      });

      if (!response.ok) {
        throw new Error(`GAS APIエラー (HTTP ${response.status})`);
      }

      const rawJson = await response.json();
      if (rawJson && typeof rawJson.error === 'string' && rawJson.error) {
        throw new Error(rawJson.error);
      }

      const normalized = normalizeGasMaterialsPayload(rawJson);
      setRootFolderUrl(normalized.rootFolderUrl);
      setDriveFolders(normalized.folders);
      setDriveMaterials(normalized.materials);

      if (showSuccessBanner) {
        setRefreshSuccessNotice(true);
        setTimeout(() => setRefreshSuccessNotice(false), 2500);
      }
    } catch (err: any) {
      console.error('Failed to fetch materials from GAS API:', err);
      setFetchError(
        err?.message || 'Googleドライブからの教材一覧取得に失敗しました。しばらく経ってから再度お試しください。'
      );
    } finally {
      setIsLoading(false);
      setHasLoadedOnce(true);
    }
  }, []);

  // Fetch from GAS API on initial view mount
  useEffect(() => {
    fetchDriveMaterials(false);
  }, [fetchDriveMaterials]);

  // Mark materials section seen for NEW badge
  useEffect(() => {
    markSectionSeen('materials');
  }, [driveMaterials.length]);

  // Filter and sort materials
  const filteredMaterials = useMemo(() => {
    return driveMaterials
      .filter((m) => {
        if (activeSubject !== 'すべて' && m.subject !== activeSubject) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          return (
            m.title.toLowerCase().includes(q) ||
            m.fileName.toLowerCase().includes(q) ||
            m.subject.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const tsA = Date.parse(a.updatedAt) || 0;
        const tsB = Date.parse(b.updatedAt) || 0;
        if (tsA !== tsB) {
          return sortOrder === 'newest' ? tsB - tsA : tsA - tsB;
        }
        return sortOrder === 'newest'
          ? (b.updatedAt || '').localeCompare(a.updatedAt || '')
          : (a.updatedAt || '').localeCompare(b.updatedAt || '');
      });
  }, [driveMaterials, activeSubject, searchQuery, sortOrder]);

  const selectedMaterial: DriveMaterial | undefined = useMemo(() => {
    return (
      filteredMaterials.find((m) => m.id === activeMaterialId) ||
      driveMaterials.find((m) => m.id === activeMaterialId) ||
      filteredMaterials[0]
    );
  }, [filteredMaterials, driveMaterials, activeMaterialId]);

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreenPreview) {
          setIsFullscreenPreview(false);
          return;
        }
        setIsMobileDetailOpen(false);
        setIsAddGuideOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenPreview]);

  const handleCardClick = (matId: string) => {
    setActiveMaterialId(matId);
    setIsMobileDetailOpen(true);
  };

  const renderFileBadgeIcon = (mat: DriveMaterial) => {
    const kind = getDriveFileKind(mat.mimeType, mat.fileName);
    if (kind === 'pdf') return <FileText className="w-5 h-5 text-rose-500" />;
    if (kind === 'image') return <ImageIcon className="w-5 h-5 text-sky-500" />;
    return <File className="w-5 h-5 text-emerald-600" />;
  };

  const renderFileTypeLabel = (mat: DriveMaterial) => {
    const kind = getDriveFileKind(mat.mimeType, mat.fileName);
    if (kind === 'pdf') return 'PDF';
    if (kind === 'image') return 'IMAGE';
    return 'FILE';
  };

  /**
   * Shared preview panel for Desktop right column & Mobile slide-up modal sheet
   */
  const renderPreviewContent = (isMobileModal: boolean = false) => {
    if (!selectedMaterial) return null;

    const kind = getDriveFileKind(selectedMaterial.mimeType, selectedMaterial.fileName);
    const updatedLabel = formatDriveUpdatedAt(selectedMaterial.updatedAt);

    return (
      <div className="space-y-4">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-[#1c603a]">
              <span>◎ {selectedMaterial.subject}</span>
              <span aria-hidden="true">·</span>
              <span className="text-stone-500">{renderFileTypeLabel(selectedMaterial)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-stone-500 tabular-nums">
                {formatDriveSizeMB(selectedMaterial.sizeMB)}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 truncate mt-0.5">
              {selectedMaterial.title}
            </h3>
            <div className="text-[11px] font-medium text-stone-500 truncate mt-0.5">
              {selectedMaterial.fileName}
              {updatedLabel ? ` · 更新: ${updatedLabel}` : ''}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {selectedMaterial.viewUrl && (
              <a
                href={selectedMaterial.viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black transition-all shadow-2xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Googleドライブで開く / 保存</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setIsFullscreenPreview(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black transition-all cursor-pointer border border-stone-200"
              title="全画面で拡大表示"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{isMobileModal ? '拡大' : '全画面'}</span>
            </button>
          </div>
        </div>

        {/* Google Drive Embedded Iframe Preview */}
        {selectedMaterial.previewUrl ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-stone-500 px-1">
              <span className="flex items-center gap-1.5">
                {kind === 'pdf' ? (
                  <FileText className="w-3.5 h-3.5 text-rose-500" />
                ) : kind === 'image' ? (
                  <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
                ) : (
                  <File className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>Googleドライブ プレビュー</span>
              </span>
              <span className="text-[10px] text-stone-400">
                表示されない場合は「Googleドライブで開く / 保存」をお試しください
              </span>
            </div>

            <div className="rounded-2xl overflow-hidden border border-stone-200 bg-stone-50 shadow-inner">
              <iframe
                key={selectedMaterial.id}
                src={selectedMaterial.previewUrl}
                title={selectedMaterial.title}
                className="w-full h-[75vh] min-h-[480px] border-0 bg-stone-50"
                allow="autoplay"
              />
            </div>
          </div>
        ) : (
          <div className="p-10 text-center bg-[#fdfbf7] rounded-3xl border border-stone-200 space-y-3">
            <BookOpen className="w-10 h-10 text-stone-400 mx-auto" />
            <p className="text-sm font-black text-slate-800">プレビューURLが取得できませんでした</p>
            {selectedMaterial.viewUrl && (
              <a
                href={selectedMaterial.viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#1c603a] text-white text-xs font-black"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Googleドライブで開く / 保存</span>
              </a>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Header, Search, Sort & Fixed Subject Filter */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-4">
        {/* GAS URL Setup Notice (Shown only when placeholder URL is not yet replaced) */}
        {!isApiConfigured && (
          <div className="p-3.5 sm:p-4 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-start sm:items-center gap-2.5 font-bold">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <span className="font-black">【Googleドライブ連携設定が必要です】</span>
                <span className="ml-1 font-medium text-amber-800">
                  環境変数 <code className="font-mono bg-amber-100 px-1 rounded">VITE_MATERIALS_GAS_URL</code> または{' '}
                  <code className="font-mono bg-amber-100 px-1 rounded">MATERIALS_GAS_API_URL</code> にGASのウェブアプリURLを設定すると自動同期されます。
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Fetch Error Banner */}
        {fetchError && (
          <div className="p-3.5 sm:p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-rose-900 animate-fadeIn">
            <div className="flex items-start sm:items-center gap-2.5 font-bold">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <span className="font-black text-rose-900">【同期エラー】</span>
                <span className="text-rose-800 ml-1 font-medium">{fetchError}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fetchDriveMaterials(true)}
              disabled={isLoading}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>🔄 最新に更新</span>
            </button>
          </div>
        )}

        {/* Refresh Success Toast */}
        {refreshSuccessNotice && !fetchError && (
          <div className="p-3 bg-[#f4f8f5] border border-[#1c603a]/30 rounded-2xl flex items-center gap-2 text-xs font-black text-[#1c603a] animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Googleドライブの「教材共有」フォルダと同期しました（{driveMaterials.length}件）</span>
          </div>
        )}

        {/* Top Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-100">
          <div>
            <div className="text-[10px] font-black text-[#1c603a] uppercase tracking-wider mb-0.5">
              ◎ 1-8 SITE ARCHIVE · GOOGLE DRIVE SYNC
            </div>
            <h2 className="text-lg font-black text-slate-900">定期テスト問題用紙 ＆ 教材共有</h2>
            <p className="text-xs text-stone-500 mt-0.5 font-medium">
              Googleドライブ「教材共有」フォルダ内のPDF・画像・プリントと自動連携しています。
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            <button
              type="button"
              onClick={() => fetchDriveMaterials(true)}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black transition-all cursor-pointer border border-stone-200 disabled:opacity-60"
              title="Googleドライブから最新の一覧を取得"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#1c603a] ${isLoading ? 'animate-spin' : ''}`} />
              <span>🔄 最新に更新</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setCurrentTab('edit')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black transition-all cursor-pointer border border-stone-200"
                title="小テストや定期テストの編集"
              >
                <span>問題編集 (/edit)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsAddGuideOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>教材を追加</span>
            </button>
          </div>
        </div>

        {/* Search & Sort Controls Row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="教材タイトル・ファイル名・教科名で検索..."
              className="w-full pl-9 pr-8 py-2.5 text-xs rounded-2xl bg-[#fdfbf7] border border-stone-200 focus:bg-white focus:border-[#1c603a] font-medium placeholder-stone-400 outline-none transition-all shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-slate-700 p-1 rounded-full cursor-pointer"
                title="検索ワードをクリア"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 px-3 py-2 bg-[#fdfbf7] border border-stone-200 rounded-2xl shadow-2xs shrink-0 self-end sm:self-auto">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-500" />
            <span className="text-[11px] font-bold text-stone-500">並び順:</span>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              className="bg-transparent text-xs font-black text-slate-800 outline-none cursor-pointer pr-1"
            >
              <option value="newest">更新が新しい順</option>
              <option value="oldest">更新が古い順</option>
            </select>
          </div>
        </div>

        {/* Fixed Order Subject Tabs (Always Display All Tabs) */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-black text-stone-400">▽ 科目を選ぶ</span>
            <span className="text-xs font-bold text-stone-500 tabular-nums">
              {filteredMaterials.length}件の教材
              {searchQuery && ' (絞り込み中)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {MATERIAL_SUBJECT_TABS.map((subjectLabel) => {
              const isSelected = activeSubject === subjectLabel;
              return (
                <button
                  key={subjectLabel}
                  type="button"
                  onClick={() => setActiveSubject(subjectLabel)}
                  className={`px-3.5 py-1.5 text-xs font-black rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#1c603a] text-white shadow-xs'
                      : 'bg-[#fdfbf7] hover:bg-stone-100 text-slate-700 border border-stone-200'
                  }`}
                >
                  {subjectLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Main Content Area */}
      {isLoading && !hasLoadedOnce ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-stone-200 space-y-3">
          <Loader2 className="w-10 h-10 text-[#1c603a] animate-spin mx-auto" />
          <h3 className="text-base font-black text-slate-800">
            Googleドライブから教材一覧を読み込み中...
          </h3>
          <p className="text-xs text-stone-500">
            「教材共有」フォルダ内のファイルを取得しています。しばらくお待ちください。
          </p>
        </div>
      ) : filteredMaterials.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-stone-200 space-y-3">
          <BookOpen className="w-12 h-12 text-stone-300 mx-auto" />
          <h3 className="text-base font-black text-slate-800">
            {searchQuery
              ? `「${searchQuery}」に一致する教材が見つかりませんでした`
              : activeSubject === 'すべて'
              ? 'Googleドライブに教材がまだありません'
              : `「${activeSubject}」の教材はまだありません`}
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {searchQuery
              ? '検索条件や選択中の教科タブを変更するか、新しい教材をGoogleドライブへ追加してください。'
              : '「教材を追加」ボタンから対象教科のGoogleドライブフォルダを開き、ファイルをアップロードしてください。'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black cursor-pointer border border-stone-200"
              >
                検索ワードを解除
              </button>
            )}
            <button
              type="button"
              onClick={() => fetchDriveMaterials(true)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black cursor-pointer border border-stone-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>🔄 最新に更新</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAddGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>教材を追加</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Material Cards List */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-stone-500 px-1 font-black">
              <span>◎ 問題用紙・教材一覧</span>
              <span className="lg:hidden text-[11px] text-[#1c603a] font-bold">
                ※ タップしてプレビューを表示
              </span>
              <span className="hidden lg:inline tabular-nums">{filteredMaterials.length}件</span>
            </div>

            <div className="space-y-2.5">
              {filteredMaterials.map((mat) => {
                const isSelected = selectedMaterial?.id === mat.id;
                const isNew = isItemUnseenNew({ createdAt: mat.updatedAt }, initialLastSeenRef.current);
                const updatedLabel = formatDriveUpdatedAt(mat.updatedAt);

                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => handleCardClick(mat.id)}
                    className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3.5 group ${
                      isSelected
                        ? 'bg-[#f4f8f5] border-2 border-[#1c603a] shadow-xs'
                        : 'bg-white hover:bg-[#fdfbf7] border-stone-200/90 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center shrink-0">
                        {renderFileBadgeIcon(mat)}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] font-black text-stone-400 uppercase tracking-tight flex items-center gap-1.5 flex-wrap tabular-nums">
                          <span>{renderFileTypeLabel(mat)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDriveSizeMB(mat.sizeMB)}</span>
                          {isNew && (
                            <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[9px] font-black tracking-normal">
                              NEW
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-black leading-snug my-0.5 text-slate-900 truncate group-hover:text-[#1c603a] transition-colors">
                          {mat.title}
                        </h3>

                        <div className="text-[11px] text-[#1c603a] font-black flex items-center gap-1 mt-0.5 flex-wrap">
                          <span>◎ {mat.subject}</span>
                          {updatedLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-stone-500 font-bold truncate tabular-nums">
                                {updatedLabel}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="lg:hidden shrink-0 flex items-center text-stone-400 group-hover:text-[#1c603a] transition-colors">
                      <ChevronRight className="w-5 h-5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Desktop Permanent Preview */}
          <div className="hidden lg:block lg:col-span-8">
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs transition-all">
              {selectedMaterial ? (
                renderPreviewContent(false)
              ) : (
                <div className="p-12 text-center text-stone-400 font-bold text-xs">
                  教材を選択してください
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Mobile Slide-Up Detail Modal Sheet */}
      {isMobileDetailOpen && selectedMaterial && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col justify-end animate-fadeIn"
          onClick={() => setIsMobileDetailOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl max-h-[92vh] w-full flex flex-col shadow-2xl border-t border-stone-200 animate-slideUp overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2.5 pb-2 px-5 border-b border-stone-100 bg-[#fdfbf7] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#1c603a]" />
                <span className="text-xs font-black text-slate-900">
                  {selectedMaterial.subject} · 教材詳細
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileDetailOpen(false)}
                className="p-1.5 rounded-full bg-stone-200/80 hover:bg-stone-300 text-slate-700 transition-all cursor-pointer flex items-center gap-1 text-xs font-black"
                aria-label="プレビューを閉じる"
              >
                <span className="text-[11px] px-1">閉じる</span>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
              {renderPreviewContent(true)}

              <div className="pt-2 pb-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsMobileDetailOpen(false)}
                  className="w-full py-3 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>教材一覧に戻る</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Google Drive Folder Guide Modal ("＋ 教材を追加") */}
      {isAddGuideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsAddGuideOpen(false)}
        >
          <div
            className="bg-white rounded-3xl p-6 sm:p-8 max-w-xl w-full border border-stone-300 shadow-2xl space-y-5 animate-fadeIn max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-[#1c603a]" />
                <span>Googleドライブに教材を追加</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddGuideOpen(false)}
                className="p-1.5 rounded-full text-stone-400 hover:text-slate-800 hover:bg-stone-100 cursor-pointer"
                aria-label="モーダルを閉じる"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Guidance Message */}
            <div className="p-4 rounded-2xl bg-[#f4f8f5] border border-[#1c603a]/25 space-y-2">
              <p className="text-xs sm:text-sm font-black text-slate-900 leading-relaxed">
                アップロードしたい教科のGoogleドライブフォルダにファイルを入れるだけで、自動的にこのサイトへ反映されます
              </p>
              <p className="text-[11px] font-bold text-stone-600">
                1MB以上のPDFや高画質画像もそのままGoogleドライブへ保存でき、追加後は下の「🔄 一覧を更新する」ボタンで即反映できます。
              </p>
              {rootFolderUrl && (
                <div className="pt-1">
                  <a
                    href={rootFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-black text-[#1c603a] hover:underline"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>「教材共有」親フォルダをGoogleドライブで開く</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {/* Direct Links to Subject Folders in Specified Order */}
            <div className="space-y-2">
              <span className="block text-[11px] font-black text-stone-500">
                ▽ 教科別 Googleドライブフォルダ（タップで直接開きます）
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {MATERIAL_FOLDER_SUBJECTS.map((subjectName) => {
                  const { url, isDirectSubfolder } = resolveSubjectFolderLink(
                    subjectName,
                    driveFolders,
                    rootFolderUrl
                  );

                  if (!url) {
                    return (
                      <div
                        key={subjectName}
                        className="p-3 rounded-2xl border border-stone-200 bg-stone-50 text-stone-400 flex items-center justify-between gap-2 opacity-70"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FolderOpen className="w-4 h-4 shrink-0" />
                          <span className="text-xs font-black truncate">{subjectName}</span>
                        </div>
                        <span className="text-[10px] font-bold shrink-0">未接続</span>
                      </div>
                    );
                  }

                  return (
                    <a
                      key={subjectName}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3 rounded-2xl border border-stone-200 bg-[#fdfbf7] hover:bg-[#f4f8f5] hover:border-[#1c603a] transition-all flex items-center justify-between gap-2 group shadow-2xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-xl bg-emerald-50 border border-emerald-200 text-[#1c603a] flex items-center justify-center shrink-0">
                          <FolderOpen className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900 group-hover:text-[#1c603a] truncate">
                            {subjectName}
                          </div>
                          <div className="text-[10px] font-bold text-stone-400 truncate">
                            {isDirectSubfolder ? '教科フォルダ' : '親フォルダへ'}
                          </div>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#1c603a] shrink-0" />
                    </a>
                  );
                })}
              </div>
            </div>

            {/* Modal Footer with Instant Refresh Button */}
            <div className="pt-3 border-t border-stone-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setIsAddGuideOpen(false)}
                className="px-4 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black cursor-pointer text-center"
              >
                閉じる
              </button>

              <button
                type="button"
                onClick={async () => {
                  await fetchDriveMaterials(true);
                  setIsAddGuideOpen(false);
                }}
                disabled={isLoading}
                className="px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>🔄 一覧を更新する</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Fullscreen Google Drive Iframe Modal */}
      {isFullscreenPreview && selectedMaterial && (
        <div
          className="fixed inset-0 z-[9999] bg-black/95 flex flex-col animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedMaterial.title} 全画面プレビュー`}
        >
          <div className="shrink-0 bg-neutral-950/95 border-b border-white/15 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                {selectedMaterial.title}
              </h3>
              <div className="text-[11px] font-semibold text-stone-400 flex items-center gap-1.5">
                <span>{selectedMaterial.subject}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDriveSizeMB(selectedMaterial.sizeMB)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {selectedMaterial.viewUrl && (
                <a
                  href={selectedMaterial.viewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-[#1c603a] hover:bg-[#237748] text-white text-xs font-black flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Googleドライブで開く / 保存</span>
                  <span className="sm:hidden">開く / 保存</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setIsFullscreenPreview(false)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-stone-200 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>閉じる</span>
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 p-2 sm:p-4">
            <iframe
              src={selectedMaterial.previewUrl}
              title={selectedMaterial.title}
              className="w-full h-full rounded-2xl border border-white/10 bg-stone-50"
              allow="autoplay"
            />
          </div>
        </div>
      )}
    </div>
  );
};
