// 基本計画の改定（案）のページ（pages/21-seiki-vision/kaitei/index.astro）の「前の変更・次の変更」。札の吹き出しは scripts/pop-toggle.ts。
//  - 変わる所は、data-run の同じかたまりを1つの所とする（lib/kaitei.ts の changeRuns）。表示の切り替えで隠れたかたまりは飛ばし、
//    所の中で見えている最初のかたまりへ移る（改定（案）だけでは、消すだけの所は数えない）
//  - 移った先のかたまりに印（here）を付けてフォーカスを移し、「変わる所 3 / 120」を知らせる（role="status"。スマホの幅では「変わる所」を読み上げだけにする）
//  - 上に貼り付いた切り替えの箱の下に来るように動かす。同じ所の近くはなめらかに、動きを減らす設定ではすぐ移る
//  - 動いている途中は、画面の位置ではなく向かっている先（goal）を基準に、次の所と番号を決める。続けて押したら、なめらかな動きを
//    やり直さずにすぐ移る（途中の位置から探すと、同じ所へ向かい直してかくつくため）
//  - 下に貼り付く行は、本文の箱が画面に入るまで隠す（off）
//  - 「左右に並べて」を選んだまま 900px 以下に狭めたら、「変更を重ねて」に戻す
import { moving } from './motion.ts';

const doc = document.querySelector<HTMLElement>('.kt-doc');
const prev = doc?.querySelector<HTMLButtonElement>('.kt-go-prev');
const next = doc?.querySelector<HTMLButtonElement>('.kt-go-next');
const pos = doc?.querySelector<HTMLElement>('.kt-pos-n');
if (doc && prev && next && pos) {
  const tools = doc.querySelector<HTMLElement>('.kt-tools');
  const body = doc.querySelector<HTMLElement>('.kt-body');
  const bar = doc.querySelector<HTMLElement>('.kt-jump');
  const blocks = [...doc.querySelectorAll<HTMLElement>('.kt-b[data-run]')];

  // 見えている所の頭のかたまり（所の順）
  const stops = () => {
    const out: HTMLElement[] = [];
    let last = '';
    for (const b of blocks) {
      if (b.dataset.run === last || !b.getClientRects().length) continue;
      last = b.dataset.run!;
      out.push(b);
    }
    return out;
  };
  // 読んでいる位置の線（貼り付いた切り替えの箱の下の端。貼り付かないスマホの幅では画面の上）
  const line = () => {
    const r = tools?.getBoundingClientRect();
    return r && getComputedStyle(tools!).position === 'sticky' && r.top <= 1 ? r.bottom + 16 : 16;
  };
  // いまの所の番号（線より上に頭がある最後の所。まだ無ければ 0）
  const currentIndex = (list: HTMLElement[]) => {
    const y = line() + 4;
    let i = 0;
    for (const [k, b] of list.entries()) if (b.getBoundingClientRect().top <= y) i = k + 1;
    return i;
  };
  let here: HTMLElement | null = null;
  let goal: HTMLElement | null = null;
  let settle = 0;
  const arrive = () => {
    clearTimeout(settle);
    goal = null;
    update();
  };
  // スクロールが 150ms 止まったら着いたとみなす
  const waitArrive = () => {
    clearTimeout(settle);
    settle = window.setTimeout(arrive, 150);
  };
  const update = () => {
    const list = stops();
    const i = goal ? list.indexOf(goal) + 1 : currentIndex(list);
    const y = line();
    prev.disabled = goal ? i <= 1 : !list.some((b) => b.getBoundingClientRect().top < y - 4);
    next.disabled = goal ? i >= list.length : !list.some((b) => b.getBoundingClientRect().top > y + 4);
    pos.textContent = i ? `${i} / ${list.length}` : `${list.length}か所`;
    // 本文の箱の頭が画面の下の端近くに来るまでは、下に貼り付く行を出さない
    bar?.classList.toggle('off', !!body && body.getBoundingClientRect().top > innerHeight - 160);
  };
  const go = (dir: 1 | -1) => {
    const list = stops();
    const y = line();
    const again = !!goal;
    const target = goal ? list[list.indexOf(goal) + dir]
      : dir > 0
      ? list.find((b) => b.getBoundingClientRect().top > y + 4)
      : [...list].reverse().find((b) => b.getBoundingClientRect().top < y - 4);
    if (!target) return;
    here?.classList.remove('here');
    here = target;
    target.classList.add('here');
    target.tabIndex = -1;
    const top = target.getBoundingClientRect().top - y;
    window.scrollBy({ top, behavior: !again && moving() && Math.abs(top) < innerHeight * 2 ? 'smooth' : 'instant' });
    target.focus({ preventScroll: true });
    goal = target;
    waitArrive();
    update();
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));

  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  };
  window.addEventListener('scroll', () => {
    if (goal) waitArrive();
    queue();
  }, { passive: true });
  // 自分でスクロールし始めたら、向かっていた先は忘れる
  for (const ev of ['wheel', 'touchmove']) window.addEventListener(ev, () => { if (goal) arrive(); }, { passive: true });
  doc.addEventListener('change', () => { goal = null; here?.classList.remove('here'); here = null; queue(); });
  update();
}

// 「左右に並べて」は 900px より広いときだけ選べる。選んだまま狭めたら「変更を重ねて」に戻す（選んでいる印と表示をそろえる）
const narrow = matchMedia('(max-width: 900px)');
const toMerged = () => {
  const split = document.querySelector<HTMLInputElement>('#kt-v-split');
  const both = document.querySelector<HTMLInputElement>('#kt-v-both');
  if (!narrow.matches || !split?.checked || !both) return;
  both.checked = true;
  both.dispatchEvent(new Event('change', { bubbles: true }));
};
narrow.addEventListener('change', toMerged);
toMerged();
