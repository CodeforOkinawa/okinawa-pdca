// lib/jisshi.ts（実施計画の本文のうち報告に無いもの）。data/extracted/jisshi を読む
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JISSHI_PLANS, kyodoOf, kyodoRows, kyodoSourceLink, sameKyodo, seikaPlan, shuyouPlanOf, shuyouPlanTable, type JisshiPlan } from '../src/lib/jisshi.ts';
import { getKihonList, getShisakuList, getShuyouGroups } from '../src/lib/data.ts';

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

test('どの施策にも、前期・中期の成果指標の目標値がある', () => {
  for (const plan of plans) {
    for (const sh of getShisakuList()) {
      const p = seikaPlan(plan, sh.id);
      assert.ok(p && p.targets.length >= 2, `${plan} ${sh.id}`);
      assert.ok(p.targets.every((t) => /^R\d+年度$/.test(t.label) && t.v), `${plan} ${sh.id}`);
    }
  }
});

test('成果指標の目標値は、表の目標値と表の後ろの行。挑戦的な目標はかっこ書き、基準値の参考値と「※」の注記は refs', () => {
  assert.deepEqual(seikaPlan('chuki', '1-1-a-1')?.targets, [
    { label: 'R9年度', v: '15.1％', note: '挑戦的な目標20.7％' },
    { label: 'R13年度', v: '19.0％', note: '挑戦的な目標27.8％' },
  ]);
  const z = seikaPlan('zenki', '1-1-a-1');
  assert.deepEqual(z?.targets.map((t) => t.label), ['R6年度', 'R9年度', 'R13年度']);
  assert.equal(z?.national, '19.8％（R２年度）');
  // 値の行は印字の順につなぎ、文の途中の折り返しは詰める
  assert.equal(seikaPlan('chuki', '2-3-a-1')?.national, '男性72.57年 女性75.45年（R４年）');
  assert.equal(seikaPlan('chuki', '2-3-a-1')?.targets[0].v, '平均寿命の増加分を上回る健康寿命の増加');
  assert.deepEqual(z?.refs, ['基準値の参考値: 7.5％（R元年度）']);
  // 折り返した目標値の行は前の行につなぐ
  assert.match(seikaPlan('chuki', '3-4-a-3')?.targets.at(-1)?.v ?? '', /寄港地数15寄港地$/);
  assert.ok(seikaPlan('chuki', '3-12-c-2')?.refs.some((r) => r.startsWith('※大型プレジャーボート')));
});

test('報告の主要指標は、どれもその計画期間の実施計画の主要指標に結び付く', () => {
  for (const g of getShuyouGroups()) {
    const p = shuyouPlanOf(g.kihon.id, g);
    assert.ok(p, `${g.kihon.id} ${g.latest.name}`);
    assert.ok(p.row.targets.some((t) => t.label === 'R13年度'), `${g.kihon.id} ${g.latest.name}`);
  }
});

test('主要指標の考え方は、2つの小見出しと段落。図の出典と題名は入れない', () => {
  for (const plan of plans) {
    for (const k of getKihonList()) {
      const r = shuyouPlanTable(plan, k.id)?.reason ?? [];
      const labels = r.filter((t) => t.kind === 'label').map((t) => t.text);
      assert.ok(labels.includes('【指標設定の考え方】') && labels.includes('【目標値設定の考え方】'), `${plan} ${k.id}`);
      assert.equal(r.at(-1)?.kind, 'p', `${plan} ${k.id}`);
      assert.ok(r.every((t) => !t.text.startsWith('出典')), `${plan} ${k.id}`);
    }
  }
  assert.ok(!shuyouPlanTable('chuki', '2-7')?.reason.some((t) => t.text === '一人当たり都市公園面積'));
});
