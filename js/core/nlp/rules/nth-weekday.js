import { ORDINALS, alt } from '../lexicon.js';
import { ent } from '../facts.js';
import { MONTH_REF, WD_FULL, dayOfWord, parseMonthRef } from '../patterns.js';

/**
 * "둘째 주 월요일", "다음달 첫째 금요일", "11월 셋째 주 수요일", "이번달 마지막 금요일".
 * Resolved in resolve/calendar.js. With no month named it means this month, or next month
 * when that day has already passed (and says so in a warning).
 */
export default {
    id: 'nth-weekday',
    since: '1.3.0',
    description: 'The Nth (or last) weekday of a month.',
    run(sc, f) {
        const re = new RegExp(`(?<=\\s)(?:(${MONTH_REF})\\s*)?(${alt(Object.keys(ORDINALS))})\\s*(?:주\\s*)?(${WD_FULL})(?:에|은|는)?(?=\\s|,|$)`, 'i');
        for (const m of sc.takeAll(re)) {
            const ref = parseMonthRef(m[1]);
            f.calendarRefs.push({ kind: 'nth-weekday', n: ORDINALS[m[2]], wd: dayOfWord(m[3]), ref: ref || { monthShift: 0, implicit: true }, source: m[0].trim() });
            ent(f, 'DATE', { nthWeekday: ORDINALS[m[2]], weekday: dayOfWord(m[3]), month: ref }, m[0]);
        }
    }
};
