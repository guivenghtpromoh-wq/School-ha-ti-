/**
 * CampusLink — traitement média réel dans l'appareil (aucune simulation).
 * Découpe, cadrage, textes incrustés, volumes et musique sont appliqués en recomposant la vidéo
 * (canvas + Web Audio + MediaRecorder). Le résultat est un nouveau fichier envoyé au serveur.
 */

export const MAX_DURATION_MS = 180_000;
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export type CropMode = 'original' | '9:16' | '1:1' | '4:5';
export interface TextOverlay { id: string; text: string; position: 'top' | 'middle' | 'bottom'; from: number; to: number }
export interface CaptionCue { id: string; from: number; to: number; text: string }
export interface EditSpec {
  trimStart: number; trimEnd: number;  // secondes, dans la vidéo source
  crop: CropMode;
  texts: TextOverlay[];                // temps relatifs au début coupé
  captions: CaptionCue[];              // temps relatifs au début coupé
  originalVolume: number;              // 0..1
  musicVolume: number;                 // 0..1
  musicRightsAttested: boolean;
  coverTime: number;                   // secondes, relatif au début coupé
}

export function defaultSpec(duration: number): EditSpec {
  return { trimStart: 0, trimEnd: Math.min(duration, MAX_DURATION_MS / 1000), crop: 'original', texts: [], captions: [], originalVolume: 1, musicVolume: 0.6, musicRightsAttested: false, coverTime: 0 };
}

export function needsRender(spec: EditSpec, duration: number, hasMusic: boolean): boolean {
  return spec.trimStart > 0.05 || spec.trimEnd < duration - 0.05 || spec.crop !== 'original' || spec.texts.some((x) => x.text.trim()) || Math.abs(spec.originalVolume - 1) > 0.01 || hasMusic;
}

export function canRender(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
    && typeof (window.AudioContext || (window as any).webkitAudioContext) !== 'undefined';
}

export function pickRecorderMime(): string {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
  for (const c of candidates) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(c)) return c;
  return '';
}

function waitEvent(el: HTMLMediaElement, ev: string, timeoutMs = 15000): Promise<void> {
  // Android/Chrome may have completed metadata loading before a listener is attached.
  if (ev === 'loadedmetadata' && el.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => { cleanup(); reject(new Error(`media_${ev}_timeout`)); }, timeoutMs);
    const ok = () => { cleanup(); resolve(); };
    const ko = () => { cleanup(); reject(new Error('media_error')); };
    const cleanup = () => { window.clearTimeout(timer); el.removeEventListener(ev, ok); el.removeEventListener('error', ko); };
    el.addEventListener(ev, ok, { once: true });
    el.addEventListener('error', ko, { once: true });
  });
}

async function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  const target = Math.max(0, Math.min(time, Number.isFinite(video.duration) ? video.duration : time));
  if (video.seeking) await waitEvent(video, 'seeked');
  if (Math.abs(video.currentTime - target) < 0.04) return;
  const seeked = waitEvent(video, 'seeked');
  video.currentTime = target;
  await seeked;
}

async function loadVideo(src: Blob | string): Promise<{ video: HTMLVideoElement; url: string; revoke: boolean }> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  const video = document.createElement('video');
  video.preload = 'auto'; video.playsInline = true; video.muted = true;
  const metadata = waitEvent(video, 'loadedmetadata');
  video.src = url;
  await metadata;
  // Les fichiers WebM issus de MediaRecorder n'ont pas toujours de durée: on force son calcul.
  if (!Number.isFinite(video.duration)) {
    video.currentTime = 1e7;
    await waitEvent(video, 'durationchange', 8000).catch(() => {});
    video.currentTime = 0;
    await waitEvent(video, 'seeked', 8000).catch(() => {});
  }
  return { video, url, revoke: typeof src !== 'string' };
}

export async function probeVideo(src: Blob): Promise<{ duration: number; width: number; height: number }> {
  const { video, url } = await loadVideo(src);
  const out = { duration: Number.isFinite(video.duration) ? video.duration : 0, width: video.videoWidth, height: video.videoHeight };
  URL.revokeObjectURL(url);
  return out;
}

