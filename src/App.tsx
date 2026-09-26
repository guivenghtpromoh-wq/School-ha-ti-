import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CallProvider } from './context/CallContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { AuthScreen } from './components/auth/AuthScreen.tsx';
import { DashboardLayout } from './components/dashboard/DashboardLayout.tsx';
import { PlatformAdminLayout } from './components/platform/PlatformAdminLayout.tsx';
import { ActivateAccount } from './components/auth/ActivateAccount.tsx';
import { SecureBootstrapScreen } from './components/auth/SecureBootstrapScreen.tsx';
import { OnboardingScreen } from './components/onboarding/OnboardingScreen.tsx';
import { CallModal } from './components/CallModal.tsx';

const AppContent: React.FC = () => {
  const { user, isLoading } = useAuth();
  const [currentPath, setCurrentPath] = useState(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('onboardingCompleted') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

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

  // 1. One-time Secret Platform Bootstrap Route (Directives 12-16)
  if (currentPath.startsWith('/secure-bootstrap/')) {
    const token = currentPath.replace('/secure-bootstrap/', '').split('/')[0].split('?')[0];
    return <SecureBootstrapScreen token={token} />;
  }

  // 2. Public activation route
  if (currentPath.startsWith('/auth/activate')) {
    return <ActivateAccount onBackToLogin={() => { window.location.href = '/auth/personnel'; }} />;
  }

  // 3. Unauthenticated User Flow: Onboarding (Directives 45-47) -> AuthScreen (Directives 6-7)
  if (!user) {
    if (!onboardingCompleted) {
      return (
        <OnboardingScreen
          onComplete={() => {
            setOnboardingCompleted(true);
          }}
        />
      );
    }
    return <AuthScreen />;
  }

  // 4. Platform Admin Dashboard (Directives 20, 21, 23)
  if (user.role === 'PLATFORM_ADMIN') {
    return <PlatformAdminLayout />;
  }

  // 5. Standard School Admin & Community Dashboard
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
