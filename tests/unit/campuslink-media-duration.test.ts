import { describe, expect, it } from 'vitest';
import { extractVideoDurationMs, type DetectedMedia } from '../../src/server/campuslink/media.ts';

const mp4: DetectedMedia = { kind: 'VIDEO', mime: 'video/mp4', ext: '.mp4' };
const webm: DetectedMedia = { kind: 'VIDEO', mime: 'video/webm', ext: '.webm' };

function makeMp4V0(durationSeconds: number, timescale = 1000): Buffer {
  const ftyp = Buffer.alloc(16);
  ftyp.writeUInt32BE(16, 0);
  ftyp.write('ftyp', 4, 'ascii');
  ftyp.write('isom', 8, 'ascii');

  const mvhd = Buffer.alloc(28);
  mvhd.writeUInt32BE(28, 0);
  mvhd.write('mvhd', 4, 'ascii');
  mvhd.writeUInt8(0, 8);
  mvhd.writeUInt32BE(timescale, 20);
  mvhd.writeUInt32BE(durationSeconds * timescale, 24);

  const moov = Buffer.alloc(36);
  moov.writeUInt32BE(36, 0);
  moov.write('moov', 4, 'ascii');
  mvhd.copy(moov, 8);
  return Buffer.concat([ftyp, moov]);
}

function ebmlElement(id: number[], data: Buffer): Buffer {
  if (data.length >= 127) throw new Error('Test EBML element too large');
  return Buffer.concat([Buffer.from(id), Buffer.from([0x80 | data.length]), data]);
}

function makeWebm(durationTimecodeUnits: number): Buffer {
  const scale = ebmlElement([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40]));
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE(durationTimecodeUnits, 0);
  const durationElement = ebmlElement([0x44, 0x89], duration);
  const info = ebmlElement([0x15, 0x49, 0xa9, 0x66], Buffer.concat([scale, durationElement]));
  return Buffer.concat([Buffer.from([0x18, 0x53, 0x80, 0x67, 0x80 | info.length]), info]);
}

describe('CampusLink server-side video duration inspection', () => {
  it('reads MP4 duration from the mvhd container header', () => {
    expect(extractVideoDurationMs(makeMp4V0(180), mp4)).toBe(180_000);
  });

  it('reads WebM duration from Segment Info', () => {
    // Matroska Duration uses TimecodeScale units; the default scale is 1 ms.
    expect(extractVideoDurationMs(makeWebm(125_500), webm)).toBe(125_500);
  });

  it('rejects missing or malformed duration metadata', () => {
    expect(extractVideoDurationMs(Buffer.from('not a video'), mp4)).toBeNull();
    expect(extractVideoDurationMs(Buffer.alloc(32), webm)).toBeNull();
  });

  it('does not treat image media as a video duration', () => {
    expect(extractVideoDurationMs(Buffer.alloc(32), { kind: 'IMAGE', mime: 'image/png', ext: '.png' })).toBeNull();
  });
});
