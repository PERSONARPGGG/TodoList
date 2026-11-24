import {
    WEEKDAY_GROUPS, DAILY_WORDS, WEEKLY_WORDS, UNSUPPORTED_REPEAT_WORDS, alt
} from '../lexicon.js';
import { ent, warn } from '../facts.js';
import { WD_FULL } from '../patterns.js';

/** 매일 / 매주 / every monday / 평일 / 주말 — and warnings for cycles the task model cannot store. */
export default {
    id: 'repeat',
    since: '1.1.0',
    description: 'Repeat words: daily, weekly, every <weekday>, 평일/주말; warns for monthly/yearly/every-other-day.',
    run(sc, f) {
        const rep = f.repeat;
        const daily = sc.take(new RegExp(`(?<=\\s)(?:${alt(DAILY_WORDS)})(?=\\s|,|$)`, 'i'));
        const weekly = sc.take(new RegExp(`(?<=\\s)(?:${alt(WEEKLY_WORDS)})(?=\\s|,|$)`, 'i'));
        if (daily) { rep.type = 'daily'; ent(f, 'FREQUENCY', 'daily', daily[0]); }
        if (weekly) { rep.type = 'weekly'; ent(f, 'FREQUENCY', 'weekly', weekly[0]); }
        // "every monday": the word is only a repeat marker when a weekday follows
        const every = sc.take(new RegExp(`(?<=\\s)(?:every|each)(?=\\s+(?:${WD_FULL})(?![A-Za-z]))`, 'i'));
        if (every) { rep.type = 'weekly'; ent(f, 'FREQUENCY', 'weekly', every[0]); }

        for (const [kind, words] of Object.entries(UNSUPPORTED_REPEAT_WORDS)) {
            if (kind === 'interval') continue;
            const m = sc.take(new RegExp(`(?<=\\s)(?:${alt(words)})(?=\\s|,|$)`, 'i'));
            if (m) warn(f, 'unsupported-repeat', `Repeat "${kind}" is not supported yet; created as a one-time task.`, m[0]);
        }

        // 평일 / 주말 as the repeat pattern (not "이번 주말", which is a date)
        const group = sc.take(new RegExp(`(?<!이번|다음)(?<=\\s)(${alt(Object.keys(WEEKDAY_GROUPS))})(?:에|마다)?(?=\\s|,|$)`));
        if (group) {
            rep.days = [...WEEKDAY_GROUPS[group[1]]];
            if (rep.type === 'none') rep.type = 'weekly';
            ent(f, 'FREQUENCY', group[1], group[0]);
        }
    }
};
