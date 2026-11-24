/**
 * Rule data for the Korean/English schedule parser — vocabulary only, no logic about
 * dates. Add a new expression here (and a corpus case in tests/fixtures/nlp-corpus.js)
 * instead of hard-coding it in the extractors. Bump NLP_RULES_VERSION when behaviour changes.
 */
export const NLP_SCHEMA_VERSION = '1.1';
export const NLP_RULES_VERSION = '1.3.0';

/** Longest-first alternation helper so "월요일" wins over "월". */
export const alt = (words) => [...words].sort((a, b) => b.length - a.length).join('|');

/* ---------- Weekdays ---------- */
export const WEEKDAYS = {
    일요일: 0, 월요일: 1, 화요일: 2, 수요일: 3, 목요일: 4, 금요일: 5, 토요일: 6,
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
    sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6
};
/** One-letter forms are only trusted in a list or after 매주/이번주/다음주 (a bare "일" is a word). */
export const WEEKDAYS_SHORT = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
export const WEEKDAY_GROUPS = { 평일: [1, 2, 3, 4, 5], 주말: [0, 6], 휴일: [0, 6] };
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/* ---------- Relative days ---------- */
export const RELATIVE_DAYS = {
    그글피: 4, 글피: 3, 내일모레: 2, 모레: 2, 내일: 1, 오늘: 0, 어제: -1, 그저께: -2, 그제: -2, 엊그제: -2,
    'day after tomorrow': 2, tomorrow: 1, tmrw: 1, tmr: 1, today: 0, yesterday: -1
};

/* ---------- Day period → 24h conversion ---------- */
export const PERIODS = ['오전', '오후', '새벽', '아침', '낮', '점심', '저녁', '밤', 'am', 'pm'];

/**
 * Convert a 12h-style hour spoken with a period word to 0–23.
 * Returns null when the hour is impossible for that period ("오후 99시", "새벽 9시" is fine).
 */
export function hourWithPeriod(hour, period) {
    const p = period.toLowerCase();
    if (hour < 0 || hour > 12) return null;
    switch (p) {
        case 'am': case '오전': case '아침': return hour === 12 ? 0 : hour;
        case '새벽': return hour === 12 ? 0 : hour;
        case 'pm': case '오후': case '점심': return hour === 12 ? 12 : hour + 12;
        case '낮': return hour === 12 ? 12 : (hour <= 6 ? hour + 12 : hour);
        case '저녁': return hour === 12 ? 0 : hour + 12;
        case '밤': return hour === 12 ? 0 : (hour <= 5 ? hour : hour + 12);
        default: return null;
    }
}

/* ---------- Named clock times ---------- */
export const NAMED_TIMES = { 정오: [12, 0], 자정: [0, 0] };

/* ---------- Recurrence words ---------- */
export const DAILY_WORDS = ['매일', '날마다', '하루도 빠짐없이', 'daily', 'everyday', 'every day', 'each day'];
export const WEEKLY_WORDS = ['매주', '주마다', 'weekly', 'every week', 'each week'];
/** Repeat cycles the task model cannot store yet — we warn instead of silently making a one-off. */
export const UNSUPPORTED_REPEAT_WORDS = {
    monthly: ['매월', '매달', '달마다', '월마다', 'monthly', 'every month'],
    yearly: ['매년', '해마다', '연례', 'yearly', 'annually', 'every year'],
    'every-other-day': ['격일', '이틀마다', '이틀에 한 번'],
    interval: ['간격', '마다']
};

/** Words that remove a day/weekday group from a repeat ("토요일은 제외", "주말 빼고"). */
export const EXCLUDE_WORDS = ['제외', '빼고', '빼줘', '빼', '쉬고', '말고', '건너뛰고', '건너뛰어', 'except', 'excluding', 'skip'];

/* ---------- Command-ish words that are not part of a title ---------- */
export const COMMAND_SUFFIX_RE = /\s+(?:(?:일정|스케줄)\s*)?(?:잡아|잡아줘|잡아주세요|등록해줘|등록해|등록|추가해줘|추가해|추가|예약해줘|예약해|예약|맞춰줘|맞춰|설정해줘|설정해|설정|만들어줘|만들어|넣어줘|넣어|알려줘|알려|저장해줘|저장해)\s*(?:줘|주세요|줄래|라)?\s*$/i;

/* ---------- Year / part-of-day / ordinal words ---------- */
export const YEAR_WORDS = { 올해: 0, 금년: 0, 내년: 1, 명년: 1, 내후년: 2, 작년: -1, 재작년: -2 };

/** Hour used when a part of the day is given without a clock ("내일 저녁 식사" → 19:00). */
export const PERIOD_DEFAULT_HOUR = { 새벽: 5, 아침: 8, 오전: 9, 점심: 12, 낮: 13, 오후: 15, 저녁: 19, 밤: 21 };

/** "둘째 주 월요일", "마지막 금요일": -1 means the last one of the month. */
export const ORDINALS = { 첫째: 1, 둘째: 2, 셋째: 3, 넷째: 4, 다섯째: 5, 마지막: -1 };

export const MONTH_EDGE_WORDS = { 말일: 'end', 월말: 'end', '마지막날': 'end', 월초: 'start', 초하루: 'start' };

/* ---------- Colloquial spellings → standard words (applied before extraction) ---------- */
const H = '(?<![가-힣])'; // not glued to a preceding Hangul syllable
export const COLLOQUIAL = [
    [new RegExp(`${H}다담주(?![가-힣])`, 'g'), '다다음주'],
    [new RegExp(`${H}담주(?![가-힣])`, 'g'), '다음주'],
    [new RegExp(`${H}담달(?![가-힣])`, 'g'), '다음달'],
    [new RegExp(`${H}낼모레(?![가-힣])`, 'g'), '모레'],
    [new RegExp(`${H}낼(?![가-힣])`, 'g'), '내일'],
    [new RegExp(`${H}낼(?=\\d|오전|오후)`, 'g'), '내일 '],
    [new RegExp(`${H}([월화수목금토일])욜(?![가-힣])`, 'g'), '$1요일'],
    // "모래" is a common typo of 모레, but only trusted right before a time word
    [new RegExp(`${H}모래(?=\\s*(?:\\d|오전|오후|아침|저녁|밤|새벽|낮|점심)|에(?:\\s|$))`, 'g'), '모레']
];

/** Known tokens that get a space when typed glued together: "내일오후3시" → "내일 오후 3시". */
export const GLUE_BEFORE = '오전|오후|새벽|아침|낮|점심|저녁|밤|정오|자정|\\d';