export async function probeImage(src: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(src);
  try {
    const img = new Image(); img.src = url; await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  } finally { URL.revokeObjectURL(url); }
}

/** Normalise les photos issues des téléphones avant envoi (dimensions et poids maîtrisés). */
export async function prepareImageUpload(file: File, maxBytes = MAX_IMAGE_BYTES): Promise<{ blob: Blob; width: number; height: number }> {
  if (!file || file.size === 0) throw new Error('empty_image');
  if (file.size > 32 * 1024 * 1024) throw new Error('image_source_too_large');
  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('image_canvas_unavailable');
      ctx.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('image_encode_failed')), 'image/jpeg', 0.88));
      if (blob.size > maxBytes) {
        const smaller = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('image_encode_failed')), 'image/jpeg', 0.72));
        if (smaller.size > maxBytes) throw new Error('image_too_large_after_compression');
        return { blob: smaller, width, height };
      }
      return { blob, width, height };
    }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > maxBytes) throw new Error('image_format_not_supported');
    const info = await probeImage(file);
    return { blob: file, ...info };
  } finally { bitmap?.close(); }
}

function cropRect(w: number, h: number, mode: CropMode) {
  if (mode === 'original') return { x: 0, y: 0, w, h };
  const [a, b] = mode.split(':').map(Number);
  const r = a / b;
  if (w / h > r) { const cw = Math.round(h * r); return { x: Math.round((w - cw) / 2), y: 0, w: cw, h }; }
  const ch = Math.round(w / r); return { x: 0, y: Math.round((h - ch) / 2), w, h: ch };
}

function outputSize(cw: number, ch: number, maxShort = 720) {
  const scale = Math.min(1, maxShort / Math.min(cw, ch));
  return { w: Math.max(2, Math.round((cw * scale) / 2) * 2), h: Math.max(2, Math.round((ch * scale) / 2) * 2) };
}

