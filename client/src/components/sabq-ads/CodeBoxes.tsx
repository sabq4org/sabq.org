/**
 * خانات رمز الدخول الست (دخول المعلنين وتسجيلهم): تقبل الأرقام العربية واللصق، وتتحقق تلقائيًا عند آخر رقم.
 */
import { forwardRef, useImperativeHandle, useRef, type ClipboardEvent, type KeyboardEvent } from "react";

export const EMPTY_CODE = ["", "", "", "", "", ""];

export const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));

export interface CodeBoxesHandle {
  focusFirst(): void;
}

interface Props {
  digits: string[];
  onChange(digits: string[]): void;
  /** يُستدعى حين تكتمل الأرقام الست. */
  onComplete(code: string): void;
  disabled?: boolean;
  label?: string;
}

export const CodeBoxes = forwardRef<CodeBoxesHandle, Props>(function CodeBoxes({ digits, onChange, onComplete, disabled, label = "رمز الدخول" }, ref) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  useImperativeHandle(ref, () => ({ focusFirst: () => boxes.current[0]?.focus() }), []);

  function fillFrom(v: string) {
    const d = v.slice(0, 6).split("");
    const next = [0, 1, 2, 3, 4, 5].map((k) => d[k] ?? "");
    onChange(next);
    boxes.current[Math.min(d.length, 5)]?.focus();
    if (d.length === 6) onComplete(d.join(""));
  }
  function setDigit(i: number, raw: string) {
    const v = toLatinDigits(raw).replace(/\D/g, "");
    if (v.length > 1) {
      fillFrom(v);
      return;
    }
    const next = [...digits];
    next[i] = v;
    onChange(next);
    if (v && i < 5) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) onComplete(next.join(""));
  }
  function onKey(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
  }
  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const v = toLatinDigits(e.clipboardData.getData("text")).replace(/\D/g, "");
    if (v) {
      e.preventDefault();
      fillFrom(v);
    }
  }

  return (
    <div className="codein" role="group" aria-label={label}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`الرقم ${i + 1}`}
          maxLength={6}
          onChange={(e) => setDigit(i, e.currentTarget.value)}
          onKeyDown={(e) => onKey(i, e)}
          onPaste={onPaste}
          disabled={disabled}
          data-testid={`code-digit-${i}`}
        />
      ))}
    </div>
  );
});

/** مسار الرجوع بعد الدخول أو التسجيل: صفحات «أعلن معنا» فقط، حتى لا يصير الرابط تحويلًا لموقع آخر. */
export function safeAdvertiseNext(raw: string | null | undefined, fallback: string): string {
  const v = String(raw ?? "");
  return /^\/advertise(\/[A-Za-z0-9/_-]*)?(\?[A-Za-z0-9=&%._~:/-]*)?$/.test(v) && !v.startsWith("//") ? v : fallback;
}
