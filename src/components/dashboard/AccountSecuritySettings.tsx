import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiFetch } from '../../api/client';
import { firebaseSignIn } from '../../firebaseAuth';
import { LockKeyhole, ShieldCheck } from 'lucide-react';

const AccountSecuritySettings: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.email) {
      showToast('Adresse e-mail du compte introuvable.', 'error');
      return;
    }
    if (newPassword.length < 8) {
      showToast('Le nouveau mot de passe doit comporter au moins 8 caractères.', 'error');
      return;
    }
    if (newPassword !== confirmation) {
      showToast('La confirmation ne correspond pas au nouveau mot de passe.', 'error');
      return;
    }
    if (currentPassword === newPassword) {
      showToast('Choisissez un mot de passe différent de l’ancien.', 'error');
      return;
    }

    setLoading(true);
    try {
      const firebaseSession = await firebaseSignIn(user.email, currentPassword);
      await apiFetch('/auth/change-password', {
        method: 'POST',
        headers: { Authorization: `Bearer ${firebaseSession.idToken}` },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await refreshUser();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      showToast('Mot de passe modifié. Les anciennes sessions ont été révoquées.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Impossible de modifier le mot de passe.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="max-w-2xl space-y-6">
      <header>
        <div className="flex items-center gap-2">
          <LockKeyhole className="h-5 w-5 text-[#047857]" />
          <h2 className="text-lg font-bold text-[#0F172A]">Sécurité du compte</h2>
        </div>
        <p className="mt-1 text-sm text-[#64748B]">
          Modifiez le mot de passe de votre compte Firebase. Une reconnexion récente est vérifiée avant l’opération.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-start gap-3 rounded-lg border border-[#DDE9E2] bg-[#F7FAF8] p-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#047857]" />
          <p className="text-xs leading-5 text-[#334155]">
            Après le changement, les autres sessions actives de ce compte sont invalidées.
          </p>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-[#0F172A]">Mot de passe actuel</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm outline-none focus:border-[#047857]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-[#0F172A]">Nouveau mot de passe</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm outline-none focus:border-[#047857]"
          />
          <span className="text-[11px] text-[#64748B]">Au moins 8 caractères.</span>
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-[#0F172A]">Confirmer le nouveau mot de passe</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm outline-none focus:border-[#047857]"
          />
        </label>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-[#047857] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#14533F] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? 'Modification en cours…' : 'Modifier le mot de passe'}
        </button>
      </form>
    </section>
  );
};

export default AccountSecuritySettings;
