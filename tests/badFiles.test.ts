import { expect, test } from 'vitest';
import { openClip } from '../engine/decode/clip';
const wav = () => { const b = new DataView(new ArrayBuffer(44 + 1600)), s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); b.setUint32(4, 1636, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, 1600, true); return b.buffer; };
test.each([['text called a video', new Blob(['this is not a video\n'.repeat(200)]), /MP4, MOV or WebM/], ['a file with nothing in it', new Blob([]), /empty/], ['sound only', new Blob([wav()]), /MP4, MOV or WebM/]])('%s: says so in plain words', async (_, file, says) => {
  const e = await openClip(file).then(() => null, (x: Error) => x); expect(e?.message).toMatch(says); expect(e?.message).not.toMatch(/Input|format|unrecogn/);
});
