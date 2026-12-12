import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { X, Camera, UserRound, Save, Lock, CalendarDays } from 'lucide-react';

type Profile = {
  fullName: string;
  email: string;
  phone: string;
  bio: string;
  dateOfBirth: string;
  gender: string;
  address: string;
  avatarUrl: string;
  institutionalId: string;
};

const emptyProfile: Profile = {
  fullName: '', email: '', phone: '', bio: '', dateOfBirth: '', gender: '', address: '', avatarUrl: '', institutionalId: '',
};

export const ProfileSettings: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { refreshUser } = useAuth();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [avatarDataUrl, setAvatarDataUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<{ user: any }>('/auth/me')
      .then(({ user }) => {
        if (!active) return;
        setProfile({
          fullName: user?.fullName || user?.name || '',
          email: user?.email || '',
          phone: user?.phone || user?.telephone || '',
          bio: user?.bio || '',
          dateOfBirth: user?.dateOfBirth || '',
          gender: user?.gender || '',
          address: user?.address || '',
          avatarUrl: user?.avatarUrl || '',
          institutionalId: user?.institutionalId || '',
        });
      })
      .catch((e) => active && setError(e.message || 'Impossible de charger le profil.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const handlePhoto = (file?: File) => {
    setError('');
    setMessage('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choisissez une image JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('La photo ne doit pas dépasser 2 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAvatarDataUrl(String(reader.result || ''));
    reader.onerror = () => setError('Impossible de lire cette image.');
    reader.readAsDataURL(file);
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profile.fullName,
          phone: profile.phone,
          bio: profile.bio,
          dateOfBirth: profile.dateOfBirth || null,
          gender: profile.gender || null,
          address: profile.address,
          ...(avatarDataUrl ? { avatarDataUrl } : {}),
        }),
      });
      setAvatarDataUrl('');
      await refreshUser();
      setMessage('Votre profil a été mis à jour.');
    } catch (e: any) {
      setError(e.message || 'La mise à jour du profil a échoué.');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setMessage('');
    if (newPassword.length < 8) return setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
    if (newPassword !== confirmPassword) return setError('Les deux nouveaux mots de passe ne correspondent pas.');
    setPasswordSaving(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setMessage('Mot de passe modifié. Les autres sessions ont été déconnectées.');
    } catch (e: any) {
      setError(e.message || 'Impossible de modifier le mot de passe.');
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Mon profil">
      <section className="bg-white w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl">
        <header className="sticky top-0 z-10 bg-white border-b border-[#E8ECEA] px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#102D24]">Mon profil</h2>
            <p className="text-xs text-[#69736D]">Informations personnelles et sécurité du compte</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-[#F2F5F3]" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </header>

        {loading ? <div className="p-8 text-sm text-[#69736D]">Chargement du profil…</div> : (
          <div className="p-5 space-y-7">
            {error && <div role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-800 p-3 text-sm">{error}</div>}
            {message && <div role="status" className="rounded-lg bg-green-50 border border-green-200 text-green-800 p-3 text-sm">{message}</div>}

            <form onSubmit={saveProfile} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-full bg-[#E8F1EC] overflow-hidden flex items-center justify-center shrink-0">
                  {(avatarDataUrl || profile.avatarUrl) ? <img src={avatarDataUrl || '/api/auth/avatar'} alt="Photo de profil" className="w-full h-full object-cover" /> : <UserRound className="w-9 h-9 text-[#0B3D2E]" />}
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-[#D8E2DC] rounded-lg text-sm font-semibold text-[#0B3D2E] cursor-pointer hover:bg-[#F5F8F6]">
                  <Camera className="w-4 h-4" /> Modifier la photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => handlePhoto(e.target.files?.[0])} />
                </label>
                <span className="text-xs text-[#69736D]">JPG, PNG ou WEBP · 2 Mo maximum</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-sm font-medium text-[#26352E]">Nom complet
                  <input required minLength={2} maxLength={120} value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm" />
                </label>
                <label className="block text-sm font-medium text-[#26352E]">Date de naissance
                  <span className="relative block mt-1"><CalendarDays className="absolute left-3 top-3 w-4 h-4 text-[#69736D]" /><input type="date" value={profile.dateOfBirth} onChange={(e) => setProfile({ ...profile, dateOfBirth: e.target.value })} className="w-full rounded-lg border border-[#D8E2DC] pl-9 pr-3 py-2.5 text-sm" /></span>
                </label>
                <label className="block text-sm font-medium text-[#26352E]">Téléphone
                  <input type="tel" maxLength={30} value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm" />
                </label>
                <label className="block text-sm font-medium text-[#26352E]">Genre
                  <select value={profile.gender} onChange={(e) => setProfile({ ...profile, gender: e.target.value })} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm">
                    <option value="">Non renseigné</option><option value="F">Féminin</option><option value="M">Masculin</option><option value="OTHER">Autre</option><option value="PREFER_NOT_TO_SAY">Préfère ne pas répondre</option>
                  </select>
                </label>
                <label className="block text-sm font-medium text-[#26352E] sm:col-span-2">Adresse
                  <input maxLength={240} value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm" />
                </label>
                <label className="block text-sm font-medium text-[#26352E]">Adresse e-mail
                  <input type="email" value={profile.email} readOnly className="mt-1 w-full rounded-lg border border-[#D8E2DC] bg-[#F5F6F5] px-3 py-2.5 text-sm text-[#69736D]" />
                  <span className="mt-1 block text-[11px] text-[#69736D]">La modification de l’e-mail nécessitera une vérification de la nouvelle adresse.</span>
                </label>
                <label className="block text-sm font-medium text-[#26352E] sm:col-span-2">Présentation
                  <textarea maxLength={300} rows={3} value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm resize-y" />
                </label>
              </div>
              {profile.institutionalId && <p className="text-xs text-[#69736D]">Identifiant institutionnel : <strong>{profile.institutionalId}</strong> (non modifiable ici).</p>}
              <div className="flex justify-end">
                <button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-[#0B3D2E] text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"><Save className="w-4 h-4" />{saving ? 'Enregistrement…' : 'Enregistrer le profil'}</button>
              </div>
            </form>

            <div className="border-t border-[#E8ECEA] pt-6">
              <div className="flex items-center gap-2 mb-4"><Lock className="w-4 h-4 text-[#0B3D2E]" /><h3 className="font-bold text-[#102D24]">Sécurité du compte</h3></div>
              <form onSubmit={changePassword} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="text-sm font-medium text-[#26352E] sm:col-span-2">Mot de passe actuel
                  <input type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm" />
                </label>
                <label className="text-sm font-medium text-[#26352E]">Nouveau mot de passe
                  <input type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm" />
                </label>
                <label className="text-sm font-medium text-[#26352E]">Confirmer le nouveau mot de passe
                  <input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8E2DC] px-3 py-2.5 text-sm" />
                </label>
                <div className="sm:col-span-2 flex justify-end">
                  <button disabled={passwordSaving} className="rounded-lg border border-[#0B3D2E] text-[#0B3D2E] px-4 py-2.5 text-sm font-semibold disabled:opacity-60">{passwordSaving ? 'Modification…' : 'Modifier le mot de passe'}</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default ProfileSettings;
