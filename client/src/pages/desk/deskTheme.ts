// نظام سمات «مكتب سبق» على الويب: 10 لوحات لونية متدرّجة بتباين AA/AAA،
// كل سمة تدعم الوضعين الفاتح والداكن مع حفظ الاختيار محليًا.

export const DESK_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap";

export type DeskPaletteId =
  | "sabq"
  | "sage-green"
  | "baby-blue"
  | "lavender-mist"
  | "mint-breeze"
  | "rose-blush"
  | "sage-meadow"
  | "indigo-dusk"
  | "lavender-haze"
  | "amber-glow";

export interface DeskPaletteMeta {
  id: DeskPaletteId;
  name: string;
  subtitle: string;
  /** 5 درجات ممثلة للوحة: 100 · 300 · 500 · 700 · 900 */
  swatches: [string, string, string, string, string];
  light: Record<string, string>;
  dark: Record<string, string>;
}

export const DESK_PALETTES: readonly DeskPaletteMeta[] = [
  {
    id: "sabq",
    name: "حجر سبق",
    subtitle: "الافتراضي · أزرق سبق وحجر دافئ",
    swatches: ["#E6F4FD", "#93D3F8", "#1E9BE6", "#0B6FA8", "#27241D"],
    light: {
      "--bg": "#F7F4EE",
      "--paper": "#FFFFFF",
      "--ink": "#27241D",
      "--ink2": "#56524B",
      "--ink3": "#6F6B63",
      "--line": "#ECE7DD",
      "--line2": "#DAD6CD",
      "--tint": "#EFEBE2",
      "--blue": "#1E9BE6",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(30,155,230,.28)",
      "--blue-ring": "rgba(30,155,230,.55)",
      "--blue-halo": "rgba(30,155,230,.10)",
      "--soft": "#E6F4FD",
      "--link": "#0B6FA8",
      "--floor": "#F3EFE7",
      "--floor-dot": "rgba(111,107,99,.22)",
      "--rowhover": "#FCFBF8",
      "--bubbleme": "#EAF7FF",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#FBFDFF",
    },
    dark: {
      "--bg": "#151412",
      "--paper": "#1E1D1A",
      "--ink": "#F4F1EA",
      "--ink2": "#B8B3A8",
      "--ink3": "#8B867C",
      "--line": "#2D2B26",
      "--line2": "#3D3A33",
      "--tint": "#272520",
      "--blue": "#2BA6F0",
      "--blue-ink": "#071622",
      "--blue-shadow": "rgba(43,166,240,.28)",
      "--blue-ring": "rgba(43,166,240,.55)",
      "--blue-halo": "rgba(43,166,240,.12)",
      "--soft": "rgba(43,166,240,.14)",
      "--link": "#5CC0FF",
      "--floor": "#191815",
      "--floor-dot": "rgba(184,179,168,.16)",
      "--rowhover": "#24221E",
      "--bubbleme": "rgba(43,166,240,.16)",
      "--lblbg": "rgba(30,29,26,.94)",
      "--unreadbg": "rgba(43,166,240,.08)",
    },
  },
  {
    id: "sage-green",
    name: "الميرمية",
    subtitle: "Sage Green · أخضر نباتي هادئ",
    swatches: ["#E7F4E1", "#A8CBA0", "#6AA565", "#3F7A3D", "#214B21"],
    light: {
      "--bg": "#F4FBF2",
      "--paper": "#FFFFFF",
      "--ink": "#1A351B",
      "--ink2": "#3D5B3E",
      "--ink3": "#5B755B",
      "--line": "#E1F0DC",
      "--line2": "#C9E2C1",
      "--tint": "#EBF6E7",
      "--blue": "#3F7A3D",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(63,122,61,.26)",
      "--blue-ring": "rgba(82,146,79,.55)",
      "--blue-halo": "rgba(82,146,79,.11)",
      "--soft": "#E7F4E1",
      "--link": "#30612F",
      "--floor": "#EDF7E9",
      "--floor-dot": "rgba(63,122,61,.20)",
      "--rowhover": "#F8FCF6",
      "--bubbleme": "#E7F4E1",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F7FCF5",
    },
    dark: {
      "--bg": "#101711",
      "--paper": "#172118",
      "--ink": "#ECF6EA",
      "--ink2": "#B4CCB2",
      "--ink3": "#86A385",
      "--line": "#243426",
      "--line2": "#314734",
      "--tint": "#1E2C20",
      "--blue": "#86B97D",
      "--blue-ink": "#0C1B0D",
      "--blue-shadow": "rgba(134,185,125,.24)",
      "--blue-ring": "rgba(134,185,125,.55)",
      "--blue-halo": "rgba(134,185,125,.12)",
      "--soft": "rgba(106,165,101,.16)",
      "--link": "#A8CBA0",
      "--floor": "#131C14",
      "--floor-dot": "rgba(168,203,160,.16)",
      "--rowhover": "#1D2A1F",
      "--bubbleme": "rgba(106,165,101,.18)",
      "--lblbg": "rgba(23,33,24,.94)",
      "--unreadbg": "rgba(106,165,101,.09)",
    },
  },
  {
    id: "baby-blue",
    name: "أزرق سماوي",
    subtitle: "Baby Blue · صفاء ووضوح عالٍ",
    swatches: ["#DBEAFE", "#93C5FD", "#3B82F6", "#1D4ED8", "#172554"],
    light: {
      "--bg": "#F3F8FF",
      "--paper": "#FFFFFF",
      "--ink": "#172554",
      "--ink2": "#3B4D7A",
      "--ink3": "#5E719B",
      "--line": "#E0ECFE",
      "--line2": "#C7DDFD",
      "--tint": "#EAF2FF",
      "--blue": "#2563EB",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(37,99,235,.26)",
      "--blue-ring": "rgba(59,130,246,.55)",
      "--blue-halo": "rgba(59,130,246,.11)",
      "--soft": "#DBEAFE",
      "--link": "#1D4ED8",
      "--floor": "#EAF3FF",
      "--floor-dot": "rgba(37,99,235,.18)",
      "--rowhover": "#F7FAFF",
      "--bubbleme": "#DBEAFE",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F5F9FF",
    },
    dark: {
      "--bg": "#0E1422",
      "--paper": "#151E31",
      "--ink": "#EEF6FF",
      "--ink2": "#B3C8E8",
      "--ink3": "#849DC4",
      "--line": "#22304C",
      "--line2": "#304368",
      "--tint": "#1C2840",
      "--blue": "#60A5FA",
      "--blue-ink": "#09152B",
      "--blue-shadow": "rgba(96,165,250,.26)",
      "--blue-ring": "rgba(96,165,250,.55)",
      "--blue-halo": "rgba(96,165,250,.12)",
      "--soft": "rgba(96,165,250,.16)",
      "--link": "#93C5FD",
      "--floor": "#111829",
      "--floor-dot": "rgba(147,197,253,.16)",
      "--rowhover": "#1A253B",
      "--bubbleme": "rgba(96,165,250,.18)",
      "--lblbg": "rgba(21,30,49,.94)",
      "--unreadbg": "rgba(96,165,250,.09)",
    },
  },
  {
    id: "lavender-mist",
    name: "ضباب اللافندر",
    subtitle: "Lavender Mist · بنفسجي ناعم وأنيق",
    swatches: ["#EDE6FF", "#D8C8FF", "#B496F5", "#875FE6", "#5327CC"],
    light: {
      "--bg": "#F8F5FF",
      "--paper": "#FFFFFF",
      "--ink": "#2D176B",
      "--ink2": "#55418C",
      "--ink3": "#7565A3",
      "--line": "#EAE2FF",
      "--line2": "#D9CBFF",
      "--tint": "#F1EBFF",
      "--blue": "#6D43DE",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(109,67,222,.26)",
      "--blue-ring": "rgba(135,95,230,.55)",
      "--blue-halo": "rgba(135,95,230,.11)",
      "--soft": "#EDE6FF",
      "--link": "#5327CC",
      "--floor": "#F2ECFF",
      "--floor-dot": "rgba(109,67,222,.18)",
      "--rowhover": "#FAF8FF",
      "--bubbleme": "#EDE6FF",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F8F5FF",
    },
    dark: {
      "--bg": "#14101F",
      "--paper": "#1D182C",
      "--ink": "#F6F3FF",
      "--ink2": "#C8BCE8",
      "--ink3": "#9B8CC4",
      "--line": "#2D2542",
      "--line2": "#3E335C",
      "--tint": "#261F3A",
      "--blue": "#B496F5",
      "--blue-ink": "#190C3D",
      "--blue-shadow": "rgba(180,150,245,.26)",
      "--blue-ring": "rgba(180,150,245,.55)",
      "--blue-halo": "rgba(180,150,245,.12)",
      "--soft": "rgba(180,150,245,.16)",
      "--link": "#D8C8FF",
      "--floor": "#181326",
      "--floor-dot": "rgba(216,200,255,.16)",
      "--rowhover": "#241E36",
      "--bubbleme": "rgba(180,150,245,.18)",
      "--lblbg": "rgba(29,24,44,.94)",
      "--unreadbg": "rgba(180,150,245,.09)",
    },
  },
  {
    id: "mint-breeze",
    name: "نسيم النعناع",
    subtitle: "Mint Breeze · انتعاش وحيوية",
    swatches: ["#CFFEE0", "#B6F7D4", "#4DE880", "#16A34A", "#14532A"],
    light: {
      "--bg": "#F1FCF6",
      "--paper": "#FFFFFF",
      "--ink": "#113B20",
      "--ink2": "#2F6343",
      "--ink3": "#517D62",
      "--line": "#D7F5E3",
      "--line2": "#B8EACC",
      "--tint": "#E6FAF0",
      "--blue": "#15803D",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(21,128,61,.26)",
      "--blue-ring": "rgba(34,197,94,.52)",
      "--blue-halo": "rgba(34,197,94,.11)",
      "--soft": "#DCFCE7",
      "--link": "#14532A",
      "--floor": "#E8FAF0",
      "--floor-dot": "rgba(21,128,61,.18)",
      "--rowhover": "#F5FDF9",
      "--bubbleme": "#DCFCE7",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F3FCF7",
    },
    dark: {
      "--bg": "#0D1712",
      "--paper": "#13221A",
      "--ink": "#E6FFF1",
      "--ink2": "#A7D9BE",
      "--ink3": "#78AD91",
      "--line": "#1E3529",
      "--line2": "#2A4A39",
      "--tint": "#192C22",
      "--blue": "#4DE880",
      "--blue-ink": "#072212",
      "--blue-shadow": "rgba(77,232,128,.24)",
      "--blue-ring": "rgba(77,232,128,.55)",
      "--blue-halo": "rgba(77,232,128,.12)",
      "--soft": "rgba(77,232,128,.15)",
      "--link": "#86EFAC",
      "--floor": "#101C16",
      "--floor-dot": "rgba(134,239,172,.16)",
      "--rowhover": "#182B21",
      "--bubbleme": "rgba(77,232,128,.17)",
      "--lblbg": "rgba(19,34,26,.94)",
      "--unreadbg": "rgba(77,232,128,.08)",
    },
  },
  {
    id: "rose-blush",
    name: "وردي ناعم",
    subtitle: "Rose Blush · لمسة تحريرية دافئة",
    swatches: ["#FDE1EC", "#F9A8C4", "#EC5E94", "#C92866", "#86193F"],
    light: {
      "--bg": "#FFF5F8",
      "--paper": "#FFFFFF",
      "--ink": "#4D0F26",
      "--ink2": "#7A3550",
      "--ink3": "#995A72",
      "--line": "#FBE2EC",
      "--line2": "#F5C6D8",
      "--tint": "#FDEBF2",
      "--blue": "#C92866",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(201,40,102,.25)",
      "--blue-ring": "rgba(220,61,124,.52)",
      "--blue-halo": "rgba(220,61,124,.10)",
      "--soft": "#FDE1EC",
      "--link": "#A91F54",
      "--floor": "#FCEEF4",
      "--floor-dot": "rgba(201,40,102,.18)",
      "--rowhover": "#FFF9FB",
      "--bubbleme": "#FDE1EC",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#FFF7FA",
    },
    dark: {
      "--bg": "#1A1015",
      "--paper": "#25171E",
      "--ink": "#FEF2F6",
      "--ink2": "#E0B4C5",
      "--ink3": "#B58498",
      "--line": "#3A242F",
      "--line2": "#4F3140",
      "--tint": "#301E27",
      "--blue": "#F482A9",
      "--blue-ink": "#2B0816",
      "--blue-shadow": "rgba(244,130,169,.25)",
      "--blue-ring": "rgba(244,130,169,.55)",
      "--blue-halo": "rgba(244,130,169,.12)",
      "--soft": "rgba(244,130,169,.16)",
      "--link": "#F9A8C4",
      "--floor": "#1F1319",
      "--floor-dot": "rgba(249,168,196,.16)",
      "--rowhover": "#2E1C25",
      "--bubbleme": "rgba(244,130,169,.18)",
      "--lblbg": "rgba(37,23,30,.94)",
      "--unreadbg": "rgba(244,130,169,.09)",
    },
  },
  {
    id: "sage-meadow",
    name: "مرج الميرمية",
    subtitle: "Sage Meadow · أخضر ناعم مريح للعين",
    swatches: ["#EBF5E8", "#DCEBD7", "#AFCFA8", "#6FA070", "#3C5F3E"],
    light: {
      "--bg": "#F5FBF3",
      "--paper": "#FFFFFF",
      "--ink": "#233A25",
      "--ink2": "#48634A",
      "--ink3": "#68806A",
      "--line": "#E4F0E0",
      "--line2": "#CEE2C8",
      "--tint": "#EDF6EA",
      "--blue": "#527D54",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(82,125,84,.25)",
      "--blue-ring": "rgba(111,160,112,.55)",
      "--blue-halo": "rgba(111,160,112,.11)",
      "--soft": "#EBF5E8",
      "--link": "#3C5F3E",
      "--floor": "#EFF7EC",
      "--floor-dot": "rgba(82,125,84,.20)",
      "--rowhover": "#F8FCF7",
      "--bubbleme": "#EBF5E8",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F7FCF6",
    },
    dark: {
      "--bg": "#111712",
      "--paper": "#19221A",
      "--ink": "#F0F8EE",
      "--ink2": "#BDD1BC",
      "--ink3": "#8FA68F",
      "--line": "#283629",
      "--line2": "#384B39",
      "--tint": "#212D22",
      "--blue": "#AFCFA8",
      "--blue-ink": "#0E1D0F",
      "--blue-shadow": "rgba(175,207,168,.24)",
      "--blue-ring": "rgba(175,207,168,.55)",
      "--blue-halo": "rgba(175,207,168,.12)",
      "--soft": "rgba(146,187,141,.16)",
      "--link": "#C8E0C2",
      "--floor": "#151C16",
      "--floor-dot": "rgba(200,224,194,.16)",
      "--rowhover": "#202B21",
      "--bubbleme": "rgba(146,187,141,.18)",
      "--lblbg": "rgba(25,34,26,.94)",
      "--unreadbg": "rgba(146,187,141,.09)",
    },
  },
  {
    id: "indigo-dusk",
    name: "غسق نيلي",
    subtitle: "Indigo Dusk · طابع تحريري عميق",
    swatches: ["#E9E8FF", "#C7C5FF", "#948EF7", "#6159D5", "#342F97"],
    light: {
      "--bg": "#F5F5FF",
      "--paper": "#FFFFFF",
      "--ink": "#1E1B5E",
      "--ink2": "#464385",
      "--ink3": "#6967A3",
      "--line": "#E5E4FF",
      "--line2": "#CECDFF",
      "--tint": "#EFEFFF",
      "--blue": "#4944B8",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(73,68,184,.26)",
      "--blue-ring": "rgba(97,89,213,.55)",
      "--blue-halo": "rgba(97,89,213,.11)",
      "--soft": "#E9E8FF",
      "--link": "#342F97",
      "--floor": "#EFEFFF",
      "--floor-dot": "rgba(73,68,184,.18)",
      "--rowhover": "#F8F8FF",
      "--bubbleme": "#E9E8FF",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F6F6FF",
    },
    dark: {
      "--bg": "#101020",
      "--paper": "#18182E",
      "--ink": "#F5F5FF",
      "--ink2": "#BEBCE8",
      "--ink3": "#908EC4",
      "--line": "#272647",
      "--line2": "#373663",
      "--tint": "#20203D",
      "--blue": "#948EF7",
      "--blue-ink": "#0E0C34",
      "--blue-shadow": "rgba(148,142,247,.26)",
      "--blue-ring": "rgba(148,142,247,.55)",
      "--blue-halo": "rgba(148,142,247,.12)",
      "--soft": "rgba(148,142,247,.16)",
      "--link": "#C7C5FF",
      "--floor": "#141427",
      "--floor-dot": "rgba(199,197,255,.16)",
      "--rowhover": "#1F1F3B",
      "--bubbleme": "rgba(148,142,247,.18)",
      "--lblbg": "rgba(24,24,46,.94)",
      "--unreadbg": "rgba(148,142,247,.09)",
    },
  },
  {
    id: "lavender-haze",
    name: "سحاب اللافندر",
    subtitle: "Lavender Haze · بنفسجي مخملي هادئ",
    swatches: ["#EEE8FF", "#D8C9FF", "#AE95FF", "#7D57E3", "#4C2E9E"],
    light: {
      "--bg": "#F6F4FF",
      "--paper": "#FFFFFF",
      "--ink": "#2B1863",
      "--ink2": "#55428A",
      "--ink3": "#7564A3",
      "--line": "#EAE3FF",
      "--line2": "#D6C9FF",
      "--tint": "#F1ECFF",
      "--blue": "#623FCA",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(98,63,202,.26)",
      "--blue-ring": "rgba(125,87,227,.55)",
      "--blue-halo": "rgba(125,87,227,.11)",
      "--soft": "#EEE8FF",
      "--link": "#4C2E9E",
      "--floor": "#F1ECFF",
      "--floor-dot": "rgba(98,63,202,.18)",
      "--rowhover": "#F9F7FF",
      "--bubbleme": "#EEE8FF",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#F7F5FF",
    },
    dark: {
      "--bg": "#141120",
      "--paper": "#1D192E",
      "--ink": "#F6F4FF",
      "--ink2": "#C8BEE8",
      "--ink3": "#9A8EC4",
      "--line": "#2E2745",
      "--line2": "#3F365E",
      "--tint": "#26203B",
      "--blue": "#AE95FF",
      "--blue-ink": "#180C3B",
      "--blue-shadow": "rgba(174,149,255,.26)",
      "--blue-ring": "rgba(174,149,255,.55)",
      "--blue-halo": "rgba(174,149,255,.12)",
      "--soft": "rgba(174,149,255,.16)",
      "--link": "#D8C9FF",
      "--floor": "#181427",
      "--floor-dot": "rgba(216,201,255,.16)",
      "--rowhover": "#25203A",
      "--bubbleme": "rgba(174,149,255,.18)",
      "--lblbg": "rgba(29,25,46,.94)",
      "--unreadbg": "rgba(174,149,255,.09)",
    },
  },
  {
    id: "amber-glow",
    name: "وهج العنبر",
    subtitle: "Amber Glow · دافئ وفخم للقراءة الطويلة",
    swatches: ["#FFF1D6", "#FFD28A", "#FFB340", "#E6891D", "#9B5A0E"],
    light: {
      "--bg": "#FFFBF2",
      "--paper": "#FFFFFF",
      "--ink": "#4A2805",
      "--ink2": "#784B19",
      "--ink3": "#966D3E",
      "--line": "#F7E8CC",
      "--line2": "#EBD3A7",
      "--tint": "#FDF3DF",
      "--blue": "#B86810",
      "--blue-ink": "#FFFFFF",
      "--blue-shadow": "rgba(184,104,16,.26)",
      "--blue-ring": "rgba(230,137,29,.55)",
      "--blue-halo": "rgba(230,137,29,.12)",
      "--soft": "#FFF1D6",
      "--link": "#9B5A0E",
      "--floor": "#FDF5E6",
      "--floor-dot": "rgba(155,90,14,.18)",
      "--rowhover": "#FFFDF7",
      "--bubbleme": "#FFF1D6",
      "--lblbg": "rgba(255,255,255,.94)",
      "--unreadbg": "#FFFBF0",
    },
    dark: {
      "--bg": "#18130D",
      "--paper": "#221B12",
      "--ink": "#FFF7E8",
      "--ink2": "#D9C09A",
      "--ink3": "#AB916B",
      "--line": "#362B1D",
      "--line2": "#4A3B28",
      "--tint": "#2C2317",
      "--blue": "#FFB340",
      "--blue-ink": "#291502",
      "--blue-shadow": "rgba(255,179,64,.25)",
      "--blue-ring": "rgba(255,179,64,.55)",
      "--blue-halo": "rgba(255,179,64,.12)",
      "--soft": "rgba(255,179,64,.16)",
      "--link": "#FFD28A",
      "--floor": "#1D1710",
      "--floor-dot": "rgba(255,210,138,.16)",
      "--rowhover": "#2A2116",
      "--bubbleme": "rgba(255,179,64,.18)",
      "--lblbg": "rgba(34,27,18,.94)",
      "--unreadbg": "rgba(255,179,64,.09)",
    },
  },
];

