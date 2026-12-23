/**
 * شعار TrendX الكتابي لأيقونات الشبكات في الفوتر. يأخذ لون النص المحيط،
 * ويظهر بألوان العلامة عند المرور أو التركيز على رابط يحمل الصنف `group`.
 */
export function TrendXIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 890 188" fill="currentColor" className={className} aria-hidden="true">
      <g className="transition-colors group-hover:text-[#002C6D] group-focus-visible:text-[#002C6D]">
        <path d="M0 0H189A52 52 0 0 1 208 100L183 75L196 69.5A19 19 0 0 0 189 33H0ZM57 56L90 33V188H57Z" />
        <path d="M273 0H395V33H306V78H395V110.5H306V155H405L428 188H273Z" />
        <path d="M428 0H461L552 131V0H620A94 94 0 0 1 620 188H607L585 155H620A61 61 0 0 0 620 33H585V188H552L461 57.5V188H428Z" />
        <path d="M839 0H885L751 188H707Z" />
      </g>
      <g className="transition-colors group-hover:text-[#5DC665] group-focus-visible:text-[#5DC665]">
        <path d="M123 65.5H151L273 188H227L155 116V188H123Z" />
        <path d="M711 0H755L784 40L761 72ZM836 110.5L890 188H844L812 143.5Z" />
      </g>
    </svg>
  );
}
