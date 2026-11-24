/**
 * How a clock time spoken without AM/PM ("3시") is read. All the guessing lives here.
 */
import { addDays, at } from './calendar.js';

/**
 * A clock on a day that is not today: 1–6 are afternoon, 7–11 morning, 12 noon.
 * ("내일 3시" = 15:00, never 03:00.) Explicit times are returned unchanged.
 */
export function preferred(clock) {
    if (clock.explicit || clock.hour < 1 || clock.hour > 11) return clock;
    return { ...clock, hour: clock.hour <= 6 ? clock.hour + 12 : clock.hour };
}

/**
 * Next time `clock` occurs from `now`. For an ambiguous hour both readings are tried, earliest
 * first ("3시" at 14:00 → 15:00); the evening reading is only allowed up to 9 ("10시" at 14:00
 * means tomorrow morning, not 22:00). `rolled` = the time had already passed today.
 */
export function nextClockToday(clock, now) {
    const options = [at(now, clock)];
    if (!clock.explicit && clock.hour >= 1 && clock.hour <= 9) options.push(at(now, { ...clock, hour: clock.hour + 12 }));
    const hit = options.sort((a, b) => a - b).find(d => d > now);
    if (hit) return { date: hit, rolled: false };
    return { date: addDays(at(now, preferred(clock)), 1), rolled: true };
}