const PALETTE_IDS = new Set<string>(DESK_PALETTES.map((p) => p.id));

export function isDeskPaletteId(value: string | null | undefined): value is DeskPaletteId {
  return typeof value === "string" && PALETTE_IDS.has(value);
}

function serializeVars(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

const PALETTE_RULES = DESK_PALETTES.map((p) => {
  const lightSel = p.id === "sabq" ? `.dsk,.dsk[data-palette="sabq"]` : `.dsk[data-palette="${p.id}"]`;
  const darkSel = p.id === "sabq" ? `.dsk.dark,.dsk.dark[data-palette="sabq"]` : `.dsk.dark[data-palette="${p.id}"]`;
  return `${lightSel}{${serializeVars(p.light)}}\n${darkSel}{${serializeVars(p.dark)}}`;
}).join("\n");

export const DESK_CSS = `
.dsk{--amber:#946000;--amberbg:#FFF6E5;--green:#13734E;--greenbg:#E8F6EF;--red:#BF3038;--redbg:#FDECEC;--delbg:#FDECEC;--delink:#8E2228;--insbg:#E8F6EF;--insink:#0F5C3E;
  min-height:100vh;background:var(--bg);color:var(--ink);font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;display:flex;align-items:stretch;direction:rtl;color-scheme:light;transition:background-color .2s ease,color .2s ease}
.dsk.dark{--amber:#F0B347;--amberbg:rgba(240,179,71,.14);--green:#38C18B;--greenbg:rgba(56,193,139,.14);--red:#F0646C;--redbg:rgba(240,100,108,.15);--delbg:rgba(240,100,108,.18);--delink:#FF9EA4;--insbg:rgba(56,193,139,.18);--insink:#7BE4B9;color-scheme:dark}
${PALETTE_RULES}
.dsk *{box-sizing:border-box}
.dsk a{color:var(--link)}
.dsk button{font:inherit;color:inherit}
.dsk :focus-visible{outline:2px solid var(--blue);outline-offset:2px}
.dsk .mono{font-family:'IBM Plex Mono',ui-monospace,Menlo,monospace;font-feature-settings:"tnum" 1}
.dsk .ltr{direction:ltr;unicode-bidi:isolate}
.dsk-rail{flex:0 0 260px;padding:24px 16px;display:flex;flex-direction:column;gap:4px;border-inline-end:1px solid var(--line);position:sticky;top:0;height:100vh;overflow-y:auto}
.dsk-brand{display:flex;align-items:center;gap:10px;padding:0 10px 20px}
.dsk-brand img{width:40px;height:40px;border-radius:12px}
.dsk-nav{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 14px;border-radius:999px;color:var(--ink2);border:0;background:transparent;font-size:15px;font-weight:500;cursor:pointer;width:100%;text-align:start;text-decoration:none}
.dsk-nav:hover{background:var(--tint);color:var(--ink)}
.dsk-nav.on{background:var(--blue);color:var(--blue-ink);box-shadow:0 6px 18px var(--blue-shadow)}
.dsk-nav .n{margin-inline-start:auto;font-size:13px}
.dsk-nav.sm{font-size:14px;min-height:38px}
.dsk-label{font-size:12px;color:var(--ink3);padding:20px 14px 6px}
.dsk-main{flex:1 1 auto;min-width:0;padding:24px clamp(16px,3vw,40px) 48px;display:flex;flex-direction:column;gap:22px}
.dsk-head{display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end;justify-content:space-between}
.dsk-head h1{margin:0;font-size:28px;font-weight:700}
.dsk-chip{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line2);background:var(--paper);color:var(--ink2);font-size:14px;cursor:pointer}
.dsk-chip.on{background:var(--blue);border-color:var(--blue);color:var(--blue-ink)}
.dsk-chip .n{font-size:12px;opacity:.85}
.dsk-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 20px;border-radius:999px;border:0;font-size:15px;font-weight:600;cursor:pointer;background:var(--tint);color:var(--ink)}
.dsk-btn:disabled{opacity:.5;cursor:not-allowed}
.dsk-btn.pri{background:var(--blue);color:var(--blue-ink)}
.dsk-btn.ghost{background:transparent;border:1px solid var(--line2);color:var(--ink2)}
.dsk-btn.danger{background:transparent;border:1px solid #EBC7C9;color:var(--red)}
.dsk.dark .dsk-btn.danger{border-color:rgba(240,100,108,.35)}
.dsk-btn.sm{min-height:36px;padding:0 14px;font-size:14px}
.dsk-panel{background:var(--paper);border-radius:22px;box-shadow:0 1px 2px rgba(0,0,0,.05),0 8px 24px rgba(0,0,0,.04);border:1px solid var(--line)}
.dsk-dot{width:8px;height:8px;border-radius:50%;display:inline-block;flex:none}
.dsk-tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink3)}
.dsk-pill{display:inline-flex;align-items:center;font-size:12px;font-weight:600;padding:3px 10px;border-radius:999px;background:var(--tint);color:var(--ink2)}
.dsk-pill.blue{background:var(--soft);color:var(--link)}
.dsk-pill.amber{background:var(--amberbg);color:var(--amber)}
.dsk-pill.green{background:var(--greenbg);color:var(--green)}
.dsk-pill.red{background:var(--redbg);color:var(--red)}
.dsk-row{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:start;padding:14px 18px;border:0;border-bottom:1px solid var(--line);background:transparent;cursor:pointer}
.dsk-row:hover{background:var(--rowhover)}
.dsk-row.sel{background:var(--soft);box-shadow:inset -3px 0 0 var(--blue)}
.dsk-row .t{font-size:15px;font-weight:600;line-height:1.6}
.dsk-row .s{font-size:13px;color:var(--ink2);line-height:1.6}
.dsk-kbd{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border:1px solid var(--line2);border-bottom-width:2px;border-radius:6px;background:var(--paper);font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--ink2)}
.dsk-split{display:grid;grid-template-columns:minmax(300px,420px) minmax(0,1fr);gap:16px;align-items:start}
.dsk-list{overflow:hidden}
.dsk-list-scroll{max-height:72vh;overflow-y:auto}
.dsk-preview{padding:24px clamp(16px,2.5vw,32px);display:flex;flex-direction:column;gap:14px;position:sticky;top:16px;max-height:calc(100vh - 32px);overflow-y:auto}
.dsk-prose{font-size:16px;line-height:2;color:var(--ink)}
.dsk-prose img{max-width:100%;height:auto;border-radius:12px}
.dsk-prose p{margin:0 0 12px}
.dsk-actions{display:flex;flex-wrap:wrap;gap:10px;border-top:1px solid var(--line);padding-top:14px}
.dsk-input,.dsk-textarea,.dsk-select{width:100%;border:1px solid var(--line2);border-radius:14px;background:var(--paper);padding:10px 14px;font:inherit;font-size:15px;color:var(--ink)}
.dsk-textarea{min-height:96px;resize:vertical;line-height:1.8}
.dsk-empty{padding:40px 20px;text-align:center;color:var(--ink3);font-size:14px}
.dsk-err{padding:12px 16px;border-radius:14px;background:var(--redbg);color:var(--red);font-size:14px}
.dsk-ok{padding:12px 16px;border-radius:14px;background:var(--greenbg);color:var(--green);font-size:14px}
.dsk-floor{position:relative;min-width:760px;height:520px;border-radius:26px;overflow:hidden;background-color:var(--floor);background-image:radial-gradient(circle,var(--floor-dot) 1px,transparent 1.2px);background-size:22px 22px;box-shadow:inset 0 0 0 1px var(--line)}
.dsk-agent{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:8px;border:0;background:transparent;padding:0;cursor:pointer}
.dsk-st{position:relative;width:64px;height:64px;border-radius:50%;background:var(--paper);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.08),0 10px 24px rgba(0,0,0,.06)}
.dsk-st .dsk-ring{position:absolute;inset:-7px;border-radius:50%;border:1.5px dashed var(--line2)}
.dsk-st.working .dsk-ring{border:2px solid var(--blue-ring);animation:dskPulse 2.2s ease-out infinite}
.dsk-st.waiting .dsk-ring{border:1.5px solid rgba(19,115,78,.45)}
.dsk-st.sel{box-shadow:0 0 0 3px var(--blue),0 10px 24px var(--blue-shadow)}
.dsk-lbl{background:var(--lblbg);border-radius:14px;padding:8px 12px;box-shadow:0 1px 2px rgba(0,0,0,.06);min-width:150px;max-width:190px;text-align:start;display:flex;flex-direction:column;gap:2px}
.dsk-flow{stroke-dasharray:1.2 2.4;animation:dskFlow 1.6s linear infinite}
.dsk-hub{width:112px;height:112px;border-radius:50%;background:var(--paper);display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 0 0 10px var(--blue-halo),0 10px 30px rgba(0,0,0,.08);animation:dskBreathe 3.2s ease-in-out infinite}
.dsk-room-compact{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px}
.dsk-drawer-bg{position:fixed;inset:0;background:rgba(0,0,0,.28);z-index:60}
.dsk-drawer{position:fixed;top:0;bottom:0;left:0;width:min(440px,100vw);background:var(--paper);z-index:61;box-shadow:0 0 40px rgba(0,0,0,.22);display:flex;flex-direction:column}
.dsk-notif-item{display:flex;gap:12px;width:100%;text-align:start;padding:14px 20px;border:0;border-bottom:1px solid var(--line);background:transparent;cursor:pointer}
.dsk-notif-item:hover{background:var(--rowhover)}
.dsk-notif-item.unread{background:var(--unreadbg)}
.dsk-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px;border-radius:16px;background:var(--amberbg);color:var(--ink);border:1px solid var(--line2)}
.dsk-toast{position:fixed;bottom:20px;inset-inline-start:50%;transform:translateX(50%);z-index:70;background:var(--ink);color:var(--paper);padding:10px 18px;border-radius:999px;font-size:14px;font-weight:500;box-shadow:0 10px 28px rgba(0,0,0,.22);display:flex;align-items:center;gap:10px}
.dsk-search{width:100%;max-width:260px;min-height:36px;border:1px solid var(--line2);border-radius:999px;background:var(--paper);padding:6px 14px;font:inherit;font-size:14px;color:var(--ink)}
.dsk-calm{padding:28px 24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
.dsk-theme-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.dsk-theme-card{display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:16px;border:1.5px solid var(--line);background:var(--bg);text-align:start;cursor:pointer;transition:border-color .15s ease,transform .15s ease}
.dsk-theme-card:hover{border-color:var(--line2);transform:translateY(-1px)}
.dsk-theme-card.on{border-color:var(--blue);box-shadow:0 0 0 2px var(--soft)}
.dsk-swatches{display:flex;height:14px;border-radius:999px;overflow:hidden;border:1px solid rgba(0,0,0,.06)}
.dsk-swatches > span{flex:1}
.dsk-bubble{max-width:80%;padding:10px 14px;border-radius:18px;font-size:15px;line-height:1.8;white-space:pre-wrap}
.dsk-bubble.me{background:var(--bubbleme);align-self:flex-start}
.dsk-bubble.them{background:var(--tint);align-self:flex-end}
.dsk-bar{height:6px;border-radius:999px;background:var(--tint);overflow:hidden}
.dsk-bar > span{display:block;height:100%;border-radius:999px;background:var(--blue)}
.dsk-week{display:grid;grid-template-columns:repeat(7,minmax(120px,1fr));gap:10px;overflow-x:auto}
.dsk-slot{border-radius:14px;padding:10px 12px;background:var(--paper);border:1px solid var(--line);text-align:start;cursor:pointer;display:flex;flex-direction:column;gap:4px;width:100%}
.dsk-slot.missing{background:transparent;border-style:dashed;color:var(--ink3)}
.dsk-slot.sel{border-color:var(--blue);box-shadow:0 0 0 2px var(--soft)}
.dsk del{background:var(--delbg);color:var(--delink);text-decoration:line-through}
.dsk ins{background:var(--insbg);color:var(--insink);text-decoration:none}
.dsk-mobile-nav{display:none}
.dsk-agent-grid{display:none}
@keyframes dskPulse{0%{transform:scale(.92);opacity:1}100%{transform:scale(1.35);opacity:0}}
@keyframes dskFlow{to{stroke-dashoffset:-7.2}}
@keyframes dskBreathe{0%,100%{box-shadow:0 0 0 0 var(--blue-halo)}50%{box-shadow:0 0 0 18px transparent}}
@media (prefers-reduced-motion: reduce){.dsk-st.working .dsk-ring,.dsk-flow,.dsk-hub{animation:none!important}}
@media (max-width: 980px){
  .dsk{flex-direction:column}
  .dsk-rail{display:none}
  .dsk-mobile-nav{display:flex;gap:6px;overflow-x:auto;padding:10px 16px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--bg);z-index:5}
  .dsk-split{grid-template-columns:minmax(0,1fr)}
  .dsk-preview{position:static;max-height:none}
}
@media (max-width: 700px){
  .dsk-floor-wrap,.dsk-agent-aside{display:none!important}
  .dsk-agent-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;width:100%}
}
`;
