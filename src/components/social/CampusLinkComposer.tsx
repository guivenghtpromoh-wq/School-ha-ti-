import React from 'react';
import { ImagePlus, Send } from 'lucide-react';

export type CampusLinkComposerPostKind = 'TEXT' | 'PHOTO' | 'VIDEO' | 'POLL';

type Props = {
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  userName: string;
  placeholder: string;
  draft: string;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  postKind: CampusLinkComposerPostKind;
  setPostKind: React.Dispatch<React.SetStateAction<CampusLinkComposerPostKind>>;
  photoFile: File | null;
  photoPreviewUrl: string;
  selectPhotoFile: (file: File | null) => void;
  videoFile: File | null;
  selectVideoFile: (file: File | null) => void;
  pollQuestion: string;
  setPollQuestion: React.Dispatch<React.SetStateAction<string>>;
  pollOptions: string[];
  setPollOptions: React.Dispatch<React.SetStateAction<string[]>>;
  pollEndsAt: string;
  setPollEndsAt: React.Dispatch<React.SetStateAction<string>>;
  posting: boolean;
  uploadProgress: number;
  formatFileSize: (bytes: number) => string;
};

const CampusLinkComposer: React.FC<Props> = ({
  onSubmit,
  userName,
  placeholder,
  draft,
  setDraft,
  postKind,
  setPostKind,
  photoFile,
  photoPreviewUrl,
  selectPhotoFile,
  videoFile,
  selectVideoFile,
  pollQuestion,
  setPollQuestion,
  pollOptions,
  setPollOptions,
  pollEndsAt,
  setPollEndsAt,
  posting,
  uploadProgress,
  formatFileSize,
}) => (
  <form onSubmit={onSubmit} className="mb-5 rounded-xl border border-[#E4E7EC] bg-white p-4 sm:p-5">
    <div className="flex gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E7F2EB] font-bold text-[#087F5B]">{(userName || 'M').slice(0, 1).toUpperCase()}</div>
      <div className="min-w-0 flex-1">
        <textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={5000} rows={3} placeholder={placeholder} aria-label="Texte de la publication" className="min-h-[88px] w-full resize-y rounded-lg border border-[#ECEEF2] bg-[#F0F5F1] p-3 text-sm leading-6 text-[#202522] outline-none placeholder:text-[#69766F] focus:ring-2 focus:ring-[#087F5B]/20"/>
        <div className="mt-3 flex flex-wrap gap-2 border-t border-[#E1E9E2] pt-3">
          {([['TEXT', 'Texte'], ['PHOTO', 'Photo'], ['VIDEO', 'Vidéo'], ['POLL', 'Sondage']] as const).map(([kind, label]) => (
            <button key={kind} type="button" onClick={() => setPostKind(kind)} aria-pressed={postKind === kind} className={`min-h-11 rounded-lg border px-3 text-[11px] font-semibold ${postKind === kind ? 'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]' : 'border-[#E1E8E2] text-[#69766F]'}`}>{label}</button>
          ))}
        </div>
        {postKind === 'PHOTO' && <div className="mt-3 space-y-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#E1E8E2] px-3 text-[11px] font-semibold text-[#087F5B]"><ImagePlus size={15} aria-hidden="true"/>Choisir une photo<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" onChange={event => { selectPhotoFile(event.target.files?.[0] || null); event.target.value = ''; }}/></label>
          {photoFile && <div className="flex items-center gap-3"><img src={photoPreviewUrl} alt="Aperçu de la photo à publier" className="h-20 w-20 rounded-lg border border-[#E1E8E2] object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#202522]">{photoFile.name}</p><p className="text-[11px] text-[#69766F]">{formatFileSize(photoFile.size)} · 10 Mo maximum</p></div><button type="button" onClick={() => selectPhotoFile(null)} className="text-xs font-semibold text-[#9A3D48]">Retirer</button></div>}
        </div>}
        {postKind === 'VIDEO' && <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#E1E8E2] px-3 text-[11px] font-semibold text-[#087F5B]"><ImagePlus size={15} aria-hidden="true"/>Choisir une vidéo<input type="file" accept="video/mp4,video/webm,.mp4,.webm" className="sr-only" capture="environment" onChange={event => { selectVideoFile(event.target.files?.[0] || null); event.target.value = ''; }}/></label>
          <span className="text-[11px] text-[#69766F]">{videoFile ? videoFile.name + ' · ' + formatFileSize(videoFile.size) : 'MP4 / WebM · 100 Mo maximum'}</span>
          {videoFile && <button type="button" onClick={() => selectVideoFile(null)} className="text-[11px] font-semibold text-[#9A3D48]">Retirer</button>}
        </div>}
        {postKind === 'POLL' && <div className="mt-3 space-y-2 rounded-lg border border-[#E1E8E2] p-3">
          <input value={pollQuestion} onChange={event => setPollQuestion(event.target.value)} maxLength={240} placeholder="Posez votre question…" aria-label="Question du sondage" className="min-h-10 w-full rounded-lg border border-[#E1E8E2] px-3 text-xs outline-none focus:border-[#087F5B]"/>
          {pollOptions.map((option, index) => <div key={index} className="flex gap-2"><input value={option} onChange={event => setPollOptions(previous => previous.map((value, i) => i === index ? event.target.value : value))} maxLength={80} placeholder={`Choix ${index + 1}`} aria-label={`Choix ${index + 1} du sondage`} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#E1E8E2] px-3 text-xs outline-none focus:border-[#087F5B]"/>{pollOptions.length > 2 && <button type="button" onClick={() => setPollOptions(previous => previous.filter((_, i) => i !== index))} className="px-2 text-xs text-[#9A3D48]">Retirer</button>}</div>)}
          {pollOptions.length < 6 && <button type="button" onClick={() => setPollOptions(previous => [...previous, ''])} className="text-[11px] font-semibold text-[#087F5B]">+ Ajouter un choix</button>}
          <label className="block text-[11px] text-[#69766F]">Clôture facultative<input type="datetime-local" value={pollEndsAt} onChange={event => setPollEndsAt(event.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-[#E1E8E2] px-3 text-xs text-[#202522]"/></label>
        </div>}
        <div className="mt-3 flex justify-end border-t border-[#E1E9E2] pt-3">
          <button disabled={posting || (postKind === 'TEXT' && !draft.trim()) || (postKind === 'PHOTO' && !photoFile) || (postKind === 'VIDEO' && !videoFile) || (postKind === 'POLL' && (pollQuestion.trim().length < 5 || pollOptions.filter(value => value.trim()).length < 2))} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#066B4D] px-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Send size={14} aria-hidden="true"/>{posting ? 'Envoi…' : 'Publier'}</button>
        </div>
        {postKind === 'VIDEO' && videoFile && posting && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E7F2EB]" role="progressbar" aria-label="Progression du téléversement vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress}><div className="h-full rounded-full bg-[#087F5B] transition-[width] duration-150" style={{ width: `${uploadProgress}%` }}/></div>}
      </div>
    </div>
  </form>
);

export default CampusLinkComposer;
