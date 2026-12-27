// 基本計画の改定（案）のページの「この所への意見を書く」。ページを移らずに、意見の下書き（lib/iken-draft.ts）に場所を足し、足した所には「足しました」と用紙へのリンクを、
// 下に貼り付く行の用紙のボタンには件数を出す。
// 新しいタブで開いたとき・下書きを残せないブラウザでは、リンクのまま用紙のページへ場所を渡す（?basho=）
import { KAITEI_BOSHU, boshuState } from '../lib/iken.ts';
import { addPlace, onDraftChange, readDraft, writeDraft } from '../lib/iken-draft.ts';

const links = [...document.querySelectorAll<HTMLAnchorElement>('a[data-iken-place]')];
const button = document.querySelector<HTMLElement>('.kt-iken');
const status = document.querySelector<HTMLElement>('#kt-iken-status');

if (links.length && button && status) {
  const open = boshuState(KAITEI_BOSHU) === 'open';
  const added = (a: HTMLElement) => a.parentElement!.querySelector<HTMLElement>('.kt-iken-added')!;
  const render = () => {
    const list = readDraft();
    const n = button.querySelector<HTMLElement>('.kt-iken-n')!;
    button.hidden = !open;
    n.hidden = !list.length;
    n.querySelector('.kt-iken-num')!.textContent = String(list.length);
    const places = new Set(list.map((o) => o.place));
    for (const a of links) {
      const has = places.has(a.dataset.ikenPlace!);
      a.hidden = has;
      added(a).hidden = !has;
      a.parentElement!.hidden = !open;
    }
  };
  for (const a of links) {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const list = addPlace(readDraft(), a.dataset.ikenPlace!);
      if (!writeDraft(list)) return;
      e.preventDefault();
      render();
      added(a).querySelector('a')!.focus();
      status.textContent = `用紙に足しました。いま${list.length}件です`;
    });
  }
  onDraftChange(render);
  render();
}
