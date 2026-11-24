/**
 * Rule-level tests. When a corpus sentence fails, run THIS file: the failing rule is named
 * directly, so nobody has to read the whole pipeline. Also guards the architecture of core/nlp/:
 * registry completeness, trace output, crash isolation, normalization steps, confidence.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES, RULE_IDS } from '../js/core/nlp/rules/index.js';
import { runSingleRule } from '../js/core/nlp/pipeline.js';
import { normalizeText, sanitizeAliases, NORMALIZE_STEPS } from '../js/core/nlp/normalize.js';
import { parseClockPiece } from '../js/core/nlp/clock-parse.js';
import { nthWeekdayOf, addMonths, weekdayDate, startOfDay } from '../js/core/nlp/resolve/calendar.js';
import { preferred, nextClockToday } from '../js/core/nlp/resolve/clock.js';
import { scoreConfidence } from '../js/core/nlp/confidence.js';
import { parseSchedule, explainParse } from '../js/core/parser.js';

const NOW = new Date('2026-11-13T14:00:00+09:00');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const byId = Object.fromEntries(RULES.map(r => [r.id, r]));
/** run one rule on text → { facts, rest } */
const run = (id, text) => runSingleRule(byId[id], ` ${text} `.trim());

describe('rule registry (architecture guard)', () => {
    const files = fs.readdirSync(path.join(root, 'js/core/nlp/rules')).filter(f => f.endsWith('.js') && f !== 'index.js');

    it('every rule file is registered — a new file that is not in rules/index.js fails here', () => {
        expect(RULE_IDS.slice().sort()).toEqual(files.map(f => f.replace(/\.js$/, '')).sort());
    });

    it('ids are unique and equal the file name', () => {
        expect(new Set(RULE_IDS).size).toBe(RULE_IDS.length);
        for (const r of RULES) expect(files).toContain(`${r.id}.js`);
    });

    it('every rule documents itself and has a version', () => {
        for (const r of RULES) {
            expect(typeof r.run, r.id).toBe('function');
            expect(r.description?.length, r.id).toBeGreaterThan(10);
            expect(r.since, r.id).toMatch(/^\d+\.\d+\.\d+$/);
        }
    });

    it('no rule is newer than the published rules version', async () => {
        const { NLP_RULES_VERSION } = await import('../js/core/nlp/lexicon.js');
        const num = (v) => v.split('.').reduce((a, n) => a * 1000 + Number(n), 0);
        for (const r of RULES) expect(num(r.since), r.id).toBeLessThanOrEqual(num(NLP_RULES_VERSION));
    });

    it('rules never import from each other or from ui (they only share facts/patterns/lexicon)', () => {
        for (const f of files) {
            const src = fs.readFileSync(path.join(root, 'js/core/nlp/rules', f), 'utf8');
            for (const m of src.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)) {
                expect(m[1], `${f} imports ${m[1]}`).not.toMatch(/^\.\/|\/ui\/|ui\.js|\/data\//);
            }
        }
    });
});

describe('rule: exclusions', () => {
    it('collects excluded weekdays and removes the phrase', () => {
        const { facts, rest } = run('exclusions', '회의 토요일과 일요일은 제외해');
        expect(facts.excludedDays).toEqual([0, 6]);
        expect(rest).toBe('회의');
    });
    it('"오늘은 …말고" excludes today', () => {
        expect(run('exclusions', '오늘은 실행하지 말고 운동').facts.excludedRelDays).toEqual([0]);
    });
    it('weekday groups', () => {
        expect(run('exclusions', '주말 빼고 운동').facts.excludedDays).toEqual([0, 6]);
    });
});

