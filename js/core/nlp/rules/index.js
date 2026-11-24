/**
 * The rule registry — the ONE place that decides which extraction rules exist and in what order.
 *
 * Add a rule:  1) create rules/<id>.js exporting { id, since, description, run(sc, facts), when? }
 *              2) import it below and put it in RULES at the right position
 *              3) add corpus rows in tests/fixtures/nlp-corpus.js (tests/nlp-rules.test.js fails if
 *                 a file in this folder is not registered)
 *
 * Order matters: a rule consumes the words it understands, later rules never see them.
 * More specific forms go before the general ones they would otherwise be mistaken for.
 */
import exclusions from './exclusions.js';
import repeat from './repeat.js';
import relative from './relative.js';
import year from './year.js';
import span from './span.js';
import absoluteDate from './absolute-date.js';
import nthWeekday from './nth-weekday.js';
import monthEdge from './month-edge.js';
import weekdays from './weekdays.js';
import relativeDayWords from './relative-day-words.js';
import vagueCalendar from './vague-calendar.js';
import clocks from './clocks.js';
import periodOnly from './period-only.js';

export const RULES = Object.freeze([
    exclusions,        // "토·일 제외", "오늘은 말고" — before anything reads those weekdays as dates
    repeat,            // 매일 / 매주 / every / 평일
    relative,          // 30분 뒤, 3일 뒤 — before bare "3일"
    year,              // 내년 …
    span,              // 3일간 — before bare "3일"
    absoluteDate,      // 2027-01-03, 11월 25일, 25일
    nthWeekday,        // 둘째 주 월요일 — before plain weekdays
    monthEdge,         // 말일 / 월초
    weekdays,          // 월요일, 월수금, 월~금, 다음주 금요일
    relativeDayWords,  // 내일, 모레
    vagueCalendar,     // 다음주 / 12월 alone → ask
    clocks,            // 3시 30분, 15:30, 2시부터 5시까지 30분 간격
    periodOnly         // 내일 저녁 (no hour)
]);

export const RULE_IDS = Object.freeze(RULES.map(r => r.id));
