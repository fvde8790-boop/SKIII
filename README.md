# ⛷️ SKIII — 3D 스키 레이싱

브라우저에서 바로 실행되는 3D 스키/스노보드 레이싱 게임입니다.
점프대로 날아올라 **스핀 · 플립 · 그랩** 트릭을 터뜨리고, AI 9명(또는 친구들)과 함께 설원을 내려오세요.

- **싱글**: 나 + AI 9명 (난이도 3단계)
- **온라인**: 방 코드/초대 링크 → 대기실 → 모두 **준비**하면 자동 출발, 방장은 **시작** 버튼으로 바로 출발 (빈자리는 AI가 채움)
- **맵 5종**: 알프스 일출 · 벚꽃 설산 · 오로라 나이트 · 노을 캐니언 · 눈보라 능선 (하늘/장애물/난이도가 전부 다름)
- **스킨**: 캐릭터 8종 × 보드 8종, 장비는 스노보드/스키 선택
- 직접 만든 하늘 셰이더(그라데이션, 태양, 흐르는 구름, 별, 오로라), 맵별 배경음악·효과음(외부 파일 없이 WebAudio 합성)
- PC(키보드) + 모바일(터치 버튼) 지원

## 조작

| 상황 | 키 |
|---|---|
| 지상 | `←` `→` (또는 `A` `D`) 조향 · `↓` 웅크리기(가속) · `Space` 점프 · `Shift` 부스트 |
| 공중 | `←` `→` 스핀 · `↑` `↓` 플립 · `Space` 누르고 있기 = 그랩 |
| 기타 | `Esc` 일시정지 |

**착지할 때 몸이 똑바로 돌아와 있어야 트릭 성공!** (스핀은 180° 단위, 플립은 360° 단위)
성공하면 점수 + 콤보 + 부스트 게이지가 차고, 실패하면 넘어집니다. 노란 화살표 패드를 밟으면 가속, 장애물에 부딪히면 감속/넘어짐.

## 로컬 실행

```bash
npm install
npm start          # http://localhost:3000
npm test           # 물리/AI 시뮬레이션 + 서버 통합 테스트
```

## GitHub → Render 배포

1. 이 폴더를 GitHub 저장소로 올립니다.
   ```bash
   git init && git add . && git commit -m "SKIII"
   git branch -M main
   git remote add origin https://github.com/<내계정>/skiii.git
   git push -u origin main
   ```
2. [Render](https://render.com) 에서 **New → Blueprint** 로 저장소를 연결하면 `render.yaml` 설정대로 배포됩니다.
   (수동으로 만들 때는 *Web Service* · Build `npm install` · Start `npm start` · Health Check `/healthz`)
3. 배포 주소(예: `https://skiii.onrender.com`)로 접속하면 끝. WebSocket(`/ws`)은 같은 주소에서 자동으로 연결됩니다.

> ⚠️ Render 무료 플랜은 15분간 접속이 없으면 서버가 잠들고, 다시 접속하면 깨어나는 데 30초 정도 걸립니다.
> 친구와 온라인으로 할 때는 먼저 접속해서 서버를 깨워 두세요. 방은 서버 메모리에만 있어서 재시작되면 사라집니다.

## 구조

```
server.js          Express + WebSocket 서버 (방/대기실/준비/시작, 서버 AI 시뮬레이션 60Hz, 스냅샷 20Hz)
shared/            서버·클라이언트가 같이 쓰는 코드 (시드 기반 코스 생성, 물리, AI, 맵/스킨 데이터)
public/            클라이언트 (Three.js)
  js/sky.js        하늘 셰이더          js/world.js      지형 청크·숲·점프대·패드·게이트
  js/racerview.js  캐릭터/보드 모델     js/game.js       레이스 루프·카메라·이펙트
  js/ui.js         메뉴/로비/결과/HUD   js/audio.js      합성 사운드·음악
tests/             시뮬레이션·서버 테스트
```

온라인은 각자 자기 라이더를 직접 시뮬레이션해 20Hz로 전송하고, AI는 서버가 계산합니다(코스는 시드로 동일하게 생성).
맵을 추가하려면 `shared/maps.js`에 항목을 하나 더 넣으면 됩니다.
