# 청연 ERP PC 연동 실습

[3000번 PC 작업](http://localhost:3000/reports/ai-workspace?agentDemo=dev&pc=1)은 이 PC의 가상 DEV 전용이다. **원장 대조 후 전달**을 선택하고 요청한다. 저장, Excel 원장 대조, 가상 발송은 각각 검토한 뒤 승인한다. 브라우저의 일반 대화에서도 **PC에서 “외부지원” 파일 찾아줘**로 진입한다.

## 개발 환경

- Node 22, 루트와 Functions 의존성, 컴파일한 Functions가 필요하다. 저장소 루트에서 `node functions/node_modules/typescript/bin/tsc -p functions/tsconfig.json`으로 컴파일한다.
- [에이전트 검증 안내](../../docs/ai-agent-verification.md)의 로컬 가상 DEV 환경을 준비한다. 빈 전용 에뮬레이터의 Auth 9099, Firestore 8080, Storage 9199를 사용한다. `GCLOUD_PROJECT=cy-erp-staging-9c1e4`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`을 설정한다. 새 환경에서 `node scripts/seed-agent-lab.cjs`와 `node scripts/seed-agent-monthly-support-lab.cjs`를 순서대로 실행한다. 사용 중인 서버에 가상 데이터를 다시 넣지 않는다.
- 5001번에서 기존 로컬 실습 API를 시작할 때만 Node 옵션 `--require ./desktop/agent-pc/start.cjs`를 진입 파일 앞에 넣는다. 예를 들어 로컬 API 진입점이 `.firebase/api.cjs`인 PC에서는 `node --require ./desktop/agent-pc/start.cjs .firebase/api.cjs`로 실행한다. 연결 모듈을 제외해 재시작하면 PC 작업이 중지된다.
- 전체 실습 API가 없는 별도 체크아웃에서는 5001번이 비어 있을 때만 `node desktop/agent-pc/preview.cjs`를 사용한다. PC 작업과 접근 상태 확인만 제공한다. Gemini 분류에는 서버 전용 환경 변수 `GEMINI_API_KEY`와 선택 사항인 `GEMINI_MODEL`을 사용한다. 키를 브라우저 설정과 저장소에 남기지 않는다.
- 3000번 웹은 검증 Firebase 설정과 `REACT_APP_DEPLOYMENT_ENV=staging`, `REACT_APP_USE_EMULATORS=true`, `REACT_APP_AGENT_LAB=true`를 사용한다. 운영과 원격 호출은 거부한다. Git에 포함하지 않는 `artifacts/agent-pc-lab`은 한 개의 실습 API 프로세스만 관리한다.
- Windows Office 16 Excel과 PowerShell의 기본 실행 정책에서 읽기 전용 대조를 지원한다. 별도로 설치한 PowerShell 7은 서버를 실행할 때 `$env:CY_PC_PWSH = Join-Path $PSHOME 'pwsh.exe'`로 지정할 수 있다. Program Files 아래의 허용된 설치 위치만 사용한다. 고정 스크립트 실행이 허용되지 않는 경우 정책을 변경하지 않고 파일을 내려받아 사용한다.
- `node --test desktop/agent-pc/connector.test.cjs`는 임시 경로만 사용한다. OS 창과 서비스 호출을 대역으로 검증한다. 실제 Excel 대조는 설치된 PC에서 화면으로 별도 확인한다.

## 범위와 승인

- 외부지원 나간 곳의 이번 달, 지난달, 지지난달 가상 원장만 사용한다. 월·팀·현장과 출력 형식은 원문에서 검사한다. 이름은 따옴표로 표시한다. Gemini에 분류용 어휘만 보낸다. 회사 자료, 실명, 개인 문서와 계좌번호를 입력하지 않는다.
- 실습 폴더에서 이 모듈이 만든 파일만 검색·복사·이동·개명한다. 외부에서 추가한 파일은 자동 열람하지 않는다. 브라우저가 지원하면 직접 선택한 폴더의 첫 500개 항목 중 하위 폴더와 엑셀·PDF의 이름만 로컬에서 검색한다. 사본은 직접 선택한 새 경로에 저장하고 다시 대조한다.
- Excel 대조는 새 인스턴스에서 매크로·외부 링크 업데이트를 끈 채 전체와 각 현장 시트의 행 수, 공수, 노무비, 경비, 총액을 확인하고 닫는다. 앱 열기는 Excel 읽기 전용, Edge PDF, 탐색기, Aside의 고정 로컬 ERP 주소만 지원한다. Aside CLI는 `repl --host local`과 고정된 화면 열기 코드만 사용하고 가상 DEV의 PC 연결 표시를 확인한다. 이외 앱은 실행 요청까지만 표시한다. 임의 스크립트, 다른 탭 접근, 무인 키 입력은 허용하지 않는다.
- 승인 요청은 3분 동안 한 번 사용한다. 권한, 원장 버전과 파일 내용이 달라지면 중단한다. 응답이 끊기면 같은 승인 번호의 결과만 확인한다. 화면을 떠나면 미승인 검토를 닫는다. 원본 파일을 외부에서 수정하거나 삭제하면 실습 목록에서 자동으로 복구하지 않는다.

## 전달과 별도 운영자 도구

웹의 **승인하고 가상 발송**은 `.outbox`에 가상 이메일과 카카오톡 요약을 저장한다. 이메일은 `office@cy.example.test`로 작성한 MIME 파일에 문서 1~2개가 들어간다. 카카오톡은 나에게 보내는 요약과 고정 ERP 링크이며 파일이나 PC 경로가 들어가지 않는다. 실습 UI에서 실제 발송은 불가능하다.

별도 운영자용 `operator.cjs`는 실습 서버에 등록하지 않는다. 실습 수신함의 전체 확인 번호를 인자로 사용한다. `--preview`는 3분 이내의 승인 기록과 실제 대상, 본문, 첨부를 대조한다. `--live`는 별도의 실제 발송 요청이 있을 때만 운영자가 직접 터미널에서 사용한다. 수신자 재확인과 확인 번호를 포함한 문구 입력이 필요하다. 접수 여부가 불명확하면 자동으로 재시도하지 않는다.

- [카카오톡 나에게 보내기](https://developers.kakao.com/docs/ko/kakaotalk-message/rest-api)는 등록된 서비스 도메인, 동의 및 `CY_PC_KAKAO_ACCESS_TOKEN`이 필요하다.
- [Gmail 메시지 전송](https://developers.google.com/workspace/gmail/api/guides/sending)은 `CY_PC_EMAIL_TO`와 `CY_PC_GMAIL_ACCESS_TOKEN`이 필요하다.

실제 OAuth 인증과 수신 확인은 별도 검증 대상이다. 토큰은 ERP·모델·파일·명령행 인자에 전달하지 않는다.
