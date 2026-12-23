import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../api/client';
import { firebaseSendPasswordReset, firebaseConfirmPasswordReset, firebaseApplyEmailVerification, firebaseSignIn } from '../../firebaseAuth';
import { ShieldCheck, Lock, UserRound, Building2, KeyRound, HelpCircle, ArrowRight, ArrowLeft } from 'lucide-react';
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
  const [identifier, setIdentifier] = useState('');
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
        identifier: identifier.trim(),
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
    <div className="min-h-screen bg-white text-[#10251B] flex flex-col">
      <header className="relative z-20 mx-auto flex w-full max-w-[1440px] items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-3">
          <img src="/school-haiti.svg" alt="School Haïti" className="h-10 w-10 shrink-0 object-contain" />
          <div>
            <h1 className="text-sm font-bold text-[#0A0A0A]">SCHOOL HAÏT</h1>
            <p className="text-[11px] text-[#69736D]">Tout l’établissement. Un seul système.</p>
          </div>
        </div>

      </header>

      <main className="mx-auto grid w-full max-w-[1440px] flex-1 items-stretch gap-8 px-5 pb-8 sm:px-8 lg:grid-cols-[1.02fr_.98fr] lg:gap-16 lg:px-12">
        <section className="relative hidden min-h-[680px] overflow-hidden rounded-[2rem] bg-[#082F24] p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
          <img src="https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1800&q=85" alt="Élèves dans une salle de classe" className="absolute inset-0 h-full w-full object-cover opacity-35" />
          <div className="absolute inset-0 bg-gradient-to-br from-[#06281E]/95 via-[#073B2B]/75 to-[#08251D]/85" />
          <div className="relative z-10 flex items-center gap-3">
            <img src="/school-haiti.svg" alt="" className="h-12 w-12 rounded-xl bg-white p-1.5" />
            <div><p className="text-sm font-black tracking-[.18em]">SCHOOL HAÏTI</p><p className="mt-0.5 text-xs text-white/65">Plateforme de gestion scolaire</p></div>
          </div>
          <div className="relative z-10 max-w-xl py-12">
            <p className="mb-5 text-xs font-bold uppercase tracking-[.22em] text-[#9CE0B8]">Un espace de travail unifié</p>
            <h2 className="text-5xl font-black leading-[1.04] tracking-tight xl:text-6xl">Toute votre école, mieux organisée.</h2>
            <p className="mt-6 max-w-md text-base leading-8 text-white/75">Retrouvez les informations, les outils et les services de votre établissement dans un environnement sécurisé.</p>
            <div className="mt-9 flex flex-wrap gap-2 text-xs font-semibold text-white/80"><span className="rounded-full border border-white/20 bg-white/10 px-4 py-2">Gestion scolaire</span><span className="rounded-full border border-white/20 bg-white/10 px-4 py-2">Suivi pédagogique</span><span className="rounded-full border border-white/20 bg-white/10 px-4 py-2">Communication</span></div>
          </div>
          <p className="relative z-10 text-xs text-white/45">SCHOOL HAÏTI · Tout l’établissement. Un seul système.</p>
        </section>
        <section className="flex min-h-[620px] items-center justify-center py-8 lg:py-12">
        <div className="w-full max-w-[460px] space-y-7 px-1 sm:px-3">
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
                    Email ou matricule *
                  </label>
                  <div className="relative">
                    <UserRound className="w-4 h-4 text-[#69736D] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="nom@exemple.ht ou matricule"
                      value={identifier}
                      onChange={(e) => { setIdentifier(e.target.value); setAuthFeedback(''); }}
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
                      onChange={(e) => { setPassword(e.target.value); setAuthFeedback(''); }}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
                >
                  <span>{loading ? 'Connexion en cours...' : 'Se connecter'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {authFeedback && <p role="status" aria-live="polite" className="pt-1 text-center text-[11px] text-[#69736D]">{authFeedback}</p>}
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
                      onChange={(e) => { setRecoveryCode(e.target.value); setAuthFeedback(''); }}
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
                {authFeedback && <p role="status" aria-live="polite" className="pt-1 text-center text-[11px] text-[#69736D]">{authFeedback}</p>}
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
        </section>
      </main>

      <section aria-label="Inscriptions publiques" className="mx-auto w-full max-w-[760px] px-5 pb-8 pt-2 sm:px-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => navigate('/adhesion-etablissement')}
            className="flex min-h-[88px] items-center justify-center gap-4 rounded-[28px] border border-[#E1E9E4] bg-white px-6 py-5 text-center text-xl font-bold text-[#0B3D2E] shadow-[0_8px_28px_rgba(13,54,37,0.06)] transition duration-300 hover:-translate-y-1 hover:border-[#18A66A] hover:shadow-[0_14px_34px_rgba(13,54,37,0.12)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#18A66A]/20 sm:text-2xl"
          >
            <Building2 className="h-8 w-8 shrink-0 text-[#18A66A]" />
            <span>Inscrire une école</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/inscription-eleve')}
            className="flex min-h-[88px] items-center justify-center gap-4 rounded-[28px] border border-[#E1E9E4] bg-white px-6 py-5 text-center text-xl font-bold text-[#0B3D2E] shadow-[0_8px_28px_rgba(13,54,37,0.06)] transition duration-300 hover:-translate-y-1 hover:border-[#18A66A] hover:shadow-[0_14px_34px_rgba(13,54,37,0.12)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#18A66A]/20 sm:text-2xl"
          >
            <UserRound className="h-8 w-8 shrink-0 text-[#18A66A]" />
            <span>Inscrire un élève</span>
          </button>
        </div>
      </section>

      <footer className="mx-auto w-full max-w-[1440px] px-5 py-4 text-center text-[11px] text-[#849087] sm:px-8 lg:px-12">
        SCHOOL HAÏTI — Plateforme nationale de gestion scolaire sécurisée
      </footer>

    </div>
  );
};

export default AuthScreen;
