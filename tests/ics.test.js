import { describe, it, expect } from 'vitest';
import { buildIcs, parseIcs } from '../js/data/ics.js';

const NOW = new Date('2026-11-13T14:00:00+09:00');

describe('ICS export', () => {
    it('creates a UTC event with escaped text and task metadata', () => {
        const ics = buildIcs([{
            id: 'task-1',
            title: 'Review, plan; launch\\now',
            time: '2026-11-13T15:00:00+09:00',
            tags: ['work', 'release'],
            completed: false,
            isDaily: false
        }], NOW);

        expect(ics).toContain('BEGIN:VCALENDAR\r\n');
        expect(ics).toContain('UID:task-1@chronos');
        expect(ics).toContain('DTSTART:20261113T060000Z');
        expect(ics).toContain('DTEND:20261113T063000Z');
        expect(ics).toContain('SUMMARY:Review\\, plan\\; launch\\\\now');
        expect(ics).toContain('DESCRIPTION:Tags: work\\, release');
        expect(ics).toContain('STATUS:NEEDS-ACTION');
        expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    });

    it('adds a daily recurrence rule and completed status', () => {
        const ics = buildIcs([{
            id: 'daily', title: 'Briefing', time: '2026-11-13T08:00:00+09:00',
            completed: true, isDaily: true
        }], NOW);

        expect(ics).toContain('STATUS:COMPLETED');
        expect(ics).toContain('RRULE:FREQ=DAILY');
    });

    it('skips malformed event times', () => {
        const ics = buildIcs([{ id: 'bad', title: 'Bad', time: 'nope' }], NOW);
        expect(ics).not.toContain('UID:bad@chronos');
    });

    it('parses exported events and folded lines', () => {
        const ics = [
            'BEGIN:VCALENDAR',
            'BEGIN:VEVENT',
            'UID:folded@chronos',
            'DTSTART:20261113T060000Z',
            'SUMMARY:Folded',
            'DESCRIPTION:Tags: work\\, release',
            'RRULE:FREQ=DAILY',
            'STATUS:COMPLETED',
            'END:VEVENT',
            'END:VCALENDAR'
        ].join('\r\n');
        expect(parseIcs(ics)).toEqual([expect.objectContaining({
            title: 'Folded',
            tags: ['work', 'release'],
            isDaily: true,
            completed: true,
            time: '2026-11-13T06:00:00.000Z'
        })]);
    });
});
