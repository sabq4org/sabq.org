import { useEffect, useState, type ReactNode } from "react";
import { useDmsTopAdsVisibility } from "@/hooks/useDmsTopAdsVisibility";
import { useAnnouncement, useCelebration } from "./data";
import { ANNOUNCEMENT_TYPES, TOURNAMENTS, isAnnouncementLive } from "./model";
import { ICONS, Icon, useSettingsPage } from "./primitives";
import { useActiveTournamentCount } from "./TournamentsSection";

function riyadhTime() {
  return new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit" });
}

function useRiyadhClock() {
  const [t, setT] = useState(riyadhTime);
  useEffect(() => {
    const id = window.setInterval(() => setT(riyadhTime()), 15000);
    return () => window.clearInterval(id);
  }, []);
  return t;
}

interface VisibleItem {
  key: string;
  title: string;
  detail: string;
  on: boolean;
  bg: string;
  fg: string;
  icon: ReactNode;
  target: string;
}

/** بطاقة «ما يراه الزوار الآن»: عدّاد + قائمة + صفحة sabq.org مصغّرة قابلة للنقر. */
export function LiveSiteMap() {
  const { jumpTo } = useSettingsPage();
  const clock = useRiyadhClock();
  const { data: ann } = useAnnouncement();
  const { data: cel, years } = useCelebration();
  const { showTopAds, isLoading: adsLoading } = useDmsTopAdsVisibility();
  const { active } = useActiveTournamentCount();

  const annOn = isAnnouncementLive(ann);
  const adsOn = !adsLoading && showTopAds;
  const celOn = !!cel?.enabled;
  const tourOn = active.length > 0;
  const annType = ANNOUNCEMENT_TYPES[ann?.type ?? "info"];
  const firstTour = active[0] ?? TOURNAMENTS[0];

  const items: VisibleItem[] = [
    {
      key: "announcement",
      title: "التنبيه العام",
      detail: annOn ? `${(ann?.message ?? "").slice(0, 40)}…` : "متوقف · آخر نص محفوظ جاهز",
      on: annOn,
      bg: "#FFF6E5",
      fg: "#946000",
      icon: ICONS.announcement,
      target: "announcement",
    },
    {
      key: "ads",
      title: "إعلانات أعلى الصفحات",
      detail: adsOn ? "Leaderboard وMPU ظاهرة" : "مخفية في كل الصفحات",
      on: adsOn,
      bg: "#E6F4FD",
      fg: "#0B6FA8",
      icon: ICONS.ads,
      target: "ads",
    },
    {
      key: "tour",
      title: "بلوك البطولة",
      detail: tourOn ? active.map((t) => t.title).join("، ") : "لا يظهر أي بلوك",
      on: tourOn,
      bg: "#E8F6EF",
      fg: "#13734E",
      icon: ICONS.tournament,
      target: `tour-${firstTour.slug}`,
    },
    {
      key: "cel",
      title: "وضع الاحتفال",
      detail: celOn ? "الأرقام العائمة ظاهرة" : "متوقف",
      on: celOn,
      bg: "#F3ECFD",
      fg: "#8A4FD8",
      icon: ICONS.celebration,
      target: "celebration",
    },
  ];
  const liveCount = items.filter((i) => i.on).length;

  return (
    <div className="ss-hero" data-testid="system-settings-live-map">
      <div className="ss-live">
        <div className="ss-clock">
          <span className="ss-pulse" aria-hidden />
          مباشر من sabq.org · <span className="ss-num">{clock}</span> بتوقيت الرياض
        </div>
        <div className="ss-big">
          <strong className="ss-num" data-testid="text-live-count">
            {liveCount}
          </strong>
          <span>من {items.length} عناصر يراها الزوار الآن</span>
        </div>
        <div className="ss-vis">
          {items.map((i) => (
            <div className="ss-vrow" key={i.key}>
              <Icon bg={i.bg} fg={i.fg}>
                {i.icon}
              </Icon>
              <div className="ss-t">
                <b>{i.title}</b>
                <small>{i.detail}</small>
              </div>
              <span className={`ss-pill ${i.on ? "is-on" : "is-off"}`}>{i.on ? "ظاهر" : "متوقف"}</span>
              <button type="button" className="ss-jump" onClick={() => jumpTo(i.target)}>
                تعديل
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="ss-map">
        <div className="ss-browser">
          <div className="ss-bbar">
            <i />
            <i />
            <i />
            <span className="ss-url">sabq.org</span>
          </div>
          <div className="ss-site">
            <div className={`ss-cele${celOn ? " is-on" : ""}`} aria-hidden>
              {Array.from({ length: 12 }, (_, i) => (
                <span
                  key={i}
                  className="ss-num"
                  style={{ left: `${(i * 8.3 + 3) % 96}%`, fontSize: 14 + (i % 4) * 7, animationDelay: `${-i * 0.6}s` }}
                >
                  {years}
                </span>
              ))}
            </div>
            <button type="button" className="ss-slot" aria-label="مكان التنبيه العام" onClick={() => jumpTo("announcement")}>
              <div
                className={`ss-ann ${annOn ? "is-on" : "is-off"}`}
                style={annOn ? { background: annType.bg, color: annType.fg } : undefined}
              >
                {annOn ? (
                  <>
                    <b>{annType.label}</b>
                    <span className="ss-mq">
                      <span>{ann?.message}</span>
                    </span>
                  </>
                ) : null}
              </div>
              <span className="ss-lab">التنبيه العام</span>
            </button>
            <div className="ss-shead">
              <div className="ss-logo">
                <i />
                سبق
              </div>
              <div className="ss-navl">
                <i />
                <i />
                <i />
                <i />
              </div>
            </div>
            <button type="button" className="ss-slot" aria-label="مكان إعلان أعلى الصفحة" onClick={() => jumpTo("ads")}>
              <div className={`ss-lb ${adsOn ? "is-on" : "is-off"}`}>{adsOn ? "Leaderboard 728×90" : ""}</div>
              <span className="ss-lab">إعلان أعلى الصفحة · Leaderboard</span>
            </button>
            <button
              type="button"
              className="ss-slot"
              aria-label="مكان بلوك البطولة"
              onClick={() => jumpTo(`tour-${firstTour.slug}`)}
            >
              <div className={`ss-strip ${tourOn ? "is-on" : "is-off"}`}>
                {tourOn ? (
                  <>
                    <span className="ss-ball" />
                    {active[0].title}
                    <span className="ss-sc">مباشر</span>
                  </>
                ) : null}
              </div>
              <span className="ss-lab">بلوكات البطولات</span>
            </button>
            <div className="ss-body">
              <div className="ss-img" />
              <div className="ss-lines">
                <i />
                <i />
                <i />
                <i style={{ width: "70%" }} />
                <i />
                <i style={{ width: "55%" }} />
              </div>
            </div>
          </div>
        </div>
        <div className="ss-mini" aria-hidden>
          <div className="ss-mh" />
          <div className={`ss-mpu ${adsOn ? "is-on" : "is-off"}`}>MPU</div>
          <div className="ss-lines">
            <i />
            <i />
            <i style={{ width: "60%" }} />
          </div>
        </div>
        <div className="ss-maphint">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
          اضغط أي جزء في الصفحة المصغّرة لتنتقل إلى إعداده
        </div>
      </div>
    </div>
  );
}
