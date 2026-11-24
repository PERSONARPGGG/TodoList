/**
 * Stage 3 — resolution (pure). Turns extracted facts into concrete calendar occurrences
 * relative to `now`, and decides when the input must be confirmed instead of guessed.
 *
 * Every decision goes through `note()` so `explain` can show *why* a result came out as it did
 * ("dates: 2026-11-14", "branch: recurring", "past-date: 09:00 is not after now").
 */
import { HOUR, DAY } from '../../../config.js';
import { ALL_DAYS } from '../lexicon.js';
import { warn, err } from '../facts.js';
import {
    startOfDay, addDays, addMonths, at, sameDay, dateKey, weekdayDate,
    validateAbsoluteDate, resolveAbsolute, resolveCalendarRef
} from './calendar.js';
import { preferred, nextClockToday } from './clock.js';

const MAX_OCCURRENCES = 62;
const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtTime = (d) => `${fmt(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Every date the sentence names, de-duplicated and sorted. May record 'invalid-date' errors. */
function collectDates(f, now, today0) {
    const dates = [];
    const invalid = (source) => err(f, 'invalid-date', 'That date does not exist in the calendar.', source);

    for (let a of f.absDates) {
        // "내년 1월 1일": the year word fixes the year (and is then checked like an explicit one).
        if (a.y === null && f.yearShift !== null && a.m !== null) a = { ...a, y: now.getFullYear() + f.yearShift };
        if (!validateAbsoluteDate(a, now)) { invalid(a.source); continue; }
        const d = resolveAbsolute(a, now, today0);
        if (d) dates.push(d); else invalid(a.source);
    }
    for (const item of f.calendarRefs) {
        const hit = resolveCalendarRef(item, f.yearShift, now, today0);
        if (!hit) { invalid(item.source); continue; }
        if (hit.rolled) warn(f, 'rolled-to-next-month', 'That day has passed this month; next month was used.', item.source);
        dates.push(hit.date);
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
 * @param {object} f      facts from the rules
 * @param {Date}   now    reference moment
 * @param {Array}  [trace] collects { step, detail } entries when provided
 * @returns {{occurrences: Date[], repeat: {type, days}, clarification: string|null, clarificationDetail: string|null}}
 */
export function resolveSchedule(f, now, trace = null) {
    f.currentRule = 'resolve';
    const note = (step, detail) => { if (trace) trace.push({ step, detail }); };
    const today0 = startOfDay(now);
    const out = { occurrences: [], repeat: { type: 'none', days: null }, clarification: null, clarificationDetail: null };
    const ask = (reason, detail) => {
        out.clarification = reason;
        out.clarificationDetail = detail;
        out.occurrences = [];
        note('ask', `${reason}: ${detail}`);
        return out;
    };

    let dates = collectDates(f, now, today0);
    note('dates', dates.length ? dates.map(fmt).join(', ') : '(none named)');

    // A crashed rule means the parse is partial — report it, but still resolve what we have.
    const blocking = f.errors.filter(e => e.code !== 'rule-crashed');
    if (blocking.length) {
        return ask(blocking[0].code === 'invalid-date' ? 'invalid-date' : 'invalid-time',
            `${blocking[0].code} in "${blocking[0].source}" (rule ${blocking[0].rule ?? '?'})`);
    }
    if ((f.weekOnly || f.monthOnly || (f.yearShift !== null && !f.absDates.length && !f.calendarRefs.length)) && dates.length === 0) {
        return ask('incomplete-date', 'a week/month/year was named without a day');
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
        note('span', `${f.spanDays} days from ${fmt(start)}`);
    }

    /* ---------- recurring ---------- */
    if (f.repeat.type !== 'none' && !spanned) {
        note('branch', `recurring (${f.repeat.type})`);
        // "매일 평일" narrows daily to weekdays; plain "매일" is every day; "매주" needs explicit days.
        const base = f.repeat.days?.length ? f.repeat.days : (f.repeat.type === 'weekly' ? [] : ALL_DAYS);
        if (!base.length) return ask('incomplete-date', 'a weekly repeat needs the weekday(s)');
        const allowed = base.filter(d => !f.excludedDays.includes(d));
        if (!allowed.length) {
            err(f, 'invalid-repeat', 'Every day of the repeat is excluded.');
            return ask('invalid-repeat', 'all repeat days are excluded');
        }
        const excludedDates = new Set(f.excludedRelDays.map(o => dateKey(addDays(today0, o))));
        const clocks = f.clocks.length ? f.clocks : [{ hour: allowed.length === 7 ? 8 : 9, minute: 0, explicit: true }];
        const ok = (d) => allowed.includes(d.getDay()) && !excludedDates.has(dateKey(d));
        if (dates.length && dates[0] < today0) return ask('past-date', `a repeat cannot start in the past (${fmt(dates[0])})`);

        for (const clock of clocks) {
            // A routine means the likely reading every day ("매일 8시" = 08:00, never tonight's 20:00).
            const first = dates[0] || today0;
            let cand = null;
            for (let i = 0; i < 400 && !cand; i++) {
                const day = addDays(first, i);
                if (ok(day) && at(day, preferred(clock)) > now) cand = at(day, preferred(clock));
            }
            if (!cand) return ask('invalid-repeat', 'no matching day found within 400 days');
            out.occurrences.push(cand);
        }
        out.repeat = { type: allowed.length === 7 ? 'daily' : 'weekly', days: allowed.length === 7 ? null : allowed };
        return finish(out, f, note);
    }

    /* ---------- one-off ---------- */
    if (f.relativeMs !== null) {
        note('branch', `relative offset ${f.relativeMs / 1000}s`);
        // "내일 2시간 뒤" keeps its day shift; a negative or absolute date can only be a contradiction.
        const dayShift = Math.max(0, f.relDays.length ? f.relDays[0] : 0);
        if (dates.some(d => d < today0) || f.absDates.length) {
            warn(f, 'date-ignored', 'A date was ignored because a "N분/시간 뒤" offset was also given.');
        }
        out.occurrences.push(new Date(now.getTime() + f.relativeMs + dayShift * DAY));
        return finish(out, f, note);
    }

    if (dates.length === 0) {
        note('branch', f.clocks.length ? 'clock only (today/tomorrow)' : 'nothing named → now + 1h');
        if (!f.clocks.length) out.occurrences.push(new Date(now.getTime() + HOUR));
        for (const clock of f.clocks) {
            const { date, rolled } = nextClockToday(clock, now);
            if (rolled && f.explicitToday) return ask('past-date', `${fmtTime(date)} — today's time has already passed`);
            out.occurrences.push(date);
        }
        return finish(out, f, note);
    }

    note('branch', 'one-off on named dates');
    const clocks = f.clocks.length ? f.clocks : [null];
    for (const date of dates) {
        for (const clock of clocks) {
            if (!clock && sameDay(date, today0)) { out.occurrences.push(new Date(now.getTime() + HOUR)); continue; }
            const when = at(date, clock ? preferred(clock) : { hour: 9, minute: 0 });
            if (when <= now) {
                const guess = clock && sameDay(date, today0) ? nextClockToday(clock, now) : null;
                if (guess && !guess.rolled) { out.occurrences.push(guess.date); continue; }
                return ask('past-date', `${fmtTime(when)} is not after now (${fmtTime(now)})`);
            }
            out.occurrences.push(when);
        }
    }
    return finish(out, f, note);
}

function finish(out, f, note) {
    const seen = new Set();
    out.occurrences = out.occurrences
        .filter(d => !seen.has(d.getTime()) && seen.add(d.getTime()))
        .sort((a, b) => a - b);
    if (out.occurrences.length > MAX_OCCURRENCES) {
        out.occurrences = out.occurrences.slice(0, MAX_OCCURRENCES);
        warn(f, 'too-many-occurrences', `Only the first ${MAX_OCCURRENCES} schedules were created.`);
    }
    note('occurrences', out.occurrences.map(fmtTime).join(' | '));
    return out;
}
