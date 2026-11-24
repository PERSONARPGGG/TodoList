/**
 * Adversarial tests for the schedule parser: invariants that must hold for ANY input,
 * cancel/forbid intents, and hostile input (ReDoS). A seeded PRNG keeps failures reproducible.
 */
import { describe, it, expect } from 'vitest';
import { parseSchedule, normalizeText, splitClauses } from '../js/core/parser.js';
import { Store } from '../js/store.js';

const NOW = new Date('2026-11-13T14:00:00+09:00');

describe('intent: cancel / forbid commands are not registered as schedules', () => {
    it.each(['회의 취소해줘', '내일 회의 하지 마', '알람을 울리지 마', '내일 3시 미팅 삭제해줘', '진동 중지해'])('%s', (text) => {
        const r = parseSchedule(text, NOW);
        expect(r.intent).toBe('CANCEL_TASK');
        expect(r.occurrences).toEqual([]);
        expect(r.time).toBeNull();
        expect(r.validation.is_valid).toBe(false);
        localStorage.clear();
        expect(new Store().addParsedSchedule(r)).toEqual([]);
    });

    it('a todo that merely mentions cancelling is still a schedule', () => {
        const r = parseSchedule('내일 회의 취소하기', NOW);
        expect(r.intent).toBe('SET_SCHEDULE');
        expect(r.title).toBe('회의 취소하기');
    });
});

describe('clause splitting', () => {
    it('splits only where both sides carry their own clock time', () => {
        expect(splitClauses('내일 10시 회의, 모레 3시 발표')).toHaveLength(2);
        expect(splitClauses('내일 10시 회의 그리고 3시 발표')).toHaveLength(2);
        expect(splitClauses('친구하고 오후 3시 만나기')).toHaveLength(1);
        expect(splitClauses('내일, 모레 오전 10시 회의')).toHaveLength(1);
        expect(splitClauses('내일 10시, 11시 회의')).toHaveLength(2); // parser falls back when a piece has no title
    });
});

function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const VOCAB = ['내일', '모레', '오늘', '글피', '어제', '다음주', '이번주', '월요일', '금요일', '토요일', '일요일', '월', '수', '금', '매일', '매주', '평일', '주말',
    '오전', '오후', '새벽', '밤', '저녁', '아침', '정오', '자정', '1시', '3시', '9시', '12시', '13시', '24시', '99시', '3시 30분', '10시 반', '9:30', '25:61', '3pm', '10am',
    '30분 뒤', '2시간 후', '세 시간 뒤', '이틀 뒤', '3일 뒤', '2주 후', '한 달 뒤', '11월 25일', '2월 30일', '2027-01-03', '12/25', '25일', '다음달', '내년', '올해',
    '부터', '까지', '간격', '마다', '제외', '빼고', '말고', '그리고', ',', ';', '하고', '회의', '운동', '알람', '3일간', '30분 간격', '취소해줘', '하지 마',
    'tomorrow', 'next', 'friday', 'every', 'at', 'in 3 days', '!!!', '  ', ' ', 'ㅋㅋ', '😀', '(', ')', '[', '\\', '$', '^', '.*', '월~금', '월수금', '9시 10분 전'];

