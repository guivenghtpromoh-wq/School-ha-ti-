import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CallProvider } from './context/CallContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { AuthScreen } from './components/auth/AuthScreen.tsx';
import { DashboardLayout } from './components/dashboard/DashboardLayout.tsx';
import { PlatformAdminLayout } from './components/platform/PlatformAdminLayout.tsx';
import { ActivateAccount } from './components/auth/ActivateAccount.tsx';
import { CallModal } from './components/CallModal.tsx';

const AppContent: React.FC = () => {
  const { user, isLoading } = useAuth();
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-lg mx-auto animate-pulse shadow-sm">
            SH
          </div>
          <p className="text-xs font-semibold text-[#69736D] tracking-wide">
            Initialisation de SCHOOL HAÏT...
          </p>
        </div>
      </div>
    );
  }

  // Public activation route
  if (pathname.startsWith('/auth/activate')) {
    return <ActivateAccount onBackToLogin={() => { window.location.href = '/'; }} />;
  }

  if (!user) {
    return <AuthScreen />;
  }

  // Completely separate PlatformAdminLayout for Platform Admin
  if (user.role === 'PLATFORM_ADMIN') {
    return <PlatformAdminLayout />;
  }

  // Standard School Admin & Community Dashboard
  return (
    <>
      <DashboardLayout />
      <CallModal />
    </>
  );
};

export default function App() {
  return (
    <ToastProvider>
      <LanguageProvider>
        <AuthProvider>
          <CallProvider>
            <AppContent />
          </CallProvider>
        </AuthProvider>
      </LanguageProvider>
    </ToastProvider>
  );
}
