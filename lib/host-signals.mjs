/** Per-fact deltas, 🔴 engineering magnitudes on the core's −1..1 scale. */
const FACT_DELTAS = Object.freeze({
    // A failed tool call / failed delivery: mild setback, not a full stressor.
    toolFailure: Object.freeze({ sadness: 0.10, anger: 0.05 }),
    deliveryFailure: Object.freeze({ sadness: 0.08, fear: 0.04 }),
    // Success is deliberately faint — a busy agent must not drift manic from
    // ordinary tool traffic. 🟡 direction / 🔴 magnitude.
    toolSuccess: Object.freeze({ anticipation: 0.03 }),
    deliverySuccess: Object.freeze({ anticipation: 0.02 }),
});
/**
 * Absolute magnitude of one fact's mapped deltas, for audit only.
 * It never feeds back into state; it only lets /psyche diagnostics show what
 * dose a recorded outcome fact would carry. 🔴 engineering magnitude.
 */
export function signalDose(fact) {
    if (!fact || typeof fact !== 'object')
        return 0;
    const delta = FACT_DELTAS[fact.kind];
    if (!delta)
        return 0;
    let total = 0;
    for (const v of Object.values(delta)) {
        if (Number.isFinite(v))
            total += Math.abs(v);
    }
    return Math.round(total * 1000) / 1000;
}
/** Cap on the summed magnitude of one emotion after folding a batch. 🔴 */
export const MAX_SIGNAL_DELTA = 0.25;
/** Max dedupe ids retained per agent (bounded FIFO). */
export const MAX_SEEN_SIGNALS = 128;
/** Dedupe window: an id is ignored if seen within this period (ms). 🔴 */
export const SIGNAL_DEDUPE_MS = 6 * 60 * 60 * 1000;
/**
 * Fold a batch of host outcome facts into at most one affectDelta input.
 * Pure and total: bad facts are dropped, deltas are clamped, and the batch is
 * capped so a burst of tool traffic cannot saturate an emotion.
 */
export function hostSignalInputs(facts, now) {
    if (!Array.isArray(facts) || facts.length === 0)
        return [];
    const sum = {};
    for (const f of facts) {
        if (!f || typeof f !== 'object')
            continue;
        const kind = f.kind;
        const delta = FACT_DELTAS[kind];
        if (!delta)
            continue;
        for (const [id, v] of Object.entries(delta)) {
            sum[id] = Math.max(-MAX_SIGNAL_DELTA, Math.min(MAX_SIGNAL_DELTA, (sum[id] ?? 0) + v));
        }
    }
    const deltas = {};
    for (const [id, v] of Object.entries(sum)) {
        const rounded = Math.round(v * 1000) / 1000;
        if (rounded !== 0)
            deltas[id] = rounded;
    }
    if (Object.keys(deltas).length === 0)
        return [];
    const at = Number.isFinite(now) ? now : Date.now();
    return [{ kind: 'affectDelta', at, deltas, source: 'host' }];
}
/** Whether a dedupe id is fresh at `now` given the bounded ledger. */
export function isSignalFresh(seen, id, now) {
    if (!id)
        return true;
    const t = Number(seen[id]);
    return !(Number.isFinite(t) && Number.isFinite(now) && now - t < SIGNAL_DEDUPE_MS);
}
/** Prune and bound once per batch. Stable sorting preserves FIFO on ties. */
function pruneSignals(seen, now) {
    const entries = Object.entries(seen).filter(([key, t]) => key !== '' && key !== '__proto__' && key !== 'constructor' && key !== 'prototype'
        && Number.isFinite(t) && Number.isFinite(now) && now - t < SIGNAL_DEDUPE_MS);
    entries.sort((a, b) => a[1] - b[1]);
    return Object.fromEntries(entries.slice(-MAX_SEEN_SIGNALS));
}
/** Count the first occurrence only, even when a retry arrives before the next prompt. */
export function partitionSignals(seen, queued, now) {
    const fresh = [];
    const deduped = [];
    const next = { ...seen };
    for (const fact of queued) {
        if (!isSignalFresh(next, fact.id, now)) {
            deduped.push(fact);
            continue;
        }
        fresh.push(fact);
        if (fact.id)
            next[fact.id] = now;
    }
    return { fresh, deduped, nextSeen: pruneSignals(next, now) };
}
/** Record a single id using the same retention rules as a prompt batch. */
export function markSignal(seen, id, now) {
    return pruneSignals({ ...seen, [id]: now }, now);
}
