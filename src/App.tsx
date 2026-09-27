import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams, useNavigate, useLocation } from 'react-router-dom';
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

const SecureBootstrapWrapper: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  return <SecureBootstrapScreen token={token || ''} />;
};

const ActivateWrapper: React.FC = () => {
  const navigate = useNavigate();
  return <ActivateAccount onBackToLogin={() => navigate('/login')} />;
};

const OnboardingWrapper: React.FC<{ onFinish: () => void }> = ({ onFinish }) => {
  return <OnboardingScreen onComplete={onFinish} />;
};

const AppContent: React.FC = () => {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('onboardingCompleted') === 'true';
    } catch {
      return false;
    }
  });

  const handleOnboardingComplete = () => {
    setOnboardingCompleted(true);
    try {
      localStorage.setItem('onboardingCompleted', 'true');
    } catch {
      // ignore
    }
    navigate('/login');
  };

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

  // Public unauthenticated routes
  return (
    <Routes>
      {/* 1. One-time Secret Platform Bootstrap Routes */}
      <Route path="/bootstrap/platform-admin/:token" element={<SecureBootstrapWrapper />} />
      <Route path="/secure-bootstrap/:token" element={<SecureBootstrapWrapper />} />
      <Route path="/bootstrap-platform-admin/:token" element={<SecureBootstrapWrapper />} />

      {/* 2. Platform Admin unauthenticated entry (redirects to AuthScreen with platform admin mode) */}
      <Route
        path="/platform-admin"
        element={
          user?.scope === 'PLATFORM' ? (
            <PlatformAdminLayout />
          ) : (
            <AuthScreen />
          )
        }
      />

      {/* 2. Public activation routes */}
      <Route path="/activate" element={<ActivateWrapper />} />
      <Route path="/auth/activate" element={<ActivateWrapper />} />

      {/* 3. Onboarding */}
      <Route
        path="/onboarding"
        element={<OnboardingWrapper onFinish={handleOnboardingComplete} />}
      />

      {/* 4. Login */}
      <Route
        path="/login"
        element={
          user ? (
            user.scope === 'PLATFORM' ? (
              <Navigate to="/platform-admin/dashboard" replace />
            ) : (
              <Navigate to="/dashboard" replace />
            )
          ) : (
            <AuthScreen />
          )
        }
      />
      <Route
        path="/auth/*"
        element={
          user ? (
            user.scope === 'PLATFORM' ? (
              <Navigate to="/platform-admin/dashboard" replace />
            ) : (
              <Navigate to="/dashboard" replace />
            )
          ) : (
            <AuthScreen />
          )
        }
      />

      {/* 5. Authenticated Flows */}
      {user ? (
        user.scope === 'PLATFORM' ? (
          <>
            <Route path="/platform-admin/*" element={<PlatformAdminLayout />} />
            <Route path="*" element={<Navigate to="/platform-admin/dashboard" replace />} />
          </>
        ) : (
          <>
            <Route
              path="/direction/*"
              element={
                <>
                  <DashboardLayout />
                  <CallModal />
                </>
              }
            />
            <Route
              path="/dashboard"
              element={
                <>
                  <DashboardLayout />
                  <CallModal />
                </>
              }
            />
            <Route
              path="/messages"
              element={
                <>
                  <DashboardLayout />
                  <CallModal />
                </>
              }
            />
            <Route
              path="/social"
              element={
                <>
                  <DashboardLayout />
                  <CallModal />
                </>
              }
            />
            <Route
              path="/"
              element={
                <>
                  <DashboardLayout />
                  <CallModal />
                </>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        )
      ) : (
        /* If unauthenticated, redirect to onboarding or login */
        <Route
          path="*"
          element={
            !onboardingCompleted && location.pathname !== '/login' ? (
              <Navigate to="/onboarding" replace />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
      )}
    </Routes>
  );
};

export default function App() {
  return (
    <ToastProvider>
      <LanguageProvider>
        <AuthProvider>
          <CallProvider>
            <BrowserRouter>
              <AppContent />
            </BrowserRouter>
          </CallProvider>
        </AuthProvider>
      </LanguageProvider>
    </ToastProvider>
  );
}
