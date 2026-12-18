import { describe, expect, it } from 'vitest';
import { detectMedia, extractVideoDurationMs, MAX_VIDEO_DURATION_MS, readResponseBodyLimited } from '../../src/server/campuslink/media.ts';

function box(type: string, payload: Buffer): Buffer {
  const out = Buffer.alloc(8 + payload.length);
  out.writeUInt32BE(out.length, 0);
  out.write(type, 4, 4, 'ascii');
  payload.copy(out, 8);
  return out;
}

function mp4WithDuration(durationMs: number): Buffer {
  const ftypPayload = Buffer.alloc(8);
  ftypPayload.write('isom', 0, 4, 'ascii');
  const ftyp = box('ftyp', ftypPayload);
  const mvhd = Buffer.alloc(20);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(durationMs, 16);
  const moov = box('moov', box('mvhd', mvhd));
  return Buffer.concat([ftyp, moov]);
}

describe('CampusLink server media validation', () => {
  it('detects MP4 from its binary signature, not its filename', () => {
    const detected = detectMedia(mp4WithDuration(90000));
    expect(detected).toMatchObject({ kind: 'VIDEO', mime: 'video/mp4', ext: '.mp4' });
  });

  it('measures MP4 duration from the container metadata on the server', () => {
    const input = mp4WithDuration(90000);
    const detected = detectMedia(input)!;
    expect(extractVideoDurationMs(input, detected)).toBe(90000);
  });

  it('rejects a server-measured duration above the three-minute limit', () => {
    const input = mp4WithDuration(MAX_VIDEO_DURATION_MS + 1);
    const detected = detectMedia(input)!;
    expect(extractVideoDurationMs(input, detected)).toBeGreaterThan(MAX_VIDEO_DURATION_MS);
  });

  it('returns no duration for truncated or malformed containers', () => {
    const input = mp4WithDuration(90000).subarray(0, 24);
    const detected = detectMedia(input);
    expect(detected).toMatchObject({ kind: 'VIDEO' });
    expect(extractVideoDurationMs(input, detected!)).toBeNull();
  });

  it('rejects an oversized Content-Length before reading the body', async () => {
    const response = new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-length': '10' },
    });
    await expect(readResponseBodyLimited(response, 4)).rejects.toThrow('dépasse la limite');
  });

  it('stops streaming as soon as the cumulative byte limit is exceeded', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3]));
        controller.enqueue(new Uint8Array([4, 5, 6]));
      },
      cancel() { cancelled = true; },
    });
    const response = new Response(body);
    await expect(readResponseBodyLimited(response, 5)).rejects.toThrow('dépasse la limite');
    expect(cancelled).toBe(true);
  });

  it('accepts a streamed response within the limit', async () => {
    const response = new Response(new Uint8Array([1, 2, 3, 4]));
    const result = await readResponseBodyLimited(response, 4);
    expect([...result]).toEqual([1, 2, 3, 4]);
  });

  it('rejects an invalid Content-Length header', async () => {
    const response = new Response(new Uint8Array([1]), {
      headers: { 'content-length': 'unknown' },
    });
    await expect(readResponseBodyLimited(response, 4)).rejects.toThrow('Taille déclarée');
  });

});
