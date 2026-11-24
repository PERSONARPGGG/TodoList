/**
 * Sentence intent (pure). Today only two exist; new intents (timer, message …) belong here
 * so the schedule rules never have to know about them.
 */
export const INTENTS = Object.freeze({ SET_SCHEDULE: 'SET_SCHEDULE', CANCEL_TASK: 'CANCEL_TASK' });

/** "회의 취소해줘", "알람을 울리지 마": a command about an existing/forbidden action, not a new schedule. */
const CANCEL_RE = /(?:취소|삭제|지워|중지|그만)\s*(?:해|해줘|해주세요|해라|하세요|줘)\s*$|지\s*마(?:세요|라)?\s*$|말아\s*줘$/;

/** @returns {{intent: string, text: string}} text = the sentence without the command ending */
export function detectIntent(normalized) {
    if (CANCEL_RE.test(normalized)) return { intent: INTENTS.CANCEL_TASK, text: normalized.replace(CANCEL_RE, '').trim() };
    return { intent: INTENTS.SET_SCHEDULE, text: normalized };
}
