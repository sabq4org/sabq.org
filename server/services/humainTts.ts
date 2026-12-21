import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { stripTextForTts } from '../utils/arabicTtsNormalize';

export class HumainTtsError extends Error {
  /** Log-only detail (HTTP status + a sanitized error type); never text, keys or raw bodies. */
  constructor(public readonly code: string, public readonly detail?: string) { super(code); this.name = 'HumainTtsError'; }
}
export function isContentRejection(error: unknown): boolean {
  return error instanceof HumainTtsError && ['TTS_INPUT_NOT_ALLOWED', 'TTS_INVALID_INPUT'].includes(error.code);
}

/**
 * HUMAIN reads digits, years with «م»/«هـ», units («م²») and percentages itself, and
 * our word expansion made them worse (2026-12, HUMAIN's report), so only markup is
 * removed. 1,500 code points per request since 2026-12, markup not counted; 1,400
 * keeps a margin. Counts Unicode code points. Never truncates news text.
 */
export const HUMAIN_CHUNK_LIMIT = 1400;
export function splitHumainText(text: string, limit = HUMAIN_CHUNK_LIMIT): string[] {
  if (limit < 2) throw new Error('Invalid chunk limit');
  const remaining = Array.from(stripTextForTts(text));
  if (!remaining.length || remaining.length > 4000) throw new HumainTtsError('TTS_INVALID_INPUT');
  const chunks: string[] = [];
  while (remaining.length) {
    let end = Math.min(limit, remaining.length);
    if (remaining.length > limit) {
      let boundary = -1;
      for (let i = Math.floor(limit / 2); i < limit; i++) {
        if (/[.!؟؛\n]/u.test(remaining[i])) boundary = i + 1;
      }
      if (boundary < 0) for (let i = limit - 1; i > 0; i--) {
        if (/\s/u.test(remaining[i])) { boundary = i + 1; break; }
      }
      if (boundary > 0) end = boundary;
    }
    const chunk = remaining.splice(0, end).join('').trim();
    if (chunk) chunks.push(chunk);
  }
  return chunks;
}

// News speaking style (HUMAIN, 2026-11). Only `value=` parses; `style=`/`name=`
// fail with TTS_EMOTION_MARKUP_INVALID, and an unknown value is silently ignored.
// Markup is not counted toward HUMAIN's 1,500 code points.
export function withNewsStyle(text: string): string {
  return `<emotion value="news">${text.replace(/[<>]/g, ' ')}</emotion>`;
}

