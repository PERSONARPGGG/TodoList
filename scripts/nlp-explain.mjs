/**
 * Debug helper: show exactly how the parser read a sentence.
 *
 *   npm.cmd run nlp -- "내일 3시에 회의"
 *   npm.cmd run nlp -- "매주 월수금 7시 수영" --now 2026-11-13T14:00:00+09:00
 *   npm.cmd run nlp -- "출근길 회의" --alias 출근길=오전8시30분
 *
 * Without a sentence it reads lines from stdin. Prints, per sentence: normalization steps,
 * which rule took which words, what text was left for the title, resolve decisions, warnings.
 */
import { explainParse } from '../js/core/parser.js';

const args = process.argv.slice(2);
const take = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args.splice(i, 2)[1] : null; };
const nowArg = take('--now');
const aliases = [];
for (let a; (a = take('--alias')); ) { const [from, ...to] = a.split('='); aliases.push({ from, to: to.join('=') }); }
const now = nowArg ? new Date(nowArg) : new Date();
if (Number.isNaN(now.getTime())) { console.error(`Bad --now value: ${nowArg}`); process.exit(2); }

const run = (text) => { console.log(explainParse(text, now, { aliases })); console.log(''); };

if (args.length) args.forEach(run);
else {
    let buf = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { buf += c; });
    process.stdin.on('end', () => buf.split(/\r?\n/).filter(l => l.trim()).forEach(run));
}
