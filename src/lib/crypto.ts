import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const key = (purpose: string) => createHash("sha256").update(`${purpose}:${env().APP_SECRET}`).digest();

/** AES-256-GCM. Output: base64url(iv | tag | ciphertext). Used for refresh tokens at rest. */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key("enc"), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64url");
}

export function decrypt(blob: string): string {
  const buf = Buffer.from(blob, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key("enc"), buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
}

export function sign(value: string): string {
  return `${value}.${createHmac("sha256", key("mac")).update(value).digest("base64url")}`;
}

/** Returns the original value if the signature is valid, else null. */
export function unsign(signed: string): string | null {
  const i = signed.lastIndexOf(".");
  if (i < 0) return null;
  const value = signed.slice(0, i);
  const expected = Buffer.from(sign(value));
  const actual = Buffer.from(signed);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? value : null;
}

export const randomToken = (bytes = 24) => randomBytes(bytes).toString("base64url");

/** Constant-time string comparison (for the cron secret). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** PKCE: a random verifier and its S256 challenge. */
export function pkcePair() {
  const verifier = randomToken(48);
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}
