import { useEffect, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useDmsTopAdsVisibility } from "@/hooks/useDmsTopAdsVisibility";
import { useAnnouncement, useCelebration } from "./data";
import {
  ANNOUNCEMENT_DURATIONS,
  ANNOUNCEMENT_TYPES,
  computeAnnouncementExpiry,
  formatRiyadh,
  isAnnouncementLive,
  isoToLocalInput,
  localInputToIso,
  type AnnouncementData,
  type AnnouncementDuration,
  type AnnouncementType,
} from "./model";
import {
  Expand,
  ExpandButton,
  ICONS,
  Icon,
  Pill,
  Section,
  Switch,
  useDraft,
  useMatches,
  useOpenOnJump,
  useSettingsPage,
  useUndoToast,
} from "./primitives";

const KW_ANN = "التنبيه العام شريط رسالة اعلان داخلي تحذير عاجل";
const KW_CEL = "وضع الاحتفال الذكرى 19 تاسيس سبق ارقام عائمة";
const KW_ADS = "اعلانات اعلى الصفحات DMS Leaderboard MPU اعلان";

interface Draft {
  message: string;
  type: AnnouncementType;
  durationType: AnnouncementDuration;
  customExpiresAt: string | null;
}

function draftFrom(a: AnnouncementData | null): Draft {
  return {
    message: a?.message ?? "",
    type: a?.type ?? "info",
    durationType: a?.durationType ?? "never",
    customExpiresAt: a?.durationType === "custom" ? a?.expiresAt ?? null : null,
  };
}

function sameDraft(a: Draft, b: Draft) {
  return (
    a.message === b.message &&
    a.type === b.type &&
    a.durationType === b.durationType &&
    (a.durationType !== "custom" || a.customExpiresAt === b.customExpiresAt)
  );
}

