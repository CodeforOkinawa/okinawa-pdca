// 意見の下書き（lib/iken-draft.ts）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPlace, addQuote, joinPlaces, onlyQuotes, parseDraft, quoteLine } from '../src/lib/iken-draft.ts';

test('addPlace: 空の欄に入れ、無ければ後ろに足し、同じ場所は足さない', () => {
  const one = addPlace([], '1ページ');
  assert.deepEqual(one, [{ place: '1ページ', text: '' }]);
  assert.equal(addPlace(one, '1ページ'), one);
  assert.deepEqual(addPlace([{ place: '', text: '書きかけ' }, { place: '', text: '' }], '2ページ'), [{ place: '', text: '書きかけ' }, { place: '2ページ', text: '' }]);
});

test('parseDraft: 壊れた下書きは無いものとして読む', () => {
  assert.deepEqual(parseDraft(null), []);
  assert.deepEqual(parseDraft('{'), []);
  assert.deepEqual(parseDraft('{"a":1}'), []);
  assert.deepEqual(parseDraft('[null,{"place":"全体"}]'), [{ place: '', text: '' }, { place: '全体', text: '' }]);
});

test('addQuote: 同じ場所の意見の後ろに足し、同じ引用は二度足さない', () => {
  const q = quoteLine('ア「イ」');
  const one = addQuote([], '1ページ 2行', q);
  assert.deepEqual(one, [{ place: '1ページ 2行', text: '引用「ア「イ」」\n' }]);
  assert.deepEqual(addQuote(one, '1ページ 2行', q), one);
  const two = addQuote([{ place: '1ページ 2行', text: '意見' }], '1ページ 2行', q);
  assert.equal(two[0].text, `意見\n\n${q}\n`);
});

test('onlyQuotes: 引用だけなら、意見はまだ書かれていない', () => {
  assert.ok(onlyQuotes(`${quoteLine('ア', ['いまの計画の文'])}\n\n${quoteLine('イ')}\n`));
  assert.ok(onlyQuotes('  '));
  assert.ok(!onlyQuotes(`${quoteLine('ア')}\n賛成です`));
});

test('joinPlaces: 段落をまたぐ場所を1つにする', () => {
  assert.equal(joinPlaces('18ページ 1〜10行', '18ページ 1〜10行'), '18ページ 1〜10行');
  assert.equal(joinPlaces('18ページ 1〜10行', '18ページ 12行'), '18ページ 1〜12行');
  assert.equal(joinPlaces('18ページ 1〜10行', '19ページ 30行〜20ページ 2行'), '18ページ 1行〜20ページ 2行');
  assert.equal(joinPlaces('1ページ', '1ページ 3行'), '1ページ〜1ページ 3行');
});
