/**
 * Runs the rules, then resolves — with two guarantees that make bugs cheap to find:
 *
 *  1. ISOLATION  A rule that throws is caught, recorded as a `rule-crashed` error carrying the
 *                rule id, and the remaining rules still run. One broken rule never takes the
 *                whole parser down, and the error says exactly which file to open.
 *  2. TRACE      With `trace: true` every step records what it consumed, what it added and what
 *                text was left, so "why did it read 3시 as 03:00?" is answered by looking, not
 *                by reading code. (See explain.js and `npm run nlp`.)
 */
import { createScanner } from './scanner.js';
import { createFacts, err } from './facts.js';
import { RULES } from './rules/index.js';
import { resolveSchedule } from './resolve/index.js';
import { cleanTitle } from './title.js';

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function runRules(sc, facts, rules, trace = null) {
    for (const rule of rules) {
        facts.currentRule = rule.id;
        const before = trace && { e: facts.entities.length, w: facts.warnings.length, r: facts.errors.length };
        const t0 = trace ? clock() : 0;
        let status = 'ran';
        try {
            if (rule.when && !rule.when(facts)) status = 'skipped';
            else rule.run(sc, facts);
        } catch (e) {
            status = 'crashed';
            err(facts, 'rule-crashed', `Rule "${rule.id}" crashed: ${e?.message ?? e}`);
        }
        if (trace) {
            trace.push({
                rule: rule.id,
                status,
                ms: Math.round((clock() - t0) * 100) / 100,
                consumed: facts.entities.slice(before.e).map(x => x.source_text),
                warnings: facts.warnings.slice(before.w).map(x => x.code),
                errors: facts.errors.slice(before.r).map(x => x.code),
                rest: sc.rest()
            });
        }
    }
    facts.currentRule = null;
}

/**
 * One already-normalized clause → facts + resolution + title.
 * @param {string} text normalized text (see normalize.js)
 * @param {Date} now
 * @param {{rules?: Array, trace?: object}} options  `rules` overrides the registry (tests, experiments)
 */
export function analyzeClause(text, now, options = {}) {
    const trace = options.trace || null;
    const sc = createScanner(text);
    const facts = createFacts();
    runRules(sc, facts, options.rules || RULES, trace?.rules);

    let resolved;
    try {
        resolved = resolveSchedule(facts, now, trace?.resolve);
    } catch (e) {
        facts.currentRule = null;
        err(facts, 'rule-crashed', `Resolver crashed: ${e?.message ?? e}`);
        resolved = { occurrences: [], repeat: { type: 'none', days: null }, clarification: 'internal-error', clarificationDetail: String(e?.message ?? e) };
    }
    return { text, facts, resolved, title: cleanTitle(sc.rest()), rest: sc.rest() };
}

/** Run ONE rule on a piece of text — the unit-test and debugging entry point. */
export function runSingleRule(rule, text) {
    const sc = createScanner(text);
    const facts = createFacts();
    runRules(sc, facts, [rule]);
    return { facts, rest: sc.rest() };
}
