import { MONTH_EDGE_WORDS, alt } from '../lexicon.js';
import { ent } from '../facts.js';
import { MONTH_REF, parseMonthRef } from '../patterns.js';

/** "말일", "월말", "이번달 말일", "11월 말일", "월초" — first or last day of a month. */
export default {
    id: 'month-edge',
    since: '1.3.0',
    description: 'First/last day of a month.',
    run(sc, f) {
        const words = Object.keys(MONTH_EDGE_WORDS).map(w => (w === '마지막날' ? '마지막\\s*날' : w));
        const re = new RegExp(`(?<=\\s)(?:(${MONTH_REF})\\s*)?(${alt(words)})(?:에|은|는)?(?=\\s|,|$)`);
        for (const m of sc.takeAll(re)) {
            const ref = parseMonthRef(m[1]);
            const edge = MONTH_EDGE_WORDS[m[2].replace(/\s+/g, '')];
            f.calendarRefs.push({ kind: 'month-edge', edge, ref: ref || { monthShift: 0, implicit: true }, source: m[0].trim() });
            ent(f, 'DATE', { monthEdge: edge, month: ref }, m[0]);
        }
    }
};
