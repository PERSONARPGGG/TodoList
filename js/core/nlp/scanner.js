/**
 * Text scanner shared by every extraction rule. A rule "takes" the phrase it understands;
 * whatever nobody takes is what becomes the task title.
 */
export function createScanner(text) {
    let s = ` ${text} `; // padded so every token has whitespace on both sides
    return {
        /** Remove the first match of `re` (only when `accept(match)` is true, if given). */
        take(re, accept) {
            const m = s.match(re);
            if (!m || (accept && !accept(m))) return null;
            s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
            return m;
        },
        takeAll(re, accept) {
            const out = [];
            let m;
            while ((m = this.take(re, accept))) out.push(m);
            return out;
        },
        /** Look without consuming. */
        peek(re) { return s.match(re); },
        rest() { return s.replace(/\s+/g, ' ').trim(); }
    };
}
