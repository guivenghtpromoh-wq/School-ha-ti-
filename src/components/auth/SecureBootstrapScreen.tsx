import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { firebaseSignUp, firebaseDeleteCurrentAccount, firebaseSendEmailVerification } from '../../firebaseAuth';
import { useToast } from '../../context/ToastContext';
import { ShieldCheck, Key, Lock, CheckCircle2, Copy, AlertTriangle, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface SecureBootstrapScreenProps {
  token: string;
}

export const SecureBootstrapScreen: React.FC<SecureBootstrapScreenProps> = ({ token }) => {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [adminEmail, setAdminEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [mfaData, setMfaData] = useState<{
    otpAuthUri: string;
    manualKey: string;
  } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [savedCodes, setSavedCodes] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    async function verifyToken() {
      try {
        const verification = await apiFetch<any>(`/platform-bootstrap/verify/${encodeURIComponent(token)}`);
        if (!verification?.valid) throw new Error('Lien d’initialisation invalide ou expiré.');
        const mfa = await apiFetch<any>(`/platform-bootstrap/mfa-setup/${encodeURIComponent(token)}`);
        setMfaData({
          otpAuthUri: mfa.otpAuthUri,
          manualKey: mfa.secret,
        });
        setTokenValid(true);
      } catch (err: any) {
        setError(err.message || 'Ce lien d’initialisation est invalide, expiré ou a déjà été utilisé.');
        setTokenValid(false);
      } finally {
        setLoading(false);
      }
    }
    verifyToken();
  }, [token]);

  const handleCopyCodes = async () => {
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      showToast('Codes de récupération copiés dans le presse-papiers.', 'info');
    } catch {
      showToast('Impossible de copier les codes sur cet appareil.', 'error');
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      showToast('Les mots de passe ne correspondent pas.', 'error');
      return;
    }
    if (password.length < 10) {
      showToast('Le mot de passe doit comporter au moins 10 caractères.', 'error');
      return;
    }
    if (!fullName.trim() || !adminEmail.trim()) {
      showToast('Le nom complet et l’adresse email sont obligatoires.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const firebaseAccount = await firebaseSignUp(adminEmail.trim(), password);
      await firebaseSendEmailVerification(firebaseAccount.idToken);
      let result: any;
      try {
        result = await apiFetch<any>(`/platform-bootstrap/submit/${encodeURIComponent(token)}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${firebaseAccount.idToken}` },
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: adminEmail.trim(),
            phone: phone.trim(),
            password,
            confirmPassword,
            totpCode: totpCode.trim(),
          }),
        });
      } catch (error) {
        try { await firebaseDeleteCurrentAccount(firebaseAccount.idToken); } catch { /* best-effort cleanup of an unlinked Firebase account */ }
        throw error;
      }
      setRecoveryCodes(Array.isArray(result.recoveryCodes) ? result.recoveryCodes : []);
      setSavedCodes(false);
      setCompleted(true);
      showToast('Compte Platform Admin créé. Sauvegardez les codes de récupération avant de continuer.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Code MFA ou mot de passe invalide.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-lg mx-auto animate-pulse">
            SH
          </div>
          <p className="text-xs font-semibold text-[#69736D]">Vérification du lien d’initialisation...</p>
        </div>
      </div>
    );
  }

  if (!tokenValid) {
    return (
      <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-red-200 p-8 max-w-md w-full text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold text-[#0A0A0A]">Lien de Bootstrap Invalide</h2>
          <p className="text-xs text-[#69736D] leading-relaxed">{error}</p>
          <button
            onClick={() => navigate('/auth/personnel')}
            className="px-5 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-semibold hover:bg-[#0B3D2E]/90 cursor-pointer"
          >
            Retour à la connexion
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-4 py-12">
      <div className="bg-white rounded-2xl border border-[#E8ECEA] p-8 max-w-xl w-full shadow-2xl space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-[#E8ECEA]">
          <div className="w-12 h-12 rounded-2xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
            <ShieldCheck className="w-7 h-7 text-[#18A66A]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0A0A0A]">Initialisation Platform Admin</h2>
            <p className="text-xs text-[#69736D]">SCHOOL HAÏT — Création unique du compte racine</p>
          </div>
        </div>

        {completed ? (
          <div className="py-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-[#18A66A]/20 text-[#18A66A] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-[#0A0A0A]">Initialisation terminée</h3>
            <p className="text-xs text-[#69736D]">Ces codes de récupération ne seront plus affichés après avoir quitté cette page. Conservez-les dans un endroit sûr.</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#F7F8F7] p-3 rounded-xl border border-[#E8ECEA] font-mono text-xs text-center">
              {recoveryCodes.map((code, index) => <span key={index} className="bg-white py-1.5 px-2 rounded-md border border-[#E8ECEA]">{code}</span>)}
            </div>
            <button type="button" onClick={handleCopyCodes} className="px-4 py-2 rounded-lg border text-xs font-semibold"><Copy className="inline w-3 h-3 mr-2"/>Copier les codes</button>
            <label className="flex items-center justify-center gap-2 text-xs">
              <input type="checkbox" checked={savedCodes} onChange={(e) => setSavedCodes(e.target.checked)} />
              J’ai sauvegardé les codes en lieu sûr.
            </label>
            <button type="button" disabled={!savedCodes || recoveryCodes.length === 0} onClick={() => navigate('/auth/personnel')} className="px-5 py-2.5 rounded-xl bg-[#0B3D2E] text-white text-xs font-semibold disabled:opacity-50">Continuer vers la connexion</button>
          </div>
        ) : (
          <form onSubmit={handleComplete} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom complet *</label>
                <input required minLength={3} value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Adresse email autorisée *</label>
                <input type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone (facultatif)</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs" />
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B3D2E] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" /> 1. Définir le mot de passe racine
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Mot de passe *</label>
                  <input
                    type="password"
                    required
                    placeholder="Min. 10 caractères"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Confirmation *</label>
                  <input
                    type="password"
                    required
                    placeholder="Répétez le mot de passe"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {mfaData && (
              <div className="space-y-3 pt-3 border-t border-[#E8ECEA]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B3D2E] flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5" /> 2. Configuration Authenticator (TOTP)
                </h4>
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-[#F7F8F7] border border-[#E8ECEA]">
                  <div className="space-y-2 text-xs">
                    <p className="text-[#69736D] leading-relaxed">
                      Ajoutez ce secret manuellement dans une application compatible TOTP, puis saisissez le code généré.
                    </p>
                    <div className="font-mono text-[11px] bg-white p-2 rounded-lg border border-[#E8ECEA] select-all break-all">
                      Clé secrète : {mfaData.manualKey}
                    </div>
                    <p className="text-[10px] text-[#69736D] break-all">URI TOTP : {mfaData.otpAuthUri}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                    Code de confirmation TOTP (6 chiffres) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    placeholder="ex: 123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] font-mono text-center tracking-widest text-sm focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {false && recoveryCodes.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-[#E8ECEA]">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B3D2E]">
                    3. Codes de récupération d'urgence (Usage unique)
                  </h4>
                  <button
                    type="button"
                    onClick={handleCopyCodes}
                    className="text-xs text-[#18A66A] hover:underline flex items-center gap-1 cursor-pointer font-semibold"
                  >
                    <Copy className="w-3 h-3" /> Copier
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#F7F8F7] p-3 rounded-xl border border-[#E8ECEA] font-mono text-xs text-center">
                  {recoveryCodes.map((c, i) => (
                    <span key={i} className="bg-white py-1.5 px-2 rounded-md border border-[#E8ECEA]">
                      {c}
                    </span>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={savedCodes}
                    onChange={(e) => setSavedCodes(e.target.checked)}
                    className="rounded border-[#E8ECEA] text-[#0B3D2E] focus:ring-[#18A66A]"
                  />
                  <span>J’ai sauvegardé mes codes de secours dans un endroit sécurisé.</span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
            >
              <span>{submitting ? 'Validation...' : 'Créer et sceller le compte Platform Admin'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default SecureBootstrapScreen;
