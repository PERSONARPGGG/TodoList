/**
 * Splitting one sentence into several events (pure).
 */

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
