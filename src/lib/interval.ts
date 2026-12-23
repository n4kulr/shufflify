/** 3 → "3 hours", 24 → "day", 336 → "2 weeks", 720 → "month" (reads after "every"). */
export function everyText(h: number) {
  if (h === 720) return "month";
  const [unit, n] = h % 168 === 0 ? ["week", h / 168] : h % 24 === 0 ? ["day", h / 24] : ["hour", h];
  return n === 1 ? unit : `${n} ${unit}s`;
}
