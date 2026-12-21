import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FUSE_TTS_MODEL, FUSE_TTS_URL, FUSE_VOICE_NAMES, HumainTtsError, fuseSafeErrorType, isContentRejection, splitHumainText, synthesizeHumain, wavPcm, withFuseNewsStyle } from '../../server/services/humainTts';
import { HUMAIN_NEWS_VOICES } from '../../server/services/summaryAudioSettings';

vi.mock('../../server/storage', () => ({ storage: {} }));

function wav(samples: number[], sampleRate = 24000): Buffer {
  const pcm = Buffer.from(Int16Array.from(samples).buffer);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
const abdullah = 'cabd361b-cb91-4eb6-8d35-c8660bf82e7a';
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('FUSE_API_KEY', 'unit-test-fuse-key');
  vi.stubEnv('HUMAIN_VOICE_API_KEY', 'unit-test-old-key');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('HUMAIN FUSE', () => {
  it('maps every dashboard voice to its FUSE name', () => {
    for (const voice of HUMAIN_NEWS_VOICES) expect(FUSE_VOICE_NAMES[voice.id]).toMatch(/^(abdullah|abdulaziz|nourah|sara)$/);
  });

  it('posts the documented request with the news style and returns one WAV', async () => {
    fetchMock.mockResolvedValue(new Response(wav([1, 2]), { status: 200 }));
    const audio = await synthesizeHumain('نشرة أخبار', abdullah, 2000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(FUSE_TTS_URL);
    expect(init.headers.Authorization).toBe('Bearer unit-test-fuse-key');
    expect(JSON.parse(init.body)).toEqual({ model: FUSE_TTS_MODEL, input: '[news] نشرة أخبار', voice: 'abdullah', response_format: 'wav' });
    expect(wavPcm(audio).data).toEqual(Buffer.from(Int16Array.from([1, 2]).buffer));
  });

  it('keeps each request under 1,500 characters and joins the parts under one header', async () => {
    fetchMock.mockImplementation(async () => new Response(wav([7]), { status: 200 }));
    const text = 'خبر مهم جدا. '.repeat(250);
    const audio = await synthesizeHumain(text, abdullah, 2000);
    const parts = splitHumainText(text).length;
    expect(parts).toBeGreaterThan(1);
    expect(fetchMock).toHaveBeenCalledTimes(parts);
    for (const [, init] of fetchMock.mock.calls) expect(Array.from(JSON.parse(init.body).input).length).toBeLessThanOrEqual(1500);
    expect(audio.readUInt32LE(40)).toBe(parts * 2);
    expect(audio.readUInt32LE(24)).toBe(24000);
  });

  it('keeps the sample rate FUSE returns', async () => {
    fetchMock.mockResolvedValue(new Response(wav([3], 22050), { status: 200 }));
    expect((await synthesizeHumain('نص', abdullah, 2000)).readUInt32LE(24)).toBe(22050);
  });

  it.each([
    [402, 'insufficient_quota', 'FUSE_INSUFFICIENT_CREDIT'],
    [403, 'permission_error', 'FUSE_UNAUTHORIZED'],
    [429, 'rate_limit_error', 'FUSE_RATE_LIMITED'],
    [503, 'service_unavailable', 'FUSE_SERVICE_UNAVAILABLE'],
    [400, 'invalid_request_error', 'FUSE_INVALID_REQUEST'],
  ])('turns HTTP %i into %s, which falls back (not a content rejection)', async (status, type, code) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { type } }), { status }));
    const error = await synthesizeHumain('نص', abdullah, 2000).catch(e => e);
    expect(error).toBeInstanceOf(HumainTtsError);
    expect(error.message).toBe(code);
    expect(isContentRejection(error)).toBe(false);
  });

  it('rejects a body that is not PCM16 WAV', async () => {
    fetchMock.mockResolvedValue(new Response(Buffer.from('ID3 not wav'), { status: 200 }));
    await expect(synthesizeHumain('نص', abdullah, 2000)).rejects.toThrow('TTS_INVALID_AUDIO');
  });

  it('aborts at the deadline', async () => {
    fetchMock.mockImplementation((_url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))));
    await expect(synthesizeHumain('نص', abdullah, 30)).rejects.toThrow('TTS_DEADLINE_EXCEEDED');
  });

  it('refuses a voice FUSE does not know', async () => {
    await expect(synthesizeHumain('نص', 'unknown-voice', 2000)).rejects.toThrow('FUSE_VOICE_NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('strips markup brackets so the style tag stays the only tag', () => {
    expect(withFuseNewsStyle('أ<b>[x]')).toBe('[news] أ b  x ');
  });
});

