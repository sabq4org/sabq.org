/**
 * Thin wrapper over the `lame` binary (installed in the Dockerfile): WAV → MP3 for
 * speech, and MP3 → WAV for the bulletin's sample-exact joins. Missing `lame` is
 * reported once and callers keep the WAV they already have.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

async function lame(args: string[], input: Buffer, inputName: string, outputName: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'sabq-lame-'));
  try {
    const inPath = join(dir, inputName);
    const outPath = join(dir, outputName);
    await writeFile(inPath, input);
    await run('lame', [...args, inPath, outPath], { timeout: 120_000 });
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

let lameAvailable: Promise<boolean> | null = null;
export function hasLame(): Promise<boolean> {
  if (!lameAvailable) {
    lameAvailable = run('lame', ['--version'], { timeout: 10_000 }).then(() => true, () => {
      console.warn('[audio] lame not installed: audio stays WAV');
      return false;
    });
  }
  return lameAvailable;
}

/** Mono speech: 64 kbps is about 0.5 MB a minute, against 2.9 MB for 24 kHz PCM16 WAV. */
export function wavToMp3(wav: Buffer, kbps = 64): Promise<Buffer> {
  return lame(['--quiet', '-m', 'm', '-b', String(kbps)], wav, 'in.wav', 'out.mp3');
}

export function mp3ToWav(mp3: Buffer): Promise<Buffer> {
  return lame(['--quiet', '--decode'], mp3, 'in.mp3', 'out.wav');
}
