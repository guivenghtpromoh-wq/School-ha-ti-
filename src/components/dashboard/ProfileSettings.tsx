import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

type Profile = {
  id: string; fullName: string; email: string; phone?: string; birthDate?: string;
  gender?: string; address?: string; city?: string; country?: string;
  emergencyContact?: string; avatarUrl?: string; bio?: string;
  institutionalId?: string; role?: string;
};

const field = 'mt-1 min-h-12 w-full rounded-xl border border-[#DCE4DF] bg-white px-3.5 py-3 text-base text-[#17211C] outline-none focus:border-[#087A60] focus:ring-2 focus:ring-[#087A60]/10';
const label = 'block text-sm font-medium text-[#35483E]';

export default function ProfileSettings() {
  const { refreshUser } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [avatarData, setAvatarData] = useState('');

  useEffect(() => {
    apiFetch<{profile: Profile}>('/auth/profile').then(r => setProfile(r.profile)).catch(e => setError(e.message));
  }, []);

  const update = (key: keyof Profile, value: string) => setProfile(p => p ? {...p, [key]: value} : p);

  const choosePhoto = (file?: File) => {
    setError(''); setMessage('');
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)) { setError('Formats acceptés : PNG, JPG ou WEBP.'); return; }
    if (file.size > 1_500_000) { setError('La photo doit faire 1,5 Mo maximum.'); return; }
    const reader = new FileReader();
    reader.onload = () => setAvatarData(String(reader.result || ''));
    reader.onerror = () => setError('Impossible de lire cette image.');
    reader.readAsDataURL(file);
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault(); if (!profile) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await apiFetch<{profile: Profile}>('/auth/profile', {method:'PUT', body: JSON.stringify({
        fullName: profile.fullName, phone: profile.phone || '', birthDate: profile.birthDate || '',
        gender: profile.gender || '', address: profile.address || '', city: profile.city || '',
        country: profile.country || '', emergencyContact: profile.emergencyContact || '',
        bio: profile.bio || '', avatarData: avatarData || undefined,
      })});
      setProfile(result.profile); setAvatarData(''); await refreshUser();
      setMessage('Votre profil a été mis à jour.');
    } catch (e:any) { setError(e.message || 'La mise à jour a échoué.'); }
    finally { setBusy(false); }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await apiFetch('/auth/change-password', {method:'POST', body: JSON.stringify({currentPassword,newPassword})});
      setCurrentPassword(''); setNewPassword('');
      setMessage('Mot de passe modifié. Vos autres sessions ont été fermées.');
    } catch (e:any) { setError(e.message || 'Le changement de mot de passe a échoué.'); }
    finally { setBusy(false); }
  };

  if (!profile) return <div className="rounded-lg border border-[#E3E9E5] bg-white p-6 text-sm text-[#66736B]">{error || 'Chargement du profil...'}</div>;

  return <div className="mx-auto w-full max-w-4xl space-y-4 pb-2 sm:space-y-6">
    <div><p className="text-xs font-semibold tracking-widest text-[#718078]">MON COMPTE</p><h1 className="mt-1 text-2xl font-semibold text-[#173D31]">Mon profil</h1><p className="mt-1 text-sm text-[#718078]">Consultez et mettez à jour vos informations personnelles.</p></div>
    {message && <div role="status" className="rounded-md border border-[#B8DFCE] bg-[#F0FAF5] px-4 py-3 text-sm text-[#176345]">{message}</div>}
    {error && <div role="alert" className="rounded-md border border-[#EBC5C5] bg-[#FFF4F3] px-4 py-3 text-sm text-[#9B2525]">{error}</div>}
    <form onSubmit={saveProfile} className="rounded-2xl border border-[#E3E9E5] bg-white p-4 sm:p-7">
      <h2 className="text-lg font-semibold text-[#173D31]">Informations personnelles</h2>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#E8F1EC] text-xl font-semibold text-[#17634F]">
          {(avatarData || profile.avatarUrl) ? <img src={avatarData || profile.avatarUrl} alt="Photo de profil" className="h-full w-full object-cover"/> : profile.fullName.slice(0,2).toUpperCase()}
        </div>
        <div><label className="text-sm font-medium text-[#35483E]">Photo de profil</label><input className="mt-2 block max-w-full text-sm" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>choosePhoto(e.target.files?.[0])}/><p className="mt-1 text-xs text-[#7A8780]">PNG, JPG ou WEBP · 1,5 Mo maximum</p></div>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className={label}>Nom complet<input className={field} required maxLength={120} value={profile.fullName || ''} onChange={e=>update('fullName',e.target.value)}/></label>
        <label className={label}>Date de naissance<input className={field} type="date" value={profile.birthDate || ''} onChange={e=>update('birthDate',e.target.value)}/></label>
        <label className={label}>Téléphone<input className={field} type="tel" value={profile.phone || ''} onChange={e=>update('phone',e.target.value)}/></label>
        <label className={label}>Genre<select className={field} value={profile.gender || ''} onChange={e=>update('gender',e.target.value)}><option value="">Non renseigné</option><option value="M">Masculin</option><option value="F">Féminin</option><option value="OTHER">Autre</option><option value="PREFER_NOT_TO_SAY">Préfère ne pas répondre</option></select></label>
        <label className={label}>Adresse<input className={field} value={profile.address || ''} onChange={e=>update('address',e.target.value)}/></label>
        <label className={label}>Ville<input className={field} value={profile.city || ''} onChange={e=>update('city',e.target.value)}/></label>
        <label className={label}>Pays<input className={field} value={profile.country || ''} onChange={e=>update('country',e.target.value)}/></label>
        <label className={label}>Contact d’urgence<input className={field} type="tel" value={profile.emergencyContact || ''} onChange={e=>update('emergencyContact',e.target.value)}/></label>
        <label className={label+' sm:col-span-2'}>Présentation personnelle<textarea className={field} rows={3} maxLength={500} value={profile.bio || ''} onChange={e=>update('bio',e.target.value)}/></label>
        <label className={label}>Adresse e-mail<input className={field+' bg-[#F4F6F5]'} readOnly value={profile.email}/><span className="mt-1 block text-xs font-normal text-[#7A8780]">La modification de l’e-mail nécessitera une vérification de sécurité.</span></label>
        <label className={label}>Identifiant institutionnel<input className={field+' bg-[#F4F6F5]'} readOnly value={profile.institutionalId || '—'}/></label>
      </div>
      <div className="mt-6 flex justify-stretch sm:justify-end"><button disabled={busy} className="mobile-action w-full bg-[#00A85F] text-[#062016] disabled:opacity-60 sm:w-auto">{busy ? 'Enregistrement...' : 'Enregistrer les modifications'}</button></div>
    </form>
    <form onSubmit={changePassword} className="rounded-lg border border-[#E3E9E5] bg-white p-5 sm:p-7">
      <h2 className="text-lg font-semibold text-[#173D31]">Sécurité du compte</h2><p className="mt-1 text-sm text-[#718078]">Pour changer votre mot de passe, confirmez d’abord le mot de passe actuel.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className={label}>Mot de passe actuel<input className={field} type="password" autoComplete="current-password" required value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label>
        <label className={label}>Nouveau mot de passe<input className={field} type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label>
      </div>
      <div className="mt-6 flex justify-end"><button disabled={busy} className="mobile-action w-full border border-[#087C4B] text-[#087C4B] disabled:opacity-60 sm:w-auto">Modifier le mot de passe</button></div>
    </form>
  </div>;
}
