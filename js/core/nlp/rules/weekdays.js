import { ent, warn } from '../facts.js';
import { LIST_SEP, PART, WD_FULL, WD_SHORT, WEEK_PREFIX, dayOfWord, parseWeekdayList } from '../patterns.js';

const normPrefix = (p) => (p ? p.replace(/\s+/g, '').toLowerCase() : null);

/**
 * Weekday names: single, lists ("월요일과 금요일", "월수금"), runs ("월~금", "금요일부터 월요일까지"),
 * "이번/다음주 X", "이번 주말". Inside a repeat they narrow the repeat days; otherwise they are dates.
 */
export default {
    id: 'weekdays',
    since: '1.1.0',
    description: 'Weekday names, lists, ranges and week prefixes.',
    run(sc, f) {
        const weekendWord = sc.take(/(?<=\s)(이번|다음)\s*주말(?:에|은|는)?(?=\s|,|$)/);
        if (weekendWord) {
            f.weekdays.push({ wd: 6, prefix: weekendWord[1] === '다음' ? '다음주' : '이번주', source: weekendWord[0] });
            warn(f, 'weekend-assumed-saturday', 'A weekend was assumed to mean Saturday.', weekendWord[0]);
            ent(f, 'DATE', { weekday: 6 }, weekendWord[0]);
        }

        const ITEM = `(?:${WD_FULL}|${WD_SHORT})`;

        // "월요일부터 금요일까지", "월~금": a run of days (wraps over Sunday)
        const range = sc.take(new RegExp(`(?<=\\s)(?:on\\s+)?(${WEEK_PREFIX})?\\s*(${ITEM})\\s*(?:부터|~|-|에서)\\s*(${ITEM})(?:까지)?(?=\\s|,|$)`, 'i'));
        if (range) {
            const a = dayOfWord(range[2]);
            const b = dayOfWord(range[3]);
            const days = [];
            for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b || days.length === 7) break; }
            const prefix = normPrefix(range[1]);
            if (f.repeat.type !== 'none') {
                f.repeat.type = 'weekly';
                f.repeat.days = [...new Set([...(f.repeat.days || []), ...days])].sort();
                if (prefix) f.weekdays.push({ wd: a, prefix, source: range[0] }); // start of the first week
            } else {
                // One-off range: the first day, then consecutive days ("금요일부터 월요일까지" = Fri, Sat, Sun, Mon).
                f.weekdays.push({ wd: a, prefix, source: range[0] });
                if (days.length > 1) f.spanDays = days.length;
            }
            ent(f, 'DATE', { weekdays: days, prefix }, range[0]);
            return;
        }

        let hit = sc.take(new RegExp(`(?<=\\s)(?:on\\s+)?(${WEEK_PREFIX})?\\s*((?:${WD_FULL})(?:(?:${LIST_SEP}|\\s+)(?:${WD_FULL}))*)(마다)?${PART}(?![A-Za-z])`, 'i'));
        if (!hit) {
            // glued runs like "월수금" are only trusted together with a repeat/prefix word
            const SHORT_LIST = `(?:${WD_SHORT})(?:(?:${LIST_SEP}|\\s+)?(?:${WD_SHORT}))*`;
            const re = new RegExp(`(?<=\\s)(${WEEK_PREFIX})?\\s*(${SHORT_LIST})(마다)?${PART}(?=\\s|,|$)`);
            hit = sc.take(re, m => {
                const strictSep = /[,·/과와랑]/.test(m[2]) && m[2].length > 1;
                return !!(m[1] || f.repeat.type !== 'none' || m[3] || strictSep);
            });
        }
        if (!hit) return;
        const days = parseWeekdayList(hit[2]);
        if (hit[3] && f.repeat.type === 'none') f.repeat.type = 'weekly';
        const prefix = normPrefix(hit[1]);
        // "매일 월요일" / "매주 월요일": the weekday narrows the repeat — unless it is a start ("월요일부터")
        if (f.repeat.type !== 'none' && !/부터/.test(hit[0])) {
            f.repeat.type = 'weekly';
            f.repeat.days = [...new Set([...(f.repeat.days || []), ...days])].sort();
        } else for (const wd of days) f.weekdays.push({ wd, prefix, source: hit[0] });
        ent(f, 'DATE', { weekdays: days, prefix }, hit[0]);
        if (prefix === '다음' || prefix === 'next') warn(f, 'ambiguous-next-weekday', '"다음 요일" was read as the nearest upcoming one.', hit[0]);
    }
};
