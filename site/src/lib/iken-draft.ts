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

// 引用の行。後ろに、いまの計画の文か（改定（案）で消す文を引いたとき）などの断りが付くことがある
export const quoteLine = (text: string, notes: string[] = []) => `引用「${text}」${notes.map((n) => `（${n}）`).join('')}`;
const QUOTE_LINE = /^引用「.*」(（[^）]*）)*$/;
// 引用だけで、意見がまだ書かれていないか
export const onlyQuotes = (text: string) => text.split('\n').every((l) => !l.trim() || QUOTE_LINE.test(l.trim()));

// 引用を足す。同じ場所の意見があれば、その後ろに足す
export function addQuote(list: Opinion[], place: string, line: string): Opinion[] {
  return addPlace(list, place).map((o) => {
    if (o.place !== place || o.text.split('\n').includes(line)) return o;
    return { place, text: `${o.text.trim() ? `${o.text.trimEnd()}\n\n` : ''}${line}\n` };
  });
}

// 段落をまたいで選んだときの場所（「18ページ 1〜10行」と「19ページ 2〜5行」→「18ページ 1行〜19ページ 5行」）
export function joinPlaces(a: string, b: string) {
  if (a === b) return a;
  const parse = (s: string) => {
    const m = s.match(/^(\d+)ページ (\d+)(?:〜(\d+))?行(?:〜(\d+)ページ (\d+)行)?$/);
    return m && { page: m[1], line: m[2], endPage: m[4] ?? m[1], endLine: m[5] ?? m[3] ?? m[2] };
  };
  const [x, y] = [parse(a), parse(b)];
  if (!x || !y) return `${a}〜${b}`;
  return x.page === y.endPage ? `${x.page}ページ ${x.line}〜${y.endLine}行` : `${x.page}ページ ${x.line}行〜${y.endPage}ページ ${y.endLine}行`;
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
