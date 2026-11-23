/**
 * Stage 2 — extraction (pure). Pulls date/time/repeat phrases out of normalized text and
 * records them as raw "facts". It decides nothing about the calendar; resolve.js does that.
 * Every consumed phrase is removed from the scanner so what is left becomes the title.
 */
import {
    WEEKDAYS, WEEKDAYS_SHORT, WEEKDAY_GROUPS, ALL_DAYS, RELATIVE_DAYS, PERIODS, NAMED_TIMES,
    DAILY_WORDS, WEEKLY_WORDS, UNSUPPORTED_REPEAT_WORDS, EXCLUDE_WORDS, alt, hourWithPeriod
} from './lexicon.js';
import { DAY_COUNT_WORDS } from './numerals.js';

/* ---------- scanner ---------- */
export function createScanner(text) {
    let s = ` ${text} `;
    return {
        /** Remove the first match of `re` (only when `accept(match)` is true, if given). */
        take(re, accept) {
            const m = s.match(re);
            if (!m || (accept && !accept(m))) return null;
            s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
            return m;
        },
        takeAll(re, accept) {
            const out = [];
            let m;
            while ((m = this.take(re, accept))) out.push(m);
            return out;
        },
        peek(re) { return s.match(re); },
        rest() { return s.replace(/\s+/g, ' ').trim(); }
    };
}

export function createFacts() {
    return {
        repeat: { type: 'none', days: null },
        excludedDays: [],
        excludedRelDays: [],
        absDates: [],       // { y, m, d, source, validDate }
        weekdays: [],       // { wd, prefix, source }
        relDays: [],        // offsets in days from today
        offsetDays: null,   // "3일 뒤" / "이틀 뒤"
        offsetMonths: null, // "2개월 뒤"
        relativeMs: null,   // "30분 뒤"
        clocks: [],         // { hour, minute, explicit, source }
        clockInterval: null,// { minutes } with a from–to range
        clockRangeEnd: null,
        explicitToday: false,
        yearShift: null,
        spanDays: null,
        startAnchored: false,
        weekOnly: false,
        monthOnly: false,
        entities: [],
        errors: [],
        warnings: []
    };
}

const ent = (f, type, value, source) => f.entities.push({ type, value, source_text: String(source).trim(), confidence: 1 });
const err = (f, code, message, source) => f.errors.push({ code, message, source: String(source).trim() });
const warn = (f, code, message, source = '') => f.warnings.push({ code, message, source: String(source).trim() });

/* ---------- shared regex pieces ---------- */
const PART = '(?:(?:에서|에는|에|부터|까지|쯤|경|은|는)(?=\\s|,|$))?';
const LIST_SEP = '\\s*(?:,|·|/|과|와|랑|이랑|하고|및|그리고|or|and)\\s*';
const PERIOD_RE = alt(PERIODS);
const WD_FULL = alt(Object.keys(WEEKDAYS));
const WD_SHORT = alt(Object.keys(WEEKDAYS_SHORT));
const WEEK_PREFIX = '이번\\s*주|다음\\s*주|다다음\\s*주|저번\\s*주|지난\\s*주|next\\s+week|this\\s+week|다음|이번|next|this';
const EXCLUDE_RE = alt(EXCLUDE_WORDS);
const REL_WORDS = alt(Object.keys(RELATIVE_DAYS));
const dayOfWord = (w) => WEEKDAYS[w.toLowerCase()] ?? WEEKDAYS_SHORT[w];

function parseWeekdayList(text) {
    const days = [];
    for (const m of text.matchAll(new RegExp(`${WD_FULL}|${WD_SHORT}`, 'gi'))) {
        const d = dayOfWord(m[0]);
        if (d !== undefined && !days.includes(d)) days.push(d);
    }
    return days;
}

