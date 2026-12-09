import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  UserCheck,
} from "lucide-react";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { formatInteger, formatRiyadhDate } from "@/lib/publisherTokenDisplay";
import {
  BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS,
  BOT_PUBLISHER_TOKEN_MAX_EXPIRY_DAYS,
} from "@shared/botPublisherTokens";

export type PublisherTokenRecord = {
  id: string;
  userId: string;
  email: string;
  name: string;
  tokenPrefix: string;
  label: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  issuedByName?: string | null;
  publishedLast30Days?: number | null;
};

export type IssuedPublisherToken = {
  tokenId: string;
  token: string;
  tokenPrefix: string;
  user: { id: string; email: string; name: string };
  label: string | null;
  expiresAt: string;
};

type UserSuggestion = {
  email: string;
  name: string;
  role?: string | null;
};

const EXPIRY_PRESETS = [30, 90, 180, 365] as const;

function parsedExpiryDays(value: string): number | null {
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > BOT_PUBLISHER_TOKEN_MAX_EXPIRY_DAYS) return null;
  return days;
}

function previewExpiryDate(daysValue: string): string | null {
  const days = parsedExpiryDays(daysValue);
  if (days == null) return null;
  const target = new Date(Date.now() + days * 86_400_000);
  return formatRiyadhDate(target);
}

function extractUserSuggestions(raw: unknown): UserSuggestion[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { users?: unknown }).users)
      ? (raw as { users: unknown[] }).users
      : [];
  const results: UserSuggestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const record = item as {
      email?: unknown;
      firstName?: unknown;
      lastName?: unknown;
      name?: unknown;
      role?: unknown;
    };
    const email = typeof record.email === "string" ? record.email.trim() : "";
    if (!email || email.endsWith("@phone.sabq.org")) continue;
    const fullName =
      typeof record.name === "string" && record.name.trim()
        ? record.name.trim()
        : [record.firstName, record.lastName].filter((part): part is string => typeof part === "string" && part.trim().length > 0).join(" ").trim();
    results.push({
      email,
      name: fullName || email,
      role: typeof record.role === "string" ? record.role : null,
    });
  }
  return results;
}

