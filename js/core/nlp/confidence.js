/**
 * How sure the engine is (pure). 1 = everything was stated; lower = something was guessed.
 * The UI can use it to decide whether to ask for a quick confirmation.
 */
const PENALTY = {
    'ambiguous-meridiem': 0.1,
    'ambiguous-next-weekday': 0.1,
    'weekend-assumed-saturday': 0.1,
    'period-default': 0.1,
    'rolled-to-next-month': 0.1,
    'unsupported-repeat': 0.15,
    'date-ignored': 0.2,
    'range-end-ignored': 0.05,
    'too-many-occurrences': 0.05
};

export function scoreConfidence(facts, needsClarification) {
    if (needsClarification) return { score: 0, reasons: ['needs-clarification'] };
    if (facts.errors.some(e => e.code === 'rule-crashed')) return { score: 0.3, reasons: ['rule-crashed'] };
    const said = facts.entities.some(e => ['DATE', 'TIME', 'DURATION', 'FREQUENCY'].includes(e.type));
    if (!said) return { score: 0.4, reasons: ['no-time-information'] };
    const reasons = facts.warnings.map(w => w.code);
    const penalty = reasons.reduce((sum, code) => sum + (PENALTY[code] ?? 0.05), 0);
    return { score: Math.max(0.1, Math.round((1 - penalty) * 100) / 100), reasons };
}