/* ---------- 1. exclusions: "토요일과 일요일은 제외", "오늘은 실행하지 말고" ---------- */
export function extractExclusions(sc, f) {
    for (const m of sc.takeAll(new RegExp(`(?<=\\s)(오늘|내일|모레)(?:은|는)\\s*(?:[가-힣]+\\s*)?(?:하지\\s*)?(?:${EXCLUDE_RE})(?:해줘|해|하고)?(?=\\s|,|$)`))) {
        f.excludedRelDays.push(RELATIVE_DAYS[m[1]]);
        ent(f, 'EXCLUDE_DATE', RELATIVE_DAYS[m[1]], m[0]);
    }
    const groups = alt(Object.keys(WEEKDAY_GROUPS));
    const item = `(?:${WD_FULL}|${WD_SHORT}|${groups})`;
    const re = new RegExp(`(?<=\\s)(?:단[,\\s]+|다만[,\\s]+)?(${item}(?:${LIST_SEP}${item})*)(?:은|는|을|를)?\\s*(?:${EXCLUDE_RE})(?:해줘|해|하고|해서)?(?=\\s|,|$)`, 'i');
    for (const m of sc.takeAll(re)) {
        for (const g of Object.keys(WEEKDAY_GROUPS)) if (m[1].includes(g)) f.excludedDays.push(...WEEKDAY_GROUPS[g]);
        f.excludedDays.push(...parseWeekdayList(m[1].replace(new RegExp(groups, 'g'), '')));
        ent(f, 'EXCLUDE_DAYS', [...new Set(f.excludedDays)], m[0]);
    }
    sc.take(/(?<=\s)(?:단|다만),?(?=\s)/);
    f.excludedDays = [...new Set(f.excludedDays)].sort();
}

/* ---------- 2. repeat words ---------- */
export function extractRepeat(sc, f) {
    const rep = f.repeat;
    const daily = sc.take(new RegExp(`(?<=\\s)(?:${alt(DAILY_WORDS)})(?=\\s|,|$)`, 'i'));
    const weekly = sc.take(new RegExp(`(?<=\\s)(?:${alt(WEEKLY_WORDS)})(?=\\s|,|$)`, 'i'));
    if (daily) { rep.type = 'daily'; ent(f, 'FREQUENCY', 'daily', daily[0]); }
    if (weekly) { rep.type = 'weekly'; ent(f, 'FREQUENCY', 'weekly', weekly[0]); }
    // "every monday": the word is only a repeat marker when a weekday follows
    const every = sc.take(new RegExp(`(?<=\\s)(?:every|each)(?=\\s+(?:${WD_FULL})(?![A-Za-z]))`, 'i'));
    if (every) { rep.type = 'weekly'; ent(f, 'FREQUENCY', 'weekly', every[0]); }

    for (const [kind, words] of Object.entries(UNSUPPORTED_REPEAT_WORDS)) {
        if (kind === 'interval') continue;
        const m = sc.take(new RegExp(`(?<=\\s)(?:${alt(words)})(?=\\s|,|$)`, 'i'));
        if (m) warn(f, 'unsupported-repeat', `Repeat "${kind}" is not supported yet; created as a one-time task.`, m[0]);
    }

    // 평일 / 주말 as the repeat pattern (not "이번 주말", which is a date)
    const group = sc.take(new RegExp(`(?<!이번|다음)(?<=\\s)(${alt(Object.keys(WEEKDAY_GROUPS))})(?:에|마다)?(?=\\s|,|$)`));
    if (group) {
        rep.days = [...WEEKDAY_GROUPS[group[1]]];
        if (rep.type === 'none') rep.type = 'weekly';
        ent(f, 'FREQUENCY', group[1], group[0]);
    }
}

