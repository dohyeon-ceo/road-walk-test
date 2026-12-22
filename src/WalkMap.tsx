// 애플 지도 위에 길을 그린다. 끊긴 곳은 회색 점선.
import { AppleMaps } from 'expo-maps';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { dashes, fitCamera, summarize, type Pt } from './track';

export const RED = '#E5191C';

export function WalkMap({ points, style }: { points: Pt[]; style?: ViewStyle }) {
  const ref = useRef<AppleMaps.MapView>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const polylines = useMemo(() => {
    const { pieces, gaps } = summarize(points);
    const lines: { id: string; coordinates: { latitude: number; longitude: number }[]; color: string; width: number }[] = [];
    pieces.forEach((piece, i) => {
      if (piece.length < 2) return;
      lines.push({
        id: `p${i}`,
        coordinates: piece.map((p) => ({ latitude: p.lat, longitude: p.lon })),
        color: RED,
        width: 5,
      });
    });
    gaps.forEach(([a, b], i) => {
      dashes(a, b).forEach((d, j) => {
        lines.push({
          id: `g${i}-${j}`,
          coordinates: d.map((p) => ({ latitude: p.lat, longitude: p.lon })),
          color: '#8A8A8A',
          width: 3,
        });
      });
    });
    return lines;
  }, [points]);

  const camera = useMemo(() => {
    if (!size.w) return null;
    const c = fitCamera(points, size.w, size.h);
    return c ? { coordinates: { latitude: c.lat, longitude: c.lon }, zoom: c.zoom } : null;
  }, [points, size]);

  const last = useRef('');
  useEffect(() => {
    if (!camera) return;
    const key = `${camera.coordinates.latitude.toFixed(5)},${camera.coordinates.longitude.toFixed(5)},${camera.zoom.toFixed(2)}`;
    if (key === last.current) return;
    last.current = key;
    ref.current?.setCameraPosition(camera).catch(() => {});
  }, [camera]);

  return (
    <View
      style={[styles.box, style]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <AppleMaps.View
        ref={ref}
        style={StyleSheet.absoluteFill}
        cameraPosition={camera ?? undefined}
        polylines={polylines}
        uiSettings={{
          compassEnabled: false,
          myLocationButtonEnabled: false,
          scaleBarEnabled: false,
          togglePitchEnabled: false,
        }}
        properties={{ isMyLocationEnabled: false, selectionEnabled: false }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#F2F2F2', overflow: 'hidden' },
});