describe('rule: repeat', () => {
    it.each([['매일 운동', 'daily'], ['매주 운동', 'weekly'], ['every monday run', 'weekly'], ['평일 출근', 'weekly']])('%s → %s', (text, type) => {
        expect(run('repeat', text).facts.repeat.type).toBe(type);
    });
    it('평일 sets Mon–Fri; "every" alone is not a repeat', () => {
        expect(run('repeat', '평일 출근').facts.repeat.days).toEqual([1, 2, 3, 4, 5]);
        expect(run('repeat', 'every day counts').facts.repeat.type).toBe('daily');
        expect(run('repeat', 'every effort').facts.repeat.type).toBe('none');
    });
    it('monthly is a warning, not a silent one-off', () => {
        expect(run('repeat', '매월 정산').facts.warnings[0].code).toBe('unsupported-repeat');
    });
});

describe('rule: relative / span / year', () => {
    it.each([['30분 뒤 x', 1800000], ['1시간 반 뒤 x', 5400000], ['2h later x', 7200000], ['45초 뒤 x', 45000]])('%s', (text, ms) => {
        expect(run('relative', text).facts.relativeMs).toBe(ms);
    });
    it('days / weeks / months', () => {
        expect(run('relative', '3일 뒤 x').facts.offsetDays).toBe(3);
        expect(run('relative', '2주 후 x').facts.offsetDays).toBe(14);
        expect(run('relative', '한달 뒤 x'.replace('한달', '1달')).facts.offsetMonths).toBe(1);
        expect(run('relative', 'Read 3 days of docs').facts.offsetDays).toBeNull();
    });
    it('span takes "3일간" but not "3일 뒤"', () => {
        expect(run('span', '3일간 운동').facts.spanDays).toBe(3);
        expect(run('span', '3일 뒤 운동').facts.spanDays).toBeNull();
    });
    it('year words', () => {
        expect(run('year', '내년 회의').facts.yearShift).toBe(1);
        expect(run('year', '작년 회의').facts.yearShift).toBe(-1);
    });
});

describe('rule: absolute-date', () => {
    it.each([
        ['2027-01-03 x', { y: 2027, m: 1, d: 3 }], ['2027년 1월 3일 x', { y: 2027, m: 1, d: 3 }],
        ['11월 25일 x', { y: null, m: 11, d: 25 }], ['12/25 x', { y: null, m: 12, d: 25 }], ['25일 x', { y: null, m: null, d: 25 }]
    ])('%s', (text, want) => {
        const [a] = run('absolute-date', text).facts.absDates;
        expect({ y: a.y, m: a.m, d: a.d }).toEqual(want);
    });
    it('records impossible dates for resolve to reject (does not judge them itself)', () => {
        expect(run('absolute-date', '2월 30일 x').facts.absDates).toHaveLength(1);
    });
    it('leaves "3일간" and fractions alone', () => {
        expect(run('absolute-date', '3일간 x').facts.absDates).toHaveLength(0);
        expect(run('absolute-date', '1/2 x'.replace('1/2', '13/40')).facts.absDates).toHaveLength(0);
    });
});

describe('rule: nth-weekday / month-edge', () => {
    it('nth-weekday', () => {
        const [r] = run('nth-weekday', '다음달 둘째 주 월요일 회의').facts.calendarRefs;
        expect(r).toMatchObject({ kind: 'nth-weekday', n: 2, wd: 1, ref: { monthShift: 1 } });
    });
    it('마지막 means -1; no month is implicit', () => {
        const [r] = run('nth-weekday', '마지막 금요일 회식').facts.calendarRefs;
        expect(r).toMatchObject({ n: -1, wd: 5, ref: { implicit: true } });
    });
    it('month-edge', () => {
        expect(run('month-edge', '11월 말일 결산').facts.calendarRefs[0]).toMatchObject({ edge: 'end', ref: { month: 11 } });
        expect(run('month-edge', '월초 계획').facts.calendarRefs[0]).toMatchObject({ edge: 'start' });
    });
});

