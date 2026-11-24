/**
 * "다음주", "다음달", "12월" with no day: recognised only so resolve/ can ask which day is meant.
 * Runs after every rule that understands a concrete form of these words.
 */
export default {
    id: 'vague-calendar',
    since: '1.1.0',
    description: 'A week/month with no concrete day → ask the user.',
    run(sc, f) {
        const week = sc.takeAll(/(?<=\s)(이번\s*주|다음\s*주|다다음\s*주|next\s+week|this\s+week)(?:에|은|는)?(?=\s|,|$)/i);
        const month = sc.takeAll(/(?<=\s)(다음\s*달|이번\s*달|다다음\s*달|next\s+month|this\s+month|\d{1,2}월|january|february|march|april|may|june|july|august|september|october|november|december)(?:에|은|는)?(?=\s|,|$)/i);
        if (week.length) f.weekOnly = true;
        if (month.length) f.monthOnly = true;
        f.vagueSource = [...week, ...month].map(m => m[0].trim());
    }
};
