import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { KeyRound, Lock, ArrowLeft, ArrowRight } from '../icons/SchoolIcons';
import { useNavigate } from 'react-router-dom';

interface ActivateAccountProps {
  onBackToLogin?: () => void;
}

export const ActivateAccount: React.FC<ActivateAccountProps> = ({ onBackToLogin }) => {
  const { activate } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [telephone, setTelephone] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      showToast('Les mots de passe ne correspondent pas.', 'error');
      return;
    }
    if (password.length < 8) {
      showToast('Le mot de passe doit comporter au moins 8 caractères.', 'error');
      return;
    }

    setLoading(true);
    try {
      await activate({
        code: code.trim().toUpperCase(),
        identifier: identifier.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: telephone.trim() || undefined,
      });
      showToast('Compte activé avec succès !', 'success');
      navigate('/');
    } catch (err: any) {
      showToast(err.message || 'Code d’activation invalide ou expiré.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    if (onBackToLogin) onBackToLogin();
    else navigate('/auth/personnel');
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#E8ECEA] p-8 max-w-md w-full shadow-2xl space-y-6">
        <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
              <KeyRound className="w-5 h-5 text-[#18A66A]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0A0A0A]">Activer mon compte</h2>
              <p className="text-xs text-[#69736D]">Invitation reçue par la direction</p>
            </div>
          </div>
          <button
            onClick={handleBack}
            className="p-1.5 text-[#69736D] hover:text-[#0A0A0A] rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
              Code d’activation *
            </label>
            <input
              type="text"
              required
              maxLength={32}
              placeholder="ex: PERS-PROF-1A2B3C4D"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] font-mono uppercase text-sm tracking-widest text-center focus:border-[#18A66A] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
              Identifiant ou adresse e-mail *
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              placeholder="Matricule ou adresse e-mail"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-[#69736D]">Utilisez le matricule fourni par l’établissement ou l’adresse e-mail déjà associée à votre compte.</p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
              Adresse e-mail personnelle *
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="nom@exemple.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
            />
            <p className="mt-1 text-[10px] text-[#69736D]">Cette adresse sera vérifiée avant l’activation du compte.</p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
              Numéro de téléphone (optionnel)
            </label>
            <input
              type="text"
              placeholder="+509 ..."
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-[#E8ECEA]">
            <div>
              <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                Nouveau mot de passe *
              </label>
              <input
                type="password"
                required
                placeholder="Min. 8 caractères"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                Confirmation du mot de passe *
              </label>
              <input
                type="password"
                required
                placeholder="Confirmez le mot de passe"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8ECEA] text-xs focus:border-[#18A66A] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-md"
          >
            <span>{loading ? 'Activation en cours...' : 'Activer et me connecter'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

export default ActivateAccount;
