// 걷는 동안 찍은 사진만 가져와 앱 폴더에 복사한다. 예전 사진은 가져오지 않는다.
import { Directory, File, Paths } from 'expo-file-system';
import {
  Asset,
  AssetField,
  MediaSubtype,
  MediaType,
  Query,
  requestPermissionsAsync,
} from 'expo-media-library';

import * as db from './db';

/** 사진첩 허락 상태: 'all' | 'limited' | 'none' */
export async function askPhotos(): Promise<'all' | 'limited' | 'none'> {
  try {
    const r = await requestPermissionsAsync(false);
    if (!r.granted) return 'none';
    return r.accessPrivileges === 'limited' ? 'limited' : 'all';
  } catch {
    return 'none';
  }
}

const toMs = (v: number | null) => (v == null ? null : v < 100_000_000_000 ? v * 1000 : v);

function folder(walkId: number): Directory {
  const d = new Directory(Paths.document, 'photos', String(walkId));
  d.create({ intermediates: true, idempotent: true });
  return d;
}

/** 시작과 멈춤 사이에 찍은 사진(화면 캡처 제외)을 복사하고 장수를 돌려준다. */
export async function collect(walkId: number, from: number, to: number): Promise<number> {
  const list = await new Query()
    .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
    .gte(AssetField.CREATION_TIME, from)
    .lte(AssetField.CREATION_TIME, to)
    .orderBy(AssetField.CREATION_TIME)
    .exeForMetadata();

  const dir = folder(walkId);
  for (const m of list) {
    const taken = toMs(m.creationTime);
    // 한 번 더 거른다: 시각을 모르거나 범위 밖이면, 화면 캡처면 뺀다.
    if (taken == null || taken < from || taken > to) continue;
    if (m.mediaSubtypes?.includes(MediaSubtype.SCREENSHOT)) continue;
    try {
      const uri = await new Asset(m.id).getUri();
      const src = new File(uri);
      const ext = src.extension || '.jpg';
      const name = `${taken}-${m.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}${ext}`;
      const dest = new File(dir, name);
      if (!dest.exists) await src.copy(dest);
      db.addPhoto(walkId, m.id, `photos/${walkId}/${name}`, taken);
    } catch {
      // iCloud에만 있는 사진 등 못 가져온 것은 건너뛴다.
    }
  }
  return db.photos(walkId).length;
}

/** 저장된 상대 경로를 지금 앱 폴더의 주소로 (앱을 다시 설치하면 폴더 주소가 바뀌기 때문) */
export function photoUri(path: string): string {
  return new File(Paths.document, path).uri;
}
