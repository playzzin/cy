# 청연 ERP AI 업무 도우미 1단계

## 사용할 수 있는 업무

- /reports/ai-workspace 에서 현재 메뉴 찾기, 전일 일보 미제출 후보 확인, 공수·금액·실인원 집계, 확정 정산과 근거 점검, 저장한 분석 다시 실행을 제공한다.
- 외부지원간곳은 한 달 단위로 기존 ERP 미리보기를 연다. 시트별 공수·노무비·후청구를 대조한 뒤 사용자가 직접 엑셀을 저장한다. 외부지원 단가는 일보의 개인 노임 단가와 다를 수 있다. 미리보기를 열기만 하면 파일은 생성되지 않는다.
- 로그인한 사람의 이번 달 Gemini 분석 호출에서 실패·차단 비율과 성공당 추정 비용을 표시한다. 가격이 없으면 추정치를 내지 않는다. 개인 기록이 1,000건을 넘으면 전체를 추정하지 않는다.
- 메뉴 탐색과 일보 대조, 권한 설정, 내 사용량은 코드로 처리한다. 자연어 분석은 기존 서버의 Gemini 분석 계획과 ERP 집계기를 사용한다. 사용자 질문에 실명·계좌번호 등 민감한 원문을 입력하지 않는다. 급여 원장, 경비 신청, 작업자 등록, 외부 발송은 자동 실행하지 않는다.

## 접근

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

## 로컬 시연

1. 별도 로컬 Firebase 에뮬레이터에서 프로젝트 cy-erp-staging-9c1e4, Auth 127.0.0.1 9099, Firestore 8080, Functions 5001을 사용한다. Functions의 Gemini 설정은 서버에만 둔다. 브라우저 환경과 가상 DB에 키를 넣지 않는다.
2. Functions를 컴파일한 후 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 및 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099인 셸에서 **node scripts/seed-agent-lab.cjs**를 실행한다. 가상 팀·현장·일보·확정 정산은 현재 한국 날짜 기준이다. 날짜가 바뀌어 예제를 갱신할 때는 전용의 비어 있는 에뮬레이터를 사용한다.
3. 검증 프로젝트의 웹 설정과 REACT_APP_DEPLOYMENT_ENV=staging, REACT_APP_USE_EMULATORS=true, REACT_APP_AGENT_LAB=true, REACT_APP_FIREBASE_API_KEY=localAgentTestKey 를 적용하고 **node scripts/react-scripts-start.js**를 실행한다. 브라우저용 가상 키는 인증 에뮬레이터에서만 사용한다.
4. http://localhost:3000/reports/ai-workspace?agentDemo=dev 로 접속한다. 같은 주소의 agentDemo=manager 또는 leader는 초기 차단 계정이다. 같은 브라우저의 다른 탭도 로그인 세션이 바뀔 수 있다.
5. http://localhost:3000/admin/menu-manager?agentDemo=dev&agent=positions 에서 매니저에게 조회만 부여하고 파일 출력·저장·일정 변경을 거부하는지 확인한다. 전체 회수한 직후 직접 URL 접근도 확인한다.

## 확인 기준

가상 전달 일보는 3건, 4공수, 실인원 2명, 일보 산출액 880,000원이다. 외부지원간곳 초기 지원단가 230,000원에서 A현장 3공수, B현장 1공수로 두 시트의 노무비는 920,000원이다. 어제 확정 배정표의 B현장 한 곳은 미제출 후보다. 결측된 배정표는 미제출 0건으로 단정하지 않는다. 미제출은 전체 배정표 조회 가능 계정만 지원한다.

배포 범위에는 웹과 Functions의 aiAgentPermissions, aiMissingDaily, aiWorkspace, aiWorkspaceReports, 관련 예약 처리 함수, geminiGateway가 포함된다. 운영 설정 확인과 배포는 별도다.
