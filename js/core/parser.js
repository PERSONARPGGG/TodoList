/**
 * Natural-language quick entry (pure function — no storage, no DOM, no network).
 *
 * Pipeline (each stage lives in core/nlp/ and can be tested on its own):
 *   normalize → extract (facts) → resolve (calendar) → validate → structured result
 *
 *   numerals.js  Korean numerals → digits        ("세 시간 뒤" → "3시간 뒤")
 *   lexicon.js   vocabulary tables + rules version
 *   extract.js   text → facts (dates, clocks, repeat, exclusions) with source text
 *   resolve.js   facts + now → concrete occurrences, or "ask the user"
 *
 * Legacy fields { title, time (ISO), isDaily, needsClarification } are preserved; the richer
 * fields (occurrences, repeat, entities, validation) are additive.
 */
import { normalizeNumerals } from './nlp/numerals.js';
import { NLP_SCHEMA_VERSION, NLP_RULES_VERSION, COMMAND_SUFFIX_RE } from './nlp/lexicon.js';
import {
    createScanner, createFacts, extractExclusions, extractRepeat, extractRelative,
    extractAbsoluteDates, extractWeekdays, extractRelativeDayWords, extractVagueCalendar, extractClocks,
    extractYearWords, extractSpan, extractPeriodOnly
} from './nlp/extract.js';
import { resolveSchedule } from './nlp/resolve.js';
import { toRepeatAt } from './recurrence.js';

export { NLP_SCHEMA_VERSION, NLP_RULES_VERSION };

/** Warnings that mean "we guessed" — the UI may want to show them. */
const GUESS_CODES = new Set(['ambiguous-meridiem', 'ambiguous-next-weekday', 'weekend-assumed-saturday']);

/** Stage 1: make wording uniform without changing meaning (negations are left intact). */
export function normalizeText(text) {
    let t = String(text ?? '').normalize('NFKC').trim();
    t = t.replace(/[!?~…]+\s*$/g, '').replace(/\.+\s*$/g, '').replace(/;/g, ',').replace(/\.(?=\s)/g, ' ').replace(/\s+/g, ' ');
    // "다음 주" → "다음주", "다음 달" → "다음달"
    t = t.replace(/(이번|다음|다다음|저번|지난)\s+(주말|주|달)(?=\s|$|에|은|는|부터|까지)/g, '$1$2');
    // "오후 1 시 에" → "오후 1시에"
    t = t.replace(/(\d)\s+(시간|시|분|초|일)(?![가-힣])/g, '$1$2');
    t = t.replace(/(\d\s*(?:시|분|초|일))\s+(에서|에는|에|부터|까지|마다)(?=\s|$)/g, '$1$2');
    return normalizeNumerals(t).replace(/\s+/g, ' ').trim();
}

