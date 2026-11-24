import { describe, it, expect } from 'vitest';
import { parseSchedule, normalizeText, resolveClarification, explainParse, NLP_RULES_VERSION } from '../js/core/parser.js';
import { normalizeNumerals, parseKoreanNumber } from '../js/core/nlp/numerals.js';
import { nextOccurrence, normalizeRepeatDays } from '../js/core/recurrence.js';
import { buildIcs, parseIcs } from '../js/data/ics.js';
import { Store } from '../js/store.js';
import { CORPUS, NOW } from './fixtures/nlp-corpus.js';

const now = () => new Date(NOW);
/** "11-14 13:00" or "2027-01-03 09:00" (KST) → ISO */
const iso = (s) => {
    const [d, t] = s.split(' ');
    const full = /^\d{4}-/.test(d) ? d : `2026-${d}`;
    return new Date(`${full}T${t}:00+09:00`).toISOString();
};

describe('numerals', () => {
    it.each([
        ['세 시간 뒤', '3시간 뒤'],
        ['열두 시에', '12시에'],
        ['한 시간', '1시간'],
        ['스물다섯 시간 뒤', '25시간 뒤'],
        ['삼십 분 뒤', '30분 뒤'],
        ['이십오분 뒤', '25분 뒤'],
        ['오분 뒤', '5분 뒤'],
        ['이 회의 준비', '이 회의 준비'],
        ['세 번 진동해', '세 번 진동해'],
        ['삼일절 행사', '삼일절 행사'],
        ['일 분', '일 분']
    ])('%s -> %s', (input, expected) => {
        expect(normalizeNumerals(input)).toBe(expected);
    });

    it.each([
        ['스물세', 23], ['서른다섯', 35], ['열', 10], ['열두', 12], ['한', 1], ['두', 2], ['세', 3],
        ['이십', 20], ['이십오', 25], ['십오', 15], ['백', 100], ['삼백이십', 320], ['42', 42]
    ])('parseKoreanNumber(%s) = %s', (word, n) => {
        expect(parseKoreanNumber(word)).toBe(n);
    });

    it('rejects non-numbers', () => {
        expect(parseKoreanNumber('회의')).toBeNull();
        expect(parseKoreanNumber('이삼')).toBeNull();
    });
});

describe('normalizeText', () => {
    it('collapses spaces, glues counters and drops trailing punctuation without touching negations', () => {
        expect(normalizeText('오후   1 시 에 알람 맞춰 줘!!!')).toBe('오후 1시에 알람 맞춰 줘');
        expect(normalizeText('알람을 울리지 마.')).toBe('알람을 울리지 마');
        expect(normalizeText('메시지는 보내지 말고 알람만 실행해')).toBe('메시지는 보내지 말고 알람만 실행해');
    });

    it('keeps decimals and dotted dates', () => {
        expect(normalizeText('2027.01.03 시험')).toBe('2027.01.03 시험');
    });
});

describe(`corpus (rules ${NLP_RULES_VERSION}, ${CORPUS.length} sentences)`, () => {
    it.each(CORPUS.map(c => [c.in, c]))('%s', (_label, c) => {
        const r = parseSchedule(c.in, now(), c.opts);
        // On any mismatch the message carries the full rule-by-rule trace: no need to open the code to find the culprit.
        const why = `
${explainParse(c.in, now(), c.opts)}
`;
        if (c.clarify) {
            expect(r.needsClarification, why).toBe(true);
            expect(r.clarificationReason, why).toBe(c.clarify);
            expect(r.time).toBeNull();
            expect(r.occurrences).toEqual([]);
            expect(r.validation.requires_confirmation).toBe(true);
            return;
        }
        expect(r.needsClarification, why).toBeUndefined();
        if (c.multi) {
            expect(r.items.map(i => [i.title, i.time, !!i.isDaily]), why).toEqual(c.multi.map(([title, time, daily]) => [title, iso(time), !!daily]));
            expect(r.occurrences).toEqual(c.multi.map(([, time]) => iso(time)));
            return;
        }
        if (c.title !== undefined) expect(r.title, why).toBe(c.title);
        expect(r.occurrences, why).toEqual(c.times.map(iso));
        expect(r.time).toBe(iso(c.times[0]));
        expect(r.isDaily, why).toBe(!!c.daily);
        if ('days' in c) expect(r.repeatDays ?? null, why).toEqual(c.days);
        if (c.warn) expect(r.validation.warnings.map(w => w.code), why).toContain(c.warn);
    });
});

