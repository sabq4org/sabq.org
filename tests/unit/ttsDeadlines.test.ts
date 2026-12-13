import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ google: vi.fn() }));
vi.mock('@google-cloud/text-to-speech', () => ({ default: { TextToSpeechClient: class { synthesizeSpeech = mocks.google; } } }));
import { ElevenLabsService } from '../../server/services/elevenlabs';
import { GoogleTTSService, splitGoogleTtsText } from '../../server/services/googleTts';
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.clearAllMocks(); });
describe('fallback provider deadlines', () => {
  it('keeps ElevenLabs abort active while reading audio and performs one attempt', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal;
    const fetchMock = vi.fn(async (_url, init) => {
      signal = init.signal;
      return { ok: true, arrayBuffer: () => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const pending = new ElevenLabsService('test-key').textToSpeech({ text: 'نص' }, 100, false);
    const result = expect(pending).rejects.toThrow('Request timeout');
    await vi.advanceTimersByTimeAsync(101); await result;
    expect(fetchMock).toHaveBeenCalledTimes(1); expect(signal!.aborted).toBe(true); expect(vi.getTimerCount()).toBe(0);
  });
  it('does not keep a timeout after a successful ElevenLabs response', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new Uint8Array([1,2]).buffer }));
    expect(await new ElevenLabsService('test-key').textToSpeech({ text: 'نص' }, 100, false)).toEqual(Buffer.from([1,2]));
    expect(vi.getTimerCount()).toBe(0);
  });
  it('sets a Google transport deadline and disables nested retries for the fallback', async () => {
    mocks.google.mockResolvedValue([{ audioContent: new Uint8Array([1,2]) }]);
    const service = new GoogleTTSService(JSON.stringify({ client_email: 'unit-test', private_key: 'unit-test', project_id: 'unit-test' }));
    await service.textToSpeech({ text: 'نص' }, 15000, false);
    expect(mocks.google.mock.calls[0][0]).toEqual(expect.objectContaining({ input: { text: 'نص' } }));
    expect(mocks.google.mock.calls[0][1].retry).toBeNull();
    expect(mocks.google.mock.calls[0][1].timeout).toBeGreaterThan(0);
    expect(mocks.google.mock.calls[0][1].timeout).toBeLessThanOrEqual(15000);
    expect(mocks.google).toHaveBeenCalledTimes(1);
  });

  it('splits long Arabic and emoji text into UTF-8-safe requests under Google’s byte limit', async () => {
    mocks.google.mockImplementation(async () => [{ audioContent: new Uint8Array([1, 2]) }]);
    const service = new GoogleTTSService(JSON.stringify({ client_email: 'unit-test', private_key: 'unit-test', project_id: 'unit-test' }));
    const text = `${'خبر مهم. '.repeat(700)}${'🚀'.repeat(700)} نهاية الخبر`;
    const expectedChunks = splitGoogleTtsText(text);
    const result = await service.textToSpeech({ text }, 15000, false);

    expect(mocks.google).toHaveBeenCalledTimes(expectedChunks.length);
    for (const [request] of mocks.google.mock.calls) {
      expect(Buffer.byteLength(request.input.text, 'utf8')).toBeLessThanOrEqual(5000);
    }
    expect(Buffer.concat(expectedChunks.map(() => Buffer.from([1, 2])))).toEqual(result);
    expect(expectedChunks.some((chunk) => /[.!؟؛]$/u.test(chunk))).toBe(true);
  });

  it('shares one absolute Google deadline across every chunk', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    mocks.google.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 6_000);
      return [{ audioContent: new Uint8Array([1]) }];
    });
    const service = new GoogleTTSService(JSON.stringify({ client_email: 'unit-test', private_key: 'unit-test', project_id: 'unit-test' }));
    const text = 'خبر عربي طويل. '.repeat(500);

    await service.textToSpeech({ text }, 15_000, false);

    expect(mocks.google.mock.calls.length).toBeGreaterThan(1);
    expect(mocks.google.mock.calls[0][1].timeout).toBe(15_000);
    expect(mocks.google.mock.calls[1][1].timeout).toBe(9_000);
  });

  it('does not start another chunk after the absolute deadline', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    mocks.google.mockImplementationOnce(async () => {
      vi.setSystemTime(15_001);
      return [{ audioContent: new Uint8Array([1]) }];
    });
    const service = new GoogleTTSService(JSON.stringify({ client_email: 'unit-test', private_key: 'unit-test', project_id: 'unit-test' }));
    const text = 'خبر عربي طويل. '.repeat(500);

    await expect(service.textToSpeech({ text }, 15_000, false)).rejects.toThrow('Google TTS request timeout');
    expect(mocks.google).toHaveBeenCalledTimes(1);
  });

  it('bounds Google retry backoff by the same absolute deadline', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    mocks.google.mockRejectedValue(Object.assign(new Error('network failure'), { code: 'ECONNRESET' }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const service = new GoogleTTSService(JSON.stringify({ client_email: 'unit-test', private_key: 'unit-test', project_id: 'unit-test' }));

    const pending = service.textToSpeech({ text: 'نص' }, 1_000, true);
    const rejection = expect(pending).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(1_000);
    await rejection;

    expect(mocks.google).toHaveBeenCalledTimes(1);
  });
});
