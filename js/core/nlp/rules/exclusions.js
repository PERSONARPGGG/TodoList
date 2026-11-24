import { RELATIVE_DAYS, WEEKDAY_GROUPS, alt } from '../lexicon.js';
import { ent } from '../facts.js';
import { LIST_SEP, WD_FULL, WD_SHORT, EXCLUDE_RE, parseWeekdayList } from '../patterns.js';

/** "토요일과 일요일은 제외", "주말 빼고", "오늘은 실행하지 말고" — runs first so those words are not read as dates. */
export default {
    id: 'exclusions',
    since: '1.1.0',
    description: 'Days or weekday groups removed from a repeat, and "오늘은 …말고".',
    run(sc, f) {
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
};
