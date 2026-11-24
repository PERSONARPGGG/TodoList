# 자연어 일정 입력 엔진 (규칙 기반, 오프라인)

외부 AI/네트워크 없이 한국어(+영어) 문장을 일정 데이터로 바꾼다. 진입점은 `js/core/parser.js`의
`parseSchedule(text, now, options)` (`parseQuickInput`은 같은 함수의 호환 이름).

## 1. 버그가 나면 — 코드를 뒤지지 말고 먼저 이걸 실행

```powershell
npm.cmd run nlp -- "내일 3시에 회의"
npm.cmd run nlp -- "매주 월수금 7시 수영" --now 2026-11-13T14:00:00+09:00
npm.cmd run nlp -- "출근길 전화" --alias 출근길=오전8시30분
```

출력 예:

```
  ✓ relative-day-words — took "내일"  [left: "3시에 회의"]
  ✓ clocks — took "3시에"; warn ambiguous-meridiem  [left: "회의"]
  resolve dates: 2026-11-14
  resolve occurrences: 2026-11-14 15:00
  warning ambiguous-meridiem [clocks] "3시에"
```

- **어느 단계가 문장을 바꿨나**: `normalize/<step>: before → after`
- **어느 규칙이 어떤 낱말을 가져갔나**, 가져간 뒤 **남은 텍스트**(= 제목이 될 부분): `[left: …]`
- **왜 그 날짜가 됐나 / 왜 되물었나**: `resolve …`, `ASK <reason> — <정확한 원인>`
- 모든 entity·warning·error에 만든 **규칙 id**(`rule`)가 찍힌다 → 열 파일은 `rules/<id>.js` 하나.
- 코드에서는 `parseSchedule(text, now, { trace: true }).trace` 또는 `explainParse(text, now)`.
- 회귀 코퍼스 테스트가 실패하면 **assertion 메시지에 같은 추적이 자동으로 붙는다.**
- 규칙 단위 테스트는 `tests/nlp-rules.test.js` — 어느 규칙이 틀렸는지 이름으로 나온다.
- 규칙이 예외를 던져도 **그 규칙만 격리**된다: 결과에 `rule-crashed`(+규칙 id, 메시지)가 남고 나머지 규칙은 계속 동작한다(`is_valid:false`, 확인 요청, confidence ≤ 0.3).

## 2. 구조 (한 파일 = 한 책임)

```
parseSchedule
  normalize.js ─ 단계: unicode · punctuation · aliases · colloquial · spacing · numerals · final
  intent.js    ─ SET_SCHEDULE | CANCEL_TASK
  clauses.js   ─ 한 문장 → 여러 일정 (양쪽에 각자 시각이 있을 때만 분리)
  pipeline.js  ─ rules/ 를 순서대로 실행 (격리 + 추적) → resolve/
  rules/*.js   ─ 추출 규칙, 파일 하나에 규칙 하나, 등록은 rules/index.js 한 곳
  resolve/     ─ calendar.js(날짜 계산) · clock.js(AM/PM 추측 정책) · index.js(분기·되묻기 판단)
  result.js    ─ 공개 결과 객체;  confidence.js ─ 확신도;  title.js ─ 제목 정리
  explain.js   ─ 추적 → 사람이 읽는 보고서
  lexicon.js   ─ 어휘 표(요일·상대일·구어체·서수…) + NLP_RULES_VERSION   (로직 없음, 데이터만)
  numerals.js  ─ 한글 수사;  patterns.js ─ 공용 정규식 부품;  facts.js ─ 규칙이 쌓는 사실 + 출처 도장
```

등록된 규칙(실행 순서 = 의미 있음, 구체적인 형태가 일반 형태보다 먼저):
`exclusions → repeat → relative → year → span → absolute-date → nth-weekday → month-edge → weekdays → relative-day-words → vague-calendar → clocks → period-only`

## 3. 확장하는 방법 (기존 코드를 건드리지 않는 순서)

| 하고 싶은 것 | 하는 일 |
|---|---|
| 새 표현(동의어·요일 별명 등) | `lexicon.js` 표에 한 줄 (+ 구어체 철자면 `COLLOQUIAL`) → 코퍼스 행 추가 |
| 새 규칙 | `rules/<id>.js` 생성 (`{ id, since, description, run(sc, facts), when? }`) → `rules/index.js`에 import + `RULES`의 알맞은 위치에 한 줄 → 코퍼스 행. **등록을 빼먹으면 `nlp-rules.test.js`가 실패**한다 |
| 새 날짜 종류 | 규칙은 `facts`에 사실만 기록(`calendarRefs`/`absDates` 등) → 계산은 `resolve/calendar.js` |
| AM/PM·기본 시각 같은 추측 정책 변경 | `resolve/clock.js` 한 곳 |
| 새 인텐트(타이머, 메시지 …) | `intent.js`에 추가, 일정 규칙은 건드리지 않음. 실행 단계는 `steps[]`/`relationships[]`로 스키마에 **필드를 더하기만** (기존 필드 호환) |
| 사용자 단축어 | 코드 변경 없이 설정 `aliases` (아래 4절) |
| 동작이 바뀌는 수정 | `NLP_RULES_VERSION` 올리고 CHANGELOG 기록. 새 파일은 `sw.js` ASSETS에도 (아키텍처 테스트가 확인) |

규칙끼리는 서로 import 하지 않는다 (`facts`·`patterns`·`lexicon`만 공유) — 한 규칙을 고쳐도 다른 규칙이 깨지지 않는다.

## 4. 사용자 별칭 (오프라인 개인화)

