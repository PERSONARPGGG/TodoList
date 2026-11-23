/** RFC 5545 calendar export for the local task collection. */
const MINUTE = 60 * 1000;

function escapeText(value) {
    return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');
}

function formatUtc(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function unescapeText(value) {
    return String(value ?? '')
        .replace(/\\n/gi, '\n')
        .replace(/\\([,;\\])/g, '$1');
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** RRULE for a repeating task: every day, or only on its chosen weekdays. */
function icsRule(task) {
    const days = Array.isArray(task.repeatDays) ? task.repeatDays.filter(d => BYDAY[d]) : [];
    return days.length ? `RRULE:FREQ=WEEKLY;BYDAY=${days.map(d => BYDAY[d]).join(',')}` : 'RRULE:FREQ=DAILY';
}

/** Daily or weekly-by-day rules map onto the task model; anything else imports as a one-off. */
function parseRule(rule) {
    const text = String(rule || '');
    if (/(?:^|;)FREQ=DAILY(?:;|$)/i.test(text)) return { isDaily: true };
    if (/(?:^|;)FREQ=WEEKLY(?:;|$)/i.test(text)) {
        const byDay = text.match(/(?:^|;)BYDAY=([^;]+)/i)?.[1] || '';
        const days = byDay.split(',').map(d => BYDAY.indexOf(d.trim().slice(-2).toUpperCase())).filter(d => d >= 0);
        if (days.length) return { isDaily: true, repeatDays: days };
    }
    return { isDaily: false };
}

function parseDate(value) {
    const raw = String(value || '').trim();
    const utc = raw.endsWith('Z');
    const digits = raw.replace(/Z$/, '');
    const match = digits.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?$/);
    if (!match) return null;
    const [, year, month, day, hour = '00', minute = '00', second = '00'] = match;
    const date = utc
        ? new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`)
        : new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function unfold(text) {
    return String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
}

/** Parse VEVENT rows into task-shaped objects. Invalid events are ignored. */
export function parseIcs(text) {
    const lines = unfold(text).split('\n');
    const events = [];
    let current = null;
    for (const line of lines) {
        if (line === 'BEGIN:VEVENT') {
            current = {};
            continue;
        }
        if (line === 'END:VEVENT') {
            if (current) {
                const time = parseDate(current.DTSTART);
                const title = unescapeText(current.SUMMARY);
                if (time && title.trim()) {
                    const description = unescapeText(current.DESCRIPTION);
                    const tagText = description.match(/^Tags:\s*(.*)$/i)?.[1] || '';
                    events.push({
                        id: unescapeText(current.UID || ''),
                        title: title.trim(),
                        time,
                        tags: tagText ? tagText.split(',').map(tag => tag.trim()).filter(Boolean) : [],
                        ...parseRule(current.RRULE),
                        completed: String(current.STATUS || '').toUpperCase() === 'COMPLETED'
                    });
                }
            }
            current = null;
            continue;
        }
        if (!current) continue;
        const separator = line.indexOf(':');
        if (separator < 0) continue;
        const property = line.slice(0, separator).split(';', 1)[0].toUpperCase();
        current[property] = line.slice(separator + 1);
    }
    return events;
}

/** Build a standards-compatible .ics document without touching the DOM. */
export function buildIcs(tasks, now = new Date()) {
    const stamp = formatUtc(now) || formatUtc(new Date());
    const events = tasks
        .filter(task => task && formatUtc(task.time))
        .map(task => {
            const start = new Date(task.time);
            const end = new Date(start.getTime() + 30 * MINUTE);
            const tags = Array.isArray(task.tags) && task.tags.length ? `Tags: ${task.tags.join(', ')}` : '';
            return [
                'BEGIN:VEVENT',
                `UID:${escapeText(task.id)}@chronos`,
                `DTSTAMP:${stamp}`,
                `DTSTART:${formatUtc(start)}`,
                `DTEND:${formatUtc(end)}`,
                `SUMMARY:${escapeText(task.title)}`,
                tags ? `DESCRIPTION:${escapeText(tags)}` : null,
                `STATUS:${task.completed ? 'COMPLETED' : 'NEEDS-ACTION'}`,
                task.isDaily ? icsRule(task) : null,
                'END:VEVENT'
            ].filter(Boolean);
        });

    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//CHRONOS//Task Calendar//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        ...events.flat(),
        'END:VCALENDAR',
        ''
    ].join('\r\n');
}
