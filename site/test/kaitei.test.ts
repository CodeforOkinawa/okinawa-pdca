// lib/kaitei.ts（基本計画の改定（案）といまの本文を比べたもの）。data/extracted/kaitei を読む
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeRuns, changedHeadings, rangeRef, rewriteOf, splitOf, wholeGroupOf, changedHeads, countChanges, kaiteiChapters, kaiteiOf, kaiteiRows, lineRef, totalOf } from '../src/lib/kaitei.ts';
import { getShisakuList } from '../src/lib/data.ts';
import type { KaiteiRow } from '../src/lib/types.ts';

const p = (o: Partial<KaiteiRow>): KaiteiRow => ({ kind: 'p', text: '', change: 'same', ...o }) as KaiteiRow;

test('どのかたまりも、どれか1つの章に入る。消すもの以外は改定（案）のページを持つ', () => {
  const chapters = kaiteiChapters();
  assert.equal(chapters.reduce((a, c) => a + 1 + c.blocks.length, 0), kaiteiRows().length);
  assert.deepEqual(chapters.map((c) => c.head.mark), ['１', '２', '３', '４', '５', '６', '７', '８']);
  for (const r of kaiteiRows()) {
    if (r.change === 'del') assert.ok(r.old_page && !r.page, JSON.stringify(r));
    else assert.ok(r.page && r.printed, JSON.stringify(r));
  }
});

test('見出しの # は1つずつ違い、動かした先と元の # は見出しにある', () => {
  const ids = kaiteiRows().flatMap((r) => (r.kind === 'h' ? [r.id] : []));
  assert.equal(new Set(ids).size, ids.length);
  for (const r of kaiteiRows()) {
    for (const to of [r.moved_from, r.moved_to]) if (to) assert.ok(ids.includes(to), to);
  }
});

test('直したものの字の差は、同じ字と足した字で改定（案）の字に、同じ字と消した字でいまの字になる', () => {
  for (const r of kaiteiRows()) {
    if (r.change !== 'edit') continue;
    const now = r.kind === 'h' ? r.title : r.kind === 'fig' ? '' : r.text;
    assert.equal(r.diff!.filter(([op]) => op !== '-').map(([, t]) => t).join(''), now);
    assert.ok(r.diff!.some(([op]) => op !== '='));
  }
});

test('印字の場所（意見書の章・頁・行）', () => {
  assert.equal(lineRef(p({ printed: 18, line: 2, line_end: 6 })), '18ページ 2〜6行');
  assert.equal(lineRef(p({ printed: 18, line: 11, line_end: 11 })), '18ページ 11行');
  assert.equal(lineRef(p({ printed: 22, line: 30, line_end: 2, printed_end: 23 })), '22ページ 30行〜23ページ 2行');
  assert.equal(lineRef(p({ printed: 17 })), '17ページ');
  assert.equal(lineRef(p({ change: 'del' })), null);
});

test('変わった数と、変わったものを含む見出し', () => {
  const c = countChanges([p({ change: 'edit' }), p({ change: 'add' }), p({ change: 'same' }), { kind: 'fig', change: 'add', page: 1 }]);
  assert.deepEqual(c, { edit: 1, add: 1, del: 0, move: 0 });
  assert.equal(totalOf(c), 2);
  // 第1章は変わらない。第2章は ⑷ を足す
  assert.ok(!changedHeads().has('1'));
  assert.ok(changedHeads().has('2') && changedHeads().has('2-3-4'));
  assert.ok(changedHeadings().every((h) => h.level >= 3 && h.change !== 'same'));
});

test('施策の見出しが変わったら、施策のページから改定（案）のその見出しへ移れる', () => {
  const ids = new Set(getShisakuList().map((s) => s.id));
  // 3-(12)-エ の「鉄軌道を含む新たな公共交通システム」は ④ から ⑥ へ動かす
  assert.equal(kaiteiOf('3-12-d-4')?.href, '/21-seiki-vision/kaitei/#kt-4-3-12-d-6');
  // 変わらない施策には出さない
  assert.equal(kaiteiOf('1-1-a-2'), undefined);
  for (const r of kaiteiRows()) if (r.kind === 'h' && r.pdca && r.level === 5) assert.ok(ids.has(r.pdca), r.pdca);
});

