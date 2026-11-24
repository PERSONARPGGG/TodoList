/**
 * Regex building blocks shared by several rules (built once from the lexicon).
 * Rule-specific patterns stay inside their own rule file.
 */
import {
    WEEKDAYS, WEEKDAYS_SHORT, RELATIVE_DAYS, PERIODS, EXCLUDE_WORDS, alt
} from './lexicon.js';

/** An optional particle glued to a phrase ("3시에", "금요일부터"), only at a word edge. */
export const PART = '(?:(?:에서|에는|에|부터|까지|쯤|경|은|는)(?=\\s|,|$))?';
export const LIST_SEP = '\\s*(?:,|·|/|과|와|랑|이랑|하고|및|그리고|or|and)\\s*';

export const PERIOD_RE = alt(PERIODS);
export const WD_FULL = alt(Object.keys(WEEKDAYS));
export const WD_SHORT = alt(Object.keys(WEEKDAYS_SHORT));
export const WEEK_PREFIX = '이번\\s*주|다음\\s*주|다다음\\s*주|저번\\s*주|지난\\s*주|next\\s+week|this\\s+week|다음|이번|next|this';
export const EXCLUDE_RE = alt(EXCLUDE_WORDS);
export const REL_WORDS = alt(Object.keys(RELATIVE_DAYS));

/** "다음달", "11월" … used by month-relative rules. */
export const MONTH_REF = '다다음\\s*달|다음\\s*달|이번\\s*달|\\d{1,2}월';

export function parseMonthRef(text) {
    if (!text) return null;
    if (/다다음/.test(text)) return { monthShift: 2 };
    if (/다음/.test(text)) return { monthShift: 1 };
    if (/이번/.test(text)) return { monthShift: 0 };
    const month = parseInt(text, 10);
    return Number.isFinite(month) ? { month } : null;
}

export const dayOfWord = (w) => WEEKDAYS[w.toLowerCase()] ?? WEEKDAYS_SHORT[w];

export function parseWeekdayList(text) {
    const days = [];
    for (const m of text.matchAll(new RegExp(`${WD_FULL}|${WD_SHORT}`, 'gi'))) {
        const d = dayOfWord(m[0]);
        if (d !== undefined && !days.includes(d)) days.push(d);
    }
    return days;
}

/** One clock phrase: "오후 3시 30분", "15:30", "3pm", "정오", "9시 10분 전". */
export const CLOCK_PIECE = `\\d{1,2}(?::[0-5]\\d)?\\s*(?:am|pm)(?![a-z])|(?:(?:${PERIOD_RE})\\s*)?(?:\\d{1,2}\\s*시(?!간)(?:\\s*\\d{1,2}\\s*분(?:\\s*전(?![가-힣]))?|\\s*반)?|(?:[01]?\\d|2[0-3]):[0-5]\\d)|정오|자정`;
