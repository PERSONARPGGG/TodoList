/**
 * Turns a traced result into a readable report (pure formatting). The first thing to look at
 * when a sentence is parsed "wrong":
 *
 *     npm.cmd run nlp -- "내일 3시에 회의"
 *
 * It shows which normalization step rewrote the text, which rule consumed which words (and which
 * rule stamped each warning/error), what text was left for the title, and why resolve chose a branch.
 */
const pad = (n) => String(n).padStart(2, '0');
/** ISO -> local "YYYY-MM-DD HH:mm" (what the user sees, not UTC). */
const when = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function traceLines(trace, indent = '  ') {
    const lines = [];
    for (const n of trace.normalize || []) lines.push(`${indent}normalize/${n.step}: "${n.before}" → "${n.after}"`);
    for (const s of trace.rules || []) {
        if (s.status === 'skipped') { lines.push(`${indent}· ${s.rule} (skipped)`); continue; }
        const mark = s.status === 'crashed' ? '✗' : s.consumed.length || s.warnings.length || s.errors.length ? '✓' : '·';
        const bits = [];
        if (s.consumed.length) bits.push(`took ${s.consumed.map(c => `"${c}"`).join(', ')}`);
        if (s.warnings.length) bits.push(`warn ${s.warnings.join(',')}`);
        if (s.errors.length) bits.push(`ERROR ${s.errors.join(',')}`);
        lines.push(`${indent}${mark} ${s.rule}${bits.length ? ' — ' + bits.join('; ') : ''}${s.status === 'crashed' ? ' (CRASHED)' : ''}  [left: "${s.rest}"]`);
    }
    for (const r of trace.resolve || []) lines.push(`${indent}resolve ${r.step}: ${r.detail}`);
    return lines;
}

/** @param {object} result a parseSchedule() result produced with { trace: true } */
export function formatExplain(result) {
    const out = [];
    out.push(`input      "${result.original_text}"`);
    if (result.normalized_text !== result.original_text) out.push(`normalized "${result.normalized_text}"`);
    out.push(`intent     ${result.intent}   rules ${result.rules_version}`);

    if (result.clauseTraces) {
        result.clauseTraces.forEach((t, i) => { out.push(`clause ${i + 1}:`); out.push(...traceLines(t || {})); });
        if (result.trace?.normalize) out.unshift(...traceLines({ normalize: result.trace.normalize }, ''));
    } else if (result.trace) {
        out.push('steps:');
        out.push(...traceLines(result.trace));
    } else {
        out.push('(no trace — parse with { trace: true })');
    }

    out.push('result:');
    if (result.needsClarification) out.push(`  ASK ${result.clarificationReason} — ${result.clarificationDetail ?? ''}`);
    else if (result.intent === 'CANCEL_TASK') out.push('  cancel/forbid command — nothing is registered');
    else {
        const items = result.items || [{ title: result.title, time: result.time, isDaily: result.isDaily, repeatDays: result.repeatDays }];
        for (const it of items) {
            const rep = it.isDaily ? ` repeat=${it.repeatDays ? it.repeatDays.join(',') : 'daily'}` : '';
            out.push(`  ${when(it.time)}  "${it.title}"${rep}`);
        }
        if ((result.occurrences || []).length > (result.items || [1]).length) out.push(`  occurrences: ${result.occurrences.map(when).join(' | ')}`);
    }
    out.push(`  confidence ${result.confidence}${result.confidence_reasons?.length ? ` (${result.confidence_reasons.join(', ')})` : ''}`);
    for (const w of result.validation.warnings) out.push(`  warning ${w.code}${w.rule ? ` [${w.rule}]` : ''}${w.source ? ` "${w.source}"` : ''}`);
    for (const e of result.validation.errors) out.push(`  error   ${e.code}${e.rule ? ` [${e.rule}]` : ''}${e.source ? ` "${e.source}"` : ''}: ${e.message}`);
    return out.join('\n');
}
