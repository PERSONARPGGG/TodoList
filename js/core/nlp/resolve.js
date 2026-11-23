/**
 * Stage 3 — resolution (pure). Turns extracted facts into concrete calendar occurrences
 * relative to `now`, and decides when the input must be confirmed by the user instead of guessed.
 */
import { HOUR, DAY } from '../../config.js';
import { ALL_DAYS } from './lexicon.js';
import { validateAbsoluteDate } from './extract.js';

const MAX_OCCURRENCES = 62;

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const at = (day, clock) => { const x = new Date(day); x.setHours(clock.hour, clock.minute, 0, 0); return x; };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function addMonths(d, n) {
    const x = new Date(d);
    const day = x.getDate();
    x.setDate(1);
    x.setMonth(x.getMonth() + n);
    x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
    return x;
}

/** Calendar weeks start on Monday (Sunday closes the week), matching the existing "다음주" behaviour. */
function weekdayDate(wd, prefix, today0) {
    const cur = today0.getDay();
    const monday = addDays(today0, -((cur + 6) % 7));
    const idx = (wd + 6) % 7;
    switch (prefix) {
        case '다음주': case 'nextweek': return addDays(monday, 7 + idx);
        case '다다음주': return addDays(monday, 14 + idx);
        case '저번주': case '지난주': return addDays(monday, -7 + idx);
        case '이번주': case 'thisweek': return addDays(monday, idx);
        default: return addDays(today0, (wd - cur + 7) % 7 || 7);
    }
}

function resolveAbsolute(a, now, today0) {
    if (a.dayOnly) {
        for (let i = 0; i < 12; i++) {
            const base = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), i);
            const c = new Date(base.getFullYear(), base.getMonth(), a.d);
            if (c.getMonth() === base.getMonth() && c >= today0) return c;
        }
        return null;
    }
    if (a.monthShift !== undefined) {
        const base = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), a.monthShift);
        const c = new Date(base.getFullYear(), base.getMonth(), a.d);
        return c.getMonth() === base.getMonth() ? c : null;
    }
    if (a.y !== null) return new Date(a.y, a.m - 1, a.d);
    for (let y = now.getFullYear(); y <= now.getFullYear() + 4; y++) {
        const c = new Date(y, a.m - 1, a.d);
        if (c.getMonth() === a.m - 1 && c >= today0) return c; // a past month/day means next year
    }
    return null;
}

function collectDates(f, now, today0) {
    const dates = [];
    for (let a of f.absDates) {
        // "내년 1월 1일": the year word fixes the year (and is then checked like an explicit one).
        if (a.y === null && f.yearShift !== null && a.m !== null) a = { ...a, y: now.getFullYear() + f.yearShift };
        if (!validateAbsoluteDate(a, now)) {
            f.errors.push({ code: 'invalid-date', message: 'That date does not exist in the calendar.', source: a.source });
            continue;
        }
        const d = resolveAbsolute(a, now, today0);
        if (d) dates.push(d);
        else f.errors.push({ code: 'invalid-date', message: 'That date does not exist in the calendar.', source: a.source });
    }
    // An explicit calendar date outranks a weekday name ("11월 25일 수요일").
    if (!dates.length) for (const w of f.weekdays) dates.push(weekdayDate(w.wd, w.prefix, today0));
    for (const off of f.relDays) dates.push(addDays(today0, off));
    if (f.offsetDays !== null) dates.push(addDays(today0, f.offsetDays));
    if (f.offsetMonths !== null) dates.push(addMonths(today0, f.offsetMonths));

    const seen = new Set();
    return dates.filter(d => !seen.has(dateKey(d)) && seen.add(dateKey(d))).sort((a, b) => a - b);
}

/**
 * A clock said without AM/PM ("3시") on a day that is not today: 1–6 are afternoon, 7–11 morning,
 * 12 noon. ("내일 3시" is 15:00, never 03:00.) Explicit times are returned unchanged.
 */
function preferred(clock) {
    if (clock.explicit || clock.hour < 1 || clock.hour > 11) return clock;
    return { ...clock, hour: clock.hour <= 6 ? clock.hour + 12 : clock.hour };
}

/**
 * Next time `clock` occurs from `now`. For an ambiguous hour both readings are tried, earliest
 * first ("3시" at 14:00 → 15:00); the evening reading is only allowed up to 9 ("10시" at 14:00
 * means tomorrow morning, not 22:00). `rolled` tells the caller the time had already passed today.
 */
function nextClockToday(clock, now) {
    const options = [at(now, clock)];
    if (!clock.explicit && clock.hour >= 1 && clock.hour <= 9) options.push(at(now, { ...clock, hour: clock.hour + 12 }));
    const hit = options.sort((a, b) => a - b).find(d => d > now);
    if (hit) return { date: hit, rolled: false };
    return { date: addDays(at(now, preferred(clock)), 1), rolled: true };
}