export function pcmToWav(pcm: Buffer): Buffer {
  if (!pcm.length || pcm.length % 2 || pcm.length > 16 * 1024 * 1024) throw new HumainTtsError('TTS_INVALID_AUDIO');
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(24000, 24); header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34); header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// SDK 0.18.0 close() only disconnects an already-connected socket. An isolated
// worker lets the parent terminate even a hung handshake/reconnect, without
// relying on private SDK internals or leaving paid work running after fallback.
const workerSource = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  let client;
  let code;
  try {
    const sdk = await import(workerData.sdkUrl);
    const TTSClient = sdk.TTSClient || sdk.default?.TTSClient;
    client = new TTSClient({ api_url: 'https://api.voice.humain.com', api_key: workerData.key,
      onError: error => { code = error.code || 'TTS_SYNTHESIS_FAILED'; } });
    await client.connect();
    const parts = [];
    let bytes = 0;
    for (const text of workerData.chunks) {
      let complete = false;
      let partBytes = 0;
      for await (const chunk of client.synthesizeStream(text, {
        voice_id: workerData.voiceId, model: 'nebula', timeoutSeconds: 12,
        onError: error => { code = error.code || 'TTS_SYNTHESIS_FAILED'; }
      })) {
        if (code) throw new Error(code);
        bytes += chunk.audio.byteLength;
        partBytes += chunk.audio.byteLength;
        if (bytes > 16 * 1024 * 1024) throw new Error('TTS_AUDIO_TOO_LARGE');
        parts.push(Buffer.from(chunk.audio));
        if (chunk.is_last) complete = true;
      }
      if (code || !complete || !partBytes || partBytes % 2) throw new Error(code || 'TTS_INCOMPLETE_AUDIO');
    }
    parentPort.postMessage({ audio: Buffer.concat(parts) });
  } catch (error) {
    parentPort.postMessage({ error: code || (error.message.startsWith('TTS_') ? error.message : 'TTS_SYNTHESIS_FAILED') });
  } finally {
    if (client) await client.close().catch(() => {});
    parentPort.close();
  }
})();
`;

/**
 * HUMAIN FUSE (2026-12): the OpenAI-compatible HTTP endpoint HUMAIN asked us to move
 * to while the Socket.IO environment is under maintenance. Used whenever FUSE_API_KEY
 * is set; removing the key returns to the old environment (rollback).
 */
export const FUSE_TTS_URL = 'https://api.fuse.humainaic.com/v1/audio/speech';
export const FUSE_TTS_MODEL = 'humain/voice-tts';

/**
 * FUSE accepts calls only from inside Saudi Arabia (HUMAIN, 2026-12-21), and the API runs in
 * Virginia. FUSE_GATEWAY_URL points the speech call at our own reverse proxy in Saudi Arabia,
 * which forwards it to FUSE_TTS_URL; FUSE_GATEWAY_TOKEN is the shared secret the proxy checks.
 * Unset (or not https) = call FUSE directly.
 */
export function fuseSpeechUrl(): string {
  const gateway = process.env.FUSE_GATEWAY_URL?.trim();
  return gateway && /^https:\/\/[^\s]+$/.test(gateway) ? gateway : FUSE_TTS_URL;
}

function fuseHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const token = process.env.FUSE_GATEWAY_TOKEN?.trim();
  if (token && fuseSpeechUrl() !== FUSE_TTS_URL) headers['X-Sabq-Gateway-Token'] = token;
  return headers;
}
/** Dashboard voices are the old environment's ids; FUSE names the same voices. */
export const FUSE_VOICE_NAMES: Record<string, string> = {
  'cabd361b-cb91-4eb6-8d35-c8660bf82e7a': 'abdullah',
  '9bbc9620-a2ff-489b-b292-5007210f49ca': 'abdulaziz',
  '42e38a63-849a-481a-b5bf-3c1b7a985de3': 'nourah',
  '19965876-8cd6-4b8c-9af4-35cbec69ff1d': 'sara',
};

export function fuseConfigured(): boolean {
  return Boolean(process.env.FUSE_API_KEY?.trim());
}

/** FUSE's news speaking style is a `[news]` tag at the start of the text. */
export function withFuseNewsStyle(text: string): string {
  return `[news] ${text.replace(/[<>[\]]/g, ' ')}`;
}

/** The PCM16 samples and format of one WAV (any chunk order, streamed sizes allowed). */
export function wavPcm(wav: Buffer): { sampleRate: number; channels: number; data: Buffer } {
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new HumainTtsError('TTS_INVALID_AUDIO');
  }
  let offset = 12;
  let format: { sampleRate: number; channels: number } | null = null;
  const parts: Buffer[] = [];
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const start = offset + 8;
    let size = wav.readUInt32LE(offset + 4);
    // Only an unknown (streamed) size may take the rest; a declared size past the body is truncated audio.
    if (id === 'data' && (size === 0 || size === 0xffffffff)) size = wav.length - start;
    if (start + size > wav.length) throw new HumainTtsError('TTS_INVALID_AUDIO');
    if (id === 'fmt ') {
      if (size < 16 || wav.readUInt16LE(start) !== 1 || wav.readUInt16LE(start + 14) !== 16) throw new HumainTtsError('TTS_INVALID_AUDIO');
      format = { channels: wav.readUInt16LE(start + 2), sampleRate: wav.readUInt32LE(start + 4) };
    } else if (id === 'data') parts.push(wav.subarray(start, start + size));
    offset = start + size + (size % 2);
  }
  const data = Buffer.concat(parts);
  if (!format || format.channels < 1 || format.sampleRate < 8000 || !data.length || data.length % 2) throw new HumainTtsError('TTS_INVALID_AUDIO');
  return { ...format, data };
}

function wavFrom(format: { sampleRate: number; channels: number }, pcm: Buffer): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(format.channels, 22); header.writeUInt32LE(format.sampleRate, 24);
  header.writeUInt32LE(format.sampleRate * format.channels * 2, 28);
  header.writeUInt16LE(format.channels * 2, 32); header.writeUInt16LE(16, 34); header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/**
 * The error type FUSE (OpenAI-style `{ error: { type | code } }`) gives for a rejection, kept only
 * when it is a short identifier. A non-JSON body (e.g. our nginx gateway's own 403 page) is
 * `non_json`; anything else is `unknown`. Never returns the message or any of the request.
 */
export function fuseSafeErrorType(body: unknown): string {
  if (!body || typeof body !== 'object') return 'non_json';
  const error = (body as { error?: unknown }).error;
  const candidate = error && typeof error === 'object'
    ? (error as { type?: unknown; code?: unknown }).type ?? (error as { code?: unknown }).code
    : undefined;
  return typeof candidate === 'string' && /^[a-z][a-z0-9_.-]{0,39}$/i.test(candidate) ? candidate.toLowerCase() : 'unknown';
}

/** HTTP status / error.type → the codes the summary chain already understands. */
function fuseErrorCode(status: number, type: string | undefined): string {
  // Not a content rejection: a 400 here is more likely our request shape, so fall back.
  if (status === 400) return 'FUSE_INVALID_REQUEST';
  if (status === 402) return 'FUSE_INSUFFICIENT_CREDIT';
  if (status === 401 || status === 403) return 'FUSE_UNAUTHORIZED';
  if (status === 404) return 'FUSE_VOICE_NOT_FOUND';
  if (status === 429) return 'FUSE_RATE_LIMITED';
  return `FUSE_${type && type !== 'unknown' && type !== 'non_json' ? type.toUpperCase().replace(/[.-]/g, '_') : `HTTP_${status}`}`;
}

async function synthesizeFuse(text: string, voiceId: string, key: string, timeoutMs: number): Promise<Buffer> {
  const voice = FUSE_VOICE_NAMES[voiceId];
  if (!voice) throw new HumainTtsError('FUSE_VOICE_NOT_FOUND');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let format: { sampleRate: number; channels: number } | null = null;
    const parts: Buffer[] = [];
    let bytes = 0;
    for (const chunk of splitHumainText(text)) {
      let response: Response;
      try {
        response = await fetch(fuseSpeechUrl(), {
          method: 'POST',
          headers: fuseHeaders(key),
          body: JSON.stringify({ model: FUSE_TTS_MODEL, input: withFuseNewsStyle(chunk), voice, response_format: 'wav' }),
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) throw new HumainTtsError('TTS_DEADLINE_EXCEEDED');
        // undici hides the reason (DNS, refused, TLS) in `cause`; its code says why we never reached FUSE.
        const cause = (error as { cause?: { code?: unknown } })?.cause?.code;
        throw new HumainTtsError(`FUSE_NETWORK_ERROR${typeof cause === 'string' && /^[A-Z0-9_]{2,40}$/.test(cause) ? `:${cause}` : ''}`);
      }
      if (!response.ok) {
        const type = fuseSafeErrorType(await response.json().catch(() => null));
        throw new HumainTtsError(fuseErrorCode(response.status, type), `status=${response.status} type=${type}`);
      }
      const part = wavPcm(Buffer.from(await response.arrayBuffer()));
      if (format && (format.sampleRate !== part.sampleRate || format.channels !== part.channels)) throw new HumainTtsError('TTS_INVALID_AUDIO');
      format = part;
      bytes += part.data.length;
      if (bytes > 16 * 1024 * 1024) throw new HumainTtsError('TTS_AUDIO_TOO_LARGE');
      parts.push(part.data);
    }
    if (!format) throw new HumainTtsError('TTS_INCOMPLETE_AUDIO');
    return wavFrom(format, Buffer.concat(parts));
  } catch (error) {
    if (error instanceof HumainTtsError) throw error;
    throw new HumainTtsError(controller.signal.aborted ? 'TTS_DEADLINE_EXCEEDED' : 'TTS_SYNTHESIS_FAILED');
  } finally {
    clearTimeout(timer);
  }
}

export async function synthesizeHumain(text: string, voiceId: string, timeoutMs = 25_000): Promise<Buffer> {
  const fuseKey = process.env.FUSE_API_KEY?.trim();
  if (fuseKey) return synthesizeFuse(text, voiceId, fuseKey, timeoutMs);
  const key = process.env.HUMAIN_VOICE_API_KEY?.trim();
  if (!key) throw new HumainTtsError('HUMAIN_NOT_CONFIGURED');
  const chunks = splitHumainText(text).map(withNewsStyle);
  const sdkUrl = pathToFileURL(createRequire(import.meta.url).resolve('@humain-voice/sdk')).href;
  const worker = new Worker(workerSource, { eval: true, workerData: { sdkUrl, key, chunks, voiceId } });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const pcm = await new Promise<Buffer>((resolve, reject) => {
      timer = setTimeout(() => reject(new HumainTtsError('TTS_DEADLINE_EXCEEDED')), timeoutMs);
      worker.once('message', (message: { audio?: Uint8Array; error?: string }) => {
        if (message.error) reject(new HumainTtsError(message.error));
        else if (message.audio) resolve(Buffer.from(message.audio));
        else reject(new HumainTtsError('TTS_INCOMPLETE_AUDIO'));
      });
      worker.once('error', () => reject(new HumainTtsError('TTS_SYNTHESIS_FAILED')));
      worker.once('exit', () => reject(new HumainTtsError('TTS_INCOMPLETE_AUDIO')));
    });
    return pcmToWav(pcm);
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
