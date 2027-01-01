import { phrase } from './phrase';

type Child = Node | string | number | null | undefined | false | Child[];
type Props = {
  class?: string;
  on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
  style?: Partial<CSSStyleDeclaration> | Record<string, string>;
  data?: Record<string, string>;
  html?: string;
} & Record<string, unknown>;

/** 小さな DOM の組み立て道具。文字は必ず textContent として入る */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (props)
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v as string;
      else if (k === 'on') for (const [n, f] of Object.entries(v as object)) e.addEventListener(n, f as EventListener);
      else if (k === 'style') for (const [n, s] of Object.entries(v as Record<string, string>)) n.startsWith('--') ? e.style.setProperty(n, s) : ((e.style as unknown as Record<string, string>)[n] = s);
      else if (k === 'data') Object.assign(e.dataset, v);
      else if (k === 'html') e.innerHTML = v as string; // 自前の図形だけに使う
      else if (k in e && typeof v !== 'string') (e as unknown as Record<string, unknown>)[k] = v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
  add(e, kids);
  return e;
}
export function add(e: Element, kids: Child[]): void {
  for (const c of kids) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) add(e, c);
    else e.append(c instanceof Node ? c : String(c));
  }
}
/** 小さな説明文。文節の切れ目でだけ折り返す */
export const note = (text: string, style?: Record<string, string>): HTMLParagraphElement => h('p', { class: 'note', style }, phrase(text));
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const I = (d: string, fill = false): string =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;

export const ICONS = {
  menu: I('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: I('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  next: I('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'),
  gear: I('<circle cx="12" cy="12" r="3.2"/><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M18.2 5.8l-1.7 1.7M7.5 16.5l-1.7 1.7"/>'),
  home: I('<path d="M3.5 11.5L12 4.500l8.500 7M6 10v9.500h12V10M12 11.500v5M9.500 14h5"/>'),
  book: I('<path d="M12 6.6C10.2 5 7.4 4.6 4 4.9v13c3.4-.3 6.200.1 8 1.700 1.800-1.600 4.600-2 8-1.700v-13c-3.400-.3-6.200.1-8 1.700zM12 6.600V19.500"/>'),
  ball: I('<circle cx="12" cy="12" r="8.6"/><path d="M12 8.300l3.500 2.600-1.300 4.100H9.800l-1.300-4.100zM12 8.300V3.600M15.500 10.900l4.700-1.400M14.200 15l2.900 4M9.800 15l-2.900 4M8.500 10.900L3.800 9.500"/>'),
  pawn: I('<path d="M12 2.800a4 4 0 0 1 2.500 7.100c.9.300 1.400.700 1.400 1.200 0 .6-.8.9-1.500 1 .3 2.600 1.100 4.200 2.700 5.500H6.900c1.600-1.300 2.400-2.900 2.700-5.500-.7-.1-1.500-.4-1.500-1 0-.5.5-.9 1.400-1.200A4 4 0 0 1 12 2.800zM6 18.700h12c.8 0 1.300.6 1.300 1.300v1.200H4.700V20c0-.7.5-1.300 1.300-1.300z"/>', true),
  bulb: I('<path d="M9 18h6M10 21h4M8.300 14.600A6.300 6.300 0 1 1 15.700 14.600c-.7.6-1 1.200-1 2H9.300c0-.8-.3-1.400-1-2z"/>'),
  eye: I('<path d="M2.800 12S6.200 5.800 12 5.800 21.200 12 21.200 12 17.800 18.200 12 18.200 2.800 12 2.800 12z"/><circle cx="12" cy="12" r="2.800"/>'),
  undo: I('<path d="M8.500 5L4 9.500 8.500 14M4.500 9.500H14a5.500 5.500 0 0 1 0 11h-3"/>'),
  flag: I('<path d="M6 21V4M6 4.500c4-2 7 2 12 0v9c-5 2-8-2-12 0"/>'),
  cube: I('<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>'),
  grid: I('<rect x="4" y="4" width="16" height="16" rx="2.500"/><path d="M4 12h16M12 4v16"/>'),
  play: I('<path d="M7 4.500v15l13-7.500z"/>', true),
  check: I('<path d="M5 12.500l4.500 4.500L19 7.500"/>'),
  lock: I('<rect x="5" y="11" width="14" height="9.500" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  paw: I('<ellipse cx="12" cy="15.700" rx="4.700" ry="3.900"/><ellipse cx="5.500" cy="11" rx="1.900" ry="2.500"/><ellipse cx="9.600" cy="7" rx="2" ry="2.700"/><ellipse cx="14.400" cy="7" rx="2" ry="2.700"/><ellipse cx="18.500" cy="11" rx="1.900" ry="2.500"/>', true),
  ticket: I('<path d="M3.500 8.500a2 2 0 0 0 2-2h13a2 2 0 0 0 2 2v2a1.800 1.800 0 0 0 0 3.500v2a2 2 0 0 0-2 2h-13a2 2 0 0 0-2-2v-2a1.800 1.800 0 0 0 0-3.500zM14.500 6.500v11"/>'),
  clock: I('<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'),
  school: I('<path d="M2.500 9.500L12 5l9.500 4.500L12 14zM6.500 11.500V16c3.300 2.400 7.700 2.400 11 0v-4.500M21.500 9.500V15"/>'),
  skip: I('<path d="M5 5.500v13l8-6.500zM13 5.500v13l8-6.500z"/>', true),
  hand: I('<path d="M7.500 12.500V6.200a1.500 1.500 0 0 1 3 0V11M10.500 10.500V4.600a1.500 1.500 0 0 1 3 0v5.900M13.500 10.500V5.900a1.500 1.500 0 0 1 3 0v6.600M16.500 11.500V9.400a1.500 1.500 0 0 1 3 0v5.100c0 3.700-2.700 6.300-6.300 6.300-3 0-4.500-1.200-6.100-3.600L4.300 13.500c-.9-1.500.9-2.800 2.100-1.500l1.100 1.200"/>'),
  talk: I('<path d="M4 5.500h16v10.500h-8.500L7 20v-4H4z"/>'),
  search: I('<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/>'),
  radio: I('<rect x="3.2" y="9" width="17.6" height="11" rx="2.6"/><circle cx="8.8" cy="14.5" r="2.6"/><path d="M14.4 12.6h3.200M14.400 16.400h3.200M7.500 9L16.500 3.800"/>'),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="2.500"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  gauge: I('<path d="M4 17a8.500 8.500 0 1 1 16 0M12 15l4-5.500"/>'),
} as const;
export type IconName = keyof typeof ICONS;
export const icon = (n: IconName, cls = ''): HTMLSpanElement => h('span', { class: `ic ${cls}`, html: ICONS[n] });

/** 押しやすいボタン。二度押しで同じ処理が重ならないよう、短い間だけ受け付けを止める */
export function button(label: Child, o: { class?: string; icon?: IconName; onTap: () => void; aria?: string; disabled?: boolean; id?: string; sfx?: string }): HTMLButtonElement {
  let last = 0;
  const b = h('button', { class: `btn ${o.class ?? ''}`, type: 'button', 'aria-label': o.aria, id: o.id }, o.icon ? icon(o.icon) : null, label ? h('span', { class: 'lb' }, label) : null);
  b.disabled = !!o.disabled;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const now = performance.now();
    if (now - last < 260) return;
    last = now;
    uiSound(o.sfx ?? 'ui_tap');
    o.onTap();
  });
  return b;
}

