import { timeInZone, currentActivity } from './schedule.mjs';
import { activityPlan, DEFAULT_DRIFT_SLOPE_FACTOR } from './openclaw-bridge.mjs';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const LOOKBACK = 28 * DAY;

function minute(text) {
  return Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
}

/** Convert the elapsed schedule into bounded bridge rate intervals. */
export function scheduleIntervals(items, zone, from, now) {
  if (!Array.isArray(items) || !items.length || !Number.isFinite(from) || from >= now) return [];
  const result = [];
  const boundaries = [...new Set(items.flatMap((item) => [minute(item.start), minute(item.end)]))].sort((a, b) => a - b);
  const local = (at) => {
    const t = timeInZone(at, zone);
    const clock = t.hours * 60 + t.minutes;
    const offset = Date.parse(`${t.dateISO}T00:00Z`) / MINUTE + clock - Math.floor(at / MINUTE);
    return { clock, offset };
  };
  let start = Math.max(from, now - LOOKBACK);
  if (start > from) result.push({ until: start, asleep: false, tauWakeFactor: 1, driftFactor: DEFAULT_DRIFT_SLOPE_FACTOR });
  while (start < now) {
    const { clock, offset } = local(start);
    const next = boundaries.find((value) => value > clock) ?? 1440;
    const base = Math.floor(start / MINUTE);
    let end = Math.min(now, (base + Math.min(360, next - clock)) * MINUTE);
    if (Math.floor(end / MINUTE) > base && local(end).offset !== offset) {
      let lo = base, hi = Math.floor(end / MINUTE);
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (local(mid * MINUTE).offset === offset) lo = mid;
        else hi = mid;
      }
      end = hi * MINUTE;
    }
    const active = currentActivity(items, start, zone);
    const plan = active.kind === 'item' ? activityPlan(active.item.kind, active.item.intensity) : null;
    const asleep = plan?.sleepMode === 'asleep';
    const tauWakeFactor = plan?.tauWakeFactor ?? 1;
    const driftFactor = plan?.stimulationFactor ?? DEFAULT_DRIFT_SLOPE_FACTOR;
    const last = result.at(-1);
    if (last && last.asleep === asleep && last.tauWakeFactor === tauWakeFactor && last.driftFactor === driftFactor) last.until = end;
    else result.push({ until: end, asleep, tauWakeFactor, driftFactor });
    start = end;
  }
  return result;
}