export function IssuePublisherTokenDialog({
  open,
  onOpenChange,
  existingAccounts,
  canSearchUsers,
  isPending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingAccounts: UserSuggestion[];
  canSearchUsers: boolean;
  isPending: boolean;
  onSubmit: (input: { email: string; label: string; expiresInDays: number }) => void;
}) {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [label, setLabel] = useState("");
  const [expiresInDays, setExpiresInDays] = useState(String(BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS));
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    if (!open) {
      setEmail("");
      setLabel("");
      setExpiresInDays(String(BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS));
      setShowSuggestions(false);
      setDebouncedQuery("");
    }
  }, [open]);

  useEffect(() => {
    const trimmed = email.trim();
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 220);
    return () => window.clearTimeout(timer);
  }, [email]);

  const remoteUsersQuery = useQuery({
    queryKey: ["/api/admin/users", "publisher-token-lookup", debouncedQuery],
    queryFn: () =>
      apiRequest(`/api/admin/users?query=${encodeURIComponent(debouncedQuery)}&limit=8`),
    enabled: open && canSearchUsers && debouncedQuery.length >= 2,
    retry: false,
    staleTime: 30_000,
  });

  const suggestions = useMemo(() => {
    const needle = email.trim().toLowerCase();
    const merged = new Map<string, UserSuggestion>();
    for (const account of existingAccounts) {
      merged.set(account.email.toLowerCase(), account);
    }
    for (const remote of extractUserSuggestions(remoteUsersQuery.data)) {
      const key = remote.email.toLowerCase();
      if (!merged.has(key)) merged.set(key, remote);
    }
    return Array.from(merged.values())
      .filter((item) => {
        if (!needle) return true;
        return item.email.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle);
      })
      .slice(0, 6);
  }, [email, existingAccounts, remoteUsersQuery.data]);

  const expiryPreview = previewExpiryDate(expiresInDays);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const days = parsedExpiryDays(expiresInDays);
    if (!email.trim() || isPending) return;
    if (days == null) {
      toast({
        title: "مدة غير صالحة",
        description: `اختر مدة بين يوم و${formatInteger(BOT_PUBLISHER_TOKEN_MAX_EXPIRY_DAYS)} يومًا.`,
        variant: "destructive",
      });
      return;
    }
    onSubmit({ email: email.trim(), label: label.trim(), expiresInDays: days });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="sm:max-w-lg">
        <DialogHeader className="pr-7 text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            إصدار توكن لحساب موجود
          </DialogTitle>
          <DialogDescription>
            يلتزم التوكن بصلاحيات الحساب المحدد ويظهر كاملًا مرة واحدة فقط بعد الإصدار.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="relative space-y-2">
            <Label htmlFor="publisher-token-email">بريد المستخدم</Label>
            <Input
              id="publisher-token-email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => window.setTimeout(() => setShowSuggestions(false), 150)}
              placeholder="name@example.com"
              dir="ltr"
              className="text-right"
              autoComplete="off"
              required
            />
            {showSuggestions && suggestions.length > 0 ? (
              <div
                className="absolute inset-x-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md"
                role="listbox"
                aria-label="حسابات مقترحة"
              >
                {suggestions.map((item) => (
                  <button
                    key={item.email}
                    type="button"
                    role="option"
                    aria-selected={email.trim().toLowerCase() === item.email.toLowerCase()}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-right text-sm hover:bg-accent"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      setEmail(item.email);
                      setShowSuggestions(false);
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <UserCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate font-medium">{item.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground" dir="ltr">
                      {item.email}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              يجب أن يكون الحساب موجودًا مسبقًا؛ يمكنك الاختيار من الاقتراحات أو كتابة البريد مباشرة.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="publisher-token-label">وصف التوكن</Label>
            <Input
              id="publisher-token-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="مثال: بوت نشر الأخبار — الإنتاج"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="publisher-token-expiry">مدة الصلاحية بالأيام</Label>
            <Input
              id="publisher-token-expiry"
              type="number"
              min="1"
              max={BOT_PUBLISHER_TOKEN_MAX_EXPIRY_DAYS}
              value={expiresInDays}
              onChange={(event) => setExpiresInDays(event.target.value)}
              dir="ltr"
              className="text-right"
              inputMode="numeric"
            />
            <div className="flex flex-wrap gap-1.5">
              {EXPIRY_PRESETS.map((days) => {
                const selected = expiresInDays === String(days);
                return (
                  <Button
                    key={days}
                    type="button"
                    size="sm"
                    variant={selected ? "default" : "outline"}
                    aria-pressed={selected}
                    aria-label={`${days} يومًا`}
                    onClick={() => setExpiresInDays(String(days))}
                  >
                    {formatInteger(days)} يوم
                  </Button>
                );
              })}
            </div>
            {expiryPreview ? (
              <p className="text-xs text-muted-foreground">ينتهي تقريبًا في: {expiryPreview}</p>
            ) : null}
          </div>

          <DialogFooter className="flex-row-reverse gap-2 pt-2 sm:justify-start">
            <Button type="submit" disabled={!email.trim() || isPending}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              إصدار التوكن
            </Button>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function IssuedTokenSecretDialog({
  issuedToken,
  onClose,
}: {
  issuedToken: IssuedPublisherToken | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [showToken, setShowToken] = useState(false);
  const [copiedMode, setCopiedMode] = useState<"raw" | "bearer" | null>(null);

  useEffect(() => {
    setShowToken(false);
    setCopiedMode(null);
  }, [issuedToken?.tokenId]);

  async function copyValue(mode: "raw" | "bearer") {
    if (!issuedToken?.token) return;
    const text = mode === "bearer" ? `Authorization: Bearer ${issuedToken.token}` : issuedToken.token;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      toast({
        title: mode === "bearer" ? "تم نسخ ترويسة Bearer" : "تم نسخ التوكن",
        description: "لم يُحفظ التوكن في المتصفح.",
      });
    } catch {
      toast({
        title: "تعذر النسخ",
        description: "أظهر التوكن ثم انسخه يدويًا من الحقل.",
        variant: "destructive",
      });
    }
  }

  return (
    <Dialog open={!!issuedToken} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        dir="rtl"
        className="border-emerald-300 sm:max-w-xl dark:border-emerald-800"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="pr-7 text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
            <KeyRound className="h-5 w-5" />
            التوكن الجديد — يظهر مرة واحدة
          </DialogTitle>
          <DialogDescription>
            احفظ هذه القيمة الآن في مدير الأسرار أو متغيرات البيئة؛ لن يمكن استرجاعها لاحقًا بعد إغلاق هذه النافذة.
          </DialogDescription>
        </DialogHeader>

        {issuedToken ? (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">{issuedToken.user.name || "—"}</span>
                <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                  {issuedToken.user.email}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{issuedToken.label || "بدون وصف"}</span>
                <span className="font-mono" dir="ltr">
                  {issuedToken.tokenPrefix}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="issued-publisher-token-value">قيمة التوكن</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="issued-publisher-token-value"
                  value={showToken ? issuedToken.token : "•".repeat(issuedToken.token.length)}
                  readOnly
                  dir="ltr"
                  className="font-mono text-xs"
                  aria-label="التوكن الجديد"
                />
                <Button type="button" variant="outline" onClick={() => setShowToken((value) => !value)}>
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  {showToken ? "إخفاء" : "إظهار"}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void copyValue("raw")}>
                {copiedMode === "raw" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copiedMode === "raw" ? "تم النسخ" : "نسخ التوكن"}
              </Button>
              <Button type="button" variant="outline" onClick={() => void copyValue("bearer")}>
                {copiedMode === "bearer" ? <Check className="h-4 w-4" /> : <Terminal className="h-4 w-4" />}
                {copiedMode === "bearer" ? "تم نسخ Bearer" : "نسخ كـ Bearer"}
              </Button>
            </div>

            {!copiedMode ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>تأكد من نسخ التوكن وحفظه قبل الإغلاق؛ ستبقى البادئة فقط ظاهرة في الجدول.</span>
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter className="flex-row-reverse gap-2 pt-2 sm:justify-start">
          <Button type="button" variant={copiedMode ? "default" : "outline"} onClick={onClose}>
            تم الحفظ، إغلاق
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TokenActionConfirmDialog({
  confirmation,
  isPending,
  onClose,
  onConfirm,
}: {
  confirmation: { action: "revoke" | "rotate"; token: PublisherTokenRecord } | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    id: string;
    action: "revoke" | "rotate";
    label?: string;
    expiresInDays?: number;
  }) => void;
}) {
  const { toast } = useToast();
  const [rotateLabel, setRotateLabel] = useState("");
  const [rotateDays, setRotateDays] = useState(String(BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS));

  useEffect(() => {
    if (confirmation?.action === "rotate") {
      setRotateLabel(confirmation.token.label ?? "");
      setRotateDays(String(BOT_PUBLISHER_TOKEN_DEFAULT_EXPIRY_DAYS));
    }
  }, [confirmation]);

  const isRevoke = confirmation?.action === "revoke";

  function handleConfirm(event: React.MouseEvent) {
    event.preventDefault();
    if (!confirmation || isPending) return;
    if (confirmation.action === "revoke") {
      onConfirm({ id: confirmation.token.id, action: "revoke" });
      return;
    }
    const days = parsedExpiryDays(rotateDays);
    if (days == null) {
      toast({
        title: "مدة غير صالحة",
        description: `اختر مدة بين يوم و${formatInteger(BOT_PUBLISHER_TOKEN_MAX_EXPIRY_DAYS)} يومًا.`,
        variant: "destructive",
      });
      return;
    }
    onConfirm({
      id: confirmation.token.id,
      action: "rotate",
      label: rotateLabel.trim() || undefined,
      expiresInDays: days,
    });
  }

  return (
    <AlertDialog open={!!confirmation} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader className="text-right sm:text-right">
          <AlertDialogTitle className="flex items-center gap-2">
            {isRevoke ? (
              <ShieldAlert className="h-5 w-5 text-destructive" />
            ) : (
              <RefreshCw className="h-5 w-5 text-primary" />
            )}
            {isRevoke ? "إبطال التوكن؟" : "تدوير التوكن؟"}
          </AlertDialogTitle>

          {confirmation ? (
            <div className="space-y-1 rounded-lg border bg-muted/40 p-3 text-right text-sm">
              <p className="font-medium text-foreground">{confirmation.token.name || "—"}</p>
              <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                <span className="block text-right">{confirmation.token.email}</span>
              </p>
              <p className="text-foreground">{confirmation.token.label || "بدون وصف"}</p>
              <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                <span className="block text-right">{confirmation.token.tokenPrefix}</span>
              </p>
            </div>
          ) : null}

          <AlertDialogDescription className="text-right">
            {isRevoke
              ? "سيُمنع هذا التوكن من العمل فورًا ولا يمكن التراجع عن الإبطال."
              : "سيُبطل التوكن الحالي ويصدر توكنًا جديدًا في خطوة واحدة. سيظهر التوكن الجديد مرة واحدة فقط."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {confirmation?.action === "rotate" ? (
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="rotate-token-label">وصف التوكن الجديد</Label>
              <Input
                id="rotate-token-label"
                value={rotateLabel}
                onChange={(event) => setRotateLabel(event.target.value)}
                placeholder="وصف التوكن"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rotate-token-expiry">مدة صلاحية التوكن الجديد بالأيام</Label>
              <Input
                id="rotate-token-expiry"
                type="number"
                min="1"
                max={BOT_PUBLISHER_TOKEN_MAX_EXPIRY_DAYS}
                value={rotateDays}
                onChange={(event) => setRotateDays(event.target.value)}
                dir="ltr"
                className="text-right"
                inputMode="numeric"
              />
              <div className="flex flex-wrap gap-1.5">
                {EXPIRY_PRESETS.map((days) => {
                  const selected = rotateDays === String(days);
                  return (
                    <Button
                      key={days}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      aria-pressed={selected}
                      onClick={() => setRotateDays(String(days))}
                    >
                      {formatInteger(days)} يوم
                    </Button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        <AlertDialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <AlertDialogAction
            disabled={isPending}
            className={
              isRevoke
                ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                : undefined
            }
            onClick={handleConfirm}
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isRevoke ? (
              "إبطال التوكن"
            ) : (
              "تدوير التوكن"
            )}
          </AlertDialogAction>
          <AlertDialogCancel disabled={isPending}>إلغاء</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
