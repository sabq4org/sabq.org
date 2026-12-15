import { Fragment, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Pill, Section, useDraft } from "./primitives";

type Provider = "gemini" | "humain" | "elevenlabs";
type Settings = { primaryProvider: Provider; humainVoiceId: string; elevenlabsVoiceId: string };
type Voice = { id: string; name: string; description?: string };
type SettingsResponse = {
  settings: Settings;
  geminiVoices?: Voice[];
  humainVoices: Voice[];
  elevenlabsVoices: Voice[];
  configured: { gemini?: boolean; humain: boolean; elevenlabs: boolean };
};
type Node = Provider | "google";

const ENDPOINT = "/api/system/summary-audio-settings";
const KW = "صوت موجز الاخبار المزود الاساسي HUMAIN Gemini ElevenLabs Google عينة استماع";

/** نفس سلسلة التحويل في الخادم: الأساسي ثم ما بعده ثم Google. */
const CHAINS: Record<Provider, Node[]> = {
  gemini: ["gemini", "humain", "elevenlabs", "google"],
  humain: ["humain", "elevenlabs", "google"],
  elevenlabs: ["elevenlabs", "google"],
};

const PROVIDER_CHIPS: Array<{ id: Provider; label: string }> = [
  { id: "humain", label: "HUMAIN · أصوات سعودية" },
  { id: "gemini", label: "Gemini · صوت إذاعي" },
  { id: "elevenlabs", label: "ElevenLabs" },
];

const WAVE = Array.from({ length: 22 }, (_, i) => i);

const NODE_NAMES: Record<Node, string> = { gemini: "Gemini", humain: "HUMAIN", elevenlabs: "ElevenLabs", google: "Google" };

