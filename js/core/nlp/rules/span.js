import { ent, warn } from '../facts.js';

/** "3일간", "3일 동안" — N consecutive days (the task model has no end date, so N one-off tasks). */
export default {
    id: 'span',
    since: '1.2.0',
    description: 'Day spans like "3일간".',
    run(sc, f) {
        const m = sc.take(/(?<=\s)(\d{1,3})\s*일\s*(?:간|동안)(?=\s|,|$)/);
        if (!m) return;
        f.spanDays = parseInt(m[1], 10);
        ent(f, 'DURATION', { days: f.spanDays }, m[0]);
        if (f.spanDays > 62) warn(f, 'too-many-occurrences', 'Only the first 62 days were created.', m[0]);
    }
};
