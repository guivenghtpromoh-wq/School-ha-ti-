import React, { useEffect, useRef, useState } from 'react';
import { Plus, Scissors, Trash2, Film } from '../../assets/icons/campuslink-icons';

type Clip = {
  id: string;
  file: File;
  url: string;
  duration: number;
  start: number;
  end: number;
};

type Props = {
  onVideoReady: (file: File | null) => void;
};

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MAX_CLIPS = 5;
const MAX_SEQUENCE_SECONDS = 90;

const waitForMetadata = (video: HTMLVideoElement) => new Promise<void>((resolve, reject) => {
  if (video.readyState >= 1 && video.videoWidth > 0) return resolve();
  const onReady = () => { cleanup(); resolve(); };
  const onError = () => { cleanup(); reject(new Error('Impossible de lire une des vidéos sélectionnées.')); };
  const cleanup = () => {
    video.removeEventListener('loadedmetadata', onReady);
    video.removeEventListener('error', onError);
  };
  video.addEventListener('loadedmetadata', onReady, { once: true });
  video.addEventListener('error', onError, { once: true });
});

const seekTo = (video: HTMLVideoElement, time: number) => new Promise<void>((resolve, reject) => {
  if (Math.abs(video.currentTime - time) < 0.05) return resolve();
  const onSeeked = () => { cleanup(); resolve(); };
  const onError = () => { cleanup(); reject(new Error('Impossible de positionner une séquence vidéo.')); };
  const cleanup = () => {
    video.removeEventListener('seeked', onSeeked);
    video.removeEventListener('error', onError);
  };
  video.addEventListener('seeked', onSeeked, { once: true });
  video.addEventListener('error', onError, { once: true });
  video.currentTime = time;
});

