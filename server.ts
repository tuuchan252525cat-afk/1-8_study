import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// AI Studio requires the app server to listen on port 3000 (Nginx proxies 8080 -> 3000)
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));

// Same-origin CORS handling (avoid wildcard CORS on authenticated admin endpoints)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try {
      const originUrl = new URL(origin);
      if (originUrl.host === host) {
        res.header('Access-Control-Allow-Origin', origin);
        res.header('Vary', 'Origin');
      }
    } catch {
      // ignore invalid origin
    }
  }
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// AI Test Analysis & Predicted Quiz Generator Endpoint
app.post('/api/ai/analyze-test', async (req, res) => {
  try {
    const {
      fileUrl,
      fileData,
      mimeType,
      textPrompt,
      driveFileId,
      fileTitle,
      fileName,
      subject: requestedSubject,
    } = req.body;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn('GEMINI_API_KEY is not set. Returning smart sample response.');
      const combinedHint = `${requestedSubject || ''} ${fileTitle || ''} ${fileName || ''} ${textPrompt || ''}`;
      const inferredSubject =
        (requestedSubject && requestedSubject !== 'その他' ? requestedSubject : '') ||
        (combinedHint.includes('英語')
          ? '英語'
          : combinedHint.includes('国語')
          ? '国語'
          : combinedHint.includes('化学')
          ? '化学'
          : combinedHint.includes('物理')
          ? '物理'
          : combinedHint.includes('生物')
          ? '生物'
          : combinedHint.includes('地理')
          ? '地理'
          : combinedHint.includes('歴史')
          ? '歴史'
          : '数学');
      const inferredUnit =
        fileTitle?.trim() ||
        (combinedHint.includes('二次関数') ? '二次関数とグラフ' : '定期考査・重点突破テーマ');

      return res.json({
        analysis: {
          subject: inferredSubject,
          unit: inferredUnit,
          keywords: ['基本定義と公式', '頻出計算パターン', '記述の根拠明示', 'ケアレスミス防止', '時間配分'],
          trends: [
            `「${inferredUnit}」の標準問題と典型解法の正確な定着が合否を分けます`,
            '条件設定の読み取りと途中過程の記述が差のつく重要ポイントです',
            '基本事項の確認から応用問題まで段階的に演習し、検算習慣を徹底しましょう'
          ]
        },
        predicted_questions: [
          {
            id: 1,
            question: '2次関数 y = 2(x - 3)^2 + 1 のグラフの頂点の座標として正しいものを答えなさい。',
            options: ['(3, 1)', '(-3, 1)', '(3, -1)', '(1, 3)'],
            correct_index: 0,
            explanation: '標準形 y = a(x - p)^2 + q の頂点は (p, q) です。p = 3, q = 1 より頂点は (3, 1) となります。'
          },
          {
            id: 2,
            question: '2次方程式 x^2 - 6x + k = 0 が異なる2つの実数解をもつときの定数 k の値の範囲を求めなさい。',
            options: ['k < 9', 'k > 9', 'k <= 9', 'k = 9'],
            correct_index: 0,
            explanation: '判別式 D/4 = (-3)^2 - 1*k = 9 - k > 0 より、k < 9 となります。'
          },
          {
            id: 3,
            question: '放物線 y = x^2 - 4x + 5 の頂点の座標を求めなさい。',
            options: ['(2, 1)', '(-2, 1)', '(2, 5)', '(4, 5)'],
            correct_index: 0,
            explanation: '平方完成を行うと y = (x - 2)^2 - 4 + 5 = (x - 2)^2 + 1 となるため、頂点は (2, 1) です。'
          },
          {
            id: 4,
            question: '2次関数 y = -x^2 + 2x + 3 の最大値として正しいものを答えなさい。',
            options: ['4', '3', '1', '5'],
            correct_index: 0,
            explanation: '平方完成すると y = -(x - 1)^2 + 4 となります。x = 1 のとき最大値 4 をとります。'
          },
          {
            id: 5,
            question: '放物線 y = x^2 を x 軸方向に 2、y 軸方向に -3 だけ平行移動した放物線の方程式を求めなさい。',
            options: ['y = (x - 2)^2 - 3', 'y = (x + 2)^2 - 3', 'y = (x - 2)^2 + 3', 'y = x^2 - 2x - 3'],
            correct_index: 0,
            explanation: 'x に x - 2、y に y + 3 を代入すると y + 3 = (x - 2)^2 つまり y = (x - 2)^2 - 3 となります。'
          }
        ]
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const parts: any[] = [];

    const extractedDriveId =
      (typeof driveFileId === 'string' && driveFileId.trim()) ||
      (typeof fileUrl === 'string'
        ? fileUrl.match(/drive\.google\.com\/file\/d\/([^/?#]+)/)?.[1] ||
          fileUrl.match(/[?&]id=([^&]+)/)?.[1] ||
          ''
        : '');

    const fetchTargetUrl = extractedDriveId
      ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(extractedDriveId)}`
      : typeof fileUrl === 'string' && /^https?:\/\//i.test(fileUrl)
      ? fileUrl
      : '';

    let attachedDriveBinary = false;
    if (fetchTargetUrl) {
      try {
        const remoteResp = await fetch(fetchTargetUrl, {
          redirect: 'follow',
          signal: AbortSignal.timeout(20000),
        });
        if (remoteResp.ok) {
          const headerMime = remoteResp.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
          if (!headerMime || !headerMime.includes('text/html')) {
            const arrayBuf = await remoteResp.arrayBuffer();
            if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= 15 * 1024 * 1024) {
              const inferredMime =
                fetchTargetUrl.toLowerCase().split('?')[0].endsWith('.pdf') ||
                String(fileName || '').toLowerCase().endsWith('.pdf')
                  ? 'application/pdf'
                  : 'image/jpeg';
              const resolvedMime =
                (headerMime && headerMime !== 'application/octet-stream' ? headerMime : '') ||
                mimeType ||
                inferredMime;

              if (resolvedMime.startsWith('image/') || resolvedMime === 'application/pdf') {
                parts.push({
                  inlineData: {
                    data: Buffer.from(arrayBuf).toString('base64'),
                    mimeType: resolvedMime,
                  },
                });
                attachedDriveBinary = true;
              }
            }
          }
        }
      } catch (fetchErr) {
        console.warn('Non-fatal error fetching remote file for AI analysis:', fetchErr);
      }
    } else if (fileData && mimeType) {
      const cleanData = fileData.includes('base64,') ? fileData.split('base64,')[1] : fileData;
      parts.push({
        inlineData: {
          data: cleanData,
          mimeType: mimeType,
        },
      });
    }

    const driveMetaLines = [
      fileTitle ? `・タイトル: ${fileTitle}` : '',
      fileName ? `・ファイル名: ${fileName}` : '',
      requestedSubject ? `・教科: ${requestedSubject}` : '',
      fileUrl ? `・参照URL: ${fileUrl}` : '',
    ].filter(Boolean);

    const promptText = `
添付されたテスト問題・教材情報（画像/PDF/タイトル・教科・テキスト）から定期テストの出題傾向を分析し、予想問題を作成してください。
${driveMetaLines.length > 0 ? `【対象ファイル情報（Googleドライブ）】:\n${driveMetaLines.join('\n')}` : ''}
${!attachedDriveBinary && driveMetaLines.length > 0 ? '※ファイル本体が直接取得できない場合は、上記のタイトル・教科・ファイル名および入力テキストから想定される単元・出題傾向を的確に分析してください。' : ''}
${textPrompt ? `【問題文・補足指示】:\n${textPrompt}` : ''}
`.trim();

    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: { parts },
      config: {
        systemInstruction: `あなたは中学校・高校の定期テスト・模試の出題傾向分析および予想問題作成を行うAI講師です。与えられたテスト問題や学習データから傾向を分析し、重要キーワード、傾向のまとめ、および高品質な4択予想問題（5〜10問）を作成してください。必ず指定されたJSON形式のみで応答してください。`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: {
              type: Type.OBJECT,
              properties: {
                subject: { type: Type.STRING, description: '対象科目（例: 数学、英語、国語、理科など）' },
                unit: { type: Type.STRING, description: '単元名・分野（例: 二次関数、関係代名詞など）' },
                keywords: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '頻出キーワード・重要ポイント（最大5個）'
                },
                trends: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '出題傾向のまとめ（最小限の箇条書き3つ程度）'
                }
              },
              required: ['subject', 'unit', 'keywords', 'trends']
            },
            predicted_questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.INTEGER, description: '問題ID (1から始まる整数)' },
                  question: { type: Type.STRING, description: '問題文' },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: '4つの選択肢'
                  },
                  correct_index: { type: Type.INTEGER, description: '正解の選択肢のインデックス (0〜3)' },
                  explanation: { type: Type.STRING, description: '正解の解説文' }
                },
                required: ['id', 'question', 'options', 'correct_index', 'explanation']
              }
            }
          },
          required: ['analysis', 'predicted_questions']
        }
      }
    });

    const resultText = response.text || '{}';
    const jsonParsed = JSON.parse(resultText);
    return res.json(jsonParsed);
  } catch (err: any) {
    console.error('Error handling /api/ai/analyze-test:', err);
    return res.status(500).json({
      error: 'AIによる傾向分析の処理中にエラーが発生しました。',
      message: err.message || String(err),
    });
  }
});

// ==========================================
// Persistent Server-Side Data Storage System
// Prevents data/materials from being lost on app updates
// ==========================================
const DATA_DIR = path.join(__dirname, 'server_data');
const DATA_FILE = path.join(DATA_DIR, 'app_storage.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin_auth.json');

try {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
} catch (e) {
  console.warn('Could not create server_data directory:', e);
}

interface StoredAdminAuth {
  email?: string;
  passwordSalt?: string;
  passwordHash?: string;
  sessionSecret?: string;
  updatedAt?: string;
}

function loadStoredAdminAuth(): StoredAdminAuth {
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch (e) {
    console.warn('Could not read admin_auth.json:', e);
  }
  return {};
}

function saveStoredAdminAuth(patch: Partial<StoredAdminAuth>): StoredAdminAuth {
  const current = loadStoredAdminAuth();
  const next: StoredAdminAuth = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(next, null, 2), 'utf-8');
  } catch (e) {
    console.error('Could not write admin_auth.json:', e);
  }
  return next;
}

let cachedSessionSecret: string | null = null;
function getAdminSessionSecret(): string {
  if (process.env.ADMIN_SESSION_SECRET) {
    return process.env.ADMIN_SESSION_SECRET;
  }
  if (cachedSessionSecret) return cachedSessionSecret;
  const stored = loadStoredAdminAuth();
  if (stored.sessionSecret) {
    cachedSessionSecret = stored.sessionSecret;
    return cachedSessionSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  cachedSessionSecret = generated;
  saveStoredAdminAuth({ sessionSecret: generated });
  return generated;
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createAdminToken(): string {
  const payloadObj = {
    role: 'admin',
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAdminSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyAdminToken(token: string): { role: 'admin' } | null {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getAdminSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  if (!safeEqualStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (
      parsed &&
      parsed.role === 'admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      return { role: 'admin' };
    }
  } catch {
    return null;
  }
  return null;
}

interface AdminRequest extends Request {
  adminUser?: { role: 'admin' };
}

function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = verifyAdminToken(bearer);
  if (!verified) {
    return res.status(401).json({ error: '管理者認証が必要です。再度ログインしてください。' });
  }
  req.adminUser = verified;
  next();
}

interface ServerData {
  materials: any[];
  quizzes: any[];
  testRecords: any[];
  periodicTests: any[];
  deletedTestTitles: string[];
  posts: any[];
  customSubjects: any[];
  quizSubmissions: any[];
  lastUpdated: string;
}

function isOctoberPost(p: any): boolean {
  if (!p) return false;
  if (['post-1', 'post-2', 'post-3', 'post-4'].includes(p.id || '')) return true;
  const createdAt = String(p.createdAt || '');
  if (createdAt.includes('-10-') || createdAt.startsWith('2026-10')) {
    const d = new Date(createdAt);
    if (!isNaN(d.getTime()) && d.getFullYear() === 2026 && d.getMonth() === 9) {
      return true;
    }
  }
  return false;
}

function loadServerStorage(): ServerData {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      const deletedTestTitles: string[] = Array.isArray(parsed.deletedTestTitles)
        ? parsed.deletedTestTitles.filter((t: any) => typeof t === 'string' && t.trim())
        : [];
      const deletedSet = new Set(deletedTestTitles);
      return {
        materials: Array.isArray(parsed.materials) ? parsed.materials : [],
        quizzes: Array.isArray(parsed.quizzes) ? parsed.quizzes : [],
        testRecords: (Array.isArray(parsed.testRecords) ? parsed.testRecords : []).filter(
          (r: any) => r && !deletedSet.has(r.testTitle)
        ),
        periodicTests: (Array.isArray(parsed.periodicTests) ? parsed.periodicTests : []).filter(
          (p: any) => p && !deletedSet.has(p.title)
        ),
        deletedTestTitles,
        posts: (Array.isArray(parsed.posts) ? parsed.posts : []).filter((p: any) => p && !isOctoberPost(p)),
        customSubjects: Array.isArray(parsed.customSubjects) ? parsed.customSubjects : [],
        quizSubmissions: Array.isArray(parsed.quizSubmissions) ? parsed.quizSubmissions : [],
        lastUpdated: parsed.lastUpdated || new Date().toISOString(),
      };
    }
  } catch (err) {
    console.error('Error reading server storage:', err);
  }
  return {
    materials: [],
    quizzes: [],
    testRecords: [],
    periodicTests: [],
    deletedTestTitles: [],
    posts: [],
    customSubjects: [],
    quizSubmissions: [],
    lastUpdated: new Date().toISOString(),
  };
}

function saveServerStorage(patch: Partial<ServerData>): ServerData {
  const current = loadServerStorage();
  const merged: ServerData = {
    ...current,
    ...patch,
    lastUpdated: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(merged, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing server storage:', err);
  }
  return merged;
}

const SERVER_PUBLIC_TOP_LIMIT = 5;

const SERVER_STANDARD_SUBJECTS: Array<{ key: string; label: string }> = [
  { key: 'japanese', label: '国語' },
  { key: 'math', label: '数学' },
  { key: 'english', label: '英語' },
  { key: 'geography', label: '地理' },
  { key: 'history', label: '歴史' },
  { key: 'biology', label: '生物' },
  { key: 'chemistry', label: '化学' },
  { key: 'physics', label: '物理' },
  { key: 'home', label: '家庭' },
  { key: 'kimiron', label: 'きみろん' },
  { key: 'other', label: 'その他' },
];

const SERVER_KEY_TO_LABEL: Record<string, string> = Object.fromEntries(
  SERVER_STANDARD_SUBJECTS.map((s) => [s.key, s.label])
);
const SERVER_LABEL_TO_KEY: Record<string, string> = Object.fromEntries(
  SERVER_STANDARD_SUBJECTS.map((s) => [s.label, s.key])
);

function createDefaultServerSubjectMaxScores(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of SERVER_STANDARD_SUBJECTS) {
    out[s.label] = 100;
  }
  return out;
}

function normalizeServerSubjectMaxScores(raw: any): Record<string, number> {
  const normalized = createDefaultServerSubjectMaxScores();
  if (!raw || typeof raw !== 'object') return normalized;
  for (const s of SERVER_STANDARD_SUBJECTS) {
    const candidate = raw[s.label] ?? raw[s.key];
    const parsed = Math.floor(Number(candidate));
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 10000) {
      normalized[s.label] = parsed;
    }
  }
  return normalized;
}

const SERVER_DEFAULT_ENABLED_SUBJECTS: string[] = SERVER_STANDARD_SUBJECTS.map((s) => s.label);

function normalizeServerEnabledSubjects(raw: any): string[] {
  if (!Array.isArray(raw)) {
    return [...SERVER_DEFAULT_ENABLED_SUBJECTS];
  }
  const selectedLabels = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (SERVER_KEY_TO_LABEL[trimmed]) {
      selectedLabels.add(SERVER_KEY_TO_LABEL[trimmed]);
    } else if (SERVER_LABEL_TO_KEY[trimmed]) {
      selectedLabels.add(trimmed);
    }
  }
  const ordered = SERVER_STANDARD_SUBJECTS.filter((s) => selectedLabels.has(s.label)).map(
    (s) => s.label
  );
  return ordered.length > 0 ? ordered : [...SERVER_DEFAULT_ENABLED_SUBJECTS];
}

function getServerOfficialSubjectMaxScore(
  subjectMaxScores: Record<string, number | undefined> | undefined,
  subjectKey: string,
  subjectLabel?: string,
  customFallbackMax?: number
): number {
  const resolvedLabel = SERVER_KEY_TO_LABEL[subjectKey] || subjectLabel || subjectKey;
  const resolvedKey = SERVER_LABEL_TO_KEY[resolvedLabel] || subjectKey;
  const isStandard = Boolean(SERVER_KEY_TO_LABEL[subjectKey] || (subjectLabel && SERVER_LABEL_TO_KEY[subjectLabel]));

  if (subjectMaxScores && typeof subjectMaxScores === 'object') {
    const rawVal =
      subjectMaxScores[resolvedLabel] ??
      subjectMaxScores[resolvedKey] ??
      subjectMaxScores[subjectKey];
    const parsed = Math.floor(Number(rawVal));
    if (Number.isFinite(parsed) && parsed >= 1) {
      return parsed;
    }
  }

  if (isStandard) return 100;
  const parsedCustom = Math.floor(Number(customFallbackMax));
  return Number.isFinite(parsedCustom) && parsedCustom >= 1 ? parsedCustom : 100;
}

function applyServerOfficialMaxScoresToRecord(
  record: any,
  subjectMaxScores: Record<string, number | undefined> | undefined,
  clampScoresToMax: boolean,
  customSubjects: any[] = []
): any {
  if (!record || !record.scores || typeof record.scores !== 'object') {
    return record;
  }

  const nextScores: Record<string, number> = {};
  const nextMaxScores: Record<string, number> = {};
  const nextDetails: Array<{ subjectKey: string; subject: string; score: number; maxScore: number }> = [];

  for (const [key, rawScore] of Object.entries(record.scores)) {
    if (rawScore === undefined || rawScore === null) continue;
    const existingDetail = Array.isArray(record.subjectDetails)
      ? record.subjectDetails.find((d: any) => d?.subjectKey === key)
      : undefined;
    const customMatch = Array.isArray(customSubjects)
      ? customSubjects.find((s: any) => s?.key === key)
      : undefined;
    const label =
      SERVER_KEY_TO_LABEL[key] ||
      existingDetail?.subject ||
      customMatch?.label ||
      key ||
      'その他';
    const fallbackCustomMax = record.maxScores?.[key] ?? existingDetail?.maxScore;
    const officialMax = getServerOfficialSubjectMaxScore(
      subjectMaxScores,
      key,
      label,
      Number(fallbackCustomMax)
    );
    const numericScore = Math.max(0, Math.floor(Number(rawScore) || 0));
    const finalScore = clampScoresToMax ? Math.min(officialMax, numericScore) : numericScore;

    nextScores[key] = finalScore;
    nextMaxScores[key] = officialMax;
    nextDetails.push({
      subjectKey: key,
      subject: label,
      score: finalScore,
      maxScore: officialMax,
    });
  }

  if (nextDetails.length === 0) return record;

  const totalScore = nextDetails.reduce((acc, d) => acc + d.score, 0);
  const totalMaxScore = Math.max(1, nextDetails.reduce((acc, d) => acc + d.maxScore, 0));
  const subjectCount = Math.max(1, nextDetails.length);
  const averageScore = calcServerSubjectAverage(totalScore, subjectCount);

  return {
    ...record,
    scores: nextScores,
    maxScores: nextMaxScores,
    subjectDetails: nextDetails,
    subjectCount,
    averageScore,
    totalScore,
    totalMaxScore,
  };
}

function getServerRecordMaxScore(r: any): number {
  if (typeof r?.totalMaxScore === 'number' && r.totalMaxScore > 0) {
    return r.totalMaxScore;
  }
  if (Array.isArray(r?.subjectDetails) && r.subjectDetails.length > 0) {
    const sum = r.subjectDetails.reduce((acc: number, d: any) => acc + (Number(d?.maxScore) || 100), 0);
    if (sum > 0) return sum;
  }
  if (r?.scores && typeof r.scores === 'object') {
    const keys = Object.keys(r.scores).filter((k) => r.scores[k] !== undefined && r.scores[k] !== null);
    if (keys.length > 0) {
      return keys.reduce((acc, k) => acc + (Number(r.maxScores?.[k] ?? 100) || 100), 0);
    }
  }
  return 500;
}

function getServerRecordSubjectCount(r: any): number {
  if (typeof r?.subjectCount === 'number' && r.subjectCount >= 1) {
    return Math.floor(r.subjectCount);
  }
  if (Array.isArray(r?.subjectDetails) && r.subjectDetails.length > 0) {
    return r.subjectDetails.length;
  }
  if (r?.scores && typeof r.scores === 'object') {
    const count = Object.keys(r.scores).filter(
      (k) => r.scores[k] !== undefined && r.scores[k] !== null
    ).length;
    if (count >= 1) return count;
  }
  return Math.max(1, Math.round(getServerRecordMaxScore(r) / 100));
}

function calcServerSubjectAverage(score: number, subjectCount: number): number {
  const val = Math.round((score / Math.max(1, subjectCount)) * 10) / 10;
  return Object.is(val, -0) ? 0 : val;
}

function calcServerRate(score: number, maxScore: number): number {
  return Math.round((score / Math.max(1, maxScore)) * 1000) / 10;
}

function findServerLowestAverageBaseline(records: any[]): any | null {
  if (!records || records.length === 0) return null;
  let best = records[0];
  let bestAvg = (Number(best.totalScore) || 0) / Math.max(1, getServerRecordSubjectCount(best));
  let bestRate = ((Number(best.totalScore) || 0) / Math.max(1, getServerRecordMaxScore(best))) * 100;
  let bestDate = String(best.testDate || '');

  for (let i = 1; i < records.length; i++) {
    const curr = records[i];
    const currScore = Number(curr.totalScore) || 0;
    const currAvg = currScore / Math.max(1, getServerRecordSubjectCount(curr));
    const currRate = (currScore / Math.max(1, getServerRecordMaxScore(curr))) * 100;
    const currDate = String(curr.testDate || '');

    if (currAvg < bestAvg - 1e-9) {
      best = curr;
      bestAvg = currAvg;
      bestRate = currRate;
      bestDate = currDate;
    } else if (Math.abs(currAvg - bestAvg) <= 1e-9) {
      if (currRate < bestRate - 1e-9) {
        best = curr;
        bestAvg = currAvg;
        bestRate = currRate;
        bestDate = currDate;
      } else if (Math.abs(currRate - bestRate) <= 1e-9 && currDate < bestDate) {
        best = curr;
        bestAvg = currAvg;
        bestRate = currRate;
        bestDate = currDate;
      }
    }
  }
  return best;
}

// Admin Auth Endpoints (Password-only)
app.get('/api/admin/status', (_req, res) => {
  const envPassword = getEnvAdminPassword();
  const stored = loadStoredAdminAuth();
  const hasStoredAdmin = Boolean(stored.passwordHash && stored.passwordSalt);
  res.json({
    configured: Boolean(envPassword || hasStoredAdmin),
    hasEnvAdmin: Boolean(envPassword),
    hasStoredAdmin,
  });
});

app.post('/api/admin/setup', (req, res) => {
  const envPassword = getEnvAdminPassword();
  const stored = loadStoredAdminAuth();
  if (envPassword || (stored.passwordHash && stored.passwordSalt)) {
    return res.status(403).json({ error: '管理者パスワードは既に設定済みです。ログインしてください。' });
  }
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6) {
    return res.status(400).json({ error: 'パスワードは6文字以上で設定してください。' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(password, salt);
  saveStoredAdminAuth({
    passwordSalt: salt,
    passwordHash: hash,
  });
  const token = createAdminToken();
  return res.json({
    token,
    admin: {
      role: 'admin',
      nickname: 'クラス管理者',
    },
  });
});

app.post('/api/admin/login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    return res.status(400).json({ error: '管理者パスワードを入力してください。' });
  }

  const envPassword = getEnvAdminPassword();
  if (envPassword) {
    if (safeEqualStrings(password, envPassword)) {
      const token = createAdminToken();
      return res.json({
        token,
        admin: {
          role: 'admin',
          nickname: 'クラス管理者',
        },
      });
    }
    return res.status(401).json({ error: '管理者パスワードが正しくありません。' });
  }

  const stored = loadStoredAdminAuth();
  if (stored.passwordSalt && stored.passwordHash) {
    const candidateHash = hashPasswordScrypt(password, stored.passwordSalt);
    if (safeEqualStrings(candidateHash, stored.passwordHash)) {
      const token = createAdminToken();
      return res.json({
        token,
        admin: {
          role: 'admin',
          nickname: 'クラス管理者',
        },
      });
    }
  }

  return res.status(401).json({ error: '管理者パスワードが正しくありません。' });
});

app.get('/api/admin/verify', requireAdmin, (_req: AdminRequest, res) => {
  res.json({
    valid: true,
    admin: {
      role: 'admin',
      nickname: 'クラス管理者',
    },
  });
});

// Admin Test Schedule & Publication Management Endpoints
app.get('/api/admin/tests', requireAdmin, (_req, res) => {
  const data = loadServerStorage();
  const deletedSet = new Set(data.deletedTestTitles || []);
  const countsByTitle = new Map<string, number>();
  (data.testRecords || []).forEach((r: any) => {
    const title = typeof r?.testTitle === 'string' ? r.testTitle.trim() : '';
    if (title && !deletedSet.has(title)) {
      countsByTitle.set(title, (countsByTitle.get(title) || 0) + 1);
    }
  });

  const testMap = new Map<string, any>();
  (data.periodicTests || []).forEach((p: any) => {
    const title = typeof p?.title === 'string' ? p.title.trim() : '';
    if (!title || deletedSet.has(title)) return;
    testMap.set(title, {
      id: p.id,
      title,
      date: p.date || '',
      isPublished: Boolean(p.isPublished),
      subjectMaxScores: normalizeServerSubjectMaxScores(p.subjectMaxScores),
      enabledSubjects: normalizeServerEnabledSubjects(p.enabledSubjects),
      submittedCount: countsByTitle.get(title) || 0,
      createdAt: p.createdAt,
      hasSchedule: true,
    });
  });

  countsByTitle.forEach((count, title) => {
    if (!testMap.has(title)) {
      testMap.set(title, {
        id: `record-only-${title}`,
        title,
        date: '',
        isPublished: false,
        subjectMaxScores: createDefaultServerSubjectMaxScores(),
        enabledSubjects: [...SERVER_DEFAULT_ENABLED_SUBJECTS],
        submittedCount: count,
        hasSchedule: false,
      });
    }
  });

  const tests = Array.from(testMap.values()).sort((a, b) =>
    (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99')
  );
  res.json({ tests });
});

app.post('/api/admin/tests', requireAdmin, (req, res) => {
  try {
    const id = typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : `periodic-${Date.now()}`;
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const oldTitle = typeof req.body?.oldTitle === 'string' ? req.body.oldTitle.trim() : '';
    const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
    const requestedPublished = typeof req.body?.isPublished === 'boolean' ? req.body.isPublished : undefined;

    if (!title) {
      return res.status(400).json({ error: 'テスト名を入力してください。' });
    }

    const current = loadServerStorage();
    const deletedSet = new Set(current.deletedTestTitles || []);
    deletedSet.delete(title);

    const existing = (current.periodicTests || []).find(
      (p: any) => p.id === id || (oldTitle && p.title === oldTitle) || p.title === title
    );

    const normalizedSubjectMaxScores = normalizeServerSubjectMaxScores(
      req.body?.subjectMaxScores ?? existing?.subjectMaxScores
    );
    const normalizedEnabledSubjects = normalizeServerEnabledSubjects(
      req.body?.enabledSubjects ?? existing?.enabledSubjects
    );

    const nextSchedule = {
      id: existing?.id || id,
      title,
      date,
      isPublished: requestedPublished !== undefined ? requestedPublished : Boolean(existing?.isPublished),
      subjectMaxScores: normalizedSubjectMaxScores,
      enabledSubjects: normalizedEnabledSubjects,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    const nextPeriodicTests = [
      ...(current.periodicTests || []).filter(
        (p: any) => p.id !== nextSchedule.id && p.title !== title && (!oldTitle || p.title !== oldTitle)
      ),
      nextSchedule,
    ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const nowIso = new Date().toISOString();
    const nextTestRecords = (current.testRecords || []).map((r: any) => {
      const rTitle = typeof r?.testTitle === 'string' ? r.testTitle.trim() : '';
      const matchesTarget = (oldTitle && rTitle === oldTitle) || rTitle === title;
      if (!matchesTarget) return r;
      return applyServerOfficialMaxScoresToRecord(
        {
          ...r,
          testTitle: title,
          testDate: date || r.testDate,
          updatedAt: nowIso,
        },
        normalizedSubjectMaxScores,
        false,
        current.customSubjects
      );
    });

    saveServerStorage({
      periodicTests: nextPeriodicTests,
      testRecords: nextTestRecords,
      deletedTestTitles: Array.from(deletedSet),
    });

    res.json({ success: true, test: nextSchedule });
  } catch (err: any) {
    res.status(500).json({ error: 'テスト日程の保存に失敗しました', message: err.message });
  }
});

app.patch('/api/admin/tests/publish', requireAdmin, (req, res) => {
  try {
    const testId = typeof req.body?.testId === 'string' ? req.body.testId.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
    const isPublished = Boolean(req.body?.isPublished);

    if (!testId && !title) {
      return res.status(400).json({ error: '対象のテストが指定されていません。' });
    }

    const current = loadServerStorage();
    const existing = (current.periodicTests || []).find(
      (p: any) => (testId && p.id === testId) || (title && p.title === title)
    );

    const updatedSchedule = existing
      ? {
          ...existing,
          isPublished,
          subjectMaxScores: normalizeServerSubjectMaxScores(existing.subjectMaxScores),
          enabledSubjects: normalizeServerEnabledSubjects(existing.enabledSubjects),
        }
      : {
          id: testId && !testId.startsWith('record-only-') ? testId : `periodic-${Date.now()}`,
          title,
          date,
          isPublished,
          subjectMaxScores: createDefaultServerSubjectMaxScores(),
          enabledSubjects: [...SERVER_DEFAULT_ENABLED_SUBJECTS],
          createdAt: new Date().toISOString(),
        };

    const nextPeriodicTests = [
      ...(current.periodicTests || []).filter(
        (p: any) => p.id !== updatedSchedule.id && (!updatedSchedule.title || p.title !== updatedSchedule.title)
      ),
      updatedSchedule,
    ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    saveServerStorage({ periodicTests: nextPeriodicTests });
    res.json({ success: true, test: updatedSchedule });
  } catch (err: any) {
    res.status(500).json({ error: '公開設定の更新に失敗しました', message: err.message });
  }
});

// 1. Get server-persisted data (testRecords strictly scoped to requesting studentNumber)
app.get('/api/data', (req, res) => {
  const data = loadServerStorage();
  const studentNumber = Number(req.query.studentNumber);
  const filteredTestRecords =
    Number.isFinite(studentNumber) && studentNumber > 0
      ? (data.testRecords || []).filter((r: any) => Number(r?.studentNumber) === studentNumber)
      : [];
  res.json({
    ...data,
    testRecords: filteredTestRecords,
  });
});

// 1b. Privacy-safe server-computed TOP-N anonymous rankings & caller's own standing
app.get('/api/data/rankings', (req, res) => {
  try {
    const data = loadServerStorage();
    const testTitle = typeof req.query.testTitle === 'string' ? req.query.testTitle.trim() : '';
    const studentNumber = Number(req.query.studentNumber);
    const requestedLimit = Number(req.query.limit);
    const topLimit =
      Number.isFinite(requestedLimit) && requestedLimit >= 1 && requestedLimit <= 20
        ? Math.floor(requestedLimit)
        : SERVER_PUBLIC_TOP_LIMIT;

    const deletedSet = new Set(data.deletedTestTitles || []);
    const allRecords = (data.testRecords || []).filter(
      (r: any) => r?.testTitle && !deletedSet.has(r.testTitle)
    );
    const testTitles = Array.from(
      new Set(allRecords.map((r: any) => r?.testTitle).filter((t: any) => typeof t === 'string' && t.trim()))
    );

    if (!testTitle || deletedSet.has(testTitle)) {
      return res.json({
        testTitles,
        isPublished: false,
        topRankings: [],
        topGrowthRankings: [],
        totalParticipants: 0,
        myStanding: null,
      });
    }

    const schedule = (data.periodicTests || []).find(
      (p: any) => typeof p?.title === 'string' && p.title.trim() === testTitle
    );
    const isPublished = Boolean(schedule?.isPublished);

    if (!isPublished) {
      return res.json({
        testTitles,
        isPublished: false,
        topRankings: [],
        topGrowthRankings: [],
        totalParticipants: 0,
        myStanding: null,
      });
    }

    const currentRecords = allRecords.filter((r: any) => r?.testTitle === testTitle);
    const scored = currentRecords.map((r: any) => {
      const score = Number(r.totalScore) || 0;
      const maxScore = getServerRecordMaxScore(r);
      const scoreRate = calcServerRate(score, maxScore);
      const subjectCount = getServerRecordSubjectCount(r);
      const averageScore =
        typeof r.averageScore === 'number' && Number.isFinite(r.averageScore)
          ? Math.round(r.averageScore * 10) / 10
          : calcServerSubjectAverage(score, subjectCount);
      return {
        studentNumber: Number(r.studentNumber),
        score,
        maxScore,
        scoreRate,
        subjectCount,
        averageScore,
      };
    });

    scored.sort((a, b) => {
      if (Math.abs(b.scoreRate - a.scoreRate) > 1e-9) return b.scoreRate - a.scoreRate;
      return b.score - a.score;
    });

    const topRankings: Array<{
      rank: number;
      score: number;
      maxScore: number;
      scoreRate: number;
      subjectCount: number;
      averageScore: number;
    }> = [];
    let currentRank = 1;
    let myRank: number | null = null;
    let mySubjectCount: number | null = null;
    let myAverageScore: number | null = null;
    for (let i = 0; i < scored.length; i++) {
      if (i > 0 && scored[i].scoreRate < scored[i - 1].scoreRate - 1e-9) {
        currentRank = i + 1;
      }
      if (Number.isFinite(studentNumber) && scored[i].studentNumber === studentNumber) {
        myRank = currentRank;
        mySubjectCount = scored[i].subjectCount;
        myAverageScore = scored[i].averageScore;
      }
      if (currentRank <= topLimit && topRankings.length < topLimit) {
        topRankings.push({
          rank: currentRank,
          score: scored[i].score,
          maxScore: scored[i].maxScore,
          scoreRate: scored[i].scoreRate,
          subjectCount: scored[i].subjectCount,
          averageScore: scored[i].averageScore,
        });
      }
    }

    // Compute growth against each student's lowest all-subject average test across ALL records
    const recordsByStudent = new Map<number, any[]>();
    allRecords.forEach((r: any) => {
      if (r?.studentNumber !== undefined) {
        const num = Number(r.studentNumber);
        const list = recordsByStudent.get(num) || [];
        list.push(r);
        recordsByStudent.set(num, list);
      }
    });

    const growthItems: Array<{
      studentNumber: number;
      rateDelta: number;
    }> = [];
    scored.forEach((curr) => {
      const studentRecords = recordsByStudent.get(curr.studentNumber) || [];
      let rateDelta = 0;
      if (studentRecords.length > 1) {
        const baseline = findServerLowestAverageBaseline(studentRecords);
        if (baseline && baseline.testTitle !== testTitle) {
          const baseScore = Number(baseline.totalScore) || 0;
          const baseMax = Math.max(1, getServerRecordMaxScore(baseline));
          const currExactRate = (curr.score / Math.max(1, curr.maxScore)) * 100;
          const baseExactRate = (baseScore / baseMax) * 100;
          const rounded = Math.round((currExactRate - baseExactRate) * 10) / 10;
          rateDelta = Object.is(rounded, -0) || Math.abs(rounded) < 0.05 ? 0 : rounded;
        }
      }
      growthItems.push({
        studentNumber: curr.studentNumber,
        rateDelta,
      });
    });

    growthItems.sort((a, b) => b.rateDelta - a.rateDelta);

    const topGrowthRankings: Array<{
      rank: number;
      rateDelta: number;
    }> = [];
    let growthRank = 1;
    let myGrowthRank: number | null = null;
    let myGrowthRateDelta: number | null = null;

    for (let i = 0; i < growthItems.length; i++) {
      if (i > 0 && growthItems[i].rateDelta < growthItems[i - 1].rateDelta - 1e-9) {
        growthRank = i + 1;
      }
      if (Number.isFinite(studentNumber) && growthItems[i].studentNumber === studentNumber) {
        myGrowthRank = growthRank;
        myGrowthRateDelta = growthItems[i].rateDelta;
      }
      if (growthRank <= topLimit && topGrowthRankings.length < topLimit) {
        topGrowthRankings.push({
          rank: growthRank,
          rateDelta: growthItems[i].rateDelta,
        });
      }
    }

    res.json({
      testTitles,
      isPublished: true,
      topRankings,
      topGrowthRankings,
      totalParticipants: scored.length,
      myStanding: Number.isFinite(studentNumber)
        ? {
            myRank,
            growthRank: myGrowthRank,
            growthRateDelta: myGrowthRateDelta,
            subjectCount: mySubjectCount,
            averageScore: myAverageScore,
          }
        : null,
    });
  } catch (err: any) {
    console.error('Error computing /api/data/rankings:', err);
    res.status(500).json({ error: 'Rankings computation failed' });
  }
});

// 2. Safe bidirectional sync: merges client and server items by unique ID (union, never drops items, respects deletedTestTitles)
app.post('/api/data/sync', (req, res) => {
  try {
    const clientData: Partial<ServerData> & {
      studentNumber?: number;
      restoredTestTitle?: string;
    } = req.body || {};
    const serverData = loadServerStorage();

    // Update deletedTestTitles (remove restoredTestTitle if user explicitly recreated it)
    const deletedSet = new Set<string>([
      ...(serverData.deletedTestTitles || []),
      ...(Array.isArray(clientData.deletedTestTitles) ? clientData.deletedTestTitles : []),
    ]);
    if (typeof clientData.restoredTestTitle === 'string' && clientData.restoredTestTitle.trim()) {
      deletedSet.delete(clientData.restoredTestTitle.trim());
    }
    const mergedDeletedTitles = Array.from(deletedSet);

    // Union merge materials
    const materialsMap = new Map<string, any>();
    (serverData.materials || []).forEach((m) => { if (m?.id) materialsMap.set(m.id, m); });
    (clientData.materials || []).forEach((m) => { if (m?.id) materialsMap.set(m.id, m); });
    const mergedMaterials = Array.from(materialsMap.values());

    // Union merge quizzes
    const quizzesMap = new Map<string, any>();
    (serverData.quizzes || []).forEach((q) => { if (q?.id) quizzesMap.set(q.id, q); });
    (clientData.quizzes || []).forEach((q) => { if (q?.id) quizzesMap.set(q.id, q); });
    const mergedQuizzes = Array.from(quizzesMap.values());

    // Union merge periodic tests (excluding deleted; server authority preserves isPublished & subjectMaxScores)
    const periodicMap = new Map<string, any>();
    (serverData.periodicTests || []).forEach((p) => {
      if (p?.id && p?.title && !deletedSet.has(p.title)) {
        periodicMap.set(p.id, {
          ...p,
          isPublished: Boolean(p.isPublished),
          subjectMaxScores: normalizeServerSubjectMaxScores(p.subjectMaxScores),
          enabledSubjects: normalizeServerEnabledSubjects(p.enabledSubjects),
        });
      }
    });
    (clientData.periodicTests || []).forEach((p) => {
      if (p?.id && p?.title && !deletedSet.has(p.title)) {
        const existing = periodicMap.get(p.id);
        if (!existing) {
          periodicMap.set(p.id, {
            ...p,
            isPublished: false,
            subjectMaxScores: normalizeServerSubjectMaxScores(p.subjectMaxScores),
            enabledSubjects: normalizeServerEnabledSubjects(p.enabledSubjects),
          });
        }
      }
    });
    const mergedPeriodicTests = Array.from(periodicMap.values());
    const scheduleByTitle = new Map<string, any>();
    mergedPeriodicTests.forEach((p) => {
      if (p?.title) scheduleByTitle.set(String(p.title).trim(), p);
    });

    // Union merge custom subjects before normalizing records
    const subjectsMap = new Map<string, any>();
    (serverData.customSubjects || []).forEach((s) => { if (s?.key) subjectsMap.set(s.key, s); });
    (clientData.customSubjects || []).forEach((s) => { if (s?.key) subjectsMap.set(s.key, s); });
    const mergedSubjects = Array.from(subjectsMap.values());

    // Union merge test records on disk (excluding deleted test titles) without clamping or deleting existing registered scores
    const recordsMap = new Map<string, any>();
    (serverData.testRecords || []).forEach((r) => {
      if (r?.testTitle && r?.studentNumber !== undefined && !deletedSet.has(r.testTitle)) {
        recordsMap.set(`${r.testTitle}__${r.studentNumber}`, r);
      }
    });
    (clientData.testRecords || []).forEach((r) => {
      if (r?.testTitle && r?.studentNumber !== undefined && !deletedSet.has(r.testTitle)) {
        const key = `${r.testTitle}__${r.studentNumber}`;
        const existingServerRec = recordsMap.get(key);
        const existingUpdated = String(existingServerRec?.updatedAt || '');
        const incomingUpdated = String(r?.updatedAt || '');
        if (existingServerRec && existingUpdated && (!incomingUpdated || existingUpdated > incomingUpdated)) {
          return;
        }
        const officialSchedule = scheduleByTitle.get(String(r.testTitle).trim());
        const normalizedRecord = officialSchedule
          ? applyServerOfficialMaxScoresToRecord(
              r,
              officialSchedule.subjectMaxScores,
              false,
              mergedSubjects
            )
          : r;
        recordsMap.set(key, normalizedRecord);
      }
    });
    const mergedRecords = Array.from(recordsMap.values());

    // Union merge posts (excluding deleted October posts)
    const postsMap = new Map<string, any>();
    (serverData.posts || []).forEach((p) => { if (p?.id && !isOctoberPost(p)) postsMap.set(p.id, p); });
    (clientData.posts || []).forEach((p) => { if (p?.id && !isOctoberPost(p)) postsMap.set(p.id, p); });
    const mergedPosts = Array.from(postsMap.values());

    // Union merge quiz submissions
    const subsMap = new Map<string, any>();
    (serverData.quizSubmissions || []).forEach((s) => { if (s?.id) subsMap.set(s.id, s); });
    (clientData.quizSubmissions || []).forEach((s) => { if (s?.id) subsMap.set(s.id, s); });
    const mergedSubs = Array.from(subsMap.values());

    const saved = saveServerStorage({
      materials: mergedMaterials,
      quizzes: mergedQuizzes,
      testRecords: mergedRecords,
      periodicTests: mergedPeriodicTests,
      deletedTestTitles: mergedDeletedTitles,
      posts: mergedPosts,
      customSubjects: mergedSubjects,
      quizSubmissions: mergedSubs,
    });

    const callerNum = Number(clientData.studentNumber);
    const callerRecords =
      Number.isFinite(callerNum) && callerNum > 0
        ? (saved.testRecords || []).filter((r: any) => Number(r?.studentNumber) === callerNum)
        : [];

    res.json({
      success: true,
      data: {
        ...saved,
        testRecords: callerRecords,
      },
    });
  } catch (err: any) {
    console.error('Error during /api/data/sync:', err);
    res.status(500).json({ error: 'Sync failed', message: err.message });
  }
});

// 2b. Cascade delete a periodic test and all associated testRecords on server (Admin Only)
app.delete('/api/data/tests', requireAdmin, (req, res) => {
  try {
    const title =
      typeof req.query.title === 'string'
        ? req.query.title.trim()
        : typeof req.body?.title === 'string'
        ? req.body.title.trim()
        : '';
    const testId =
      typeof req.query.testId === 'string'
        ? req.query.testId.trim()
        : typeof req.body?.testId === 'string'
        ? req.body.testId.trim()
        : '';

    const current = loadServerStorage();
    const deletedSet = new Set<string>(current.deletedTestTitles || []);
    if (title) deletedSet.add(title);

    const nextPeriodicTests = (current.periodicTests || []).filter((p: any) => {
      if (testId && p?.id === testId) return false;
      if (title && p?.title === title) return false;
      return true;
    });

    const nextTestRecords = (current.testRecords || []).filter((r: any) => {
      if (title && r?.testTitle === title) return false;
      return true;
    });

    saveServerStorage({
      periodicTests: nextPeriodicTests,
      testRecords: nextTestRecords,
      deletedTestTitles: Array.from(deletedSet),
    });

    res.json({ success: true, deletedTitle: title, deletedId: testId });
  } catch (err: any) {
    console.error('Error deleting test from server storage:', err);
    res.status(500).json({ error: 'Failed to delete test', message: err.message });
  }
});

// 3. Add or update material directly
app.post('/api/data/materials', (req, res) => {
  try {
    const material = req.body;
    if (!material || !material.id) {
      return res.status(400).json({ error: 'Invalid material data' });
    }
    const current = loadServerStorage();
    const existingIdx = current.materials.findIndex((m) => m.id === material.id);
    let nextMaterials: any[];
    if (existingIdx >= 0) {
      nextMaterials = [...current.materials];
      nextMaterials[existingIdx] = material;
    } else {
      nextMaterials = [material, ...current.materials];
    }
    saveServerStorage({ materials: nextMaterials });
    res.json({ success: true, material });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to save material', message: err.message });
  }
});

// 4. Delete material directly
app.delete('/api/data/materials/:id', (req, res) => {
  try {
    const { id } = req.params;
    const current = loadServerStorage();
    const filtered = current.materials.filter((m) => m.id !== id);
    saveServerStorage({ materials: filtered });
    res.json({ success: true, deletedId: id });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete material', message: err.message });
  }
});

// 5. One-click Full Backup Export & Restore (Admin Only)
app.get('/api/data/backup', requireAdmin, (_req, res) => {
  const data = loadServerStorage();
  res.setHeader('Content-Disposition', `attachment; filename=class_portal_backup_${Date.now()}.json`);
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(data, null, 2));
});

app.post('/api/data/restore', requireAdmin, (req, res) => {
  try {
    const incomingData = req.body;
    if (!incomingData || typeof incomingData !== 'object') {
      return res.status(400).json({ error: 'Invalid backup file content' });
    }
    const saved = saveServerStorage({
      materials: Array.isArray(incomingData.materials) ? incomingData.materials : [],
      quizzes: Array.isArray(incomingData.quizzes) ? incomingData.quizzes : [],
      testRecords: Array.isArray(incomingData.testRecords) ? incomingData.testRecords : [],
      posts: Array.isArray(incomingData.posts) ? incomingData.posts : [],
      customSubjects: Array.isArray(incomingData.customSubjects) ? incomingData.customSubjects : [],
      quizSubmissions: Array.isArray(incomingData.quizSubmissions) ? incomingData.quizSubmissions : [],
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(500).json({ error: 'Restore failed', message: err.message });
  }
});

// Health check endpoint for fast readiness probes
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Serve Vite in development, build files in production
if (process.env.NODE_ENV !== 'production') {
  const vitePromise = import('vite').then(({ createServer }) =>
    createServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    })
  );

  vitePromise.catch((err) => {
    console.error('Failed to initialize Vite dev middleware:', err);
  });

  app.use(async (req, res, next) => {
    try {
      const vite = await vitePromise;
      return vite.middlewares(req, res, next);
    } catch (err) {
      return next(err);
    }
  });
} else {
  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server started on http://0.0.0.0:${PORT}`);
});