test('前の変更・次の変更の所: 続けて変わる段落はまとめ、見出しごとと、まるごと足すかたまりの頭で区切る。まるごと足す組は1つの所', () => {
  const { run, count } = changeRuns();
  const rows = kaiteiRows();
  assert.equal(run.size, rows.filter((r) => r.kind !== 'fig' && r.change !== 'same').length);
  assert.deepEqual([...new Set(run.values())], Array.from({ length: count }, (_, i) => i + 1));
  const starts = new Set<KaiteiRow>();
  let last = 0;
  for (const r of rows) if (run.has(r) && run.get(r) !== last) { starts.add(r); last = run.get(r)!; }
  // 変わった見出しは、まるごと足す・消す組の途中でなければ所の頭（3-(12)-エ の ② のように、前の直した段落にまぎれない）
  for (const r of rows) if (r.kind === 'h' && run.has(r) && wholeGroupOf(r)?.first === r) assert.ok(starts.has(r), r.id);
  const h = (id: string) => rows.find((r) => r.kind === 'h' && r.id === id)!;
  assert.ok(starts.has(h('4-3-12-d-2')));
  // 第2章 ⑷ は、課題の見出し（ア〜カ）と段落を続けて足すので1つの所
  const i4 = rows.indexOf(h('2-3-4'));
  const end = rows.findIndex((r, k) => k > i4 && r.change === 'same');
  assert.equal(new Set(rows.slice(i4, end).map((r) => run.get(r))).size, 1);
  assert.equal(wholeGroupOf(rows[i4])!.last, rows[end - 1]);
});

test('まるごと足す組の場所は、組の頭から終わりまで', () => {
  const g = wholeGroupOf(kaiteiRows().find((r) => r.kind === 'h' && r.id === '2-3-4')!)!;
  assert.match(rangeRef(g.first, g.last)!, /^18ページ 1行〜\d+ページ \d+行$/);
});

test('ほとんど書き直した段落は、まるごと消してまるごと足す形で見せる', () => {
  const r = (diff: KaiteiRow['diff']) => p({ change: 'edit', diff });
  // 同じ字が半分より少ない
  assert.deepEqual(rewriteOf(r([['=', 'あい'], ['-', 'うえおかき'], ['+', 'くけこさし']])), { old: 'あいうえおかき', now: 'あいくけこさし' });
  // 少しだけ直したものは字の差のまま
  assert.equal(rewriteOf(r([['=', 'あいうえおかきくけこ'], ['-', 'さ'], ['+', 'し']])), null);
  // 3-(4)-イ-② の航空関連産業クラスターの段落は書き直し
  const air = kaiteiRows().find((x) => x.kind === 'p' && x.text.startsWith('航空関連産業クラスターの拡大に向けて'))!;
  assert.ok(rewriteOf(air));
  assert.ok(kaiteiRows().filter((x) => rewriteOf(x)).length < kaiteiRows().filter((x) => x.change === 'edit').length / 5);
});

test('左右に並べるときは、左にいまの計画の字、右に改定（案）の字を出す', () => {
  const e = p({ change: 'edit', diff: [['=', 'あいうえおかきくけ'], ['-', 'こ'], ['+', 'さ']] });
  assert.deepEqual(splitOf(e), { old: [['=', 'あいうえおかきくけ'], ['-', 'こ']], now: [['=', 'あいうえおかきくけ'], ['+', 'さ']] });
  assert.deepEqual(splitOf(p({ change: 'add', text: '足す' })), { old: null, now: [['+', '足す']] });
  assert.deepEqual(splitOf(p({ change: 'del', text: '消す' })), { old: [['-', '消す']], now: null });
  // どの直した段落も、左の字をつなぐといまの字、右の字をつなぐと改定（案）の字になる
  for (const r of kaiteiRows()) {
    if (r.change !== 'edit' || r.kind !== 'p') continue;
    assert.equal(splitOf(r).now!.map(([, t]) => t).join(''), r.text);
  }
});

test('ほとんど書き直した見出しも、まるごと消してまるごと足す形で見せる', () => {
  const h = kaiteiRows().find((r) => r.kind === 'h' && r.id === '4-3-12-d')!;
  assert.deepEqual(rewriteOf(h), { old: 'シームレスな交通体系の整備', now: '持続可能な総合交通ネットワークの構築' });
  // 1字だけ直した見出しは字の差のまま（2-(2)-イ「子ども」→「こども」）
  assert.equal(rewriteOf(kaiteiRows().find((r) => r.kind === 'h' && r.id === '4-2-2-b')!), null);
});
