import { SUBJECT_MAP } from '../constants/subjects.js';
import type { DriveFolder, DriveMaterial, DriveMaterialsResponse } from '../types/index.js';

export const MATERIAL_SUBJECT_TABS = [
  'すべて',
  '国語',
  '数学',
  '英語',
  '地理',
  '歴史',
  '生物',
  '化学',
  '物理',
  '家庭',
  'きみろん',
  'その他',
] as const;

export const MATERIAL_FOLDER_SUBJECTS = MATERIAL_SUBJECT_TABS.filter(
  (subject): subject is Exclude<(typeof MATERIAL_SUBJECT_TABS)[number], 'すべて'> =>
    subject !== 'すべて'
);

export const DEFAULT_MATERIALS_GAS_API_URL =
  'https://script.google.com/macros/s/AKfycbzjsgDc3Yq7n9QeWHuXCCaaCi02p8GhYcK30ljVWPZT_wQMCw0mDw6pQdSMPfiixB79TA/exec';

export function getMaterialsGasApiUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_MATERIALS_GAS_URL
      ? String((import.meta as any).env.VITE_MATERIALS_GAS_URL).trim()
      : '';
  return envUrl || DEFAULT_MATERIALS_GAS_API_URL;
}

export function buildGasApiUrl(baseUrl: string, type?: string): string {
  const trimmed = (baseUrl || '').trim();
  if (!trimmed) return '';
  if (!type) return trimmed;
  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.set('type', type);
    return parsed.toString();
  } catch {
    const sep = trimmed.includes('?') ? '&' : '?';
    return `${trimmed}${sep}type=${encodeURIComponent(type)}`;
  }
}

export function isGasApiUrlConfigured(url: string): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

const SUBJECT_DRIVE_ALIASES: Record<string, string> = {
  家庭科: '家庭',
  家庭: '家庭',
  現代文: '国語',
  古文: '国語',
  漢文: '国語',
};

export function normalizeDriveSubject(rawSubject?: string): string {
  const trimmed = (rawSubject || '').trim();
  if (!trimmed) return 'その他';

  if ((MATERIAL_FOLDER_SUBJECTS as readonly string[]).includes(trimmed)) {
    return trimmed;
  }

  if (SUBJECT_DRIVE_ALIASES[trimmed]) {
    return SUBJECT_DRIVE_ALIASES[trimmed];
  }

  const mapped = SUBJECT_MAP[trimmed.toLowerCase()];
  if (mapped && (MATERIAL_FOLDER_SUBJECTS as readonly string[]).includes(mapped)) {
    return mapped;
  }

  return 'その他';
}

export function buildDrivePreviewUrl(id: string, rawPreviewUrl?: string): string {
  const trimmed = (rawPreviewUrl || '').trim();
  if (trimmed) return trimmed;
  if (!id) return '';
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
}

export function buildDriveViewUrl(id: string, rawViewUrl?: string): string {
  const trimmed = (rawViewUrl || '').trim();
  if (trimmed) return trimmed;
  if (!id) return '';
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
}

export function buildDriveDownloadUrl(id: string): string {
  const cleanId = (id || '').trim();
  if (!cleanId) return '';
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(cleanId)}`;
}

export function normalizeGasMaterialsPayload(raw: any): DriveMaterialsResponse {
  const rootFolderUrl = typeof raw?.rootFolderUrl === 'string' ? raw.rootFolderUrl.trim() : '';

  const folders: DriveFolder[] = Array.isArray(raw?.folders)
    ? raw.folders
        .filter((f: any) => f && typeof f.name === 'string' && typeof f.url === 'string')
        .map((f: any) => ({
          name: f.name.trim(),
          url: f.url.trim(),
        }))
    : [];

  const materials: DriveMaterial[] = Array.isArray(raw?.materials)
    ? raw.materials
        .filter((m: any) => m && (m.id || m.previewUrl || m.viewUrl))
        .map((m: any) => {
          const id = String(m.id || '').trim();
          const fileName = String(m.fileName || m.title || '無題の教材').trim();
          const title = String(m.title || fileName || '無題の教材').trim();
          const subject = normalizeDriveSubject(m.subject);
          const mimeType = String(m.mimeType || '').trim();
          const sizeMB =
            typeof m.sizeMB === 'number'
              ? Number.isFinite(m.sizeMB)
                ? m.sizeMB
                : null
              : typeof m.sizeMB === 'string' && m.sizeMB.trim() !== ''
                ? m.sizeMB.trim()
                : null;
          const updatedAt = String(m.updatedAt || '').trim();

          return {
            id,
            title,
            fileName,
            subject,
            mimeType,
            sizeMB,
            updatedAt,
            previewUrl: buildDrivePreviewUrl(id, m.previewUrl),
            viewUrl: buildDriveViewUrl(id, m.viewUrl),
          };
        })
    : [];

  return {
    rootFolderUrl,
    folders,
    materials,
  };
}

export function resolveSubjectFolderLink(
  subjectName: string,
  folders: DriveFolder[],
  rootFolderUrl: string
): { url: string; isDirectSubfolder: boolean } {
  const target = subjectName.trim();
  const matched = folders.find((f) => {
    const folderName = f.name.trim();
    if (!folderName || !f.url.trim()) return false;
    return folderName === target || normalizeDriveSubject(folderName) === target;
  });
  if (matched) {
    return { url: matched.url.trim(), isDirectSubfolder: true };
  }
  return { url: (rootFolderUrl || '').trim(), isDirectSubfolder: false };
}

export function formatDriveSizeMB(sizeMB: number | string | null | undefined): string {
  if (sizeMB === undefined || sizeMB === null || sizeMB === '') return '--';
  if (typeof sizeMB === 'string') {
    const trimmed = sizeMB.trim();
    if (!trimmed) return '--';
    if (/[a-zA-Z]$/.test(trimmed)) return trimmed;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      if (parsed > 0 && parsed < 0.01) return '< 0.01 MB';
      return `${parsed.toFixed(2)} MB`;
    }
    return trimmed;
  }
  if (Number.isFinite(sizeMB)) {
    if (sizeMB > 0 && sizeMB < 0.01) return '< 0.01 MB';
    return `${sizeMB.toFixed(2)} MB`;
  }
  return '--';
}

export function formatDriveUpdatedAt(updatedAt?: string): string {
  const raw = (updatedAt || '').trim();
  if (!raw) return '';
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return raw;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

export function getDriveFileKind(mimeType?: string, fileName?: string): 'pdf' | 'image' | 'other' {
  const mime = (mimeType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  if (mime.includes('pdf') || name.endsWith('.pdf')) return 'pdf';
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|heic|svg)$/i.test(name)) {
    return 'image';
  }
  return 'other';
}
