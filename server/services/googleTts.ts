import textToSpeech from '@google-cloud/text-to-speech';
import { retryWithBackoff } from '../utils/retryWithBackoff';
import { normalizeTextForTts } from '../utils/arabicTtsNormalize';
import type { TTSOptions, Voice } from './elevenlabs';

export const GOOGLE_ARABIC_VOICES: Voice[] = [
  {
    voice_id: 'ar-XA-Wavenet-C',
    name: 'صوت ذكوري - WaveNet C',
    gender: 'male',
    accent: 'msa',
    age: 'mature',
    use_case: 'narration',
    description: 'صوت ذكوري عميق - مناسب للسرد والوثائقيات',
  },
  {
    voice_id: 'ar-XA-Wavenet-B',
    name: 'صوت ذكوري - WaveNet B',
    gender: 'male',
    accent: 'msa',
    age: 'middle_aged',
    use_case: 'formal_news',
    description: 'صوت ذكوري واضح بالعربية الفصحى - مثالي للأخبار',
  },
  {
    voice_id: 'ar-XA-Wavenet-A',
    name: 'صوت أنثوي - WaveNet A',
    gender: 'female',
    accent: 'msa',
    age: 'young',
    use_case: 'formal_news',
    description: 'صوت أنثوي واضح بالعربية الفصحى - مثالي للأخبار',
  },
  {
    voice_id: 'ar-XA-Wavenet-D',
    name: 'صوت أنثوي - WaveNet D',
    gender: 'female',
    accent: 'msa',
    age: 'middle_aged',
    use_case: 'podcast',
    description: 'صوت أنثوي ناعم - مناسب للبودكاست',
  },
  {
    voice_id: 'ar-XA-Standard-B',
    name: 'صوت ذكوري - Standard B (اقتصادي)',
    gender: 'male',
    accent: 'msa',
    age: 'middle_aged',
    use_case: 'formal_news',
    description: 'جودة قياسية بتكلفة أقل',
  },
  {
    voice_id: 'ar-XA-Standard-A',
    name: 'صوت أنثوي - Standard A (اقتصادي)',
    gender: 'female',
    accent: 'msa',
    age: 'young',
    use_case: 'formal_news',
    description: 'جودة قياسية بتكلفة أقل',
  },
];

type TTSClient = InstanceType<typeof textToSpeech.TextToSpeechClient>;

const GOOGLE_MAX_INPUT_BYTES = 5000;

function utf8Bytes(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

/** Split on complete Unicode code points, preferring sentence/word boundaries. */
export function splitGoogleTtsText(text: string, maxBytes = GOOGLE_MAX_INPUT_BYTES): string[] {
  if (utf8Bytes(text) <= maxBytes) return [text];
  const chunks: string[] = [];
  let remaining = text;

  while (remaining) {
    let bytes = 0;
    let end = 0;
    for (const character of remaining) {
      const characterBytes = utf8Bytes(character);
      if (bytes + characterBytes > maxBytes) break;
      bytes += characterBytes;
      end += character.length;
    }
    if (end === 0) throw new Error('Google TTS chunk limit is too small for input');
    if (end < remaining.length) {
      const candidate = remaining.slice(0, end);
      const sentenceBoundary = [...candidate.matchAll(/[.!؟؛\n]/gu)].at(-1)?.index;
      const whitespaceBoundary = [...candidate.matchAll(/\s/gu)].at(-1)?.index;
      const boundary = sentenceBoundary !== undefined
        ? sentenceBoundary + 1
        : whitespaceBoundary !== undefined ? whitespaceBoundary + 1 : end;
      if (boundary > 0) end = boundary;
    }
    chunks.push(remaining.slice(0, end));
    remaining = remaining.slice(end);
  }
  return chunks;
}

export class GoogleTTSService {
  private client: TTSClient;
  private defaultVoiceId = 'ar-XA-Wavenet-C';
  private languageCode = 'ar-XA';

  constructor(credentialsJson: string) {
    const creds = JSON.parse(credentialsJson);
    this.client = new textToSpeech.TextToSpeechClient({
      credentials: {
        client_email: creds.client_email,
        private_key: creds.private_key,
      },
      projectId: creds.project_id,
    });
  }

  async textToSpeech(options: TTSOptions, timeoutMs: number = 30000, retry = true): Promise<Buffer> {
    const deadlineAt = Date.now() + timeoutMs;
    if (!retry) return this._synthesize(options, deadlineAt);
    return retryWithBackoff(
      () => this._synthesize(options, deadlineAt),
      'Google TTS',
      { maxRetries: 3, baseDelay: 2000, deadlineAt }
    );
  }

  private async _synthesize(options: TTSOptions, deadlineAt: number): Promise<Buffer> {
    const voiceId = options.voiceId || this.defaultVoiceId;
    const speakingRate = options.voiceSettings?.speed ?? 1.0;
    const stability = options.voiceSettings?.stability ?? 0.75;
    const pitch = (stability - 0.5) * 4;
    const text = normalizeTextForTts(options.text, { language: options.language ?? 'auto' });

    const chunks = splitGoogleTtsText(text);
    const audio: Buffer[] = [];
    for (const chunk of chunks) {
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) throw new Error('Google TTS request timeout');
      const request = {
        input: { text: chunk },
        voice: {
          languageCode: this.languageCode,
          name: voiceId,
        },
        audioConfig: {
          audioEncoding: 'MP3' as const,
          speakingRate,
          pitch,
          sampleRateHertz: 24000,
        },
      };

      // One absolute deadline covers every chunk; gRPC cancels the active call.
      const [response] = await this.client.synthesizeSpeech(request, { timeout: remainingMs, retry: null });

      if (!response.audioContent) {
        throw new Error('Google TTS returned empty audio');
      }
      audio.push(Buffer.from(response.audioContent as Uint8Array));
    }
    return Buffer.concat(audio);
  }

  async getVoices(): Promise<Voice[]> {
    return GOOGLE_ARABIC_VOICES;
  }

  async testVoice(
    voiceId?: string,
    sampleText: string = 'مرحباً، هذا اختبار للصوت. سنقرأ لكم أهم الأخبار اليوم.',
    voiceSettings?: TTSOptions['voiceSettings']
  ): Promise<Buffer> {
    return this.textToSpeech({ text: sampleText, voiceId, voiceSettings }, 15000);
  }
}

let googleInstance: GoogleTTSService | null = null;

export function getGoogleTTSService(): GoogleTTSService | null {
  const creds = process.env.GOOGLE_TTS_CREDENTIALS_JSON;
  if (!creds || creds.trim() === '') {
    return null;
  }
  if (!googleInstance) {
    try {
      googleInstance = new GoogleTTSService(creds);
      console.log('✅ Google TTS service initialized');
    } catch (error) {
      console.error('❌ Failed to initialize Google TTS:', error);
      return null;
    }
  }
  return googleInstance;
}

export function isGoogleTTSConfigured(): boolean {
  const creds = process.env.GOOGLE_TTS_CREDENTIALS_JSON;
  return !!(creds && creds.trim() !== '');
}
