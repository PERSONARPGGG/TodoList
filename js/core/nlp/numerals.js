/**
 * Korean numeral handling (pure).
 * Converts native ("세", "스물세") and Sino ("삼십", "이십오") numerals to digits
 * ONLY when they are followed by a TIME unit (시/시간/분/초/일/주/달/월/년), so ordinary words are never rewritten
 * ("이 회의" stays text, "세 시간" becomes "3시간").
 */

const NATIVE_ONES = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 석: 3, 넷: 4, 네: 4, 넉: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9 };
const NATIVE_TENS = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 };
const SINO_DIGITS = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const SINO_UNITS = { 십: 10, 백: 100 };

const NATIVE_ONES_RE = Object.keys(NATIVE_ONES).sort((a, b) => b.length - a.length).join('|');
const NATIVE_TENS_RE = Object.keys(NATIVE_TENS).join('|');
const NATIVE = `(?:(?:${NATIVE_TENS_RE})(?:${NATIVE_ONES_RE})?|(?:${NATIVE_ONES_RE}))`;
const SINO = '[영공일이삼사오육칠팔구십백]';

/** Native counters: 세 시간, 한 시, 열두 시 (counts like 번/개 are left as text on purpose) */
const NATIVE_UNITS = '시간|시|달|주일|주';
/** Sino counters: 삼십 분, 이십오 초, 이틀 is handled elsewhere */
const SINO_UNITS_RE = '시간|분|초|일|주일|주|개월|월|년';
/** What may directly follow a counter without it being part of another word. */
const AFTER = '(?=$|[^가-힣]|에|은|는|간|마다|동안|째|부터|까지|뒤|후|전|이|을|를|의|씩|만)';

export function parseNative(token) {
    const m = token.match(new RegExp(`^(${NATIVE_TENS_RE})?(${NATIVE_ONES_RE})?$`));
    if (!m || (!m[1] && !m[2])) return null;
    return (NATIVE_TENS[m[1]] || 0) + (NATIVE_ONES[m[2]] || 0);
}

export function parseSino(token) {
    if (!token || !/^[영공일이삼사오육칠팔구십백]+$/.test(token)) return null;
    let total = 0;
    let digit = null;
    for (const ch of token) {
        if (ch in SINO_DIGITS) {
            if (digit !== null) return null; // "이삼" style digit strings are not numbers here
            digit = SINO_DIGITS[ch];
        } else {
            total += (digit ?? 1) * SINO_UNITS[ch];
            digit = null;
        }
    }
    return total + (digit ?? 0);
}

/** Whole-word numeral → number (used by repeat/relative day words), or null. */
export function parseKoreanNumber(token) {
    if (/^\d+$/.test(token)) return Number(token);
    return parseNative(token) ?? parseSino(token);
}

/** Fixed-length idioms that are not composed from the tables above. */
const IDIOMS = [
    [/(?<![가-힣])일주일/g, '1주일'],
    [/(?<![가-힣])이주일/g, '2주일'],
    [/(?<![가-힣])삼십분/g, '30분'],
    [/(?<![가-힣])반\s*시간/g, '30분']
];

/** Rewrite "세 시간 뒤" → "3시간 뒤", "삼십 분" → "30분", "열두 시" → "12시". */
export function normalizeNumerals(text) {
    let out = text;
    for (const [re, to] of IDIOMS) out = out.replace(re, to);

    out = out.replace(new RegExp(`(?<![가-힣])(${NATIVE})\\s*(${NATIVE_UNITS})${AFTER}`, 'g'),
        (all, num, unit) => {
            const n = parseNative(num);
            return n === null ? all : `${n}${unit}`;
        });

    out = out.replace(new RegExp(`(?<![가-힣])(${SINO}+)\\s*(${SINO_UNITS_RE})${AFTER}`, 'g'),
        (all, num, unit) => {
            // A lone Sino digit is too easily a plain word: only "오분", "삼일" (attached, no space) count.
            if (num.length === 1 && (/\s/.test(all.slice(num.length, all.length - unit.length)) || !/^(분|초|일|주일|개월)$/.test(unit))) return all;
            const n = parseSino(num);
            return n === null ? all : `${n}${unit}`;
        });
    return out;
}

/** 하루/이틀/사흘… → day count (calendar days, not 24h blocks). */
export const DAY_COUNT_WORDS = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6, 이레: 7, 여드레: 8, 아흐레: 9, 열흘: 10 };
