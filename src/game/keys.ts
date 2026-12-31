// 城の門に、七つの駒をはめる場面。1つはめるたびに、友だちの顔とひとことと、音が1つ。
// 音は旅の順に1段ずつ上がる（Re から高い Do）。足りない、はじめの Do は、フランクの首の白いポーンが鳴らす。
import { CHEERS, ONE_MORE } from '../data/finale';
import { pieceIcon } from '../match/board2d';
import type { PieceType } from '../chess/types';
import { fresh, h, leave, wait } from '../ui/dom';
import { phrase } from '../ui/phrase';
import { faceUrl, NAMES, preloadFaces } from '../ui/talk';
import { PIECES } from '../world/gate';
import type { App } from './app';

const PIECE_WORD: Record<string, string> = { r: 'ルーク', n: 'ナイト', b: 'ビショップ', p: 'ポーン', k: 'キング', q: 'クイーン' };

export async function setKeys(app: App): Promise<void> {
  const { props, audio } = app, says = h('div', { class: 'cheer-at' }), slot = h('div', { class: 'keys-put' });
  preloadFaces(CHEERS.map((c) => c.who));
  await props.holdPieces();
  app.ui.append(says, slot);
  let said: HTMLElement | null = null;
  /** 押してもらうまで待つ */
  const ask = (type: string, color: string, label: string, id: string) =>
    new Promise<void>((done) => {
      const b = h('button', { type: 'button', class: 'key-btn', id, data: fresh(), style: { '--c': color }, on: { click: () => (b.setAttribute('disabled', ''), void leave(b, 160), done()) } }, pieceIcon(type as PieceType, 'w'), h('b', null, label));
      slot.append(b);
    });
  try {
    for (const [i, c] of CHEERS.entries()) {
      const [type, color] = PIECES[i];
      await ask(type, color, `${NAMES[c.who]}の${PIECE_WORD[type]}`, `key-${i}`);
      if (said) void leave(said, 200);
      await props.putPiece(i);
      audio.sfx('floor_note', { index: i + 1, gain: 1.25 });
      app.blip(c.who, { gain: 0.8 });
      said = h('div', { class: 'cheer', role: 'status', style: { '--c': color } }, h('img', { src: faceUrl(c.who, c.face), alt: '' }), h('p', null, h('small', null, NAMES[c.who]), phrase(c.text)));
      says.append(said);
      await wait(650);
    }
    await wait(1100);
    if (said) void leave(said, 200);
    await wait(500);
    await app.converse(ONE_MORE);
    await ask('p', '#f4b63f', '白いポーン', 'key-7');
    // はじめの Do。それから、旅の8段が、ひとつながりに鳴る
    audio.sfx('floor_note', { index: 0, gain: 1.5 });
    app.vibrate(30);
    await wait(1300);
    for (let i = 0; i < 8; i++) {
      audio.sfx('floor_note', { index: i, gain: 1 + 0.05 * i });
      props.shinePieces((i + 1) / 8);
      await wait(190);
    }
    audio.sfx('floor_promote', { delay: 0.05 });
    await wait(900);
  } finally {
    says.remove();
    slot.remove();
  }
}
