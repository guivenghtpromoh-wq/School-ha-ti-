import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  User,
  Mail,
  Phone,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { apiRequest } from '../../api/client.ts';

interface SecureBootstrapScreenProps {
  token: string;
}

export const SecureBootstrapScreen: React.FC<SecureBootstrapScreenProps> = ({ token }) => {
  const [checking, setChecking] = useState(true);
  const [isValid, setIsValid] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // MFA Setup
  const [mfaSecret, setMfaSecret] = useState('');
  const [otpAuthUri, setOtpAuthUri] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaConfirmed, setMfaConfirmed] = useState(false);

  // State & feedback
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // 1. Verify token with backend immediately on mount and fetch server MFA secret
  useEffect(() => {
    let isMounted = true;
    const verifyToken = async () => {
      try {
        setChecking(true);
        const res = await apiRequest<{ valid: boolean; expiresAt?: string }>(
          `/platform-bootstrap/verify/${encodeURIComponent(token)}`
        );
        if (isMounted) {
          if (res.valid) {
            setIsValid(true);
            setExpiresAt(res.expiresAt || null);

            // Fetch cryptographically secure server-generated Base32 TOTP secret (Directive 14)
            try {
              const mfaRes = await apiRequest<{ secret: string; otpAuthUri: string }>(
                `/platform-bootstrap/mfa-setup/${encodeURIComponent(token)}`
              );
              if (isMounted && mfaRes?.secret) {
                setMfaSecret(mfaRes.secret);
                setOtpAuthUri(mfaRes.otpAuthUri || '');
              }
            } catch (mfaErr) {
              console.warn('Could not pre-fetch MFA secret:', mfaErr);
            }
          } else {
            setIsValid(false);
          }
        }
      } catch {
        if (isMounted) {
          setIsValid(false);
        }
      } finally {
        if (isMounted) {
          setChecking(false);
        }
      }
    };

    if (token) {
      verifyToken();
    } else {
      setChecking(false);
      setIsValid(false);
    }

    return () => {
      isMounted = false;
    };
  }, [token]);

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim() || fullName.trim().length < 3) {
      setErrorMessage('Le nom complet est obligatoire (minimum 3 caractères).');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Une adresse email valide est obligatoire.');
      return;
    }
    if (password.length < 10) {
      setErrorMessage('Le mot de passe doit comporter au moins 10 caractères.');
      return;
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      setErrorMessage('Le mot de passe doit comporter au moins une majuscule, une minuscule, un chiffre et un caractère spécial.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (!mfaConfirmed) {
      setErrorMessage('Veuillez confirmer la configuration de la sécurité MFA avant de finaliser.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest(`/platform-bootstrap/submit/${encodeURIComponent(token)}`, {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          password,
          confirmPassword,
          mfaSecret,
          totpCode: totpCode.trim() || undefined,
        }),
      });

      setSuccess(true);
    } catch (err: any) {
      setErrorMessage(err.message || 'Une erreur est survenue lors de l’initialisation.');
    } finally {
      setSubmitting(false);
    }
  };

  // Checking state
  if (checking) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-lg mx-auto animate-pulse">
            SH
          </div>
          <p className="text-xs font-semibold text-[#69736D] tracking-wide">
            Vérification du jeton d’initialisation...
          </p>
        </div>
      </div>
    );
  }

  // Token invalid or expired (Directive 12: Lien invalide ou expiré. Ne pas révéler les détails techniques.)
  if (!isValid) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-center items-center p-4 selection:bg-[#18A66A]/20">
        <div className="max-w-md w-full bg-white border border-[#E8ECEA] rounded-2xl p-8 text-center space-y-5 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-[#0B3D2E] tracking-tight">
              Lien invalide ou expiré.
            </h1>
            <p className="text-xs text-[#69736D] leading-relaxed">
              Ce lien d’initialisation sécurisé est non valide, expiré ou a déjà été utilisé pour configurer la plateforme.
            </p>
          </div>

          <div className="pt-2">
            <a
              href="/auth/personnel"
              className="inline-flex items-center justify-center gap-2 w-full px-5 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-semibold hover:bg-[#0B3D2E]/90 transition-colors"
            >
              Retourner à l’accueil
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Success state: Bootstrap completed and closed permanently (Directive 20)
  if (success) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-center items-center p-4 selection:bg-[#18A66A]/20">
        <div className="max-w-md w-full bg-white border border-[#E8ECEA] rounded-2xl p-8 text-center space-y-5 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-[#18A66A]/15 border border-[#18A66A]/30 text-[#0B3D2E] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7 text-[#18A66A]" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-[#0B3D2E] tracking-tight">
              Initialisation terminée avec succès
            </h1>
            <p className="text-xs text-[#69736D] leading-relaxed">
              Le compte administrateur principal a été créé avec succès et le processus d’initialisation est désormais <strong>définitivement fermé</strong>.
            </p>
            <p className="text-xs text-[#69736D] leading-relaxed">
              Connectez-vous maintenant via l’entrée <strong>Personnel</strong> avec vos identifiants.
            </p>
          </div>

          <div className="pt-3">
            <button
              onClick={() => {
                window.location.href = '/auth/personnel';
              }}
              className="inline-flex items-center justify-center gap-2 w-full px-5 py-3 rounded-xl bg-[#0B3D2E] text-white text-xs font-semibold hover:bg-[#0B3D2E]/90 transition-colors shadow-xs"
            >
              <span>Se connecter via l’espace Personnel</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Form view when token is valid (Directive 16)
  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-center items-center p-4 sm:p-6 selection:bg-[#18A66A]/20">
      <div className="max-w-lg w-full bg-white border border-[#E8ECEA] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-base mx-auto shadow-xs">
            SH
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-widest text-[#69736D]">
              SCHOOL HAÏT
            </h2>
            <h1 className="text-xl sm:text-2xl font-black text-[#0B3D2E] tracking-tight">
              Initialisation sécurisée
            </h1>
            <p className="text-xs text-[#69736D] pt-0.5">
              Créer le compte administrateur principal
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Full Name */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#69736D]" />
              Nom complet *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex: Michel Guiveng"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-[#F7F8F7]"
            />
          </div>

          {/* Email */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#69736D]" />
              Adresse Email *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@schoolhait.com"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-[#F7F8F7]"
            />
          </div>

          {/* Phone */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#69736D]" />
              Téléphone (optionnel)
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+509 3000-0000"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-[#F7F8F7]"
            />
          </div>

          {/* Password */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#69736D]" />
                Mot de passe principal *
              </label>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-[11px] text-[#69736D] hover:text-[#0B3D2E] flex items-center gap-1"
              >
                {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                {showPassword ? 'Masquer' : 'Afficher'}
              </button>
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="10+ caractères (Majuscule, minuscule, chiffre, symbole)"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-[#F7F8F7]"
            />
          </div>

          {/* Confirm Password */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#69736D]" />
              Confirmation du mot de passe *
            </label>
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={10}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Répétez le mot de passe"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-[#F7F8F7]"
            />
          </div>

          {/* MFA Section (Directive 16) */}
          <div className="p-4 rounded-xl border border-[#E8ECEA] bg-[#F7F8F7] space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <KeyRound className="w-4 h-4 text-[#18A66A]" />
              <span>Authentification multifacteur (MFA)</span>
            </div>

            <p className="text-[11px] text-[#69736D]">
              Clé secrète de sécurité pour votre application d’authentification (Google Authenticator, Microsoft Authenticator) :
            </p>

            <div className="p-2.5 rounded-lg bg-white border border-[#E8ECEA] font-mono text-[11px] text-center select-all tracking-wider font-semibold text-[#0A0A0A]">
              {mfaSecret}
            </div>

            <div className="space-y-1 pt-1">
              <label className="text-[11px] font-semibold text-[#0A0A0A]">
                Code de test TOTP (6 chiffres de votre application) :
              </label>
              <input
                type="text"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full px-3.5 py-2 text-xs font-mono text-center tracking-widest rounded-lg border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#0A0A0A] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={mfaConfirmed}
                onChange={(e) => setMfaConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-[#E8ECEA] text-[#0B3D2E] focus:ring-[#0B3D2E]"
              />
              <span className="text-[11px] text-[#69736D] leading-tight">
                J’ai enregistré cette clé de sécurité dans mon gestionnaire d’authentification et je reconnais qu’elle sera requise à chaque connexion.
              </span>
            </label>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#0B3D2E]/90 text-white font-semibold text-xs transition-colors disabled:opacity-50 shadow-xs"
            >
              {submitting ? (
                <span>Initialisation atomique en cours...</span>
              ) : (
                <>
                  <span>Finaliser l’initialisation de la plateforme</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
