import { ent } from '../facts.js';

/**
 * Calendar dates written out: 2027-01-03 · 2027년 1월 3일 · 11월 25일 · 12/25 · 다음달 5일 · 25일.
 * Validation (2월 30일 …) happens in resolve/calendar.js so this rule only records what was said.
 */
export default {
    id: 'absolute-date',
    since: '1.1.0',
    description: 'Written-out calendar dates (ISO, 년월일, 월일, M/D, day-of-month, 다음달 N일).',
    run(sc, f) {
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
        // bare day-of-month: "25일에" (never "3일간"/"3일 뒤", handled by earlier rules)
        for (const m of sc.takeAll(/(?<=\s)(\d{1,2})일(?!간|\s*(?:뒤|후|동안))(?:에|부터|까지)?(?=\s|,|$)/)) push(null, null, +m[1], m[0], { dayOnly: true });
    }
};
