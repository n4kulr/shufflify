/** Small synthesised notes for the shuffle. Off until someone turns them on. */
const KEY = "truffle:sound";
let on = false;
let ctx: AudioContext | null = null;

export function loadSound() {
  try {
    on = localStorage.getItem(KEY) === "1";
  } catch {}
  return on;
}

export function setSound(next: boolean) {
  on = next;
  try {
    localStorage.setItem(KEY, next ? "1" : "0");
  } catch {}
  if (next) tone(523, 0.3);
}

export function tone(freq: number, seconds: number, volume = 0.16, type: OscillatorType = "triangle") {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds);
  } catch {}
}
