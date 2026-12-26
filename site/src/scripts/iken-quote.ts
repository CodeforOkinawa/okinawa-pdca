// 基本計画の改定（案）の本文で文を選ぶと、選んだ所の下に「引用して意見を書く」「引用をコピー」を出す（pages/21-seiki-vision/kaitei/index.astro の #kt-quote）。
//  - 指で選ぶ端末では、選んだ所のそばに標準のメニュー（コピー・調べるなど。サイトからは消せない）が出るので、重ならないように画面の下に出し
//    （docked。そのあいだ「前の変更・次の変更」の行は隠す）、写すのは標準のメニューに任せる
//  - 引くのは改定（案）の文。重ねて見せている消す字は除く。消す字やいまの計画の文だけを選んだときは、それを断りを付けて引く
//  - 場所は、選んだ文のある段落のページと行（data-ref）。段落の中の何行目かまでは、データに無いので分からない
import { KAITEI_BOSHU, boshuState } from '../lib/iken.ts';
import { addQuote, joinPlaces, quoteLine, readDraft, writeDraft } from '../lib/iken-draft.ts';

const doc = document.querySelector<HTMLElement>('.kt-doc');
const body = doc?.querySelector<HTMLElement>('.kt-body');
const box = doc?.querySelector<HTMLElement>('#kt-quote');

if (doc && body && box) {
  const SKIP = '.sr-only, .kt-meta, .cellpop, .kt-pg, .kt-col-label, .kt-none, .kt-note, .note, .kt-oldmark, .kt-fig, .head-pop-caret';
  const OLD = 'del, .kt-split > .kt-col:first-child';
  const write = box.querySelector<HTMLButtonElement>('#kt-quote-write');
  const copy = box.querySelector<HTMLButtonElement>('#kt-quote-copy')!;
  const done = box.querySelector<HTMLElement>('#kt-quote-done')!;
  if (write) write.hidden = boshuState(KAITEI_BOSHU) !== 'open';
  const touch = matchMedia('(pointer: coarse)');

  interface Quote { place: string; line: string }
  let quote: Quote | null = null;
  let pressing = false;

  const read = (range: Range): Quote | null => {
    const parts: { block: HTMLElement; text: string; old: boolean }[] = [];
    for (const block of body.querySelectorAll<HTMLElement>('.kt-b[data-ref]')) {
      if (!range.intersectsNode(block) || !block.getClientRects().length) continue;
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        const el = node.parentElement!;
        if (!range.intersectsNode(node) || el.closest(SKIP) || !el.getClientRects().length) continue;
        const text = node.data.slice(node === range.startContainer ? range.startOffset : 0, node === range.endContainer ? range.endOffset : undefined);
        if (text.trim()) parts.push({ block, text, old: !!el.closest(OLD) });
      }
    }
    const now = parts.filter((p) => !p.old);
    const used = now.length ? now : parts;
    if (!used.length) return null;
    let text = '';
    used.forEach((p, i) => { text += (i && p.block !== used[i - 1].block ? '\u3000' : '') + p.text; });
    const notes = [...(now.length ? [] : ['いまの計画の文']), ...(window.era?.seireki ? ['年は西暦に直した表示'] : [])];
    return {
      place: joinPlaces(used[0].block.dataset.ref!, used.at(-1)!.block.dataset.ref!),
      line: quoteLine(text.replace(/\s*\n\s*/g, '').trim(), notes),
    };
  };

  const hide = () => {
    box.hidden = true;
    doc.classList.remove('quoting');
    quote = null;
  };
  const show = () => {
    const sel = getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) {
      // 押したあとの知らせは、フォーカスが箱の中にあるあいだ残す
      if (!pressing && !box.contains(document.activeElement)) hide();
      return;
    }
    const range = sel.getRangeAt(0);
    if (box.contains(range.commonAncestorContainer)) return;
    const next = range.intersectsNode(body) ? read(range) : null;
    if (!next) return hide();
    if (next.line !== quote?.line || next.place !== quote.place) done.textContent = '';
    quote = next;
    box.querySelector('.kt-quote-place')!.textContent = next.place;
    box.hidden = false;
    box.classList.toggle('docked', touch.matches);
    doc.classList.toggle('quoting', touch.matches);
    copy.hidden = touch.matches && !!write && !write.hidden;
    if (touch.matches) {
      box.style.top = box.style.left = '';
      return;
    }
    // 選んだ所の下に置く。下に貼り付く行に隠れないようにする
    const r = [...range.getClientRects()].at(-1) ?? range.getBoundingClientRect();
    const base = doc.getBoundingClientRect();
    const bar = doc.querySelector('.kt-jump')?.getBoundingClientRect().height ?? 0;
    const top = Math.max(8, Math.min(r.bottom + 10, innerHeight - box.offsetHeight - bar - 24));
    const left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - box.offsetWidth - 8));
    box.style.top = `${top - base.top}px`;
    box.style.left = `${left - base.left}px`;
  };

  let timer = 0;
  // なぞっている途中は出さず、止まってから出す
  document.addEventListener('selectionchange', () => {
    clearTimeout(timer);
    timer = window.setTimeout(show, 250);
  });
  // ボタンを押したときに選んだ所が外れないようにする
  box.addEventListener('pointerdown', (e) => {
    pressing = true;
    if (e.pointerType === 'mouse') e.preventDefault();
  });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { setTimeout(() => { pressing = false; }, 400); });
  box.addEventListener('mousedown', (e) => e.preventDefault());
  // 指でスクロールし始めただけでは消さない（選んだ所は残っている）
  document.addEventListener('pointerdown', (e) => {
    if (!box.hidden && !box.contains(e.target as Node) && (e.pointerType === 'mouse' || getSelection()?.isCollapsed)) hide();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

  write?.addEventListener('click', () => {
    if (!quote) return;
    const list = addQuote(readDraft(), quote.place, quote.line);
    if (!writeDraft(list)) {
      done.textContent = 'このブラウザでは下書きを残せませんでした。「引用をコピー」を使ってください';
      return;
    }
    const a = document.createElement('a');
    a.href = KAITEI_BOSHU.href;
    a.textContent = '用紙を開く';
    done.replaceChildren(`✓ 用紙に足しました（いま${list.length}件）。`, a);
    // このタブの件数の表示にも知らせる（storage の知らせは、ほかのタブにしか届かない）
    document.dispatchEvent(new Event('iken-draft'));
  });
  copy.addEventListener('click', async () => {
    if (!quote) return;
    try {
      await navigator.clipboard.writeText(`${quote.place} ${quote.line}`);
      done.textContent = '✓ コピーしました';
    } catch {
      done.textContent = 'コピーできませんでした';
    }
  });
}
