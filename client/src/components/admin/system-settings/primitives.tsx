import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { matchesSearch } from "./model";

/* ───────── سياق الصفحة: البحث، التعديلات غير المحفوظة، التأكيد، الانتقال ───────── */

interface DraftEntry {
  label: string;
  save: () => Promise<void>;
  reset: () => void;
}

interface ConfirmRequest {
  title: string;
  body: string;
  action: string;
  onConfirm: () => void;
}

interface SettingsPageCtx {
  query: string;
  setDraft: (id: string, entry: DraftEntry | null) => void;
  confirm: (req: ConfirmRequest) => void;
  jumpTo: (id: string) => void;
  openRequest: { id: string; n: number } | null;
}

const Ctx = createContext<SettingsPageCtx | null>(null);

export function useSettingsPage(): SettingsPageCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSettingsPage outside SettingsPageProvider");
  return v;
}

export function SettingsPageProvider({ query, children }: { query: string; children: ReactNode }) {
  const drafts = useRef(new Map<string, DraftEntry>());
  const [dirtyLabels, setDirtyLabels] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<ConfirmRequest | null>(null);
  const [openRequest, setOpenRequest] = useState<{ id: string; n: number } | null>(null);
  const { toast } = useToast();

  const refreshLabels = () => setDirtyLabels(Array.from(new Set(Array.from(drafts.current.values()).map((d) => d.label))));

  const setDraft = useCallback((id: string, entry: DraftEntry | null) => {
    if (entry) drafts.current.set(id, entry);
    else drafts.current.delete(id);
    refreshLabels();
  }, []);

  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(`ss-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("ss-flash");
    void el.offsetWidth;
    el.classList.add("ss-flash");
    setOpenRequest((prev) => ({ id, n: (prev?.n ?? 0) + 1 }));
  }, []);

  const saveAll = async () => {
    setSaving(true);
    const entries = Array.from(drafts.current.values());
    const results = await Promise.allSettled(entries.map((e) => e.save()));
    setSaving(false);
    const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    if (failed.length) {
      const msg = failed[0].reason instanceof Error ? failed[0].reason.message : "حاول مرة أخرى";
      toast({ title: "لم يُحفظ كل شيء", description: msg, variant: "destructive" });
    } else {
      toast({ title: "حُفظت التعديلات" });
    }
  };

  const resetAll = () => {
    Array.from(drafts.current.values()).forEach((d) => d.reset());
  };

  const value = useMemo<SettingsPageCtx>(
    () => ({ query, setDraft, confirm: setPending, jumpTo, openRequest }),
    [query, setDraft, jumpTo, openRequest],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div
        className={`ss-savebar${dirtyLabels.length ? " is-show" : ""}`}
        role="region"
        aria-label="تعديلات غير محفوظة"
        data-testid="system-settings-savebar"
      >
        <span>تعديلات غير محفوظة في: {dirtyLabels.join("، ")}</span>
        <button type="button" className="ss-btn is-ghost" onClick={resetAll} disabled={saving}>
          تراجع
        </button>
        <button
          type="button"
          className="ss-btn is-pri"
          onClick={saveAll}
          disabled={saving}
          data-testid="button-save-all-settings"
        >
          {saving ? "جارٍ الحفظ…" : "حفظ"}
        </button>
      </div>
      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent dir="rtl" className="rounded-[26px]">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
            <AlertDialogDescription>{pending?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogAction
              className="rounded-full bg-[#1E9BE6] hover:bg-[#1789cf]"
              onClick={() => {
                pending?.onConfirm();
                setPending(null);
              }}
              data-testid="button-confirm-setting"
            >
              {pending?.action}
            </AlertDialogAction>
            <AlertDialogCancel className="rounded-full">إلغاء</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Ctx.Provider>
  );
}

/** يسجّل نموذجًا فيه تعديل غير محفوظ في شريط الحفظ الموحّد. */
export function useDraft(id: string, label: string, dirty: boolean, save: () => Promise<void>, reset: () => void) {
  const { setDraft } = useSettingsPage();
  const fns = useRef({ save, reset });
  fns.current = { save, reset };
  useEffect(() => {
    setDraft(
      id,
      dirty ? { label, save: () => fns.current.save(), reset: () => fns.current.reset() } : null,
    );
  }, [id, label, dirty, setDraft]);
  useEffect(() => () => setDraft(id, null), [id, setDraft]);
}

/** يفتح لوحة التحرير عند الانتقال إليها من الخريطة. */
export function useOpenOnJump(id: string, open: () => void) {
  const { openRequest } = useSettingsPage();
  const cb = useRef(open);
  cb.current = open;
  useEffect(() => {
    if (openRequest?.id === id) cb.current();
  }, [openRequest, id]);
}

/** إشعار بعد حفظ مفتاح فوري مع زر «تراجع». */
export function useUndoToast() {
  const { toast } = useToast();
  return useCallback(
    (title: string, undo?: () => void) =>
      toast({
        title,
        action: undo ? (
          <ToastAction altText="تراجع" onClick={undo}>
            تراجع
          </ToastAction>
        ) : undefined,
      }),
    [toast],
  );
}

/* ───────── عناصر الواجهة ───────── */

export function Section({
  id,
  kicker,
  title,
  aside,
  keywords,
  children,
}: {
  id: string;
  kicker: string;
  title: string;
  aside?: ReactNode;
  keywords: string[];
  children: ReactNode;
}) {
  const { query } = useSettingsPage();
  // يبقى القسم مركّبًا ومخفيًا عند عدم المطابقة، حتى لا تضيع المسودات غير المحفوظة أثناء البحث.
  const hidden = !keywords.some((k) => matchesSearch(query, k));
  return (
    <section className="ss-sec" id={id} data-testid={`section-${id}`} hidden={hidden}>
      <div className="ss-sh">
        <div>
          <h2>{kicker}</h2>
          <p>{title}</p>
        </div>
        {aside}
      </div>
      <div className="ss-grp">{children}</div>
    </section>
  );
}

export function useMatches(keywords: string) {
  const { query } = useSettingsPage();
  return matchesSearch(query, keywords);
}

export function Pill({ tone, children }: { tone: "is-on" | "is-off" | "is-sch" | "is-info" | "is-bad"; children: ReactNode }) {
  return <span className={`ss-pill ${tone}`}>{children}</span>;
}

export function Switch({
  checked,
  onChange,
  busy,
  disabled,
  label,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  busy?: boolean;
  disabled?: boolean;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`ss-sw${busy ? " is-busy" : ""}`}
      disabled={disabled || busy}
      onClick={() => onChange(!checked)}
      data-testid={testId}
    />
  );
}

export function ExpandButton({
  open,
  onToggle,
  label,
  testId,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <button type="button" className="ss-more" aria-expanded={open} aria-label={label} onClick={onToggle} data-testid={testId}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}

export function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={`ss-exp${open ? " is-open" : ""}`}>
      <div>{open ? <div className="ss-in">{children}</div> : null}</div>
    </div>
  );
}

export function Icon({ bg, fg, children }: { bg: string; fg: string; children: ReactNode }) {
  return (
    <span className="ss-ico" style={{ background: bg, color: fg }} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

export const ICONS = {
  announcement: (
    <>
      <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" />
      <path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" />
    </>
  ),
  celebration: (
    <>
      <path d="M5.8 11.3 2 22l10.7-3.8" />
      <path d="M4 3h.01M22 8h.01M15 2h.01M22 20h.01M22 2l-2.2.7a2 2 0 0 0-1.3 2.4c.3 1-.2 2-1.2 2.3L15 8" />
      <path d="M11 13 5.8 11.3l6.9 6.9" />
    </>
  ),
  ads: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18" />
    </>
  ),
  tournament: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7 3 2-1 4h-4l-1-4z" />
    </>
  ),
  editor: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5M12 7v5l3 2" />
    </>
  ),
};
