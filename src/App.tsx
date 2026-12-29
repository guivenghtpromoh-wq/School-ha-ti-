import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { LanguageProvider } from './context/LanguageContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CallProvider, CallModal } from './components/CallModal';

import AuthScreen from './components/auth/AuthScreen';
import ActivateAccount from './components/auth/ActivateAccount';
import SecureBootstrapScreen from './components/auth/SecureBootstrapScreen';
import OnboardingScreen from './components/onboarding/OnboardingScreen';
import PublicPortal from './components/public/PublicPortal';
import SchoolRequestPage from './components/public/SchoolRequestPage';
import StudentEnrollmentPage from './components/public/StudentEnrollmentPage';
import PlatformAdminLayout from './components/platform/PlatformAdminLayout';
import DashboardLayout from './components/dashboard/DashboardLayout';

const CampusLinkApp = React.lazy(() => import('./campuslink/CampusLinkApp'));
const MessagingApp = React.lazy(() => import('./messaging/MessagingApp'));

const SecureBootstrapRoute: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  return <SecureBootstrapScreen token={token || ''} />;
};

const MainRoutes: React.FC = () => {
  const { user, isLoading } = useAuth();
  const [onboardingCompleted, setOnboardingCompleted] = useState(() => {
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
          <img src="/school-haiti.svg" alt="School Haïti" className="mx-auto h-12 w-12 animate-pulse object-contain" />
          <p className="text-xs font-semibold text-[#69736D] tracking-wide">
            Initialisation de SCHOOL HAÏT...
          </p>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/secure-bootstrap/:token" element={<SecureBootstrapRoute />} />
      <Route path="/bootstrap-platform-admin/:token" element={<SecureBootstrapRoute />} />
      <Route path="/bootstrap/platform-admin/:token" element={<SecureBootstrapRoute />} />
      <Route path="/auth/activate" element={<ActivateAccount />} />
      <Route path="/adhesion-etablissement" element={<SchoolRequestPage />} />
      <Route path="/inscription-eleve" element={<StudentEnrollmentPage />} />
      <Route path="/auth/personnel" element={<AuthScreen />} />
      <Route path="/auth/eleve-parent" element={<AuthScreen />} />
      <Route path="/auth" element={<Navigate to="/auth/personnel" replace />} />
      <Route path="/activate" element={<ActivateAccount />} />
      <Route
        path="/onboarding"
        element={<OnboardingScreen onComplete={() => setOnboardingCompleted(true)} />}
      />

      <Route
        path="/platform-admin/*"
        element={
          user && user.scope === 'PLATFORM' && user.platformIdentityId ? (
            <PlatformAdminLayout />
          ) : (
            <Navigate to="/auth/personnel" replace />
          )
        }
      />

      <Route
        path="/messagerie/*"
        element={
          user && user.scope !== 'PLATFORM' ? (
            <React.Suspense fallback={<div className="min-h-screen bg-black" />}>
              <><MessagingApp /><CallModal /></>
            </React.Suspense>
          ) : (
            <Navigate to="/auth/personnel" replace />
          )
        }
      />

      <Route
        path="/campuslink/*"
        element={
          user ? (
            <React.Suspense fallback={<div style={{ minHeight: '100vh', background: '#090D0B' }} />}>
              <CampusLinkApp />
            </React.Suspense>
          ) : (
            <AuthScreen />
          )
        }
      />

      <Route
        path="/*"
        element={
          user ? (
            user.scope === 'PLATFORM' && user.platformIdentityId ? (
              <Navigate to="/platform-admin/dashboard" replace />
            ) : (
              <>
                <DashboardLayout />
                <CallModal />
              </>
            )
          ) : (
            <PublicPortal />
          )
        }
      />
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <CallProvider>
              <MainRoutes />
            </CallProvider>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
};

export default App;
