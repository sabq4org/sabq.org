import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// أحجام الخط المخصّصة في tailwind.config.ts (text-caption و text-meta) يجب أن
// يعرفها tailwind-merge كأحجام لا كألوان، وإلا حذف أحدهما لون النص أو الحجم عند الدمج.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["caption", "meta"] }],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
