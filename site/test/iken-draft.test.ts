// 意見の下書き（lib/iken-draft.ts）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPlace, parseDraft } from '../src/lib/iken-draft.ts';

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
