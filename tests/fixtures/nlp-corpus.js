/**
 * Regression corpus for the rule-based schedule parser.
 * Reference "now": Fri 2026-11-13 14:00 KST (TZ is pinned to Asia/Seoul by vitest.config.js).
 *
 * Add a row whenever a new expression is supported or a bug is fixed — rows are never
 * edited to make a failing parser pass. `times` are KST "MM-DD HH:mm" (year 2026 unless given).
 *
 *   times    expected occurrences (sorted)            clarify  expected needsClarification reason
 *   daily    expected isDaily                         days     expected repeatDays (weekday filter)
 *   warn     warning code that must be present        title    expected cleaned title
 */
export const NOW = '2026-11-13T14:00:00+09:00';

export const CORPUS = [
    /* ---- clock times ---- */
    { in: '오전 9시 조깅', title: '조깅', times: ['11-14 09:00'] },
    { in: '오후 1시에 알람', title: '알람', times: ['11-14 13:00'] },
    { in: '오후 3시 30분에 미팅', title: '미팅', times: ['11-13 15:30'] },
    { in: '13시 20분 보고', title: '보고', times: ['11-14 13:20'] },
    { in: '밤 11시 운동', title: '운동', times: ['11-13 23:00'] },
    { in: '새벽 2시 기상', title: '기상', times: ['11-14 02:00'] },
    { in: '저녁 7시 식사', title: '식사', times: ['11-13 19:00'] },
    { in: '낮 12시 점심', title: '점심', times: ['11-14 12:00'] },
    { in: '아침 7시 30분 스트레칭', title: '스트레칭', times: ['11-14 07:30'] },
    { in: '정오에 점심', title: '점심', times: ['11-14 12:00'] },
    { in: '자정에 배포', title: '배포', times: ['11-14 00:00'] },
    { in: '밤 12시 배포', title: '배포', times: ['11-14 00:00'] },
    { in: '3시 반 미팅', title: '미팅', times: ['11-13 15:30'], warn: 'ambiguous-meridiem' },
    { in: '3시반 미팅', title: '미팅', times: ['11-13 15:30'] },
    { in: '1시에 알람', title: '알람', times: ['11-14 13:00'], warn: 'ambiguous-meridiem' },
    { in: '5시까지 보고서 제출', title: '보고서 제출', times: ['11-13 17:00'], warn: 'ambiguous-meridiem' },
    { in: '오후 5시까지 보고서 제출', title: '보고서 제출', times: ['11-13 17:00'] },
    { in: '오후 5시쯤 전화', title: '전화', times: ['11-13 17:00'] },
    { in: '5pm review', title: 'review', times: ['11-13 17:00'] },
    { in: '10am standup', title: 'standup', times: ['11-14 10:00'] },
    { in: '오후   1 시 에 알람 맞춰 줘!!!', title: '알람', times: ['11-14 13:00'] },
    { in: '오전 9시와 오후 3시에 약 먹기', title: '약 먹기', times: ['11-13 15:00', '11-14 09:00'] },

    /* ---- invalid times ---- */
    { in: '오후 99시 회의', clarify: 'invalid-time' },
    { in: '99시 회의', clarify: 'invalid-time' },
    { in: '오전 9시 70분 회의', clarify: 'invalid-time' },
    { in: '오후 13시 회의', clarify: 'invalid-time' },
    { in: '25:00 test', title: '25:00 test', times: ['11-13 15:00'] },

    /* ---- relative durations (Korean numerals included) ---- */
    { in: '30분 뒤 코드리뷰', title: '코드리뷰', times: ['11-13 14:30'] },
    { in: '세 시간 뒤 회의', title: '회의', times: ['11-13 17:00'] },
    { in: '두 시간 후에 전화', title: '전화', times: ['11-13 16:00'] },
    { in: '한 시간 뒤 운동', title: '운동', times: ['11-13 15:00'] },
    { in: '삼십분 뒤 회의', title: '회의', times: ['11-13 14:30'] },
    { in: '삼십 분 뒤 회의', title: '회의', times: ['11-13 14:30'] },
    { in: '이십오 분 뒤 회의', title: '회의', times: ['11-13 14:25'] },
    { in: '한 시간 반 뒤 운동', title: '운동', times: ['11-13 15:30'] },
    { in: '1시간 30분 뒤 운동', title: '운동', times: ['11-13 15:30'] },
    { in: '반 시간 뒤 휴식', title: '휴식', times: ['11-13 14:30'] },
    { in: 'in 45 minutes call', title: 'call', times: ['11-13 14:45'] },
    { in: '+2h deploy', title: 'deploy', times: ['11-13 16:00'] },

    /* ---- relative days ---- */
    { in: '내일 회의', title: '회의', times: ['11-14 09:00'] },
    { in: '모레 회의', title: '회의', times: ['11-15 09:00'] },
    { in: '글피 오전 10시 병원', title: '병원', times: ['11-16 10:00'] },
    { in: '내일모레 회의', title: '회의', times: ['11-15 09:00'] },
    { in: '내일회의', title: '회의', times: ['11-14 09:00'] },
    { in: '이틀 뒤 치과', title: '치과', times: ['11-15 09:00'] },
    { in: '사흘 뒤 치과', title: '치과', times: ['11-16 09:00'] },
    { in: '3일 뒤 오후 2시 면접', title: '면접', times: ['11-16 14:00'] },
    { in: '삼일 뒤 면접', title: '면접', times: ['11-16 09:00'] },
    { in: '일주일 뒤 보고', title: '보고', times: ['11-20 09:00'] },
    { in: '2주 후 휴가', title: '휴가', times: ['11-27 09:00'] },
    { in: '한 달 뒤 정기검진', title: '정기검진', times: ['12-13 09:00'] },
    { in: '두 달 뒤 정기검진', title: '정기검진', times: ['2027-01-13 09:00'] },
    { in: 'in 3 days report', title: 'report', times: ['11-16 09:00'] },
    { in: 'in 2 weeks demo', title: 'demo', times: ['11-27 09:00'] },
    { in: 'tomorrow 3pm call', title: 'call', times: ['11-14 15:00'] },
    { in: 'Read 3 days of docs', title: 'Read 3 days of docs', times: ['11-13 15:00'] },

    /* ---- multiple dates / times ---- */
    { in: '내일과 모레 오후 1시에 알람 맞춰줘', title: '알람', times: ['11-14 13:00', '11-15 13:00'] },
    { in: '내일, 모레 오전 10시 회의', title: '회의', times: ['11-14 10:00', '11-15 10:00'] },
    { in: '내일과 모레 오후 1시와 오후 5시에 회의', title: '회의', times: ['11-14 13:00', '11-14 17:00', '11-15 13:00', '11-15 17:00'] },
    { in: '월요일과 금요일 오전 10시 회의', title: '회의', times: ['11-16 10:00', '11-20 10:00'] },

    /* ---- absolute dates ---- */
    { in: '11월 25일 오후 2시 세미나', title: '세미나', times: ['11-25 14:00'] },
    { in: '2027년 1월 3일 시험', title: '시험', times: ['2027-01-03 09:00'] },
    { in: '2027-01-03 오전 8시 시험', title: '시험', times: ['2027-01-03 08:00'] },
    { in: '2027.01.03 시험', title: '시험', times: ['2027-01-03 09:00'] },
    { in: '12/25 파티', title: '파티', times: ['12-25 09:00'] },
    { in: '25일 정산', title: '정산', times: ['11-25 09:00'] },
    { in: '10일 정산', title: '정산', times: ['12-10 09:00'] },
    { in: '다음달 5일 회의', title: '회의', times: ['12-05 09:00'] },
    { in: '3월 2일 입학', title: '입학', times: ['2027-03-02 09:00'] },
    { in: '2월 30일 회의', clarify: 'invalid-date' },
    { in: '2027년 2월 29일 회의', clarify: 'invalid-date' },
    { in: '13월 5일 회의', clarify: 'invalid-date' },
    { in: '4월 31일 회의', clarify: 'invalid-date' },
    { in: '2024년 1월 5일 회의', clarify: 'past-date' },

    /* ---- weekdays ---- */
    { in: '다음주 월요일 오전 9시 회의', title: '회의', times: ['11-16 09:00'] },
    { in: '다음 주 금요일 회의', title: '회의', times: ['11-20 09:00'] },
    { in: '다다음주 월요일 회의', title: '회의', times: ['11-23 09:00'] },
    { in: '이번주 토요일 등산', title: '등산', times: ['11-14 09:00'] },
    { in: '이번 주 일요일 등산', title: '등산', times: ['11-15 09:00'] },
    { in: '금요일 회의', title: '회의', times: ['11-20 09:00'] },
    { in: '월요일 회의', title: '회의', times: ['11-16 09:00'] },
    { in: '다음 금요일 회의', title: '회의', times: ['11-20 09:00'], warn: 'ambiguous-next-weekday' },
    { in: '이번 주말 등산', title: '등산', times: ['11-14 09:00'], warn: 'weekend-assumed-saturday' },
    { in: 'friday 5pm review', title: 'review', times: ['11-20 17:00'] },
    { in: 'next monday 10am standup', title: 'standup', times: ['11-16 10:00'] },
    { in: '일 정리하기', title: '일 정리하기', times: ['11-13 15:00'] },
    { in: 'monitor the build', title: 'monitor the build', times: ['11-13 15:00'] },

    /* ---- recurrence ---- */
    { in: '매일 오전 8시 운동', title: '운동', times: ['11-14 08:00'], daily: true, days: null },
    { in: '매일 스트레칭', title: '스트레칭', times: ['11-14 08:00'], daily: true },
    { in: 'daily 08:00 standup', title: 'standup', times: ['11-14 08:00'], daily: true },
    { in: '매주 월요일 오전 9시 팀 회의', title: '팀 회의', times: ['11-16 09:00'], daily: true, days: [1] },
    { in: '매주 월요일과 금요일 오전 9시에 알림', title: '알림', times: ['11-16 09:00'], daily: true, days: [1, 5] },
    { in: '매주 월, 금 오전 9시 회의', title: '회의', times: ['11-16 09:00'], daily: true, days: [1, 5] },
    { in: '월요일마다 오전 9시 회의', title: '회의', times: ['11-16 09:00'], daily: true, days: [1] },
    { in: '매주 화요일 수요일 목요일 오후 7시 수업', title: '수업', times: ['11-17 19:00'], daily: true, days: [2, 3, 4] },
    { in: '평일 오전 8시 출근', title: '출근', times: ['11-16 08:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '주말 오전 10시 청소', title: '청소', times: ['11-14 10:00'], daily: true, days: [0, 6] },
    { in: '매일 오전 8시 알람 토요일과 일요일은 제외', title: '알람', times: ['11-16 08:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '매일 오전 9시 회의 주말 제외', title: '회의', times: ['11-16 09:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '매일 오전 9시 회의 수요일 빼고', title: '회의', times: ['11-14 09:00'], daily: true, days: [0, 1, 2, 4, 5, 6] },
    { in: '내일부터 매일 오전 8시 운동', title: '운동', times: ['11-14 08:00'], daily: true },
    { in: '오늘은 실행하지 말고 내일부터 매일 오전 8시에 알람을 맞춰. 단, 토요일과 일요일은 제외해.', title: '알람', times: ['11-16 08:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '오전 9시와 오후 3시에 매일 약 먹기', title: '약 먹기', times: ['11-13 15:00', '11-14 09:00'], daily: true },
    { in: '매주 금요일 오후 5시 주간 보고', title: '주간 보고', times: ['11-13 17:00'], daily: true, days: [5] },
    { in: '매월 25일 월세 이체', title: '월세 이체', times: ['11-25 09:00'], warn: 'unsupported-repeat' },
    { in: '매년 3월 2일 기념일', title: '기념일', times: ['2027-03-02 09:00'], warn: 'unsupported-repeat' },
    { in: '1시간마다 물 마시기', title: '물 마시기', times: ['11-13 15:00'], warn: 'unsupported-repeat' },

    /* ---- time ranges ---- */
    { in: '오후 3시부터 5시까지 30분 간격으로 알람', title: '알람', times: ['11-13 15:00', '11-13 15:30', '11-13 16:00', '11-13 16:30', '11-13 17:00'] },
    { in: '오후 3시부터 6시까지 1시간마다 스트레칭', title: '스트레칭', times: ['11-13 15:00', '11-13 16:00', '11-13 17:00', '11-13 18:00'] },
    { in: '오전 9시부터 오후 6시까지 근무', title: '근무', times: ['11-14 09:00'], warn: 'range-end-ignored' },
    { in: '오후 5시부터 3시까지 10분 간격 알람', clarify: 'invalid-time' },

    /* ---- must ask, never guess ---- */
    { in: '다음주 약속 잡아줘', clarify: 'incomplete-date' },
    { in: '다음달 회의', clarify: 'incomplete-date' },
    { in: '12월 회의', clarify: 'incomplete-date' },
    { in: '매주 회의', clarify: 'incomplete-date' },
    { in: '오늘 오전 9시 회의', clarify: 'past-date' },
    { in: '어제 회의', clarify: 'past-date' },
    { in: '이번주 금요일 오전 9시 회의', clarify: 'past-date' },
    { in: '평일 오전 9시 회의 평일은 제외', clarify: 'invalid-repeat' },

    /* ---- text must survive untouched ---- */
    { in: '세 번 진동해', title: '세 번 진동해', times: ['11-13 15:00'] },
    { in: '이 회의 준비', title: '이 회의 준비', times: ['11-13 15:00'] },
    { in: 'Review 3 PRs', title: 'Review 3 PRs', times: ['11-13 15:00'] },
    { in: '2026 계획 수립', title: '2026 계획 수립', times: ['11-13 15:00'] },
    { in: '오늘의 할일 정리', title: '오늘의 할일 정리', times: ['11-13 15:00'] },
    { in: '삼일절 행사 준비', title: '삼일절 행사 준비', times: ['11-13 15:00'] },
    { in: '친구하고 오후 3시 만나기', title: '친구하고 만나기', times: ['11-13 15:00'] },

    /* ---- ambiguous hour policy (v1.2): 1–6 afternoon, 7–11 morning on other days; routines never flip ---- */
    { in: '내일 3시에 회의', title: '회의', times: ['11-14 15:00'], warn: 'ambiguous-meridiem' },
    { in: '내일 9시 회의', title: '회의', times: ['11-14 09:00'] },
    { in: '모레 7시 약속', title: '약속', times: ['11-15 07:00'] },
    { in: '10시 회의', title: '회의', times: ['11-14 10:00'] },
    { in: '8시 저녁 약속', title: '저녁 약속', times: ['11-13 20:00'] },
    { in: '매일 8시 운동', title: '운동', times: ['11-14 08:00'], daily: true },
    { in: '매일 3시 스트레칭', title: '스트레칭', times: ['11-13 15:00'], daily: true },
    { in: '평일 9시 출근', title: '출근', times: ['11-16 09:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '매일 월요일 9시 회의', title: '회의', times: ['11-16 09:00'], daily: true, days: [1] },

    /* ---- "N시 M분 전" ---- */
    { in: '내일 9시 10분 전 회의', title: '회의', times: ['11-14 08:50'] },
    { in: '오후 3시 5분 전 미팅', title: '미팅', times: ['11-13 14:55'] },

    /* ---- glued weekday lists, ranges, English fillers ---- */
    { in: '매주 월수금 오전 7시 수영', title: '수영', times: ['11-16 07:00'], daily: true, days: [1, 3, 5] },
    { in: '매주 월화수목금 오전 7시 출근', title: '출근', times: ['11-16 07:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '월~금 오전 8시 출근', title: '출근', times: ['11-16 08:00', '11-17 08:00', '11-18 08:00', '11-19 08:00', '11-20 08:00'] },
    { in: '매일 월요일부터 금요일까지 오전 8시 출근', title: '출근', times: ['11-16 08:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '다음주 월요일부터 금요일까지 매일 오전 9시 회의', title: '회의', times: ['11-16 09:00'], daily: true, days: [1, 2, 3, 4, 5] },
    { in: '금요일부터 월요일까지 오전 9시 당직', title: '당직', times: ['11-20 09:00', '11-21 09:00', '11-22 09:00', '11-23 09:00'] },
    { in: 'every monday 9am standup', title: 'standup', times: ['11-16 09:00'], daily: true, days: [1] },
    { in: 'tomorrow at 3pm', times: ['11-14 15:00'] },
    { in: 'at 5pm today meeting', title: 'meeting', times: ['11-13 17:00'] },
    { in: 'meet on friday at 5pm', title: 'meet', times: ['11-20 17:00'] },

    /* ---- year words ---- */
    { in: '내년 1월 1일 새해', title: '새해', times: ['2027-01-01 09:00'] },
    { in: '올해 12월 31일 송년회', title: '송년회', times: ['12-31 09:00'] },
    { in: '내후년 3월 5일 졸업', title: '졸업', times: ['2028-03-05 09:00'] },
    { in: '내년 2월 29일 파티', clarify: 'invalid-date' },
    { in: '올해 1월 1일 파티', clarify: 'past-date' },
    { in: '내년 회의', clarify: 'incomplete-date' },

    /* ---- N-day spans ---- */
    { in: '내일부터 3일간 운동', title: '운동', times: ['11-14 09:00', '11-15 09:00', '11-16 09:00'] },
    { in: '2일간 출장 오전 8시', title: '출장', times: ['11-14 08:00', '11-15 08:00'] },

    /* ---- a bare part of the day ---- */
    { in: '내일 오후 회의', title: '회의', times: ['11-14 15:00'], warn: 'period-default' },
    { in: '내일 저녁 식사', title: '저녁 식사', times: ['11-14 19:00'], warn: 'period-default' },
    { in: '내일 아침에 운동', title: '운동', times: ['11-14 08:00'], warn: 'period-default' },
    { in: '매일 아침 운동', title: '아침 운동', times: ['11-14 08:00'], daily: true },
    { in: '매일 밤 샤워', title: '밤 샤워', times: ['11-13 21:00'], daily: true },
    { in: '저녁 식사 준비', title: '저녁 식사 준비', times: ['11-13 15:00'] },

    /* ---- several events in one sentence ---- */
    { in: '월요일 9시 회의 그리고 화요일 10시 발표', multi: [['회의', '11-16 09:00'], ['발표', '11-17 10:00']] },
    { in: '내일 10시 회의, 모레 3시 발표', multi: [['회의', '11-14 10:00'], ['발표', '11-15 15:00']] },
    { in: '내일 오전 10시에 회의하고 오후 3시에 발표', multi: [['회의', '11-14 10:00'], ['발표', '11-14 15:00']] },
    { in: '내일 오전 10시 회의; 오후 3시 발표', multi: [['회의', '11-14 10:00'], ['발표', '11-14 15:00']] },
    { in: '매일 오전 8시 운동 그리고 밤 10시 일기', multi: [['일기', '11-13 22:00', true], ['운동', '11-14 08:00', true]] },
    { in: '회의 2시간 뒤 어제 2027-01-03', title: '회의', times: ['11-13 16:00'], warn: 'date-ignored' },
    { in: '내일 10시, 11시 회의', title: '회의', times: ['11-14 10:00', '11-14 11:00'] },
    { in: '오전 9시 30분 전화하기', title: '전화하기', times: ['11-14 09:30'] },

    /* ---- colloquial spellings & glued typing (v1.3) ---- */
    { in: '낼 오후 3시 회의', title: '회의', times: ['11-14 15:00'] },
    { in: '낼모레 10시 병원', title: '병원', times: ['11-15 10:00'] },
    { in: '담주 월욜 9시 미팅', title: '미팅', times: ['11-16 09:00'] },
    { in: '담달 5일 정산', title: '정산', times: ['12-05 09:00'] },
    { in: '다담주 금욜 회의', title: '회의', times: ['11-27 09:00'] },
    { in: '내일오후3시회의', title: '회의', times: ['11-14 15:00'] },
    { in: '다음주월요일오전9시 회의', title: '회의', times: ['11-16 09:00'] },
    { in: '오늘밤 11시 약', title: '약', times: ['11-13 23:00'] },
    { in: '매일밤 10시 일기', title: '일기', times: ['11-13 22:00'], daily: true },
    { in: '모래 오후 3시 회의', title: '회의', times: ['11-15 15:00'] },

    /* ---- Nth weekday / month edges (v1.3) ---- */
    { in: '이번달 말일 정산', title: '정산', times: ['11-30 09:00'] },
    { in: '월말 보고', title: '보고', times: ['11-30 09:00'] },
    { in: '11월 말일 결산', title: '결산', times: ['11-30 09:00'] },
    { in: '2월 말일 결산', title: '결산', times: ['2027-02-28 09:00'] },
    { in: '내년 2월 말일 결산', title: '결산', times: ['2027-02-28 09:00'] },
    { in: '월초 계획', title: '계획', times: ['12-01 09:00'], warn: 'rolled-to-next-month' },
    { in: '다음달 둘째 주 월요일 회의', title: '회의', times: ['12-14 09:00'] },
    { in: '11월 셋째 주 수요일 오후 2시 세미나', title: '세미나', times: ['11-18 14:00'] },
    { in: '이번달 마지막 금요일 회식', title: '회식', times: ['11-27 09:00'] },
    { in: '다다음달 마지막 월요일 점검', title: '점검', times: ['2027-01-25 09:00'] },
    { in: '둘째 주 월요일 회의', title: '회의', times: ['12-14 09:00'], warn: 'rolled-to-next-month' },
    { in: '내년 3월 첫째 주 월요일 입학식', title: '입학식', times: ['2027-03-01 09:00'] },
    { in: '다음달 다섯째 월요일 회의', clarify: 'invalid-date' },
    { in: '이번달 첫째 주 금요일 회의', clarify: 'past-date' },

    /* ---- user aliases (options.aliases) ---- */
    { in: '출근길 전화', title: '전화', times: ['11-14 08:30'], opts: { aliases: [{ from: '출근길', to: '오전 8시 30분' }] } },
    { in: '내일 점심시간 약속', title: '약속', times: ['11-14 12:00'], opts: { aliases: [{ from: '점심시간', to: '낮 12시' }] } },
    { in: '출근길 전화', title: '출근길 전화', times: ['11-13 15:00'] }
];
