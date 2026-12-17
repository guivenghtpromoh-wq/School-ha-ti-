import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../api/client';
import { firebaseSendPasswordReset, firebaseConfirmPasswordReset, firebaseApplyEmailVerification, firebaseSignIn } from '../../firebaseAuth';
import SchoolRequestModal from '../public/SchoolRequestModal';
import { ShieldCheck, Lock, Mail, Building2, KeyRound, HelpCircle, ArrowRight, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const AuthScreen: React.FC = () => {
  const { login, verifyMfa } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isEleveParentRoute = typeof window !== 'undefined' && window.location.pathname.includes('eleve-parent');
  const [space, setSpace] = useState<'PERSONNEL' | 'STUDENT_GUARDIAN'>(isEleveParentRoute ? 'STUDENT_GUARDIAN' : 'PERSONNEL');
  const [authMode, setAuthMode] = useState<'LOGIN' | 'MFA_CHALLENGE' | 'FORGOT_PASSWORD'>('LOGIN');

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ kind: 'error' | 'info'; message: string } | null>(null);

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
    setFormFeedback(null);
    if (typeof window !== 'undefined') {
      const target = newSpace === 'PERSONNEL' ? '/auth/personnel' : '/auth/eleve-parent';
      if (window.location.pathname !== target) {
        window.history.pushState(null, '', target);
      }
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormFeedback(null);
    setLoading(true);
    try {
      const res = await login({
        identifier: email.trim(),
        password,
        schoolCode: schoolCode.trim() || undefined,
        category: space,
      });

      if (res && res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setFormFeedback({ kind: 'info', message: 'Une vérification supplémentaire est nécessaire pour ce compte.' });
        setAuthMode('MFA_CHALLENGE');
      }
    } catch (err: any) {
      const message = err?.message === 'Failed to fetch'
        ? 'Connexion impossible pour le moment. Vérifiez votre connexion Internet puis réessayez.'
        : 'Identifiant, mot de passe ou code établissement incorrect.';
      setFormFeedback({ kind: 'error', message });
    } finally {
      setLoading(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setLoading(true);
    try {
      await verifyMfa({
        challengeToken: mfaChallengeToken,
        code: useRecovery ? '' : totpCode.trim(),
        recoveryCode: useRecovery ? recoveryCode.trim() : undefined,
      });
      setFormFeedback(null);
      navigate(window.location.pathname.startsWith('/campuslink') ? window.location.pathname : '/');
    } catch {
      setFormFeedback({ kind: 'error', message: 'Code de vérification incorrect ou expiré. Réessayez.' });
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
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-between p-4 md:p-6">
      <header className="max-w-5xl mx-auto w-full flex items-center justify-between pb-4">
        <div className="flex items-center gap-3">
          <img src="/school-haiti.svg" alt="School Haïti" className="h-10 w-10 shrink-0 object-contain" />
          <div>
            <h1 className="text-sm font-bold text-[#0A0A0A]">SCHOOL HAÏT</h1>
            <p className="text-[11px] text-[#69736D]">Tout l’établissement. Un seul système.</p>
          </div>
        </div>

        <button
          onClick={() => setRequestModalOpen(true)}
          className="px-3.5 py-2 border border-[#E8ECEA] bg-white hover:bg-[#F7F8F7] text-xs font-semibold text-[#0B3D2E] rounded-xl flex items-center gap-1.5 transition shadow-2xs cursor-pointer"
        >
          <Building2 className="w-3.5 h-3.5 text-[#18A66A]" />
          <span>Inscrire une école</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center py-6">
        <div className="bg-white rounded-2xl border border-[#E8ECEA] p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-6">
          {authMode === 'LOGIN' && (
            <>
              {/* Space Selector Tabs */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F7F8F7] border border-[#E8ECEA] text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => handleSpaceChange('PERSONNEL')}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    space === 'PERSONNEL'
                      ? 'bg-white text-[#0B3D2E] shadow-xs'
                      : 'text-[#69736D] hover:text-[#0A0A0A]'
                  }`}
                >
                  Personnel
                </button>
                <button
                  type="button"
                  onClick={() => handleSpaceChange('STUDENT_GUARDIAN')}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    space === 'STUDENT_GUARDIAN'
                      ? 'bg-white text-[#0B3D2E] shadow-xs'
                      : 'text-[#69736D] hover:text-[#0A0A0A]'
                  }`}
                >
                  Élève & Parent
                </button>
              </div>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#0A0A0A]">
                  {space === 'PERSONNEL' ? 'Espace Personnel' : 'Espace Élève & Famille'}
                </h2>
                <p className="text-xs text-[#69736D]">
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
                    <Building2 className="w-4 h-4 text-[#69736D] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      placeholder="Ex: SH (ou laissez ce champ libre)"
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                    Adresse Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#69736D] absolute left-3.5 top-3" />
                    <input
                      type="email"
                      required
                      placeholder="nom@exemple.ht"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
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
                      className="text-[11px] font-semibold text-[#18A66A] hover:underline cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#69736D] absolute left-3.5 top-3" />
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                </div>

                {formFeedback && authMode === 'LOGIN' && (
                  <div
                    role={formFeedback.kind === 'error' ? 'alert' : 'status'}
                    className={formFeedback.kind === 'error'
                      ? 'rounded-md border border-[#E5C4C1] bg-[#FFF7F6] px-3 py-2.5 text-xs leading-5 text-[#7A302B]'
                      : 'rounded-md border border-[#D8E3DC] bg-[#F5F8F6] px-3 py-2.5 text-xs leading-5 text-[#355443]'}
                  >
                    {formFeedback.message}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
                >
                  <span>{loading ? 'Connexion en cours...' : 'Se connecter'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {space === 'PERSONNEL' && (
                <div className="pt-3 border-t border-[#E8ECEA] text-center">
                  <button
                    onClick={() => navigate('/auth/activate')}
                    className="text-xs font-semibold text-[#0B3D2E] hover:text-[#18A66A] cursor-pointer flex items-center justify-center gap-1.5 mx-auto"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#18A66A]" />
                    <span>Première connexion ? Activer mon compte</span>
                  </button>
                </div>
              )}
            </>
          )}

          {authMode === 'MFA_CHALLENGE' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="flex items-center gap-3 pb-3 border-b border-[#E8ECEA]">
                <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
                  <ShieldCheck className="w-5 h-5 text-[#18A66A]" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#0A0A0A]">Vérification de sécurité (MFA)</h2>
                  <p className="text-xs text-[#69736D]">Double facteur requis pour ce compte</p>
                </div>
              </div>

              {formFeedback && authMode === 'MFA_CHALLENGE' && (
                <div role="alert" className="rounded-md border border-[#E5C4C1] bg-[#FFF7F6] px-3 py-2.5 text-xs leading-5 text-[#7A302B]">
                  {formFeedback.message}
                </div>
              )}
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
                      onChange={(e) => setTotpCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] font-mono text-center tracking-widest text-base focus:border-[#18A66A] focus:outline-none"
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
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] font-mono text-center text-xs focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex justify-between items-center text-xs">
                  <button
                    type="button"
                    onClick={() => setUseRecovery(!useRecovery)}
                    className="text-[#18A66A] hover:underline cursor-pointer font-semibold"
                  >
                    {useRecovery ? 'Utiliser un code TOTP' : 'Utiliser un code de secours'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('LOGIN')}
                    className="text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
                >
                  <span>{loading ? 'Validation...' : 'Confirmer la vérification'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {authMode === 'FORGOT_PASSWORD' && (
            <div className="space-y-5 animate-in fade-in">
              <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
                    <HelpCircle className="w-5 h-5 text-[#18A66A]" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#0A0A0A]">Récupération d'accès</h2>
                    <p className="text-xs text-[#69736D]">Réinitialisation de mot de passe</p>
                  </div>
                </div>
                <button
                  onClick={() => setAuthMode('LOGIN')}
                  className="p-1.5 text-[#69736D] hover:text-[#0A0A0A] rounded-lg cursor-pointer"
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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <button
                      type="button"
                      onClick={() => setForgotStep('SUBMIT')}
                      className="text-[#18A66A] hover:underline cursor-pointer"
                    >
                      J’ai déjà reçu un lien ou un jeton
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer shadow-md"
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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] font-mono text-xs focus:border-[#18A66A] focus:outline-none"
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
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer shadow-md"
                  >
                    {loading ? 'Mise à jour...' : 'Enregistrer le nouveau mot de passe'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="text-center py-3 text-xs text-[#69736D]">
        SCHOOL HAÏT — Plateforme Nationale de Gestion Scolaire Sécurisée
      </footer>

      <SchoolRequestModal isOpen={requestModalOpen} onClose={() => setRequestModalOpen(false)} />
    </div>
  );
};

export default AuthScreen;