describe('structured result', () => {
    it('exposes a stable, versioned schema', () => {
        const r = parseSchedule('내일과 모레 오후 1시에 알람 맞춰줘', now());
        expect(r).toMatchObject({
            schema_version: '1.1',
            rules_version: NLP_RULES_VERSION,
            original_text: '내일과 모레 오후 1시에 알람 맞춰줘',
            title: '알람',
            validation: { is_valid: true, requires_confirmation: false, errors: [], warnings: [] }
        });
        expect(r.repeat).toMatchObject({ type: 'none', days: null });
    });

    it('records entities with their source text', () => {
        const r = parseSchedule('내일 오후 1시 회의', now());
        const types = Object.fromEntries(r.entities.map(e => [e.type, e.source_text]));
        expect(types.DATE).toBe('내일');
        expect(types.TIME).toBe('오후 1시');
    });

    it('reports invalid input as an error, not a silent guess', () => {
        const r = parseSchedule('2월 30일 회의', now());
        expect(r.validation.is_valid).toBe(false);
        expect(r.validation.errors[0]).toMatchObject({ code: 'invalid-date' });
    });

    it('never throws on odd input', () => {
        for (const text of ['', '   ', '!!!', '매일', '오후', '시', '월', '99999시', '\u0000', 'a'.repeat(5000), null, undefined]) {
            expect(() => parseSchedule(text, now())).not.toThrow();
        }
    });

    it('is deterministic for a given now', () => {
        const a = parseSchedule('매주 월요일 오전 9시 회의', now());
        const b = parseSchedule('매주 월요일 오전 9시 회의', now());
        expect(a).toEqual(b);
    });

    it('changes with the reference date (relative words are not frozen)', () => {
        const later = new Date('2026-11-23T10:00:00+09:00');
        expect(parseSchedule('내일 오후 1시 회의', later).time).toBe(iso('11-24 13:00'));
        expect(parseSchedule('모레 오후 1시 회의', later).time).toBe(iso('11-25 13:00'));
    });

    it('caps runaway stepped ranges', () => {
        const r = parseSchedule('오전 0시부터 오후 11시까지 1분 간격 알람', now());
        expect(r.occurrences.length).toBeLessThanOrEqual(48);
        expect(r.validation.warnings.map(w => w.code)).toContain('too-many-occurrences');
    });
});

describe('clarification follow-up', () => {
    it('keeps the title and the recurrence the user already gave', () => {
        const r = resolveClarification('매주 회의', '월요일 오후 5시', now());
        expect(r.needsClarification).toBeUndefined();
        expect(r.title).toBe('회의');
        expect(r.isDaily).toBe(true);
        expect(r.repeatDays).toEqual([1]);
        expect(r.time).toBe(iso('11-16 17:00'));
    });

    it('accepts an answer that repeats the vague word', () => {
        const r = resolveClarification('다음주 약속 잡아줘', '다음주 월요일 오후 5시', now());
        expect(r.title).toBe('약속');
        expect(r.time).toBe(iso('11-16 17:00'));
    });

    it('can ask again when the answer is still invalid', () => {
        const r = resolveClarification('다음달 회의', '2월 30일', now());
        expect(r.needsClarification).toBe(true);
        expect(r.clarificationReason).toBe('invalid-date');
    });
});

