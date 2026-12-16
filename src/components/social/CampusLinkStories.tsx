import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

type Story = { id: string; authorId: string; authorName: string; mediaType: 'PHOTO' | 'VIDEO'; caption: string; mediaUrl: string; createdAt: string; expiresAt: string; };

export const CampusLinkStories: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [stories, setStories] = useState<Story[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [active, setActive] = useState<Story | null>(null);
  const loadStories = async () => {
    setLoading(true);
    try { const result = await apiFetch<{items: Story[]}>('/social/stories'); setStories(Array.isArray(result.items) ? result.items : []); }
    catch (error: any) { showToast(error?.message || 'Impossible de charger les Stories.', 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void loadStories(); }, []);
  const publishStory = async (event: React.FormEvent) => {
    event.preventDefault(); if (!file || uploading) return;
    const video = file.type.startsWith('video/');
    if (!['image/jpeg','image/png','image/webp','video/mp4','video/webm'].includes(file.type)) { showToast('Formats acceptés : JPG, PNG, WebP, MP4 ou WebM.', 'error'); return; }
    if (file.size > (video ? 100 : 10) * 1024 * 1024) { showToast(video ? 'La vidéo ne peut pas dépasser 100 Mo.' : 'La photo ne peut pas dépasser 10 Mo.', 'error'); return; }
    setUploading(true);
    try {
      await apiFetch('/social/stories', { method: 'POST', headers: {'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name), 'X-Story-Caption': encodeURIComponent(caption.trim())}, body: file });
      setFile(null); setCaption(''); await loadStories(); showToast('Story publiée. Elle expire automatiquement après 24 heures.', 'success');
    } catch (error: any) { showToast(error?.message || 'La Story n’a pas pu être publiée.', 'error'); }
    finally { setUploading(false); }
  };
  const removeStory = async (story: Story) => {
    try { await apiFetch('/social/stories/' + encodeURIComponent(story.id), {method:'DELETE', body:JSON.stringify({})}); setStories(items => items.filter(item => item.id !== story.id)); setActive(null); showToast('Story supprimée.', 'success'); }
    catch (error: any) { showToast(error?.message || 'Impossible de supprimer cette Story.', 'error'); }
  };
  return <section className="space-y-5">
    <header className="border-b border-[#E4E7EC] pb-4"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#087F5B]">CampusLink · Stories</p><h2 className="mt-1 text-xl font-bold text-[#202522]">Moments de votre établissement</h2><p className="mt-1 text-sm leading-6 text-[#69766F]">Photos et vidéos visibles par les membres actifs de votre établissement pendant 24 heures.</p></header>
    <form onSubmit={publishStory} className="border border-[#E4E7EC] bg-white p-4 sm:p-5"><h3 className="text-sm font-bold text-[#202522]">Ajouter une Story</h3>
      <label className="mt-3 block text-xs font-semibold text-[#58645C]">Photo ou vidéo<input type="file" required accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={event => setFile(event.target.files?.[0] || null)} className="mt-2 block w-full text-xs"/></label>
      {file && <p className="mt-2 text-[11px] text-[#69766F]">{file.name} · {(file.size / (1024 * 1024)).toFixed(2)} Mo</p>}
      <label className="mt-3 block text-xs font-semibold text-[#58645C]">Légende (facultative)<textarea value={caption} onChange={event => setCaption(event.target.value)} maxLength={500} rows={2} className="mt-1 min-h-16 w-full border border-[#DDE2E8] p-3 text-sm" placeholder="Ajoutez un contexte à votre Story…"/></label>
      <div className="mt-3 flex items-center justify-between gap-3"><p className="text-[10px] text-[#69766F]">Photo : 10 Mo max. Vidéo : 100 Mo max.</p><button type="submit" disabled={!file || uploading} className="min-h-10 bg-[#066B4D] px-4 text-xs font-bold text-white disabled:opacity-50">{uploading ? 'Publication…' : 'Publier la Story'}</button></div>
    </form>
    <section className="space-y-3"><div className="flex items-center justify-between"><h3 className="text-sm font-bold text-[#202522]">Stories récentes</h3><button type="button" onClick={() => void loadStories()} disabled={loading} className="min-h-9 border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D] disabled:opacity-50">{loading ? 'Actualisation…' : 'Actualiser'}</button></div>
      {loading ? <p className="py-8 text-center text-xs text-[#69766F]">Chargement des Stories…</p> : stories.length === 0 ? <p className="border border-dashed border-[#D7E6DB] px-4 py-10 text-center text-xs text-[#69766F]">Aucune Story active pour le moment.</p> :
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{stories.map(story => <button key={story.id} type="button" onClick={() => setActive(story)} className="overflow-hidden border border-[#E1E8E2] bg-white text-left"><div className="relative aspect-[3/4] bg-[#111]">{story.mediaType === 'VIDEO' ? <video src={story.mediaUrl} muted playsInline preload="metadata" className="h-full w-full object-cover"/> : <img src={story.mediaUrl} alt="" loading="lazy" className="h-full w-full object-cover"/>}<span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-8 text-xs font-semibold text-white">{story.authorName}</span></div><p className="truncate px-3 py-2 text-[10px] text-[#69766F]">{new Date(story.createdAt).toLocaleString('fr-FR')}</p></button>)}</div>}</section>
    {active && <div role="dialog" aria-modal="true" aria-label={'Story de ' + active.authorName} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 p-3" onClick={() => setActive(null)}><div className="relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden bg-[#111]" onClick={event => event.stopPropagation()}><div className="flex items-center justify-between gap-3 p-3 text-white"><div><p className="text-sm font-semibold">{active.authorName}</p><p className="text-[10px] text-white/65">Expire le {new Date(active.expiresAt).toLocaleString('fr-FR')}</p></div><button type="button" onClick={() => setActive(null)} aria-label="Fermer la Story" className="min-h-9 px-3 text-sm text-white">Fermer</button></div>{active.mediaType === 'VIDEO' ? <video src={active.mediaUrl} controls autoPlay playsInline className="max-h-[70vh] w-full object-contain"/> : <img src={active.mediaUrl} alt={active.caption || 'Story de ' + active.authorName} className="max-h-[70vh] w-full object-contain"/>}{active.caption && <p className="p-4 text-sm leading-6 text-white">{active.caption}</p>}{active.authorId === user?.id && <div className="p-3"><button type="button" onClick={() => void removeStory(active)} className="min-h-9 border border-white/40 px-3 text-xs font-semibold text-white">Supprimer ma Story</button></div>}</div></div>}
  </section>;
};