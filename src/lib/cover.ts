import sharp from "sharp";

const SIZE = 640;
const MAX_BASE64 = 256 * 1024; // Spotify's limit for a cover upload

// A plain white shuffle glyph (viewBox 32), centred at half the cover's width.
const GLYPH = `<path d="M5 10.5h3.5c5 0 7.5 11 12.5 11h4M22 18l3.5 3.5L22 25"/><path d="M5 21.5h3.5c5 0 7.5-11 12.5-11h4M22 7l3.5 3.5L22 14"/>`;
const SCALE = 10; // 32 × 10 = 320px
const OVERLAY = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" fill="#0b0b0b" fill-opacity="0.5"/>
  <g transform="translate(${(SIZE - 32 * SCALE) / 2} ${(SIZE - 32 * SCALE) / 2}) scale(${SCALE})" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${GLYPH}</g>
</svg>`);

/** Pass as the image to get Liked Songs' cover (Spotify gives no image for it): a green card with a heart. */
export const LIKED_COVER = "liked";
const HEART = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" fill="#1db954"/>
  <path transform="translate(120 140) scale(16.7)" fill="#fff" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.4 3 4.5 6.6 4.5c2.2 0 3.7 1.2 5.4 3.2 1.7-2 3.2-3.2 5.4-3.2 3.6 0 5.7 3.9 4.2 7.2C19.5 16.4 12 21 12 21z"/>
</svg>`);

async function base(imageUrl: string | null) {
  if (imageUrl === LIKED_COVER) return sharp(HEART).resize(SIZE, SIZE);
  if (imageUrl) {
    const res = await fetch(imageUrl, { cache: "no-store" });
    if (res.ok) return sharp(Buffer.from(await res.arrayBuffer())).resize(SIZE, SIZE, { fit: "cover" });
  }
  // No cover to work from: the cutting-mat green.
  return sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#2c6a52" } });
}

// For a playlist shuffled in place: just a small shuffle icon in the bottom-right corner, with a soft
// shadow so it reads on light covers too. The cover is otherwise left as it was.
const BADGE_SCALE = 3.5; // 32 × 3.5 = 112px
const BADGE_AT = SIZE - 32 * BADGE_SCALE - 24;
const BADGE = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
  <filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0.4" stdDeviation="0.9" flood-color="#000" flood-opacity="0.55"/></filter>
  <g transform="translate(${BADGE_AT} ${BADGE_AT}) scale(${BADGE_SCALE})" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" filter="url(#s)">${GLYPH}</g>
</svg>`);

/** The original's cover, darkened, with a white shuffle icon on top: a base64 JPEG ready for Spotify. */
export async function shuffledCover(imageUrl: string | null): Promise<string> {
  return toJpeg(await (await base(imageUrl)).composite([{ input: OVERLAY }]).png().toBuffer());
}

/** The cover as it is, plus a small shuffle icon in the bottom-right corner: a base64 JPEG ready for Spotify. */
export async function badgedCover(imageUrl: string): Promise<string> {
  return toJpeg(await (await base(imageUrl)).composite([{ input: BADGE }]).png().toBuffer());
}

async function toJpeg(flat: Buffer): Promise<string> {
  for (const quality of [85, 70, 55, 40]) {
    const out = (await sharp(flat).jpeg({ quality, mozjpeg: true }).toBuffer()).toString("base64");
    if (out.length <= MAX_BASE64) return out;
  }
  throw new Error("cover too large");
}