/* ---------- 3. relative durations: "30분 뒤", "1시간 반 뒤", "3일 뒤", "이틀 뒤" ---------- */
export function extractRelative(sc, f) {
    const HOURS_MS = 3600000, MIN_MS = 60000;
    const ko = sc.take(/(?<=\s)(?:(\d+)\s*시간(?:\s*(\d+)\s*분|\s*(반))?|(\d+)\s*분|(\d+)\s*초)\s*(?:뒤|후|있다가|이따가?)(?:에)?(?=\s|,|$)/);
    if (ko) {
        f.relativeMs = (parseInt(ko[1] || '0', 10) * HOURS_MS)
            + ((ko[3] ? 30 : parseInt(ko[2] || ko[4] || '0', 10)) * MIN_MS)
            + parseInt(ko[5] || '0', 10) * 1000;
        ent(f, 'DURATION', f.relativeMs / 1000, ko[0]);
        return;
    }
    const H = '(?:h|hrs?|hours?)', M = '(?:m|mins?|minutes?)';
    const en = sc.take(new RegExp(
        `(?<=\\s)(?:in\\s+)?\\+?(?:(\\d+)\\s*${H}(?:\\s*(\\d+)\\s*${M})?|(\\d+)\\s*${M})(?:\\s+(?:later|from now))?(?=\\s)`, 'i'));
    if (en) {
        f.relativeMs = (parseInt(en[1] || '0', 10) * HOURS_MS) + (parseInt(en[2] || en[3] || '0', 10) * MIN_MS);
        ent(f, 'DURATION', f.relativeMs / 1000, en[0]);
        return;
    }
    const days = sc.take(/(?<=\s)(?:(\d+)\s*(일|주일|주|개월|달)|(하루|이틀|사흘|나흘|닷새|엿새|이레|여드레|아흐레|열흘))\s*(?:뒤|후)(?:에)?(?=\s|,|$)/);
    if (days) {
        if (days[3]) f.offsetDays = DAY_COUNT_WORDS[days[3]];
        else {
            const n = parseInt(days[1], 10);
            if (/^(개월|달)$/.test(days[2])) f.offsetMonths = n;
            else f.offsetDays = days[2] === '일' ? n : n * 7;
        }
        ent(f, 'DATE', { offsetDays: f.offsetDays, offsetMonths: f.offsetMonths }, days[0]);
        return;
    }
    // "Read 3 days of docs" is not a date: require "in …" or "… later".
    const enDays = sc.take(/(?<=\s)(?:in\s+)?(\d+)\s*(days?|weeks?)(?:\s+(?:later|from now)|(?=\s))/i,
        m => /\bin\b|later|from now/i.test(m[0]));
    if (enDays) {
        f.offsetDays = parseInt(enDays[1], 10) * (/^w/i.test(enDays[2]) ? 7 : 1);
        ent(f, 'DATE', { offsetDays: f.offsetDays }, enDays[0]);
    }
}

/* ---------- 4. absolute dates ---------- */
const isRealDate = (y, m, d) => {
    const t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};

export function extractAbsoluteDates(sc, f) {
    const push = (y, m, d, source, extra = {}) => {
        f.absDates.push({ y, m, d, source: source.trim(), ...extra });
        ent(f, 'DATE', { year: y ?? null, month: m ?? null, day: d }, source);
        if (/부터/.test(source)) f.startAnchored = true;
    };

    for (const m of sc.takeAll(/(?<=\s)(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?:일)?(?:에|부터|까지)?(?=\s|,|$)/)) push(+m[1], +m[2], +m[3], m[0]);
    for (const m of sc.takeAll(/(?<=\s)(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?:에|부터|까지)?(?=\s|,|$)/)) push(+m[1], +m[2], +m[3], m[0]);
    for (const m of sc.takeAll(/(?<=\s)(다음\s*달|이번\s*달|다다음\s*달)\s*(\d{1,2})일(?:에|부터|까지)?(?=\s|,|$)/)) {
        push(null, null, +m[2], m[0], { monthShift: /다다음/.test(m[1]) ? 2 : /다음/.test(m[1]) ? 1 : 0 });
    }
    for (const m of sc.takeAll(/(?<=\s)(\d{1,2})월\s*(\d{1,2})일(?:에|부터|까지)?(?=\s|,|$)/)) push(null, +m[1], +m[2], m[0]);
    for (const m of sc.takeAll(/(?<=\s)(\d{1,2})\/(\d{1,2})(?:에|부터|까지)?(?=\s|,|$)/,
        m => +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31)) push(null, +m[1], +m[2], m[0]);
    // bare day-of-month: "25일에" (never "3일간"/"3일 뒤", handled earlier)
    for (const m of sc.takeAll(/(?<=\s)(\d{1,2})일(?!간|\s*(?:뒤|후|동안))(?:에|부터|까지)?(?=\s|,|$)/)) push(null, null, +m[1], m[0], { dayOnly: true });
}

export function validateAbsoluteDate(a, now) {
    const year = a.y ?? now.getFullYear();
    if (a.m === null && a.monthShift === undefined && !a.dayOnly) return false;
    if (a.m !== null && (a.m < 1 || a.m > 12)) return false;
    if (a.d < 1 || a.d > 31) return false;
    if (a.m !== null) return isRealDate(year, a.m, a.d) || (a.y === null && a.m === 2 && a.d === 29);
    return true;
}

