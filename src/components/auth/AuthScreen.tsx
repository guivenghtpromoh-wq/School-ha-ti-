import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useSchoolTheme } from '../../context/ThemeContext';
import { apiFetch } from '../../api/client';
import { firebaseSendPasswordReset, firebaseConfirmPasswordReset, firebaseApplyEmailVerification, firebaseSignIn } from '../../firebaseAuth';
import SchoolRequestModal from '../public/SchoolRequestModal';
import { ShieldCheck, Lock, Mail, Building2, KeyRound, HelpCircle, ArrowRight, ArrowLeft, Sun, Moon } from '../icons/SchoolIcons';
import { useNavigate } from 'react-router-dom';

export const AuthScreen: React.FC = () => {
  const { login, verifyMfa } = useAuth();
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const { theme, toggleTheme } = useSchoolTheme();
  const navigate = useNavigate();

  const isEleveParentRoute = typeof window !== 'undefined' && window.location.pathname.includes('eleve-parent');
  const [space, setSpace] = useState<'PERSONNEL' | 'STUDENT_GUARDIAN'>(isEleveParentRoute ? 'STUDENT_GUARDIAN' : 'PERSONNEL');
  const [authMode, setAuthMode] = useState<'LOGIN' | 'MFA_CHALLENGE' | 'FORGOT_PASSWORD'>('LOGIN');

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [authFeedback, setAuthFeedback] = useState('');

  // MFA Challenge state
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  // Forgot password state
  const [forgotStep, setForgotStep] = useState<'REQUEST' | 'SUBMIT'>('REQUEST');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSchoolCode, setResetSchoolCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const actionCode = params.get('oobCode');
    const resetTokenFromUrl = params.get('resetToken');
    const mode = params.get('mode');

    if (mode === 'verifyEmail' && actionCode) {
      window.history.replaceState({}, '', window.location.pathname);
      setLoading(true);
      void firebaseApplyEmailVerification(actionCode)
        .then(() => {
          showToast('Adresse e-mail vérifiée. Vous pouvez maintenant vous connecter ou activer votre compte.', 'success');
          setAuthMode('LOGIN');
        })
        .catch((error: any) => {
          showToast(error.message || 'Le lien de vérification est invalide ou expiré.', 'error');
        })
        .finally(() => setLoading(false));
      return;
    }

    if ((mode === 'resetPassword' && actionCode) || resetTokenFromUrl) {
      setResetToken(actionCode || resetTokenFromUrl || '');
      setAuthMode('FORGOT_PASSWORD');
      setForgotStep('SUBMIT');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    if (actionCode) {
      window.history.replaceState({}, '', window.location.pathname);
      showToast('Le type de lien Firebase n’est pas reconnu.', 'error');
    }
  }, [showToast]);

  // Modal
  const [requestModalOpen, setRequestModalOpen] = useState(false);

  const handleSpaceChange = (newSpace: 'PERSONNEL' | 'STUDENT_GUARDIAN') => {
    setSpace(newSpace);
    setAuthMode('LOGIN');
    setAuthFeedback('');
    if (typeof window !== 'undefined') {
      const target = newSpace === 'PERSONNEL' ? '/auth/personnel' : '/auth/eleve-parent';
      if (window.location.pathname !== target) {
        window.history.pushState(null, '', target);
      }
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthFeedback('');
    try {
      const res = await login({
        identifier: email.trim(),
        password,
        schoolCode: schoolCode.trim() || undefined,
        category: space,
      });

      if (res && res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setAuthMode('MFA_CHALLENGE');
      }
    } catch {
      setAuthFeedback('Vérifiez vos informations de connexion puis réessayez.');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setLoading(true);
    setAuthFeedback('');
    try {
      await verifyMfa({
        challengeToken: mfaChallengeToken,
        code: useRecovery ? '' : totpCode.trim(),
        recoveryCode: useRecovery ? recoveryCode.trim() : undefined,
      });
      navigate(window.location.pathname.startsWith('/campuslink') ? window.location.pathname : '/');
    } catch {
      setAuthFeedback('Vérifiez le code puis réessayez.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await firebaseSendPasswordReset(resetEmail.trim());
      showToast('Si cette adresse est associée à un compte, un lien de réinitialisation Firebase sera envoyé.', 'success');
      setForgotStep('REQUEST');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la demande de réinitialisation.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    let passwordWasReset = false;
    try {
      const resetResult = await firebaseConfirmPasswordReset(resetToken.trim(), newPassword);
      passwordWasReset = true;

      // Sign in only to obtain a fresh Firebase ID token for revoking every prior server session.
      // The token and refresh token are not persisted in the browser.
      const firebaseSession = await firebaseSignIn(resetResult.email || resetEmail.trim(), newPassword);
      await apiFetch('/auth/firebase/revoke-sessions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${firebaseSession.idToken}` },
        body: JSON.stringify({ newPassword }),
      });

      showToast('Mot de passe mis à jour. Les anciennes sessions ont été invalidées ; reconnectez-vous.', 'success');
      setResetToken('');
      setNewPassword('');
      setAuthMode('LOGIN');
      setForgotStep('REQUEST');
    } catch (err: any) {
      const message = passwordWasReset
        ? 'Mot de passe modifié, mais la révocation des anciennes sessions n’a pas pu être confirmée. Réessayez ou contactez l’administrateur.'
        : (err.message || 'Jeton de réinitialisation invalide ou expiré.');
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div data-school-auth className="min-h-screen bg-[#F5F7F5] flex flex-col justify-between p-4 md:p-6">
      <header className="max-w-5xl mx-auto w-full flex items-center justify-between pb-4">
        <div className="flex items-center gap-3">
          <img src="/school-haiti.svg" alt="School Haïti" className="h-10 w-10 shrink-0 object-contain" />
          <div>
            <h1 className="text-sm font-bold text-[#0A0A0A]">SCHOOL HAÏT</h1>
            <p className="text-[11px] text-[#65736A]">Tout l’établissement. Un seul système.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'}
            title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
            className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-[#E2E8E3] bg-white text-[#153D32] transition"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            onClick={() => setRequestModalOpen(true)}
            className="px-3.5 py-2 border border-[#E2E8E3] bg-white hover:bg-[#F5F7F5] text-xs font-semibold text-[#153D32] rounded-xl flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
          >
            <Building2 className="w-3.5 h-3.5 text-[#287A59]" />
            <span>Inscrire une école</span>
          </button>
        </div>
      </header>

      <a href="#auth-main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-[#153D32] focus:shadow-lg">{language === 'ht' ? 'Ale nan kontni prensipal la' : 'Aller au contenu principal'}</a>
      <main id="auth-main-content" tabIndex={-1} className="flex-1 flex items-center justify-center py-6">
        <div className="bg-white rounded-2xl border border-[#E2E8E3] p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-6">
          {authMode === 'LOGIN' && (
            <>
              {/* Space Selector Tabs */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F5F7F5] border border-[#E2E8E3] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => handleSpaceChange('PERSONNEL')}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    space === 'PERSONNEL'
                      ? 'bg-white text-[#153D32] shadow-xs'
                      : 'text-[#65736A] hover:text-[#0A0A0A]'
                  }`}
                >
                  Personnel
                </button>
                <button
                  type="button"
                  onClick={() => handleSpaceChange('STUDENT_GUARDIAN')}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    space === 'STUDENT_GUARDIAN'
                      ? 'bg-white text-[#153D32] shadow-xs'
                      : 'text-[#65736A] hover:text-[#0A0A0A]'
                  }`}
                >
                  Élève & Parent
                </button>
              </div>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#0A0A0A]">
                  {space === 'PERSONNEL' ? 'Espace Personnel' : 'Espace Élève & Famille'}
                </h2>
                <p className="text-xs text-[#65736A]">
                  {space === 'PERSONNEL'
                    ? 'Administration, Direction et Corps Enseignant.'
                    : 'Accès au carnet de notes, devoirs et bulletins.'}
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                    Code Établissement (laissez ce champ libre si non requis)
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-[#65736A] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      placeholder="Ex: SH (ou laissez ce champ libre)"
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E2E8E3] text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                    Adresse Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#65736A] absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      placeholder="nom@exemple.ht"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setAuthFeedback(''); }}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E2E8E3] text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#0A0A0A]">
                      Mot de passe *
                    </label>
                    <button
                      type="button"
                      onClick={() => setAuthMode('FORGOT_PASSWORD')}
                      className="text-[11px] font-semibold text-[#287A59] hover:underline cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#65736A] absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setAuthFeedback(''); }}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E2E8E3] text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#153D32] hover:bg-[#287A59] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
                >
                  <span>{loading ? 'Connexion en cours...' : 'Se connecter'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {authFeedback && <p role="status" aria-live="polite" className="pt-1 text-center text-[11px] text-[#65736A]">{authFeedback}</p>}
              </form>

              {space === 'PERSONNEL' && (
                <div className="pt-3 border-t border-[#E2E8E3] text-center">
                  <button
                    onClick={() => navigate('/auth/activate')}
                    className="text-xs font-semibold text-[#153D32] hover:text-[#287A59] cursor-pointer flex items-center justify-center gap-1.5 mx-auto"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#287A59]" />
                    <span>Première connexion ? Activer mon compte</span>
                  </button>
                </div>
              )}
            </>
          )}

          {authMode === 'MFA_CHALLENGE' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="flex items-center gap-3 pb-3 border-b border-[#E2E8E3]">
                <div className="w-10 h-10 rounded-xl bg-[#153D32] text-white flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5 text-[#287A59]" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#0A0A0A]">Vérification de sécurité (MFA)</h2>
                  <p className="text-xs text-[#65736A]">Double facteur requis pour ce compte</p>
                </div>
              </div>

              <form onSubmit={handleMfaVerify} className="space-y-4">
                {!useRecovery ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                      Code Authenticator (TOTP à 6 chiffres) *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={8}
                      placeholder="ex: 123456"
                      value={totpCode}
                      onChange={(e) => { setTotpCode(e.target.value); setAuthFeedback(''); }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8E3] font-mono text-center tracking-widest text-base focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                      Code de secours d'urgence *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="ex: XXXX-XXXX-XXXX"
                      value={recoveryCode}
                      onChange={(e) => { setRecoveryCode(e.target.value); setAuthFeedback(''); }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8E3] font-mono text-center text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex justify-between items-center text-xs">
                  <button
                    type="button"
                    onClick={() => setUseRecovery(!useRecovery)}
                    className="text-[#287A59] hover:underline cursor-pointer font-semibold"
                  >
                    {useRecovery ? 'Utiliser un code TOTP' : 'Utiliser un code de secours'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('LOGIN')}
                    className="text-[#65736A] hover:text-[#0A0A0A] cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#153D32] hover:bg-[#287A59] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
                >
                  <span>{loading ? 'Validation...' : 'Confirmer la vérification'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {authFeedback && <p role="status" aria-live="polite" className="pt-1 text-center text-[11px] text-[#65736A]">{authFeedback}</p>}
              </form>
            </div>
          )}

          {authMode === 'FORGOT_PASSWORD' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8E3]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#153D32] text-white flex items-center justify-center font-bold">
                    <HelpCircle className="w-5 h-5 text-[#287A59]" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#0A0A0A]">Récupération d'accès</h2>
                    <p className="text-xs text-[#65736A]">Réinitialisation de mot de passe</p>
                  </div>
                </div>
                <button
                  onClick={() => setAuthMode('LOGIN')}
                  className="p-1.5 text-[#65736A] hover:text-[#0A0A0A] rounded-lg cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>

              {forgotStep === 'REQUEST' ? (
                <form onSubmit={handleForgotRequest} className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                      Code Établissement (optionnel)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: SH"
                      value={resetSchoolCode}
                      onChange={(e) => setResetSchoolCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8E3] text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                      Votre adresse email *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="nom@exemple.ht"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8E3] text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <button
                      type="button"
                      onClick={() => setForgotStep('SUBMIT')}
                      className="text-[#287A59] hover:underline cursor-pointer"
                    >
                      J’ai déjà reçu un lien ou un jeton
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#153D32] hover:bg-[#287A59] text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer shadow-md"
                  >
                    {loading ? 'Génération...' : 'Demander la réinitialisation'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                      Jeton reçu par email *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Le jeton est rempli depuis le lien reçu par email"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8E3] font-mono text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                      Nouveau mot de passe *
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="Min. 8 caractères"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8E3] text-xs focus:border-[#287A59] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#153D32] hover:bg-[#287A59] text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer shadow-md"
                  >
                    {loading ? 'Mise à jour...' : 'Enregistrer le nouveau mot de passe'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="text-center py-3 text-xs text-[#65736A]">
        SCHOOL HAÏT — Plateforme Nationale de Gestion Scolaire Sécurisée
      </footer>

      <SchoolRequestModal isOpen={requestModalOpen} onClose={() => setRequestModalOpen(false)} />
    </div>
  );
};

export default AuthScreen;
