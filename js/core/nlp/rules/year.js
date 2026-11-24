import { YEAR_WORDS, alt } from '../lexicon.js';
import { ent } from '../facts.js';

/** "올해 / 내년 / 내후년 / 작년" — fixes the year of a month/day date. */
export default {
    id: 'year',
    since: '1.2.0',
    description: 'Year words; applied to dates that give no year.',
    run(sc, f) {
        const m = sc.take(new RegExp(`(?<=\\s)(${alt(Object.keys(YEAR_WORDS))})(?:에|은|는)?(?=\\s|,|$)`));
        if (!m) return;
        f.yearShift = YEAR_WORDS[m[1]];
        ent(f, 'DATE', { yearShift: f.yearShift }, m[0]);
    }
};
