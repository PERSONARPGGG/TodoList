/**
 * Builds the public result object (schema in docs/NLP.md) from an analysis. Pure.
 */
import { NLP_SCHEMA_VERSION, NLP_RULES_VERSION } from './lexicon.js';
import { toRepeatAt } from '../recurrence.js';
import { scoreConfidence } from './confidence.js';

/** Warnings that mean "we guessed" — the UI may want to confirm these. */
const GUESS_CODES = new Set(['ambiguous-meridiem', 'ambiguous-next-weekday', 'weekend-assumed-saturday', 'period-default', 'rolled-to-next-month']);

export function buildResult(analysis, { original, normalized, intent }) {
    const { facts, resolved, title } = analysis;
    const needsClarification = !!resolved.clarification;
    const first = resolved.occurrences[0] || null;
    const repeatType = needsClarification ? facts.repeat.type : resolved.repeat.type;
    const isDaily = repeatType !== 'none';
    const confidence = scoreConfidence(facts, needsClarification);

    const result = {
        schema_version: NLP_SCHEMA_VERSION,
        rules_version: NLP_RULES_VERSION,
        original_text: original,
        normalized_text: normalized,
        intent,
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
        confidence: confidence.score,
        confidence_reasons: confidence.reasons,
        validation: {
            is_valid: facts.errors.length === 0 && !needsClarification,
            requires_confirmation: needsClarification || facts.errors.length > 0 || facts.warnings.some(w => GUESS_CODES.has(w.code)),
            errors: facts.errors,
            warnings: facts.warnings
        }
    };
    if (isDaily) result.repeatDays = resolved.repeat.days;
    if (needsClarification) {
        result.needsClarification = true;
        result.clarificationReason = resolved.clarification;
        result.clarificationDetail = resolved.clarificationDetail;
        result.clarification = 'Please provide the exact day and time for this schedule.';
        result.time = null;
        result.occurrences = [];
    }
    return result;
}

/** Several clauses → one result carrying `items[]` (one entry per event). */
export function mergeResults(results, { original, normalized }) {
    const items = results.flatMap(r => r.occurrences.map(time => ({
        title: r.title, time, isDaily: r.isDaily, repeatDays: r.repeatDays ?? null
    }))).filter((item, i, all) => all.findIndex(o => o.title === item.title && o.time === item.time) === i)
        .sort((a, b) => new Date(a.time) - new Date(b.time));
    const head = results[0];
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
        confidence: Math.min(...results.map(r => r.confidence)),
        confidence_reasons: [...new Set(results.flatMap(r => r.confidence_reasons))],
        validation: {
            is_valid: results.every(r => r.validation.is_valid),
            requires_confirmation: results.some(r => r.validation.requires_confirmation),
            errors: results.flatMap(r => r.validation.errors),
            warnings: results.flatMap(r => r.validation.warnings)
        }
    };
}
