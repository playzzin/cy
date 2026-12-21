# 조직도 흐름 지도의 자료와 갱신 방법

## 표시 기준

- 현재 조직도에서 선택된 회사의 구성원과 팀 연결 현장을 사용한다. 전체 팀에서 작업자 ID와 현장 ID는 각각 한 번만 세고, 팀 미배정 구성원은 회사 전체에만 포함한다.
- 거주 지역에서 안산으로, 안산에서 현장 지역으로 향하는 선은 등록 주소의 분포를 설명한다. 실제 이동 기록이나 도로 경로는 수집하지 않는다. 안산시 안의 수는 집결점에 포함한다.
- 브라우저 안에서 시·군·구, 읍·면·동·리와 도로명을 대조한다. 도로명 자료는 대조가 필요한 경우에만 추가로 불러온다. 여러 지역에 걸치는 이름은 구분 가능한 광역 단위까지만 표시하거나 확인 대상으로 남긴다. 빈 주소와 판별할 수 없는 주소는 별도로 센다.
- 작업자별 이름과 상세 주소를 지도에 넣지 않는다. 지역별 건수나 원본 주소를 외부 지도 서비스에 보내거나 DB에 기록하지 않는다. 아래 정적 파일에 조직도 데이터는 들어가지 않는다.

## 지도와 주소 명칭

- 제공된 `전국지도_8종.html`의 6번 흐름 지도에서 전국 경계와 도서, 도시 기준점을 활용했다. HTML을 실행하지 않고 `DATA`의 경계와 좌표만 읽는다. 예시 업체와 수량은 사용하지 않는다.
- [통계청 SGIS](https://sgis.kostat.go.kr/)의 경계 자료(공공누리 제1유형)를 가공한 [vuski/admdongkor의 행정동 경계 ver20261001](https://github.com/vuski/admdongkor/tree/master/ver20261001)을 사용했다. 가공본은 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)으로 제공된다. 수도권 시군구 경계선을 추출하고, 좌표를 변환하고 단순화했으며, 행정동 이름을 색인에 추가했다.
- `korea.json`은 SVG 경로, `centers.json`은 시군구 또는 광역 단위 대표점이다. EPSG:5179의 미터 좌표를 원본 도면의 단위로 바꾼다. `x = E / 1000 - 1000`, `y = 1764.16 - N / 1000`. 원도에 표시되지 않은 시군구는 행정동 경계의 외곽 꼭짓점 평균을 구한 뒤 두 축의 중앙값으로 근사했다. 안산 기준점은 동경 126.8309°, 북위 37.3219° 부근이다. 제주도와 제주시는 구분하며 울릉도와 독도는 별도 축척이다.
- `localities.json`은 [행정안전부 행정표준코드관리시스템의 법정동 코드](https://www.code.go.kr/stdcode/regCodeL.do) 중 현재 존재하는 지명과 위 행정동 이름을 합친 것이다. `streets.json`은 [우정사업본부 범위주소 DB](https://www.epost.go.kr/search/zipcode/areacdAddressDown.jsp)에서 지역별 도로명만 추출했다. 동일한 이름이 여러 지역에 존재할 때 이를 식별하기 위해 모두 보존한다.

## 오프라인 갱신

앱 실행과 빌드에는 저장소의 JSON 네 개만 사용한다. 아래 과정은 경계를 갱신할 때만 필요하다. 원본 HTML, 공개 경계 GeoJSON, 법정동코드 전체자료 ZIP과 범위주소 ZIP은 저장소 밖에 둔다. 코드와 파일의 행정구역 기준 시점을 함께 확인한다.

Node.js에서 `proj4@2.19.10`, `topojson-server@3.0.1`, `topojson-client@3.1.0`을 찾을 수 있게 준비한다. 주소 색인은 Python 3 표준 라이브러리를 사용한다. 저장소 루트에서 각 인자를 원본 파일 경로로 바꾸어 실행한다.

```text
node scripts/build-organization-atlas.cjs 전국지도_8종.html HangJeongDong_ver20261001.geojson
python scripts/build-organization-localities.py dong.zip areacd_rangeaddr_DB.zip HangJeongDong_ver20261001.geojson
```

새 행정구역이 추가되면 두 생성 스크립트와 `flowModel.ts`의 지역명 대응을 함께 검토한다. 변경 후 `flowModel.test.ts`와 `FlowView.test.tsx`에서 모호한 지역, 동명 지명, 중복 집계, 주소 미등록, 필터 및 개인 정보 표시 여부를 확인한다.
