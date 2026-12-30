// 新・沖縄21世紀ビジョン基本計画の改定（案）（data/extracted/kaitei。scripts/extract_kaitei.py）を、ページ（/21-seiki-vision/kaitei/）で使う形にまとめる。
// 改定（案）は沖縄県振興審議会で審議しているもので、決まった計画ではない。画面では必ず「（案）」と、いつの資料かを出す
import { load } from './data.ts';
import { KAITEI_BOSHU, type Period } from './iken.ts';
import { once } from './memo.ts';
import type { DiffSeg, KaiteiChange, KaiteiRow } from './types.ts';

export const KAITEI = {
  name: '新・沖縄21世紀ビジョン基本計画の改定（案）',
  short: '基本計画の改定（案）',
  href: '/21-seiki-vision/kaitei/',
  // 県が審議会に諮問した日と、そのときの資料（本文・新旧対照表）が載っている審議会のページ
  asked: '2026-11-02',
  council: 'https://www.pref.okinawa.jp/kensei/shingikai/1014397/1014445/1014446/1041748.html',
  // 総合部会のページ（部会の回ごとのページへのリンクが並ぶ）
  bukai: 'https://www.pref.okinawa.jp/kensei/shingikai/1014397/1014445/1014502/index.html',
  // 評価検証報告書（改定の元になった、R4〜R6 の評価）
  hyoka: 'https://www.pref.okinawa.jp/kensei/shisaku/1014211/1014223/1039989.html',
};

// 審議の予定。第74回沖縄県振興審議会の資料3「計画改定に向けた今後のスケジュール」（令和8年11月現在）と資料6「今後の調査審議の進め方について（案）」の
// 別紙1、議事録の県の説明（2026-11-29 に確認）。意見照会・最終審議・決定は図の月で、日は決まっていない（when に「ごろ」と書く）。
// パブリックコメントの期間は県の募集のページによる（lib/iken.ts の KAITEI_BOSHU）。
// 審議が進んでも書き換えないので、終わった・次の印は付けない
export interface KaiteiStep {
  date?: string; // YYYY-MM-DD（日が決まっているもの）
  period?: Period; // 期間が決まっているもの
  when?: string; // 日が決まっていないもの
  label: string;
  // 総合部会で審議する章（本文の見出しの id）と分野
  scope?: { id: string; label: string }[];
  fields?: string;
  href?: string;
}
export const STEPS: KaiteiStep[] = [
  { when: '令和8年5月', label: '県が評価検証報告書（令和4〜6年度）を公表', href: KAITEI.hyoka },
  { date: '2026-11-02', label: '第74回 沖縄県振興審議会（県が改定（案）を諮問）', href: KAITEI.council },
  { when: '令和8年11月〜令和9年1月ごろ', label: '市町村・関係団体への意見照会' },
  {
    date: '2026-11-10', label: '第1回 総合部会',
    scope: [{ id: '1', label: '第1章 総説' }, { id: '2', label: '第2章 基本的課題' }, { id: '3', label: '第3章 基本方向' }, { id: '4-1', label: '第4章 将来像1' }, { id: '4-2', label: '将来像2' }],
    fields: '環境・エネルギー、文化、景観形成、こども・子育て、保健・医療、防災・安全・安心、福祉、生活基盤、離島・過疎、米軍基地問題など',
  },
  { period: KAITEI_BOSHU, label: 'パブリックコメント（県民意見の募集）', href: KAITEI_BOSHU.page },
  {
    date: '2026-12-18', label: '第2回 総合部会',
    scope: [{ id: '4-3', label: '第4章 将来像3' }],
    fields: '稼ぐ力、観光・スポーツ、情報通信・DX、国際物流、科学技術、スタートアップ、農林水産、雇用、交通・インフラ、跡地利用など',
  },
  {
    date: '2027-01-19', label: '第3回 総合部会',
    scope: [{ id: '4-4', label: '第4章 将来像4' }, { id: '4-5', label: '将来像5' }, { id: '5', label: '第5章 固有課題' }, { id: '6', label: '第6章 圏域別展開' }],
    fields: '平和、国際交流、国際協力、教育、産学連携、人材育成など',
  },
  { date: '2027-02-10', label: '第4回 総合部会（最終とりまとめ）' },
  { when: '令和9年3月ごろ', label: '第75回 沖縄県振興審議会（最終審議）。審議会が県に答申' },
  { when: '令和9年5月ごろ', label: '県が改定計画を決める' },
  { date: '2027-05-15', label: '県が改定計画を内閣総理大臣に提出' },
];

export const kaiteiRows = once(() => load('kaitei/honbun'));

