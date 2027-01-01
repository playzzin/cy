# AI 업무 도우미 검증 안내

[대화형 업무 처리 기획](ai-agent-chat-plan.md)의 현재 구현을 가상 자료로 확인한다. 업무별 조건과 승인 경계를 대조할 때 사용한다. 각 절의 초기화 및 테스트 명령은 지정한 검증 프로젝트와 독립 에뮬레이터에서만 실행한다. 같은 서버의 실습 자료가 바뀔 수 있으므로 초기 상태 회귀 검사는 빈 환경에서 수행한다.

공통 화면에서는 요청을 직접 입력하거나 **업무 선택**에서 필요한 작업을 연다. 원본이 필요한 업무에서는 가상 파일을 직접 첨부한다. **저장한 분석**은 열었을 때만 불러온다. 업무 추천은 권한이 있는 작업을 선택하며, 별도로 열기 전에는 입력이나 등록을 실행하지 않는다.

## 계정과 로컬 환경

- 서버는 Firebase Auth의 현재 활성 계정, users 문서의 active 상태와 기본 position 식별자, settings/menus_v12의 admin.positionConfig 를 대조한다. 이름이나 관리자 역할, 추가 직책, 미리보기 세션은 DEV 자격을 부여하지 않는다. 기존 팀 조회 범위와 시범 계정 제한은 계속 적용된다.
- 승인된 DEV 권한 관리자는 통합메뉴관리 → AI 직책 권한에서 이미 저장된 직책을 선택한다. 조회·출력·저장·예약·외부지원·사용량을 조합하고 사유를 적어 확인 후 적용한다. 정기 보고서는 분석 저장이 필요하다. 출력은 별도다.
- 변경은 server_settings/ai_workspace.agentPolicy 와 position_audits 하위 기록에 한 트랜잭션으로 반영된다. 오래된 화면에서는 최신 설정을 다시 받아야 한다. 재등록 시 이전 파일 권한이 복구되지 않는다. 변경은 다음 서버 요청부터 적용된다. 이미 내려받은 사본은 회수할 수 없다.
- 운영 전 실제 DEV 직책 ID와 정책 담당 UID를 별도로 확인해야 한다. 서버 관리자만 아래 형태의 agentPolicy 필드를 최초 한 번 추가한다. 다른 기존 필드와 runtime 값은 보존한다. 설정 누락, 런타임 중단, 중복 식별자는 접근을 차단한다. 예시는 로컬 전용이며 운영 등록용 계정이 아니다.

```json
{
  "agentPolicy": {
    "devPositionId": "dev",
    "managerUids": ["cy-agent-demo-dev"],
    "revision": 1,
    "grants": []
  }
}
```

### 개발 서버 준비

