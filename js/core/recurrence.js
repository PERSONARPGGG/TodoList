/**
 * Daily-routine time math (pure functions).
 */
export const REPEAT_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Local "HH:MM" of a date — the clock time a daily routine repeats at. */
export function toRepeatAt(time) {
    const d = new Date(time);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function isValidRepeatAt(value) {
    return REPEAT_RE.test(value || '');
}

/**
 * Weekday filter for a repeating task: sorted unique 0 (Sun) – 6 (Sat), or null meaning "every day".
 * Seven days, nothing valid, or junk all collapse to null so old data keeps working.
 */
export function normalizeRepeatDays(value) {
    if (!Array.isArray(value)) return null;
    const days = [...new Set(value.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
    return days.length > 0 && days.length < 7 ? days : null;
}

/**
 * Next run of a repeating task strictly after `now` (today or a later allowed weekday).
 * Uses `repeatAt` so a one-off delay ("+1H" today) doesn't shift every future day.
 */
export function nextOccurrence(task, now) {
    const clock = isValidRepeatAt(task.repeatAt) ? task.repeatAt : toRepeatAt(task.time);
    const [h, m] = clock.split(':').map(Number);
    const next = new Date(now);
    next.setHours(h, m, 0, 0);
    const days = normalizeRepeatDays(task.repeatDays);
    if (next <= now) next.setDate(next.getDate() + 1);
    for (let i = 0; days && !days.includes(next.getDay()) && i < 7; i++) next.setDate(next.getDate() + 1);
    return next;
}
