import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import * as db from './src/db';
import { askPhotos, collect, photoUri } from './src/photos';
import * as recorder from './src/recorder';
import {
  formatBattery,
  formatDistance,
  formatDuration,
  summarize,
  type Pt,
} from './src/track';
import { RED, WalkMap } from './src/WalkMap';

type Screen = { kind: 'idle' } | { kind: 'rec'; walkId: number } | { kind: 'result'; walkId: number };

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Main />
    </SafeAreaProvider>
  );
}

function useActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const s = AppState.addEventListener('change', (st) => setActive(st === 'active'));
    return () => s.remove();
  }, []);
  return active;
}

function Main() {
  const insets = useSafeAreaInsets();
  const active = useActive();
  const [screen, setScreen] = useState<Screen>({ kind: 'idle' });
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  // 앱을 열 때마다: 하던 기록이 있으면 이어 간다.
  useEffect(() => {
    if (!active) return;
    let gone = false;
    recorder.resume().then((id) => {
      if (gone) return;
      if (id != null) setScreen({ kind: 'rec', walkId: id });
      else setScreen((s) => (s.kind === 'rec' ? { kind: 'idle' } : s));
    });
    return () => {
      gone = true;
    };
  }, [active]);

  const onStart = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const id = await recorder.start();
      if (id != null) setScreen({ kind: 'rec', walkId: id });
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const onStop = useCallback(
    async (walkId: number) => {
      if (busy) return;
      setBusy(true);
      try {
        await recorder.stop(walkId);
        const w = db.walk(walkId);
        // 첫 기록을 멈출 때 사진첩을 허락받는다 (이미 정했으면 창은 다시 뜨지 않는다).
        const access = await askPhotos();
        db.setPhotoAccess(walkId, access);
        if (w && w.ended_at && access !== 'none') {
          try {
            await collect(walkId, w.started_at, w.ended_at);
          } catch {}
        }
        setVersion((v) => v + 1);
        setScreen({ kind: 'result', walkId });
      } finally {
        setBusy(false);
      }
    },
    [busy]
  );

  const pad = { paddingTop: insets.top, paddingBottom: insets.bottom };

  if (screen.kind === 'rec') {
    return (
      <View style={[styles.fill, pad]}>
        <Recording walkId={screen.walkId} active={active} onStop={() => onStop(screen.walkId)} />
      </View>
    );
  }
  if (screen.kind === 'result') {
    return (
      <View style={[styles.fill, pad]}>
        <Result walkId={screen.walkId} onClose={() => setScreen({ kind: 'idle' })} />
      </View>
    );
  }
  return (
    <View style={[styles.fill, pad]}>
      <Idle
        key={version}
        onStart={onStart}
        onOpen={(id) => setScreen({ kind: 'result', walkId: id })}
      />
    </View>
  );
}

