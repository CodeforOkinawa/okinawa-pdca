// 押すと吹き出しを出すボタン（data-pop を付け、aria-controls に吹き出しの id を書いたもの）。基本計画の本文と改定（案）のページの
// 見出し（沖縄県PDCA の進み具合とこの見出しへのリンク。components/HeadPop.astro）と、改定（案）の変わり方の札（県の資料での場所）で使う。
//  - 吹き出しはボタンのすぐ後ろに置いてあり（キーボードでそのまま入れる）、ボタンの下（入らなければ上）に、ボタンの左にそろえて出す。開くのは1つだけ
//  - もう一度押す・×（.cp-close）・Esc・吹き出しの外を押す・フォーカスがボタンと吹き出しの外へ出る・表示の切り替えで閉じる（×と Esc ではボタンに戻す）
import { reveal } from './motion.ts';
import { placePop } from './pop-place.ts';

let open: { btn: HTMLButtonElement; pop: HTMLElement } | null = null;

// 吹き出しの位置の基準（position の付いた祖先）の左上を引いて置く
function place() {
  if (!open) return;
  if (!open.btn.getClientRects().length) return close();
  const box = (open.pop.offsetParent ?? document.body).getBoundingClientRect();
  const r = open.btn.getBoundingClientRect();
  placePop(open.pop, r, { x: -box.left, y: -box.top });
  // ボタンは本文の左の端にあるので、吹き出しは真ん中にそろえず、ボタンの左にそろえる（本文の箱の外へはみ出さないように）
  const left = Math.max(8, Math.min(r.left - 12, document.documentElement.clientWidth - open.pop.offsetWidth - 8));
  open.pop.style.left = `${left - box.left}px`;
  open.pop.style.setProperty('--ax', `${Math.min(r.left + r.width / 2, left + 40) - left}px`);
}

function close(refocus = false) {
  if (!open) return;
  const { btn, pop } = open;
  open = null;
  pop.hidden = true;
  btn.setAttribute('aria-expanded', 'false');
  if (refocus) btn.focus();
}

function show(btn: HTMLButtonElement) {
  const pop = document.getElementById(btn.getAttribute('aria-controls') ?? '');
  if (!pop) return;
  close();
  open = { btn, pop };
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  place();
  reveal([pop]);
}

document.addEventListener('click', (e) => {
  const t = e.target as Element;
  const btn = t.closest?.<HTMLButtonElement>('button[data-pop]');
  if (btn) {
    if (open?.btn === btn) close();
    else show(btn);
    return;
  }
  if (open && t.closest?.('.cp-close') && open.pop.contains(t)) return close(true);
  // 吹き出しの中の # のリンク（この見出しへのリンク）を押したら閉じる（ほかのページへのリンクはそのまま移る）
  if (open && open.pop.contains(t) && t.closest?.('a[href^="#"]')) return close();
  if (open && !open.pop.contains(t)) close();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) close(true); });
document.addEventListener('focusin', (e) => {
  if (open && !open.btn.contains(e.target as Node) && !open.pop.contains(e.target as Node)) close();
});
document.addEventListener('change', () => close());
addEventListener('resize', place);
