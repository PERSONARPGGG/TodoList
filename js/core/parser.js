/**
 * Natural-language quick entry — the public facade (pure: no storage, no DOM, no network).
 *
 *   parseSchedule(text, now, options)  full structured result (schema: docs/NLP.md)
 *   parseQuickInput(text, now)         same function under its legacy name
 *   resolveClarification(text, answer) re-parse after the user answered a question
 *   explainParse(text, now, options)   human-readable "why" report for debugging
 *
 * The engine itself lives in core/nlp/ and is split so a bug has one obvious home:
 *
 *   normalize.js  text clean-up, colloquial spellings, user aliases   (step trace)
 *   intent.js     SET_SCHEDULE / CANCEL_TASK
 *   clauses.js    one sentence → several events
 *   rules/*.js    one extraction rule per file, registered in rules/index.js
 *   pipeline.js   runs the rules (crash isolation + trace), then resolve/
 *   resolve/      facts + now → concrete dates; all guessing policy lives here
 *   result.js     public result object;  confidence.js  how sure we are
 *
 * options: { trace: true }  add `trace` to the result
 *          { aliases: [{ from, to }] }  user shortcuts, e.g. { from: '출근길', to: '오전 8시 30분' }
 *          { rules: [...] }  replace the rule list (tests / experiments)
 */
import { NLP_SCHEMA_VERSION, NLP_RULES_VERSION } from './nlp/lexicon.js';
import { normalizeText } from './nlp/normalize.js';
import { detectIntent, INTENTS } from './nlp/intent.js';
import { splitClauses } from './nlp/clauses.js';
import { analyzeClause } from './nlp/pipeline.js';
import { buildResult, mergeResults } from './nlp/result.js';
import { DEFAULT_TITLE } from './nlp/title.js';
import { formatExplain } from './nlp/explain.js';

export { NLP_SCHEMA_VERSION, NLP_RULES_VERSION, normalizeText, splitClauses };

const newTrace = () => ({ normalize: [], rules: [], resolve: [] });

/** One already-normalized clause → result. */
function parseClause(text, now, options, meta) {
    const trace = options.trace ? newTrace() : null;
    const analysis = analyzeClause(text, now, { ...options, trace });
    const result = buildResult(analysis, meta);
    if (trace) result.trace = trace;
    return result;
}

/** Full structured parse. Never throws on user text. */
export function parseSchedule(text, now = new Date(), options = {}) {
    const original = String(text ?? '');
    const normTrace = options.trace ? [] : null;
    const normalized = normalizeText(original, options, normTrace);
    const attach = (r) => { if (options.trace) r.trace = { ...(r.trace || newTrace()), normalize: normTrace }; return r; };
    const base = { original, normalized };

    const { intent, text: body } = detectIntent(normalized);
    if (intent === INTENTS.CANCEL_TASK) {
        const r = parseClause(body, now, options, { ...base, intent });
        return attach({
            ...r,
            time: null,
            occurrences: [],
            isDaily: false,
            validation: {
                ...r.validation,
                is_valid: false,
                requires_confirmation: true,
                errors: [{ code: 'unsupported-intent', message: 'Cancelling or forbidding an action is not a new schedule.', source: normalized, rule: 'intent' }]
            }
        });
    }

    const clauses = splitClauses(normalized);
    if (clauses.length < 2) return attach(parseClause(normalized, now, options, { ...base, intent }));

    // Later clauses without their own day inherit it ("내일 10시 회의 그리고 3시 발표").
    const results = [];
    let inherited = '';
    for (const clause of clauses) {
        let r = parseClause(clause, now, options, { ...base, intent });
        const hasOwnDay = r.entities.some(e => e.type === 'DATE' || e.type === 'FREQUENCY');
        if (!hasOwnDay && inherited) r = parseClause(`${inherited} ${clause}`, now, options, { ...base, intent });
        if (r.needsClarification) return attach({ ...r, original_text: original, normalized_text: normalized });
        const dayText = r.entities.filter(e => e.type === 'DATE' || e.type === 'FREQUENCY').map(e => e.source_text).join(' ');
        if (dayText) inherited = dayText;
        results.push(r);
    }

    // A piece with no title of its own means the split was wrong ("내일 10시, 11시 회의").
    if (results.some(r => r.title === DEFAULT_TITLE)) return attach(parseClause(normalized, now, options, { ...base, intent }));

    const merged = mergeResults(results, base);
    if (options.trace) merged.clauseTraces = results.map(r => r.trace);
    return attach(merged);
}

/** Legacy entry point used by the Store/UI. */
export function parseQuickInput(text, now = new Date(), options = {}) {
    return parseSchedule(text, now, options);
}

/**
 * Re-parse after the user answered a clarification. The answer is appended to the original
 * sentence, so repeat words ("매일", "매주") and the title survive; phrases that appear in
 * both are de-duplicated by the rules.
 */
export function resolveClarification(originalText, detail, now = new Date(), options = {}) {
    const original = parseSchedule(originalText, now, options);
    const merged = parseSchedule(`${detail} ${original.title === DEFAULT_TITLE ? '' : original.title}`, now, options);
    // Recurrence said in the first sentence must not be lost when the answer only adds the day/time.
    if (merged.repeat.type === 'none' && original.repeat.type !== 'none') {
        return parseSchedule(`${originalText} ${detail}`, now, options);
    }
    return merged;
}

/** Parse with tracing on and return the readable report (see nlp/explain.js). */
export function explainParse(text, now = new Date(), options = {}) {
    return formatExplain(parseSchedule(text, now, { ...options, trace: true }));
}
