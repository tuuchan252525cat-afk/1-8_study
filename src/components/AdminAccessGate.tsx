import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShieldCheck, KeyRound, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';

interface AdminAccessGateProps {
  targetLabel?: string;
}

export const AdminAccessGate: React.FC<AdminAccessGateProps> = ({
  targetLabel = '管理者ダッシュボード',
}) => {
  const { loginAdmin, setCurrentTab } = useApp();
  const [adminPassword, setAdminPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const res = await loginAdmin(adminPassword);
      if (!res.success) {
        setErrorMessage(res.error || '管理者パスワードが正しくありません。');
      }
    } catch {
      setErrorMessage('管理者認証中にエラーが発生しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/90 shadow-xs space-y-5">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#1c603a] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900">管理者認証</h2>
        <p className="text-xs font-semibold text-stone-500">
          「{targetLabel}」を開くには管理者パスワードを入力してください。
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-black"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-black text-slate-700 mb-1.5 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-[#1c603a]" />
            <span>管理者パスワード</span>
          </label>
          <input
            type="password"
            placeholder="管理者パスワードを入力"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            className="w-full text-sm font-bold border border-stone-300 rounded-2xl p-3 bg-[#fdfbf7] focus:bg-white focus:outline-none focus:border-[#1c603a] transition-all shadow-2xs"
            required
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-3.5 px-4 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] disabled:opacity-60 text-white font-black text-sm shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          {isSubmitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4" />
          )}
          <span>管理者として入室する</span>
        </button>
      </form>

      <div className="pt-1 text-center">
        <button
          type="button"
          onClick={() => setCurrentTab('portal')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-500 hover:text-slate-800 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>ポータルに戻る</span>
        </button>
      </div>
    </div>
  );
};