describe('rule: weekdays', () => {
    it('list, run and glued forms', () => {
        expect(run('weekdays', '월요일과 금요일 회의').facts.weekdays.map(w => w.wd)).toEqual([1, 5]);
        expect(run('weekdays', '월~금 출근').facts.spanDays).toBe(5);
        expect(run('weekdays', '월수금 수영').facts.weekdays).toHaveLength(0); // glued needs a repeat/prefix word
    });
    it('inside a repeat they narrow the days', () => {
        const sc = runSingleRule({ ...byId.weekdays, run: (s, f) => { f.repeat.type = 'weekly'; byId.weekdays.run(s, f); } }, ' 월수금 수영 ');
        expect(sc.facts.repeat.days).toEqual([1, 3, 5]);
    });
});

describe('rule: clocks / period-only', () => {
    it.each([
        ['오후 3시 30분', 15, 30, true], ['3시 반', 3, 30, false], ['정오', 12, 0, true], ['자정', 0, 0, true],
        ['3pm', 15, 0, true], ['밤 11시', 23, 0, true], ['새벽 2시', 2, 0, true], ['9시 10분 전', 8, 50, false], ['13:20', 13, 20, true]
    ])('%s', (text, hour, minute, explicit) => {
        expect(parseClockPiece(text)).toEqual({ clock: { hour, minute, explicit } });
    });
    it.each(['오후 99시', '99시', '오전 9시 70분', '오후 13시', '0pm'])('rejects %s', (text) => {
        expect(parseClockPiece(text).error).toBe('invalid-time');
    });
    it('"전화" is not "전" (before)', () => {
        const { facts, rest } = run('clocks', '오전 9시 30분 전화하기');
        expect(facts.clocks[0]).toMatchObject({ hour: 9, minute: 30 });
        expect(rest).toBe('전화하기');
    });
    it('a stepped range expands', () => {
        expect(run('clocks', '오후 3시부터 5시까지 30분 간격 알람').facts.clocks).toHaveLength(5);
    });
    it('period-only needs a day or repeat, and the clock rule must have found nothing', () => {
        expect(run('period-only', '저녁 식사').facts.clocks).toHaveLength(0);
        const sc = runSingleRule({ ...byId['period-only'], run: (s, f) => { f.relDays.push(1); byId['period-only'].run(s, f); } }, ' 저녁 식사 ');
        expect(sc.facts.clocks[0].hour).toBe(19);
    });
});

describe('resolve/ building blocks', () => {
    it('nthWeekdayOf', () => {
        expect(nthWeekdayOf(2026, 10, 1, 2).getDate()).toBe(9);   // 2nd Monday of Nov 2026
        expect(nthWeekdayOf(2026, 10, 5, -1).getDate()).toBe(27); // last Friday
        expect(nthWeekdayOf(2026, 11, 1, 5)).toBeNull();          // Dec 2026 has only four Mondays
    });
    it('addMonths clamps the day', () => {
        expect(addMonths(new Date(2026, 0, 31), 1).getDate()).toBe(28);
    });
    it('weekdayDate: bare weekday is strictly after today; 다음주 is next Monday-based week', () => {
        const fri = startOfDay(NOW);
        expect(weekdayDate(5, null, fri).getDate()).toBe(20);
        expect(weekdayDate(1, '다음주', fri).getDate()).toBe(16);
    });
    it('clock policy', () => {
        expect(preferred({ hour: 3, minute: 0, explicit: false }).hour).toBe(15);
        expect(preferred({ hour: 9, minute: 0, explicit: false }).hour).toBe(9);
        expect(preferred({ hour: 3, minute: 0, explicit: true }).hour).toBe(3);
        expect(nextClockToday({ hour: 3, minute: 0, explicit: false }, NOW).date.getHours()).toBe(15);
        expect(nextClockToday({ hour: 10, minute: 0, explicit: false }, NOW)).toMatchObject({ rolled: true });
    });
});

