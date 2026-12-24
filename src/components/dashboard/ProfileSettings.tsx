import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

type Profile = {
  fullName: string;
  avatarUrl: string;
  email: string;
  phone: string;
  bio: string;
  birthDate: string;
  gender: string;
  address: string;
  institutionalId: string;
};

const emptyProfile: Profile = {
  fullName: '', avatarUrl: '', email: '', phone: '', bio: '', birthDate: '', gender: '', address: '', institutionalId: '',
};

export const ProfileSettings: React.FC = () => {
  const { refreshUser } = useAuth();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [avatarData, setAvatarData] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<{ user: Partial<Profile> }>('/auth/profile')
      .then(({ user }) => {
        if (!active) return;
        setProfile({
          fullName: user.fullName || '', avatarUrl: user.avatarUrl || '', email: user.email || '', phone: user.phone || '',
          bio: user.bio || '', birthDate: user.birthDate || '', gender: user.gender || '',
          address: user.address || '', institutionalId: user.institutionalId || '',
        });
      })
      .catch((err) => active && setError(err.message || 'Impossible de charger le profil.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setAvatarError('');
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setAvatarError('Formats acceptés : PNG, JPG ou WEBP.');
      event.target.value = '';
      return;
    }
    if (file.size > 1_500_000) {
      setAvatarError('La photo ne doit pas dépasser 1,5 Mo.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarData(reader.result);
    };
    reader.onerror = () => setAvatarError('Impossible de lire cette image.');
    reader.readAsDataURL(file);
  };

  const update = (key: keyof Profile, value: string) => {
    setProfile((current) => ({ ...current, [key]: value }));
    setMessage('');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await apiFetch<{ profile?: Partial<Profile>; user?: Partial<Profile> }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profile.fullName, phone: profile.phone, bio: profile.bio,
          birthDate: profile.birthDate || null, gender: profile.gender || null, address: profile.address,
          ...(avatarData ? { avatarData } : {}),
        }),
      });
      const savedProfile = result.profile || result.user;
      if (savedProfile?.avatarUrl) setProfile(current => ({ ...current, avatarUrl: savedProfile.avatarUrl || '' }));
      setAvatarData('');
      await refreshUser();
      setMessage('Votre profil a été mis à jour.');
    } catch (err: any) {
      setError(err.message || 'La mise à jour du profil a échoué.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <section className="mx-auto max-w-3xl p-6 text-sm text-[#69736D]">Chargement du profil…</section>;

  return (
    <section className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B3D2E]">Mon compte</p>
        <h1 className="mt-1 text-2xl font-bold text-[#14251C]">Profil personnel</h1>
        <p className="mt-2 text-sm text-[#69736D]">Gérez les informations personnelles associées à votre compte.</p>
      </header>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</div>}
      <form onSubmit={save} className="space-y-5 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-6">
        <section className="flex flex-col gap-4 border-b border-[#E8ECEA] pb-5 sm:flex-row sm:items-center">
          {avatarData || profile.avatarUrl ? <img src={avatarData || profile.avatarUrl} alt="Photo de profil" className="h-24 w-24 rounded-full border border-[#D8E2DC] bg-[#F1F4F1] object-cover" /> : <span aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-full border border-[#D8E2DC] bg-[#EAF0EB] text-2xl font-bold text-[#315C43]">{profile.fullName.split(/\\s+/).map(part => part[0]).slice(0,2).join('').toUpperCase()}</span>}
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-[#26352E]">Photo de profil</h2>
            <p className="mt-1 text-xs text-[#69736D]">Cette photo sera réutilisée dans les espaces scolaires où votre compte est visible.</p>
            <label className="mt-3 inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-[#D8E2DC] px-3 text-xs font-semibold text-[#26352E] hover:bg-[#F7F8F7]">
              Choisir une photo
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarChange} className="sr-only" />
            </label>
            <p className="mt-2 text-[11px] text-[#87928C]">PNG, JPG ou WEBP · 1,5 Mo maximum</p>
            {avatarError && <p role="alert" className="mt-2 text-xs text-red-700">{avatarError}</p>}
          </div>
        </section>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium text-[#26352E]">Nom complet
            <input required minLength={2} maxLength={120} value={profile.fullName} onChange={(e) => update('fullName', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
          </label>
          <label className="text-sm font-medium text-[#26352E]">Adresse e-mail
            <input type="email" readOnly value={profile.email} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] bg-[#F5F6F5] px-3 text-sm text-[#69736D]" />
          </label>
          <label className="text-sm font-medium text-[#26352E]">Téléphone
            <input type="tel" maxLength={30} value={profile.phone} onChange={(e) => update('phone', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
          </label>
          <label className="text-sm font-medium text-[#26352E]">Date de naissance
            <input type="date" value={profile.birthDate} onChange={(e) => update('birthDate', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
          </label>
          <label className="text-sm font-medium text-[#26352E]">Genre
            <select value={profile.gender} onChange={(e) => update('gender', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm">
              <option value="">Non renseigné</option><option value="F">Féminin</option><option value="M">Masculin</option><option value="OTHER">Autre</option><option value="PREFER_NOT_TO_SAY">Préfère ne pas répondre</option>
            </select>
          </label>
          <label className="text-sm font-medium text-[#26352E] sm:col-span-2">Adresse
            <input maxLength={240} value={profile.address} onChange={(e) => update('address', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
          </label>
          <label className="text-sm font-medium text-[#26352E] sm:col-span-2">Présentation
            <textarea rows={4} maxLength={300} value={profile.bio} onChange={(e) => update('bio', e.target.value)} className="mt-1.5 w-full rounded-lg border border-[#D8E2DC] px-3 py-2 text-sm" />
          </label>
        </div>
        {profile.institutionalId && <p className="text-xs text-[#69736D]">Identifiant institutionnel : <strong>{profile.institutionalId}</strong> · Non modifiable</p>}
        <div className="flex justify-end border-t border-[#E8ECEA] pt-4">
          <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#0B3D2E] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Enregistrement…' : 'Enregistrer les modifications'}</button>
        </div>
      </form>
    </section>
  );
};

export default ProfileSettings;
