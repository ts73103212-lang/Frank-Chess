import { canOffline, offline, type OfflineState } from '../core/offline';
import type { App } from '../game/app';
import { button, h, note } from './dom';
import { openTransfer, sheet } from './menus';
import { phrase } from './phrase';

const mb = (bytes: number): string => (bytes && bytes < 1e6 ? '1' : String(Math.round(bytes / 1e6)));
const percent = (s: OfflineState): number => (s.total ? Math.min(100, Math.floor((s.done / s.total) * 100)) : 0);
export const READY = 'ぜんぶ入りました。機内モードでも遊べます。';

/** 題名のボタンの文字。保存中は進みぐあい、新しい版があれば、その知らせ */
export function flyLabel(s = offline.state): string {
  if (s.step === 'saving') return `保存中 ${percent(s)}%`;
  if (s.step === 'cut' || s.step === 'full') return '保存のつづき';
  if (s.update || s.step === 'reopen') return '新しい版があります';
  return '飛行機でも遊ぶ';
}

/** 開いている保存の画面。無ければ null */
let show: ((s: OfflineState) => void) | null = null;

/** 題名のボタンを押したときの仕事。この置き場所でできなければ、ボタンごと出さない */
export function flyFor(app: App): (() => void) | undefined {
  if (!canOffline()) return undefined;
  let was = offline.state.step;
  offline.onChange = (s) => {
    const chip = document.querySelector('#fly .lb');
    if (chip) chip.textContent = flyLabel(s);
    show?.(s);
    if (!show && was === 'saving' && s.step === 'ready') app.toast(READY);
    was = s.step;
  };
  void offline.check();
  return () => openFly(app);
}

/** iPhone と iPad は、アイコンとブラウザーで置き場所が別。アイコンから開いて保存しないと、飛行機で開けない */
function openFly(app: App): void {
  if ((navigator as { standalone?: boolean }).standalone !== false || ['ready', 'saving', 'reopen'].includes(offline.state.step)) return openSave(app);
  const sh = sheet(app, '飛行機でも遊ぶ'), d = app.save.data, moved = d.started || !!d.free;
  const steps = [
    ...(moved ? ['下の「引き継ぎコード」を押し、「書き出す」で、いまの記録をコピーする'] : []),
    'Safari の共有ボタン（四角から上向きの矢印）から「ホーム画面に追加」。「Webアプリとして開く」が出たら、オンのままにする',
    'ホーム画面に置いたアイコンから開く',
    ...(moved ? ['題名の「設定」→「引き継ぎコード」に貼り付けて、「読み込む」を押す'] : []),
    '題名の「飛行機でも遊ぶ」を押して、保存する',
  ];
  sh.body.append(
    h('p', null, phrase('iPhone・iPad では、先にアイコンを置いて、アイコンから開いて保存します。')),
    h('ol', { class: 'home-steps' }, ...steps.map((t) => h('li', null, phrase(t)))),
    moved ? button('引き継ぎコード', { class: 'paper wide', icon: 'copy', onTap: () => openTransfer(app) }) : '',
    note('アイコンとブラウザーは、置き場所が別です。ここで保存しても、アイコンからは遊べません。'),
    button('アイコンを使わず、ここに保存する', { class: 'text wide', id: 'fly-here', onTap: () => (sh.close(), openSave(app)) }),
  );
}

function openSave(app: App): void {
  const sh = sheet(app, '飛行機でも遊ぶ', { onClose: () => (show = null) });
  const say = h('p', { class: 'fly-say', role: 'status' }), fill = h('i'), bar = h('div', { class: 'fly-bar', role: 'progressbar', 'aria-label': '保存の進みぐあい', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill), count = h('p', { id: 'fly-count' }), tip = note('');
  const go = button('', { class: 'orange wide', id: 'fly-go', onTap: () => press() });
  const label = (t: string): void => void (go.querySelector('.lb') ?? go.appendChild(h('span', { class: 'lb' }))).replaceChildren(t);
  let press = (): void => undefined;
  sh.body.append(say, bar, count, tip);
  sh.foot.append(go);
  const start = () => void offline.save();
  const draw = (s: OfflineState): void => {
    const p = percent(s), left = mb(s.total - s.done), part = s.done > 0;
    const text = (a: string, b: string, c: string, f: () => void): void => {
      if (say.textContent !== phrase(a)) say.textContent = phrase(a);
      tip.textContent = phrase(b);
      label(c);
      press = f;
    };
    fill.style.width = `${p}%`;
    bar.setAttribute('aria-valuenow', String(p));
    bar.hidden = s.step === 'ready' || s.step === 'reopen' || (s.step === 'none' && !part);
    count.hidden = bar.hidden;
    count.textContent = `${mb(s.done)} / ${mb(s.total)} MB（${p}%）`;
    if (s.step === 'saving') text('保存しています…', '終わるまで、画面をつけたまま、ほかのアプリに移らずに待ってください。', 'とめる', () => offline.stop());
    else if (s.step === 'cut') text('とちゅうで止まりました。', `入った分は残っています。電波のよい所で押すと、つづきから始まります（のこり約${left}MB）。`, 'つづきから保存する', start);
    else if (s.step === 'full') text('端末の空きが足りません。', `あと約${left}MB いります。使わない写真やアプリを消してから、もう一度押してください。入った分は残っています。`, 'つづきから保存する', start);
    else if (s.step === 'ready') text(READY, '飛行機に乗る前に、一度、機内モードにして、開き直してみてください。', 'とじる', () => sh.close());
    else if (s.step === 'reopen') text('新しい版がそろいました。', '押すと、切り替えて開き直します。記録は、そのまま残ります。', '切り替える', () => void swap());
    else if (s.update) text(`新しい版があります（約${left}MB）。`, 'いまの版のままでも、電波なしで遊べます。Wi-Fi のある所がおすすめです。', part ? 'つづきから保存する' : '新しくする', start);
    else text(`ゲームをまるごと、この端末に保存します。通信量は、${part ? 'のこり' : ''}約${left}MB です。`, 'Wi-Fi のある所がおすすめです。保存すると、電波が無くても、ぜんぶの街で遊べます。', part ? 'つづきから保存する' : '保存を始める', start);
  };
  const swap = async (): Promise<void> => {
    if (!(await offline.reopen().catch(() => false))) tip.textContent = phrase('ほかにも、このゲームを開いている画面があります。ぜんぶ閉じてから、開き直してください。');
  };
  show = draw;
  draw(offline.state);
  void offline.check(true);
}
