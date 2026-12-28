import type { Song } from "../Hand";

const INK = "#121212";
const CREAM = "#f3efe2";
const GREEN = "#1ed760";
const YELLOW = "#f4e842";
const PINK = "#ff6fb5";
const BLUE = "#4d8bff";
const LILAC = "#c9a7ff";
const RED = "#ff7a5c";

/** A made-up song with a drawn cover: `art` is SVG on a 300×300 square. The hand shows roughly the middle third of it. */
const song = (name: string, bg: string, art: string): Song => ({
  name,
  image: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect width="300" height="300" fill="${bg}"/>${art}</svg>`,
  )}`,
});
const dots = (n: number, at: (i: number) => string) => Array.from({ length: n }, (_, i) => at(i)).join("");

/** Nobody's logged in yet on the setup page, so its hand holds these. */
export const SETUP_SONGS: Song[] = [
  song("same 5 songs", PINK, dots(5, (i) => `<circle cx="${46 + i * 52}" cy="150" r="34" fill="${INK}"/><circle cx="${46 + i * 52}" cy="150" r="11" fill="${YELLOW}"/>`)),
  song("forgot this slapped", YELLOW, `<path d="M150 62l22 58 62-20-34 50 50 40-64 2 4 62-40-48-40 48 4-62-64-2 50-40-34-50 62 20z" fill="${RED}" stroke="${INK}" stroke-width="7"/>`),
  song("3am", "#1c2a5a", `<circle cx="196" cy="142" r="52" fill="${YELLOW}"/><circle cx="174" cy="128" r="46" fill="#1c2a5a"/>${dots(9, (i) => `<circle cx="${24 + ((i * 67) % 260)}" cy="${98 + ((i * 41) % 110)}" r="${3 + (i % 3)}" fill="${CREAM}"/>`)}`),
  song("skip skip skip", GREEN, dots(3, (i) => `<path d="M${42 + i * 74} 106v88l66-44z" fill="${INK}" stroke="${INK}" stroke-width="10"/>`)),
  song("window seat", "#8fd3ff", `<circle cx="222" cy="122" r="30" fill="${YELLOW}"/><path d="M0 190q50-60 100-14t100-12 100 6v130H0z" fill="${GREEN}"/><path d="M0 214q70-40 150-6t150-8v100H0z" fill="#0f8a3c"/>`),
  song("track 1 again", CREAM, `<circle cx="150" cy="150" r="118" fill="${INK}"/><circle cx="150" cy="150" r="86" stroke="#444" stroke-width="4"/><circle cx="150" cy="150" r="48" fill="${RED}"/><path d="M140 136l14-10v48" stroke="${INK}" stroke-width="9"/>`),
  song("sunday slow", RED, `<circle cx="150" cy="190" r="74" fill="${YELLOW}"/>${dots(5, (i) => `<path d="M0 ${160 + i * 22}h300" stroke="${RED}" stroke-width="${4 + i * 3}"/>`)}`),
  song("deep cut", LILAC, dots(5, (i) => `<path d="M-10 ${96 + i * 30}q40-30 80 0t80 0 80 0 80 0" stroke="${i % 2 ? CREAM : BLUE}" stroke-width="13"/>`)),
  song("2016 phase", "#111827", `<path d="M20 200l60-86 44 50 46-70 48 62 62-44" stroke="${PINK}" stroke-width="12"/><path d="M20 226l60-86 44 50 46-70 48 62 62-44" stroke="#43e0e0" stroke-width="6"/>`),
  song("mum’s pick", "#ffd9e8", dots(3, (i) => `<g transform="translate(${64 + i * 86} ${i % 2 ? 166 : 144})">${dots(6, (k) => `<circle cx="${Math.round(Math.cos(k * 1.047) * 23)}" cy="${Math.round(Math.sin(k * 1.047) * 23)}" r="15" fill="${[RED, BLUE, PINK][i]}"/>`)}<circle r="13" fill="${YELLOW}"/></g>`)),
  song("one more then bed", BLUE, `<path d="M70 176h160v26H70zM86 176v-34h54v34M140 156h74q16 0 16 20" fill="${CREAM}" stroke="${INK}" stroke-width="7"/><path d="M206 104h22l-22 24h22M242 88h14l-14 16h14" stroke="${YELLOW}" stroke-width="7"/>`),
  song("song 394", "#0f8a3c", dots(12, (i) => `<rect x="${18 + i * 23}" y="${150 - [18, 40, 28, 52, 34, 46, 20, 50, 38, 24, 44, 16][i]}" width="13" height="${2 * [18, 40, 28, 52, 34, 46, 20, 50, 38, 24, 44, 16][i]}" rx="6" fill="${YELLOW}"/>`)),
  song("oh i love this one", CREAM, `<path d="M150 214s-66-36-76-74c-6-24 10-44 34-44 20 0 32 12 42 28 10-16 22-28 42-28 24 0 40 20 34 44-10 38-76 74-76 74z" fill="${PINK}" stroke="${INK}" stroke-width="7"/>`),
  song("never played", "#c9a27a", `<rect x="48" y="96" width="204" height="112" rx="12" fill="${CREAM}" stroke="${INK}" stroke-width="7"/><circle cx="106" cy="152" r="22" fill="${INK}"/><circle cx="194" cy="152" r="22" fill="${INK}"/><path d="M106 140v24M194 140v24" stroke="${CREAM}" stroke-width="5"/>`),
];