function Idle({ onStart, onOpen }: { onStart: () => void; onOpen: (id: number) => void }) {
  const list = useMemo(() => db.walks(), []);
  return (
    <ScrollView contentContainerStyle={styles.idle}>
      <Pressable onPress={onStart} style={styles.circle} hitSlop={20} />
      <View style={styles.list}>
        {list.map((w) => (
          <Pressable key={w.id} onPress={() => onOpen(w.id)} style={styles.row}>
            <Text style={styles.rowText}>{rowLine(w)}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function rowLine(w: db.Walk): string {
  const s = summarize(db.points(w.id));
  return `${when(w.started_at)}   ${formatDuration((w.ended_at ?? w.started_at) - w.started_at)}   ${formatDistance(s.distanceM)}   끊김 ${s.gapCount}`;
}

function when(t: number): string {
  const d = new Date(t);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

function Recording({ walkId, active, onStop }: { walkId: number; active: boolean; onStop: () => void }) {
  const [pts, setPts] = useState<Pt[]>(() => db.points(walkId));
  const [now, setNow] = useState(Date.now());
  const startedAt = useRef(db.walk(walkId)?.started_at ?? Date.now()).current;

  // 화면이 켜져 있을 때만 다시 읽는다. 잠긴 동안은 저장만 하고 화면 일은 하지 않는다.
  useEffect(() => {
    if (!active) return;
    setPts(db.points(walkId));
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const read = setInterval(() => setPts(db.points(walkId)), 3000);
    return () => {
      clearInterval(tick);
      clearInterval(read);
    };
  }, [active, walkId]);

  return (
    <View style={styles.fill}>
      <WalkMap points={pts} style={styles.recMap} />
      <View style={styles.recBottom}>
        <Text style={styles.timer}>{formatDuration(now - startedAt)}</Text>
        <Pressable onPress={onStop} style={styles.square} hitSlop={20} />
      </View>
    </View>
  );
}

function Result({ walkId, onClose }: { walkId: number; onClose: () => void }) {
  const w = db.walk(walkId);
  const pts = useMemo(() => db.points(walkId), [walkId]);
  const s = useMemo(() => summarize(pts), [pts]);
  const ph = useMemo(() => db.photos(walkId), [walkId]);
  if (!w) return null;
  const dur = (w.ended_at ?? w.started_at) - w.started_at;
  const access =
    w.photo_access === 'limited' ? '  일부만 허락됨' : w.photo_access === 'none' ? '  허락 안 됨' : '';

  return (
    <View style={styles.fill}>
      <View style={styles.resultMapBox}>
        <WalkMap points={pts} style={styles.fill} />
        <Pressable onPress={onClose} style={styles.close} hitSlop={16}>
          <Text style={styles.closeText}>×</Text>
        </Pressable>
      </View>
      <View style={styles.stats}>
        <Text style={styles.date}>{when(w.started_at)} – {w.ended_at ? when(w.ended_at).split(' ')[1] : ''}</Text>
        <View style={styles.grid}>
          <Stat label="걸은 시간" value={formatDuration(dur)} />
          <Stat label="거리" value={formatDistance(s.distanceM)} />
          <Stat label="끊긴 횟수" value={`${s.gapCount}번`} strong={s.gapCount > 0} />
          <Stat label="가장 길게 끊김" value={s.gapCount ? formatDuration(s.longestGapMs) : '-'} strong={s.gapCount > 0} />
          <Stat label="배터리 시작" value={formatBattery(w.battery_start)} />
          <Stat label="배터리 끝" value={formatBattery(w.battery_end)} />
          <Stat label="위치 점" value={`${pts.length}개`} />
          <Stat label="사진" value={`${ph.length}장${access}`} />
        </View>
        {ph.length > 0 && (
          <ScrollView horizontal style={styles.photos} contentContainerStyle={styles.photosRow}>
            {ph.map((p) => (
              <Image key={p.id} source={{ uri: photoUri(p.path) }} style={styles.thumb} />
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, strong && { color: RED }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#fff' },
  idle: { alignItems: 'center', paddingTop: 72, paddingBottom: 40 },
  circle: { width: 96, height: 96, borderRadius: 48, backgroundColor: RED },
  list: { alignSelf: 'stretch', marginTop: 56, paddingHorizontal: 24 },
  row: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ddd' },
  rowText: { fontSize: 15, color: '#111', fontVariant: ['tabular-nums'] },
  recMap: { flex: 1 },
  recBottom: { alignItems: 'center', paddingVertical: 28 },
  timer: { fontSize: 44, fontWeight: '300', color: '#111', fontVariant: ['tabular-nums'], marginBottom: 24 },
  square: { width: 72, height: 72, backgroundColor: RED },
  resultMapBox: { flex: 1 },
  close: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 24, lineHeight: 26, color: '#111' },
  stats: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
  date: { fontSize: 13, color: '#777', marginBottom: 6, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  stat: { width: '50%', paddingVertical: 7 },
  statLabel: { fontSize: 12, color: '#777' },
  statValue: { fontSize: 20, color: '#111', marginTop: 2, fontVariant: ['tabular-nums'] },
  photos: { marginTop: 8, flexGrow: 0 },
  photosRow: { gap: 6 },
  thumb: { width: 64, height: 64, backgroundColor: '#eee' },
});
