import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import {
  GraduationCap,
  Users,
  Building2,
  KeyRound,
  ShieldCheck,
  ArrowLeft,
  Shield,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { SchoolRequestModal } from '../public/SchoolRequestModal.tsx';
import { apiRequest } from '../../api/client.ts';

export const AuthScreen: React.FC = () => {
  const { login, verifyMfa, activate } = useAuth();
  const { t } = useLanguage();

  const getInitialRouteState = () => {
    const path = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/auth';
    if (path.startsWith('/platform-admin')) {
      return { isPlatformAdmin: true, category: 'PERSONNEL' as const, mode: 'LOGIN' as const };
    }
    if (path === '/auth/eleve' || path === '/auth/parent' || path === '/auth/student') {
      return { isPlatformAdmin: false, category: 'STUDENT_GUARDIAN' as const, mode: 'LOGIN' as const };
    }
    if (path === '/auth/activate') {
      return { isPlatformAdmin: false, category: 'PERSONNEL' as const, mode: 'ACTIVATE' as const };
    }
    if (path === '/auth/forgot-password') {
      return { isPlatformAdmin: false, category: 'PERSONNEL' as const, mode: 'FORGOT_PASSWORD' as const };
    }
    if (path === '/auth/verify') {
      return { isPlatformAdmin: false, category: 'PERSONNEL' as const, mode: 'VERIFY' as const };
    }
    return { isPlatformAdmin: false, category: 'PERSONNEL' as const, mode: 'LOGIN' as const };
  };

  const initial = getInitialRouteState();

  // Public category strictly: "PERSONNEL" or "STUDENT_GUARDIAN"
  const [publicCategory, setPublicCategory] = useState<'PERSONNEL' | 'STUDENT_GUARDIAN'>(initial.category);
  const [isPlatformAdminMode] = useState<boolean>(initial.isPlatformAdmin);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'ACTIVATE' | 'FORGOT_PASSWORD' | 'VERIFY'>(initial.mode);
  const [showSchoolRequestModal, setShowSchoolRequestModal] = useState<boolean>(false);

  // Form states
  const [schoolCode, setSchoolCode] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // MFA states for Platform Admin
  const [mfaStep, setMfaStep] = useState<boolean>(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState<string>('');

  // Activation states
  const [activationCode, setActivationCode] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('code') || '';
    } catch {
      return '';
    }
  });
  const [newPassword, setNewPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  // Forgot password states
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSchoolCode, setForgotSchoolCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'REQUEST' | 'SUBMIT'>('REQUEST');

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const updateUrl = (path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
  };

  const setCategoryTab = (cat: 'PERSONNEL' | 'STUDENT_GUARDIAN') => {
    setPublicCategory(cat);
    setAuthMode('LOGIN');
    setError(null);
    setSuccessMessage(null);
    setMfaStep(false);
    if (cat === 'PERSONNEL') updateUrl('/auth/personnel');
    else updateUrl('/auth/eleve-parent');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      if (isPlatformAdminMode) {
        const res = await login({
          identifier: identifier.trim(),
          password,
        });
        if (res && res.mfaRequired && res.mfaChallengeToken) {
          setMfaChallengeToken(res.mfaChallengeToken);
          setMfaStep(true);
          setSuccessMessage('Veuillez saisir votre code d’authentification à deux facteurs (TOTP) ou votre clé de secours.');
        }
      } else {
        const res = await login({
          schoolCode: schoolCode.trim().toUpperCase() || undefined,
          identifier: identifier.trim(),
          password,
          category: publicCategory,
        });
        if (res && res.mfaRequired && res.mfaChallengeToken) {
          setMfaChallengeToken(res.mfaChallengeToken);
          setMfaStep(true);
          setSuccessMessage('Veuillez saisir votre code d’authentification à deux facteurs (TOTP) ou votre clé de secours.');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Identifiants invalides ou compte inactif.');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) {
      setError('Défi MFA manquant. Veuillez vous reconnecter.');
      setMfaStep(false);
      return;
    }
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      await verifyMfa({
        mfaChallengeToken,
        mfaCode: mfaCode.trim(),
      });
    } catch (err: any) {
      setError(err.message || 'Code MFA invalide. Veuillez réessayer.');
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      await activate({
        code: activationCode.trim().toUpperCase(),
        password: newPassword,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
      });
    } catch (err: any) {
      setError(err.message || 'Échec de l’activation du compte.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ success: boolean; message: string; resetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          email: forgotEmail.trim(),
          schoolCode: forgotSchoolCode.trim().toUpperCase() || undefined,
        }),
      });
      setSuccessMessage(res.message);
      if (res.resetToken) {
        setResetToken(res.resetToken);
        setResetStep('SUBMIT');
      }
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la demande de réinitialisation.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: resetToken.trim(),
          newPassword: resetNewPassword,
        }),
      });
      setSuccessMessage(res.message);
      setTimeout(() => {
        setAuthMode('LOGIN');
        setResetStep('REQUEST');
        updateUrl(publicCategory === 'PERSONNEL' ? '/auth/personnel' : '/auth/eleve-parent');
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Échec de la réinitialisation du mot de passe.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-between p-4 md:p-8 selection:bg-[#18A66A]/20 selection:text-[#0B3D2E]">
      {/* Top Header branding */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-lg tracking-wider shadow-sm">
            SH
          </div>
          <div>
            <span className="font-semibold text-lg text-[#0A0A0A] tracking-tight block">SCHOOL HAÏT</span>
            <span className="text-xs text-[#69736D] tracking-wide block">Tout l’établissement. Un seul système.</span>
          </div>
        </div>

        {!isPlatformAdminMode && (
          <button
            type="button"
            onClick={() => setShowSchoolRequestModal(true)}
            className="px-3.5 py-2 border border-[#E8ECEA] bg-white hover:bg-[#F7F8F7] text-xs font-semibold text-[#0B3D2E] rounded-lg transition cursor-pointer flex items-center gap-1.5 shadow-xs"
          >
            <Building2 className="w-3.5 h-3.5 text-[#18A66A]" />
            <span>Demander l'ouverture d'un établissement</span>
          </button>
        )}
      </header>

      {/* Main Container */}
      <main className="max-w-md w-full mx-auto my-auto bg-white rounded-xl border border-[#E8ECEA] p-6 md:p-8 shadow-sm">
        {/* Error notification */}
        {error && (
          <div className="mb-6 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5">
            <span className="font-bold text-base leading-none">!</span>
            <span className="text-xs md:text-sm">{error}</span>
          </div>
        )}

        {/* Success notification */}
        {successMessage && (
          <div className="mb-6 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[#0B3D2E] text-sm flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#18A66A] mt-0.5 shrink-0" />
            <span className="text-xs md:text-sm">{successMessage}</span>
          </div>
        )}

        {/* Mode 1: Activation */}
        {authMode === 'ACTIVATE' ? (
          <div>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h1 className="text-lg font-bold text-[#0A0A0A]">Activer un compte</h1>
                <p className="text-xs text-[#69736D] mt-0.5">
                  Munissez-vous du code d'activation officiel remis par la Direction.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setError(null);
                  setSuccessMessage(null);
                  updateUrl(publicCategory === 'PERSONNEL' ? '/auth/personnel' : '/auth/eleve-parent');
                }}
                className="p-2 text-[#69736D] hover:text-[#0A0A0A] hover:bg-[#F7F8F7] rounded-lg transition"
                title="Retour à la connexion"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleActivate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Code officiel d’activation</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: DIR-A1B2 ou PERS-C3D4"
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm font-mono uppercase text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Nouveau mot de passe sécurisé</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimum 8 caractères"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Adresse email personnelle (facultatif)</label>
                <input
                  type="email"
                  placeholder="utilisateur@domaine.ht"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Numéro de téléphone (facultatif)</label>
                <input
                  type="tel"
                  placeholder="+509 3700-0000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <span>Validation en cours...</span>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Activer et se connecter</span>
                  </>
                )}
              </button>
            </form>
          </div>
        ) : authMode === 'FORGOT_PASSWORD' ? (
          /* Mode 2: Forgot Password / Reset Password */
          <div>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h1 className="text-lg font-bold text-[#0A0A0A]">Mot de passe oublié</h1>
                <p className="text-xs text-[#69736D] mt-0.5">
                  {resetStep === 'REQUEST'
                    ? 'Indiquez votre adresse email pour recevoir un jeton de réinitialisation.'
                    : 'Entrez le jeton reçu et définissez votre nouveau mot de passe.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setError(null);
                  setSuccessMessage(null);
                  updateUrl(publicCategory === 'PERSONNEL' ? '/auth/personnel' : '/auth/eleve-parent');
                }}
                className="p-2 text-[#69736D] hover:text-[#0A0A0A] hover:bg-[#F7F8F7] rounded-lg transition cursor-pointer"
                title="Retour à la connexion"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>

            {resetStep === 'REQUEST' ? (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Code Établissement (facultatif)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: SH"
                    value={forgotSchoolCode}
                    onChange={(e) => setForgotSchoolCode(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] uppercase focus:outline-none focus:border-[#18A66A] font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Adresse email du compte
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="votre-email@domaine.ht"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <span>Génération en cours...</span>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>Envoyer la demande</span>
                    </>
                  )}
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setResetStep('SUBMIT')}
                    className="text-xs text-[#18A66A] hover:underline cursor-pointer"
                  >
                    J’ai déjà un jeton de réinitialisation
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Jeton de réinitialisation
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Collez le jeton reçu"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm font-mono text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Nouveau mot de passe (min. 8 caractères)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Nouveau mot de passe"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <span>Mise à jour en cours...</span>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Réinitialiser mon mot de passe</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        ) : authMode === 'VERIFY' ? (
          /* Mode 3: Verify */
          <div className="space-y-4 text-center py-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-[#18A66A] flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-base font-bold text-[#0A0A0A]">Vérification du système</h1>
            <p className="text-xs text-[#69736D]">
              Authentification sécurisée avec isolation multi-tenant et conformité ASVS.
            </p>
            <button
              type="button"
              onClick={() => {
                setAuthMode('LOGIN');
                updateUrl(publicCategory === 'PERSONNEL' ? '/auth/personnel' : '/auth/eleve-parent');
              }}
              className="py-2 px-4 bg-[#0B3D2E] text-white rounded-lg text-xs font-semibold hover:bg-[#18A66A] transition cursor-pointer"
            >
              Retour à la connexion
            </button>
          </div>
        ) : (
          /* Mode 4: Standard Login */
          <div>
            {isPlatformAdminMode ? (
              /* Dedicated Platform Admin Login - ONLY ACCESSIBLE VIA DIRECT /platform-admin URL */
              <div className="mb-6">
                <div className="flex items-center gap-2 mb-2">
                  <span className="p-1.5 bg-[#141816] text-[#18A66A] rounded-md">
                    <Shield className="w-4 h-4" />
                  </span>
                  <h1 className="text-base font-bold text-[#0A0A0A]">Administration Plateforme Racine</h1>
                </div>
                <p className="text-xs text-[#69736D]">
                  Accès restreint strictement à l'identité racine autorisée. MFA obligatoire.
                </p>
              </div>
            ) : (
              /* ONLY 2 PUBLIC ACCESS TABS: "Personnel" & "Élève / Parent" */
              <div className="mb-6">
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F7F8F7] rounded-lg border border-[#E8ECEA] mb-4">
                  <button
                    type="button"
                    onClick={() => setCategoryTab('PERSONNEL')}
                    className={`py-2 px-3 text-xs font-semibold rounded-md flex flex-col items-center gap-1 transition cursor-pointer ${
                      publicCategory === 'PERSONNEL'
                        ? 'bg-white text-[#0B3D2E] shadow-sm border border-[#E8ECEA]'
                        : 'text-[#69736D] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>Personnel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCategoryTab('STUDENT_GUARDIAN')}
                    className={`py-2 px-3 text-xs font-semibold rounded-md flex flex-col items-center gap-1 transition cursor-pointer ${
                      publicCategory === 'STUDENT_GUARDIAN'
                        ? 'bg-white text-[#0B3D2E] shadow-sm border border-[#E8ECEA]'
                        : 'text-[#69736D] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>Élève / Parent</span>
                  </button>
                </div>

                <h1 className="text-base font-bold text-[#0A0A0A]">
                  Connexion {publicCategory === 'PERSONNEL' ? 'Personnel de l’établissement' : 'Espace Élève & Famille'}
                </h1>
                <p className="text-xs text-[#69736D] mt-0.5">
                  {publicCategory === 'PERSONNEL'
                    ? 'Direction scolaire, corps enseignant et personnel administratif.'
                    : 'Élèves scolarisés et parents / tuteurs légaux.'}
                </p>
              </div>
            )}

            {/* Platform Admin MFA Step Form */}
            {isPlatformAdminMode && mfaStep ? (
              <form onSubmit={handleMfaVerify} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Code de vérification MFA (TOTP à 6 chiffres ou clé de secours)
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="000000 ou clé de secours"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-center text-lg font-mono tracking-widest text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                  <p className="text-[11px] text-[#69736D] mt-1">
                    Consultez votre application d’authentification ou utilisez votre clé de secours générée au bootstrap.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <span>Vérification du code...</span>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Valider l'authentification MFA</span>
                    </>
                  )}
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaStep(false);
                      setMfaChallengeToken(null);
                      setMfaCode('');
                      setError(null);
                    }}
                    className="text-xs text-[#69736D] hover:text-[#0A0A0A] underline cursor-pointer"
                  >
                    Retour aux identifiants
                  </button>
                </div>
              </form>
            ) : (
              /* Standard Credentials Form */
              <form onSubmit={handleLogin} className="space-y-4">
                {!isPlatformAdminMode && (
                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                      Code Établissement (optionnel si unique)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: SH ou code remis par l'école"
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A] uppercase placeholder:normal-case font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    {isPlatformAdminMode
                      ? 'Email du Platform Admin (autorisé)'
                      : publicCategory === 'PERSONNEL'
                      ? 'Identifiant personnel, matricule ou email'
                      : 'Matricule élève ou email parent'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={
                      isPlatformAdminMode
                        ? 'ex: michelguiveng@gmail.com'
                        : publicCategory === 'PERSONNEL'
                        ? 'Ex: DIR-001, PROF-001 ou email'
                        : 'Ex: ELV-2026-0001 ou parent@domaine.ht'
                    }
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-[#0A0A0A]">Mot de passe</label>
                    {!isPlatformAdminMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('FORGOT_PASSWORD');
                          setError(null);
                          setSuccessMessage(null);
                          updateUrl('/auth/forgot-password');
                        }}
                        className="text-[11px] text-[#18A66A] hover:text-[#0B3D2E] transition cursor-pointer"
                      >
                        Mot de passe oublié ?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    placeholder="Votre mot de passe"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <span>Connexion en cours...</span>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Se connecter</span>
                    </>
                  )}
                </button>
              </form>
            )}

            {/* First time activation link */}
            {!isPlatformAdminMode && !mfaStep && (
              <div className="mt-5 pt-4 border-t border-[#E8ECEA] text-center">
                <p className="text-xs text-[#69736D]">
                  Première connexion à l'établissement ?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('ACTIVATE');
                      setError(null);
                      setSuccessMessage(null);
                      updateUrl('/auth/activate');
                    }}
                    className="text-[#18A66A] hover:text-[#0B3D2E] font-medium cursor-pointer"
                  >
                    Activer mon compte avec mon code officiel
                  </button>
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* INSTITUTIONAL FOOTER - NEVER DISPLAYS PLATFORM ADMIN AS A PUBLIC CHOICE */}
      <footer className="max-w-md w-full mx-auto text-center py-4 border-t border-[#E8ECEA] mt-6">
        <p className="text-[11px] text-[#69736D]">
          SCHOOL HAÏT &copy; {new Date().getFullYear()} — Système de Gestion Scolaire Sécurisé.
        </p>
      </footer>

      <SchoolRequestModal
        isOpen={showSchoolRequestModal}
        onClose={() => setShowSchoolRequestModal(false)}
      />
    </div>
  );
};
