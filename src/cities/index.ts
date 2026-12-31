// 街の台帳。src/cities/<街>/index.ts を置くだけで、ここに加わる（ほかのファイルは直さなくてよい）。
// 名前が _ で始まる街は、試験と、?sample を付けて開いたときだけ読む見本。
import { addMob } from '../characters/coat';
import { setCatVoice } from '../audio/voice';
import { KNOWN } from '../core/registry';
import { CITIES, type City } from '../data/cities';
import { FOES } from '../data/foes';
import { FINDS } from '../data/rome';
import { STORY_GAMES } from '../data/storyGames';
import { NAMES } from '../ui/talk';
import { LIGHTS } from '../world/lights';
import type { CityDef, Find } from './types';

type Files = Record<string, { city: CityDef }>;
const files: Files = import.meta.glob<{ city: CityDef }>(['./*/index.ts', '!./_*/index.ts'], { eager: true });
// 公開する組み立て（--mode artifact）には、見本を入れない
if (import.meta.env.MODE !== 'artifact' && (import.meta.env.MODE === 'test' || /[?&]sample\b/.test(globalThis.location?.search ?? ''))) Object.assign(files, import.meta.glob<{ city: CityDef }>('./_*/index.ts', { eager: true }));
export const CITY = new Map<string, CityDef>();
if (files['./_sample/index.ts'] && import.meta.env.MODE !== 'test') CITIES.push({ no: 9, id: '_sample', name: '見本', latin: 'Prova', friend: 'ルカ', shade: 'luca', lon: 14, lat: 42.4, wait: [['用意しています…', 'もうすこしです。'], ['見本を、ならべています…', 'こわれものです。'], ['まだ、名前がありません。', 'つけても、いいですよ。']] });

for (const { city: c } of Object.values(files)) {
  CITY.set(c.id, c);
  KNOWN.cities.add(c.id);
  Object.assign(LIGHTS, c.lights);
  for (const k of c.cats) {
    addMob({ id: k.id, base: k.base, coat: k.coat });
    setCatVoice(k.id, k.voice ?? 1);
  }
  for (const f of c.foes) {
    FOES[f.id] = { ...f, city: c.id };
    NAMES[f.id] = f.name;
    KNOWN.foes.add(f.id);
  }
  Object.assign(STORY_GAMES, c.games);
}

/** 旅の順に並べた、いま遊べる街。見本の街は、いちばん後ろ */
export const ROUTE: readonly string[] = ['roma', ...CITIES.filter((c) => CITY.has(c.id)).map((c) => c.id), ...[...CITY.keys()].filter((id) => !CITIES.some((c) => c.id === id))];
export const cityName = (id: string): string => CITIES.find((c) => c.id === id)?.name ?? CITY.get(id)?.areas[CITY.get(id)!.arrive.area].name[0] ?? id;
/** 手帳の頁 */
export const findsOf = (id: string): readonly Find[] => (id === 'roma' ? FINDS : (CITY.get(id)?.finds ?? []));
/** つぎの停車駅。まだ作られていない街でも返す（遊べるかは CITY.has で） */
export const nextStop = (id: string): City | null => CITIES[CITIES.findIndex((c) => c.id === id) + 1] ?? null;
