import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

type Profile = {
  fullName: string;
  email: string;
  phone: string;
  bio: string;
  birthDate: string;
  gender: string;
  address: string;
  city: string;
  country: string;
  emergencyContact: string;
  institutionalId: string;
};

const emptyProfile: Profile = {
  fullName: '', email: '', phone: '', bio: '', birthDate: '', gender: '', address: '', city: '', country: '', emergencyContact: '', institutionalId: '',
};

export const ProfileSettings: React.FC = () => {
  const { refreshUser } = useAuth();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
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
          fullName: user.fullName || '', email: user.email || '', phone: user.phone || '',
          bio: user.bio || '', birthDate: user.birthDate || '', gender: user.gender || '',
          address: user.address || '', city: user.city || '', country: user.country || '',
          emergencyContact: user.emergencyContact || '', institutionalId: user.institutionalId || '',
        });
      })
      .catch((err) => active && setError(err.message || 'Impossible de charger le profil.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const update = (key: keyof Profile, value: string) => {
    setProfile((current) => ({ ...current, [key]: value }));
    setMessage('');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profile.fullName, phone: profile.phone, bio: profile.bio,
          birthDate: profile.birthDate || null, gender: profile.gender || null, address: profile.address,
          city: profile.city, country: profile.country, emergencyContact: profile.emergencyContact,
        }),
      });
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
    <section className="n10-screen mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0B3D2E]">Mon compte</p>
        <h1 className="mt-1 text-2xl font-bold text-[#14251C]">Profil personnel</h1>
        <p className="mt-2 text-sm text-[#69736D]">Gérez les informations personnelles associées à votre compte.</p>
      </header>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {message && <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</div>}
      <form onSubmit={save} className="space-y-5 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-6">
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
          <label className="text-sm font-medium text-[#26352E]">Ville
            <input maxLength={120} value={profile.city} onChange={(e) => update('city', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
          </label>
          <label className="text-sm font-medium text-[#26352E]">Pays
            <input maxLength={120} value={profile.country} onChange={(e) => update('country', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
          </label>
          <label className="text-sm font-medium text-[#26352E] sm:col-span-2">Contact d’urgence
            <input type="tel" maxLength={40} value={profile.emergencyContact} onChange={(e) => update('emergencyContact', e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E2DC] px-3 text-sm" />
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
