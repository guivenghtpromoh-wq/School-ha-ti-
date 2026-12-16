import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type Story = {
  id: string; authorId: string; authorName: string; authorAvatar?: string;
  mediaType: 'PHOTO' | 'VIDEO'; caption: string; audience: 'CAMPUSLINK' | 'SCHOOL' | 'PRIVATE';
  createdAt: string; expiresAt: string; viewsCount: number; viewedByMe: boolean; isMine: boolean;
  reactionCounts?: { LIKE:number; LOVE:number; APPLAUD:number }; myReaction?: string|null; repliesCount?: number;
};

export default function CampusLinkStories() {
  const { showToast } = useToast();
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Story | null>(null);
  const [selectedQueue, setSelectedQueue] = useState<Story[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mediaUrl, setMediaUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<'CAMPUSLINK'|'SCHOOL'|'PRIVATE'>('CAMPUSLINK');
  const [file, setFile] = useState<File|null>(null);
  const [creating, setCreating] = useState(false);
  const [viewers, setViewers] = useState<any[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [replies, setReplies] = useState<any[]>([]);
  const [replyDraft, setReplyDraft] = useState('');
  const [replySending, setReplySending] = useState(false);

  const loadStories = async () => {
    try {
      const result = await apiFetch<{items: Story[]}>('/social/stories');
      setStories(Array.isArray(result.items) ? result.items : []);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les stories.', 'error');
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadStories(); }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, { author: Story; items: Story[] }>();
    for (const story of stories) {
      const current = map.get(story.authorId);
      if (current) current.items.push(story);
      else map.set(story.authorId, { author: story, items: [story] });
    }
    return [...map.values()].map(group => ({ ...group, items: [...group.items].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) }));
  }, [stories]);

  const openStory = async (story: Story, queue: Story[] = [story]) => {
    const index = Math.max(0, queue.findIndex(item => item.id === story.id));
    setSelectedQueue(queue); setSelectedIndex(index); setSelected(story); setMediaUrl('/api/social/stories/' + encodeURIComponent(story.id) + '/media');
    setShowViewers(false); setViewers([]);
    try { await apiFetch('/social/stories/' + encodeURIComponent(story.id) + '/views', { method: 'POST', body: JSON.stringify({}) }); }
    catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer la vue.', 'error'); }
    if (!story.isMine) setStories(previous => previous.map(item => item.id === story.id ? { ...item, viewedByMe: true } : item));
    else {
      try { const result = await apiFetch<{items:any[]}>('/social/stories/' + encodeURIComponent(story.id) + '/views'); setViewers(result.items || []); }
      catch { /* View count remains available even if viewer details cannot be loaded. */ }
    }
    try { const result = await apiFetch<{items:any[]}>('/social/stories/' + encodeURIComponent(story.id) + '/replies'); setReplies(result.items || []); }
    catch { setReplies([]); }
  };

  const moveStory = async (index: number) => {
    const next = selectedQueue[index];
    if (!next) { setSelected(null); setMediaUrl(''); setSelectedQueue([]); setSelectedIndex(0); return; }
    setSelectedIndex(index); setSelected(next);
    setMediaUrl('/api/social/stories/' + encodeURIComponent(next.id) + '/media');
    try { await apiFetch('/social/stories/' + encodeURIComponent(next.id) + '/views', { method: 'POST', body: JSON.stringify({}) }); }
    catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer la vue.', 'error'); }
    if (!next.isMine) setStories(previous => previous.map(item => item.id === next.id ? { ...item, viewedByMe: true } : item));
    else { try { const result = await apiFetch<{items:any[]}>('/social/stories/' + encodeURIComponent(next.id) + '/views'); setViewers(result.items || []); } catch { setViewers([]); } }
    try { const result = await apiFetch<{items:any[]}>('/social/stories/' + encodeURIComponent(next.id) + '/replies'); setReplies(result.items || []); }
    catch { setReplies([]); }
    setReplyDraft('');
    setShowViewers(false);
  };

  useEffect(() => {
    if (!selected || selected.mediaType !== 'PHOTO') return;
    const timer = window.setTimeout(() => { void moveStory(selectedIndex + 1); }, 5000);
    return () => window.clearTimeout(timer);
  }, [selected?.id, selectedIndex, selectedQueue]);

  const createStory = async () => {
    if (!file || creating) return;
    const photo = file.type.startsWith('image/');
    if (photo && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)) {
      showToast('Choisissez une image JPG, PNG ou WEBP de 8 Mo maximum.', 'error'); return;
    }
    if (!photo && (!['video/mp4','video/webm'].includes(file.type) || file.size > 100 * 1024 * 1024)) {
      showToast('Choisissez une vidéo MP4 ou WebM de 100 Mo maximum.', 'error'); return;
    }
    setCreating(true);
    try {
      let created: Story;
      if (photo) {
        created = await apiFetch<Story>('/social/stories/photo', {
          method: 'POST',
          headers: { 'Content-Type': file.type, 'X-Story-Caption': encodeURIComponent(caption.trim()), 'X-Story-Audience': audience },
          body: file,
        });
      } else {
        const uploaded = await apiFetch<{storageKey:string}>('/social/videos/upload', {
          method: 'POST',
          headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
          body: file,
        });
        created = await apiFetch<Story>('/social/stories', {
          method: 'POST',
          body: JSON.stringify({ mediaType: 'VIDEO', caption: caption.trim(), audience, storageKey: uploaded.storageKey }),
        });
      }
      setStories(previous => [...previous, created]);
      setFile(null); setCaption(''); setAudience('CAMPUSLINK');
      const picker = document.getElementById('campuslink-story-file') as HTMLInputElement|null;
      if (picker) picker.value = '';
      showToast('Story publiée. Elle expirera dans 24 heures.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de publier cette story.', 'error');
    } finally { setCreating(false); }
  };

  const reactToStory = async (reactionType: 'LIKE'|'LOVE'|'APPLAUD') => {
    if (!selected) return;
    try {
      if (selected.myReaction === reactionType) await apiFetch('/social/stories/' + encodeURIComponent(selected.id) + '/reactions/me', { method: 'DELETE', body: JSON.stringify({}) });
      else await apiFetch('/social/stories/' + encodeURIComponent(selected.id) + '/reactions', { method: 'POST', body: JSON.stringify({ reactionType }) });
      const nextReaction = selected.myReaction === reactionType ? null : reactionType;
      const counts = { LIKE: selected.reactionCounts?.LIKE || 0, LOVE: selected.reactionCounts?.LOVE || 0, APPLAUD: selected.reactionCounts?.APPLAUD || 0 };
      if (selected.myReaction && selected.myReaction in counts) counts[selected.myReaction as keyof typeof counts] = Math.max(0, counts[selected.myReaction as keyof typeof counts] - 1);
      if (nextReaction) counts[nextReaction] += 1;
      const updated = { ...selected, myReaction: nextReaction, reactionCounts: counts };
      setSelected(updated);
      setStories(previous => previous.map(item => item.id === selected.id ? updated : item));
    } catch (error: any) { showToast(error?.message || 'Réaction impossible.', 'error'); }
  };

  const sendStoryReply = async () => {
    if (!selected || selected.isMine || !replyDraft.trim() || replySending) return;
    setReplySending(true);
    try {
      const reply = await apiFetch<any>('/social/stories/' + encodeURIComponent(selected.id) + '/replies', { method: 'POST', body: JSON.stringify({ content: replyDraft.trim() }) });
      setReplies(previous => [...previous, reply]); setReplyDraft('');
      setSelected(current => current ? { ...current, repliesCount: (current.repliesCount || 0) + 1 } : current);
    } catch (error: any) { showToast(error?.message || 'Réponse impossible.', 'error'); }
    finally { setReplySending(false); }
  };

  const deleteStory = async (story: Story) => {
    if (!story.isMine) return;
    try {
      await apiFetch('/social/stories/' + encodeURIComponent(story.id), { method: 'DELETE', body: JSON.stringify({}) });
      setStories(previous => previous.filter(item => item.id !== story.id));
      setSelected(null); setMediaUrl(''); setSelectedQueue([]); setSelectedIndex(0);
      showToast('Story supprimée.', 'success');
    } catch (error: any) { showToast(error?.message || 'Impossible de supprimer cette story.', 'error'); }
  };

  return (
    <section className="mb-5 border-y border-[#E7EAE8] bg-white py-4" aria-label="Stories CampusLink">
      <div className="mb-3 flex items-center justify-between px-1">
        <div><h2 className="text-sm font-semibold text-[#111111]">Stories</h2><p className="mt-0.5 text-[11px] text-[#626B66]">Photos et vidéos visibles pendant 24 heures.</p></div>
        <button type="button" onClick={() => void loadStories()} className="text-xs font-semibold text-[#0F3D2E]">Actualiser</button>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        <label className="flex w-[76px] shrink-0 cursor-pointer flex-col items-center gap-1.5 text-center">
          <span className="flex h-[62px] w-[62px] items-center justify-center rounded-full border-2 border-dashed border-[#0F3D2E] text-2xl font-light text-[#0F3D2E]">+</span>
          <span className="text-[10px] font-medium text-[#333333]">Votre story</span>
          <input id="campuslink-story-file" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" onChange={event => setFile(event.target.files?.[0] || null)} />
        </label>
        {loading ? <p className="py-5 text-xs text-[#626B66]">Chargement des stories…</p> : grouped.map(group => (
          <button key={group.author.authorId} type="button" onClick={() => void openStory(group.items[0], group.items)} className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center">
            <span className={'flex h-[62px] w-[62px] items-center justify-center overflow-hidden rounded-full border-[2px] p-[3px] ' + (group.items.some(item => !item.viewedByMe) ? 'border-[#F4C430]' : 'border-[#D8DED9]')}>
              {group.author.authorAvatar ? <img src={group.author.authorAvatar} alt="" className="h-full w-full rounded-full object-cover" /> : <span className="flex h-full w-full items-center justify-center rounded-full bg-[#E8F1EC] text-lg font-semibold text-[#0F3D2E]">{group.author.authorName.slice(0,1).toUpperCase()}</span>}
            </span>
            <span className="max-w-full truncate text-[10px] font-medium text-[#333333]">{group.author.authorId === stories.find(item => item.isMine)?.authorId ? 'Votre story' : group.author.authorName}</span>
          </button>
        ))}
        {!loading && grouped.length === 0 && <p className="py-5 text-xs text-[#626B66]">Aucune story pour le moment.</p>}
      </div>
      {file && <div className="mt-3 rounded-lg bg-[#F7F8F7] p-3">
        <p className="truncate text-xs font-medium text-[#111111]">{file.name}</p>
        <textarea value={caption} onChange={event => setCaption(event.target.value)} maxLength={500} rows={2} placeholder="Ajouter une légende…" className="mt-2 w-full resize-none border border-[#E7EAE8] bg-white p-2 text-xs outline-none focus:border-[#0F3D2E]" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <select value={audience} onChange={event => setAudience(event.target.value as 'CAMPUSLINK'|'SCHOOL'|'PRIVATE')} className="border border-[#E7EAE8] bg-white px-2 py-2 text-xs"><option value="CAMPUSLINK">Toute la communauté CampusLink</option><option value="SCHOOL">Membres de mon établissement</option><option value="PRIVATE">Moi uniquement</option></select>
          <div className="flex gap-2"><button type="button" onClick={() => setFile(null)} className="px-3 py-2 text-xs text-[#626B66]">Annuler</button><button type="button" onClick={() => void createStory()} disabled={creating} className="bg-[#0F3D2E] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{creating ? 'Publication…' : 'Publier'}</button></div>
        </div>
      </div>}
      {selected && <div role="dialog" aria-modal="true" aria-label="Visionneuse de story" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3">
        <div className="relative flex h-[min(82vh,760px)] w-full max-w-[430px] flex-col overflow-hidden bg-[#101713]">
          <div className="absolute left-3 right-3 top-3 z-10 h-1 overflow-hidden rounded bg-white/30"><div className="h-full bg-white transition-all" style={{ width: selectedQueue.length ? ((selectedIndex + 1) / selectedQueue.length * 100) + "%" : "100%" }} /></div>
          <div className="z-10 flex items-center justify-between px-4 pb-3 pt-6 text-white"><span className="text-xs font-semibold">{selected.authorName}</span><button type="button" onClick={() => {setSelected(null);setMediaUrl('');setSelectedQueue([]);setSelectedIndex(0);}} aria-label="Fermer" className="text-2xl">×</button></div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            <button type="button" onClick={() => void moveStory(selectedIndex - 1)} disabled={selectedIndex === 0} aria-label="Story précédente" className="absolute left-2 top-1/2 z-10 h-12 w-8 -translate-y-1/2 text-2xl text-white disabled:opacity-20">‹</button>
            {selected.mediaType === 'VIDEO' ? <video src={mediaUrl} controls autoPlay playsInline onEnded={() => void moveStory(selectedIndex + 1)} className="max-h-full max-w-full" /> : <img src={mediaUrl} alt={selected.caption || 'Story'} className="max-h-full max-w-full object-contain" />}
            <button type="button" onClick={() => void moveStory(selectedIndex + 1)} aria-label="Story suivante" className="absolute right-2 top-1/2 z-10 h-12 w-8 -translate-y-1/2 text-2xl text-white">›</button>
          </div>
          {selected.caption && <p className="px-4 py-3 text-center text-sm text-white">{selected.caption}</p>}
          <div className="flex items-center justify-between gap-2 px-4 py-2 text-xs text-white">
            {selected.isMine ? <button type="button" onClick={() => setShowViewers(value => !value)}>{selected.viewsCount} vue(s) · {selected.repliesCount || 0} réponse(s)</button> : <span>{selected.viewsCount} vue(s)</span>}
            <div className="flex gap-3">
              {(['LIKE','LOVE','APPLAUD'] as const).map(type => <button key={type} type="button" onClick={() => void reactToStory(type)} aria-pressed={selected.myReaction === type} className={selected.myReaction === type ? 'font-bold text-[#F4C430]' : 'text-white'}>{type === 'LIKE' ? 'J’aime' : type === 'LOVE' ? 'J’adore' : 'Bravo'} · {selected.reactionCounts?.[type] || 0}</button>)}
              {selected.isMine && <button type="button" onClick={() => void deleteStory(selected)} className="text-[#F4C430]">Supprimer</button>}
            </div>
          </div>
          {selected.isMine && showViewers && <div className="max-h-32 overflow-y-auto border-t border-white/20 px-4 py-2 text-xs text-white">{viewers.length ? viewers.map(viewer => <p key={viewer.id} className="py-1">{viewer.fullName}</p>) : <p>Aucune vue enregistrée.</p>}</div>}
          {replies.length > 0 && <div className="max-h-28 overflow-y-auto border-t border-white/20 px-4 py-2 text-xs text-white">{replies.map(reply => <p key={reply.id} className="py-1"><strong>{reply.senderName || 'Membre'} :</strong> {reply.content}</p>)}</div>}
          {!selected.isMine && <form onSubmit={event => { event.preventDefault(); void sendStoryReply(); }} className="flex gap-2 border-t border-white/20 p-3">
            <input value={replyDraft} onChange={event => setReplyDraft(event.target.value)} maxLength={500} placeholder="Répondre à cette story…" className="min-w-0 flex-1 bg-white px-3 py-2 text-xs text-[#111111] outline-none" />
            <button type="submit" disabled={replySending || !replyDraft.trim()} className="bg-[#F4C430] px-3 py-2 text-xs font-semibold text-[#111111] disabled:opacity-50">{replySending ? 'Envoi…' : 'Envoyer'}</button>
          </form>}
          {showViewers && <div className="max-h-36 overflow-y-auto border-t border-white/20 px-4 py-2 text-xs text-white">{viewers.length ? viewers.map(viewer => <p key={viewer.id} className="py-1">{viewer.fullName}</p>) : <p>Aucune vue enregistrée.</p>}</div>}
        </div>
      </div>}
    </section>
  );
}
