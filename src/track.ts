// 길 계산. 화면과 가짜 기록 시험이 같이 쓴다. 폰 기능(위치·DB)에 기대지 않는다.

export type Pt = { t: number; lat: number; lon: number };

/** 이웃한 두 점이 이만큼 넘게 벌어지고 */
export const GAP_MS = 60_000;
/** 이만큼 넘게 떨어져 있으면 '끊김'. 안쪽이면 서 있던 것 (아이폰은 멈추면 위치를 안 보낸다) */
export const GAP_M = 50;
/** 다듬을 때 앞뒤로 보는 점 수 (앞 5 + 뒤 5 = 10개) */
export const SMOOTH_HALF = 5;
/** 다듬은 점이 이만큼 넘게 움직였을 때만 거리에 더한다 */
export const STEP_M = 10;

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

export function meters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isGap(a: Pt, b: Pt): boolean {
  return b.t - a.t > GAP_MS && meters(a, b) > GAP_M;
}

/** 끊긴 곳에서 나눈 조각들. 끊긴 구간은 [앞 점, 뒷 점]으로 따로 돌려준다. */
export function split(points: Pt[]): { pieces: Pt[][]; gaps: [Pt, Pt][] } {
  const pieces: Pt[][] = [];
  const gaps: [Pt, Pt][] = [];
  let cur: Pt[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (cur.length && isGap(cur[cur.length - 1], p)) {
      gaps.push([cur[cur.length - 1], p]);
      pieces.push(cur);
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length) pieces.push(cur);
  return { pieces, gaps };
}

/** 앞뒤 점의 평균으로 다듬은 점. 저장된 점은 그대로 두고 계산에만 쓴다. */
export function smooth(piece: Pt[]): Pt[] {
  const n = piece.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const from = Math.max(0, i - SMOOTH_HALF);
    const to = Math.min(n - 1, i + SMOOTH_HALF);
    let lat = 0;
    let lon = 0;
    for (let j = from; j <= to; j++) {
      lat += piece[j].lat;
      lon += piece[j].lon;
    }
    const k = to - from + 1;
    out.push({ t: piece[i].t, lat: lat / k, lon: lon / k });
  }
  return out;
}

/** 한 조각의 거리: 다듬은 점이 10m 넘게 움직였을 때만 더한다. */
export function pieceDistance(piece: Pt[]): number {
  const s = smooth(piece);
  if (s.length < 2) return 0;
  let total = 0;
  let anchor = s[0];
  for (let i = 1; i < s.length; i++) {
    const d = meters(anchor, s[i]);
    if (d > STEP_M) {
      total += d;
      anchor = s[i];
    }
  }
  return total;
}

export type Summary = {
  distanceM: number;
  gapCount: number;
  longestGapMs: number;
  pieces: Pt[][];
  gaps: [Pt, Pt][];
};

export function summarize(points: Pt[]): Summary {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const { pieces, gaps } = split(sorted);
  let distanceM = 0;
  for (const p of pieces) distanceM += pieceDistance(p);
  let longestGapMs = 0;
  for (const [a, b] of gaps) longestGapMs = Math.max(longestGapMs, b.t - a.t);
  return { distanceM, gapCount: gaps.length, longestGapMs, pieces, gaps };
}

/** 끊긴 구간을 지도에 점선으로 그리려고 짧은 토막으로 나눈다. */
export function dashes(a: Pt, b: Pt, dashM = 12): { lat: number; lon: number }[][] {
  const len = meters(a, b);
  const steps = Math.max(2, Math.ceil(len / dashM));
  const out: { lat: number; lon: number }[][] = [];
  const at = (f: number) => ({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
  for (let i = 0; i < steps; i += 2) {
    out.push([at(i / steps), at(Math.min(1, (i + 1) / steps))]);
  }
  return out;
}

/** 점들이 화면 폭에 다 들어오는 지도 가운데와 확대 정도 */
export function fitCamera(
  points: { lat: number; lon: number }[],
  widthPx: number,
  heightPx: number
): { lat: number; lon: number; zoom: number } | null {
  if (!points.length) return null;
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const lat = (minLat + maxLat) / 2;
  const lon = (minLon + maxLon) / 2;
  const pad = 1.4;
  const lonSpan = Math.max((maxLon - minLon) * pad, 0.002);
  const mercY = (d: number) => Math.log(Math.tan(Math.PI / 4 + rad(d) / 2));
  const latSpanRad = Math.max((mercY(maxLat) - mercY(minLat)) * pad, 0.002 * (Math.PI / 180));
  const zLon = Math.log2((360 * widthPx) / (lonSpan * 256));
  const zLat = Math.log2((2 * Math.PI * heightPx) / (latSpanRad * 256));
  const zoom = Math.max(3, Math.min(18, Math.min(zLon, zLat)));
  return { lat, lon, zoom };
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(2)}km`;
}

/** iOS 17부터 앱은 5% 단위로만 안다. 0~1 값을 '약 85%'로. */
export function formatBattery(level: number | null): string {
  if (level == null || level < 0) return '알 수 없음';
  return `약 ${Math.round((level * 100) / 5) * 5}%`;
}
