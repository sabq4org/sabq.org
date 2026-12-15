// أجزاء مشتركة لصفحتي البطولة والنادي (/sports/league و /sports/club).
// النموذج المعتمد: https://claude.ai/artifact/JqoR6psDyztPZaT2PBXe6B
import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { apiRequest } from "@/lib/queryClient";
import { clubPath } from "@shared/sportsPages";

export type TeamRef = { id: number; name: string; logo: string; winner?: boolean | null };
export type StandingRow = {
  rank: number; team: TeamRef; played: number; win: number; draw: number; lose: number;
  goalsDiff: number; points: number; form: string | null;
};
export type Scorer = { rank: number; id: number; name: string; photo: string; team: TeamRef; goals: number; assists: number; matches: number };
export type Fixture = {
  id: number; date: string; round: string;
  status: { code: string; label: string; live: boolean; finished: boolean };
  venue: { name: string | null; city: string | null } | null;
  home: TeamRef; away: TeamRef; goals: { home: number | null; away: number | null };
};
export type NewsItem = { id: string; title: string; href: string; publishedAt: string | null };

const TZ = "Asia/Riyadh";
const LOC = "ar-SA-u-ca-gregory-nu-latn";
const DAY_F = new Intl.DateTimeFormat(LOC, { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const SHORT_F = new Intl.DateTimeFormat(LOC, { day: "numeric", month: "long", timeZone: TZ });
const FULL_F = new Intl.DateTimeFormat(LOC, { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
const TIME_F = new Intl.DateTimeFormat(LOC, { hour: "numeric", minute: "2-digit", timeZone: TZ });

function fmt(f: Intl.DateTimeFormat, iso: string | number | null | undefined): string {
  if (iso == null || iso === "") return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : f.format(d);
}
export const dayLabel = (iso: string) => fmt(DAY_F, iso);
export const shortDate = (iso: string | null) => fmt(SHORT_F, iso);
export const fullDate = (iso: string | null) => fmt(FULL_F, iso);
export const timeLabel = (iso: string | number) => fmt(TIME_F, iso);
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** شعار نادٍ أو بطولة من المصدر، وحرفه الأول إن تعذّر تحميله. */
export function Logo({ src, name, size = "" }: { src?: string | null; name: string; size?: "" | "md" }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <span className="spg-lgx" aria-hidden="true">{name.replace(/^ال/, "").charAt(0)}</span>;
  }
  return <img className={`spg-lg ${size}`} src={src} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

export function initials(name: string): string {
  return name.replace(/\./g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0)).join("");
}

/** صورة اللاعب من المصدر، وإلا الحرفان الأولان. */
export function PlayerAvatar({ src, name }: { src?: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="spg-av">
      {src && !broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} /> : initials(name)}
    </span>
  );
}

export function ClubLink({ team, className }: { team: TeamRef; className?: string }) {
  return (
    <Link href={clubPath(team.id)} className={className}>
      <Logo src={team.logo} name={team.name} />
      {team.name}
    </Link>
  );
}

/** صف مباراة: المضيف يمينًا، والنتيجة داخل LTR «الضيف - المضيف» فيلاصق كل رقم فريقه. */
export function MatchRow({ f, meta }: { f: Fixture; meta?: React.ReactNode }) {
  const played = f.status.finished || f.status.live;
  return (
    <div className="spg-m">
      <ClubLink team={f.home} className="h" />
      {played ? (
        <span className="sc"><span className="ltr">{f.goals.away ?? 0} - {f.goals.home ?? 0}</span></span>
      ) : (
        <span className="sc t">{f.status.code === "PST" ? "مؤجلة" : timeLabel(f.date)}</span>
      )}
      <Link href={clubPath(f.away.id)} className="a">
        {f.away.name}
        <Logo src={f.away.logo} name={f.away.name} />
      </Link>
      {meta ? <span className="meta">{meta}</span> : null}
    </div>
  );
}

export function FormDots({ form }: { form: string | null }) {
  const list = (form || "").slice(-5).split("").filter(Boolean);
  if (!list.length) return null;
  return <span className="spg-frm" aria-label={`آخر النتائج: ${list.join(" ")}`}>{list.map((x, i) => <b key={i} className={x} />)}</span>;
}

/** «كشّاف»: بوت صفحات البطولات والأندية، يعلن وقت آخر تحديث للبيانات. */
export function ScoutBot({ text, updatedAt }: { text: string; updatedAt?: number }) {
  return (
    <div className="spg-bot">
      <img src="/desk-assets/mascots/scout.webp" alt="" />
      <p>
        <b>كشّاف</b> {text}
        {updatedAt ? ` آخر تحديث ${timeLabel(updatedAt)}.` : ""}
      </p>
    </div>
  );
}

/** «تابع»: يتابع الاسم كلمةً مفتاحية (نظام المتابعة القائم)، كما في صفحات الكيانات. */
export function FollowButton({ keyword, label }: { keyword: string; label: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery<Array<{ tagId: string; tagName: string }>>({
    queryKey: ["/api/user/followed-keywords"],
    enabled: !!user,
  });
  const list = Array.isArray(data) ? data : [];
  const tag = list.find((k) => k.tagName === keyword);
  const follow = useMutation({
    mutationFn: () =>
      tag
        ? apiRequest(`/api/keywords/unfollow/${tag.tagId}`, { method: "DELETE" })
        : apiRequest("/api/keywords/follow", {
            method: "POST",
            body: JSON.stringify({ keyword }),
            headers: { "Content-Type": "application/json" },
          }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/user/followed-keywords"] }),
  });
  if (!user) return <Link href="/login" className="spg-btn p">{label}</Link>;
  return (
    <button type="button" className={`spg-btn ${tag ? "done" : "p"}`} disabled={follow.isPending} onClick={() => follow.mutate()}>
      {tag ? "تتابعه ✓" : label}
    </button>
  );
}

/** أخبار سبق من قسم الرياضة فقط بعبارة في العنوان. */
export function SportsNews({ q, club, title, note, limit = 5 }: { q: string; club?: number; title: string; note?: string; limit?: number }) {
  const params = new URLSearchParams({ q, limit: String(limit) });
  if (club) params.set("club", String(club));
  const { data } = useQuery<{ articles: NewsItem[] }>({
    queryKey: [`/api/sports-pages/news?${params.toString()}`],
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
  });
  const items = Array.isArray(data?.articles) ? data!.articles : [];
  if (!items.length) return null;
  return (
    <div className="spg-blk">
      <div className="spg-st"><h2>{title}</h2>{note ? <span>{note}</span> : null}</div>
      <div className="spg-grp">
        {items.map((a) => (
          <Link key={a.id} href={a.href} className="spg-nw">
            {a.title}
            <small>{shortDate(a.publishedAt)}</small>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ClubMesh({ teams, title }: { teams: TeamRef[]; title: string }) {
  if (!teams.length) return null;
  return (
    <div className="spg-blk">
      <div className="spg-st"><h2>{title}</h2></div>
      <div className="spg-grp">
        <div className="spg-mesh">
          {teams.map((t) => (
            <Link key={t.id} href={clubPath(t.id)} className="spg-chip">
              <Logo src={t.logo} name={t.name} />
              {t.name}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