export const CampusLinkVideoEditor: React.FC<Props> = ({ onVideoReady }) => {
  const [clips, setClips] = useState<Clip[]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [message, setMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const clipsRef = useRef<Clip[]>([]);
  useEffect(() => { clipsRef.current = clips; }, [clips]);
  useEffect(() => () => clipsRef.current.forEach(clip => URL.revokeObjectURL(clip.url)), []);

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const additions: Clip[] = [];
    for (const file of Array.from(files)) {
      if (clips.length + additions.length >= MAX_CLIPS) {
        setMessage('Vous pouvez assembler jusqu’à 5 séquences.');
        break;
      }
      const extension = file.name.toLowerCase().split('.').pop();
      const valid = (extension === 'mp4' && file.type === 'video/mp4') || (extension === 'webm' && file.type === 'video/webm');
      if (!valid) { setMessage('Format refusé : utilisez des fichiers MP4 ou WebM.'); continue; }
      if (file.size > MAX_FILE_SIZE) { setMessage('Chaque vidéo source doit peser 100 Mo maximum.'); continue; }
      const url = URL.createObjectURL(file);
      additions.push({ id: crypto.randomUUID(), file, url, duration: 0, start: 0, end: 0 });
    }
    if (additions.length) {
      setClips(previous => [...previous, ...additions]);
      setMessage('');
      onVideoReady(null);
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const updateClip = (id: string, patch: Partial<Pick<Clip, 'start' | 'end' | 'duration'>>) => {
    setClips(previous => previous.map(clip => clip.id === id ? { ...clip, ...patch } : clip));
    onVideoReady(null);
  };

  const removeClip = (id: string) => {
    const clip = clips.find(item => item.id === id);
    if (clip) URL.revokeObjectURL(clip.url);
    setClips(previous => previous.filter(item => item.id !== id));
    onVideoReady(null);
  };

  const moveClip = (id: string, direction: -1 | 1) => {
    setClips(previous => {
      const index = previous.findIndex(clip => clip.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= previous.length) return previous;
      const reordered = [...previous];
      [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
      return reordered;
    });
    onVideoReady(null);
  };

  const totalDuration = clips.reduce((sum, clip) => sum + Math.max(0, clip.end - clip.start), 0);

  const exportSequence = async () => {
    if (!clips.length || exporting) return;
    if (clips.some(clip => !clip.duration || clip.end <= clip.start)) {
      setMessage('Attendez le chargement des durées et vérifiez les points de début et de fin.');
      return;
    }
    if (totalDuration > MAX_SEQUENCE_SECONDS) {
      setMessage('La séquence finale ne peut pas dépasser 90 secondes.');
      return;
    }
    if (!('MediaRecorder' in window) || !HTMLCanvasElement.prototype.captureStream) {
      setMessage('Votre navigateur ne prend pas en charge le montage vidéo local. Utilisez une version récente de Chrome.');
      return;
    }
    const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setMessage('Votre navigateur ne propose aucun format WebM exportable.');
      return;
    }

    setExporting(true);
    setExportProgress(0);
    setMessage('Préparation du montage…');
    let audioContext: AudioContext | null = null;
    let recorder: MediaRecorder | null = null;
    let outputStream: MediaStream | null = null;
    const videos: HTMLVideoElement[] = [];
    try {
      const first = document.createElement('video');
      first.preload = 'auto';
      first.src = clips[0].url;
      await waitForMetadata(first);
      const ratio = first.videoWidth / first.videoHeight || 9 / 16;
      const maxDimension = 1280;
      const width = ratio >= 1 ? maxDimension : Math.max(2, Math.round(maxDimension * ratio));
      const height = ratio >= 1 ? Math.max(2, Math.round(maxDimension / ratio)) : maxDimension;
      const canvas = document.createElement('canvas');
      canvas.width = width - (width % 2);
      canvas.height = height - (height % 2);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Impossible de créer la surface de montage.');
      context.fillStyle = '#000';
      context.fillRect(0, 0, canvas.width, canvas.height);

      audioContext = new AudioContext();
      await audioContext.resume();
      const audioOutput = audioContext.createMediaStreamDestination();
      const canvasStream = canvas.captureStream(30);
      outputStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioOutput.stream.getAudioTracks(),
      ]);
      const chunks: BlobPart[] = [];
      recorder = new MediaRecorder(outputStream, { mimeType });
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      const stopped = new Promise<void>((resolve, reject) => {
        recorder!.onstop = () => resolve();
        recorder!.onerror = () => reject(new Error('Le navigateur a interrompu l’export vidéo.'));
      });
      recorder.start(1000);

      for (let index = 0; index < clips.length; index++) {
        const clip = clips[index];
        const video = index === 0 ? first : document.createElement('video');
        videos.push(video);
        video.preload = 'auto';
        video.playsInline = true;
        if (index > 0) video.src = clip.url;
        await waitForMetadata(video);
        const source = audioContext.createMediaElementSource(video);
        source.connect(audioOutput);
        await seekTo(video, clip.start);
        await video.play();
        await new Promise<void>((resolve, reject) => {
          let frame = 0;
          const draw = () => {
            if (video.currentTime >= clip.end || video.ended) {
              cancelAnimationFrame(frame);
              video.pause();
              resolve();
              return;
            }
            context.fillStyle = '#000';
            context.fillRect(0, 0, canvas.width, canvas.height);
            const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
            const drawWidth = video.videoWidth * scale;
            const drawHeight = video.videoHeight * scale;
            context.drawImage(video, (canvas.width - drawWidth) / 2, (canvas.height - drawHeight) / 2, drawWidth, drawHeight);
            const elapsed = clips.slice(0, index).reduce((sum, item) => sum + item.end - item.start, 0) + Math.max(0, video.currentTime - clip.start);
            setExportProgress(Math.min(99, Math.round((elapsed / totalDuration) * 100)));
            frame = requestAnimationFrame(draw);
          };
          frame = requestAnimationFrame(draw);
          video.onerror = () => { cancelAnimationFrame(frame); reject(new Error('Une séquence n’a pas pu être décodée.')); };
        });
        source.disconnect();
      }

      recorder.stop();
      await stopped;
      const blob = new Blob(chunks, { type: 'video/webm' });
      if (!blob.size) throw new Error('Le fichier exporté est vide.');
      if (blob.size > MAX_FILE_SIZE) throw new Error('Le montage dépasse la limite d’envoi de 100 Mo. Réduisez sa durée ou sa qualité source.');
      const output = new File([blob], `campuslink-montage-${Date.now()}.webm`, { type: 'video/webm', lastModified: Date.now() });
      onVideoReady(output);
      setExportProgress(100);
      setMessage('Montage prêt. Vérifiez l’aperçu ci-dessous avant de publier.');
    } catch (error: any) {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      setMessage(error?.message || 'Impossible de créer le montage sur cet appareil.');
    } finally {
      videos.forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
      outputStream?.getTracks().forEach(track => track.stop());
      if (audioContext && audioContext.state !== 'closed') await audioContext.close();
      setExporting(false);
    }
  };

  return <section className="space-y-4 border border-[#E4E7EC] bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm font-semibold text-[#202522]">Éditeur de séquences</p><p className="mt-1 text-xs text-[#69766F]">Ajoutez jusqu’à 5 vidéos, choisissez les passages à garder et assemblez-les dans l’ordre.</p></div>
      <button type="button" onClick={() => inputRef.current?.click()} disabled={exporting || clips.length >= MAX_CLIPS} className="inline-flex min-h-10 items-center gap-2 border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D] disabled:opacity-40"><Plus size={15}/> Ajouter des clips</button>
      <input ref={inputRef} type="file" multiple accept="video/mp4,video/webm,.mp4,.webm" className="hidden" onChange={event => addFiles(event.target.files)}/>
    </div>
    {clips.length === 0 ? <button type="button" onClick={() => inputRef.current?.click()} className="flex min-h-32 w-full flex-col items-center justify-center gap-2 border border-dashed border-[#D7E6DB] bg-[#FCFDFC] text-[#69766F]"><Film size={25}/><span className="text-sm font-semibold">Ajouter la première séquence</span><span className="text-xs">MP4 ou WebM · 100 Mo maximum par clip</span></button> : <div className="space-y-3">
      {clips.map((clip, index) => <article key={clip.id} className="border border-[#E7F2EB] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div className="text-xs font-semibold text-[#202522]">Séquence {index + 1} <span className="font-normal text-[#69766F]">· {clip.file.name}</span></div><div className="flex items-center gap-1"><button type="button" onClick={() => moveClip(clip.id, -1)} disabled={exporting || index === 0} aria-label={`Déplacer la séquence ${index + 1} vers le haut`} className="min-h-9 border border-[#D7E6DB] px-2 text-xs font-semibold text-[#066B4D] disabled:opacity-30">Monter</button><button type="button" onClick={() => moveClip(clip.id, 1)} disabled={exporting || index === clips.length - 1} aria-label={`Déplacer la séquence ${index + 1} vers le bas`} className="min-h-9 border border-[#D7E6DB] px-2 text-xs font-semibold text-[#066B4D] disabled:opacity-30">Descendre</button><button type="button" onClick={() => removeClip(clip.id)} disabled={exporting} aria-label="Retirer cette séquence" className="min-h-9 border border-[#E8D7D9] px-2 text-xs text-[#9A3D48]">Retirer</button></div></div>
        <video src={clip.url} controls playsInline preload="metadata" onLoadedMetadata={event => updateClip(clip.id, { duration: event.currentTarget.duration, end: event.currentTarget.duration })} className="max-h-52 w-full bg-black"/>
        {clip.duration > 0 && <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-[11px] font-medium text-[#69766F]">Début (secondes)<input type="number" min="0" max={Math.max(0, clip.end - 0.1)} step="0.1" value={clip.start} disabled={exporting} onChange={event => updateClip(clip.id, { start: Math.min(Number(event.target.value), clip.end - 0.1) })} className="mt-1 min-h-10 w-full border border-[#E1E8E2] px-2 text-sm text-[#202522]"/></label>
          <label className="text-[11px] font-medium text-[#69766F]">Fin (secondes)<input type="number" min={clip.start + 0.1} max={clip.duration} step="0.1" value={clip.end} disabled={exporting} onChange={event => updateClip(clip.id, { end: Math.max(clip.start + 0.1, Math.min(Number(event.target.value), clip.duration)) })} className="mt-1 min-h-10 w-full border border-[#E1E8E2] px-2 text-sm text-[#202522]"/></label>
        </div>}
      </article>)}
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7F2EB] pt-3 text-xs text-[#69766F]"><span>{clips.length}/{MAX_CLIPS} séquences · {totalDuration.toFixed(1)} s / {MAX_SEQUENCE_SECONDS} s</span><span>Export WebM · limite 100 Mo</span></div>
    {exporting && <div className="h-1.5 overflow-hidden bg-[#E7F2EB]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={exportProgress}><div className="h-full bg-[#087F5B]" style={{ width: `${exportProgress}%` }}/></div>}
    {message && <p role="status" className="text-xs leading-5 text-[#087F5B]">{message}</p>}
    <button type="button" onClick={exportSequence} disabled={exporting || !clips.length || clips.some(clip => !clip.duration || clip.end <= clip.start) || totalDuration > MAX_SEQUENCE_SECONDS} className="inline-flex min-h-11 w-full items-center justify-center gap-2 bg-[#066B4D] px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"><Scissors size={16}/>{exporting ? 'Assemblage en cours…' : 'Assembler les séquences'}</button>
  </section>;
};