export function resolveSchedule(f, now) {
    const today0 = startOfDay(now);
    const out = { occurrences: [], repeat: { type: 'none', days: null }, clarification: null };
    let dates = collectDates(f, now, today0);

    if (f.errors.length) {
        out.clarification = f.errors[0].code === 'invalid-date' ? 'invalid-date' : 'invalid-time';
        return out;
    }
    if ((f.weekOnly || f.monthOnly || (f.yearShift !== null && !f.absDates.length)) && dates.length === 0) {
        out.clarification = 'incomplete-date';
        return out;
    }

    // "내일부터 3일간 운동": N consecutive days become N one-off tasks (the model has no end date).
    const spanned = f.spanDays > 1;
    if (spanned) {
        // No explicit start: begin today if that time is still ahead, otherwise tomorrow.
        const todayOpen = !f.clocks.length || nextClockToday(f.clocks[0], now).date.getTime() < addDays(today0, 1).getTime();
        const start = dates[0] || (todayOpen ? today0 : addDays(today0, 1));
        const span = [];
        for (let i = 0; span.length < f.spanDays && i < 400; i++) {
            const d = addDays(start, i);
            if (!f.excludedDays.includes(d.getDay())) span.push(d);
        }
        dates = span;
    }

    /* ---------- recurring ---------- */
    if (f.repeat.type !== 'none' && !spanned) {
        // "매일 평일" narrows daily to weekdays; plain "매일" is every day; "매주" needs explicit days.
        const base = f.repeat.days?.length ? f.repeat.days : (f.repeat.type === 'weekly' ? [] : ALL_DAYS);
        if (!base.length) { out.clarification = 'incomplete-date'; return out; }
        const allowed = base.filter(d => !f.excludedDays.includes(d));
        if (!allowed.length) {
            f.errors.push({ code: 'invalid-repeat', message: 'Every day of the repeat is excluded.', source: '' });
            out.clarification = 'invalid-repeat';
            return out;
        }
        const excludedDates = new Set(f.excludedRelDays.map(o => dateKey(addDays(today0, o))));
        const clocks = f.clocks.length ? f.clocks : [{ hour: allowed.length === 7 ? 8 : 9, minute: 0, explicit: true }];
        const ok = (d) => allowed.includes(d.getDay()) && !excludedDates.has(dateKey(d));
        if (dates.length && dates[0] < today0) { out.clarification = 'past-date'; return out; } // a repeat cannot start in the past

        for (const clock of clocks) {
            // A routine means the likely reading every day ("매일 8시" = 08:00, never tonight's 20:00).
            const first = dates[0] || today0;
            let cand = null;
            for (let i = 0; i < 400 && !cand; i++) {
                const day = addDays(first, i);
                if (ok(day) && at(day, preferred(clock)) > now) cand = at(day, preferred(clock));
            }
            if (!cand) { out.clarification = 'invalid-repeat'; out.occurrences = []; return out; }
            out.occurrences.push(cand);
        }
        out.repeat = { type: allowed.length === 7 ? 'daily' : 'weekly', days: allowed.length === 7 ? null : allowed };
        return finish(out, f);
    }

    /* ---------- one-off ---------- */
    if (f.relativeMs !== null) {
        // "내일 2시간 뒤" keeps its day shift; a negative or absolute date can only be a contradiction.
        const dayShift = Math.max(0, f.relDays.length ? f.relDays[0] : 0);
        if (dates.some(d => d < today0) || f.absDates.length) {
            f.warnings.push({ code: 'date-ignored', message: 'A date was ignored because a "N분/시간 뒤" offset was also given.', source: '' });
        }
        out.occurrences.push(new Date(now.getTime() + f.relativeMs + dayShift * DAY));
        return finish(out, f);
    }

    if (dates.length === 0) {
        if (!f.clocks.length) out.occurrences.push(new Date(now.getTime() + HOUR));
        for (const clock of f.clocks) {
            const { date, rolled } = nextClockToday(clock, now);
            if (rolled && f.explicitToday) { out.clarification = 'past-date'; return out; }
            out.occurrences.push(date);
        }
        return finish(out, f);
    }

    const clocks = f.clocks.length ? f.clocks : [null];
    for (const date of dates) {
        for (const clock of clocks) {
            if (!clock && sameDay(date, today0)) { out.occurrences.push(new Date(now.getTime() + HOUR)); continue; }
            const when = at(date, clock ? preferred(clock) : { hour: 9, minute: 0 });
            if (when <= now) {
                const guess = clock && sameDay(date, today0) ? nextClockToday(clock, now) : null;
                if (guess && !guess.rolled) { out.occurrences.push(guess.date); continue; }
                out.clarification = 'past-date';
                return out;
            }
            out.occurrences.push(when);
        }
    }
    return finish(out, f);
}

function finish(out, f) {
    const seen = new Set();
    out.occurrences = out.occurrences
        .filter(d => !seen.has(d.getTime()) && seen.add(d.getTime()))
        .sort((a, b) => a - b);
    if (out.occurrences.length > MAX_OCCURRENCES) {
        out.occurrences = out.occurrences.slice(0, MAX_OCCURRENCES);
        f.warnings.push({ code: 'too-many-occurrences', message: `Only the first ${MAX_OCCURRENCES} schedules were created.`, source: '' });
    }
    return out;
}
