import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Pause, Play } from "lucide-react";
import { useAccessibility } from "@/contexts/AccessibilityContext";
import { SPEECH_RATES, type SpeechRate } from "@shared/readingSettings";
import { listenMinutes, speechChunks } from "@/lib/speechChunks";

type Props = {
  title: string;
  bodyRef: RefObject<HTMLDivElement | null>;
  articleId: string;
};

function minutesLabel(m: number): string {
  if (m === 1) return "قرابة دقيقة";
  if (m === 2) return "قرابة دقيقتين";
  if (m <= 10) return `قرابة ${m} دقائق`;
  return `قرابة ${m} دقيقة`;
}

function arabicVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang?.toLowerCase().startsWith("ar")) ?? null;
}

/**
 * «استمع للخبر»: reads the article aloud with the device's own Arabic voice
 * (Web Speech API, no server cost). Hidden when the device has no Arabic voice.
 * Speed comes from «إعدادات القراءة» and can be changed while listening.
 */
export function ArticleListenBar({ title, bodyRef, articleId }: Props) {
  const { settings, setSpeechRate, trackUsage } = useAccessibility();
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(() => arabicVoice());
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(0);
  const [chunks, setChunks] = useState<string[]>([]);
  const [minutes, setMinutes] = useState<number | null>(null);
  const run = useRef(0);
  const indexRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const onVoices = () => setVoice(arabicVoice());
    window.speechSynthesis.addEventListener("voiceschanged", onVoices);
    onVoices();
    return () => window.speechSynthesis.removeEventListener("voiceschanged", onVoices);
  }, []);

  const fullText = useCallback(() => `${title}. ${bodyRef.current?.innerText ?? ""}`, [title, bodyRef]);

  useEffect(() => {
    const t = window.setTimeout(() => setMinutes(listenMinutes(fullText(), settings.speechRate)), 300);
    return () => window.clearTimeout(t);
  }, [fullText, settings.speechRate, articleId]);

  const stop = useCallback(() => {
    run.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setPlaying(false);
  }, []);

  // A new article, or leaving the page, stops the voice.
  useEffect(() => {
    setIndex(0);
    indexRef.current = 0;
    setChunks([]);
    return stop;
  }, [articleId, stop]);

  const speakFrom = useCallback((list: string[], from: number, rate: number) => {
    const synth = window.speechSynthesis;
    const token = ++run.current;
    synth.cancel();
    const step = (i: number) => {
      if (token !== run.current) return;
      if (i >= list.length) {
        setPlaying(false);
        setIndex(0);
        indexRef.current = 0;
        trackUsage("listen", "finished");
        return;
      }
      setIndex(i);
      indexRef.current = i;
      const u = new SpeechSynthesisUtterance(list[i]);
      u.lang = voice?.lang ?? "ar-SA";
      if (voice) u.voice = voice;
      u.rate = rate;
      u.onend = () => step(i + 1);
      u.onerror = () => {
        if (token === run.current) setPlaying(false);
      };
      synth.speak(u);
    };
    setPlaying(true);
    step(from);
  }, [voice, trackUsage]);

  const toggle = () => {
    if (playing) {
      stop();
      return;
    }
    const list = chunks.length ? chunks : speechChunks(fullText());
    if (!list.length) return;
    setChunks(list);
    const from = indexRef.current < list.length ? indexRef.current : 0;
    if (from === 0) trackUsage("listen", "started");
    speakFrom(list, from, settings.speechRate);
  };

  const nextRate = () => {
    const i = SPEECH_RATES.indexOf(settings.speechRate);
    const rate = SPEECH_RATES[(i + 1) % SPEECH_RATES.length] as SpeechRate;
    setSpeechRate(rate);
    if (playing && chunks.length) speakFrom(chunks, indexRef.current, rate);
  };

  if (!voice) return null;

  const progress = chunks.length ? Math.round((index / chunks.length) * 100) : 0;
  const metaText = playing ? "يُقرأ الآن" : minutes ? minutesLabel(minutes) : "";

  return (
    <div className="article-listen" data-testid="article-listen">
      <button
        type="button"
        className="article-listen-play"
        onClick={toggle}
        aria-label={playing ? "إيقاف الاستماع" : "استمع للخبر"}
        aria-pressed={playing}
        data-testid="button-listen-article"
      >
        {playing ? <Pause className="h-4 w-4" aria-hidden="true" fill="currentColor" /> : <Play className="h-4 w-4" aria-hidden="true" fill="currentColor" />}
      </button>
      <div className="article-listen-text">
        <span className="article-listen-title">استمع للخبر</span>
        <span className="article-listen-meta">{metaText}</span>
      </div>
      <div className="article-listen-track" aria-hidden="true">
        <div className="article-listen-fill" style={{ width: `${progress}%` }} />
      </div>
      <button
        type="button"
        className="article-listen-rate"
        onClick={nextRate}
        aria-label={`سرعة الاستماع ${settings.speechRate}، اضغط للتغيير`}
        data-testid="button-listen-rate"
      >
        {settings.speechRate}×
      </button>
    </div>
  );
}