function randomSentence(rand) {
    const n = 1 + Math.floor(rand() * 7);
    return Array.from({ length: n }, () => VOCAB[Math.floor(rand() * VOCAB.length)]).join(rand() < 0.2 ? '' : ' ');
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const REFS = [
    new Date('2026-11-13T14:00:00+09:00'), // Friday afternoon
    new Date('2026-11-15T23:59:00+09:00'), // Sunday, one minute before Monday
    new Date('2026-12-31T23:30:00+09:00'), // year end
    new Date('2028-02-28T08:00:00+09:00'), // day before a leap day
    new Date('2026-03-01T00:00:00+09:00')  // exactly midnight
];

describe('property: invariants over random input', { timeout: 600000 }, () => {
    // Raise for a deeper soak:  $env:NLP_FUZZ_N=100000; $env:NLP_FUZZ_SEED=5; npm.cmd test
    const N = Number(process.env.NLP_FUZZ_N) || 4000;

    it(`holds for ${N} random sentences across ${REFS.length} reference times`, () => {
        const rand = rng(Number(process.env.NLP_FUZZ_SEED) || 20261123);
        for (let i = 0; i < N; i++) {
            const text = randomSentence(rand);
            const at = REFS[i % REFS.length];
            let r;
            try { r = parseSchedule(text, at); } catch (e) { throw new Error(`threw on ${JSON.stringify(text)}: ${e.message}`); }
            const ctx = `${JSON.stringify(text)} @ ${at.toISOString()}`;

            expect(r.title.length, ctx).toBeGreaterThan(0);
            expect(r.occurrences, ctx).toEqual([...r.occurrences].sort((a, b) => new Date(a) - new Date(b)));
            expect(new Set(r.occurrences).size, ctx).toBe(r.occurrences.length);
            expect(r.occurrences.length, ctx).toBeLessThanOrEqual(62);
            for (const t of r.occurrences) expect(Number.isNaN(new Date(t).getTime()), ctx).toBe(false);

            if (r.intent === 'CANCEL_TASK') { expect(r.occurrences, ctx).toEqual([]); continue; }
            if (r.needsClarification) {
                expect(r.time, ctx).toBeNull();
                expect(r.occurrences, ctx).toEqual([]);
                expect(r.validation.requires_confirmation, ctx).toBe(true);
                expect(r.clarificationReason, ctx).toMatch(/^(invalid-date|invalid-time|past-date|incomplete-date|invalid-repeat|internal-error)$/);
                continue;
            }
            expect(r.occurrences.length, ctx).toBeGreaterThan(0);
            expect(r.time, ctx).toBe(r.occurrences[0]);
            // never schedule into the past (spec 11.2): a past moment is asked about instead
            for (const t of r.occurrences) expect(new Date(t).getTime(), ctx).toBeGreaterThan(at.getTime());
            // a weekday-limited repeat only lands on its days
            if (r.isDaily && r.repeatDays && !r.items) {
                for (const t of r.occurrences) {
                    const dow = DOW.indexOf(new Date(t).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Seoul' }));
                    expect(r.repeatDays, ctx).toContain(dow);
                }
            }
        }
    });

    it('is deterministic and leaks no state between calls', () => {
        const rand = rng(7);
        for (let i = 0; i < 300; i++) {
            const text = randomSentence(rand);
            const first = JSON.stringify(parseSchedule(text, REFS[0]));
            parseSchedule(randomSentence(rand), REFS[1]);
            expect(JSON.stringify(parseSchedule(text, REFS[0]))).toBe(first);
        }
    });

    it('tracing never changes a result, and no rule ever crashes on random input', () => {
        const rand = rng(31337);
        for (let i = 0; i < 1500; i++) {
            const text = randomSentence(rand);
            const at = REFS[i % REFS.length];
            const plain = parseSchedule(text, at);
            const { trace, clauseTraces, ...traced } = parseSchedule(text, at, { trace: true });
            const { clauseTraces: _c, ...rest } = plain;
            expect(traced, JSON.stringify(text)).toEqual(rest);
            const crashed = [...plain.validation.errors].filter(e => e.code === 'rule-crashed');
            expect(crashed, `${JSON.stringify(text)} crashed a rule`).toEqual([]);
        }
    });

    it('aliases cannot make the parser loop, grow or crash (hostile user dictionary)', () => {
        const rand = rng(5);
        const aliases = [{ from: '회의', to: '회의 회의 회의 3시' }, { from: '3시', to: '3시 3시' }, { from: '내일', to: '내일 내일' }, { from: ' ', to: '  ' }];
        for (let i = 0; i < 300; i++) {
            const text = randomSentence(rand);
            expect(() => parseSchedule(text, REFS[0], { aliases }), JSON.stringify(text)).not.toThrow();
        }
    });

    it('preprocessing is idempotent', () => {
        const rand = rng(99);
        for (let i = 0; i < 600; i++) {
            const once = normalizeText(randomSentence(rand));
            expect(normalizeText(once)).toBe(once);
        }
    });

    it('survives hostile input quickly (ReDoS guard)', () => {
        const hostile = [
            '1시 '.repeat(2000), '월 '.repeat(3000), '월수금'.repeat(1500), ('오전 ' + '1 '.repeat(100)).repeat(30),
            '매일,'.repeat(2000), '내일과 '.repeat(2000), '1'.repeat(20000) + '시', '월~'.repeat(2000), '그리고 '.repeat(2000) + '3시',
            '12월 '.repeat(2000), 'a'.repeat(50000), '한 '.repeat(5000) + '시간 뒤', '십'.repeat(5000) + '분 뒤', '3시 '.repeat(800) + ', '.repeat(800)
        ];
        for (const text of hostile) {
            const started = performance.now();
            expect(() => parseSchedule(text, REFS[0])).not.toThrow();
            expect(performance.now() - started, `${text.slice(0, 20)}…`).toBeLessThan(1500);
        }
    });

    it('keeps markup verbatim in the title only (the UI escapes on render)', () => {
        const r = parseSchedule('<img src=x onerror=alert(1)> 내일 3시', REFS[0]);
        expect(r.occurrences).toHaveLength(1);
        expect(r.title).toContain('<img');
        expect(JSON.stringify(r.repeat)).not.toContain('<');
    });
});
