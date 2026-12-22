// 위치 기록. 이 파일은 앱이 켜질 때 가장 먼저 불린다 (index.ts).
// 앱이 배경에서 위치 때문에 다시 깨어나도 작업이 정의되어 있어야 하기 때문이다.
import * as Battery from 'expo-battery';
import {
  LocationProfile,
  LocationUpdatesHandle,
  RequestPermissionsAccuracyOption,
  defineLocationTask,
  Location,
} from 'expo-location/next';

import * as db from './db';

const TASK = 'walk-test-location';

// 위치를 받을 때마다 배경 작업 안에서 바로 저장한다.
defineLocationTask({
  taskName: TASK,
  onPosition: (p) => {
    try {
      const w = db.activeWalk();
      if (!w) return;
      db.addPoint(w.id, {
        t: p.timestamp,
        lat: p.coordinates.latitude,
        lon: p.coordinates.longitude,
        acc: p.horizontalAccuracy,
        alt: p.altitude,
        speed: p.speed,
      });
    } catch {
      // 저장에 실패해도 다음 점은 계속 받는다.
    }
  },
});

const handle = () => new LocationUpdatesHandle(TASK).withProfile(LocationProfile.FITNESS);

async function battery(): Promise<number | null> {
  try {
    const v = await Battery.getBatteryLevelAsync();
    return v >= 0 ? v : null;
  } catch {
    return null;
  }
}

/** '정확한 위치'로 허락받고, 이어서 '항상'도 묻는다. '항상'을 거절해도 시작한다. */
async function ask(): Promise<boolean> {
  const fg = await Location.requestForegroundPermissions({
    accuracy: RequestPermissionsAccuracyOption.FULL,
  });
  if (!fg.granted) return false;
  try {
    await Location.requestBackgroundPermissions({ accuracy: RequestPermissionsAccuracyOption.FULL });
  } catch {
    // '항상'을 못 받아도 기록은 시작한다.
  }
  return true;
}

export async function start(): Promise<number | null> {
  if (!(await ask())) return null;
  const now = Date.now();
  const id = db.startWalk(now, await battery());
  try {
    await handle().start();
  } catch {
    db.endWalk(id, Date.now(), null);
    return null;
  }
  return id;
}

export async function stop(walkId: number): Promise<void> {
  try {
    await handle().stop();
  } catch {
    // 이미 멈춰 있어도 기록은 끝낸다.
  }
  db.endWalk(walkId, Date.now(), await battery());
}

/**
 * 앱을 다시 열었을 때: 하던 기록이 있으면 이어 간다.
 * 시스템에 등록이 풀렸으면 다시 등록하고, 하던 기록이 없는데 등록만 남았으면 끈다.
 */
export async function resume(): Promise<number | null> {
  const w = db.activeWalk();
  const h = handle();
  let started = false;
  try {
    started = await h.hasStarted();
  } catch {
    started = false;
  }
  if (w) {
    if (!started) {
      try {
        await h.start();
      } catch {
        // 위치 허락이 꺼졌으면 다시 누를 때 묻는다. 기록은 열어 둔다.
      }
    }
    return w.id;
  }
  if (started) {
    try {
      await h.stop();
    } catch {}
  }
  return null;
}