/* ---------- 5. weekdays ---------- */
export function extractWeekdays(sc, f) {
    const weekendWord = sc.take(/(?<=\s)(이번|다음)\s*주말(?:에|은|는)?(?=\s|,|$)/);
    if (weekendWord) {
        f.weekdays.push({ wd: 6, prefix: weekendWord[1] === '다음' ? '다음주' : '이번주', source: weekendWord[0] });
        warn(f, 'weekend-assumed-saturday', 'A weekend was assumed to mean Saturday.', weekendWord[0]);
        ent(f, 'DATE', { weekday: 6 }, weekendWord[0]);
    }

    const ITEM = `(?:${WD_FULL}|${WD_SHORT})`;
    const normPrefix = (p) => (p ? p.replace(/\s+/g, '').toLowerCase() : null);

    // "월요일부터 금요일까지", "월~금": a run of days (wraps over Sunday)
    const range = sc.take(new RegExp(`(?<=\\s)(?:on\\s+)?(${WEEK_PREFIX})?\\s*(${ITEM})\\s*(?:부터|~|-|에서)\\s*(${ITEM})(?:까지)?(?=\\s|,|$)`, 'i'));
    if (range) {
        const a = dayOfWord(range[2]);
        const b = dayOfWord(range[3]);
        const days = [];
        for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b || days.length === 7) break; }
        const prefix = normPrefix(range[1]);
        if (f.repeat.type !== 'none') {
            f.repeat.type = 'weekly';
            f.repeat.days = [...new Set([...(f.repeat.days || []), ...days])].sort();
            if (prefix) f.weekdays.push({ wd: a, prefix, source: range[0] }); // start of the first week
        } else {
            // One-off range: the first day, then consecutive days ("금요일부터 월요일까지" = Fri, Sat, Sun, Mon).
            f.weekdays.push({ wd: a, prefix, source: range[0] });
            if (days.length > 1) f.spanDays = days.length;
        }
        ent(f, 'DATE', { weekdays: days, prefix }, range[0]);
        return;
    }

    const full = sc.take(new RegExp(`(?<=\\s)(?:on\\s+)?(${WEEK_PREFIX})?\\s*((?:${WD_FULL})(?:(?:${LIST_SEP}|\\s+)(?:${WD_FULL}))*)(마다)?${PART}(?![A-Za-z])`, 'i'));
    let hit = full;
    if (!hit) {
        // glued runs like "월수금" are only trusted together with a repeat/prefix word
        const SHORT_LIST = `(?:${WD_SHORT})(?:(?:${LIST_SEP}|\\s+)?(?:${WD_SHORT}))*`;
        const re = new RegExp(`(?<=\\s)(${WEEK_PREFIX})?\\s*(${SHORT_LIST})(마다)?${PART}(?=\\s|,|$)`);
        hit = sc.take(re, m => {
            const strictSep = /[,·/과와랑]/.test(m[2]) && m[2].length > 1;
            return !!(m[1] || f.repeat.type !== 'none' || m[3] || strictSep);
        });
    }
    if (!hit) return;
    const days = parseWeekdayList(hit[2]);
    if (hit[3] && f.repeat.type === 'none') f.repeat.type = 'weekly';
    const prefix = normPrefix(hit[1]);
    // "매일 월요일" / "매주 월요일": the weekday narrows the repeat — unless it is a start ("월요일부터")
    if (f.repeat.type !== 'none' && !/부터/.test(hit[0])) {
        f.repeat.type = 'weekly';
        f.repeat.days = [...new Set([...(f.repeat.days || []), ...days])].sort();
    } else for (const wd of days) f.weekdays.push({ wd, prefix, source: hit[0] });
    ent(f, 'DATE', { weekdays: days, prefix }, hit[0]);
    if (prefix === '다음' || prefix === 'next') warn(f, 'ambiguous-next-weekday', '"다음 요일" was read as the nearest upcoming one.', hit[0]);
}

