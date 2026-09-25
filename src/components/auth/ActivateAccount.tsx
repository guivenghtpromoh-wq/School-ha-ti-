import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { ShieldCheck, KeyRound, CheckCircle, AlertCircle, ArrowLeft } from 'lucide-react';

export const ActivateAccount: React.FC<{ onBackToLogin?: () => void }> = ({ onBackToLogin }) => {
  const { activate } = useAuth();

  // Read code from URL search param if present
  const getInitialCode = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('code') || '';
    } catch {
      return '';
    }
  };

  const [code, setCode] = useState(getInitialCode);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Le mot de passe doit comporter au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setLoading(true);
    try {
      await activate({
        code: code.trim().toUpperCase(),
        password,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      setSuccess(true);
    } catch (err: any) {
      setError(err.message || 'Échec de l’activation. Veuillez vérifier le code fourni.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col justify-between p-4 md:p-8">
      <header className="max-w-md w-full mx-auto flex items-center justify-between py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-lg tracking-wider shadow-sm">
            SH
          </div>
          <div>
            <span className="font-semibold text-lg text-[#0A0A0A] tracking-tight block">SCHOOL HAÏT</span>
            <span className="text-xs text-[#69736D] tracking-wide block">Activation sécurisée de compte</span>
          </div>
        </div>
      </header>

      <main className="max-w-md w-full mx-auto my-auto bg-white rounded-xl border border-[#E8ECEA] p-6 md:p-8 shadow-sm space-y-5">
        <div className="space-y-1">
          <h1 className="text-lg font-bold text-[#0A0A0A] flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#0B3D2E]" />
            <span>Activation de votre compte</span>
          </h1>
          <p className="text-xs text-[#69736D]">
            Saisissez le code d'activation fourni par l'administration ou la plateforme et définissez votre mot de passe personnel.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0A0A0A]">Compte activé avec succès !</h3>
              <p className="text-xs text-[#69736D]">
                Votre mot de passe a été configuré et votre session est initialisée.
              </p>
            </div>
            <button
              onClick={() => {
                window.location.href = '/';
              }}
              className="px-6 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-xs font-semibold transition cursor-pointer"
            >
              Accéder à mon espace
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                Code d'activation unique *
              </label>
              <input
                type="text"
                required
                placeholder="ex: DIR-XXXX-XXX ou ACT-XXXX-XXX"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] font-mono font-medium text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A] uppercase"
              />
              <span className="text-[10px] text-[#69736D] mt-0.5 block">
                Ce code est strictement à usage unique.
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Nouveau mot de passe *
                </label>
                <input
                  type="password"
                  required
                  placeholder="Min. 8 caractères"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Confirmer le mot de passe *
                </label>
                <input
                  type="password"
                  required
                  placeholder="Répétez le mot de passe"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Email de contact (optionnel)
                </label>
                <input
                  type="email"
                  placeholder="votre.email@domaine.ht"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Téléphone (optionnel)
                </label>
                <input
                  type="text"
                  placeholder="+509 ..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#E8ECEA] text-xs text-[#0A0A0A] focus:outline-none focus:border-[#18A66A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <span>Activation en cours...</span>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Activer mon compte et me connecter</span>
                </>
              )}
            </button>

            {onBackToLogin && (
              <button
                type="button"
                onClick={onBackToLogin}
                className="w-full text-center text-xs text-[#69736D] hover:text-[#0B3D2E] transition flex items-center justify-center gap-1.5 pt-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Retour à la page de connexion</span>
              </button>
            )}
          </form>
        )}
      </main>

      <footer className="max-w-md w-full mx-auto text-center py-4 text-[11px] text-[#69736D]">
        SCHOOL HAÏT &copy; {new Date().getFullYear()} — Système de Gestion Scolaire Sécurisé.
      </footer>
    </div>
  );
};