// 章。blocks は章の見出しより後ろ
type KaiteiHeading = Extract<KaiteiRow, { kind: 'h' }>;
export interface KaiteiChapter { head: KaiteiHeading; blocks: KaiteiRow[] }
export const kaiteiChapters = once((): KaiteiChapter[] => {
  const out: KaiteiChapter[] = [];
  for (const b of kaiteiRows()) {
    if (b.kind === 'h' && b.level === 1) out.push({ head: b, blocks: [] });
    else out.at(-1)?.blocks.push(b);
  }
  return out;
});

// 見出しの # の名前
export const kaiteiAnchor = (id: string) => `kt-${id}`;

// 変わり方の言葉（県の新旧対照表の言葉。「動かした」は対照表では「（削除）※…へ移動」）
export const CHANGE_LABEL: Record<Exclude<KaiteiChange, 'same'>, string> = { edit: '修正', add: '追加', del: '削除', move: '移動' };
export const CHANGES = ['edit', 'add', 'del', 'move'] as const;

// 変わったかたまりの数（見出し・段落・小見出し。図は数えない）
export type ChangeCounts = Record<(typeof CHANGES)[number], number>;
export function countChanges(rows: KaiteiRow[]): ChangeCounts {
  const c: ChangeCounts = { edit: 0, add: 0, del: 0, move: 0 };
  for (const r of rows) if (r.kind !== 'fig' && r.change !== 'same') c[r.change]++;
  return c;
}
export const totalOf = (c: ChangeCounts) => CHANGES.reduce((n, k) => n + c[k], 0);

// 見出しのうち、その下（次の同じ段か上の段の見出しまで）に変わったものがあるもの。「変わった所だけ」で残す見出し
export const changedHeads = once(() => {
  const rows = kaiteiRows();
  const out = new Set<string>();
  const stack: KaiteiHeading[] = [];
  for (const r of rows) {
    if (r.kind === 'h') {
      while (stack.length && stack[stack.length - 1].level >= r.level) stack.pop();
      stack.push(r);
    }
    if (r.kind !== 'fig' && r.change !== 'same') for (const h of stack) out.add(h.id);
  }
  return out;
});

// 名前が変わる・足す・消す・動かす見出し（章・「１」の段は除く。改定の一覧の節に並べる）
export const changedHeadings = once(() =>
  kaiteiRows().filter((r): r is KaiteiHeading => r.kind === 'h' && r.level >= 3 && r.change !== 'same'));

// 審議会の委員が意見書に書く場所（「18ページ 1〜10行」。ページをまたぐものは「18ページ 30行〜19ページ 2行」）。行番号の無いもの（章の見出し・枠の中）はページだけ
// 組の頭から終わりまでの場所（改定（案）の章・頁・行）
export function rangeRef(first: KaiteiRow, last: KaiteiRow): string | null {
  if (first === last) return lineRef(first);
  if (!first.printed || !last.printed) return null;
  return lineRef({ ...first, printed_end: last.printed_end ?? last.printed, line_end: last.line_end ?? last.line } as KaiteiRow);
}
export function lineRef(r: KaiteiRow): string | null {
  if (!r.printed) return null;
  if (r.line == null) return `${r.printed}ページ`;
  const end = r.line_end ?? r.line;
  if (r.printed_end && r.printed_end !== r.printed) return `${r.printed}ページ ${r.line}行〜${r.printed_end}ページ ${end}行`;
  return end === r.line ? `${r.printed}ページ ${r.line}行` : `${r.printed}ページ ${r.line}〜${end}行`;
}

// 見出しの印と名前（「第２章 基本的課題」「⑷ 計画の折り返しを…」）
export const kaiteiHeadingText = (h: { level: number; mark: string; title: string }) =>
  h.level === 1 ? `第${h.mark}章 ${h.title}` : `${h.mark} ${h.title}`;

// 沖縄県PDCA の ID → 改定（案）のその見出しの URL（変わったものだけ。施策・基本施策のページからリンクする）
const pdcaChanged = once(() => {
  const m = new Map<string, { href: string; change: KaiteiChange }>();
  for (const r of kaiteiRows()) {
    if (r.kind === 'h' && r.pdca && changedHeads().has(r.id)) m.set(r.pdca, { href: `${KAITEI.href}#${kaiteiAnchor(r.id)}`, change: r.change });
  }
  return m;
});
export const kaiteiOf = (pdcaId: string) => pdcaChanged().get(pdcaId);