1. 별도 로컬 Firebase 에뮬레이터에서 프로젝트 cy-erp-staging-9c1e4, Auth 127.0.0.1 9099, Firestore 8080, Functions 5001, Storage 9199을 사용한다. Functions의 Gemini 설정은 서버에만 둔다. 브라우저 환경과 가상 DB에 키를 넣지 않는다.
2. Functions를 컴파일한 후 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 및 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099인 셸에서 **node scripts/seed-agent-lab.cjs**를 실행한다. 가상 팀·현장·일보·확정 정산은 현재 한국 날짜 기준이다. 날짜가 바뀌어 예제를 갱신할 때는 전용의 비어 있는 에뮬레이터를 사용한다.
3. 검증 프로젝트의 웹 설정과 REACT_APP_DEPLOYMENT_ENV=staging, REACT_APP_USE_EMULATORS=true, REACT_APP_AGENT_LAB=true, REACT_APP_FIREBASE_API_KEY=localAgentTestKey 를 적용하고 **node scripts/react-scripts-start.js**를 실행한다. 브라우저용 가상 키는 인증 에뮬레이터에서만 사용한다.
4. [AI 업무 도우미](http://localhost:3000/reports/ai-workspace?agentDemo=dev) 로 접속한다. 같은 주소의 agentDemo=manager 또는 leader는 초기 차단 계정이다. 같은 브라우저의 다른 탭도 로그인 세션이 바뀔 수 있다.
5. [AI 직책 권한](http://localhost:3000/admin/menu-manager?agentDemo=dev&agent=positions) 에서 매니저에게 조회만 부여하고 파일 출력·저장·일정 변경을 거부하는지 확인한다. 전체 회수한 직후 직접 URL 접근도 확인한다.

가상 전달 일보는 3건, 4공수, 실인원 2명, 일보 산출액 880,000원이다. 외부지원간곳 초기 지원단가 230,000원에서 A현장 3공수, B현장 1공수로 두 시트의 노무비는 920,000원이다. 어제 확정 배정표의 B현장 한 곳은 미제출 후보다. 결측된 배정표는 미제출 0건으로 단정하지 않는다. 미제출은 전체 배정표 조회 가능 계정만 지원한다.

## 문서 판독·승인·보관

통합메뉴관리 → AI 직책 권한에서 경비입력, 작업자 등록, 가불 신청, 월별 청구메모, 미제출 안내문, 엑셀 사전 점검을 따로 지정한다. 별도 부여 전에는 DEV만 접근한다. 직접 등록은 활성 사무실 또는 관리자 직책과 기존 검토 권한까지 확인한다. 가불 신청과 월별 청구메모는 급여·재무 업무가 가능한 계정으로 제한한다. 팀장 신청의 타인 결재 절차는 유지한다.

개발 체험에는 로컬 Auth·Firestore·Storage 에뮬레이터와 서버용 Gemini 설정이 필요하다. 체험용 3000번 화면의 API 중계기는 aiAgentWorkHub와 aiAgentIntake를 연결한다. 실시간 판독에는 연습용 자료만 사용한다. 실제 영수증이나 신분증, 휴대폰 번호, 계좌는 사용하지 않는다.

1. [가상 DEV](http://localhost:3000/reports/ai-workspace?agentDemo=dev)에 **영수증으로 경비 입력해줘. 사용팀은 1팀, 청구팀은 2팀으로 해줘**를 보낸다. 가상 영수증을 불러온 뒤 미리보기와 동의란을 확인한다. 전송 전에 취소해도 경비가 없어야 한다.
2. 동의 후 **첨부파일 분석**을 누른다. 영수증의 사용일, 식대 13,500원과 현금 결제를 확인한다. 직접 고친 내역이 원래 판독값과 구별돼야 한다. 같은 날 같은 사용팀·금액의 경비가 이미 있으면 중복 후보 수와 확인 항목이 표시된다.
3. **신분증으로 작업자 등록해 줘. 소속팀은 1팀**을 보내고 가상 신분증을 선택해 동의 후 분석한다. 연습 서식에는 성명·주소·가상 연락처만 있다. 단가·급여 구분은 비어 있어야 한다. 일급제 185,000원으로 최종 확인을 열고, 다시 수정한 뒤 190,000원으로 검토한다. 이전 확인 체크는 풀려야 한다.
4. 두 업무 모두 **승인 후 등록** 전까지 원장에 자료가 없어야 한다. 승인 후 등록 번호와 원장 대조 결과를 확인한다. 대화에서 다시 열면 현재 권한으로 조회하고, 이후 원장을 바꾼 경우 일치한다고 표시하지 않는다. 신분증·통장 원본은 저장하지 않는다.
5. 자동 검사는 열려 있는 개발 자료를 건드리지 않는다. Firebase CLI와 Java가 있는 환경에서 다음 명령으로 독립 프로젝트 `demo-cy-agent-intake`의 Auth·Firestore·Storage 에뮬레이터를 실행한다. 같은 검증 포트를 사용하는 문서 검사는 순서대로 실행한다.

~~~powershell
node functions/node_modules/typescript/bin/tsc -p functions/tsconfig.json
node scripts/test-agent-intake-lab.cjs
~~~

스크립트는 모델을 호출하지 않고 가상 초안과 가상 증빙을 생성해 승인·취소·만료·권한 변경·동시 요청·중복 판정·영수증 조회를 점검한다. 업로드 직후 응답이 끊겨도 미등록 파일이 남지 않고, 두 번 동시에 승인해도 원장과 첨부가 한 건인지 확인한다. Gemini 판독은 브라우저에서 별도로 확인한다.

- JPG, PNG, WEBP, PDF 파일당 5MB, 합계 6MB까지 가능하다. 파일에서 읽은 값과 사용자의 수정값은 브라우저에서 검토한다. 판독은 1인 기준 분당 10장, 한국 날짜 하루 100장으로 제한한다.
- 서버의 미승인 초안은 문서 지문, 소유자, 시한, 버전, 확인 키와 대조용 해시만 보관한다. 30분이 지나면 승인이 거부된다. 만료와 저장소 삭제는 별개다. 운영 전 intake_drafts의 expiresAt에 TTL 적용 여부를 결정한다. 승인 후 중복 방지 기록은 별도다.
- 승인 전 등록 값, 사용자, 역할, 정책, 회사·팀·분류를 다시 확인한다. 일치하면 경비 원장 또는 작업자 DB에 한 번만 쓴다. 경비는 승인 시 증빙 원본을 보호 경로에 저장한다. 신분증·통장 파일은 작업자 DB, Storage, 대화에 저장하지 않는다. 업로드 전 주민번호를 가리고 외부 판독에 필요한 권한을 확인해야 한다.
- 운영 전 외부 AI 자료 처리 범위와 보관 정책, 기존 실자료의 중복 기준, 실제 직책과 등록 권한을 확인한다. 파일이 다르면 동일 거래도 새 영수증일 수 있으므로 사용자가 대조한다. 본 검증은 실제 개인정보나 운영 등록을 포함하지 않는다.

추후 배포 범위는 웹, aiAgentIntake, aiAgentOffice, aiAgentPermissions, teamExpenseRequests, teamWorkerRequests, teamAdvanceRequests 및 권한 코드를 가져오는 관련 Functions다. 운영 배포와 설정 변경은 별도다.

## 원장 조회와 자재 입출고

- 통합메뉴관리 → 직책 권한에서 별도 부여하기 전에는 DEV만 사용한다. 기본 조회와 개별 업무 권한, 활성 계정, 원본 접근 역할, 운영 설정을 서버가 확인한다. 직책 미리보기 계정은 차단한다. 원본 열기 링크는 해당 ERP 메뉴로 이동하며 선택 문서의 ID와 버전을 결과에서 대조한다.
- 미수금은 현재 남아 있는 원장 자료 중 기준일까지의 거래로 기존 화면의 계산·현장명 변경 이력 대조를 수행한다. 특정 시점의 수정 전 DB를 복원하지 않는다. 재연결·청구팀 변경·일정 수정·일보 수정·견적서 발행·검토 처리·신고·지급 기능은 없다.
- 사업자 ID 연결이 명시된 카드만 선택 가능하다. 기존 카드 원장에 사업자 연결이 없으면 연결 근거를 확보해야 한다. 취소와 원승인 연결이 불분명한 경우를 확인 대상으로 둔다. 급여 행에 사업자 ID가 없으면 현재 소속 팀을 근거로 표시하므로 과거 이관 건은 확인이 필요하다.
- 견적서의 이전 버전은 해당 문서의 versions 하위 저장본이 있을 때만 표시한다. 버전이 없으면 현재본을 ‘기준본 불러오기’로 열어둔 뒤 다른 탭에서 저장한 내용과 비교한다. 다른 업무로 전환하거나 새로고침하면 화면의 기준본이 사라진다.
- 자재 재고는 같은 현장·품목 ID의 입고와 출고로 집계한다. 검토는 서버의 material_checks에 10분 동안 유효한 확인 정보를 기록한다. 승인 시 역할·업무 권한·거래·재고를 재확인하고 입출고 원장과 감사 로그 및 material_jobs에 원자적으로 기록한다. 검토 만료는 유효기간을 뜻하며 자동 삭제를 보장하지 않는다. 운영 도입 전 기존 자재 ID와 사업자 연결, 보관 정책을 확인한다.

### 에뮬레이터에서 재현

가상 계정을 준비하고 Functions를 컴파일한다. 로컬 Callable 서버에는 aiAgentOperations도 등록한다. 아래 명령은 운영 프로젝트에 사용하지 않는다. 최초 생성 후 가상 자료를 재설정하지 않는다. 통합 테스트는 매회 신규 입고와 같은 수량의 출고를 남긴다.

~~~powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
node scripts/seed-agent-operations-lab.cjs
node scripts/test-agent-operations-lab.cjs
~~~

## 사전 점검과 예약

기본 허용 직책은 DEV다. 통합메뉴관리에서 기존 조회 권한과 함께 업무별로 명시적으로 추가한다. 예약은 분석 저장 권한이 함께 필요하다. 재무 권한, 실제 팀장 연결, 메시지 쓰기 조건 등 기존 업무의 제약도 유지한다. 팀원 승인 기능은 원래 활성화한 환경에서만 사용한다. 메뉴 미리보기에서는 실행할 수 없다.

인계할 때와 전용 화면이 열릴 때 서버에서 원본과 권한을 재조회한다. 문안과 검토 자료는 같은 탭 메모리에 최대 5분간 보관한다. URL에는 임의 식별자만 담는다. 새로고침하거나 다른 탭에서 열면 도우미에서 다시 점검한다. 작성 중인 문안은 그대로 보존한다.

### 개발과 검증

위 개발 환경에서 Functions를 컴파일한 뒤 진행한다. 로컬 인증·Firestore 에뮬레이터와 기존 가상 계정 3개가 필요하다. 초기화 스크립트는 검토용 표본을 한 번만 추가한다.

~~~powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
node scripts/seed-agent-reviews-lab.cjs
node scripts/test-agent-reviews-lab.cjs
~~~

가상 검사는 별도 예약을 생성하고 예정 시각을 모의해 중복 실행·중지를 확인한 다음 해당 예약만 삭제한다. 합성 실행 내역은 남는다. 예약 권한과 보관 기한 회귀 검사는 별도의 빈 demo 프로젝트와 인증·Firestore 에뮬레이터에서 scripts/test-ai-workspace-reports.mjs로 실행한다.

기존 서버의 aiWorkspaceReports와 정기 보고 정리 작업, aiAgentPermissions 및 웹 화면은 함께 검증한다. 새 함수 aiAgentReviews는 조회·문안 준비·재검증만 허용한다. 기존 예약 저장 요청은 새 확인 ID가 필요하므로 서버와 웹을 함께 갱신해야 한다. 기존 예약을 일괄 변경하지 않는다.

## 업무 선택·추천·보관

- DEV 직책에 기본 적용한다. 통합메뉴관리의 직책별 AI 설정에서 조회·분석과 ‘업무 선택·추천 및 내 작업함’을 허용한다. 기존 직책의 권한을 일괄 변경하지 않는다. 각 업무 권한과 ERP 원본 권한도 필요하다. 조건 보관은 분석 저장·재실행 권한이 필요하다.
- A17~A26에서만 조건을 한 종류당 한 건, 마지막 저장 시각부터 7일간 보관한다. 대상은 미수금, 숙소, 카드, 자재, 지원팀 배정, 출력일보, 견적서, 도면·계획서, 프리랜서 신고, 급여 원장이다. 자재 거래 ID는 재시도에 재사용한다. 일보 작업자 구성이 바뀌면 이전 행을 그대로 사용하지 않는다.
- 서버 전용 경로 `server_settings/ai_workspace/agent_work_hubs/{uid}` 아래에 본인용 업무 ID, 검증한 필드와 버전만 기록한다. 거래처 이름은 해시로 보관한다. 사진, 질문, 조회 결과, 확인 체크, 승인 토큰을 보관하지 않는다. 만료 조건은 즉시 열 수 없으며 다음 접근 시 정리한다. 직책과 사업자 등 접근 범위가 변경되면 이전 범위의 목록은 초기화한다. 두 창에서 동시에 같은 조건을 변경하면 먼저 저장한 버전만 유지한다.
- 추천과 승인 절차는 독립적이다. 초안 자동 저장, 외부 발송, 송금, 세금계산서 발행, 일괄 승인 기능은 추가하지 않는다.

### 재현과 점검

기존 가상 환경에 Functions의 `aiAgentWorkHub`를 포함해 실행한다. 로컬 검증 계정 전환은 개발 빌드와 에뮬레이터 설정이 함께 있을 때만 동작한다.

- Functions 타입 검사 후 `node --test functions/lib/aiWorkspace/workHub.test.js`로 카탈로그, 권한, 조건과 고정 모델 응답을 점검한다.
- 빈 프로젝트 `demo-cy-agent-work-hub`에서 Auth와 Firestore 에뮬레이터를 사용해 `firebase emulators:exec --only auth,firestore --project demo-cy-agent-work-hub "node scripts/test-agent-work-hub.cjs"`를 실행한다. 사용 중인 검증 서버와 포트가 겹치면 별도 에뮬레이터 설정을 지정한다. 이 검사는 계정 격리와 권한 회수, 10종 조건의 복구, 동시 변경과 삭제, 만료 및 비상 중지를 다룬다.
- React 테스트 `src/features/ai-workspace/WorkHubPage.test.tsx`에서 권한 회수, 추천, 조건 복구, 단축키와 연속 조회를 확인한다.

## 영수증 묶음 신청

- 기본 허용 직책은 DEV다. 통합메뉴관리의 직책별 AI 권한에서 조회·분석과 ‘영수증 묶음 신청’을 부여한다. 서버의 업무 추천 사용에는 ‘업무 선택·추천 및 내 작업함’도 필요하다. 각 단계에서 서비스 상태, 직책, 기존 팀 경비 신청 자격과 연결된 활성 소속을 재확인한다.
- JPG, PNG, WebP, PDF 1~10개, 개당 최대 5MB다. 하나의 거래를 확인할 수 있는 원화 증빙이 필요하다. 사용일·금액 불명, 여러 거래, 혼합 결제, 취소, 외화는 접수 대상에서 제외한다. 한 거래에는 원래 판독한 날짜와 금액이 같은 서로 다른 증빙을 최대 5장까지 묶는다.
- 소속은 연결된 현 소속팀과 작업자 입·퇴사일, 팀의 시작·종료일이 있는 범위에서 확인한다. 과거 전보 이력을 추정하지 않는다. 사용일 당시의 소속이 현재와 다르면 원장 담당자와 확인한다.
- 기존 신청과 전표의 사용일·금액, 카드의 사용일 기준 배정·청구 이력과 월 청구 금액을 대조한다. 금액 일치는 확인 후보로 보여준다. 별도 거래인 근거나 판독한 날짜·금액 수정 근거를 적으면 메모에 남긴다. 동일한 원본의 중복 접수는 사유를 적어도 차단한다.
- 검토는 판독 후 30분간 유효하다. 새로고침하면 미접수 자료를 다시 올려야 한다. 원장이나 팀이 변경되면 검토 해제 후 다시 대조한다. 응답이 끊긴 경우 접수 내역을 먼저 확인하고 같은 화면에서 미완료 건만 다시 신청한다. 같은 사용자·검토 번호에 연결된 신청 번호를 재사용한다.
- 첨부는 사용자 확인 후 팀 경비 저장소에 올린다. 최종 접수 시 권한, 증빙 지문, 원장 대조 결과와 접수 이력을 한 트랜잭션에서 확인한다. 반려한 신청이 보유한 증빙 잠금만 해제한다. 사무실 직접 등록과 승인 권한을 추가로 부여하지 않는다.
- 검토 문서에는 원본 사진과 판독 전문을 저장하지 않는다. 만료 판단과 실제 삭제는 별개다. 운영 전 서버 설정 하위 receipt_batch_proofs, receipt_batch_reviews의 expiresAt 보존 정책과 기존 팀 경비 미완료 첨부 정리를 확인한다.

### 로컬 재검증

- 가상 환경에 연습용 DEV 소속팀이 필요하다. 웹과 Functions를 같은 커밋으로 실행하고 aiAgentReceiptBatch, aiAgentWorkHub, teamExpenseRequests 및 Storage 에뮬레이터 연결을 확인한다.
- Functions 빌드 후 저장소 루트에서 `node scripts/test-agent-receipt-batch.cjs`를 실행한다. Firebase CLI와 Java가 필요하다. CLI를 별도 경로로 관리할 때는 FIREBASE_CLI_JS에 firebase.js의 절대 경로를 지정한다.
- 이 실행기는 전용 demo-cy-agent-receipts 프로젝트와 별도 포트, 별도 임시 폴더를 사용한다. Storage는 포트만 분리하면 다른 인스턴스의 임시 파일에 영향을 줄 수 있으므로 실행기를 통해 검증한다. 자동 검사는 합성 파일과 고정 판독 결과를 사용한다.
- 웹 테스트는 ReceiptBatch.test.tsx에서 선택, 사유, 해제, 부분 재시도와 권한 차단을 다룬다. 실제 Gemini 판독은 업무 선택의 영수증 묶음 신청에서 별도로 확인한다.

## 작업자 신청과 검토

- 팀 신청 직책 권한은 DEV 기본이다. 통합메뉴관리에서 조회·분석과 ‘팀 작업자 등록 신청 (가상 서류 연습)’을 추가로 허용할 수 있다. 업무 추천에는 ‘업무 선택·추천 및 내 작업함’ 권한이 필요하다. 기존 소속팀과 사무실 승인자 권한은 별도로 판정한다.
- 클라이언트는 연습 종류와 팀만 선택한다. 임의 파일·문서 URL·개인정보 필드는 서버에서 거절한다. 전용 서버가 만든 연습 양식만 종류별 Gemini 판독에 보낸다. 서류 원문을 대화나 작업함에 남기지 않는다. 30분의 검토 기한과 서버 문서의 실제 삭제는 별개다.
- 로컬 에뮬레이터에서만 동작한다. 기존 검증 환경은 연습용 DEV 소속과 청연이엔지 회사 정보가 필요하다. 기존 웹과 동일한 버전에서 aiAgentWorkerRequest, aiAgentWorkHub, teamWorkerRequests를 사용한다. Auth, Firestore, Storage가 모두 로컬이어야 한다.
- Functions 빌드 후 저장소 루트에서 `node scripts/test-agent-worker-request.cjs`를 실행한다. Firebase CLI와 Java가 필요하며 별도 설치한 CLI는 FIREBASE_CLI_JS에 firebase.js 경로를 지정한다. 독립된 임시 디렉터리와 전용 프로젝트 demo-cy-agent-workers를 사용한다. 영수증 검사와 같은 검증 포트를 사용하므로 두 스크립트를 순서대로 실행한다.
- 통합 검사는 고정 판독과 실제 서비스의 접수·결재 절차를 사용한다. 화면 검사는 WorkerApplication.test.tsx에서 재현한다. 실제 Gemini 판독은 위 연습 화면에서 별도로 확인한다.
- 실물 신분증 처리 및 여러 사업자 신청은 이번 범위에서 비활성 상태로 유지한다. 실제 자료를 사용하기 전에 개인정보 처리 범위와 보관·삭제 기준, 회사별 권한과 저장소를 별도로 검증해야 한다.

## 미제출 일보 점검

- 한국 시간으로 실행일의 전날을 확인한다. 평일은 월요일부터 금요일이며 공휴일 달력은 별도로 적용하지 않는다. 월말은 해당 월의 마지막 달력일에 실행한다. 변경 시에는 직전 대조 상태에서 차이가 있는 경우에만 결과를 남긴다.
- 확정된 배정표에서 같은 팀과 현장의 중복, 휴무·취소·삭제, 식별 불가 현장을 제외한다. 일보의 담당 팀을 우선하고 없으면 작성 팀을 사용한다. 확정 배정표가 없거나 비교가 불가능하면 확인 필요로 표시한다. 전주 근거가 없으면 차이를 추정하지 않는다.
- 권한, 계정, 사업자, 사용 가능한 팀과 정책 버전을 서버에서 대조한다. DEV 기본 허용과 기존 전체 일보 조회 자격이 필요하다. 통합메뉴관리에서 다른 직책을 추가해도 기존 업무 권한을 넘을 수 없다. 필요한 기능은 read, notice, save, schedule, dailyRoutine이다.
- 조건 파싱과 원장 비교는 서버 규칙으로 한다. Gemini로 문구를 다듬을 때만 고정된 끝인사 요청을 보낸다. 팀명·현장명·날짜는 서버에서 결합한다. 요청이 실패해도 원래 초안이 남는다.
- 미리보기는 최장 10분간 유효하다. 확인 시 자료 및 예약 버전을 다시 검사한다. 동일 결과는 재사용하고 같은 팀과 주기의 예약은 하나로 제한한다. 예약은 중지한 항목을 포함해 12개, 결과는 30일 이내 최신 30개까지 표시한다. 실행에 필요한 자격이 사라지면 예약을 중지한다.

### 개발 검증

기존 가상 실습 환경과 Functions 빌드가 필요하다. 3000번 앱은 REACT_APP_AGENT_LAB=true와 로컬 Auth·Firestore·Functions를 사용한다. aiAgentRoutines는 cy-erp-staging-9c1e4 또는 demo-cy-agent-routines에서 Auth와 Firestore가 모두 127.0.0.1 에뮬레이터일 때만 허용한다. 실습용 API가 aiAgentRoutines를 등록하고 매분 sweepWorkspaceReports를 호출해야 한다. FUNCTIONS_EMULATOR=true일 때 내부에서 sweepDailyRoutines를 호출한다. 운영 스케줄러는 변경하지 않는다.

- 기존 실습 서버에 지난주 자료가 없다면 해당 로컬 프로젝트 및 에뮬레이터 환경변수가 설정된 터미널에서 `node scripts/seed-agent-routines-lab.cjs`를 실행한다. 가상 DEV 계정과 팀·현장 이름이 일치하고 대상일 자료가 없는 경우에만 추가한다.
- Functions 빌드 후 `node scripts/test-agent-routines.cjs`로 별도 데모 프로젝트에서 검증한다. Java와 Firebase CLI가 필요하다. 필요시 FIREBASE_CLI_JS로 로컬 CLI 진입점을 지정한다. 테스트 실행기는 별도 임시 디렉터리를 사용한다.
- 동시 저장과 실행, 만료 및 변경된 자료, 권한 회수와 다른 소유자 차단, 중지와 삭제, 원장 불변, 보관 기한과 전주 비교를 확인한다. 웹 회귀 검사는 DailyRoutine.test.tsx와 localLab.test.ts를 포함한다.

## 자재 입고 전표

- 운영 주문서와 자재를 연결하는 기준은 미확정이다. 가상 주문서는 server_settings/ai_workspace 아래 material_lab_orders에 저장한다. 가상 현장과 품목은 기존 sites·materials를 사용한다. 입고는 에뮬레이터의 materialInbounds와 material_logs에만 반영한다. 실제 납품·주문 수신, 실제 거래처 사진과 품질 판정, 자동 입고는 포함하지 않는다.
- 개발용 앱과 허용된 프로젝트의 로컬 Auth·Firestore를 사용한다. DEV 기본 허용과 기존 입고 역할이 모두 필요하다. 통합메뉴관리에서 다른 직책에 부여하는 경우 조회·자재 입출고·전표 대조 권한과 기존 업무 권한을 함께 검사한다. 회사 없는 기존 가상 DEV 한 계정만 예외로 처리한다. 타사·정지 계정·미리보기와 다른 사용자 검토 번호는 거부한다.
- 대조 후 확인은 10분 동안 가능하다. 모델 출력만으로 대상 ID, 수량, 단가, 발주 기준을 정하지 않는다. 전표 표제 정보가 다르면 전체를 보류하고, 행이 다르면 해당 품목을 제외한다. 모호한 품목, 단위·단가 차이, 미연결 입고, 초과량은 차단한다. 승인 전후에 서버에서 원본과 소유자·정책 버전을 대조한다.
- 최근 입고는 본인의 동일한 권한 범위에서 최근 20건을 보여준다. 나중에 원장이 바뀌면 확인 완료와 구분한다. 연습 전표 신규 발급과 판독은 사용자별로 각각 분당 5회까지 허용한다.
- 실습용 서버는 Functions TypeScript 빌드 후 aiAgentMaterialSlips를 등록한다. 기존 DEV 가상 계정과 회사 home이 있는 cy-erp-staging-9c1e4의 로컬 에뮬레이터 전용 환경변수를 설정한 뒤 `node scripts/seed-agent-materials-lab.cjs`를 실행한다. 기존 행은 덮어쓰지 않는다.
- 통합 시험은 Functions 빌드 후 `node scripts/test-agent-material-slips.cjs`로 실행한다. Java와 Firebase CLI가 필요하다. demo-cy-agent-materials 전용 임시 폴더와 분리된 포트를 사용한다. 통합 시험은 고정 모델 응답을 주입한다. 실제 Gemini 판독 시험은 브라우저의 가상 전표로 따로 진행한다.
- 실습 탭이 많은 경우 로컬 DEV의 메뉴 실시간 응답이 지연될 수 있다. 업무 도우미에서 1.5초가 지나도 기다리는 동안에만 같은 가상 계정으로 같은 메뉴 원본을 추가 조회한다. 실시간 응답이 먼저 오거나 계정이 달라지면 추가 결과를 폐기한다. 기존 업무 접근 제한과 실시간 구독은 유지한다.

## 정산 마감

- 전용 Auth·Firestore 에뮬레이터에서만 동작한다. 서버는 허용 프로젝트(cy-erp-staging-9c1e4, demo-cy-agent-preclose)와 로컬 주소, 현재 계정·사업자·유효 팀·규칙 및 권한 버전을 확인한다. 통합메뉴관리의 DEV 기본 허용 또는 해당 직책에 조회·저장·예약·정산 마감 점검이 필요하다. 기능 설정과 별도로 급여·전체 팀 자료를 조회할 관리자 자격이 필요하다. 직책명이 DEV인 것만으로 허용하지 않는다.
- 가상자료 표식과 회사가 일치하는 자료만 사용한다. 정산 문서와 월별 단가 설정은 system_configs에서, 일보는 daily_reports에서 읽는다. 실습은 사내 지원과 월별 단가 설정의 현장·그룹·팀·일괄 우선순위를 대상으로 한다. 외부 지원과 근거 없는 단가는 확인이 필요하다고 표시한다. 급여 계산이나 후속 승인·실제 이체는 하지 않는다.
- 팀 청구는 카드·숙소·차량 확정 청구의 개별 연결과 기존 금액 계산 규칙을 대조한다. 지급은 monthly_payroll_settlements의 확정·지급 완료 행, 서류는 가상 신분증·통장 접수대장의 표시 기준이다. 실제 파일 보유·진위·송금 여부는 판정하지 않는다. 누락은 대상자 이름 대신 연결된 일보의 첫 번째 위치로 안내한다.
- 미리보기 유효 시간은 10분이다. 재조회, 저장과 예약 실행 때 권한을 다시 검사한다. 원장 변경, 소속 변경과 중복 요청을 검사한다. 작업함은 별도 서버 경로에 기록한다. 점검 서비스에는 정산 확정·지급·원장 수정 동작이 없다.
- 기본 예제는 2026년 9월이다. 다른 달의 가상 원장이 없으면 ‘자료 없음’으로 표시한다. 미래 월에 대한 예약과 예행연습을 혼동하지 않도록 다음 마감일·점검일을 별도 표시한다.

### 개발 검증

- 로컬 실습 서버와 기본 DEV, 1팀·2팀·가상 파도팀이 필요하다. Functions TypeScript를 빌드한 뒤 로컬 API에 aiAgentPreclose를 등록한다. 기존 sweepWorkspaceReports의 로컬 전용 분기에서 분당 한 번 점검한다. 운영 예약을 만들지 않는다.
- 실습 프로젝트 환경변수와 로컬 Auth·Firestore 주소를 지정한 상태에서 `node scripts/seed-agent-preclose-lab.cjs`를 실행한다. 마지막 인수로 다른 연습 월(YYYY-MM)을 지정할 수 있다. 기존 문서를 덮어쓰지 않는다.
- `node scripts/test-agent-preclose.cjs`는 별도 demo-cy-agent-preclose와 임시 폴더에서만 실행한다. Java와 Firebase CLI가 필요하며 FIREBASE_CLI_JS로 CLI 경로를 지정할 수 있다. 모델 분기에는 고정 응답을 쓰며 실제 Gemini 연결은 개발 화면에서 따로 점검한다.
- 서버 단위 검사는 preclose/logic.test.ts, 화면 검사는 Preclose.test.tsx와 labMenu.test.ts를 포함한다. 가상 서버의 다중 탭 대기는 로컬 업무 도우미에 한해 같은 에뮬레이터의 localhost 주소와 검증된 DEV 본인 문서의 추가 조회로 완화한다. 일반 계정 실시간 조회 및 토큰 검증은 유지한다.

## 미수금 변동

- ‘실행 방식’에서 잔액 변동 시, 매일, 월말을 고른다. 미리보기에서 범위와 다음 실행 시각을 확인하고 직접 등록한다. 실행 시각은 한국 시간이며 거래 기준일은 고정된다. 매일과 월말은 선택한 저장본과 비교한다.
- 잔액 변동 시에는 등록 시점의 잔액부터 분당 한 번 확인한다. 계산서별 잔액이 바뀔 때만 직전 인지 시점과 비교한 결과를 내 작업함에 남긴다. 검사 사이에 변경됐다가 복귀한 상태는 감지하지 못할 수 있다. 실습 서버가 실행 중이어야 한다. 자동 등록된 예약은 없다.
- 작업함에서 중지, 다시 설정 후 확인, 예약 삭제가 가능하다. 결과는 삭제하지 않는다. 활성·중지 포함 12개까지 보관한다. 미리보기는 최대 10분 유효하다. 소속·권한·규칙을 재검사하고, 같은 요청의 재시도 및 동시 실행을 트랜잭션으로 구분한다.
- 통합메뉴관리의 DEV 기본 정책 또는 명시적으로 추가한 직책에 조회·저장·예약·미수금 조회·잔액 변동 추적이 필요하다. 재무 원장 접근 자격과 소속 회사도 별도로 검사한다. 업무 찾기 경로는 해당 도구의 권한도 필요하다.
- 서버는 로컬 Auth와 Firestore 에뮬레이터, 허용 프로젝트, 가상 청연 사업자만 허용한다. sales_purchase_workbook_entries와 workbook_ledger_logs에서 실습 표시가 있는 매출만 사용한다. 저장본과 작업함은 server_settings/ai_workspace 하위의 별도 서버 경로에 저장한다.
- 원 계산서의 자기 입금과 명시적으로 연결된 입금, 감액만 직접 계산한다. 입금 우선, 감액은 남은 금액 한도까지 적용한다. 과입금은 미수금 0원으로 표시한다. 자동 매칭·선수금 사용·거래처 불일치·이력 불연속은 보류하고 잘못된 원본 ID 또는 비정상 금액은 비교를 중단한다. 실제 입금이나 세무 정정 여부는 판단하지 않는다.

### 개발 검증

1. 로컬 검증 환경에서 Functions TypeScript를 컴파일하고 로컬 API의 함수 목록에 aiAgentBalanceWatch를 추가한다. 기존 sweepWorkspaceReports의 에뮬레이터 전용 분기에서 실행된다.
2. 기본 가상 DEV와 회사가 준비된 cy-erp-staging-9c1e4 프로젝트의 로컬 Auth·Firestore 주소를 지정한 상태에서 `node scripts/seed-agent-balance-lab.cjs`를 실행한다. 신규 실습 행만 생성하며 일부가 충돌하면 기록하지 않는다.
3. Functions 빌드 후 `node --test functions/lib/aiWorkspace/balance/logic.test.js`로 계산을 확인한다. React는 BalanceWatch.test.tsx, 기존 A17과 장부 테스트도 함께 실행한다.
4. `node scripts/test-agent-balance.cjs`는 demo-cy-agent-balance와 분리된 임시 경로에서 실행된다. Java와 Firebase CLI가 필요하다. 두 창 중복 저장, 예약 동시 실행, 원장 불변, 변경 및 복귀, 권한 회수·소속 변경, 만료를 확인한다. 통합 검사에서 모델 응답은 고정하며 실제 연결은 개발 화면에서 별도로 확인한다.

## 급여 마감

- 기본 DEV 또는 통합메뉴관리에서 급여 마감 점검을 추가한 직책에 조회·급여 원장·신고 조회 권한이 필요하다. 원본 재무·작업자 조회 자격과 관리자 권한, 계정 상태, 사업자, 현재 팀을 서버에서 별도로 검사한다. 보관에는 저장 권한, 업무 추천에는 해당 메뉴 권한이 더 필요하다.
- 로컬 Auth와 Firestore 에뮬레이터 및 허용한 가상 프로젝트에서만 실행한다. 실습 표시가 있는 daily_reports, monthly_payroll_settlements, advance_payments, workers, freelancerPayments와 별도 가상 위임장 접수 자료를 같은 트랜잭션에서 병렬로 읽는다. 원장과 작업자 DB에는 기록하지 않는다.
- 중복 급여 행, 알 수 없는 급여 구분, 연결되지 않은 공제 등은 수동 확인으로 남긴다. 일급 단가는 근무일별로 비교한다. 월 위임장 접수 자료는 가상 확인용이며 작업자 서명 등록 여부와 구별한다. 수기 0원도 유효한 입력으로 다룬다. 신고는 ERP 표시 근거만 비교한다. 실제 서명 효력, 세무기관 접수 여부와 공제율의 적정성은 검증 대상에 포함하지 않는다.
- 시간 만료, 원장 변경, 권한 변경 시 이전 결과로 근거 열기·보관·추천을 진행할 수 없다. 두 창에서 같은 점검을 보관해도 문서 하나만 유지한다. 보관 경로는 server_settings/ai_workspace 아래 payrollClose_reviews이며 원본 행이나 상세 금액을 복사하지 않는다.

### 개발 검증

1. 가상 DEV 환경에서 Functions TypeScript를 컴파일한다. 로컬 API 목록에 aiWorkspace/payrollClose 모듈과 aiAgentPayrollClose 호출을 등록한다.
2. cy-erp-staging-9c1e4의 가상 Auth 및 Firestore 주소가 로컬 루프백으로 지정된 상태에서 `node scripts/seed-agent-payroll-close-lab.cjs`를 실행한다. 고유한 실습 문서 39개를 최초 한 번만 만든다. 일부 문서가 충돌하면 쓰기를 중단한다.
3. `node --test functions/lib/aiWorkspace/payrollClose/logic.test.js`, React의 PayrollClose.test.tsx와 급여·가불 관련 회귀 테스트를 실행한다.
4. `node scripts/test-agent-payroll-close.cjs`는 Java와 Firebase CLI로 별도의 demo-cy-agent-payroll-close를 띄운다. 타사·타 팀·비활성 계정, 원장 변경, 중복 보관, 만료와 권한 회수를 확인한다. 추천 응답은 이 테스트에서만 대역으로 주입한다.

## 출력일보 정정

- 기본 DEV 및 통합메뉴관리에서 공수 정정을 허용한 직책에 조회·저장·일보 수정 점검 권한, 원본 편집 권한, 소속과 활성 계정이 필요하다. 승인 시점에 권한을 다시 확인한다. 업무 추천에는 해당 메뉴 권한도 필요하다.
- 가상 일보·작업자·팀·현장·회사 누계와 마감 정보, 로그, 승인 요청은 `server_settings/ai_workspace/daily_correction_labs/daily-correction-v1` 아래로 제한한다. 기존 급여나 일보 자료, 외부 알림에 영향을 주지 않는다.
- 일보 편집기의 `inspect`로 원본을 읽고 선택 행의 순서와 작업자 ID, 변경 공수만 받는다. 승인 시 `mutate`로 공수만 변경한다. 행 삭제·추가, 전체 교체, 단가·출근 상태 변경을 허용하지 않는다. 0공수도 결근으로 바꾸지 않는다. 공수는 0~24에서 소수 둘째 자리까지 받고 100배 정수로 계산해 원 단위로 대조한다.
- 변경안이 만들어진 뒤 마감, 권한 회수, 자료 변경, 시간 만료가 발생하면 저장을 차단한다. 두 창에서 변경안을 준비한 뒤 한쪽을 승인하면 나머지 창은 최신 자료를 다시 조회해야 한다. 응답이 끊기면 같은 요청 번호로 결과를 재확인한다.
- 저장 후 별도 트랜잭션에서 원본과 변경 기록, 작업자·팀·현장·회사 공수 누계 및 발주사 누계를 다시 읽는다. 대조에 실패한 이력은 완료로 표시하지 않는다.

### 개발 검증

1. 위 실습 환경에서 Functions TypeScript를 컴파일한다. 기존 별도 로컬 API 실행기를 쓰면 `aiWorkspace/dailyCorrection` 모듈과 `aiAgentDailyCorrection`을 등록한다. 표준 Functions 진입점에도 호출을 내보낸다.
2. `cy-erp-staging-9c1e4`의 가상 DEV와 로컬 Auth·Firestore 에뮬레이터가 준비되면 두 에뮬레이터 주소를 127.0.0.1로 지정해 `node scripts/seed-agent-daily-correction-lab.cjs`를 실행한다. 최초 25개 문서를 준비하며 기존 실습 자료를 덮어쓰지 않는다.
3. `node --test functions/lib/aiWorkspace/dailyCorrection/logic.test.js`, `node scripts/react-scripts-test.cjs --runInBand --runTestsByPath src/features/ai-workspace/DailyCorrection.test.tsx`로 입력과 화면을 검증한다.
4. `node scripts/test-agent-daily-correction.cjs`는 별도의 `demo-cy-agent-daily-correction` 에뮬레이터에서 승인·취소·동시 저장·권한 회수·마감·되돌리기와 기존 일보 편집기를 검사한다. 이 자동 테스트에서는 Gemini 추천을 대역으로 검증한다.

## 청구팀 이관

기본 DEV 및 통합메뉴관리에서 추가로 허용한 직책에 조회·저장·숙소·카드 대조와 청구팀 변경 권한이 필요하다. 서버가 원본 사무·재무·카드 조회 자격, 계정, 소속 회사와 중단 설정을 따로 확인한다.

로컬 Auth 및 Firestore 에뮬레이터에서만 동작한다. `server_settings/ai_workspace/billing_transfer_labs/billing-transfer-v1` 아래에 자산별로 정규화한 가상 이력·청구·원장 근거와 요청별 결과를 둔다. 이 가상 구조는 운영 컬렉션과 분리되어 있다. 실제 운영 서비스에 쓰거나 정산을 다시 확정하지 않는다. 검토 기한은 10분이다. 승인 시 원장과 마감 기록의 버전을 다시 읽고 변경과 결과를 한 트랜잭션으로 기록한다. 응답이 끊긴 경우 같은 요청 번호로 확인한다.

1. 위 실습 환경을 이어서 사용한다. Functions TypeScript 컴파일 후 별도 로컬 API 실행기에는 `aiWorkspace/billingTransfer`, `aiAgentBillingTransfer`를 연결한다. Functions 기본 진입점에도 등록했다.
2. `cy-erp-staging-9c1e4` 프로젝트로 가상 DEV를 준비하고 Auth·Firestore 에뮬레이터가 127.0.0.1로 설정된 상태에서 `node scripts/seed-agent-billing-transfer-lab.cjs`를 실행한다. 최초 가상 문서 8건만 생성한다.
3. `node --test functions/lib/aiWorkspace/billingTransfer/logic.test.js`와 React의 BillingTransfer.test.tsx, WorkHubPage.test.tsx를 실행한다.
4. `node scripts/test-agent-billing-transfer.cjs`는 별도 demo-cy-agent-billing-transfer 에뮬레이터에서 두 승인 충돌, 중복 요청, 변경 후 마감, 권한 회수, 추천 도중 원장 변경, 취소·만료, 복원, 자산별 처리 결과와 격리 여부를 확인한다. 자동 테스트에서는 추천 응답을 대역으로 주입한다.

## 청구메모

- 기본 DEV와 통합메뉴관리에서 허용한 직책으로 한정한다. 조회·저장·월별 청구메모·가상 청구메모 추가 권한과 기존 급여·재무 자격이 필요하다. 소속, 직책, 계정, 운영 중지 여부, 검토 기한 10분과 원문 버전을 서버에서 검사한다.
- `dailyAdvanceStatementMemoService.ts`의 `saveTeamMemo(month, teamKey, memo, expected)`와 입력 검사를 공유한다. 실습에는 전용 서버 트랜잭션을 주입한다. 일반 청구서의 Firestore 쓰기 경로를 호출하지 않는다.
- 로컬 Auth·Firestore 에뮬레이터의 `server_settings/ai_workspace/statement_memo_labs/statement-memo-v1` 아래에서만 동작한다. 메모 본문은 해당 월·팀 원본에만 저장한다. 검토 기록에는 원문이나 추가안 전문을 복사하지 않는다. 승인한 내용과 대상, 원본의 일치 여부를 확인한 뒤 메모와 처리 기록을 한 트랜잭션으로 갱신한다.
- 위 실습 환경을 이어 쓴다. Functions를 컴파일하고 로컬 API 실행기의 모듈과 함수에 `aiWorkspace/statementMemo`, `aiAgentStatementMemo`를 등록한다. Functions 기본 진입점에도 등록했다. 프로젝트 `cy-erp-staging-9c1e4`와 양쪽 에뮬레이터가 127.0.0.1인 환경에서 `node scripts/seed-agent-statement-memo-lab.cjs`로 없는 가상 문서만 생성한다.
- `node scripts/test-agent-statement-memo.cjs`는 별도 `demo-cy-agent-statement-memo` 프로젝트에서 동시 저장·동일 요청 재전송·만료·복구·권한 회수·다른 문서 불변을 검사한다. 자동 테스트의 Gemini 응답은 대역이다. 단위 검사는 `statementMemo/model.test.ts`, `StatementMemo.test.tsx`, `dailyAdvanceStatementMemoService.test.ts`, `DailyAdvanceWorkbookPage.test.tsx`와 업무 찾기 테스트를 포함한다.

## 담당자 확인과 회신

- 기본 DEV 또는 통합메뉴관리에서 별도로 허용한 직책이 대상이다. 청구팀 담당자 확인, 청구팀 변경, 조회·저장, 숙소·카드 권한과 기존 재무·원장 접근 조건을 모두 확인한다. 두 계정의 소속과 권한, 운영 중지 여부를 다시 확인한다. 가상 담당자는 청구팀 처리 API에서 회신함, 본인에게 접수된 요청의 원본과 회신만 사용할 수 있다.
- 청구팀 실습 경로는 로컬 Auth·Firestore 에뮬레이터의 `server_settings/ai_workspace/billing_transfer_labs/billing-transfer-v1`이다. 확인 요청은 그 아래 `consultations`에만 기록한다. 회신을 포함한 원장 변경은 기존 변경안 검증과 트랜잭션을 사용한다.
- 로컬 개발용 프로젝트는 `cy-erp-staging-9c1e4`다. 기존 실습 계정과 실습 회사 자료가 있는 환경에서 Functions를 컴파일하고 Auth·Firestore가 각각 루프백 9099·8080으로 설정되어 있을 때 `node scripts/seed-agent-billing-consult-lab.cjs`를 실행한다. 기존 원장을 덮어쓰지 않는다. 로컬 전용 API 중계기를 따로 쓰는 경우 가상 담당자 계정에 `aiAgentPermissions.status`, `aiAgentBillingTransfer`의 `consultInbox`, `consultDetail`, `consultAnswer`만 허용한다. 운영 설정에는 추가하지 않는다.
- `node scripts/test-agent-billing-consult.cjs`는 독립 프로젝트 `demo-cy-agent-billing-consult`에서 본인 회신·타인 접근·권한 회수·기한 경계·중복 처리·동시 승인·원본 변경·마감·복원을 검증한다. `node scripts/test-agent-billing-transfer.cjs`는 기존 변경 경로를 확인한다. 두 명령은 에뮬레이터 포트를 공유하므로 순서대로 실행한다.
- 실제 담당자 배정, 외부 알림, 운영 원장 변경은 이번 실습에 포함하지 않는다.

## 월별 지원 보고

1. AI 업무 도우미의 ‘업무 요청’에 **전달에 외부지원간 노무내역서를 엑셀로 저장해줘**를 입력한다. 전월, 외부지원 간 곳, 전체 팀이 표시되는지 확인한다. 출력 권한이 있으면 별도 클릭 없이 계좌를 제외한 엑셀 2개 시트가 만들어지고 브라우저에 다운로드가 요청된다.
2. 같은 곳에 **그중 1팀만**을 입력한다. 입력하는 즉시 이전 금액과 파일이 없어져야 한다. 요청 후에는 월과 방향을 유지하고 1개 시트의 새 엑셀을 대화에서 제공한다.
3. ‘지난달 외부지원’처럼 방향을 생략하면 추가 질문이 나와야 한다. 팀이나 현장명이 모호할 때 전체로 넓혀 조회하면 안 된다.
4. 간 곳은 작업팀, 온 곳은 현장 담당팀 기준으로 대조한다. 초기 가상 일보의 기대값은 아래와 같다. 내부 지원 양쪽에 같은 일보가 잡힐 수 있어 방향별로 따로 본다.

| 범위 | 공수 | 노무비 | 후청구 경비 | 총액 |
| --- | ---: | ---: | ---: | ---: |
| 외부지원 간 곳 전체 팀 · A/B현장 | 4 | 920,000 | 15,000 | 935,000 |
| 외부지원 간 곳 1팀 | 3 | 690,000 | 0 | 690,000 |
| 외부지원 온 곳 1팀 | 1 | 205,000 | 9,000 | 214,000 |
| 내부지원 간 곳 1팀 | 1 | 210,000 | 0 | 210,000 |
| 내부지원 온 곳 1팀 | 0.5 | 100,000 | 4,000 | 104,000 |

5. 가상 계좌를 포함하려면 **가상 계좌 포함 여부 직접 선택**을 누른 뒤 **엑셀에 가상 계좌 포함**을 선택해 다시 조회한다. 대표계좌 위임을 사용하지 않는 가상 개인 계좌 양식이다. 주민번호·연락처·주소는 비워 둔다. 3팀 등 결과가 없는 범위에는 다운로드 버튼을 표시하지 않는다.
6. 수동 출력에서는 방향·범위·금액을 확인하고 **엑셀 대조 후 다운로드**를 누른다. 기존 급여 화면과 동일한 작업자·단가별 행 구성과 노무내역서 양식을 사용한다. 생성한 파일을 다시 열어 기간, 현장, 작업자, 일자별 공수, 단가, 후청구 경비, 시트별 합계와 계좌 열을 대조한다. 출력 직전 원본과 권한이 달라지면 다운로드를 중단한다. 기기 저장 여부는 브라우저에서 확인한다. 다시 받을 때도 확인이 필요하다.
7. 새 대화에서 **지난달 현장별 공수와 일보 금액을 엑셀과 PDF로 만들어 줘**를 보낸다. 두 파일명에 같은 결과 번호가 있고 두 파일 모두 원본 일치로 표시돼야 한다. **PDF 받기**를 누르면 이미 검증한 파일을 사용하며 최신 원본과 권한을 다시 확인한다.
8. 일부 자료 누락, 출력 권한 회수, 합계가 같은 원본 단가 변경, 처리 중 **작업 중단** 각각에서 자동 파일 전달이 없어야 한다. 가상 자료로만 확인한다. 다운로드 요청 표시와 기기 저장 완료는 구별한다.
9. 자동 실행과 취소는 웹의 `agentDelivery.test.ts`, `WorkHubPage.test.tsx`, 서버의 `delivery.test.ts`, `chatPlan.test.ts`에서 검사한다. 아래 독립 에뮬레이터 검사는 만료, 대화 참조 오용, 원본 및 권한 변경도 포함한다.

- 녹음이 지원되면 **녹음 시작 → 녹음 종료 → 재생 확인 → Gemini로 음성 변환** 순서로 사용한다. 가상 조건만 말한다. 20초 안에 끝내며 변환 전에 취소할 수 있다. 변환한 문장은 입력창에서 수정할 수 있다. 사용자가 요청하기를 누를 때만 조회한다. 화면을 떠나면 진행 중인 입력과 출력 확인이 해제된다.
- 음성 변환에는 요청한 녹음만 전송한다. 음성 변환은 사용자당 분당 5회까지 허용한다. 실행 계획을 요청하면 Gemini에 업무 문장과 허용 업무, 기준 월, 직전 조건이 전달된다. 월별 지원 원장과 엑셀은 보내지 않는다. 마이크 권한이나 서버 키가 없어도 글로 조회할 수 있다.
- 기본 DEV 또는 통합메뉴관리에서 허용한 직책에 한해 기존 소속과 재무 접근 조건, 조회·지원 조회·월별 지원 보고 권한을 모두 검사한다. 파일 출력, 계좌 대조, 월별 지원 보고 음성 입력은 별도 권한이다.

- 실습 회사와 DEV 계정이 준비된 로컬 Auth·Firestore 에뮬레이터를 사용한다. GCLOUD_PROJECT는 `cy-erp-staging-9c1e4`이고 두 에뮬레이터 호스트는 각각 `127.0.0.1:9099`, `127.0.0.1:8080`이다. Functions 컴파일 후 `node scripts/seed-agent-monthly-support-lab.cjs`를 실행한다. 현재 월과 앞선 두 달 중 없는 문서만 추가한다.
- 실습 경로는 `server_settings/ai_workspace/monthly_support_labs/monthly-support-v1`이다. 별도 로컬 API 중계기를 쓰면 `aiWorkspace/monthlySupport`의 `aiAgentMonthlySupport`를 연결한다. API는 실습용 프로젝트와 루프백 에뮬레이터를 확인한다.
- `node scripts/test-agent-monthly-support.cjs`는 독립 프로젝트 `demo-cy-agent-monthly-support`에서 조회·출력·음성 권한, 원본 변경, 접근 중지와 실습 외 자료 보존을 확인한다. 화면 테스트는 `MonthlySupport.test.tsx`, `monthlySupportModel.test.ts`, `monthlySupportFile.test.ts`에 있다.
