/**
 * One clock phrase → { hour, minute, explicit } (pure). Used by the clock rule and its tests.
 * `explicit` is false when AM/PM is missing ("3시"); resolve/clock.js decides how to read those.
 */
import { NAMED_TIMES, hourWithPeriod } from './lexicon.js';
import { PERIOD_RE } from './patterns.js';

/** Returns { clock } or { error: 'invalid-time' }. */
export function parseClockPiece(piece) {
    const text = piece.trim();
    if (NAMED_TIMES[text]) return { clock: { hour: NAMED_TIMES[text][0], minute: NAMED_TIMES[text][1], explicit: true } };

    let m = text.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/i);
    if (m) {
        const h = parseInt(m[1], 10);
        const hour = hourWithPeriod(h, m[3]);
        return h >= 1 && h <= 12 ? { clock: { hour, minute: parseInt(m[2] || '0', 10), explicit: true } } : { error: 'invalid-time' };
    }
    m = text.match(new RegExp(`^(${PERIOD_RE})?\\s*(\\d{1,2}):([0-5]\\d)$`, 'i'));
    if (m) {
        const h = parseInt(m[2], 10);
        if (!m[1]) return h <= 23 ? { clock: { hour: h, minute: +m[3], explicit: true } } : { error: 'invalid-time' };
        const hour = hourWithPeriod(h, m[1]);
        return hour === null ? { error: 'invalid-time' } : { clock: { hour, minute: +m[3], explicit: true } };
    }
    m = text.match(new RegExp(`^(${PERIOD_RE})?\\s*(\\d{1,2})\\s*시(?:\\s*(\\d{1,2})\\s*분(\\s*전)?|\\s*(반))?$`, 'i'));
    if (m) {
        const h = parseInt(m[2], 10);
        const minute = m[5] ? 30 : parseInt(m[3] || '0', 10);
        if (minute > 59) return { error: 'invalid-time' };
        let clock;
        if (m[1]) {
            const hour = hourWithPeriod(h, m[1]);
            if (hour === null) return { error: 'invalid-time' };
            clock = { hour, minute: m[4] ? 0 : minute, explicit: true };
        } else {
            if (h > 24) return { error: 'invalid-time' };
            clock = { hour: h % 24, minute: m[4] ? 0 : minute, explicit: h > 12 || h === 0 };
        }
        if (m[4]) { // "9시 10분 전" = 08:50
            const t = ((clock.hour * 60 - minute) % 1440 + 1440) % 1440;
            clock = { ...clock, hour: Math.floor(t / 60), minute: t % 60 };
        }
        return { clock };
    }
    return { error: 'invalid-time' };
}