/** 現れたばかりの窓に付ける印。guardTaps が、ごく短い間だけ押しても効かないようにする */
export const fresh = (): Record<string, string> => ({ born: String(Math.round(performance.now())) });
const GRACE = 260;

/**
 * 誤タップよけ。指を離したあとに届くクリックが、いま現れたばかりのボタンまで押してしまうのを防ぐ。
 * （盤のマスを押した指の真下に窓が開くと、同じ一押しで窓の中まで押されてしまう）
 */
export function guardTaps(win: Window = window): void {
  let path: EventTarget[] = [], at = 0;
  win.addEventListener('pointerdown', (e) => {
    path = e.composedPath();
    at = performance.now();
  }, true);
  win.addEventListener('click', (e) => {
    // キーボードからの決定（detail 0）と、プログラムからのクリックはそのまま通す
    if (!e.isTrusted || e.detail === 0 || !(e.target instanceof Element)) return;
    const hit = e.target.closest('button, a, input, textarea') ?? e.target;
    const born = Number(e.target.closest<HTMLElement>('[data-born]')?.dataset.born ?? -1e9);
    if (path.includes(hit) && at - born > GRACE) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
}

/** 画面の部品から音を鳴らす口。app.ts が本物の音に差し替える */
export let uiSound: (name: string) => void = () => undefined;
export const setUiSound = (f: (name: string) => void): void => {
  uiSound = f;
};

/** 動きを付けて取り除く */
export function leave(e: HTMLElement, ms = 180): Promise<void> {
  if (!e.isConnected) return Promise.resolve();
  e.classList.add('leave');
  return wait(ms).then(() => e.remove());
}