function drawTexts(ctx: CanvasRenderingContext2D, w: number, h: number, texts: TextOverlay[], t: number) {
  const size = Math.round(Math.min(w, h) * 0.06);
  ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size / 6);
  for (const o of texts) {
    if (!o.text.trim() || t < o.from || t > o.to) continue;
    const lines = wrap(ctx, o.text.trim(), w * 0.86);
    const lh = size * 1.25;
    const baseY = o.position === 'top' ? h * 0.14 : o.position === 'middle' ? h / 2 - ((lines.length - 1) * lh) / 2 : h * 0.82 - (lines.length - 1) * lh;
    lines.forEach((line, i) => {
      const y = baseY + i * lh;
      ctx.strokeStyle = '#000000'; ctx.strokeText(line, w / 2, y);
      ctx.fillStyle = '#FFFFFF'; ctx.fillText(line, w / 2, y);
    });
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(/\s+/); const lines: string[] = []; let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > max && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

/** Recompose réellement la vidéo selon la spécification. Durée de traitement ≈ durée de la vidéo. */
export async function renderVideo(
  src: Blob, spec: EditSpec, music: Blob | null, onProgress: (pct: number) => void, signal?: { cancelled: boolean },
): Promise<{ blob: Blob; width: number; height: number; durationMs: number }> {
  const { video, url } = await loadVideo(src);
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  const ac: AudioContext = new AC();
  let musicEl: HTMLAudioElement | null = null; let musicUrl = '';
  try {
    const rect = cropRect(video.videoWidth, video.videoHeight, spec.crop);
    const out = outputSize(rect.w, rect.h);
    const canvas = document.createElement('canvas'); canvas.width = out.w; canvas.height = out.h;
    const ctx = canvas.getContext('2d')!;

    const dest = ac.createMediaStreamDestination();
    video.muted = false;
    const vSrc = ac.createMediaElementSource(video);
    const vGain = ac.createGain(); vGain.gain.value = spec.originalVolume;
    vSrc.connect(vGain).connect(dest);
    if (music) {
      musicUrl = URL.createObjectURL(music);
      musicEl = new Audio(musicUrl); musicEl.loop = true;
      await waitEvent(musicEl, 'loadedmetadata');
      const mSrc = ac.createMediaElementSource(musicEl);
      const mGain = ac.createGain(); mGain.gain.value = spec.musicVolume;
      mSrc.connect(mGain).connect(dest);
    }

    const stream = (canvas as any).captureStream(30) as MediaStream;
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const mimeType = pickRecorderMime();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 } : undefined);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });

    await seekVideo(video, spec.trimStart);
    if (ac.state === 'suspended') await ac.resume();
    const total = Math.max(0.1, spec.trimEnd - spec.trimStart);

    const draw = () => {
      ctx.drawImage(video, rect.x, rect.y, rect.w, rect.h, 0, 0, out.w, out.h);
      drawTexts(ctx, out.w, out.h, spec.texts, video.currentTime - spec.trimStart);
    };
    draw();
    recorder.start(250);
    await video.play();
    if (musicEl) { musicEl.currentTime = 0; await musicEl.play().catch(() => {}); }

    await new Promise<void>((resolve) => {
      const tick = () => {
        if (signal?.cancelled || video.ended || video.currentTime >= spec.trimEnd) { resolve(); return; }
        draw();
        onProgress(Math.min(99, Math.round(((video.currentTime - spec.trimStart) / total) * 100)));
        const anyV = video as any;
        if (typeof anyV.requestVideoFrameCallback === 'function') anyV.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
      };
      tick();
      // Filet de sécurité si l'événement de fin n'arrive pas.
      video.addEventListener('ended', () => resolve(), { once: true });
    });
    video.pause(); musicEl?.pause();
    draw();
    recorder.stop();
    await stopped;
    if (signal?.cancelled) throw new Error('cancelled');
    onProgress(100);
    const blob = new Blob(chunks, { type: (recorder.mimeType || mimeType || 'video/webm').split(';')[0] });
    return { blob, width: out.w, height: out.h, durationMs: Math.round(total * 1000) };
  } finally {
    ac.close().catch(() => {});
    URL.revokeObjectURL(url);
    if (musicUrl) URL.revokeObjectURL(musicUrl);
  }
}

/** Extrait une image de la vidéo (couverture) en JPEG. */
export async function captureFrame(src: Blob, time: number, crop: CropMode = 'original'): Promise<Blob> {
  const { video, url } = await loadVideo(src);
  try {
    const target = Math.max(0, Math.min(time, Math.max(0, (video.duration || time) - 0.05)));
    await seekVideo(video, target);
    const rect = cropRect(video.videoWidth, video.videoHeight, crop);
    const out = outputSize(rect.w, rect.h, 720);
    const canvas = document.createElement('canvas'); canvas.width = out.w; canvas.height = out.h;
    canvas.getContext('2d')!.drawImage(video, rect.x, rect.y, rect.w, rect.h, 0, 0, out.w, out.h);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('frame'))), 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(url); }
}

function vttTime(s: number) {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3600000); const m = Math.floor((ms % 3600000) / 60000); const sec = Math.floor((ms % 60000) / 1000); const rest = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(rest).padStart(3, '0')}`;
}

/** Génère un fichier WebVTT (texte brut, sans balises). */
export function buildVtt(cues: CaptionCue[]): Blob | null {
  const valid = cues.filter((c) => c.text.trim() && c.to > c.from).sort((a, b) => a.from - b.from);
  if (!valid.length) return null;
  const body = valid.map((c, i) => `${i + 1}\n${vttTime(c.from)} --> ${vttTime(c.to)}\n${c.text.replace(/[<>]/g, '').replace(/-->/g, '→').trim()}`).join('\n\n');
  return new Blob([`WEBVTT\n\n${body}\n`], { type: 'text/vtt' });
}

export function uid() { return Math.random().toString(36).slice(2, 10); }
