# CHRONOS — 작업 가이드

자연어 일정 입력 · 카운트다운 · 반복 · 캘린더 · PWA 오프라인을 지원하는 클라이언트 전용 일정 앱.
Vanilla JS(ES modules) + Vite 7 + Tailwind 3(PostCSS) + Vitest 4/jsdom. 데이터는 localStorage에만 저장. 응답은 한국어로.

## 명령 (Windows ARM64 / PowerShell 기준)
- 반드시 `npm.cmd` 사용 (실행 정책). **Git Bash/Bash 도구에서 `npx vitest`를 돌리면 "failed to find the runner"로 실패** → PowerShell에서 실행할 것.
- `npm.cmd test` — 10개 파일 / 443개 테스트 (TZ=Asia/Seoul 고정)
- `npm.cmd run build` — dist 생성, `sw.js`의 ASSETS를 빌드 결과로 자동 치환
- `npm.cmd run check` — 테스트 + 빌드
- `npm.cmd run start` → http://127.0.0.1:5187/ (dev, strictPort). `dev`는 5173.
- 개발 서버를 띄웠다면 주소를 사용자에게 먼저 알려준다.

## 환경 제약
- Application Control이 네이티브 `.node` 바이너리를 차단한다. `package.json`의 `overrides`(rollup→@rollup/wasm-node, esbuild→esbuild-wasm)와 vitest ^4 / vite ^7을 유지할 것. vitest 5 / vite 8 금지.
- 새 npm 도구를 추가하면 WASM/순수 JS인지, 실제로 이 PC에서 도는지 먼저 확인.

## 구조 (규칙은 tests/architecture.test.js가 강제)
- `js/core/` 순수 로직(DOM 금지): parser(공개 facade) · recurrence · alerts · briefing, 자연어 엔진은 `core/nlp/` — `rules/`(규칙 1개=파일 1개, 등록은 `rules/index.js`) · `resolve/`(날짜 계산·AM/PM 정책) · `normalize`/`intent`/`clauses`/`result`/`pipeline` (구조·스키마·정책: `docs/NLP.md`)
- `js/data/` 저장소(DOM 금지): storage(localStorage 접근은 여기만) · tasks · links · profile · backup · ics
- `js/ui/` 화면별 1파일, 서로 import 금지. `js/ui.js`가 조정자, `js/store.js`가 UI가 쓰는 유일한 데이터 API
- 저장 키는 `js/config.js`에만, `window.*` 전역 금지, `$('id')`는 index.html에 존재해야 함
- i18n: `js/i18n/en.js` 기준, ko/ja는 동일 키 유지 (문자열 추가 시 3개 모두)
- `sw.js`는 모든 모듈을 프리캐시하고 캐시 이름이 `APP_VERSION`과 일치해야 함

## 변경 시 규칙
- 관련 모듈과 회귀 테스트를 함께 수정, 변경 이유를 `CHANGELOG.md`(Unreleased)에 기록
- 버전 변경 시 `package.json`, `js/config.js`, `index.html`, `sw.js`, `README.md`, `CHANGELOG.md` 동시 확인
- 사용자 입력/가져온 문자열은 반드시 escapeHTML, 링크는 http(s)만 (`js/utils.js`)
- push/삭제 등 외부 영향 작업은 확인 후 진행. `main` push 시 GitHub Pages 자동 배포(`.github/workflows/deploy.yml`)

## 자연어 파서 작업 규칙
- **버그가 나면 코드를 읽기 전에** `npm.cmd run nlp -- "문장" [--now ISO]` 를 실행: 어느 규칙이 무엇을 가져갔는지·남은 텍스트·resolve 판단·경고/에러의 규칙 id가 나온다 → 열 파일은 `rules/<id>.js` 하나. 코퍼스 테스트 실패 메시지에도 같은 추적이 붙는다.
- 새 규칙 = `rules/<id>.js` + `rules/index.js` 한 줄(등록 누락은 `tests/nlp-rules.test.js`가 잡는다). 규칙끼리 import 금지, 날짜 계산은 `resolve/`, 추측 정책은 `resolve/clock.js`, 어휘는 `lexicon.js`.
- 규칙 단위 테스트는 `tests/nlp-rules.test.js`, 임의 입력 불변식은 `tests/nlp-property.test.js` (`NLP_FUZZ_N`/`NLP_FUZZ_SEED`로 확대).
- 새 표현은 `tests/fixtures/nlp-corpus.js`에 문장부터 추가(기준 시각 2026-11-13 금 14:00 KST). 코퍼스를 파서에 맞춰 고치지 않는다.
- 모호하면 추측하지 말고 되묻기(`clarificationReason` + i18n `quickClarification_*`), 추측했다면 `validation.warnings`에 남긴다.
- 파서 동작을 바꾸면 `NLP_RULES_VERSION`과 CHANGELOG를 갱신. 새 core 모듈은 `sw.js` ASSETS에도 등록(아키텍처 테스트가 확인).

## 에이전트
- `.claude/agents/qa-guardian.md` — 테스트/버그 리포트 전담(소스 수정 안 함). 다른 에이전트(persona-stylist 등)는 README에만 언급되며 파일은 없음.

## 알려진 사항
- `icon-192.png` / `icon-512.png`는 70바이트 플레이스홀더, manifest는 `icon.svg`만 사용 중 (설치 아이콘 품질 개선 여지)
- 샘플 일정은 개발 모드에서만 생성
