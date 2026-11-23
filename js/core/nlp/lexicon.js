/**
 * Rule data for the Korean/English schedule parser — vocabulary only, no logic about
 * dates. Add a new expression here (and a corpus case in tests/fixtures/nlp-corpus.js)
 * instead of hard-coding it in the extractors. Bump NLP_RULES_VERSION when behaviour changes.
 */
export const NLP_SCHEMA_VERSION = '1.0';
export const NLP_RULES_VERSION = '1.2.0';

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
