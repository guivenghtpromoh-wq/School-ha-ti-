import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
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
  QrCode as QrIcon,
  Check,
} from 'lucide-react';
import { apiRequest } from '../../api/client.ts';

interface SecureBootstrapScreenProps {
  token: string;
}

export const SecureBootstrapScreen: React.FC<SecureBootstrapScreenProps> = ({ token }) => {
  const [checking, setChecking] = useState(true);
  const [isValid, setIsValid] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  // Form fields (Étape 1 & 2)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // MFA Setup (Étape 3 & 4)
  const [mfaSecret, setMfaSecret] = useState('');
  const [otpAuthUri, setOtpAuthUri] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [totpCode, setTotpCode] = useState('');

  // Confirmation (Étape 5)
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
        const res = await apiRequest<{ valid: boolean; expiresAt?: string; authorizedEmail?: string }>(
          `/platform-bootstrap/verify/${encodeURIComponent(token)}`
        );
        if (isMounted) {
          if (res.valid) {
            setIsValid(true);
            setExpiresAt(res.expiresAt || null);
            if (res.authorizedEmail) {
              setEmail(res.authorizedEmail);
            }

            // Fetch cryptographically secure server-generated Base32 TOTP secret (Directive 14)
            try {
              const mfaRes = await apiRequest<{ secret: string; otpAuthUri: string }>(
                `/platform-bootstrap/mfa-setup/${encodeURIComponent(token)}`
              );
              if (isMounted && mfaRes?.secret) {
                setMfaSecret(mfaRes.secret);
                setOtpAuthUri(mfaRes.otpAuthUri || '');
                if (mfaRes.otpAuthUri) {
                  QRCode.toDataURL(mfaRes.otpAuthUri, { width: 180, margin: 1 })
                    .then((url) => {
                      if (isMounted) setQrCodeDataUrl(url);
                    })
                    .catch((err) => console.warn('QR Code generation error:', err));
                }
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

    // Étape 1 validation
    if (!fullName.trim() || fullName.trim().length < 3) {
      setErrorMessage('Étape 1 : Le nom complet est obligatoire (minimum 3 caractères).');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Étape 1 : Une adresse email valide est obligatoire.');
      return;
    }

    // Étape 2 validation
    if (password.length < 10) {
      setErrorMessage('Étape 2 : Le mot de passe doit comporter au moins 10 caractères.');
      return;
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      setErrorMessage('Étape 2 : Le mot de passe doit comporter au moins une majuscule, une minuscule, un chiffre et un caractère spécial.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Étape 2 : Les deux mots de passe ne correspondent pas.');
      return;
    }

    // Étape 4 & 5 validation
    if (totpCode.trim().length !== 6) {
      setErrorMessage('Étape 4 : Veuillez saisir le code TOTP à 6 chiffres généré par votre application.');
      return;
    }
    if (!mfaConfirmed) {
      setErrorMessage('Étape 5 : Veuillez confirmer la configuration de la sécurité MFA avant de finaliser.');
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
          totpCode: totpCode.trim(),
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

  // Token invalid or expired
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
              href="/login"
              className="inline-flex items-center justify-center gap-2 w-full px-5 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-semibold hover:bg-[#0B3D2E]/90 transition-colors"
            >
              Retourner à la connexion
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Success state: Bootstrap completed and closed permanently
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
              Connectez-vous maintenant via l’espace sécurisé <strong>Platform Admin</strong> avec vos identifiants et votre code TOTP.
            </p>
          </div>

          <div className="pt-3">
            <button
              onClick={() => {
                window.location.href = '/platform-admin';
              }}
              className="inline-flex items-center justify-center gap-2 w-full px-5 py-3 rounded-xl bg-[#0B3D2E] text-white text-xs font-semibold hover:bg-[#0B3D2E]/90 transition-colors shadow-xs"
            >
              <span>Accéder à l’espace Platform Admin</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5-step form view (Directive 14)
  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-center items-center p-4 sm:p-6 selection:bg-[#18A66A]/20">
      <div className="max-w-xl w-full bg-white border border-[#E8ECEA] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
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
              Initialisation Platform Admin
            </h1>
            <p className="text-xs text-[#69736D] pt-0.5">
              Configuration obligatoire en 5 étapes sécurisées
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Étape 1 : Email & Nom */}
          <div className="p-4 rounded-xl border border-[#E8ECEA] bg-[#F7F8F7]/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <span className="w-5 h-5 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center text-[10px]">1</span>
              <span>Étape 1 : Identification du Platform Admin</span>
            </div>

            <div className="space-y-3">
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
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#69736D]" />
                  Adresse Email autorisée *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="michelguiveng@gmail.com"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white"
                />
              </div>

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
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white"
                />
              </div>
            </div>
          </div>

          {/* Étape 2 : Mot de passe */}
          <div className="p-4 rounded-xl border border-[#E8ECEA] bg-[#F7F8F7]/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <span className="w-5 h-5 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center text-[10px]">2</span>
              <span>Étape 2 : Mot de passe fort</span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#69736D]" />
                    Mot de passe *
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
                  placeholder="Minimum 10 caractères (Maj, min, chiffre, symbole)"
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white"
                />
              </div>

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
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white"
                />
              </div>
            </div>
          </div>

          {/* Étape 3 : QR MFA */}
          <div className="p-4 rounded-xl border border-[#E8ECEA] bg-[#F7F8F7]/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <span className="w-5 h-5 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center text-[10px]">3</span>
              <QrIcon className="w-4 h-4 text-[#18A66A]" />
              <span>Étape 3 : Scanner le QR Code MFA</span>
            </div>

            <p className="text-[11px] text-[#69736D]">
              Scannez ce QR Code avec votre application d’authentification (Google Authenticator, Microsoft Authenticator) :
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-4 bg-white p-3 rounded-xl border border-[#E8ECEA]">
              {qrCodeDataUrl ? (
                <img
                  src={qrCodeDataUrl}
                  alt="QR Code MFA"
                  className="w-36 h-36 border border-[#E8ECEA] rounded-lg shadow-2xs"
                />
              ) : (
                <div className="w-36 h-36 bg-[#F7F8F7] flex items-center justify-center text-xs text-[#69736D] rounded-lg border border-[#E8ECEA] animate-pulse">
                  Génération QR...
                </div>
              )}

              <div className="space-y-1.5 text-left flex-1">
                <span className="text-[10px] font-bold text-[#69736D] uppercase tracking-wide">
                  Clé secrète de secours :
                </span>
                <div className="p-2 rounded bg-[#F7F8F7] font-mono text-[11px] select-all font-bold text-[#0B3D2E] break-all border border-[#E8ECEA]">
                  {mfaSecret || 'Chargement...'}
                </div>
                <p className="text-[10px] text-[#69736D]">
                  Si votre caméra ne fonctionne pas, entrez manuellement cette clé dans votre application.
                </p>
              </div>
            </div>
          </div>

          {/* Étape 4 : Code TOTP */}
          <div className="p-4 rounded-xl border border-[#E8ECEA] bg-[#F7F8F7]/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <span className="w-5 h-5 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center text-[10px]">4</span>
              <KeyRound className="w-4 h-4 text-[#18A66A]" />
              <span>Étape 4 : Vérification du code TOTP</span>
            </div>

            <p className="text-[11px] text-[#69736D]">
              Saisissez le code à 6 chiffres affiché sur votre application pour valider la synchronisation :
            </p>

            <input
              type="text"
              required
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              className="w-full px-4 py-3 text-base font-mono text-center tracking-[0.3em] font-bold rounded-xl border border-[#E8ECEA] focus:outline-none focus:border-[#0B3D2E] focus:ring-1 focus:ring-[#0B3D2E] bg-white text-[#0B3D2E]"
            />
          </div>

          {/* Étape 5 : Confirmation */}
          <div className="p-4 rounded-xl border border-[#E8ECEA] bg-[#F7F8F7]/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <span className="w-5 h-5 rounded-full bg-[#0B3D2E] text-white flex items-center justify-center text-[10px]">5</span>
              <span>Étape 5 : Confirmation et activation</span>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#0A0A0A] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={mfaConfirmed}
                onChange={(e) => setMfaConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-[#E8ECEA] text-[#0B3D2E] focus:ring-[#0B3D2E]"
              />
              <span className="text-[11px] text-[#69736D] leading-tight">
                Je confirme avoir scanné le QR Code et sauvegardé la clé secrète. Je comprends que ce token d’initialisation sera <strong>définitivement détruit</strong> après validation.
              </span>
            </label>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#0B3D2E] hover:bg-[#0B3D2E]/90 text-white font-bold text-xs transition-colors disabled:opacity-50 shadow-xs"
            >
              {submitting ? (
                <span>Vérification et création en cours...</span>
              ) : (
                <>
                  <span>Vérifier TOTP et Activer le Platform Admin</span>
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
