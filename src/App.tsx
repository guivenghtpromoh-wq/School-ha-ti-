import React, { useState } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useParams,
  useNavigate,
} from 'react-router-dom';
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

const BootstrapWrapper: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  return <SecureBootstrapScreen token={token || ''} />;
};

const ActivateWrapper: React.FC = () => {
  const navigate = useNavigate();
  return <ActivateAccount onBackToLogin={() => navigate('/auth/personnel')} />;
};

const OnboardingWrapper: React.FC = () => {
  const navigate = useNavigate();
  return (
    <OnboardingScreen
      onComplete={() => {
        try {
          localStorage.setItem('onboardingCompleted', 'true');
        } catch {
          // ignore
        }
        navigate('/auth/personnel');
      }}
    />
  );
};

const AppRoutes: React.FC = () => {
  const { user, isLoading } = useAuth();
  const [onboardingCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('onboardingCompleted') === 'true';
    } catch {
      return false;
    }
  });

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

  return (
    <Routes>
      {/* 1. One-time Secret Platform Bootstrap Routes */}
      <Route path="/secure-bootstrap/:token" element={<BootstrapWrapper />} />
      <Route path="/bootstrap-platform-admin/:token" element={<BootstrapWrapper />} />
      <Route path="/bootstrap/platform-admin/:token" element={<BootstrapWrapper />} />

      {/* 2. Public Account Activation */}
      <Route path="/auth/activate" element={<ActivateWrapper />} />
      <Route path="/activate" element={<ActivateWrapper />} />

      {/* 3. Onboarding */}
      <Route path="/onboarding" element={<OnboardingWrapper />} />

      {/* 4. Authenticated Platform Admin Routes */}
      <Route
        path="/platform-admin/*"
        element={
          user ? (
            user.scope === 'PLATFORM' && Boolean(user.platformIdentityId) ? (
              <PlatformAdminLayout />
            ) : (
              <Navigate to="/auth/personnel" replace />
            )
          ) : (
            <Navigate to="/auth/personnel" replace />
          )
        }
      />

      {/* 5. Public Authentication & School App Routes */}
      <Route
        path="/*"
        element={
          !user ? (
            !onboardingCompleted ? (
              <OnboardingWrapper />
            ) : (
              <AuthScreen />
            )
          ) : user.scope === 'PLATFORM' && Boolean(user.platformIdentityId) ? (
            <Navigate to="/platform-admin/dashboard" replace />
          ) : (
            <>
              <DashboardLayout />
              <CallModal />
            </>
          )
        }
      />
    </Routes>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <LanguageProvider>
          <AuthProvider>
            <CallProvider>
              <AppRoutes />
            </CallProvider>
          </AuthProvider>
        </LanguageProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