/* ---------- 6. relative day words ---------- */
export function extractRelativeDayWords(sc, f) {
    const re = new RegExp(`(?<=\\s)(${REL_WORDS})(?:은|는|에|과|와|랑|이랑|하고|및|,|부터|까지)?(?=\\s|,|$)`, 'i');
    for (const m of sc.takeAll(re)) {
        const off = RELATIVE_DAYS[m[1].toLowerCase()];
        if (!f.relDays.includes(off)) f.relDays.push(off);
        if (off === 0) f.explicitToday = true;
        if (/부터/.test(m[0])) f.startAnchored = true;
        ent(f, 'DATE', { offsetDays: off }, m[0]);
    }
    // Korean words glued to the next word: "내일회의"
    const glued = sc.take(/(?<=\s)(모레|내일)(?=[가-힣])/);
    if (glued) {
        const off = RELATIVE_DAYS[glued[1]];
        if (!f.relDays.includes(off)) f.relDays.push(off);
        ent(f, 'DATE', { offsetDays: off }, glued[0]);
    }
}

/* ---------- 7. vague week / month ---------- */
export function extractVagueCalendar(sc, f) {
    const week = sc.takeAll(/(?<=\s)(이번\s*주|다음\s*주|다다음\s*주|next\s+week|this\s+week)(?:에|은|는)?(?=\s|,|$)/i);
    const month = sc.takeAll(/(?<=\s)(다음\s*달|이번\s*달|다다음\s*달|next\s+month|this\s+month|\d{1,2}월|january|february|march|april|may|june|july|august|september|october|november|december)(?:에|은|는)?(?=\s|,|$)/i);
    if (week.length) f.weekOnly = true;
    if (month.length) f.monthOnly = true;
    f.vagueSource = [...week, ...month].map(m => m[0].trim());
}

/* ---------- 8. clock times ---------- */
const PIECE = `\\d{1,2}(?::[0-5]\\d)?\\s*(?:am|pm)(?![a-z])|(?:(?:${PERIOD_RE})\\s*)?(?:\\d{1,2}\\s*시(?!간)(?:\\s*\\d{1,2}\\s*분(?:\\s*전)?|\\s*반)?|(?:[01]?\\d|2[0-3]):[0-5]\\d)|정오|자정`;

/** Parse one clock phrase such as "오후 3시 30분", "13:20", "3pm", "정오". Returns {clock}|{error}. */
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

export function extractClocks(sc, f) {
    // from–to range, optionally stepped: "오후 2시부터 5시까지 30분 간격으로"
    const range = sc.take(new RegExp(`(?<=\\s)(${PIECE})\\s*부터\\s*(${PIECE})\\s*까지(?:\\s*(\\d+)\\s*(분|시간)\\s*(?:간격|마다|씩)(?:으로)?)?(?:에)?(?=\\s|,|$)`, 'i'));
    if (range) {
        const a = parseClockPiece(range[1]);
        const b = parseClockPiece(range[2]);
        if (a.error || b.error) { err(f, 'invalid-time', 'The time range contains an impossible time.', range[0]); return; }
        const start = a.clock;
        let end = b.clock;
        if (!/오전|오후|am|pm|새벽|아침|낮|점심|저녁|밤/i.test(range[2]) && end.hour < 12 && end.hour * 60 + end.minute <= start.hour * 60 + start.minute) {
            end = { ...end, hour: end.hour + 12 };
        }
        const startMin = start.hour * 60 + start.minute;
        const endMin = end.hour * 60 + end.minute;
        ent(f, 'TIME', { from: start, to: end }, range[0]);
        if (range[3]) {
            const step = parseInt(range[3], 10) * (range[4] === '시간' ? 60 : 1);
            if (step <= 0) { err(f, 'invalid-interval', 'The interval must be greater than zero.', range[0]); return; }
            if (endMin < startMin) { err(f, 'invalid-time', 'The end time is earlier than the start time.', range[0]); return; }
            f.clockInterval = { minutes: step };
            for (let t = startMin, n = 0; t <= endMin; t += step, n++) {
                if (n >= 48) { warn(f, 'too-many-occurrences', 'Only the first 48 times were created.', range[0]); break; }
                f.clocks.push({ hour: Math.floor(t / 60), minute: t % 60, explicit: true, source: range[0].trim() });
            }
        } else {
            f.clocks.push({ ...start, source: range[0].trim() });
            f.clockRangeEnd = end;
            warn(f, 'range-end-ignored', 'Only the start time is stored; end times are not supported yet.', range[0]);
        }
        return;
    }

    const single = new RegExp(`(?<=\\s)(?:(?:at|by|@)\\s+)?(${PIECE})(?:(?:에서|에는|에|와|과|랑|이랑|하고|부터|까지|쯤|경)(?=\\s|,|$))?`, 'i');
    for (const m of sc.takeAll(single)) {
        const parsed = parseClockPiece(m[1]);
        if (parsed.error) { err(f, 'invalid-time', 'That time does not exist on a clock.', m[0]); continue; }
        f.clocks.push({ ...parsed.clock, source: m[0].trim() });
        ent(f, 'TIME', { hour: parsed.clock.hour, minute: parsed.clock.minute }, m[0]);
        if (!parsed.clock.explicit) warn(f, 'ambiguous-meridiem', 'AM/PM was not given; the likeliest reading was used.', m[0]);
    }
    // a "N분 간격/마다" cycle with no range is not storable yet
    const cycle = sc.take(/(?<=\s)(\d+)\s*(?:분|시간)\s*(?:간격|마다)(?:으로)?(?=\s|,|$)/);
    if (cycle) warn(f, 'unsupported-repeat', 'Interval repeats without a time range are not supported yet.', cycle[0]);
}

