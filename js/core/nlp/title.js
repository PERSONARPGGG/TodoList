/**
 * Title clean-up (pure): what is left of the sentence after every rule took its phrase.
 */
import { COMMAND_SUFFIX_RE } from './lexicon.js';

export const DEFAULT_TITLE = 'Quick Objective';

export function cleanTitle(value) {
    let t = value
        .replace(/(?:^|\s)[,·]+(?=\s|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    for (let i = 0; i < 3; i++) {
        const stripped = t.replace(COMMAND_SUFFIX_RE, '');
        // "알람을 맞춰줘" → "알람" (drop the object particle left behind by the command verb)
        t = (stripped !== t ? stripped.replace(/(?<=[가-힣])[을를]$/, '') : t)
            .replace(/^(?:그리고|및|과|와|에서|에는|에|은|는|부터|까지|마다|,)\s+/, '')
            .replace(/\s+(?:그리고|및|,)$/, '')
            .replace(/^(?:일정|schedule)\s*/i, '')
            .trim();
    }
    return t.replace(/^[,·]+|[,·]+$/g, '').trim() || DEFAULT_TITLE;
}