describe('normalization steps', () => {
    it('are named and idempotent', () => {
        expect(NORMALIZE_STEPS.map(s => s.id)).toEqual(['unicode', 'punctuation', 'aliases', 'colloquial', 'spacing', 'numerals', 'final']);
        for (const text of ['낼모레 오후3시', '담주월욜 9시', '내일오후3시회의', '세 시간 뒤', '출근길!!!']) {
            const once = normalizeText(text, { aliases: [{ from: '출근길', to: '오전 8시' }] });
            expect(normalizeText(once)).toBe(once);
        }
    });
    it('reports which step changed the text', () => {
        const trace = [];
        normalizeText('낼 오후3시', {}, trace);
        expect(trace.map(t => t.step)).toEqual(['colloquial', 'spacing']);
        expect(trace[0]).toMatchObject({ before: '낼 오후3시', after: '내일 오후3시' });
    });
    it('aliases are sanitized: junk dropped, longest first, capped', () => {
        const list = sanitizeAliases([{ from: '점심', to: '낮 12시' }, { from: '점심시간', to: '낮 12시' }, { from: 'x'.repeat(41), to: 'y' }, null, { from: 1, to: 2 }, { from: 'a', to: 'a' }]);
        expect(list.map(a => a.from)).toEqual(['점심시간', '점심']);
        expect(sanitizeAliases(Array.from({ length: 80 }, (_, i) => ({ from: `k${i}`, to: 'v' })))).toHaveLength(50);
        expect(sanitizeAliases('nope')).toEqual([]);
    });
});

describe('trace & explain', () => {
    it('trace is opt-in and never changes the result', () => {
        const plain = parseSchedule('내일 3시에 회의', NOW);
        const traced = parseSchedule('내일 3시에 회의', NOW, { trace: true });
        expect(plain.trace).toBeUndefined();
        const { trace, ...rest } = traced;
        expect(rest).toEqual(plain);
        expect(trace.rules.map(s => s.rule)).toEqual(RULE_IDS);
    });

    it('records who consumed what, and what was left', () => {
        const { trace } = parseSchedule('내일 3시에 회의', NOW, { trace: true });
        const step = (id) => trace.rules.find(s => s.rule === id);
        expect(step('relative-day-words')).toMatchObject({ status: 'ran', consumed: ['내일'], rest: '3시에 회의' });
        expect(step('clocks')).toMatchObject({ consumed: ['3시에'], warnings: ['ambiguous-meridiem'], rest: '회의' });
        expect(step('period-only').status).toBe('skipped');
        expect(trace.resolve.map(r => r.step)).toEqual(['dates', 'branch', 'occurrences']);
    });

    it('stamps every entity, warning and error with the rule that produced it', () => {
        const r = parseSchedule('내일 3시에 회의 2월 30일', NOW);
        for (const e of [...r.entities, ...r.validation.warnings, ...r.validation.errors]) expect(typeof e.rule, JSON.stringify(e)).toBe('string');
        expect(r.validation.warnings[0].rule).toBe('clocks');
    });

    it('explainParse names the rule behind a surprise', () => {
        const report = explainParse('내일 3시에 회의', NOW);
        expect(report).toContain('✓ clocks — took "3시에"');
        expect(report).toContain('resolve occurrences: 2026-11-14 15:00');
        expect(report).toContain('warning ambiguous-meridiem [clocks]');
    });

    it('explain shows ask-reasons with the exact cause', () => {
        expect(explainParse('2월 30일 회의', NOW)).toMatch(/ASK invalid-date — invalid-date in "2월 30일"/);
        expect(explainParse('어제 회의', NOW)).toMatch(/ASK past-date — .* is not after now/);
    });
});

