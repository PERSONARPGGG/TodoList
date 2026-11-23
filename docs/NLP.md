# 자연어 일정 입력 엔진 (규칙 기반, 오프라인)

외부 AI/네트워크 없이 한국어(+영어) 문장을 일정 데이터로 바꾼다. 진입점은 `js/core/parser.js`의
`parseSchedule(text, now)` (`parseQuickInput`은 같은 함수의 호환 이름).

## 파이프라인

```
normalizeText → extract(facts) → resolve(calendar) → validate → 구조화 결과
 (전처리)        (추출)            (날짜 확정)         (검증)
```

| 모듈 | 책임 |
|---|---|
| `core/nlp/numerals.js` | 고유어/한자어 수사 → 숫자 (시간 단위 앞에서만: "세 시간"→3시간, "세 번"은 그대로) |
| `core/nlp/lexicon.js` | 어휘 표(요일·상대일·시간대·반복어·제외어)와 `NLP_RULES_VERSION` |
| `core/nlp/extract.js` | 문장에서 날짜/시각/반복/제외 표현을 뽑고 원문 조각(`source_text`)을 보존 |
| `core/nlp/resolve.js` | `now` 기준으로 실제 일시 확정, 모호하면 되묻기 사유 반환 |
| `core/parser.js` | 위 단계를 조립, 제목 정리, 결과 스키마 생성, `resolveClarification` |

새 표현 추가 순서: ① `lexicon.js`/`extract.js`에 규칙 추가 → ② `tests/fixtures/nlp-corpus.js`에 문장 추가 →
③ 동작이 바뀌면 `NLP_RULES_VERSION` 올리고 CHANGELOG 기록. 코퍼스 행은 파서에 맞춰 고치지 않는다.

## 결과 스키마 (v1.0)

```jsonc
{
  "schema_version": "1.0", "rules_version": "1.2.0",
  "original_text": "", "normalized_text": "",
  "title": "알람",
  "time": "ISO|null",            // 첫 일정 (호환 필드)
  "occurrences": ["ISO", ...],   // 문장 하나가 만드는 모든 일정 (내일과 모레 → 2개)
  "isDaily": false,              // 반복 여부 (호환 필드)
  "repeat": { "type": "none|daily|weekly", "days": [1,5]|null, "at": "09:00"|null, "excluded_days": [] },
  "repeatDays": [1,5],           // 반복일 때만. null/없음 = 매일
  "entities": [{ "type": "DATE|TIME|DURATION|FREQUENCY|EXCLUDE_*", "value": {}, "source_text": "내일", "confidence": 1 }],
  "validation": { "is_valid": true, "requires_confirmation": false, "errors": [], "warnings": [] },
  // 되묻기가 필요할 때만:
  "needsClarification": true, "clarificationReason": "invalid-date|invalid-time|past-date|incomplete-date|invalid-repeat"
}
```

## 시각 해석 정책 (AM/PM 없는 "N시")

| 상황 | 규칙 |
|---|---|
| 오늘, 일회성 | 두 해석 중 가장 가까운 미래. 단 저녁 해석은 9시까지만("10시"는 내일 오전) |
| 다른 날짜 | 1–6시 오후, 7–11시 오전, 12시 정오 ("내일 3시"=15:00) |
| 반복(루틴) | 매번 위 '그럴듯한' 해석 ("매일 8시"=08:00, 오늘 저녁 20:00 아님) |
| 항상 | `validation.warnings`에 `ambiguous-meridiem` 기록 |

## 모호함 정책 (추측하지 않는 것 / 추측하는 것)

- **되묻는다**: 존재하지 않는 날짜·시각(2월 30일, 99시), 이미 지난 명시 시각(오늘 오전 9시, 어제), 요일/날짜 없는 "다음주"·"다음달"·"매주", 반복 요일이 전부 제외된 경우.
- **추측하되 `warnings`에 남긴다**: AM/PM 없는 "3시"(가장 가까운 미래로 해석, `ambiguous-meridiem`), "다음 금요일"(`ambiguous-next-weekday`), "이번 주말"→토요일(`weekend-assumed-saturday`), 종료 시각 무시(`range-end-ignored`), 미지원 반복(`unsupported-repeat`).

## 명세서 대비 현황

| 명세 항목 | 상태 |
|---|---|
| 전처리, 한글 숫자, 시간/날짜/지속시간 | 구현 (시간대 새벽·아침·낮·저녁·밤, 정오/자정, 24h, am/pm, ISO/년월일/M/D/일) |
| 상대 표현 | 구현 (30분 뒤, 세 시간 뒤, 한 시간 반 뒤, 이틀/3일/2주/한 달 뒤, 글피, in 3 days) |
| 복수 날짜·시각 | 구현 → `occurrences` (최대 62개), 앱은 일정 N개로 등록 |
| 반복 | 구현: 매일, 매주+요일 목록, 평일/주말, 제외("토·일 제외", "오늘은 말고"), "내일부터". 앱 모델에 `repeatDays` 추가, ICS `BYDAY` 지원 |
| 시간 범위 + 간격 | 구현 ("오후 3시부터 5시까지 30분 간격" → 일정 여러 개) |
| 검증 | 구현 (달력 검증, 윤년, 시각 범위, 과거 시점) |
| 취소·금지 명령(`회의 취소해줘`, `울리지 마`) | `intent: CANCEL_TASK`로 분류해 일정 등록을 막고 안내 (실제 취소 실행은 보류) |
| 한 문장 여러 일정 | 구현: `그리고`·`;`·`,`·`…하고`로 분리하되 양쪽에 각자 시각이 있을 때만, 날짜/반복은 앞 절에서 상속 → `items[]` |
| 인텐트(알람/타이머/진동/메시지), 순차·조건·병렬 관계, 상태 머신, 횟수·지속시간 실행 | **보류** — 앱에 실행 엔진(진동·메시지·타이머)이 없어 결과를 쓸 곳이 없음. 실행 엔진이 생기면 `extract.js`에 인텐트/관계 단계를 추가하고 `steps[]`/`relationships[]`를 스키마에 더한다 (기존 필드는 그대로 호환) |
| 매월/매년/격일/"N분마다" 반복 | **보류** — 일정 모델이 하루/요일 반복만 저장. 현재는 1회 일정 + 경고로 처리 |
| 날짜 범위("내일부터 모레까지"), 정규식으로 불가능한 문맥 의존 표현 | 보류 — 필요 시 규칙 추가 또는 되묻기로 처리 |
| 규칙 JSON 파일 분리 | 대신 `lexicon.js`(JS 모듈)로 관리 — SW 프리캐시·아키텍처 가드와 호환 |