export function VoiceSection() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery<SettingsResponse>({
    queryKey: [ENDPOINT],
    queryFn: () => apiRequest<SettingsResponse>(ENDPOINT, { silent: true }),
  });
  const [draft, setDraft] = useState<Settings | null>(null);
  const [playing, setPlaying] = useState<Provider | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const savedSettings = query.data?.settings;
  const settings = draft ?? savedSettings;
  const dirty = !!draft && !!savedSettings && JSON.stringify(draft) !== JSON.stringify(savedSettings);

  const stopAudio = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPlaying(null);
  };
  // حارس دورة الحياة: لا تُشغَّل عينة وصل ردها بعد مغادرة الصفحة.
  const activeRef = useRef(true);
  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      stopAudio();
    };
  }, []);

  const save = useMutation({
    mutationFn: (value: Settings) =>
      apiRequest<SettingsResponse>(ENDPOINT, { method: "PUT", body: JSON.stringify(value) }),
    onSuccess: (data) => {
      queryClient.setQueryData([ENDPOINT], data);
      setDraft(null);
    },
  });

  useDraft(
    "voice",
    "الصوت",
    dirty,
    async () => {
      if (draft) await save.mutateAsync(draft);
    },
    () => setDraft(null),
  );

  const sample = useMutation({
    mutationFn: async (provider: Provider) => {
      if (!settings) throw new Error("الإعدادات غير متوفرة");
      const voiceId =
        provider === "gemini" ? "Orus" : provider === "humain" ? settings.humainVoiceId : settings.elevenlabsVoiceId;
      const response = await apiRequest<Response>(`${ENDPOINT}/preview`, {
        method: "POST",
        body: JSON.stringify({ provider, voiceId }),
      });
      const blob = await response.blob();
      if (!blob.size || !blob.type.startsWith("audio/")) throw new Error("معاينة غير صالحة");
      return { provider, blob };
    },
    onMutate: (provider) => {
      stopAudio();
      setPlaying(provider);
    },
    onSuccess: ({ provider, blob }) => {
      if (!activeRef.current) return;
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => stopAudio();
      setPlaying(provider);
      audio.play().catch(() => {
        stopAudio();
        toast({ title: "تعذّر تشغيل العينة", description: "اسمح للمتصفح بتشغيل الصوت ثم أعد المحاولة.", variant: "destructive" });
      });
    },
    onError: () => {
      if (!activeRef.current) return;
      stopAudio();
      toast({
        title: "تعذّرت معاينة الصوت المحدد",
        description: "تحقّق من جاهزية المزود ورصيده، ثم أعد المحاولة.",
        variant: "destructive",
      });
    },
  });

  const change = (patch: Partial<Settings>) => {
    if (settings) setDraft({ ...settings, ...patch });
    stopAudio();
  };

  const data = query.data;
  const chain = settings ? CHAINS[settings.primaryProvider] : [];

  const renderNode = (id: Node, index: number) => {
    if (!data || !settings) return null;
    const primary = index === 0;
    const isPlaying = playing === id;
    let body: JSX.Element;
    let ready = true;
    if (id === "google") {
      body = (
        <>
          <span className="ss-k">Google</span>
          <b>الخيار الأخير</b>
          <small>يعمل إن تعذّر كل ما قبله</small>
        </>
      );
    } else if (id === "gemini") {
      ready = !!data.configured.gemini;
      body = (
        <>
          <span className="ss-k">Gemini</span>
          <b>Orus</b>
          <small>فصحى إذاعية بنبرة سعودية</small>
        </>
      );
    } else {
      const isHumain = id === "humain";
      ready = data.configured[id];
      const voices = isHumain ? data.humainVoices : data.elevenlabsVoices;
      const value = isHumain ? settings.humainVoiceId : settings.elevenlabsVoiceId;
      const current = voices.find((v) => v.id === value);
      body = (
        <>
          <span className="ss-k">
            {isHumain ? "HUMAIN" : "ElevenLabs"}
            {!isHumain && !primary ? " · احتياطي" : ""}
          </span>
          <select
            value={value}
            onChange={(e) => change(isHumain ? { humainVoiceId: e.target.value } : { elevenlabsVoiceId: e.target.value })}
            aria-label={`صوت ${isHumain ? "HUMAIN" : "ElevenLabs"}`}
            data-testid={`select-voice-${id}`}
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <small style={{ marginTop: 6 }}>{current?.description ?? ""}</small>
        </>
      );
    }
    return (
      <div className={`ss-node${primary ? " is-primary" : ""}${isPlaying ? " is-playing" : ""}`} data-testid={`voice-node-${id}`}>
        {primary && (
          <span className="ss-badge">
            <Pill tone="is-info">الأساسي</Pill>
          </span>
        )}
        {body}
        <div className="ss-wave" aria-hidden>
          {WAVE.map((i) => (
            <i key={i} style={{ animationDelay: `${i * 0.05}s` }} />
          ))}
        </div>
        {id !== "google" && (
          <div className="ss-node-foot">
            <button
              type="button"
              className="ss-play"
              disabled={!ready || sample.isPending}
              onClick={() => (isPlaying && !sample.isPending ? stopAudio() : sample.mutate(id))}
              aria-label={`${isPlaying && !sample.isPending ? "إيقاف عينة" : "استمع إلى عينة"} ${NODE_NAMES[id]}`}
              data-testid={`button-sample-${id}`}
            >
              <i aria-hidden>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="#fff">
                  {isPlaying && !sample.isPending ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
                </svg>
              </i>
              {isPlaying ? (sample.isPending ? "جارٍ توليد العينة…" : "إيقاف العينة") : "استمع إلى عينة"}
            </button>
            <span className={`ss-key${ready ? "" : " is-missing"}`}>● {ready ? "المفتاح مضاف" : "المفتاح غير مضاف"}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <Section id="voice" kicker="الاستماع" title="صوت موجز الأخبار" keywords={[KW]}>
      <div className="ss-row" id="ss-voice">
        <div className="ss-t">
          <b>المزوّد الأساسي</b>
          <small>يقرأ موجز المقالات والأخبار. إن تعذّر، ينتقل تلقائيًا إلى التالي في السلسلة</small>
        </div>
      </div>
      {query.isLoading && (
        <div className="ss-row" role="status">
          <small className="ss-hint">جارٍ تحميل إعدادات الصوت…</small>
        </div>
      )}
      {query.isError && (
        <div className="ss-row" role="alert">
          <div className="ss-t">
            <small>تعذّر تحميل إعدادات الصوت.</small>
          </div>
          <button type="button" className="ss-btn is-ghost" onClick={() => query.refetch()}>
            إعادة المحاولة
          </button>
        </div>
      )}
      {settings && data && (
        <>
          <div className="ss-pad">
            <div className="ss-chips" role="radiogroup" aria-label="المزوّد الأساسي">
              {PROVIDER_CHIPS.filter((p) => p.id !== "gemini" || !!data.geminiVoices).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.primaryProvider === p.id}
                  className={`ss-chip${settings.primaryProvider === p.id ? " is-on" : ""}`}
                  onClick={() => change({ primaryProvider: p.id })}
                  data-testid={`chip-provider-${p.id}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="ss-chain">
            {chain.map((id, i) => (
              <Fragment key={id}>
                {i > 0 && (
                  <span className="ss-arrow" aria-hidden>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <path d="M15 6l-6 6 6 6" />
                    </svg>
                  </span>
                )}
                {renderNode(id, i)}
              </Fragment>
            ))}
          </div>
          <div className="ss-row">
            <small className="ss-hint">يُطبّق الاختيار عند تحميل الموجز الصوتي من جديد</small>
          </div>
        </>
      )}
    </Section>
  );
}
