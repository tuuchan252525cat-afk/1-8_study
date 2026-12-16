import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/Navbar';
import { PortalHomeView } from './components/PortalHomeView';
import { ScoreManagementView } from './components/ScoreManagementView';
import { WeeklyQuizView } from './components/WeeklyQuizView';
import { MaterialShareView } from './components/MaterialShareView';
import { ForumView } from './components/ForumView';
import { MyPageView } from './components/MyPageView';
import { EditManagementView } from './components/EditManagementView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { PeriodicPredictedQuestionsView } from './components/PeriodicPredictedQuestionsView';
import { LoginView } from './components/LoginView';
import { ReturnToHomeButton } from './components/SubViewHeader';
import { ShieldCheck } from 'lucide-react';

const AppContent: React.FC = () => {
  const { currentTab, isLoggedIn, isAdmin, setCurrentTab } = useApp();

  return (
    <div className="min-h-screen bg-[#c2c3c3] text-slate-800 flex flex-col font-sans">
      {/* Top Bar & Mobile Navigation */}
      <Navbar />

      {/* Main View Area (Protected by Login Gate) */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 pb-28 sm:pb-32">
        {!isLoggedIn ? (
          <LoginView />
        ) : (
          <>
            {/* Main Portal View */}
            {currentTab === 'portal' && <PortalHomeView />}

            {/* Sub-Views with Return to Home Button */}
            {(currentTab === 'home' || currentTab === 'scores' || currentTab === 'tests') && (
              <>
                <ScoreManagementView />
                <ReturnToHomeButton />
              </>
            )}

            {currentTab === 'quiz' && (
              <>
                <WeeklyQuizView />
                <ReturnToHomeButton />
              </>
            )}

            {(currentTab === 'ai_analyzer' || (currentTab as string) === 'periodic_predicted') && (
              <>
                <PeriodicPredictedQuestionsView />
                <ReturnToHomeButton />
              </>
            )}

            {currentTab === 'materials' && (
              <>
                <MaterialShareView />
                <ReturnToHomeButton />
              </>
            )}

            {currentTab === 'forum' && (
              <>
                <ForumView />
                <ReturnToHomeButton />
              </>
            )}

            {currentTab === 'mypage' && (
              <>
                <MyPageView />
                <ReturnToHomeButton />
              </>
            )}

            {currentTab === 'admin' && (
              <>
                {isAdmin ? (
                  <AdminDashboardView />
                ) : (
                  <div className="bg-white rounded-3xl p-8 border border-stone-200/90 shadow-xs text-center space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <h2 className="text-lg font-black text-slate-900">管理者専用ページです</h2>
                    <p className="text-xs font-semibold text-stone-500">
                      このページにアクセスするには管理者アカウントでログインしてください。
                    </p>
                    <button
                      type="button"
                      onClick={() => setCurrentTab('portal')}
                      className="px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black cursor-pointer"
                    >
                      ポータルに戻る
                    </button>
                  </div>
                )}
                <ReturnToHomeButton />
              </>
            )}

            {currentTab === 'edit' && (
              <>
                {isAdmin ? (
                  <EditManagementView />
                ) : (
                  <div className="bg-white rounded-3xl p-8 border border-stone-200/90 shadow-xs text-center space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <h2 className="text-lg font-black text-slate-900">管理者専用ページです</h2>
                    <p className="text-xs font-semibold text-stone-500">
                      問題・テスト編集機能は管理者のみ利用できます。
                    </p>
                    <button
                      type="button"
                      onClick={() => setCurrentTab('portal')}
                      className="px-5 py-2.5 rounded-2xl bg-[#1c603a] hover:bg-[#154a2c] text-white text-xs font-black cursor-pointer"
                    >
                      ポータルに戻る
                    </button>
                  </div>
                )}
                <ReturnToHomeButton />
              </>
            )}
          </>
        )}
      </main>

      {/* Clean festival-inspired quiet footer */}
      <footer className="border-t border-slate-400/40 bg-[#c2c3c3]/70 text-slate-600 text-xs py-6 mb-20 text-center">
        <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-slate-800">1-8 SITE</span>
            <span aria-hidden="true">·</span>
            <span>1年8組 学習・情報共有ポータル</span>
          </div>
          <div className="text-[11px] text-slate-500 font-bold">
            2026
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
