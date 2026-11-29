// lib/jisshi.ts（実施計画の本文のうち報告に無いもの）。data/extracted/jisshi を読む
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JISSHI_PLANS, kyodoOf, kyodoRows, kyodoSourceLink, sameKyodo, type JisshiPlan } from '../src/lib/jisshi.ts';
import { getKihonList } from '../src/lib/data.ts';

const plans = Object.keys(JISSHI_PLANS) as JisshiPlan[];

test('計画の期間', () => {
  assert.equal(JISSHI_PLANS.zenki.period, '令和4〜6年度');
  assert.equal(JISSHI_PLANS.chuki.period, '令和7〜9年度');
});

test('協働の主体の役割は「・」の箇条を1つずつに分け、「・」で始まらない行と主体の名前の折り返しはつなぐ', () => {
  const rows = kyodoRows({
    kind: 'table', table: 'kyodo', page: 1, source: '',
    head: [[{ text: '協働主体名' }, { text: '期待される役割' }]],
    body: [[{ text: 'ボランティア、NPO、\n地域団体等' }, { text: '・環境保全活動の実施\n・企業が求める職業能力や仕事内容等に関する情報収集と技能\nの取得\n･学習支援などの活動の推進' }]],
  });
  assert.deepEqual(rows, [{ who: 'ボランティア、NPO、地域団体等', roles: ['環境保全活動の実施', '企業が求める職業能力や仕事内容等に関する情報収集と技能の取得', '学習支援などの活動の推進'] }]);
});

test('どの基本施策にも、前期・中期の協働の主体と役割があり、どの主体にも役割がある', () => {
  for (const plan of plans) {
    for (const k of getKihonList()) {
      const t = kyodoOf(plan, k.id);
      assert.ok(t && t.rows.length > 0, `${plan} ${k.id}`);
      assert.ok(t.rows.every((r) => r.who && r.roles.length > 0), `${plan} ${k.id}`);
      assert.equal(new Set(t.rows.map((r) => r.who)).size, t.rows.length, `${plan} ${k.id} 主体が重ならない`);
    }
  }
});

test('ページをまたいだ表の出典は、始めと終わりのページを書く', () => {
  const t = kyodoOf('chuki', '1-1');
  assert.ok(t);
  assert.deepEqual(t.pages, [15, 16]);
  assert.match(kyodoSourceLink(t)?.label ?? '', / 15〜16ページ$/);
  assert.match(kyodoSourceLink(t)?.href ?? '', /#page=15$/);
});

test('前期と中期が同じかどうか', () => {
  const a = kyodoOf('chuki', '1-1');
  assert.ok(a);
  assert.ok(sameKyodo(a, { ...a, rows: a.rows.map((r) => ({ ...r })) }));
  assert.ok(!sameKyodo(a, { ...a, rows: a.rows.slice(1) }));
  assert.ok(sameKyodo(a, { ...a, rows: a.rows.map((r) => ({ ...r, who: r.who.replace('NPO', 'ＮＰＯ') })) }));
});

test('前期と中期で違うのは、書き換えのあった基本施策だけ', () => {
  const diff = getKihonList().filter((k) => {
    const [a, b] = plans.map((p) => kyodoOf(p, k.id));
    return a && b && !sameKyodo(a, b);
  });
  assert.deepEqual(diff.map((k) => k.id), ['4-1']);
});
