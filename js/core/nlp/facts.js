/**
 * "Facts": everything the rules learned about a sentence, before any calendar maths.
 * Rules only append to this object; resolve/ turns it into dates.
 *
 * Every entity / warning / error is stamped with the id of the rule that produced it
 * (`rule` field), so a surprising result can be traced back to one rule in one step.
 */
export function createFacts() {
    return {
        currentRule: null,  // set by the pipeline while a rule runs
        repeat: { type: 'none', days: null },
        excludedDays: [],
        excludedRelDays: [],
        absDates: [],       // { y, m, d, source, monthShift?, dayOnly? }
        calendarRefs: [],   // { kind: 'nth-weekday'|'month-edge', ... } resolved by resolve/calendar.js
        weekdays: [],       // { wd, prefix, source }
        relDays: [],        // offsets in days from today
        offsetDays: null,   // "3일 뒤" / "이틀 뒤"
        offsetMonths: null, // "2개월 뒤"
        relativeMs: null,   // "30분 뒤"
        clocks: [],         // { hour, minute, explicit, source }
        clockInterval: null,
        clockRangeEnd: null,
        explicitToday: false,
        yearShift: null,
        spanDays: null,
        startAnchored: false,
        weekOnly: false,
        monthOnly: false,
        entities: [],
        errors: [],
        warnings: []
    };
}

const stamp = (f, o) => (f.currentRule ? { ...o, rule: f.currentRule } : o);

export const ent = (f, type, value, source) =>
    f.entities.push(stamp(f, { type, value, source_text: String(source).trim(), confidence: 1 }));
export const err = (f, code, message, source = '') =>
    f.errors.push(stamp(f, { code, message, source: String(source).trim() }));
export const warn = (f, code, message, source = '') =>
    f.warnings.push(stamp(f, { code, message, source: String(source).trim() }));