// まるごと足す（または消す）かたまりが見出しをまたいで続くところ（第2章 ⑷ の課題の見出しと段落など）を1つの組にする。
// 組では、変わり方の札と県の資料での場所を頭のかたまりにだけ出し、場所は組の頭から終わりまでにする
export interface WholeGroup { first: KaiteiRow; last: KaiteiRow; size: number }
export const wholeGroups = once(() => {
  const of = new Map<KaiteiRow, WholeGroup>();
  let cur: WholeGroup | null = null;
  for (const r of kaiteiRows()) {
    if (r.kind !== 'fig' && (r.change === 'add' || r.change === 'del') && cur && cur.last.change === r.change) {
      cur.last = r;
      cur.size++;
    } else if (r.kind !== 'fig' && (r.change === 'add' || r.change === 'del')) {
      cur = { first: r, last: r, size: 1 };
    } else {
      cur = null;
      continue;
    }
    of.set(r, cur);
  }
  return of;
});
export const wholeGroupOf = (r: KaiteiRow) => wholeGroups().get(r);

// 「前の変更・次の変更」で移る単位。変わったかたまり（図を除く）が続くところを1つにまとめ、頭から 1, 2, … と番号を振る
// （段落が続けて足されるところを、段落ごとに止まらないように）。変わらないかたまりと図で区切るほか、見出しごとと、
// 足す・動かすかたまりと直す・消すかたまりの境でも区切る（まるごと足す施策や段落が、前の直した所にまぎれないように）。
// まるごと足す・消すかたまりの組（wholeGroups）は、見出しをまたいでも1つの所にする
export const changeRuns = once(() => {
  const run = new Map<KaiteiRow, number>();
  const whole = (r: KaiteiRow) => r.change === 'add' || r.change === 'move';
  let n = 0;
  let prev: KaiteiRow | null = null;
  for (const r of kaiteiRows()) {
    if (r.kind === 'fig' || r.change === 'same') { prev = null; continue; }
    const sameGroup = prev && wholeGroupOf(r) && wholeGroupOf(r) === wholeGroupOf(prev);
    if (!sameGroup && (!prev || r.kind === 'h' || whole(r) !== whole(prev))) n++;
    run.set(r, n);
    prev = r;
  }
  return { run, count: n };
});

// ほとんど書き直した段落と見出しは、字の差を細かく出すと、たまたま同じ字が飛び飛びに残って読みにくい（3-(12)-エ の見出しの「交通」だけが残るなど）。同じ字が REWRITE_SAME より少ないか、
// REWRITE_PIECES_SAME より少なく、変わった所が REWRITE_PIECES か所以上に分かれる段落は、いまの段落をまるごと消して、
// 改定（案）の段落をまるごと足す形で見せる（字の差は抽出の結果のまま。見せ方だけを変える）。同じ字の割合は、空白を除いた長いほうの字数に対して
const REWRITE_SAME = 0.5;
const REWRITE_PIECES_SAME = 0.75;
const REWRITE_PIECES = 10;
export function rewriteOf(r: KaiteiRow): { old: string; now: string } | null {
  if (r.change !== 'edit' || !r.diff) return null;
  const len = (ops: string) => r.diff!.filter(([op]) => ops.includes(op)).reduce((n, [, t]) => n + t.replace(/\s/g, '').length, 0);
  const same = len('=') / Math.max(len('=-'), len('=+'));
  const pieces = r.diff.filter(([op]) => op !== '=').length;
  if (!(same < REWRITE_SAME || (same < REWRITE_PIECES_SAME && pieces >= REWRITE_PIECES))) return null;
  const text = (ops: string) => r.diff!.filter(([op]) => ops.includes(op)).map(([, t]) => t).join('');
  return { old: text('=-'), now: text('=+') };
}

// 左右に並べて見せるときの、いまの計画（old）と改定（案）（now）のそれぞれの字。どちらかに無いものは null
// （まるごと足す段落はいまの計画に無く、まるごと消す段落は改定（案）に無い。動かした段落の元は、動かした元の所に消す段落として出る）
export function splitOf(r: KaiteiRow): { old: DiffSeg[] | null; now: DiffSeg[] | null } {
  const text = r.kind === 'h' ? r.title : r.kind === 'fig' ? '' : r.text;
  const rw = rewriteOf(r);
  if (rw) return { old: [['-', rw.old]], now: [['+', rw.now]] };
  if (r.change === 'add') return { old: null, now: [['+', text]] };
  if (r.change === 'del') return { old: [['-', text]], now: null };
  if (r.change === 'move') return { old: null, now: r.diff ? r.diff.filter(([op]) => op !== '-') : [['=', text]] };
  if (r.diff) return { old: r.diff.filter(([op]) => op !== '+'), now: r.diff.filter(([op]) => op !== '-') };
  return { old: [['=', text]], now: [['=', text]] };
}