```js
store.saveAliases([{ from: '출근길', to: '오전 8시 30분' }, { from: '점심시간', to: '낮 12시' }]);
store.parseQuickInput('출근길 전화');   // → 08:30, 제목 "전화"
```
설정에 저장되어 백업/복원에 포함된다. 입력은 신뢰하지 않는다(문자열만, 길이 ≤ 40, 최대 50개, 긴 것 먼저). 아직 설정 화면 UI는 없다.

## 5. 결과 스키마 (v1.1, v1.0의 필드는 그대로 + 추가만)

```jsonc
{
  "schema_version": "1.1", "rules_version": "1.3.0",
  "original_text": "", "normalized_text": "",
  "intent": "SET_SCHEDULE",
  "title": "알람",
  "time": "ISO|null",            // 첫 일정 (호환 필드)
  "occurrences": ["ISO", ...],   // 서로 다른 일정 시각 (내일과 모레 → 2개), 최대 62
  "items": [{ "title", "time", "isDaily", "repeatDays" }],   // 한 문장에 여러 일정일 때만
  "isDaily": false,
  "repeat": { "type": "none|daily|weekly", "days": [1,5]|null, "at": "09:00"|null, "excluded_days": [] },
  "repeatDays": [1,5],           // 반복일 때만. null/없음 = 매일
  "entities": [{ "type": "DATE|TIME|DURATION|FREQUENCY|EXCLUDE_*", "value": {}, "source_text": "내일", "confidence": 1, "rule": "relative-day-words" }],
  "confidence": 0.9, "confidence_reasons": ["ambiguous-meridiem"],
  "validation": { "is_valid": true, "requires_confirmation": false, "errors": [], "warnings": [] },
  // 되묻기가 필요할 때만:
  "needsClarification": true, "clarificationReason": "invalid-date|invalid-time|past-date|incomplete-date|invalid-repeat|internal-error",
  "clarificationDetail": "2026-11-13 09:00 is not after now (2026-11-13 14:00)",
  // { trace: true } 일 때만: "trace": { "normalize": [], "rules": [], "resolve": [] }
}
```

`confidence`: 1 = 전부 말한 대로, 추측마다 감점(오전/오후 생략 -0.1, 시간대만 말함 -0.1, 미지원 반복 -0.15 …), 되물어야 하면 0, 시간 정보가 전혀 없으면 0.4, 규칙이 터졌으면 ≤ 0.3.

## 6. 지원 표현

- **시각**: 오전/오후/새벽/아침/낮/점심/저녁/밤 + N시 [M분|반], N시 M분 전, 24시간제, 15:30, 3pm, 정오/자정, 오후 3시부터 5시까지 30분 간격
- **수사**: 세 시간, 삼십 분, 한 시간 반, 이틀/사흘/일주일/한 달 뒤
- **날짜**: 오늘/내일/모레/글피/어제, 2027-01-03, 2027년 1월 3일, 11월 25일, 12/25, 25일, 다음달 5일, 내년/올해
- **요일**: 월요일, 월·화·수, 월수금(반복과 함께), 월~금, 금요일부터 월요일까지, 이번/다음/다다음주, 이번 주말
- **달 기준**: 둘째 주 월요일, 다음달 첫째 금요일, 이번달 마지막 금요일, 말일/월말/월초
- **반복**: 매일, 매주+요일, 평일/주말, every monday, 제외(토·일 제외, 오늘은 말고), 내일부터, N일간
- **구어체·붙여쓰기**: 낼, 낼모레, 담주, 담달, 월욜, 내일오후3시회의, 다음주월요일9시
- **한 문장 여러 일정**: `그리고`·`;`·`,`·`…하고` (양쪽에 각자 시각이 있을 때만), 날짜/반복은 앞 절에서 이어받음
- **취소/금지 명령**(`회의 취소해줘`, `울리지 마`): `intent: CANCEL_TASK`, 일정으로 등록하지 않고 안내

## 7. 정책

**AM/PM 없는 "N시"**

| 상황 | 규칙 |
|---|---|
| 오늘, 일회성 | 두 해석 중 가장 가까운 미래. 저녁 해석은 9시까지만("10시"는 내일 오전) |
| 다른 날짜 | 1–6시 오후, 7–11시 오전, 12시 정오 ("내일 3시"=15:00) |
| 반복(루틴) | 매번 위의 '그럴듯한' 해석 ("매일 8시"=08:00) |

**되묻는다**: 존재하지 않는 날짜·시각(2월 30일, 99시, 다섯째 월요일이 없는 달), 이미 지난 명시 시각, 요일/날짜 없는 "다음주"·"다음달"·"내년"·"매주", 반복 요일이 전부 제외된 경우.
**추측하되 `warnings`에 남긴다**: `ambiguous-meridiem`, `ambiguous-next-weekday`, `weekend-assumed-saturday`, `period-default`, `rolled-to-next-month`, `range-end-ignored`, `unsupported-repeat`, `date-ignored`.

## 8. 명세서 대비 보류 항목

| 항목 | 이유 / 확장 방법 |
|---|---|
| 알람·타이머·진동·메시지 인텐트, 순차·조건·병렬 관계, 상태 머신, 횟수·지속시간 실행 | 앱에 실행 엔진이 없어 결과를 쓸 곳이 없음 → `intent.js` + 새 규칙 + 스키마에 `steps[]`/`relationships[]` 추가 |
| 매월/매년/격일/"N분마다" 반복 | 일정 모델이 하루/요일 반복만 저장 → 1회 일정 + 경고 |
| 날짜 범위("내일부터 모레까지"), 정규식으로 불가능한 문맥 의존 표현 | 규칙 추가 또는 되묻기 |
| 취소 실제 실행, 별칭 설정 화면 | 인텐트/UI 추가 시 |
