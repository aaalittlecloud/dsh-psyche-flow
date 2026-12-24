/** Host-only output metering: convert text/voice/sticker/media counts to abstract core doses. */
import { num } from './utils.mjs';
/**
 * Default output-cost rates — HOST configuration, not core parameters.
 * Voice carries a higher weight than plain text because speech sustains an
 * extra motor/attentional load; the exact ratios are 🔴 engineering.
 */
export const DEFAULT_OUTPUT_RATES = Object.freeze({
    sleep: Object.freeze({ textPerChar: 0.02, voicePerChar: 0.035, stickerPerItem: 0.01, mediaPerItem: 0.5 }),
    friction: Object.freeze({ textPerChar: 0.05, voicePerChar: 0.08, stickerPerItem: 0.02, mediaPerItem: 1 }),
});
/** Sanitize one channel's rates; invalid fields fall back independently. */
export function sanitizeOutputRates(raw, fallback) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
        textPerChar: num(r.textPerChar, fallback.textPerChar, 0, 10),
        voicePerChar: num(r.voicePerChar, fallback.voicePerChar, 0, 10),
        stickerPerItem: num(r.stickerPerItem, fallback.stickerPerItem, 0, 100),
        mediaPerItem: num(r.mediaPerItem, fallback.mediaPerItem, 0, 100),
    };
}
/**
 * Read output rates from `sleep.fatigueRates` / `friction.rates` on top of a
 * base, keeping them host-side. The core never sees these field names.
 */
export function resolveOutputRates(raw, base = DEFAULT_OUTPUT_RATES) {
    const sleepRaw = raw.sleep && typeof raw.sleep === 'object' && !Array.isArray(raw.sleep)
        ? raw.sleep : {};
    const frictionRaw = raw.friction && typeof raw.friction === 'object' && !Array.isArray(raw.friction)
        ? raw.friction : {};
    return {
        sleep: sanitizeOutputRates(sleepRaw.fatigueRates, base.sleep),
        friction: sanitizeOutputRates(frictionRaw.rates, base.friction),
    };
}
/** Convert host output counts into the two abstract doses the core accepts. */
export function outputDosesOf(counts, rates) {
    const txt = Math.max(0, Number(counts.textLength) || 0);
    const voice = Math.max(0, Number(counts.voiceChars) || 0);
    const sticker = Math.max(0, Number(counts.stickerCount) || 0);
    const media = Math.max(0, Number(counts.mediaCount) || 0);
    const f = rates.sleep;
    const r = rates.friction;
    return {
        sleep: txt * f.textPerChar + voice * f.voicePerChar + sticker * f.stickerPerItem + media * f.mediaPerItem,
        friction: txt * r.textPerChar + voice * r.voicePerChar + sticker * r.stickerPerItem + media * r.mediaPerItem,
    };
}
