# 30분 걷기

폰을 잠그고 주머니에 넣은 채 30분을 걸어도 길과 사진이 남는지, 배터리가 얼마나 줄었는지만 확인하는 아이폰 시험 앱.

- 서버·로그인·공유·분석 도구 없음. 기록은 폰 안(SQLite와 앱 폴더)에만 있다. 밖으로 나가는 것은 애플 지도 그림을 받아 오는 것뿐이다.
- iOS만. Expo SDK 58, TypeScript.

## 화면

- 쉴 때: 빨간 동그라미. 아래에 지난 기록이 한 줄씩 (날짜·시간·거리·끊김). 누르면 결과가 다시 열린다.
- 기록 중: 빨간 네모, 지도 위에 지나온 길, 지난 시간.
- 멈추면: 지도 위의 길, 걸은 시간, 거리, 끊긴 횟수, 가장 길게 끊긴 시간, 배터리 시작·끝, 위치 점 수, 사진 장수와 사진.

## 규칙

| 무엇 | 어떻게 | 파일 |
|---|---|---|
| 위치 | `expo-location/next`의 `defineLocationTask` + `LocationUpdatesHandle`, 프로필 `FITNESS`. iOS 17 이상에서는 `CLLocationUpdate.liveUpdates`와 `CLBackgroundActivitySession`으로 받는다 (라이브러리 안에서 켠다). | `src/recorder.ts` |
| 허락 | 빨간 버튼을 처음 누를 때 '정확한 위치' → 이어서 '항상'. '항상'을 거절해도 시작한다. | `src/recorder.ts` |
| 저장 | 위치를 받을 때마다 배경 작업 안에서 바로 `expo-sqlite`에 저장. 받은 값 그대로. | `src/db.ts` |
| 이어 가기 | 앱을 열 때 `hasStarted()`와 끝나지 않은 기록을 보고 이어 간다. | `src/recorder.ts` `resume` |
| 끊김 | 이웃한 두 점이 60초 넘게, 50m 넘게 떨어지면 끊김. 지도에 회색 점선, 거리에서 뺀다. 50m 안쪽이면 서 있던 것. | `src/track.ts` |
| 거리 | 앞뒤 10개 점(앞 5, 뒤 5)의 평균으로 다듬고, 10m 넘게 움직였을 때만 더한다. | `src/track.ts` |
| 사진 | 첫 기록을 멈출 때 사진첩 허락. `Query`로 시작~멈춤 사이에 찍은 사진만, 화면 캡처 빼고. 원본 크기 파일을 앱 폴더 `photos/<기록번호>/`에 복사. 일부만 허락했으면 '일부만 허락됨'. | `src/photos.ts` |
| 배터리 | 시작·멈춤 때 `expo-battery`. iOS는 5% 단위라 '약 85%'로 보여 준다. | `src/recorder.ts` |

화면이 잠긴 동안에는 화면을 다시 그리지 않는다 (배터리를 아끼려고). 저장만 한다.

## 점검

```bash
npm install
npx tsc --noEmit                         # 1. 타입 검사
npm run sim                              # 2. 가짜 기록 시험
npx expo prebuild --platform ios --no-install   # 3. Info.plist 확인 뒤 ios 폴더 지우기
rm -rf ios
npx expo export --platform ios           # 4. 묶음 만들기
```

가짜 기록 시험(`scripts/sim-test.ts`): 30분 동안 2,250m를 걷고 12분째에 3분 쉰다. 1초마다 점이 오고, 쉬는 동안은 오지 않는다. 위치 오차 3m·5m·8m로 20번씩. 거리 오차가 모두 10% 안쪽, 쉬는 3분은 끊김 0번, 걷는 중 5분이 빠지면 끊김 1번이어야 통과. 좌표는 바다 위 임의의 점이다.

## 앱 이름에 대해

`app.json`의 `name`은 `WalkTest`이고, 폰에 보이는 이름은 `ios.infoPlist.CFBundleDisplayName`의 `30분 걷기`다. `name`을 `30분 걷기`로 두면 Expo가 iOS 프로젝트 이름을 숫자만 남은 `30`으로 만들고, 그 뒤 스스로 그 프로젝트를 찾지 못해 `prebuild`가 실패한다 (Expo SDK 58.1.4에서 확인).

## 폰에 설치

Expo Launch(launch.expo.dev)에 이 저장소 주소 `https://github.com/dohyeon-ceo/road-walk-test`를 넣는다. 애플 개발자 계정이 필요하다. TestFlight로 받는다.
