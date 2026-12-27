// 改定（案）への意見の下書き（ページ・行と意見の文）。ブラウザの localStorage に置き、改定（案）のページ（scripts/iken-add.ts）で足した場所を、
// 用紙を作るページ（scripts/iken-form.ts）が読む。別のタブで開いていても、storage の知らせでそろえる。
// 氏名・住所・連絡先は置かない（docs/design.md の6章）
import type { Opinion } from './youshiki.ts';

export const DRAFT_KEY = 'iken-kaitei';
export const PLACE_MAX = 60;

const isBlank = (o: Opinion) => !o.place.trim() && !o.text.trim();

export function parseDraft(json: string | null): Opinion[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.map((o): Opinion => ({ place: String(o?.place ?? ''), text: String(o?.text ?? '') })) : [];
  } catch {
    return [];
  }
}

// 場所を足す。同じ場所があれば足さず、何も書いていない欄があればそこに入れる
export function addPlace(list: Opinion[], place: string): Opinion[] {
  if (list.some((o) => o.place === place)) return list;
  const i = list.findIndex(isBlank);
  return i < 0 ? [...list, { place, text: '' }] : list.map((o, k) => (k === i ? { place, text: '' } : o));
}

export function readDraft(): Opinion[] {
  try { return parseDraft(localStorage.getItem(DRAFT_KEY)); } catch { return []; }
}
// 残せたか（ブラウザの設定で使えないことがある）
export function writeDraft(list: Opinion[]) {
  try {
    if (list.every(isBlank)) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

// ほかのタブで変わったときと、裏で止まっていたタブ・戻るで開いたページに戻ったときに知らせる
export function onDraftChange(f: () => void) {
  addEventListener('storage', (e) => { if (e.key === DRAFT_KEY || e.key === null) f(); });
  addEventListener('pageshow', (e) => { if (e.persisted) f(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) f(); });
}
