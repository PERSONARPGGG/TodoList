import { PERIOD_DEFAULT_HOUR, alt } from '../lexicon.js';
import { ent, warn } from '../facts.js';

/**
 * A part of the day with no hour: "내일 저녁 식사" → 19:00, "내일 오후 회의" → 15:00.
 * Only when the sentence already has a day or repeat ("저녁 식사 준비" alone is just a title).
 */
export default {
    id: 'period-only',
    since: '1.2.0',
    description: 'Default hour for a bare 오전/오후/아침/저녁/밤 when a day or repeat is present.',
    when: (f) => f.relativeMs === null && f.clocks.length === 0,
    run(sc, f) {
        const dated = f.relDays.length || f.weekdays.length || f.absDates.length || f.calendarRefs.length
            || f.offsetDays !== null || f.offsetMonths !== null || f.repeat.type !== 'none';
        if (!dated) return;
        const re = new RegExp(`(?<=\\s)(${alt(Object.keys(PERIOD_DEFAULT_HOUR))})(에|은|는)?(?=\\s|,|$)`);
        const m = sc.peek(re);
        if (!m) return;
        // 오전/오후/새벽/낮 are pure time words; 아침/점심/저녁/밤 stay in the title ("저녁 식사") unless attached to 에/은/는.
        if (/^(오전|오후|새벽|낮)$/.test(m[1]) || m[2]) sc.take(re);
        const hour = PERIOD_DEFAULT_HOUR[m[1]];
        f.clocks.push({ hour, minute: 0, explicit: true, source: m[0].trim() });
        ent(f, 'TIME', { hour, minute: 0, approximate: true }, m[0]);
        warn(f, 'period-default', `"${m[1]}" was given without an hour; ${hour}:00 was used.`, m[0]);
    }
};
