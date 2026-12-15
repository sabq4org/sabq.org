import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useTournamentBlockSettings, type TournamentBlockSlug } from "@/hooks/useTournamentBlockSettings";
import {
  TOURNAMENTS,
  formatRiyadh,
  isoToLocalInput,
  localInputToIso,
  tournamentBlockStatus,
  windowTrack,
  type TournamentConfig,
} from "./model";
import { Expand, ExpandButton, Pill, Section, Switch, useDraft, useMatches, useOpenOnJump, useUndoToast } from "./primitives";

interface Team {
  id: number;
  name: string;
}

interface WindowDraft {
  startAt: string | null;
  endAt: string | null;
  champion: number | null;
}

const KW = (t: TournamentConfig) => `${t.title} ${t.championLabel} بطولة بلوك كاس دوري`;

function TournamentRow({ t }: { t: TournamentConfig }) {
  const block = useTournamentBlockSettings(t.slug);
  const undoToast = useUndoToast();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data: teamsData } = useQuery<{ teams: Team[] }>({ queryKey: [t.teamsEndpoint], staleTime: 10 * 60 * 1000 });
  const teams = Array.isArray(teamsData?.teams) ? teamsData.teams : [];

  const saved: WindowDraft = { startAt: block.startAt, endAt: block.endAt, champion: block.manualChampionTeamId };
  const [draft, setDraft] = useState<WindowDraft>(saved);
  const savedKey = JSON.stringify(saved);
  const dirty = JSON.stringify(draft) !== savedKey;
  const [lastKey, setLastKey] = useState(savedKey);
  useEffect(() => {
    if (savedKey !== lastKey) {
      if (JSON.stringify(draft) === lastKey) setDraft(saved);
      setLastKey(savedKey);
    }
  }, [savedKey]);

  useOpenOnJump(`tour-${t.slug}`, () => setOpen(true));

  const invalidWindow = !!(draft.startAt && draft.endAt && Date.parse(draft.startAt) >= Date.parse(draft.endAt));

  useDraft(
    `tour-${t.slug}`,
    "البطولات",
    dirty,
    async () => {
      if (invalidWindow) throw new Error(`${t.title}: تاريخ البدء يجب أن يسبق تاريخ الانتهاء`);
      await block.saveAsync({ startAt: draft.startAt, endAt: draft.endAt, manualChampionTeamId: draft.champion });
    },
    () => setDraft(saved),
  );

  const matches = useMatches(KW(t));
  if (!matches) return null;

  const st = tournamentBlockStatus(block.visible, block.startAt, block.endAt);
  const championName =
    block.manualChampionTeamId == null
      ? "تلقائي"
      : teams.find((x) => x.id === block.manualChampionTeamId)?.name ?? "مُعيَّن يدويًا";
  const win =
    !block.startAt && !block.endAt
      ? "بلا قيد زمني"
      : `${block.startAt ? `من ${formatRiyadh(block.startAt)}` : "فوري"} · ${block.endAt ? `حتى ${formatRiyadh(block.endAt)}` : "بلا نهاية"}`;
  const track = windowTrack(block.startAt, block.endAt);

  const flip = async (next: boolean) => {
    try {
      await block.saveAsync({ visible: next });
      undoToast(next ? `${t.title}: يظهر` : `${t.title}: أُخفي`, () => block.save({ visible: !next }));
    } catch (e) {
      toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <>
      <div className="ss-row" id={`ss-tour-${t.slug}`} data-testid={`row-tournament-${t.slug}`}>
        <span className="ss-crest" style={{ background: t.crest.bg, color: t.crest.fg }} aria-hidden>
          {t.crest.text}
        </span>
        <div className="ss-t">
          <b>{t.title}</b>
          <small>
            {t.where} · {win} · البطل: {championName}
          </small>
          <div
            className="ss-track"
            title={`نافذة الظهور: ${win}`}
            aria-label={`نافذة الظهور: ${win}`}
            role="img"
          >
            <i
              style={{
                insetInlineStart: `${track.start}%`,
                insetInlineEnd: `${100 - track.end}%`,
                background: block.visible ? t.crest.fg : "#D5DEE7",
                opacity: block.visible ? 0.55 : 1,
              }}
            />
            {draft.startAt || draft.endAt ? <span className="ss-now" style={{ insetInlineStart: `${track.now}%` }} /> : null}
          </div>
        </div>
        <Pill tone={st.tone}>{st.label}</Pill>
        <ExpandButton
          open={open}
          onToggle={() => setOpen((o) => !o)}
          label={`ضبط ${t.title}`}
          testId={`button-expand-${t.slug}`}
        />
        <Switch
          checked={block.visible}
          onChange={flip}
          busy={block.isSaving}
          disabled={block.isLoading}
          label={`إظهار ${t.title}`}
          testId={`switch-${t.slug}-visibility`}
        />
      </div>
      <Expand open={open}>
        <div className="ss-two">
          <label className="ss-f">
            يظهر من
            <input
              type="datetime-local"
              value={isoToLocalInput(draft.startAt)}
              onChange={(e) => setDraft({ ...draft, startAt: localInputToIso(e.target.value) })}
              data-testid={`input-${t.slug}-start`}
            />
          </label>
          <label className="ss-f">
            يختفي بعد
            <input
              type="datetime-local"
              value={isoToLocalInput(draft.endAt)}
              onChange={(e) => setDraft({ ...draft, endAt: localInputToIso(e.target.value) })}
              data-testid={`input-${t.slug}-end`}
            />
          </label>
        </div>
        {invalidWindow && <p className="ss-err">تاريخ البدء يجب أن يسبق تاريخ الانتهاء.</p>}
        <label className="ss-f">
          {t.championLabel}
          <select
            value={draft.champion == null ? "auto" : String(draft.champion)}
            onChange={(e) => setDraft({ ...draft, champion: e.target.value === "auto" ? null : Number(e.target.value) })}
            data-testid={`select-${t.slug}-champion`}
          >
            <option value="auto">تلقائي (من نتيجة النهائي أو ختام البطولة)</option>
            {teams.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <div className="ss-acts">
          {(draft.startAt || draft.endAt) && (
            <button type="button" className="ss-btn is-ghost" onClick={() => setDraft({ ...draft, startAt: null, endAt: null })}>
              إلغاء قيود التوقيت
            </button>
          )}
        </div>
        <span className="ss-hint">الحقل الفارغ يعني فوريًا وبلا حد. الإطفاء يخفي البلوك فورًا دون رفع تحديث للمتاجر.</span>
      </Expand>
    </>
  );
}

export function useActiveTournamentCount() {
  const bySlug: Record<TournamentBlockSlug, ReturnType<typeof useTournamentBlockSettings>> = {
    "pro-league": useTournamentBlockSettings("pro-league"),
    "world-cup": useTournamentBlockSettings("world-cup"),
    "kings-cup": useTournamentBlockSettings("kings-cup"),
    "asian-cup": useTournamentBlockSettings("asian-cup"),
    "gulf-cup": useTournamentBlockSettings("gulf-cup"),
  };
  const loading = TOURNAMENTS.some((t) => bySlug[t.slug].isLoading);
  const active = TOURNAMENTS.filter((t) => {
    const b = bySlug[t.slug];
    return tournamentBlockStatus(b.visible, b.startAt, b.endAt).status === "active";
  });
  return { loading, active };
}

export function TournamentsSection() {
  const { active, loading } = useActiveTournamentCount();
  return (
    <Section
      id="tournaments"
      kicker="الرياضة"
      title="بلوكات البطولات"
      keywords={TOURNAMENTS.map(KW)}
      aside={
        <Pill tone="is-info">
          {loading ? "…" : <span className="ss-num">{active.length}</span>}&nbsp;من {TOURNAMENTS.length} يظهر
        </Pill>
      }
    >
      {TOURNAMENTS.map((t) => (
        <TournamentRow key={t.slug} t={t} />
      ))}
    </Section>
  );
}
