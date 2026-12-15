# 버스 컷 · 정동고등학교

[버스 컷 열기](https://ice25-cpu.github.io/6767/)

정동고에서 **정동고등학교건너 09012**까지 걷는 시간과 버스 도착 예정을 비교한다.

1. 자동으로 뜨는 버스 목록에서 탈 버스를 고르거나 시각을 직접 입력한다.
2. **더 머물 시간**을 끌어 도착 여유와 경로 색이 어떻게 바뀌는지 본다.
3. 지도 오른쪽의 **내 위치**를 눌러 GPS를 켠다. 나침반은 지원되는 휴대폰에서 기기 방향을 따라간다.

이동 시간은 현장 관찰에서 신호 대기를 포함한 추정치다. 버스가 다가오는 애니메이션은 도착 예정 시간을 표시한다. 지도는 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) 자료를 바탕으로 주변 건물과 도보 경로를 단순화했다.

## 배포와 데이터

GitHub Pages는 `gh-pages` 브랜치의 루트에서 배포한다. `main`과 동일한 검증된 커밋을 배포 브랜치에 반영한다. `index.html`은 저장소 루트에 있다.

- Supabase의 `bus_stops`와 `bus_samples`에서 설정과 샘플을 읽는다.
- 실시간 조회는 `bus_arrivals`가 [대구 버스정보](https://www.data.go.kr/data/15139134/openapi.do)의 7011015300을 조회한다. 도착 예정을 95초간 공유한다.
- 공공데이터 인증키는 Supabase Vault의 `daegu_bus_service_key`로 관리한다. `storage.js`에 공개용 키를 둔다.
