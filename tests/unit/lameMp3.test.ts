import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { hasLame, mp3ToWav, wavToMp3 } from '../../server/utils/lameMp3';
import { pcmToWav } from '../../server/services/humainTts';

let installed = false;
try { execFileSync('lame', ['--version'], { stdio: 'ignore' }); installed = true; } catch { /* CI image without lame */ }

describe.runIf(installed)('lame MP3 encoding', () => {
  it('turns a 24 kHz PCM16 WAV into a much smaller MP3 that decodes back', async () => {
    const seconds = 3;
    const pcm = Buffer.alloc(24000 * 2 * seconds);
    for (let i = 0; i < 24000 * seconds; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2);
    const wav = pcmToWav(pcm);
    expect(await hasLame()).toBe(true);
    const mp3 = await wavToMp3(wav, 64);
    expect(mp3.length).toBeLessThan(wav.length / 4);
    expect(mp3.subarray(0, 3).toString('ascii') === 'ID3' || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0)).toBe(true);
    const back = await mp3ToWav(mp3);
    expect(back.subarray(0, 4).toString('ascii')).toBe('RIFF');
  });
});
