import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MATERIAL_SUBJECT_TABS,
  MATERIAL_FOLDER_SUBJECTS,
  DEFAULT_MATERIALS_GAS_API_URL,
  getMaterialsGasApiUrl,
  buildGasApiUrl,
  buildDriveDownloadUrl,
  isGasApiUrlConfigured,
  normalizeDriveSubject,
  normalizeGasMaterialsPayload,
  resolveSubjectFolderLink,
  formatDriveSizeMB,
  getDriveFileKind,
} from './gasMaterials.js';

test('MATERIAL_SUBJECT_TABS preserves exact required ordering including all subjects', () => {
  assert.deepEqual(MATERIAL_SUBJECT_TABS, [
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
  ]);
  assert.equal(MATERIAL_FOLDER_SUBJECTS.length, 11);
  assert.equal(MATERIAL_FOLDER_SUBJECTS[0], '国語');
  assert.equal(MATERIAL_FOLDER_SUBJECTS[MATERIAL_FOLDER_SUBJECTS.length - 1], 'その他');
});

test('isGasApiUrlConfigured distinguishes placeholder from live GAS URL', () => {
  assert.equal(isGasApiUrlConfigured('ここにGASのウェブアプリURLを設定'), false);
  assert.equal(isGasApiUrlConfigured(''), false);
  assert.equal(
    isGasApiUrlConfigured('https://script.google.com/macros/s/AKfycbx123/exec'),
    true
  );
});

test('buildGasApiUrl appends type=practice_tests cleanly without clobbering existing query params', () => {
  assert.equal(
    buildGasApiUrl('https://script.google.com/macros/s/abc/exec', 'practice_tests'),
    'https://script.google.com/macros/s/abc/exec?type=practice_tests'
  );
  assert.equal(
    buildGasApiUrl('https://script.google.com/macros/s/abc/exec?foo=1', 'practice_tests'),
    'https://script.google.com/macros/s/abc/exec?foo=1&type=practice_tests'
  );
  assert.equal(buildGasApiUrl(DEFAULT_MATERIALS_GAS_API_URL), DEFAULT_MATERIALS_GAS_API_URL);
  assert.equal(getMaterialsGasApiUrl(), DEFAULT_MATERIALS_GAS_API_URL);
  assert.equal(
    buildDriveDownloadUrl('fileXYZ'),
    'https://drive.google.com/uc?export=download&id=fileXYZ'
  );
});

test('normalizeDriveSubject handles Japanese labels, English keys, aliases, and unknown subjects', () => {
  assert.equal(normalizeDriveSubject('数学'), '数学');
  assert.equal(normalizeDriveSubject('math'), '数学');
  assert.equal(normalizeDriveSubject('japanese'), '国語');
  assert.equal(normalizeDriveSubject('家庭科'), '家庭');
  assert.equal(normalizeDriveSubject('きみろん'), 'きみろん');
  assert.equal(normalizeDriveSubject('不明な教科'), 'その他');
  assert.equal(normalizeDriveSubject(''), 'その他');
});

test('normalizeGasMaterialsPayload builds fallback previewUrl and viewUrl cleanly', () => {
  const parsed = normalizeGasMaterialsPayload({
    rootFolderUrl: 'https://drive.google.com/drive/folders/root123',
    folders: [{ name: '数学', url: 'https://drive.google.com/drive/folders/math456' }],
    materials: [
      {
        id: 'fileABC',
        title: '二次関数まとめ',
        fileName: 'quadratic.pdf',
        subject: '数学',
        mimeType: 'application/pdf',
        sizeMB: 1.41,
        updatedAt: '2026-12-09T10:00:00Z',
      },
    ],
  });

  assert.equal(parsed.rootFolderUrl, 'https://drive.google.com/drive/folders/root123');
  assert.equal(parsed.folders.length, 1);
  assert.equal(parsed.materials.length, 1);
  assert.equal(parsed.materials[0].previewUrl, 'https://drive.google.com/file/d/fileABC/preview');
  assert.equal(parsed.materials[0].viewUrl, 'https://drive.google.com/file/d/fileABC/view');
  assert.equal(formatDriveSizeMB(parsed.materials[0].sizeMB), '1.41 MB');
  assert.equal(getDriveFileKind(parsed.materials[0].mimeType, parsed.materials[0].fileName), 'pdf');
});

test('resolveSubjectFolderLink uses subfolder URL (including aliases) when present and falls back to rootFolderUrl', () => {
  const root = 'https://drive.google.com/drive/folders/root123';
  const folders = [
    { name: '数学', url: 'https://drive.google.com/drive/folders/math456' },
    { name: '家庭科', url: 'https://drive.google.com/drive/folders/home789' },
  ];

  const mathLink = resolveSubjectFolderLink('数学', folders, root);
  assert.equal(mathLink.url, 'https://drive.google.com/drive/folders/math456');
  assert.equal(mathLink.isDirectSubfolder, true);

  const homeLink = resolveSubjectFolderLink('家庭', folders, root);
  assert.equal(homeLink.url, 'https://drive.google.com/drive/folders/home789');
  assert.equal(homeLink.isDirectSubfolder, true);

  const physicsLink = resolveSubjectFolderLink('物理', folders, root);
  assert.equal(physicsLink.url, root);
  assert.equal(physicsLink.isDirectSubfolder, false);
});
