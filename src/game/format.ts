/** m:ss, rounding up so the clock shows 0:01 until it truly expires. */
export function formatClock(seconds: number): string {
  const total = Math.ceil(Math.max(0, seconds) - 1e-6);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
