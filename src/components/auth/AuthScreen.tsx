import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { Role } from '../../types/index.ts';
import {
  GraduationCap,
  BookOpen,
  Users,
  Building2,
  KeyRound,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Shield,
  CheckCircle2,
  HelpCircle,
  Mail,
  Lock,
} from 'lucide-react';
import { SchoolRequestModal } from '../public/SchoolRequestModal.tsx';
import { apiRequest } from '../../api/client.ts';

export const AuthScreen: React.FC = () => {
  const { login, activate } = useAuth();
  const { t } = useLanguage();

  const getInitialRouteState = () => {
    const path = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/auth';
    if (path.startsWith('/platform-admin')) {
      return { isPlatformAdmin: true, isDirection: false, role: 'PROFESSEUR' as Role, mode: 'LOGIN' as const };
    }
    if (path === '/auth/direction') {
      return { isPlatformAdmin: false, isDirection: true, role: 'PROFESSEUR' as Role, mode: 'LOGIN' as const };
    }
    if (path === '/auth/eleve') {
      return { isPlatformAdmin: false, isDirection: false, role: 'ELEVE' as Role, mode: 'LOGIN' as const };
    }
    if (path === '/auth/parent') {
      return { isPlatformAdmin: false, isDirection: false, role: 'PARENT' as Role, mode: 'LOGIN' as const };
    }
    if (path === '/auth/activate') {
      return { isPlatformAdmin: false, isDirection: false, role: 'PROFESSEUR' as Role, mode: 'ACTIVATE' as const };
    }
    if (path === '/auth/forgot-password') {
      return { isPlatformAdmin: false, isDirection: false, role: 'PROFESSEUR' as Role, mode: 'FORGOT_PASSWORD' as const };
    }
    if (path === '/auth/verify') {
      return { isPlatformAdmin: false, isDirection: false, role: 'PROFESSEUR' as Role, mode: 'VERIFY' as const };
    }
    return { isPlatformAdmin: false, isDirection: false, role: 'PROFESSEUR' as Role, mode: 'LOGIN' as const };
  };

  const initial = getInitialRouteState();

  const [selectedRole, setSelectedRole] = useState<Role>(initial.role);
  const [isDirectionMode, setIsDirectionMode] = useState<boolean>(initial.isDirection);
  const [isPlatformAdminMode, setIsPlatformAdminMode] = useState<boolean>(initial.isPlatformAdmin);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'ACTIVATE' | 'FORGOT_PASSWORD' | 'VERIFY'>(initial.mode);
  const [showSchoolRequestModal, setShowSchoolRequestModal] = useState<boolean>(false);

  // Form states
  const [schoolCode, setSchoolCode] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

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

  // Verify status states
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const updateUrl = (path: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
  };

  const setRoleTab = (r: Role) => {
    setSelectedRole(r);
    setIsDirectionMode(false);
    setIsPlatformAdminMode(false);
    setAuthMode('LOGIN');
    setError(null);
    setSuccessMessage(null);
    if (r === 'PROFESSEUR') updateUrl('/auth/professeur');
    else if (r === 'ELEVE') updateUrl('/auth/eleve');
    else if (r === 'PARENT') updateUrl('/auth/parent');
  };

  const setDirectionTab = () => {
    setIsDirectionMode(true);
    setIsPlatformAdminMode(false);
    setAuthMode('LOGIN');
    setError(null);
    setSuccessMessage(null);
    updateUrl('/auth/direction');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      if (isPlatformAdminMode) {
        await login({
          identifier: identifier.trim(),
          password,
        });
      } else {
        await login({
          schoolCode: schoolCode.trim().toUpperCase() || undefined,
          identifier: identifier.trim(),
          password,
          role: isDirectionMode ? 'DIRECTION' : selectedRole,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Identifiants invalides ou compte inactif.');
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
        updateUrl(isDirectionMode ? '/auth/direction' : `/auth/${selectedRole.toLowerCase()}`);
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
                  Munissez-vous du code d'activation remis par la Direction.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setError(null);
                  setSuccessMessage(null);
                  updateUrl(isDirectionMode ? '/auth/direction' : `/auth/${selectedRole.toLowerCase()}`);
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
                <h1 className="text-lg font-bold text-[#0A0A0A]">
                  {resetStep === 'SUBMIT' ? 'Nouveau mot de passe' : 'Mot de passe oublié'}
                </h1>
                <p className="text-xs text-[#69736D] mt-0.5">
                  {resetStep === 'SUBMIT'
                    ? 'Définissez votre nouveau mot de passe sécurisé.'
                    : 'Récupération sécurisée d’accès à votre compte.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('LOGIN');
                  setResetStep('REQUEST');
                  setError(null);
                  setSuccessMessage(null);
                  updateUrl(isDirectionMode ? '/auth/direction' : `/auth/${selectedRole.toLowerCase()}`);
                }}
                className="p-2 text-[#69736D] hover:text-[#0A0A0A] hover:bg-[#F7F8F7] rounded-lg transition"
                title="Retour à la connexion"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>

            {resetStep === 'REQUEST' ? (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Adresse email du compte
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="votre.email@domaine.ht"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                    Code Établissement (facultatif)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: SH"
                    value={forgotSchoolCode}
                    onChange={(e) => setForgotSchoolCode(e.target.value.toUpperCase())}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-sm uppercase font-mono text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <span>Envoi des instructions...</span>
                  ) : (
                    <>
                      <Mail className="w-4 h-4" />
                      <span>Envoyer le lien de réinitialisation</span>
                    </>
                  )}
                </button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setResetStep('SUBMIT')}
                    className="text-xs text-[#18A66A] hover:underline"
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
                updateUrl(`/auth/${selectedRole.toLowerCase()}`);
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
                  Accès restreint strictement à l'identité racine autorisée (michelguiveng@gmail.com).
                </p>
              </div>
            ) : isDirectionMode ? (
              /* Direction portal */
              <div className="mb-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 bg-[#0B3D2E] text-white rounded-md">
                      <Building2 className="w-4 h-4" />
                    </span>
                    <h1 className="text-base font-bold text-[#0A0A0A]">Accès Direction & Administration</h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoleTab('PROFESSEUR')}
                    className="text-xs text-[#69736D] hover:text-[#0A0A0A] underline cursor-pointer"
                  >
                    Retour aux rôles
                  </button>
                </div>
                <p className="text-xs text-[#69736D] mt-2">
                  Espace institutionnel réservé aux membres accrédités de la Direction scolaire.
                </p>
              </div>
            ) : (
              /* Public Roles Selection: strictly 3 public tabs (PROFESSEUR, ELEVE, PARENT) */
              <div className="mb-6">
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F7F8F7] rounded-lg border border-[#E8ECEA] mb-4">
                  <button
                    type="button"
                    onClick={() => setRoleTab('PROFESSEUR')}
                    className={`py-2 px-2 text-xs font-semibold rounded-md flex flex-col items-center gap-1 transition cursor-pointer ${
                      selectedRole === 'PROFESSEUR'
                        ? 'bg-white text-[#0B3D2E] shadow-sm border border-[#E8ECEA]'
                        : 'text-[#69736D] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>Professeur</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRoleTab('ELEVE')}
                    className={`py-2 px-2 text-xs font-semibold rounded-md flex flex-col items-center gap-1 transition cursor-pointer ${
                      selectedRole === 'ELEVE'
                        ? 'bg-white text-[#0B3D2E] shadow-sm border border-[#E8ECEA]'
                        : 'text-[#69736D] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Élève</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRoleTab('PARENT')}
                    className={`py-2 px-2 text-xs font-semibold rounded-md flex flex-col items-center gap-1 transition cursor-pointer ${
                      selectedRole === 'PARENT'
                        ? 'bg-white text-[#0B3D2E] shadow-sm border border-[#E8ECEA]'
                        : 'text-[#69736D] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>Parent</span>
                  </button>
                </div>

                <h1 className="text-base font-bold text-[#0A0A0A]">
                  Connexion {selectedRole === 'PROFESSEUR' ? 'Enseignant' : selectedRole === 'ELEVE' ? 'Élève' : 'Parent'}
                </h1>
                <p className="text-xs text-[#69736D] mt-0.5">
                  Accédez à votre espace sécurisé SCHOOL HAÏT.
                </p>
              </div>
            )}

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
                    : isDirectionMode
                    ? 'Identifiant Direction ou Email'
                    : 'Matricule institutionnel ou Email'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    isPlatformAdminMode
                      ? 'ex: michelguiveng@gmail.com'
                      : isDirectionMode
                      ? 'Ex: direction@etablissement.edu.ht ou DIR-001'
                      : selectedRole === 'PROFESSEUR'
                      ? 'Ex: prof@etablissement.edu.ht ou PROF-001'
                      : selectedRole === 'ELEVE'
                      ? 'Ex: ELV-2026-0001 ou email'
                      : 'Ex: parent@domaine.ht ou PAR-001'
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

            {/* First time activation link */}
            {!isDirectionMode && !isPlatformAdminMode && (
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

      {/* DISTINCT INSTITUTIONAL FOOTER - NEVER DISPLAYS PLATFORM ADMIN AS A PUBLIC CHOICE */}
      <footer className="max-w-md w-full mx-auto text-center py-4 border-t border-[#E8ECEA] mt-6">
        {!isDirectionMode && !isPlatformAdminMode && authMode === 'LOGIN' ? (
          <div className="flex flex-col items-center gap-2 text-xs text-[#69736D]">
            <button
              type="button"
              onClick={setDirectionTab}
              className="inline-flex items-center gap-1.5 text-xs text-[#0B3D2E] hover:text-[#18A66A] font-medium py-1 px-3 rounded-md hover:bg-white transition cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Accès établissement / Direction</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-[#69736D]">
            SCHOOL HAÏT &copy; {new Date().getFullYear()} — Système de Gestion Scolaire Sécurisé.
          </p>
        )}
      </footer>

      <SchoolRequestModal
        isOpen={showSchoolRequestModal}
        onClose={() => setShowSchoolRequestModal(false)}
      />
    </div>
  );
};
