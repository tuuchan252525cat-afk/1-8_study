import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { WeeklyQuiz, QuizQuestion, AiAnalysisResult, DriveFolder, DriveMaterial } from '../types';
import { isStaticDeployment } from '../utils/navigation';
import { getLastSeenAt, markSectionSeen, isItemUnseenNew, countUnseenNew } from '../utils/newBadge';
import {
  MATERIAL_SUBJECT_TABS,
  MATERIAL_FOLDER_SUBJECTS,
  getMaterialsGasApiUrl,
  buildGasApiUrl,
  buildDriveDownloadUrl,
  isGasApiUrlConfigured,
  normalizeGasMaterialsPayload,
  resolveSubjectFolderLink,
  formatDriveSizeMB,
  formatDriveUpdatedAt,
  getDriveFileKind,
} from '../utils/gasMaterials';
import {
  Sparkles,
  BookOpen,
  Filter,
  ChevronLeft,
  ChevronRight,
  Plus,
  FileText,
  Image as ImageIcon,
  File,
  X,
  Maximize2,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Search,
  ArrowUpDown,
  Eye,
  FolderOpen,
  Trophy,
  Target,
  Loader2,
  Check,
  CheckCircle2,
  Award,
} from 'lucide-react';

interface DriveAiInsightCacheItem {
  analysis: {
    subject: string;
    unit: string;
    keywords: string[];
    trends: string[];
  };
  predictedQuestions: QuizQuestion[];
}