describe('weekday-limited repeats (model)', () => {
    it('normalizeRepeatDays collapses junk and "every day" to null', () => {
        expect(normalizeRepeatDays([5, 1, 1, 9, -1, 'x'])).toEqual([1, 5]);
        expect(normalizeRepeatDays([0, 1, 2, 3, 4, 5, 6])).toBeNull();
        expect(normalizeRepeatDays([])).toBeNull();
        expect(normalizeRepeatDays('1,2')).toBeNull();
    });

    it('nextOccurrence skips days that are not allowed', () => {
        const task = { time: '2026-11-13T00:00:00.000Z', repeatAt: '09:00', repeatDays: [1, 5] };
        // Friday 14:00 → next Monday 09:00 (Fri is allowed but 09:00 already passed)
        expect(nextOccurrence(task, now()).toISOString()).toBe(iso('11-16 09:00'));
        // Saturday → Monday
        expect(nextOccurrence(task, new Date('2026-11-14T10:00:00+09:00')).toISOString()).toBe(iso('11-16 09:00'));
        // Monday morning before 09:00 → same day
        expect(nextOccurrence(task, new Date('2026-11-16T08:00:00+09:00')).toISOString()).toBe(iso('11-16 09:00'));
    });

    it('daily tasks without repeatDays behave exactly as before', () => {
        const task = { time: '2026-11-13T00:00:00.000Z', repeatAt: '09:00' };
        expect(nextOccurrence(task, now()).toISOString()).toBe(iso('11-14 09:00'));
    });
});

describe('Store integration', () => {
    const fresh = () => { localStorage.clear(); return new Store(); };

    it('creates one task per occurrence', () => {
        const store = fresh();
        const created = store.addParsedSchedule(store.parseQuickInput('내일과 모레 오후 1시에 알람 맞춰줘', now()));
        expect(created).toHaveLength(2);
        expect(store.getTasks().map(t => t.title)).toEqual(['알람', '알람']);
        expect(store.getTasks().map(t => t.time)).toEqual([iso('11-14 13:00'), iso('11-15 13:00')]);
    });

    it('persists weekly days on the task and drops them when it stops repeating', () => {
        const store = fresh();
        const [task] = store.addParsedSchedule(store.parseQuickInput('매주 월요일과 금요일 오전 9시 회의', now()));
        expect(task).toMatchObject({ isDaily: true, repeatDays: [1, 5], repeatAt: '09:00' });
        expect(store.updateTask(task.id, { isDaily: false }).repeatDays).toBeUndefined();
    });

    it('survives a backup round-trip', () => {
        const store = fresh();
        store.addParsedSchedule(store.parseQuickInput('평일 오전 8시 출근', now()));
        const backup = store.exportAllData();
        const other = fresh();
        expect(other.importData(backup)).toBeTruthy();
        expect(other.getTasks()[0].repeatDays).toEqual([1, 2, 3, 4, 5]);
    });

    it('rolls a missed weekday task forward to the next allowed day', () => {
        const store = fresh();
        store.addTask({ title: '출근', time: iso('11-09 08:00'), isDaily: true, repeatDays: [1, 5] });
        const saturday = new Date('2026-11-14T12:00:00+09:00');
        expect(store.repos.tasks.getAll(saturday)[0].time).toBe(iso('11-16 08:00'));
    });

    it('parses seconds-level offsets', () => {
        expect(parseSchedule('30초 뒤 테스트', now()).time).toBe(new Date(now().getTime() + 30000).toISOString());
    });
});

describe('ICS with weekday repeats', () => {
    it('exports BYDAY and imports it back', () => {
        const task = { id: 'a1', title: '회의', time: iso('11-16 09:00'), isDaily: true, repeatDays: [1, 5], completed: false, tags: [] };
        const ics = buildIcs([task]);
        expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,FR');
        const [back] = parseIcs(ics);
        expect(back).toMatchObject({ isDaily: true, repeatDays: [1, 5] });
    });

    it('keeps plain daily rules daily', () => {
        const ics = buildIcs([{ id: 'a2', title: 'x', time: iso('11-16 09:00'), isDaily: true, completed: false, tags: [] }]);
        expect(ics).toContain('RRULE:FREQ=DAILY');
        expect(parseIcs(ics)[0]).toMatchObject({ isDaily: true });
        expect(parseIcs(ics)[0].repeatDays).toBeUndefined();
    });
});
