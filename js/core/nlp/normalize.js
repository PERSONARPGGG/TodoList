/**
 * Stage 1 — normalization (pure). Makes wording uniform WITHOUT changing meaning
 * (negations like "하지 마" are never touched). Each step is named, so a trace shows
 * exactly which step rewrote the text.
 */
import { normalizeNumerals } from './numerals.js';
import { COLLOQUIAL, GLUE_BEFORE } from './lexicon.js';

const MAX_ALIASES = 50;
const MAX_ALIAS_LENGTH = 40;

/**
 * User shortcuts: [{ from: '출근길', to: '오전 8시 30분' }]. Untrusted input — keep only sane entries,
 * longest `from` first so "점심시간" wins over "점심".
 */
export function sanitizeAliases(list) {
    if (!Array.isArray(list)) return [];
    return list
        .filter(a => a && typeof a.from === 'string' && typeof a.to === 'string')
        .map(a => ({ from: a.from.trim(), to: a.to.trim() }))
        .filter(a => a.from && a.to && a.from.length <= MAX_ALIAS_LENGTH && a.to.length <= MAX_ALIAS_LENGTH && a.from !== a.to)
        .slice(0, MAX_ALIASES)
        .sort((x, y) => y.from.length - x.from.length);
}

const TOKEN_START = '(?:다다음주|다음주|이번주|저번주|지난주|오늘|내일|모레|글피|매일|매주|평일|주말)';
const WEEKDAY_FULL = '[월화수목금토일]요일';

export const NORMALIZE_STEPS = [
    { id: 'unicode', run: (t) => t.normalize('NFKC').trim() },
    {
        id: 'punctuation',
        run: (t) => t.replace(/[!?~…]+\s*$/g, '').replace(/\.+\s*$/g, '').replace(/;/g, ',').replace(/\.(?=\s)/g, ' ').replace(/\s+/g, ' ')
    },
    {
        id: 'aliases',
        run: (t, options) => {
            for (const { from, to } of sanitizeAliases(options.aliases)) t = t.split(from).join(to);
            return t;
        }
    },
    { id: 'colloquial', run: (t) => COLLOQUIAL.reduce((s, [re, to]) => s.replace(re, to), t) },
    {
        id: 'spacing',
        run: (t) => t
            // "다음 주" → "다음주", "다음 달" → "다음달"
            .replace(/(이번|다음|다다음|저번|지난)\s+(주말|주|달)(?=\s|$|에|은|는|부터|까지)/g, '$1$2')
            // "오후 1 시 에" → "오후 1시에"
            .replace(/(\d)\s+(시간|시|분|초|일)(?![가-힣])/g, '$1$2')
            .replace(/(\d\s*(?:시|분|초|일))\s+(에서|에는|에|부터|까지|마다)(?=\s|$)/g, '$1$2')
            // "내일오후3시" → "내일 오후 3시"
            .replace(new RegExp(`(${TOKEN_START})(?=(?:${GLUE_BEFORE}|${WEEKDAY_FULL}))`, 'g'), '$1 ')
            .replace(new RegExp(`(${WEEKDAY_FULL})(?=(?:${GLUE_BEFORE}))`, 'g'), '$1 ')
            .replace(/(오전|오후|새벽|아침|낮|점심|저녁|밤)(?=\d)/g, '$1 ')
    },
    { id: 'numerals', run: (t) => normalizeNumerals(t) },
    { id: 'final', run: (t) => t.replace(/\s+/g, ' ').trim() }
];

/**
 * @param {string} text
 * @param {{aliases?: Array}} [options]
 * @param {Array} [trace] receives { step, before, after } for each step that changed the text
 */
export function normalizeText(text, options = {}, trace = null) {
    let t = String(text ?? '');
    for (const step of NORMALIZE_STEPS) {
        const before = t;
        t = step.run(t, options);
        if (trace && before !== t) trace.push({ step: step.id, before, after: t });
    }
    return t;
}
