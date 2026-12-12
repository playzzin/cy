# 청연 ERP 도메인 연결

`cyerp.co.kr/*` 요청은 Cloudflare Worker `cyerp-hosting`이 처리한다. Worker는 운영 Firebase Hosting에서 같은 경로의 응답을 읽는다. 새 웹 버전을 배포해도 Worker를 다시 배포할 필요가 없다.

- Cloudflare에서 기본 주소와 `www`의 프록시를 켜고 SSL/TLS는 Full (strict)으로 유지한다. `www`는 경로와 검색 조건을 유지해 기본 주소로 보낸다. 기본 주소에서 `web.app`으로 보내던 규칙은 꺼 둔다.
- Firebase Authentication의 승인 도메인에 `cyerp.co.kr`이 있어야 한다. Google 웹 클라이언트에는 `https://cyerp.co.kr/__/auth/handler`를 승인된 리디렉션 URI로 등록한다. 인증 경로를 포함한 요청을 별도로 캐시하거나 기록하지 않는다.
- Worker의 배포는 Firebase 웹 배포와 분리되어 있다. Worker 수정 시 `node --test ops/cloudflare/cyerp-hosting.test.mjs`를 실행하고 Cloudflare 편집기에 `cyerp-hosting.mjs`를 반영한다. 무료 플랜에서 계정의 일일 요청 한도를 주의한다.
- 배포 후 두 주소의 `/release.json`에서 커밋이 일치하는지 확인한다. 기본 주소에서 Google 로그인 후 `/dashboard`와 새로고침을 확인한다.

Firebase에 기본 주소의 인증서가 발급돼도 Worker를 바로 해제하지 않는다. Firebase 원본에서 기본 주소 인증서 검증, 동일한 배포 버전과 로그인 경로를 확인한 뒤 연결을 전환한다.