describe('wavPcm', () => {
  it('rejects a WAV whose declared data size is longer than the body (truncated audio)', () => {
    const full = wav([1, 2]);
    expect(() => wavPcm(full.subarray(0, full.length - 2))).toThrow('TTS_INVALID_AUDIO');
  });
  it('accepts a streamed WAV with an unknown data size', () => {
    const streamed = wav([1, 2]); streamed.writeUInt32LE(0xffffffff, 40);
    expect(wavPcm(streamed).data.length).toBe(4);
  });
});

describe('FUSE network failures', () => {
  it('names the network cause (DNS, refused, TLS) without leaking anything else', async () => {
    fetchMock.mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND', hostname: 'x' } }));
    await expect(synthesizeHumain('نص', abdullah, 2000)).rejects.toThrow('FUSE_NETWORK_ERROR:ENOTFOUND');
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(synthesizeHumain('نص', abdullah, 2000)).rejects.toThrow(/^FUSE_NETWORK_ERROR$/);
  });
});

describe('FUSE gateway in Saudi Arabia', () => {
  const ok = () => new Response(wav([1, 2]), { status: 200, headers: { 'Content-Type': 'audio/wav' } });

  it('calls FUSE directly with no gateway header when no gateway is set', async () => {
    vi.stubEnv('FUSE_GATEWAY_TOKEN', 'unit-test-gateway-token');
    fetchMock.mockResolvedValue(ok());
    await synthesizeHumain('نص', abdullah, 2000);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(FUSE_TTS_URL);
    expect(init.headers['X-Sabq-Gateway-Token']).toBeUndefined();
  });

  it('sends the same request to the gateway with its token', async () => {
    vi.stubEnv('FUSE_GATEWAY_URL', 'https://tts-gw.example.test/v1/audio/speech');
    vi.stubEnv('FUSE_GATEWAY_TOKEN', 'unit-test-gateway-token');
    fetchMock.mockResolvedValue(ok());
    await synthesizeHumain('نص', abdullah, 2000);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://tts-gw.example.test/v1/audio/speech');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer unit-test-fuse-key', 'X-Sabq-Gateway-Token': 'unit-test-gateway-token' });
    expect(JSON.parse(init.body).voice).toBe('abdullah');
  });

  it('ignores a gateway that is not https', async () => {
    vi.stubEnv('FUSE_GATEWAY_URL', 'http://tts-gw.example.test/v1/audio/speech');
    fetchMock.mockResolvedValue(ok());
    await synthesizeHumain('نص', abdullah, 2000);
    expect(fetchMock.mock.calls[0][0]).toBe(FUSE_TTS_URL);
  });
});

describe('FUSE rejection detail (log only)', () => {
  const reject = async (body: BodyInit, status: number, contentType = 'application/json') => {
    fetchMock.mockResolvedValue(new Response(body, { status, headers: { 'Content-Type': contentType } }));
    return synthesizeHumain('نص المقال السري', abdullah, 2000).catch(e => e as HumainTtsError);
  };

  it('keeps the code and adds the status and FUSE error type', async () => {
    const error = await reject(JSON.stringify({ error: { type: 'permission_error', message: 'nope' } }), 403);
    expect(error.code).toBe('FUSE_UNAUTHORIZED');
    expect(error.message).toBe('FUSE_UNAUTHORIZED');
    expect(error.detail).toBe('status=403 type=permission_error');
    expect(isContentRejection(error)).toBe(false);
  });

  it('uses error.code when there is no type', async () => {
    const error = await reject(JSON.stringify({ error: { code: 'content_filter' } }), 401);
    expect(error.detail).toBe('status=401 type=content_filter');
  });

  it('marks a non-JSON body (the gateway page) without logging it', async () => {
    const error = await reject('<html>403 Forbidden nginx</html>', 403, 'text/html');
    expect(error.code).toBe('FUSE_UNAUTHORIZED');
    expect(error.detail).toBe('status=403 type=non_json');
  });

  it('drops a type that is not a short identifier, so nothing else leaks', async () => {
    const error = await reject(JSON.stringify({ error: { type: 'Bearer sk-secret for نص المقال', message: 'x' } }), 500);
    expect(error.detail).toBe('status=500 type=unknown');
    expect(error.code).toBe('FUSE_HTTP_500');
    expect(`${error.code} ${error.detail}`).not.toMatch(/secret|Bearer|نص|unit-test/);
  });
});

describe('fuseSafeErrorType', () => {
  it.each([
    [null, 'non_json'], ['text', 'non_json'], [{}, 'unknown'], [{ error: 'x' }, 'unknown'],
    [{ error: { type: 42 } }, 'unknown'], [{ error: { type: 'Rate_Limit' } }, 'rate_limit'],
    [{ error: { type: 'a'.repeat(41) } }, 'unknown'],
  ])('%j → %s', (body, expected) => expect(fuseSafeErrorType(body)).toBe(expected));
});
