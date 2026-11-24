/**
 * Calendar maths (pure, local time). No parsing here and no policy — just "which day is that".
 * Weeks start on Monday (Sunday closes the week), matching how "다음주" is understood.
 */
export const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const at = (day, clock) => { const x = new Date(day); x.setHours(clock.hour, clock.minute, 0, 0); return x; };
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dateKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Month arithmetic that clamps the day (Jan 31 + 1 month = Feb 28/29, never March 3). */
export function addMonths(d, n) {
    const x = new Date(d);
    const day = x.getDate();
    x.setDate(1);
    x.setMonth(x.getMonth() + n);
    x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
    return x;
}

export const isRealDate = (y, m, d) => {
    const t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};

/** "다음주 금요일" etc. A bare weekday means the next one strictly after today. */
export function weekdayDate(wd, prefix, today0) {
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

/** Is a written date (month/day, with or without year) a real calendar date? */
export function validateAbsoluteDate(a, now) {
    const year = a.y ?? now.getFullYear();
    if (a.m === null && a.monthShift === undefined && !a.dayOnly) return false;
    if (a.m !== null && (a.m < 1 || a.m > 12)) return false;
    if (a.d < 1 || a.d > 31) return false;
    if (a.m !== null) return isRealDate(year, a.m, a.d) || (a.y === null && a.m === 2 && a.d === 29);
    return true;
}

/** A written date → Date, or null when no such day exists. A past month/day without a year means next year. */
export function resolveAbsolute(a, now, today0) {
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
        if (c.getMonth() === a.m - 1 && c >= today0) return c;
    }
    return null;
}

/** The nth (1–5) or last (-1) weekday `wd` of month `m0` (0-based) of year `y`; null if that month has no such day. */
export function nthWeekdayOf(y, m0, wd, n) {
    if (n === -1) {
        const last = new Date(y, m0 + 1, 0);
        return new Date(y, m0, last.getDate() - ((last.getDay() - wd + 7) % 7));
    }
    const first = new Date(y, m0, 1);
    const day = 1 + ((wd - first.getDay() + 7) % 7) + 7 * (n - 1);
    const d = new Date(y, m0, day);
    return d.getMonth() === m0 ? d : null;
}

/**
 * "둘째 주 월요일" / "말일" → a Date. `ref` is { month } | { monthShift } | { monthShift: 0, implicit: true }.
 * Returns { date, rolled } or null (invalid, e.g. a fifth Friday that does not exist).
 * With no month named, a day already past rolls to next month (rolled = true so a warning can say so);
 * a month number without a year rolls to next year, like written dates do.
 */
export function resolveCalendarRef(refItem, yearShift, now, today0) {
    const { ref } = refItem;
    const compute = (y, m0) => {
        if (refItem.kind === 'nth-weekday') return nthWeekdayOf(y, m0, refItem.wd, refItem.n);
        return refItem.edge === 'end' ? new Date(y, m0 + 1, 0) : new Date(y, m0, 1);
    };
    const year = now.getFullYear();
    const tries = [];
    if (ref.month !== undefined) {
        if (yearShift !== null) tries.push([year + yearShift, ref.month - 1]);
        else tries.push([year, ref.month - 1], [year + 1, ref.month - 1]);
    } else {
        const base = addMonths(new Date(year, now.getMonth(), 1), ref.monthShift);
        const y = base.getFullYear() + (yearShift || 0);
        tries.push([y, base.getMonth()]);
        if (ref.implicit) {
            const next = addMonths(base, 1);
            tries.push([next.getFullYear(), next.getMonth()]);
        }
    }
    let first = null;
    for (let i = 0; i < tries.length; i++) {
        const d = compute(tries[i][0], tries[i][1]);
        if (i === 0) first = d;
        if (d && d >= today0) return { date: d, rolled: i > 0 && !!ref.implicit };
    }
    return first ? { date: first, rolled: false } : null; // past: the caller asks about it
}