export const PeriodicPredictedQuestionsView: React.FC = () => {
  const {
    quizzes,
    addQuiz,
    submitQuiz,
    getMyQuizStanding,
    allSubjects,
    setCurrentTab,
    isAdmin,
  } = useApp();

  const gasBaseUrl = getMaterialsGasApiUrl();
  const isApiConfigured = isGasApiUrlConfigured(gasBaseUrl);

  // Top Segmented Mode: 'list' (AI Exam Prediction) vs 'student_predictions' (Drive Practice Tests)
  const [activeSegment, setActiveSegment] = useState<'list' | 'student_predictions'>('list');

  // ==========================================
  // Google Drive ("予想テスト問題" + "教材共有") Sync States
  // ==========================================
  const [practiceTests, setPracticeTests] = useState<DriveMaterial[]>([]);
  const [practiceFolders, setPracticeFolders] = useState<DriveFolder[]>([]);
  const [practiceRootFolderUrl, setPracticeRootFolderUrl] = useState<string>('');
  const [sharedDriveMaterials, setSharedDriveMaterials] = useState<DriveMaterial[]>([]);

  const [isLoadingDrive, setIsLoadingDrive] = useState<boolean>(false);
  const [hasLoadedDriveOnce, setHasLoadedDriveOnce] = useState<boolean>(false);
  const [driveFetchError, setDriveFetchError] = useState<string | null>(null);
  const [refreshSuccessNotice, setRefreshSuccessNotice] = useState<boolean>(false);

  // ==========================================
  // Segment 1: AI Quizzes List & Generator States
  // ==========================================
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [textPrompt, setTextPrompt] = useState('');
  const [selectedAiDriveKey, setSelectedAiDriveKey] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Active quiz runner state for AI quizzes
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewQuestions, setReviewQuestions] = useState<QuizQuestion[]>([]);
  const [lastQuizResult, setLastQuizResult] = useState<{
    score: number;
    bestScore: number;
    attemptCount: number;
    maxScore: number;
    rank: number;
    total: number;
  } | null>(null);
  const [reviewQuizResult, setReviewQuizResult] = useState<{ score: number; maxScore: number } | null>(null);

  // ==========================================
  // Segment 2: Google Drive Practice Tests Archive States
  // ==========================================
  const [predSubject, setPredSubject] = useState<string>('すべて');
  const [predSearchQuery, setPredSearchQuery] = useState<string>('');
  const [predSortOrder, setPredSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [activePredId, setActivePredId] = useState<string>('');
  const [isUploadGuideOpen, setIsUploadGuideOpen] = useState<boolean>(false);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState<boolean>(false);
  const [isMobileDetailOpen, setIsMobileDetailOpen] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'preview' | 'ai_notes'>('preview');

  // Per-file AI analysis & key-point summary cache
  const [aiInsightsByFileId, setAiInsightsByFileId] = useState<Record<string, DriveAiInsightCacheItem>>({});
  const [analyzingFileId, setAnalyzingFileId] = useState<string | null>(null);
  const [detailAiError, setDetailAiError] = useState<string | null>(null);
  const [checkedPoints, setCheckedPoints] = useState<Record<string, boolean>>({});

  // Track last seen for NEW badges on Drive practice tests
  const predLastSeenRef = useRef<number>(getLastSeenAt('student_predictions'));
  const [unseenPredCount, setUnseenPredCount] = useState<number>(0);

  const fetchPracticeTestsFromGas = useCallback(
    async (showSuccessBanner = false) => {
      if (!isGasApiUrlConfigured(gasBaseUrl)) {
        setPracticeTests([]);
        setPracticeFolders([]);
        setPracticeRootFolderUrl('');
        setSharedDriveMaterials([]);
        setDriveFetchError(null);
        setHasLoadedDriveOnce(true);
        return;
      }

      setIsLoadingDrive(true);
      setDriveFetchError(null);

      try {
        const practiceUrl = buildGasApiUrl(gasBaseUrl, 'practice_tests');
        const materialsUrl = buildGasApiUrl(gasBaseUrl);

        const [practiceResp, materialsResp] = await Promise.all([
          fetch(practiceUrl, { method: 'GET', redirect: 'follow' }),
          fetch(materialsUrl, { method: 'GET', redirect: 'follow' }).catch(() => null),
        ]);

        if (!practiceResp.ok) {
          throw new Error(`GAS APIエラー (HTTP ${practiceResp.status})`);
        }

        const rawPracticeJson = await practiceResp.json();
        if (rawPracticeJson && typeof rawPracticeJson.error === 'string' && rawPracticeJson.error) {
          throw new Error(rawPracticeJson.error);
        }

        const normalizedPractice = normalizeGasMaterialsPayload(rawPracticeJson);
        setPracticeRootFolderUrl(normalizedPractice.rootFolderUrl);
        setPracticeFolders(normalizedPractice.folders);
        setPracticeTests(normalizedPractice.materials);

        if (materialsResp && materialsResp.ok) {
          const rawMaterialsJson = await materialsResp.json().catch(() => null);
          if (rawMaterialsJson && !rawMaterialsJson.error) {
            const normalizedShared = normalizeGasMaterialsPayload(rawMaterialsJson);
            setSharedDriveMaterials(normalizedShared.materials);
          }
        }

        if (showSuccessBanner) {
          setRefreshSuccessNotice(true);
          setTimeout(() => setRefreshSuccessNotice(false), 2500);
        }
      } catch (err: any) {
        console.error('Failed to fetch practice tests from GAS API:', err);
        setDriveFetchError(
          err?.message ||
            'Googleドライブ「予想テスト問題」フォルダからの取得に失敗しました。しばらく経ってから再度お試しください。'
        );
      } finally {
        setIsLoadingDrive(false);
        setHasLoadedDriveOnce(true);
      }
    },
    [gasBaseUrl]
  );

  // Fetch practice tests on initial view mount
  useEffect(() => {
    fetchPracticeTestsFromGas(false);
  }, [fetchPracticeTestsFromGas]);

  // Update unseen NEW count when practice tests or active segment changes
  useEffect(() => {
    if (activeSegment === 'student_predictions') {
      markSectionSeen('student_predictions');
      setUnseenPredCount(0);
    } else {
      const items = practiceTests.map((m) => ({ createdAt: m.updatedAt }));
      setUnseenPredCount(countUnseenNew(items, 'student_predictions'));
    }
  }, [activeSegment, practiceTests]);

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullscreenPreview) {
          setIsFullscreenPreview(false);
          return;
        }
        setIsMobileDetailOpen(false);
        setIsUploadGuideOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenPreview]);

  const presets = [
    {
      label: '数学：二次関数の動く区間・最大最小',
      text: '二次関数の動く区間における最大値・最小値の場合分け。文字係数 a を含む放物線 y = x^2 - 2ax + 1 (0 <= x <= 2) の最大値・最小値を求める問題。',
    },
    {
      label: '英語：関係代名詞・前置詞＋関係詞',
      text: 'whose の用法、前置詞＋関係代名詞（in which, with whom）、関係副詞 where/when の使い分けと差がつく整序英作文。',
    },
    {
      label: '化学：酸化還元反応と滴定計算',
      text: '過マンガン酸カリウムとシュウ酸の酸化還元滴定。半反応式の作成と電子のやり取り、当量関係に基づくモル濃度計算問題。',
    },
    {
      label: '物理：等加速度直線運動と落体の運動',
      text: '等加速度直線運動の公式3つ、自由落下・鉛直投げ上げの最高点・落下時間の計算とグラフ（v-t図）の読み取り問題。',
    },
  ];

  // All predicted quizzes: filter by category 'ai_predicted'
  const predictedQuizzes = quizzes.filter(
    (q) => q.category === 'ai_predicted' || q.weekLabel.includes('定期テスト予想問題')
  );

  // Filtered by subject for AI quizzes
  const displayedQuizzes = predictedQuizzes.filter((quiz) => {
    if (selectedSubject === 'all') return true;
    const summarySubject = quiz.aiAnalysisSummary?.subject || '';
    const titleMatch = quiz.title.toLowerCase().includes(selectedSubject.toLowerCase());
    const subjectMatch = summarySubject.toLowerCase().includes(selectedSubject.toLowerCase());
    return titleMatch || subjectMatch;
  });

  const activeQuiz = quizzes.find((q) => q.id === activeQuizId);
  const activeQuestions =
    isReviewMode && reviewQuestions.length > 0 ? reviewQuestions : activeQuiz?.questions || [];

  // Drive options for AI Test Analyzer dropdown (combining 予想テスト問題 + 教材共有)
  const aiSelectableDriveFiles = useMemo(() => {
    const entries: Array<{ key: string; group: string; material: DriveMaterial }> = [];
    const seenIds = new Set<string>();

    practiceTests.forEach((m) => {
      if (m.id && !seenIds.has(`practice:${m.id}`)) {
        seenIds.add(`practice:${m.id}`);
        entries.push({ key: `practice:${m.id}`, group: '予想テスト問題', material: m });
      }
    });

    sharedDriveMaterials.forEach((m) => {
      if (m.id && !seenIds.has(`shared:${m.id}`)) {
        seenIds.add(`shared:${m.id}`);
        entries.push({ key: `shared:${m.id}`, group: '教材共有', material: m });
      }
    });

    return entries;
  }, [practiceTests, sharedDriveMaterials]);

  // Filter and sort Drive practice tests
  const filteredPracticeTests = useMemo(() => {
    return practiceTests
      .filter((m) => {
        if (predSubject !== 'すべて' && m.subject !== predSubject) return false;
        if (predSearchQuery.trim()) {
          const q = predSearchQuery.trim().toLowerCase();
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
          return predSortOrder === 'newest' ? tsB - tsA : tsA - tsB;
        }
        return predSortOrder === 'newest'
          ? (b.updatedAt || '').localeCompare(a.updatedAt || '')
          : (a.updatedAt || '').localeCompare(b.updatedAt || '');
      });
  }, [practiceTests, predSubject, predSearchQuery, predSortOrder]);

  const selectedPrediction: DriveMaterial | undefined = useMemo(() => {
    return (
      filteredPracticeTests.find((p) => p.id === activePredId) ||
      practiceTests.find((p) => p.id === activePredId) ||
      filteredPracticeTests[0]
    );
  }, [filteredPracticeTests, practiceTests, activePredId]);

  useEffect(() => {
    setDetailAiError(null);
  }, [selectedPrediction?.id]);

  const handlePredCardClick = (id: string) => {
    setActivePredId(id);
    setIsMobileDetailOpen(true);
  };

  // Shared helper to run AI test analysis on a Drive file and/or prompt
  const executeDriveAiAnalysis = async (params: {
    driveMaterial?: DriveMaterial;
    promptText: string;
  }): Promise<{
    quiz: WeeklyQuiz;
    insight: DriveAiInsightCacheItem;
  }> => {
    const { driveMaterial, promptText } = params;

    if (isStaticDeployment()) {
      const combined = `${driveMaterial?.subject || ''} ${driveMaterial?.title || ''} ${promptText}`.trim();
      const subject =
        (driveMaterial?.subject && driveMaterial.subject !== 'その他' ? driveMaterial.subject : '') ||
        (combined.includes('英語')
          ? '英語'
          : combined.includes('化学')
          ? '化学'
          : combined.includes('国語')
          ? '国語'
          : combined.includes('物理')
          ? '物理'
          : '数学');
      const unit =
        driveMaterial?.title ||
        (combined.includes('二次関数')
          ? '二次関数とグラフ'
          : combined.includes('三角比')
          ? '三角比と図形の計量'
          : '定期考査・重要予想テーマ');

      const sampleQuestions: QuizQuestion[] = [
        {
          id: `q-pred-${Date.now()}-1`,
          question: `${subject}（${unit}）における頻出重要公式の適用条件として最も留意すべき点はどれか。`,
          options: [
            '定義域と前提条件を最初に確認する',
            '直感のみで選択肢を決める',
            '計算過程の符号を省略する',
            '問題文の条件を無視する',
          ],
          correctIndex: 0,
          explanation:
            '公式を適用する際は、定義域や分母が0でないこと、前提条件の吟味が最重要です。',
        },
        {
          id: `q-pred-${Date.now()}-2`,
          question: '定期テスト本番で高得点を確保するために最も有効な見直し手法はどれか。',
          options: [
            '途中式の変形と代入による検算',
            '見直しをせずに終了を待つ',
            '解答欄の記号を適当に変える',
            '問題用紙を見ない',
          ],
          correctIndex: 0,
          explanation:
            '逆算や特定値の代入による検算を行うことで、計算ミスや転記ミスを確実に防ぐことができます。',
        },
        {
          id: `q-pred-${Date.now()}-3`,
          question: '記述式問題で減点を防ぐための答案作成のポイントとして正しいものはどれか。',
          options: [
            '立式の根拠となる公式や定理を明記する',
            '答えの数字だけを書く',
            '途中式を一切書かない',
            '文字の定義を省く',
          ],
          correctIndex: 0,
          explanation:
            'どの公式や条件を用いたかを明記することで、論理展開が明確に伝わり部分点も確保できます。',
        },
      ];

      const aiSummary = {
        subject,
        unit,
        keywords: ['公式の適用条件', '途中式の記述', '場合分けの吟味', '代入検算', '時間配分'],
        trends: [
          `「${unit}」における基本定理・典型問題の正確な運用が合否を分けます`,
          '文字係数を含む条件や定義域の端点処理が差のつくポイントです',
          '各大問の配点に応じた適切な時間配分を守りましょう',
        ],
      };

      const quiz: WeeklyQuiz = {
        id: `quiz-pred-${Date.now()}`,
        title: `${subject}：${unit} 厳選予想問題`,
        category: 'ai_predicted',
        weekLabel: '定期テスト予想問題',
        durationMinutes: 10,
        description: `Googleドライブの教材・予想問題「${unit}」をもとに作成した対策問題です。`,
        aiAnalysisSummary: aiSummary,
        questions: sampleQuestions,
      };

      return {
        quiz,
        insight: {
          analysis: aiSummary,
          predictedQuestions: sampleQuestions,
        },
      };
    }

    const response = await fetch('/api/ai/analyze-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        textPrompt: promptText,
        fileUrl: driveMaterial
          ? buildDriveDownloadUrl(driveMaterial.id) || driveMaterial.viewUrl
          : undefined,
        driveFileId: driveMaterial?.id,
        fileTitle: driveMaterial?.title,
        fileName: driveMaterial?.fileName,
        subject: driveMaterial?.subject,
        mimeType: driveMaterial?.mimeType,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.message || 'AI分析サーバーの通信エラーが発生しました。');
    }

    const data: AiAnalysisResult = await response.json();
    if (!data || !data.analysis || !Array.isArray(data.predicted_questions)) {
      throw new Error('AIの解析結果フォーマットが不正です。');
    }

    const formattedQuestions: QuizQuestion[] = data.predicted_questions.map((q, idx) => ({
      id: `q-pred-${Date.now()}-${idx}`,
      question: q.question,
      options: q.options,
      correctIndex: q.correct_index,
      explanation: q.explanation,
    }));

    const resolvedSubject =
      data.analysis.subject ||
      (driveMaterial?.subject && driveMaterial.subject !== 'その他' ? driveMaterial.subject : '定期テスト');
    const resolvedUnit = data.analysis.unit || driveMaterial?.title || '予想問題';

    const quiz: WeeklyQuiz = {
      id: `quiz-pred-${Date.now()}`,
      title: `${resolvedSubject}：${resolvedUnit}`,
      category: 'ai_predicted',
      weekLabel: '定期テスト予想問題',
      description:
        data.analysis.trends?.[0] ||
        'AIがGoogleドライブの問題傾向から自動生成した定期テスト対策予想問題です。',
      durationMinutes: 10,
      questions: formattedQuestions,
      createdAuthor: 'AI分析作成',
      aiAnalysisSummary: {
        subject: resolvedSubject,
        unit: resolvedUnit,
        keywords: data.analysis.keywords || [],
        trends: data.analysis.trends || [],
      },
    };

    return {
      quiz,
      insight: {
        analysis: {
          subject: resolvedSubject,
          unit: resolvedUnit,
          keywords: data.analysis.keywords || [],
          trends: data.analysis.trends || [],
        },
        predictedQuestions: formattedQuestions,
      },
    };
  };

  // Run AI Generation from Segment 1 Form
  const handleCreateNewPredictedQuiz = async () => {
    const selectedEntry = aiSelectableDriveFiles.find((e) => e.key === selectedAiDriveKey);
    if (!textPrompt.trim() && !selectedEntry) {
      setAnalysisError(
        'Googleドライブの教材・予想問題ファイルを選択するか、問題文・単元テーマを入力してください。'
      );
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const { quiz, insight } = await executeDriveAiAnalysis({
        driveMaterial: selectedEntry?.material,
        promptText: textPrompt.trim(),
      });

      if (selectedEntry?.material?.id) {
        setAiInsightsByFileId((prev) => ({
          ...prev,
          [selectedEntry.material.id]: insight,
        }));
      }

      addQuiz(quiz);
      setIsCreateOpen(false);
      setTextPrompt('');
      setSelectedAiDriveKey('');
      startQuiz(quiz.id);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '予想問題の生成に失敗しました。';
      setAnalysisError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Run AI Analysis & Key-Points Summary directly on selected Drive Practice Test
  const handleAnalyzeSelectedDriveFile = async (
    mat: DriveMaterial,
    launchQuizAfter: boolean
  ) => {
    setAnalyzingFileId(mat.id);
    setDetailAiError(null);

    try {
      const { quiz, insight } = await executeDriveAiAnalysis({
        driveMaterial: mat,
        promptText: `Googleドライブ「予想テスト問題」フォルダのファイル「${mat.title}」（教科: ${mat.subject}）について、出題傾向分析・重要キーワード・要点解説と予想問題を作成してください。`,
      });

      setAiInsightsByFileId((prev) => ({
        ...prev,
        [mat.id]: insight,
      }));

      if (launchQuizAfter) {
        addQuiz(quiz);
        setIsMobileDetailOpen(false);
        setActiveSegment('list');
        startQuiz(quiz.id);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI傾向分析の実行に失敗しました。';
      setDetailAiError(msg);
    } finally {
      setAnalyzingFileId(null);
    }
  };

  const toggleCheck = (id: string) => {
    setCheckedPoints((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Interactive Quiz Runner Handlers
  const startQuiz = (quizId: string) => {
    setActiveQuizId(quizId);
    setIsReviewMode(false);
    setReviewQuestions([]);
    setReviewQuizResult(null);
    setLastQuizResult(null);
    setIsPlaying(true);
    setCurrentQIndex(0);
    setSelectedAnswers([]);
    setIsSubmitted(false);
  };

  const startMissedReview = (missed: QuizQuestion[]) => {
    if (missed.length === 0) return;
    setReviewQuestions(missed);
    setIsReviewMode(true);
    setReviewQuizResult(null);
    setIsPlaying(true);
    setCurrentQIndex(0);
    setSelectedAnswers([]);
    setIsSubmitted(false);
  };

  const handleSelectOption = (optIndex: number) => {
    const updated = [...selectedAnswers];
    updated[currentQIndex] = optIndex;
    setSelectedAnswers(updated);
  };

  const handleNextOrSubmit = () => {
    if (!activeQuiz || activeQuestions.length === 0) return;
    if (currentQIndex < activeQuestions.length - 1) {
      setCurrentQIndex((prev) => prev + 1);
    } else if (isReviewMode) {
      let correctCount = 0;
      activeQuestions.forEach((q, idx) => {
        if (selectedAnswers[idx] === q.correctIndex) {
          correctCount += 1;
        }
      });
      setReviewQuizResult({ score: correctCount, maxScore: activeQuestions.length });
      setIsSubmitted(true);
    } else {
      const res = submitQuiz(activeQuiz.id, selectedAnswers);
      setLastQuizResult(res);
      setIsSubmitted(true);
    }
  };

  const backToList = () => {
    setIsPlaying(false);
    setIsReviewMode(false);
    setReviewQuestions([]);
    setReviewQuizResult(null);
    setLastQuizResult(null);
    setActiveQuizId(null);
    setIsSubmitted(false);
  };

  // Subject icon helper
  const getSubjectColorBadge = (title: string, subjectName?: string) => {
    const combined = `${title} ${subjectName || ''}`.toLowerCase();
    if (combined.includes('数学') || combined.includes('math')) {
      return { bg: 'bg-blue-900 text-white', label: '数学', border: 'border-blue-800' };
    }
    if (combined.includes('英語') || combined.includes('english')) {
      return { bg: 'bg-emerald-800 text-white', label: '英語', border: 'border-emerald-700' };
    }
    if (combined.includes('化学') || combined.includes('chem')) {
      return { bg: 'bg-amber-600 text-white', label: '化学', border: 'border-amber-500' };
    }
    if (combined.includes('物理') || combined.includes('phys')) {
      return { bg: 'bg-sky-800 text-white', label: '物理', border: 'border-sky-700' };
    }
    if (combined.includes('国語') || combined.includes('現文')) {
      return { bg: 'bg-rose-800 text-white', label: '国語', border: 'border-rose-700' };
    }
    return { bg: 'bg-[#1c603a] text-white', label: '定期対策', border: 'border-[#154a2c]' };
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
   * Detail & Preview panel for Desktop right column & Mobile slide-up modal sheet
   */
  const renderPredPreviewContent = (isMobileModal: boolean = false) => {
    if (!selectedPrediction) return null;

    const kind = getDriveFileKind(selectedPrediction.mimeType, selectedPrediction.fileName);
    const updatedLabel = formatDriveUpdatedAt(selectedPrediction.updatedAt);
    const insight = aiInsightsByFileId[selectedPrediction.id];
    const isAnalyzingThis = analyzingFileId === selectedPrediction.id;

    return (
      <div className="space-y-4">
        {/* Top View Mode Switcher & Action Tools */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <div className="flex items-center p-1 bg-stone-100 rounded-2xl border border-stone-200">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-black rounded-xl transition-all cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-[#1c603a] text-white shadow-2xs'
                    : 'text-stone-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>実物プレビュー</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ai_notes')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-black rounded-xl transition-all cursor-pointer ${
                  viewMode === 'ai_notes'
                    ? 'bg-[#1c603a] text-white shadow-2xs'
                    : 'text-stone-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI傾向分析・要点解説</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
            {selectedPrediction.viewUrl && (
              <a
                href={selectedPrediction.viewUrl}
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
              className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black transition-all cursor-pointer border border-stone-200"
              title="全画面で拡大表示"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{isMobileModal ? '拡大' : '全画面'}</span>
            </button>
          </div>
        </div>

        {/* File Title & Metadata Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-[#1c603a]">
              <span>◎ {selectedPrediction.subject}</span>
              <span aria-hidden="true">·</span>
              <span className="text-stone-500">{renderFileTypeLabel(selectedPrediction)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-stone-500 tabular-nums">
                {formatDriveSizeMB(selectedPrediction.sizeMB)}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 truncate mt-0.5">
              {selectedPrediction.title}
            </h3>
            <div className="text-[11px] font-medium text-stone-500 truncate mt-0.5">
              {selectedPrediction.fileName}
              {updatedLabel ? ` · 更新: ${updatedLabel}` : ''}
            </div>
          </div>

          <button
            type="button"
            disabled={isAnalyzingThis}
            onClick={() => handleAnalyzeSelectedDriveFile(selectedPrediction, true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-black transition-all cursor-pointer shrink-0 disabled:opacity-60"
          >
            {isAnalyzingThis ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            )}
            <span>{isAnalyzingThis ? 'AI分析中...' : 'AIで予想クイズを作成'}</span>
          </button>
        </div>

        {detailAiError && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-black text-rose-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{detailAiError}</span>
          </div>
        )}

        {/* Tab Body */}
        {viewMode === 'preview' ? (
          selectedPrediction.previewUrl ? (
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
                  key={selectedPrediction.id}
                  src={selectedPrediction.previewUrl}
                  title={selectedPrediction.title}
                  className="w-full h-[75vh] min-h-[480px] border-0 bg-stone-50"
                  allow="autoplay"
                />
              </div>
            </div>
          ) : (
            <div className="p-10 text-center bg-[#fdfbf7] rounded-3xl border border-stone-200 space-y-3">
              <BookOpen className="w-10 h-10 text-stone-400 mx-auto" />
              <p className="text-sm font-black text-slate-800">プレビューURLが取得できませんでした</p>
              {selectedPrediction.viewUrl && (
                <a
                  href={selectedPrediction.viewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#1c603a] text-white text-xs font-black"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Googleドライブで開く / 保存</span>
                </a>
              )}
            </div>
          )
        ) : (
          /* AI Test Trend Analysis & Key Points View linked to Drive file */
          <div className="space-y-4">
            {insight ? (
              <div className="space-y-4 animate-fadeIn">
                <div className="p-4 sm:p-5 rounded-3xl bg-[#fdfbf7] border border-stone-200 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>
                        {insight.analysis.subject} · {insight.analysis.unit}
                      </span>
                    </h4>
                    <button
                      type="button"
                      disabled={isAnalyzingThis}
                      onClick={() => handleAnalyzeSelectedDriveFile(selectedPrediction, false)}
                      className="text-[11px] font-black text-[#1c603a] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${isAnalyzingThis ? 'animate-spin' : ''}`} />
                      <span>再分析する</span>
                    </button>
                  </div>

                  {insight.analysis.keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {insight.analysis.keywords.map((kw, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-xl bg-white border border-stone-200 text-[11px] font-black text-[#1c603a]"
                        >
                          # {kw}
                        </span>
                      ))}
                    </div>
                  )}

                  {insight.analysis.trends.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-stone-200/70">
                      <span className="block text-[10px] font-black text-stone-400 uppercase tracking-tight">
                        ▽ 出題傾向・要点セルフチェック
                      </span>
                      {insight.analysis.trends.map((trend, tIdx) => (
                        <label
                          key={tIdx}
                          className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer hover:text-slate-900 font-medium"
                        >
                          <input
                            type="checkbox"
                            checked={!!checkedPoints[`drive-${selectedPrediction.id}-${tIdx}`]}
                            onChange={() =>
                              toggleCheck(`drive-${selectedPrediction.id}-${tIdx}`)
                            }
                            className="mt-0.5 rounded text-[#1c603a] focus:ring-[#1c603a]"
                          />
                          <span>{trend}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                {insight.predictedQuestions.length > 0 && (
                  <div className="p-4 sm:p-5 rounded-3xl bg-white border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h5 className="text-xs font-black text-slate-800">
                        AIが作成した類題・確認ポイント（全{insight.predictedQuestions.length}問）
                      </h5>
                      <button
                        type="button"
                        onClick={() => handleAnalyzeSelectedDriveFile(selectedPrediction, true)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black cursor-pointer"
                      >
                        4択テストとして解く
                      </button>
                    </div>
                    <div className="space-y-2">
                      {insight.predictedQuestions.slice(0, 3).map((q, idx) => (
                        <div
                          key={q.id}
                          className="p-3 rounded-2xl bg-[#fdfbf7] border border-stone-200 text-xs space-y-1"
                        >
                          <div className="font-black text-slate-900">
                            問{idx + 1}: {q.question}
                          </div>
                          <div className="text-[11px] font-bold text-[#1c603a]">
                            解説: {q.explanation}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 sm:p-10 text-center bg-[#fdfbf7] rounded-3xl border border-stone-200 space-y-3">
                <Sparkles className="w-9 h-9 text-amber-500 mx-auto" />
                <h4 className="text-sm font-black text-slate-900">
                  Googleドライブ上の予想問題をAIで傾向分析
                </h4>
                <p className="text-xs text-stone-600 max-w-md mx-auto leading-relaxed font-medium">
                  選択中のファイル「{selectedPrediction.title}」（{selectedPrediction.subject}）の情報をもとに、出題傾向の要点まとめと4択の対策予想問題を生成します。
                </p>
                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    disabled={isAnalyzingThis}
                    onClick={() => handleAnalyzeSelectedDriveFile(selectedPrediction, false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white hover:bg-stone-100 border border-stone-300 text-slate-800 text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    {isAnalyzingThis ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1c603a]" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    )}
                    <span>{isAnalyzingThis ? '分析中...' : '要点・出題傾向を表示'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAnalyzingThis}
                    onClick={() => handleAnalyzeSelectedDriveFile(selectedPrediction, true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>分析して4択テストを開始</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Box */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-100">
          <div>
            <div className="text-[10px] font-black text-[#1c603a] uppercase tracking-wider mb-0.5">
              ◎ 1-8 SITE PREDICTION ARCHIVE · GOOGLE DRIVE SYNC
            </div>
            <h2 className="text-lg font-black text-slate-900">
              定期考査 対策予想問題 ＆ AIテスト傾向分析
            </h2>
            <p className="text-xs text-stone-500 mt-0.5 font-medium">
              AIが生成した頻出予想問題と、Googleドライブ「予想テスト問題」フォルダに共有された問題プリントを閲覧・分析できます。
            </p>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <button
                type="button"
                onClick={() => setCurrentTab('edit')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black transition-all cursor-pointer border border-stone-200"
              >
                <span>問題編集 (/edit)</span>
              </button>
            </div>
          )}
        </div>

        {/* 2. Top Segment Tabs: AI Exam Prediction vs Drive Practice Tests */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setActiveSegment('list')}
            className={`p-4 sm:p-5 rounded-2xl border-2 transition-all cursor-pointer text-center ${
              activeSegment === 'list'
                ? 'border-[#1c603a] bg-white ring-2 ring-[#1c603a]/20 shadow-xs'
                : 'border-stone-300/80 bg-white hover:bg-stone-50'
            }`}
          >
            <div className="text-xs font-black text-stone-500 uppercase tracking-wider flex items-center justify-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>EXAM PREDICTION</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-slate-900 mt-1">
              全教科 予想問題（AI作成）
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSegment('student_predictions')}
            className={`p-4 sm:p-5 rounded-2xl border-2 transition-all cursor-pointer text-center relative ${
              activeSegment === 'student_predictions'
                ? 'border-[#1c603a] bg-white ring-2 ring-[#1c603a]/20 shadow-xs'
                : 'border-stone-300/80 bg-white hover:bg-stone-50'
            }`}
          >
            {unseenPredCount > 0 && activeSegment !== 'student_predictions' && (
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shadow-2xs">
                NEW {unseenPredCount}
              </span>
            )}
            <div className="text-xs font-black text-[#1c603a] uppercase tracking-wider flex items-center justify-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-[#1c603a]" />
              <span>PRACTICE TESTS · DRIVE</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-slate-900 mt-1">
              みんなの予想問題（生徒作成）
            </div>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* SEGMENT 1: AI GENERATED PREDICTED QUIZZES */}
      {/* ============================================================== */}
      {activeSegment === 'list' && (
        <div className="space-y-4">
          {isPlaying && activeQuiz ? (
            /* Interactive Quiz Runner Component */
            <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100">
                <div>
                  <button
                    type="button"
                    onClick={backToList}
                    className="inline-flex items-center gap-1 text-xs font-black text-stone-500 hover:text-slate-900 mb-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>予想問題一覧に戻る</span>
                  </button>
                  <h2 className="text-lg font-black text-slate-900">{activeQuiz.title}</h2>
                  <p className="text-xs text-stone-500 font-medium">{activeQuiz.description}</p>
                </div>
              </div>

              {!isSubmitted ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-between text-xs font-black text-stone-500 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      {isReviewMode && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-black">
                          <Target className="w-3 h-3" />
                          <span>間違えた問題 復習モード</span>
                        </span>
                      )}
                      <span>
                        問題 {currentQIndex + 1} / {activeQuestions.length}
                      </span>
                    </div>
                    <span>
                      選択中: {selectedAnswers[currentQIndex] !== undefined ? '回答完了' : '未選択'}
                    </span>
                  </div>

                  <div className="bg-[#fdfbf7] p-5 sm:p-6 rounded-2xl border border-stone-200 space-y-4">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 leading-relaxed">
                      {activeQuestions[currentQIndex]?.question}
                    </h3>

                    <div className="space-y-2.5">
                      {activeQuestions[currentQIndex]?.options.map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelectOption(idx)}
                          className={`w-full text-left p-3.5 sm:p-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-between border ${
                            selectedAnswers[currentQIndex] === idx
                              ? 'bg-[#1c603a] text-white border-[#1c603a] shadow-xs'
                              : 'bg-white hover:bg-stone-50 text-slate-800 border-stone-200'
                          }`}
                        >
                          <span>{opt}</span>
                          <span
                            className={`w-5 h-5 rounded-full border flex items-center justify-center text-[10px] shrink-0 ${
                              selectedAnswers[currentQIndex] === idx
                                ? 'border-white bg-white/20 text-white font-black'
                                : 'border-stone-300 text-stone-400'
                            }`}
                          >
                            {idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setCurrentQIndex((prev) => Math.max(0, prev - 1))}
                      disabled={currentQIndex === 0}
                      className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black disabled:opacity-40 cursor-pointer"
                    >
                      前の問題
                    </button>

                    <button
                      type="button"
                      onClick={handleNextOrSubmit}
                      disabled={selectedAnswers[currentQIndex] === undefined}
                      className="px-6 py-2.5 rounded-xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-40"
                    >
                      {currentQIndex === activeQuestions.length - 1 ? '採点する' : '次の問題へ'}
                    </button>
                  </div>
                </div>
              ) : (
                (() => {
                  const missed = activeQuestions.filter(
                    (q, idx) => selectedAnswers[idx] !== q.correctIndex
                  );
                  const scoreCount = isReviewMode
                    ? reviewQuizResult?.score ?? 0
                    : lastQuizResult?.score ?? (getMyQuizStanding(activeQuiz.id)?.myScore || 0);
                  const maxCount = activeQuestions.length;
                  const accuracy = maxCount > 0 ? Math.round((scoreCount / maxCount) * 100) : 0;
                  const isPerfect = maxCount > 0 && scoreCount === maxCount;

                  return (
                    <div className="space-y-6 animate-fadeIn">
                      <div className="bg-[#F5F4EE] rounded-3xl p-5 sm:p-6 border border-stone-200/80 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-4">
                            <div
                              className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${
                                isPerfect
                                  ? 'bg-amber-50 border-amber-300 text-amber-500'
                                  : 'bg-emerald-50 border-emerald-200 text-[#1c603a]'
                              }`}
                            >
                              <Trophy className="w-7 h-7" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[11px] font-black text-[#1c603a]">
                                  {isReviewMode ? '◎ 復習モード完了' : '◎ 採点完了 · クラウド保存済'}
                                </span>
                                {isPerfect && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-black">
                                    <Award className="w-3.5 h-3.5" />
                                    <span>パーフェクト！</span>
                                  </span>
                                )}
                              </div>
                              <h3 className="text-lg font-black text-slate-900 mt-0.5">
                                {isPerfect
                                  ? '全問正解！パーフェクト達成です！'
                                  : '採点結果と復習ポイント'}
                              </h3>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <div className="bg-white rounded-2xl px-4 py-2.5 border border-stone-200 text-center">
                              <span className="text-[10px] font-bold text-stone-400 block">
                                正答数
                              </span>
                              <span className="text-lg font-black text-slate-900 tabular-nums">
                                {scoreCount}/{maxCount}
                              </span>
                            </div>
                            <div className="bg-white rounded-2xl px-4 py-2.5 border border-stone-200 text-center">
                              <span className="text-[10px] font-bold text-stone-400 block">
                                正答率
                              </span>
                              <span className="text-lg font-black text-[#1c603a] tabular-nums">
                                {accuracy}%
                              </span>
                            </div>
                          </div>
                        </div>

                        {missed.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => startMissedReview(missed)}
                            className="w-full bg-white hover:bg-amber-50/70 p-4 rounded-2xl border-2 border-amber-300 hover:border-amber-500 shadow-xs transition-all flex items-center justify-between gap-3 cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                                <Target className="w-5 h-5" />
                              </div>
                              <div>
                                <div className="text-sm font-black text-slate-900">
                                  間違えた問題だけ復習する（全{missed.length}問）
                                </div>
                                <div className="text-[11px] font-semibold text-stone-500">
                                  不正解だった問題だけを集中的に解き直せます
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-5 h-5 text-amber-600 shrink-0" />
                          </button>
                        ) : (
                          <div className="bg-white p-3.5 rounded-2xl border border-emerald-200 flex items-center gap-3">
                            <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
                            <span className="text-xs font-black text-[#1c603a]">
                              パーフェクト！すべての問題に正解しました。記録はマイページにも保存されています。
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => startQuiz(activeQuiz.id)}
                          className="px-5 py-2.5 rounded-2xl bg-[#1c603a] text-white text-xs font-black shadow-xs hover:bg-[#154a2c] cursor-pointer"
                        >
                          {isReviewMode ? '全問テストに再挑戦' : 'もう一度挑戦する'}
                        </button>
                        <button
                          type="button"
                          onClick={backToList}
                          className="px-5 py-2.5 rounded-2xl bg-stone-100 text-slate-700 text-xs font-black hover:bg-stone-200 cursor-pointer border border-stone-200"
                        >
                          予想問題一覧に戻る
                        </button>
                      </div>

                      <div className="space-y-3 text-left pt-2">
                        {activeQuestions.map((q, idx) => {
                          const userAns = selectedAnswers[idx];
                          const isCorrect = userAns === q.correctIndex;
                          return (
                            <div
                              key={q.id}
                              className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                                isCorrect
                                  ? 'bg-[#f4f8f5] border-[#1c603a]/40'
                                  : 'bg-rose-50/60 border-rose-200'
                              }`}
                            >
                              <div className="font-black text-slate-900 flex items-center justify-between gap-2">
                                <span>
                                  問{idx + 1}: {q.question}
                                </span>
                                <span className={isCorrect ? 'text-[#1c603a]' : 'text-rose-700'}>
                                  {isCorrect ? '◎ 正解' : '× 不正解'}
                                </span>
                              </div>
                              {!isCorrect && (
                                <div className="font-bold text-[#1c603a]">
                                  正解: {q.options[q.correctIndex]}
                                </div>
                              )}
                              <div className="p-2.5 bg-white rounded-xl border border-stone-200 text-stone-700 font-medium">
                                <span className="font-black text-slate-900">解説: </span>
                                {q.explanation}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          ) : (
            /* AI Quizzes List & AI Generator Header */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-3xl p-4 sm:p-5 border border-stone-200/90 shadow-xs">
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(!isFilterOpen)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-2xl bg-[#fdfbf7] border border-stone-200 hover:border-slate-800 text-xs font-black text-slate-800 shadow-2xs cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5 text-stone-600" />
                  <span>
                    {selectedSubject === 'all'
                      ? '▽ 教科を選ぶ (すべて)'
                      : `▽ 教科: ${
                          allSubjects.find((s) => s.key === selectedSubject)?.label || selectedSubject
                        }`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsCreateOpen(!isCreateOpen)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-black shadow-2xs transition-all cursor-pointer ${
                    isCreateOpen
                      ? 'bg-slate-900 text-white'
                      : 'bg-[#1c603a] text-white hover:bg-[#154a2c]'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                  <span>{isCreateOpen ? 'AIフォームを閉じる' : 'AIで新しい予想問題を追加'}</span>
                </button>
              </div>

              {isFilterOpen && (
                <div className="p-3 bg-white rounded-3xl border border-stone-200 shadow-sm flex flex-wrap items-center gap-1.5 animate-fadeIn">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSubject('all');
                      setIsFilterOpen(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                      selectedSubject === 'all'
                        ? 'bg-[#1c603a] text-white'
                        : 'text-slate-700 hover:bg-stone-100'
                    }`}
                  >
                    すべて
                  </button>
                  {allSubjects.map((sub) => (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => {
                        setSelectedSubject(sub.key);
                        setIsFilterOpen(false);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                        selectedSubject === sub.key
                          ? 'bg-[#1c603a] text-white'
                          : 'text-slate-700 hover:bg-stone-100'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              )}

              {/* AI Prediction Generator Form (Synced with Google Drive Files) */}
              {isCreateOpen && (
                <div className="bg-[#fdfbf7] p-5 sm:p-6 rounded-3xl border-2 border-[#1c603a]/40 shadow-xs space-y-4 animate-fadeIn">
                  <div className="flex items-center justify-between pb-3 border-b border-stone-200">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-amber-500" />
                      <h3 className="text-sm sm:text-base font-black text-slate-900">
                        AIが過去問の傾向から定期テスト予想問題を自動作成
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {presets.map((p, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setTextPrompt(p.text)}
                          className="px-2.5 py-1 rounded-xl bg-white hover:bg-stone-100 text-[11px] font-black text-slate-700 border border-stone-200 transition-colors cursor-pointer"
                        >
                          ⚡ {p.label}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={3}
                      value={textPrompt}
                      onChange={(e) => setTextPrompt(e.target.value)}
                      placeholder="過去問の問題文や、テスト対策したい単元・重要テーマを入力してください。"
                      className="w-full p-3.5 rounded-2xl border border-stone-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1c603a]"
                    />

                    {/* Select file from Google Drive ("予想テスト問題" or "教材共有") */}
                    <div className="p-3.5 rounded-2xl bg-white border border-stone-200 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          <FolderOpen className="w-3.5 h-3.5 text-[#1c603a]" />
                          <span>Googleドライブの予想問題・教材から分析対象を選択（任意）</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => fetchPracticeTestsFromGas(false)}
                            disabled={isLoadingDrive}
                            className="text-[11px] font-black text-[#1c603a] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isLoadingDrive ? 'animate-spin' : ''}`}
                            />
                            <span>ドライブ一覧を更新</span>
                          </button>
                          {selectedAiDriveKey && (
                            <button
                              type="button"
                              onClick={() => setSelectedAiDriveKey('')}
                              className="text-[11px] font-black text-rose-600 hover:underline cursor-pointer"
                            >
                              クリア
                            </button>
                          )}
                        </div>
                      </div>

                      <select
                        value={selectedAiDriveKey}
                        onChange={(e) => setSelectedAiDriveKey(e.target.value)}
                        className="w-full text-xs border border-stone-300 rounded-xl p-2.5 bg-[#fdfbf7] font-bold focus:outline-none focus:border-[#1c603a] cursor-pointer"
                      >
                        <option value="">
                          -- Googleドライブ上のファイルを選ぶ（{aiSelectableDriveFiles.length}件同期済） --
                        </option>
                        {aiSelectableDriveFiles.map(({ key, group, material }) => (
                          <option key={key} value={key}>
                            [{group} / {material.subject}] {material.title} ({material.fileName})
                          </option>
                        ))}
                      </select>

                      {selectedAiDriveKey && (() => {
                        const chosen = aiSelectableDriveFiles.find(
                          (e) => e.key === selectedAiDriveKey
                        );
                        if (!chosen) return null;
                        return (
                          <div className="text-[11px] font-black text-[#1c603a] bg-[#f4f8f5] px-3 py-2 rounded-xl border border-emerald-200 flex items-center justify-between gap-2">
                            <span className="truncate">
                              選択中: [{chosen.material.subject}] {chosen.material.title}
                            </span>
                            {chosen.material.viewUrl && (
                              <a
                                href={chosen.material.viewUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] underline shrink-0"
                              >
                                <span>ドライブで確認</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {analysisError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-black text-rose-700">
                      {analysisError}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateNewPredictedQuiz}
                    disabled={isAnalyzing}
                    className="w-full py-3 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>
                      {isAnalyzing
                        ? 'AIが過去問を分析＆予想問題作成中...'
                        : '予想問題を生成して一覧に追加'}
                    </span>
                  </button>
                </div>
              )}

              {/* AI Quizzes List */}
              <div className="space-y-3">
                {displayedQuizzes.length === 0 ? (
                  <div className="bg-white rounded-2xl p-8 text-center border border-stone-200/90 shadow-xs space-y-3">
                    <BookOpen className="w-10 h-10 text-stone-300 mx-auto" />
                    <p className="text-sm font-black text-slate-800">
                      該当する定期テスト予想問題がありません
                    </p>
                  </div>
                ) : (
                  displayedQuizzes.map((quiz) => {
                    const standing = getMyQuizStanding(quiz.id);
                    const hasTaken = standing && standing.myScore !== null;
                    const badge = getSubjectColorBadge(quiz.title, quiz.aiAnalysisSummary?.subject);

                    return (
                      <button
                        key={quiz.id}
                        type="button"
                        onClick={() => startQuiz(quiz.id)}
                        className="w-full bg-white hover:bg-stone-50 p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-xs transition-all duration-150 flex items-center gap-4 text-left group cursor-pointer hover:border-slate-400 hover:shadow-sm"
                      >
                        <div
                          className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl shrink-0 flex flex-col items-center justify-center p-2 text-center shadow-2xs border ${badge.bg} ${badge.border}`}
                        >
                          <BookOpen className="w-6 h-6 mb-0.5 opacity-90" />
                          <span className="text-[10px] font-black tracking-tight leading-tight">
                            {badge.label}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-black text-slate-700">
                              定期テスト対策 · 制限時間 {quiz.durationMinutes}分
                            </span>
                            {hasTaken ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-[#1c603a] text-[10px] font-extrabold flex items-center gap-0.5">
                                <Check className="w-3 h-3" />
                                <span>{standing.myScore}点 受験済</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[10px] font-bold">
                                未受験 (全{quiz.questions.length}問)
                              </span>
                            )}
                          </div>

                          <h3 className="text-base sm:text-lg font-black text-slate-900 group-hover:text-[#1c603a] transition-colors truncate">
                            {quiz.title}
                          </h3>

                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-stone-500">
                            <span>◎ {quiz.aiAnalysisSummary?.unit || quiz.weekLabel}</span>
                          </div>
                        </div>

                        <div className="shrink-0 text-stone-300 group-hover:text-slate-800 transition-colors pr-1">
                          <ChevronRight className="w-5 h-5" />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* SEGMENT 2: GOOGLE DRIVE PRACTICE TESTS ("予想テスト問題") ARCHIVE */}
      {/* ============================================================== */}
      {activeSegment === 'student_predictions' && (
        <div className="space-y-5">
          {/* Sub Header Box: Search, Fixed Subject Filters, Refresh & Post Guide Button */}
          <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs space-y-4">
            {!isApiConfigured && (
              <div className="p-3.5 sm:p-4 bg-amber-50 border border-amber-300 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900 font-bold">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-black">【Googleドライブ連携設定が必要です】</span>
                  <span className="ml-1 font-medium text-amber-800">
                    環境変数 <code className="font-mono bg-amber-100 px-1 rounded">VITE_MATERIALS_GAS_URL</code> にGASのウェブアプリURLを設定してください。
                  </span>
                </div>
              </div>
            )}

            {driveFetchError && (
              <div className="p-3.5 sm:p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-rose-900 animate-fadeIn">
                <div className="flex items-start sm:items-center gap-2.5 font-bold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <span className="font-black text-rose-900">【同期エラー】</span>
                    <span className="text-rose-800 ml-1 font-medium">{driveFetchError}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fetchPracticeTestsFromGas(true)}
                  disabled={isLoadingDrive}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
                  <span>🔄 最新に更新</span>
                </button>
              </div>
            )}

            {refreshSuccessNotice && !driveFetchError && (
              <div className="p-3 bg-[#f4f8f5] border border-[#1c603a]/30 rounded-2xl flex items-center gap-2 text-xs font-black text-[#1c603a] animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Googleドライブ「予想テスト問題」フォルダと同期しました（{practiceTests.length}件）
                </span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-stone-100">
              <div>
                <div className="text-[10px] font-black text-[#1c603a] uppercase tracking-wider mb-0.5">
                  ◎ PRACTICE TESTS ARCHIVE · GOOGLE DRIVE SYNC
                </div>
                <h3 className="text-base font-black text-slate-900">
                  みんなの自作テスト予想問題アーカイブ
                </h3>
                <p className="text-xs text-stone-500 font-medium mt-0.5">
                  Googleドライブ「予想テスト問題」フォルダ内のPDF・画像プリントと自動同期しています。
                </p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                <button
                  type="button"
                  onClick={() => fetchPracticeTestsFromGas(true)}
                  disabled={isLoadingDrive}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black transition-all cursor-pointer border border-stone-200 disabled:opacity-60"
                  title="Googleドライブから最新の一覧を取得"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#1c603a] ${isLoadingDrive ? 'animate-spin' : ''}`}
                  />
                  <span>🔄 最新に更新</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsUploadGuideOpen(true)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>＋ 自作テスト予想問題の投稿</span>
                </button>
              </div>
            </div>

            {/* Search & Sort Row */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={predSearchQuery}
                  onChange={(e) => setPredSearchQuery(e.target.value)}
                  placeholder="予想問題タイトル・ファイル名・教科名で検索..."
                  className="w-full pl-9 pr-8 py-2.5 text-xs rounded-2xl bg-[#fdfbf7] border border-stone-200 focus:bg-white focus:border-[#1c603a] font-medium placeholder-stone-400 outline-none transition-all shadow-2xs"
                />
                {predSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setPredSearchQuery('')}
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
                  value={predSortOrder}
                  onChange={(e) => setPredSortOrder(e.target.value as 'newest' | 'oldest')}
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
                <span className="text-[11px] font-black text-stone-400">▽ 教科で絞り込む</span>
                <span className="text-xs font-bold text-stone-500 tabular-nums">
                  {filteredPracticeTests.length}件の予想問題
                  {predSearchQuery && ' (絞り込み中)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {MATERIAL_SUBJECT_TABS.map((subjectLabel) => {
                  const isSelected = predSubject === subjectLabel;
                  return (
                    <button
                      key={subjectLabel}
                      type="button"
                      onClick={() => setPredSubject(subjectLabel)}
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

          {/* Predictions Grid */}
          {isLoadingDrive && !hasLoadedDriveOnce ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-stone-200 space-y-3">
              <Loader2 className="w-10 h-10 text-[#1c603a] animate-spin mx-auto" />
              <h3 className="text-base font-black text-slate-800">
                Googleドライブから予想テスト問題一覧を読み込み中...
              </h3>
              <p className="text-xs text-stone-500">
                「予想テスト問題」フォルダ内のファイルを取得しています。しばらくお待ちください。
              </p>
            </div>
          ) : filteredPracticeTests.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-stone-200 space-y-3">
              <BookOpen className="w-12 h-12 text-stone-300 mx-auto" />
              <h3 className="text-base font-black text-slate-800">
                {predSearchQuery
                  ? `「${predSearchQuery}」に一致する予想問題が見つかりませんでした`
                  : predSubject === 'すべて'
                  ? 'Googleドライブに予想テスト問題がまだありません'
                  : `「${predSubject}」の予想テスト問題はまだありません`}
              </h3>
              <p className="text-xs text-stone-500 max-w-md mx-auto">
                {predSearchQuery
                  ? '検索条件や選択中の教科タブを変更するか、Googleドライブへ新しい予想問題を追加してください。'
                  : '「＋ 自作テスト予想問題の投稿」ボタンから対象教科のGoogleドライブフォルダを開き、PDFや画像をアップロードしてください。'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                {predSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setPredSearchQuery('')}
                    className="px-4 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black cursor-pointer border border-stone-200"
                  >
                    検索ワードを解除
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fetchPracticeTestsFromGas(true)}
                  disabled={isLoadingDrive}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black cursor-pointer border border-stone-200"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
                  <span>🔄 最新に更新</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsUploadGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>＋ 自作テスト予想問題の投稿</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Predictions Cards List */}
              <div className="lg:col-span-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-stone-500 px-1 font-black">
                  <span>◎ 予想テスト問題一覧</span>
                  <span className="lg:hidden text-[11px] text-[#1c603a] font-bold">
                    ※ タップしてプレビューを表示
                  </span>
                  <span className="hidden lg:inline tabular-nums">
                    {filteredPracticeTests.length}件
                  </span>
                </div>

                <div className="space-y-2.5 max-h-[750px] overflow-y-auto pr-1">
                  {filteredPracticeTests.map((pred) => {
                    const isSelected = selectedPrediction?.id === pred.id;
                    const isNew = isItemUnseenNew(
                      { createdAt: pred.updatedAt },
                      predLastSeenRef.current
                    );
                    const updatedLabel = formatDriveUpdatedAt(pred.updatedAt);

                    return (
                      <button
                        key={pred.id}
                        type="button"
                        onClick={() => handlePredCardClick(pred.id)}
                        className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3.5 group ${
                          isSelected
                            ? 'bg-[#f4f8f5] border-2 border-[#1c603a] shadow-xs'
                            : 'bg-white hover:bg-[#fdfbf7] border-stone-200/90 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <div className="w-12 h-12 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center shrink-0">
                            {renderFileBadgeIcon(pred)}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="text-[11px] font-black text-stone-400 uppercase tracking-tight flex items-center gap-1.5 flex-wrap tabular-nums">
                              <span>{renderFileTypeLabel(pred)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatDriveSizeMB(pred.sizeMB)}</span>
                              {isNew && (
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[9px] font-black tracking-normal">
                                  NEW
                                </span>
                              )}
                            </div>

                            <h3 className="text-sm font-black leading-snug my-0.5 text-slate-900 truncate group-hover:text-[#1c603a] transition-colors">
                              {pred.title}
                            </h3>

                            <div className="text-[11px] text-[#1c603a] font-black flex items-center gap-1 mt-0.5 flex-wrap">
                              <span>◎ {pred.subject}</span>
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

              {/* Right Column: Desktop Permanent Preview (LG ONLY) */}
              <div className="hidden lg:block lg:col-span-8">
                <div className="bg-white rounded-3xl p-5 sm:p-7 border border-stone-200/90 shadow-xs transition-all">
                  {selectedPrediction ? (
                    renderPredPreviewContent(false)
                  ) : (
                    <div className="p-12 text-center text-stone-400 font-bold text-xs">
                      予想問題を選択してください
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mobile Slide-Up Modal Sheet (< LG) */}
      {isMobileDetailOpen && selectedPrediction && (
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
                  {selectedPrediction.subject} · 予想問題詳細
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
              {renderPredPreviewContent(true)}

              <div className="pt-2 pb-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setIsMobileDetailOpen(false)}
                  className="w-full py-3 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>予想問題一覧に戻る</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Google Drive Folder Guide Modal ("＋ 自作テスト予想問題の投稿") */}
      {isUploadGuideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsUploadGuideOpen(false)}
        >
          <div
            className="bg-white rounded-3xl p-6 sm:p-8 max-w-xl w-full border border-stone-300 shadow-2xl space-y-5 animate-fadeIn max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-[#1c603a]" />
                <span>＋ 自作テスト予想問題の投稿</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsUploadGuideOpen(false)}
                className="p-1.5 rounded-full text-stone-400 hover:text-slate-800 hover:bg-stone-100 cursor-pointer"
                aria-label="モーダルを閉じる"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Guidance Message */}
            <div className="p-4 rounded-2xl bg-[#f4f8f5] border border-[#1c603a]/25 space-y-2">
              <p className="text-xs sm:text-sm font-black text-slate-900 leading-relaxed">
                予想問題をアップロードしたい教科のGoogleドライブフォルダにPDFや画像を入れるだけで、自動的にこのサイトへ反映されます
              </p>
              <p className="text-[11px] font-bold text-stone-600">
                大容量のPDFや高画質写真もサイズ制限なしでそのまま保存できます。追加後は下の「🔄 一覧を更新する」ボタンで即反映できます。
              </p>
              {practiceRootFolderUrl && (
                <div className="pt-1">
                  <a
                    href={practiceRootFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-black text-[#1c603a] hover:underline"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>「予想テスト問題」親フォルダをGoogleドライブで開く</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {/* Direct Links to Subject Folders in Specified Order */}
            <div className="space-y-2">
              <span className="block text-[11px] font-black text-stone-500">
                ▽ 教科別「予想テスト問題」フォルダ（タップで直接開きます）
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {MATERIAL_FOLDER_SUBJECTS.map((subjectName) => {
                  const { url, isDirectSubfolder } = resolveSubjectFolderLink(
                    subjectName,
                    practiceFolders,
                    practiceRootFolderUrl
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
                onClick={() => setIsUploadGuideOpen(false)}
                className="px-4 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-slate-700 text-xs font-black cursor-pointer text-center"
              >
                閉じる
              </button>

              <button
                type="button"
                onClick={async () => {
                  await fetchPracticeTestsFromGas(true);
                  setIsUploadGuideOpen(false);
                }}
                disabled={isLoadingDrive}
                className="px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
                <span>🔄 一覧を更新する</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Google Drive Iframe Modal */}
      {isFullscreenPreview && selectedPrediction && (
        <div
          className="fixed inset-0 z-[9999] bg-black/95 flex flex-col animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedPrediction.title} 全画面プレビュー`}
        >
          <div className="shrink-0 bg-neutral-950/95 border-b border-white/15 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                {selectedPrediction.title}
              </h3>
              <div className="text-[11px] font-semibold text-stone-400 flex items-center gap-1.5">
                <span>{selectedPrediction.subject}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDriveSizeMB(selectedPrediction.sizeMB)}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {selectedPrediction.viewUrl && (
                <a
                  href={selectedPrediction.viewUrl}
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
              src={selectedPrediction.previewUrl}
              title={selectedPrediction.title}
              className="w-full h-full rounded-2xl border border-white/10 bg-stone-50"
              allow="autoplay"
            />
          </div>
        </div>
      )}
    </div>
  );
};