describe('crash isolation', () => {
    const bomb = { id: 'bomb', since: '1.3.0', description: 'always throws (test)', run() { throw new Error('boom'); } };

    it('a throwing rule is reported by id and the other rules still run', () => {
        const r = parseSchedule('내일 오후 3시 회의', NOW, { rules: [byId['relative-day-words'], bomb, byId.clocks] });
        expect(r.validation.errors).toContainEqual(expect.objectContaining({ code: 'rule-crashed', rule: 'bomb' }));
        expect(r.validation.errors[0].message).toContain('boom');
        expect(r.occurrences).toHaveLength(1);              // the rules around the bomb still did their work
        expect(r.occurrences[0]).toBe(new Date('2026-11-14T15:00:00+09:00').toISOString());
        expect(r.validation.is_valid).toBe(false);
        expect(r.validation.requires_confirmation).toBe(true);
        expect(r.confidence).toBeLessThanOrEqual(0.3);
        expect(r.needsClarification).toBeUndefined();
    });

    it('trace marks the crashed step', () => {
        const r = parseSchedule('내일 회의', NOW, { rules: [bomb], trace: true });
        expect(r.trace.rules[0]).toMatchObject({ rule: 'bomb', status: 'crashed', errors: ['rule-crashed'] });
        expect(explainParse('내일 회의', NOW, { rules: [bomb] })).toContain('(CRASHED)');
    });

    it('a crashing `when` guard is isolated too', () => {
        const r = parseSchedule('x', NOW, { rules: [{ ...bomb, id: 'guard', when() { throw new Error('guard'); } }] });
        expect(r.validation.errors[0]).toMatchObject({ code: 'rule-crashed', rule: 'guard' });
    });
});

describe('confidence', () => {
    const base = { entities: [{ type: 'DATE' }], warnings: [], errors: [] };
    it('is 1 when everything was stated and drops for each guess', () => {
        expect(scoreConfidence(base, false).score).toBe(1);
        expect(scoreConfidence({ ...base, warnings: [{ code: 'ambiguous-meridiem' }] }, false).score).toBe(0.9);
        expect(scoreConfidence({ ...base, warnings: [{ code: 'ambiguous-meridiem' }, { code: 'period-default' }] }, false).score).toBe(0.8);
    });
    it('is 0 when we must ask, low with no time information, and never below 0.1 otherwise', () => {
        expect(scoreConfidence(base, true).score).toBe(0);
        expect(scoreConfidence({ ...base, entities: [] }, false).score).toBe(0.4);
        expect(scoreConfidence({ ...base, warnings: Array(20).fill({ code: 'unsupported-repeat' }) }, false).score).toBe(0.1);
    });
    it('end to end', () => {
        expect(parseSchedule('내일 오후 3시 회의', NOW).confidence).toBe(1);
        expect(parseSchedule('내일 3시 회의', NOW).confidence).toBe(0.9);
        expect(parseSchedule('회의', NOW).confidence).toBe(0.4);
        expect(parseSchedule('2월 30일 회의', NOW).confidence).toBe(0);
    });
});

describe('Store: user aliases', () => {
    it('are saved in settings, applied to quick entry, and survive a backup round-trip', async () => {
        const { Store } = await import('../js/store.js');
        localStorage.clear();
        const store = new Store();
        expect(store.saveAliases([{ from: '출근길', to: '오전 8시 30분' }, { from: 'x'.repeat(99), to: 'y' }])).toHaveLength(1);
        const r = store.parseQuickInput('출근길 전화', NOW);
        expect(r.title).toBe('전화');
        expect(r.occurrences).toEqual([new Date('2026-11-14T08:30:00+09:00').toISOString()]);

        const backup = store.exportAllData(); // taken before the storage is wiped
        localStorage.clear();
        const other = new Store();
        expect(other.importData(backup)).toBeTruthy();
        expect(other.getAliases()).toEqual([{ from: '출근길', to: '오전 8시 30분' }]);
    });

    it('a corrupt settings value never breaks parsing', async () => {
        const { Store } = await import('../js/store.js');
        localStorage.clear();
        const store = new Store();
        store.saveSettings({ aliases: 'not a list' });
        expect(store.getAliases()).toEqual([]);
        expect(store.parseQuickInput('내일 회의', NOW).title).toBe('회의');
    });
});