function AnnouncementRow() {
  const { data, save } = useAnnouncement();
  const { confirm } = useSettingsPage();
  const undoToast = useUndoToast();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const saved = draftFrom(data);
  const [draft, setDraft] = useState<Draft>(saved);
  const dirty = !sameDraft(draft, saved);

  // تحدّث المسودة من الخادم ما دام لا يوجد تعديل محلي.
  const savedKey = JSON.stringify(saved);
  const [lastKey, setLastKey] = useState(savedKey);
  useEffect(() => {
    if (savedKey !== lastKey) {
      if (!dirty || sameDraft(draft, JSON.parse(lastKey))) setDraft(saved);
      setLastKey(savedKey);
    }
  }, [savedKey]);

  useOpenOnJump("announcement", () => setOpen(true));

  const payload = (d: Draft, isActive: boolean): AnnouncementData => ({
    message: d.message.trim(),
    type: d.type,
    isActive,
    durationType: d.durationType,
    expiresAt: computeAnnouncementExpiry(d.durationType, d.customExpiresAt),
  });

  const validate = (d: Draft) => {
    if (!d.message.trim()) throw new Error("اكتب نص التنبيه أولًا");
    if (d.durationType === "custom" && !d.customExpiresAt) throw new Error("حدّد تاريخ انتهاء التنبيه");
  };

  useDraft(
    "announcement",
    "التنبيه",
    dirty,
    async () => {
      validate(draft);
      await save.mutateAsync(payload(draft, !!data?.isActive));
    },
    () => setDraft(saved),
  );

  const live = isAnnouncementLive(data);
  const expired = !!data?.isActive && !live;
  const t = ANNOUNCEMENT_TYPES[draft.type] ?? ANNOUNCEMENT_TYPES.info;
  const savedType = ANNOUNCEMENT_TYPES[saved.type] ?? ANNOUNCEMENT_TYPES.info;

  const setActive = (next: boolean) => {
    const before = data;
    const run = async () => {
      try {
        if (next) validate(draft);
        await save.mutateAsync(next ? payload(draft, true) : { ...(data ?? payload(draft, false)), isActive: false });
        undoToast(next ? "نُشر التنبيه لكل الزوار" : "أُوقف التنبيه", before ? () => save.mutate(before) : undefined);
      } catch (e) {
        toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
        if (next) setOpen(true);
      }
    };
    if (next) {
      confirm({
        title: "نشر التنبيه لكل الزوار؟",
        body: "سيظهر الشريط أعلى كل صفحات سبق فورًا. راجع النص في المعاينة قبل النشر.",
        action: "نشر التنبيه",
        onConfirm: run,
      });
    } else run();
  };

  if (!useMatches(KW_ANN)) return null;

  return (
    <>
      <div className="ss-row" id="ss-announcement">
        <Icon bg="#FFF6E5" fg="#946000">{ICONS.announcement}</Icon>
        <div className="ss-t">
          <b>التنبيه العام</b>
          <small>
            {savedType.label} · {ANNOUNCEMENT_DURATIONS[saved.durationType]}
            {data?.isActive && data.expiresAt ? ` · ينتهي ${formatRiyadh(data.expiresAt)}` : ""}
          </small>
        </div>
        <Pill tone={live ? "is-on" : expired ? "is-sch" : "is-off"}>
          {live ? "ظاهر للزوار" : expired ? "انتهت مدته" : "متوقف"}
        </Pill>
        <ExpandButton open={open} onToggle={() => setOpen((o) => !o)} label="تحرير التنبيه" testId="button-expand-announcement" />
        <Switch
          checked={!!data?.isActive}
          onChange={setActive}
          busy={save.isPending}
          disabled={!data}
          label="تفعيل التنبيه العام"
          testId="switch-announcement-active"
        />
      </div>
      <Expand open={open}>
        <div className="ss-prev" style={{ background: t.bg, color: t.fg }} data-testid="announcement-preview">
          <span className="ss-pill" style={{ background: "#fff", color: t.fg }}>
            {t.label}
          </span>
          <span style={{ flex: 1 }}>{draft.message.trim() || "اكتب نص التنبيه…"}</span>
        </div>
        <label className="ss-f">
          نص التنبيه
          <textarea
            value={draft.message}
            maxLength={500}
            onChange={(e) => setDraft({ ...draft, message: e.target.value })}
            placeholder="اكتب نص التنبيه الذي يظهر أعلى صفحات الموقع…"
            data-testid="textarea-announcement-message"
          />
          <span className="ss-cnt">
            <span className="ss-num">{draft.message.length}</span> حرفًا
          </span>
        </label>
        <div className="ss-f">
          <span>نوع التنبيه</span>
          <div className="ss-chips" role="radiogroup" aria-label="نوع التنبيه">
            {(Object.keys(ANNOUNCEMENT_TYPES) as AnnouncementType[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={draft.type === k}
                className={`ss-chip${draft.type === k ? " is-on" : ""}`}
                onClick={() => setDraft({ ...draft, type: k })}
                data-testid={`chip-announcement-type-${k}`}
              >
                <span className="ss-dot" style={{ background: ANNOUNCEMENT_TYPES[k].fg }} />
                {ANNOUNCEMENT_TYPES[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="ss-f">
          <span>مدة العرض</span>
          <div className="ss-chips" role="radiogroup" aria-label="مدة العرض">
            {(Object.keys(ANNOUNCEMENT_DURATIONS) as AnnouncementDuration[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={draft.durationType === k}
                className={`ss-chip${draft.durationType === k ? " is-on" : ""}`}
                onClick={() => setDraft({ ...draft, durationType: k })}
                data-testid={`chip-announcement-duration-${k}`}
              >
                {ANNOUNCEMENT_DURATIONS[k]}
              </button>
            ))}
          </div>
          <span className="ss-hint">تبدأ المدة من لحظة الحفظ، وبعدها يختفي الشريط تلقائيًا.</span>
        </div>
        <label className="ss-f" hidden={draft.durationType !== "custom"}>
          ينتهي في
          <input
            type="datetime-local"
            value={isoToLocalInput(draft.customExpiresAt)}
            onChange={(e) => setDraft({ ...draft, customExpiresAt: localInputToIso(e.target.value) })}
            data-testid="input-announcement-expires"
          />
        </label>
      </Expand>
    </>
  );
}

function CelebrationRow() {
  const { data, years, save } = useCelebration();
  const undoToast = useUndoToast();
  const { toast } = useToast();
  if (!useMatches(KW_CEL)) return null;
  const on = !!data?.enabled;
  const flip = async (next: boolean) => {
    try {
      await save.mutateAsync(next);
      undoToast(next ? "شُغّل وضع الاحتفال" : "أُوقف وضع الاحتفال", () => save.mutate(!next));
    } catch (e) {
      toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };
  return (
    <div className="ss-row" id="ss-celebration">
      <Icon bg="#F3ECFD" fg="#8A4FD8">{ICONS.celebration}</Icon>
      <div className="ss-t">
        <b>
          وضع الاحتفال · الذكرى <span className="ss-num">{years}</span>
        </b>
        <small>أرقام عائمة في خلفية صفحات الويب احتفالًا بتأسيس سبق</small>
      </div>
      <Pill tone={on ? "is-on" : "is-off"}>{on ? "مفعّل" : "متوقف"}</Pill>
      <Switch
        checked={on}
        onChange={flip}
        busy={save.isPending}
        disabled={!data}
        label="تفعيل وضع الاحتفال"
        testId="switch-celebration-mode"
      />
    </div>
  );
}

function AdsRow() {
  const ads = useDmsTopAdsVisibility();
  const { confirm } = useSettingsPage();
  const undoToast = useUndoToast();
  const { toast } = useToast();
  if (!useMatches(KW_ADS)) return null;
  const set = async (next: boolean) => {
    try {
      await ads.setShowTopAdsAsync(next);
      undoToast(next ? "ظهرت إعلانات أعلى الصفحات" : "أُخفيت إعلانات أعلى الصفحات", () => ads.setShowTopAds(!next));
    } catch (e) {
      toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };
  return (
    <div className="ss-row" id="ss-ads">
      <Icon bg="#E6F4FD" fg="#0B6FA8">{ICONS.ads}</Icon>
      <div className="ss-t">
        <b>إعلانات أعلى الصفحات</b>
        <small>
          إعلان DMS تحت الترويسة: Leaderboard لسطح المكتب وMPU للجوال، في الرئيسية والمقالات والأقسام والرأي
        </small>
      </div>
      <Pill tone={ads.showTopAds ? "is-on" : "is-off"}>{ads.showTopAds ? "ظاهرة" : "مخفية"}</Pill>
      <Switch
        checked={ads.showTopAds}
        onChange={(next) =>
          next
            ? set(true)
            : confirm({
                title: "إخفاء إعلانات أعلى الصفحات؟",
                body: "سيختفي الإعلان البارز من كل صفحات الموقع على الجوال وسطح المكتب فورًا، وهو مساحة إعلانية مدفوعة.",
                action: "إخفاء الإعلانات",
                onConfirm: () => set(false),
              })
        }
        busy={ads.isSaving}
        disabled={ads.isLoading}
        label="إظهار إعلانات أعلى الصفحات"
        testId="switch-dms-top-ads"
      />
    </div>
  );
}

export function VisitorsSection() {
  return (
    <Section id="visitors" kicker="الواجهة العامة" title="ما يراه الزوار" keywords={[KW_ANN, KW_CEL, KW_ADS]}>
      <AnnouncementRow />
      <CelebrationRow />
      <AdsRow />
    </Section>
  );
}