function cleanTitle(value) {
    let t = value
        .replace(/(?:^|\s)[,·]+(?=\s|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    for (let i = 0; i < 3; i++) {
        const stripped = t.replace(COMMAND_SUFFIX_RE, '');
        // "알람을 맞춰줘" → "알람" (drop the object particle left behind by the command verb)
        t = (stripped !== t ? stripped.replace(/(?<=[가-힣])[을를]$/, '') : t)
            .replace(/^(?:그리고|및|과|와|에서|에는|에|은|는|부터|까지|마다|,)\s+/, '')
            .replace(/\s+(?:그리고|및|,)$/, '')
            .replace(/^(?:일정|schedule)\s*/i, '')
            .trim();
    }
    return t.replace(/^[,·]+|[,·]+$/g, '').trim();
}

/** One clause → one structured result (no clause splitting, no intent check). */
function parseClause(text, now) {
    const original = String(text ?? '');
    const normalized = normalizeText(original);
    const sc = createScanner(normalized);
    const facts = createFacts();

    extractExclusions(sc, facts);
    extractRepeat(sc, facts);
    extractRelative(sc, facts);
    extractYearWords(sc, facts);
    extractSpan(sc, facts);
    extractAbsoluteDates(sc, facts);
    extractWeekdays(sc, facts);
    extractRelativeDayWords(sc, facts);
    extractVagueCalendar(sc, facts);
    if (facts.relativeMs === null) {
        extractClocks(sc, facts);
        extractPeriodOnly(sc, facts);
    }

    const resolved = resolveSchedule(facts, now);
    const title = cleanTitle(sc.rest()) || 'Quick Objective';
    const needsClarification = !!resolved.clarification;
    const first = resolved.occurrences[0] || null;
    const repeatType = needsClarification ? facts.repeat.type : resolved.repeat.type;
    const isDaily = repeatType !== 'none';

    const result = {
        schema_version: NLP_SCHEMA_VERSION,
        rules_version: NLP_RULES_VERSION,
        original_text: original,
        normalized_text: normalized,
        intent: 'SET_SCHEDULE',
        title,
        time: first ? first.toISOString() : null,
        isDaily,
        repeat: {
            type: repeatType,
            days: needsClarification ? facts.repeat.days : resolved.repeat.days,
            at: isDaily && first ? toRepeatAt(first) : null,
            excluded_days: facts.excludedDays
        },
        occurrences: resolved.occurrences.map(d => d.toISOString()),
        entities: facts.entities,
        validation: {
            is_valid: facts.errors.length === 0 && !needsClarification,
            requires_confirmation: needsClarification || facts.warnings.some(w => GUESS_CODES.has(w.code)),
            errors: facts.errors,
            warnings: facts.warnings
        }
    };
    if (isDaily) result.repeatDays = resolved.repeat.days;
    if (needsClarification) {
        result.needsClarification = true;
        result.clarificationReason = resolved.clarification;
        result.clarification = 'Please provide the exact day and time for this schedule.';
        result.time = null;
        result.occurrences = [];
    }
    return result;
}

/** Legacy entry point used by the Store/UI. */
export function parseQuickInput(text, now = new Date()) {
    return parseSchedule(text, now);
}

/**
 * Re-parse after the user answered a clarification. The answer is appended to the original
 * sentence, so repeat words ("매일", "매주") and the title survive; phrases that appear in
 * both are de-duplicated by the extractors.
 */
export function resolveClarification(originalText, detail, now = new Date()) {
    const original = parseSchedule(originalText, now);
    const merged = parseSchedule(`${detail} ${original.title === 'Quick Objective' ? '' : original.title}`, now);
    // Recurrence said in the first sentence must not be lost when the answer only adds the day/time.
    if (merged.repeat.type === 'none' && original.repeat.type !== 'none') {
        return parseSchedule(`${originalText} ${detail}`, now);
    }
    return merged;
}

/* ---------- sentence level: intent + several clauses ---------- */

/** "회의 취소해줘", "알람을 울리지 마": a command about an existing/forbidden action, not a new schedule. */
const CANCEL_RE = /(?:취소|삭제|지워|중지|그만)\s*(?:해|해줘|해주세요|해라|하세요|줘)\s*$|지\s*마(?:세요|라)?\s*$|말아\s*줘$/;
/** Something that fixes a clock time — a clause must carry one of these to count as its own event. */
const CLOCK_TOKEN = /\d\s*시|\d{1,2}:\d\d|\d\s*(?:am|pm)\b|정오|자정/i;
const CLAUSE_SEPARATOR = /\s+그리고\s+|\s*;\s*|\s*,\s*|(?<=하고)\s+/g;

/**
 * Split "내일 10시 회의, 모레 3시 발표" into clauses — but only where BOTH sides carry their own
 * clock time, so "친구하고 오후 3시 만나기" and "내일, 모레 10시 회의" stay one sentence.
 */
export function splitClauses(text) {
    const parts = [];
    let start = 0;
    for (const m of text.matchAll(CLAUSE_SEPARATOR)) {
        const left = text.slice(start, m.index);
        const right = text.slice(m.index + m[0].length);
        if (CLOCK_TOKEN.test(left) && CLOCK_TOKEN.test(right)) {
            parts.push(left);
            start = m.index + m[0].length;
        }
    }
    parts.push(text.slice(start));
    return parts.map(p => p.replace(/하고$/, '').trim()).filter(Boolean);
}

/** Full structured parse. Never throws on user text. */
export function parseSchedule(text, now = new Date()) {
    const original = String(text ?? '');
    const normalized = normalizeText(original);

    if (CANCEL_RE.test(normalized)) {
        const base = parseClause(normalized.replace(CANCEL_RE, '').trim(), now);
        return {
            ...base,
            original_text: original,
            normalized_text: normalized,
            intent: 'CANCEL_TASK',
            time: null,
            occurrences: [],
            isDaily: false,
            validation: { ...base.validation, is_valid: false, requires_confirmation: true,
                errors: [{ code: 'unsupported-intent', message: 'Cancelling or forbidding an action is not a new schedule.', source: normalized }] }
        };
    }

    const clauses = splitClauses(normalized);
    if (clauses.length < 2) return { ...parseClause(normalized, now), original_text: original };

    // Later clauses without their own day inherit it ("내일 10시 회의 그리고 3시 발표").
    const results = [];
    let inherited = '';
    for (const clause of clauses) {
        let r = parseClause(clause, now);
        const hasOwnDay = r.entities.some(e => (e.type === 'DATE' || e.type === 'FREQUENCY'));
        if (!hasOwnDay && inherited) r = parseClause(`${inherited} ${clause}`, now);
        if (r.needsClarification) return { ...r, original_text: original, normalized_text: normalized };
        const dayText = r.entities.filter(e => e.type === 'DATE' || e.type === 'FREQUENCY').map(e => e.source_text).join(' ');
        if (dayText) inherited = dayText;
        results.push(r);
    }

    // A piece with no title of its own means the split was wrong ("내일 10시, 11시 회의").
    if (results.some(r => r.title === 'Quick Objective')) return { ...parseClause(normalized, now), original_text: original };

    const items = results.flatMap(r => r.occurrences.map(time => ({
        title: r.title, time, isDaily: r.isDaily, repeatDays: r.repeatDays ?? null
    }))).filter((item, i, all) => all.findIndex(o => o.title === item.title && o.time === item.time) === i)
        .sort((a, b) => new Date(a.time) - new Date(b.time));
    const head = results[0];
    const warnings = results.flatMap(r => r.validation.warnings);
    return {
        ...head,
        original_text: original,
        normalized_text: normalized,
        title: items[0]?.title ?? head.title,
        time: items[0]?.time ?? null,
        isDaily: items[0]?.isDaily ?? false,
        repeatDays: items[0]?.repeatDays ?? null,
        occurrences: [...new Set(items.map(i => i.time))], // distinct moments; two events may share one
        items,
        clauses: results.length,
        entities: results.flatMap(r => r.entities),
        validation: {
            is_valid: true,
            requires_confirmation: results.some(r => r.validation.requires_confirmation),
            errors: [],
            warnings
        }
    };
}
