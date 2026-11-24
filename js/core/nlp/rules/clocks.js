import { ent, err, warn } from '../facts.js';
import { CLOCK_PIECE } from '../patterns.js';
import { parseClockPiece } from '../clock-parse.js';

/** Clock times, including "오후 2시부터 5시까지 30분 간격" ranges and "at 5pm". Skipped after a "N분 뒤" offset. */
export default {
    id: 'clocks',
    since: '1.1.0',
    description: 'Clock times, from–to ranges with an interval, and invalid-time errors.',
    when: (f) => f.relativeMs === null,
    run(sc, f) {
        const range = sc.take(new RegExp(`(?<=\\s)(${CLOCK_PIECE})\\s*부터\\s*(${CLOCK_PIECE})\\s*까지(?:\\s*(\\d+)\\s*(분|시간)\\s*(?:간격|마다|씩)(?:으로)?)?(?:에)?(?=\\s|,|$)`, 'i'));
        if (range) {
            const a = parseClockPiece(range[1]);
            const b = parseClockPiece(range[2]);
            if (a.error || b.error) { err(f, 'invalid-time', 'The time range contains an impossible time.', range[0]); return; }
            const start = a.clock;
            let end = b.clock;
            // "오후 2시부터 5시까지": the end borrows the start's part of the day
            if (!/오전|오후|am|pm|새벽|아침|낮|점심|저녁|밤/i.test(range[2]) && end.hour < 12 && end.hour * 60 + end.minute <= start.hour * 60 + start.minute) {
                end = { ...end, hour: end.hour + 12 };
            }
            const startMin = start.hour * 60 + start.minute;
            const endMin = end.hour * 60 + end.minute;
            ent(f, 'TIME', { from: start, to: end }, range[0]);
            if (range[3]) {
                const step = parseInt(range[3], 10) * (range[4] === '시간' ? 60 : 1);
                if (step <= 0) { err(f, 'invalid-interval', 'The interval must be greater than zero.', range[0]); return; }
                if (endMin < startMin) { err(f, 'invalid-time', 'The end time is earlier than the start time.', range[0]); return; }
                f.clockInterval = { minutes: step };
                for (let t = startMin, n = 0; t <= endMin; t += step, n++) {
                    if (n >= 48) { warn(f, 'too-many-occurrences', 'Only the first 48 times were created.', range[0]); break; }
                    f.clocks.push({ hour: Math.floor(t / 60), minute: t % 60, explicit: true, source: range[0].trim() });
                }
            } else {
                f.clocks.push({ ...start, source: range[0].trim() });
                f.clockRangeEnd = end;
                warn(f, 'range-end-ignored', 'Only the start time is stored; end times are not supported yet.', range[0]);
            }
            return;
        }

        const single = new RegExp(`(?<=\\s)(?:(?:at|by|@)\\s+)?(${CLOCK_PIECE})(?:(?:에서|에는|에|와|과|랑|이랑|하고|부터|까지|쯤|경)(?=\\s|,|$))?`, 'i');
        for (const m of sc.takeAll(single)) {
            const parsed = parseClockPiece(m[1]);
            if (parsed.error) { err(f, 'invalid-time', 'That time does not exist on a clock.', m[0]); continue; }
            f.clocks.push({ ...parsed.clock, source: m[0].trim() });
            ent(f, 'TIME', { hour: parsed.clock.hour, minute: parsed.clock.minute }, m[0]);
            if (!parsed.clock.explicit) warn(f, 'ambiguous-meridiem', 'AM/PM was not given; the likeliest reading was used.', m[0]);
        }
        // a "N분 간격/마다" cycle with no range is not storable yet
        const cycle = sc.take(/(?<=\s)(\d+)\s*(?:분|시간)\s*(?:간격|마다)(?:으로)?(?=\s|,|$)/);
        if (cycle) warn(f, 'unsupported-repeat', 'Interval repeats without a time range are not supported yet.', cycle[0]);
    }
};
