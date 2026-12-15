/** «Aa»-style icon for «إعدادات القراءة» (calm and static on purpose). */
export function ReadingIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19 9 5l5 14" />
      <path d="M6 14h6" />
      <path d="M15 19l3-8 3 8" />
      <path d="M16 16.5h4" />
    </svg>
  );
}
