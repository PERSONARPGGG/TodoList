import { RELATIVE_DAYS } from '../lexicon.js';
import { ent } from '../facts.js';
import { REL_WORDS } from '../patterns.js';

/** 오늘 / 내일 / 모레 / 글피 / 어제 / 그제 (+ "내일과 모레" lists, "내일부터"). */
export default {
    id: 'relative-day-words',
    since: '1.1.0',
    description: 'Day words relative to today, including lists and the glued form "내일회의".',
    run(sc, f) {
        const re = new RegExp(`(?<=\\s)(${REL_WORDS})(?:은|는|에|과|와|랑|이랑|하고|및|,|부터|까지)?(?=\\s|,|$)`, 'i');
        for (const m of sc.takeAll(re)) {
            const off = RELATIVE_DAYS[m[1].toLowerCase()];
            if (!f.relDays.includes(off)) f.relDays.push(off);
            if (off === 0) f.explicitToday = true;
            if (/부터/.test(m[0])) f.startAnchored = true;
            ent(f, 'DATE', { offsetDays: off }, m[0]);
        }
        // Korean words glued to the next word: "내일회의"
        const glued = sc.take(/(?<=\s)(모레|내일)(?=[가-힣])/);
        if (glued) {
            const off = RELATIVE_DAYS[glued[1]];
            if (!f.relDays.includes(off)) f.relDays.push(off);
            ent(f, 'DATE', { offsetDays: off }, glued[0]);
        }
    }
};
