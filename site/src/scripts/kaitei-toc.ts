// 基本計画の改定（案）の本文の目次（pages/21-seiki-vision/kaitei/index.astro の #kt-toc）。
//  - 下に貼り付く行のボタンに、いま読んでいる見出しを出す。押すと目次を開き、いまの見出しまでの段だけを広げておく
//  - 目次は、いま見えている見出しから開くたびに作る（表示と範囲の切り替えで見える見出しが変わり、HTML に全部を2度書くと重いため）
import { moving } from './motion.ts';

const doc = document.querySelector<HTMLElement>('.kt-doc');
const dialog = doc?.querySelector<HTMLDialogElement>('#kt-toc');
const opener = doc?.querySelector<HTMLButtonElement>('.kt-toc-open');

if (doc && dialog && opener) {
  const now = opener.querySelector<HTMLElement>('.kt-now')!;
  const tree = dialog.querySelector<HTMLElement>('.kt-tree')!;
  const partial = dialog.querySelector<HTMLElement>('.kt-toc-partial')!;
  const all = [...doc.querySelectorAll<HTMLElement>('.kt-h')];
  const levelOf = (h: HTMLElement) => Number(h.tagName.slice(1)) - 1;

  // 見出しの名前。直す見出しは改定（案）の名前にし、消す見出しは（削除）を添える
  const labelOf = (h: HTMLElement) => {
    const c = h.cloneNode(true) as HTMLElement;
    const gone = !!h.closest('.c-del');
    c.querySelectorAll(`.sr-only, .kt-oldmark, .head-pop-caret, .note${gone ? '' : ', del'}`).forEach((x) => x.remove());
    c.querySelectorAll('.kt-mark').forEach((x) => x.append(' '));
    return `${c.textContent!.replace(/\s+/g, ' ').trim()}${gone ? '（削除）' : ''}`;
  };

  let seen: HTMLElement[] | null = null;
  const heads = () => (seen ??= all.filter((h) => h.getClientRects().length));
  const current = () => {
    const list = heads();
    let lo = 0, hi = list.length - 1, hit = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].getBoundingClientRect().top <= 160) { hit = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return hit < 0 ? null : list[hit];
  };

  let shown: HTMLElement | null = null;
  const update = () => {
    const h = current();
    if (h === shown) return;
    shown = h;
    const chapter = h && h.closest('.kt-ch')!.querySelector<HTMLElement>('.kt-h.lv1');
    now.textContent = !h ? '' : h === chapter ? labelOf(h) : `${chapter!.querySelector('.kt-mark')?.textContent ?? ''} ${labelOf(h)}`;
  };

  const build = () => {
    const here = current();
    const root = document.createElement('ol');
    const stack: { level: number; li: HTMLLIElement }[] = [];
    for (const h of heads()) {
      const level = levelOf(h);
      while (stack.length && stack.at(-1)!.level >= level) stack.pop();
      const li = document.createElement('li');
      li.className = `lv${level}`;
      const a = document.createElement('a');
      a.href = `#${h.id}`;
      a.textContent = labelOf(h);
      if (h === here) a.setAttribute('aria-current', 'location');
      li.append(a);
      const parent = stack.at(-1)?.li;
      if (!parent) root.append(li);
      else {
        let ol = parent.querySelector<HTMLOListElement>(':scope > ol');
        if (!ol) {
          const b = document.createElement('button');
          b.type = 'button';
          b.setAttribute('aria-label', `${parent.querySelector('a')!.textContent}の中の見出し`);
          ol = document.createElement('ol');
          parent.append(b, ol);
          setOpen(parent, levelOf(h) === 2);
        }
        ol.append(li);
      }
      stack.push({ level, li });
    }
    tree.replaceChildren(root);
    for (let li = tree.querySelector('[aria-current]')?.closest('li'); li; li = li.parentElement?.closest('li')) setOpen(li, true);
    partial.hidden = heads().length === all.length || !doc.querySelector<HTMLInputElement>('#kt-r-changed')?.checked;
  };
  const setOpen = (li: HTMLElement, on: boolean) => {
    const b = li.querySelector<HTMLButtonElement>(':scope > button');
    const ol = li.querySelector<HTMLOListElement>(':scope > ol');
    if (!b || !ol) return;
    b.setAttribute('aria-expanded', String(on));
    ol.hidden = !on;
  };
  const reveal = () => {
    const a = tree.querySelector<HTMLElement>('[aria-current]');
    a?.scrollIntoView({ block: 'center', behavior: 'instant' });
    (a ?? tree.querySelector('a'))?.focus({ preventScroll: true });
  };

  opener.addEventListener('click', () => {
    build();
    dialog.showModal();
    document.documentElement.style.overflow = 'hidden';
    reveal();
  });
  dialog.addEventListener('close', () => { document.documentElement.style.overflow = ''; });
  dialog.querySelector('.kt-toc-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    // 目次の外（背景）を押したら閉じる
    if (t === dialog) return dialog.close();
    const toggle = t.closest<HTMLButtonElement>('.kt-tree button');
    if (toggle) return setOpen(toggle.parentElement!, toggle.getAttribute('aria-expanded') !== 'true');
    const a = t.closest<HTMLAnchorElement>('.kt-tree a');
    const h = a && document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!a || !h) return;
    e.preventDefault();
    dialog.close();
    history.pushState(null, '', a.hash);
    // 遠くの見出しへは、動きが長くなるのですぐ移る
    const near = Math.abs(h.getBoundingClientRect().top) < innerHeight * 2;
    h.scrollIntoView({ behavior: moving() && near ? 'smooth' : 'instant' });
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  });
  dialog.querySelector('.kt-toc-all')!.addEventListener('click', () => {
    const range = doc.querySelector<HTMLInputElement>('#kt-r-all')!;
    const here = current();
    const before = here?.getBoundingClientRect().top ?? 0;
    range.checked = true;
    range.dispatchEvent(new Event('change', { bubbles: true }));
    // 前の段落が出てきたぶんずれるので、読んでいた見出しを同じ高さに戻す
    if (here) window.scrollBy({ top: here.getBoundingClientRect().top - before, behavior: 'instant' });
    build();
    reveal();
  });

  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  };
  window.addEventListener('scroll', queue, { passive: true });
  doc.addEventListener('change', () => { seen = null; shown = null; queue(); });
  // 900px を境に選べる表示が変わる（scripts/kaitei.ts）
  window.addEventListener('resize', () => { seen = null; queue(); });
  update();
}
