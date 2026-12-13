import sharp from "sharp";

const SIZE = 640;
const MAX_BASE64 = 256 * 1024; // Spotify's limit for a cover upload

// The wordmark's crossing arrows (viewBox 50×40), drawn green over a thick ink outline.
const ARROWS = `<path d="M5 9h5c11 0 14 22 25 22h4"/><path d="M5 31h5c11 0 14-22 25-22h4"/><path d="M39 25l6 6-6 6"/><path d="M39 3l6 6-6 6"/>`;
const SCALE = 6.4; // 50 × 6.4 = 320px wide, half the cover
const OVERLAY = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" fill="#0b0b0b" fill-opacity="0.55"/>
  <g transform="translate(${(SIZE - 50 * SCALE) / 2} ${(SIZE - 40 * SCALE) / 2}) scale(${SCALE})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g stroke="#121212" stroke-width="11">${ARROWS}</g>
    <g stroke="#1ed760" stroke-width="6">${ARROWS}</g>
  </g>
</svg>`);

async function base(imageUrl: string | null) {
  if (imageUrl) {
    const res = await fetch(imageUrl, { cache: "no-store" });
    if (res.ok) return sharp(Buffer.from(await res.arrayBuffer())).resize(SIZE, SIZE, { fit: "cover" });
  }
  // No cover to work from: the cutting-mat green.
  return sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#2c6a52" } });
}

/** The original's cover, darkened, with the shuffle arrows on top: a base64 JPEG ready for Spotify. */
export async function shuffledCover(imageUrl: string | null): Promise<string> {
  const flat = await (await base(imageUrl)).composite([{ input: OVERLAY }]).png().toBuffer();
  for (const quality of [85, 70, 55, 40]) {
    const out = (await sharp(flat).jpeg({ quality, mozjpeg: true }).toBuffer()).toString("base64");
    if (out.length <= MAX_BASE64) return out;
  }
  throw new Error("cover too large");
}