/* ---------- 9. year words: "올해/내년/작년" ---------- */
const YEAR_WORDS = { 올해: 0, 금년: 0, 내년: 1, 명년: 1, 내후년: 2, 작년: -1, 재작년: -2 };
export function extractYearWords(sc, f) {
    const m = sc.take(new RegExp(`(?<=\\s)(${alt(Object.keys(YEAR_WORDS))})(?:에|은|는)?(?=\\s|,|$)`));
    if (!m) return;
    f.yearShift = YEAR_WORDS[m[1]];
    ent(f, 'DATE', { yearShift: f.yearShift }, m[0]);
}

/* ---------- 10. day spans: "3일간", "3일 동안" ---------- */
export function extractSpan(sc, f) {
    const m = sc.take(/(?<=\s)(\d{1,3})\s*일\s*(?:간|동안)(?=\s|,|$)/);
    if (!m) return;
    f.spanDays = parseInt(m[1], 10);
    ent(f, 'DURATION', { days: f.spanDays }, m[0]);
    if (f.spanDays > 62) warn(f, 'too-many-occurrences', 'Only the first 62 days were created.', m[0]);
}

/* ---------- 11. a bare part of the day: "내일 저녁 식사", "매일 아침" ---------- */
const PERIOD_DEFAULT_HOUR = { 새벽: 5, 아침: 8, 오전: 9, 점심: 12, 낮: 13, 오후: 15, 저녁: 19, 밤: 21 };
export function extractPeriodOnly(sc, f) {
    if (f.clocks.length || f.relativeMs !== null) return;
    const dated = f.relDays.length || f.weekdays.length || f.absDates.length || f.offsetDays !== null
        || f.offsetMonths !== null || f.repeat.type !== 'none';
    if (!dated) return; // "저녁 식사 준비" alone is just a title
    const re = new RegExp(`(?<=\\s)(${alt(Object.keys(PERIOD_DEFAULT_HOUR))})(에|은|는)?(?=\\s|,|$)`);
    const m = sc.peek(re);
    if (!m) return;
    // 오전/오후/새벽/낮 are pure time words; 아침/점심/저녁/밤 stay in the title ("저녁 식사") unless attached to 에/은/는.
    if (/^(오전|오후|새벽|낮)$/.test(m[1]) || m[2]) sc.take(re);
    f.clocks.push({ hour: PERIOD_DEFAULT_HOUR[m[1]], minute: 0, explicit: true, source: m[0].trim() });
    ent(f, 'TIME', { hour: PERIOD_DEFAULT_HOUR[m[1]], minute: 0, approximate: true }, m[0]);
    warn(f, 'period-default', `"${m[1]}" was given without an hour; ${PERIOD_DEFAULT_HOUR[m[1]]}:00 was used.`, m[0]);
}
