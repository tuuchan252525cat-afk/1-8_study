import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  UserCheck,
  KeyRound,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Loader2,
  UserPlus,
} from 'lucide-react';

export const LoginView: React.FC = () => {
  const { login, loginAdmin, setupAdmin, fetchAdminStatus, currentTab } = useApp();

  const [loginMode, setLoginMode] = useState<'student' | 'admin'>(() =>
    currentTab === 'admin' || currentTab === 'edit' ? 'admin' : 'student'
  );
  const [studentNum, setStudentNum] = useState<number>(1);
  const [password, setPassword] = useState<string>('');

  // Admin password-only login/setup states
  const [adminPassword, setAdminPassword] = useState<string>('');
  const [adminConfigured, setAdminConfigured] = useState<boolean | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    if (currentTab === 'admin' || currentTab === 'edit') {
      setLoginMode('admin');
      setErrorMessage('');
    }
  }, [currentTab]);

  useEffect(() => {
    if (loginMode !== 'admin') return;
    let active = true;
    setIsCheckingStatus(true);
    fetchAdminStatus()
      .then((res) => {
        if (active) setAdminConfigured(res.configured);
      })
      .catch(() => {
        if (active) setAdminConfigured(true);
      })
      .finally(() => {
        if (active) setIsCheckingStatus(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loginMode]);

  const handleModeSwitch = (mode: 'student' | 'admin') => {
    setLoginMode(mode);
    setErrorMessage('');
  };

  const handleStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const res = login(studentNum, password);
    if (!res.success) {
      setErrorMessage(res.error || 'パスワードが正しくありません');
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const action =
        adminConfigured === false
          ? await setupAdmin(adminPassword)
          : await loginAdmin(adminPassword);
      if (!action.success) {
        setErrorMessage(action.error || '管理者パスワードが正しくありません');
      }
    } catch {
      setErrorMessage('管理者認証中にエラーが発生しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-xs border border-stone-200/90 space-y-6">
        {/* Top Header Branding */}
        <div className="text-center space-y-2">
          <div className="inline-block bg-[#1c603a] text-white px-5 py-2.5 rounded-2xl shadow-xs border border-[#185533]">
            <div className="flex items-center justify-center gap-2">
              <span className="font-black text-sm tracking-tight text-white">
                いちはちさいと
              </span>
              <span className="text-[10px] font-black text-amber-300">2026</span>
            </div>
          </div>

          <div className="space-y-0.5 pt-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              {loginMode === 'admin' ? '管理者ログイン' : '1年8組 ログイン'}
            </h1>
            <p className="text-xs text-stone-500 font-medium">
              {loginMode === 'admin'
                ? '管理者パスワードを入力して管理画面に入室してください。'
                : '出席番号とパスワードを入力して入室してください。'}
            </p>
          </div>
        </div>

        {/* Mode Switcher Tabs: Student vs Admin */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-[#fdfbf7] rounded-2xl border border-stone-200">
          <button
            type="button"
            onClick={() => handleModeSwitch('student')}
            className={`py-2 px-3 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              loginMode === 'student'
                ? 'bg-[#1c603a] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>生徒ログイン</span>
          </button>

          <button
            type="button"
            onClick={() => handleModeSwitch('admin')}
            className={`py-2 px-3 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              loginMode === 'admin'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>管理者ログイン</span>
          </button>
        </div>

        {/* Ticket-style subtle dashed line */}
        <div className="relative py-0.5">
          <div className="border-t-2 border-dashed border-sky-300 w-full" />
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2.5 font-black animate-fadeIn"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Student Login Form (Attendance Numbers 1-40 ONLY) */}
        {loginMode === 'student' ? (
          <form onSubmit={handleStudentSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-[#1c603a]" />
                <span>出席番号</span>
              </label>
              <select
                value={studentNum}
                onChange={(e) => setStudentNum(Number(e.target.value))}
                className="w-full text-sm font-black border border-stone-300 rounded-2xl p-3 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a] transition-all cursor-pointer shadow-2xs"
              >
                {Array.from({ length: 40 }, (_, i) => i + 1).map((num) => (
                  <option key={num} value={num}>
                    出席番号 {num}番
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#1c603a]" />
                <span>パスワード</span>
              </label>
              <input
                type="password"
                placeholder="パスワードを入力"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full text-sm font-bold border border-stone-300 rounded-2xl p-3 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a] transition-all shadow-2xs"
                required
              />
              <p className="text-[11px] text-stone-500 font-bold mt-1.5">
                ※ 初期パスワード: 0000
              </p>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-4 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white font-black text-sm shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <span>ログインして入室する</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {isCheckingStatus ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#1c603a]" />
                <span>管理者認証設定を確認中...</span>
              </div>
            ) : (
              <>
                {adminConfigured === false && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold leading-relaxed space-y-1">
                    <div className="flex items-center gap-1.5 font-black">
                      <UserPlus className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>初回管理者パスワード設定</span>
                    </div>
                    <p className="text-[11px] font-semibold">
                      管理者パスワード（6文字以上）を登録すると、専用管理画面（/admin）にアクセスできます。
                    </p>
                  </div>
                )}

                <form onSubmit={handleAdminSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1.5 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#1c603a]" />
                      <span>管理者パスワード</span>
                    </label>
                    <input
                      type="password"
                      placeholder={
                        adminConfigured === false
                          ? '6文字以上の管理者パスワードを設定'
                          : '管理者パスワードを入力'
                      }
                      minLength={adminConfigured === false ? 6 : undefined}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      className="w-full text-sm font-bold border border-stone-300 rounded-2xl p-3 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a] transition-all shadow-2xs"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3.5 px-4 rounded-2xl bg-slate-900 hover:bg-[#1c603a] disabled:opacity-60 text-white font-black text-sm shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    <span>
                      {adminConfigured === false
                        ? '管理者パスワードを設定してログイン'
                        : '管理者としてログイン'}
                    </span>
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
