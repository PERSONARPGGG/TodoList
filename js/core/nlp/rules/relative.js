import { ent } from '../facts.js';
import { DAY_COUNT_WORDS } from '../numerals.js';

const HOURS_MS = 3600000;
const MIN_MS = 60000;

/** "30분 뒤", "1시간 반 뒤", "3일 뒤", "이틀 뒤", "2개월 후", "in 3 days". */
export default {
    id: 'relative',
    since: '1.1.0',
    description: 'Offsets from now: minutes/hours (→ relativeMs) and days/weeks/months (→ offsetDays/offsetMonths).',
    run(sc, f) {
        const ko = sc.take(/(?<=\s)(?:(\d+)\s*시간(?:\s*(\d+)\s*분|\s*(반))?|(\d+)\s*분|(\d+)\s*초)\s*(?:뒤|후|있다가|이따가?)(?:에)?(?=\s|,|$)/);
        if (ko) {
            f.relativeMs = (parseInt(ko[1] || '0', 10) * HOURS_MS)
                + ((ko[3] ? 30 : parseInt(ko[2] || ko[4] || '0', 10)) * MIN_MS)
                + parseInt(ko[5] || '0', 10) * 1000;
            ent(f, 'DURATION', f.relativeMs / 1000, ko[0]);
            return;
        }
        const H = '(?:h|hrs?|hours?)';
        const M = '(?:m|mins?|minutes?)';
        const en = sc.take(new RegExp(
            `(?<=\\s)(?:in\\s+)?\\+?(?:(\\d+)\\s*${H}(?:\\s*(\\d+)\\s*${M})?|(\\d+)\\s*${M})(?:\\s+(?:later|from now))?(?=\\s)`, 'i'));
        if (en) {
            f.relativeMs = (parseInt(en[1] || '0', 10) * HOURS_MS) + (parseInt(en[2] || en[3] || '0', 10) * MIN_MS);
            ent(f, 'DURATION', f.relativeMs / 1000, en[0]);
            return;
        }
        const days = sc.take(/(?<=\s)(?:(\d+)\s*(일|주일|주|개월|달)|(하루|이틀|사흘|나흘|닷새|엿새|이레|여드레|아흐레|열흘))\s*(?:뒤|후)(?:에)?(?=\s|,|$)/);
        if (days) {
            if (days[3]) f.offsetDays = DAY_COUNT_WORDS[days[3]];
            else {
                const n = parseInt(days[1], 10);
                if (/^(개월|달)$/.test(days[2])) f.offsetMonths = n;
                else f.offsetDays = days[2] === '일' ? n : n * 7;
            }
            ent(f, 'DATE', { offsetDays: f.offsetDays, offsetMonths: f.offsetMonths }, days[0]);
            return;
        }
        // "Read 3 days of docs" is not a date: require "in …" or "… later".
        const enDays = sc.take(/(?<=\s)(?:in\s+)?(\d+)\s*(days?|weeks?)(?:\s+(?:later|from now)|(?=\s))/i,
            m => /\bin\b|later|from now/i.test(m[0]));
        if (enDays) {
            f.offsetDays = parseInt(enDays[1], 10) * (/^w/i.test(enDays[2]) ? 7 : 1);
            ent(f, 'DATE', { offsetDays: f.offsetDays }, enDays[0]);
        }
    }
};
