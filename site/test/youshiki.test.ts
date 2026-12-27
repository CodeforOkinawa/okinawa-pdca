// 意見提出用紙への記入（lib/youshiki.ts）。県の用紙（src/assets/youshiki-kaitei.docx）に書き込んで確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillDocument, fillForm, opinionLines, opinionText, xmlText, zipDigits, zipStore, type FormValues } from '../src/lib/youshiki.ts';
import { unzipText, youshikiParts } from '../src/lib/youshiki-template.ts';

const v: FormValues = {
  name: '沖縄 花子', person: '', zip: '9008570', address: '那覇市泉崎1-2-2', tel: '098-000-0000', mail: 'hanako@example.jp',
  opinions: [{ place: '18ページ 5行', text: '一行目\n\n三行目' }],
};
const xml = youshikiParts().find(([n]) => n === 'word/document.xml')![1];
// 段落ごとの字（フィールドの命令は入らない）
const lines = (x: string) => x.split('</w:p>').map((p) => [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(''));

test('記入欄に書き、用紙のほかの字は変えない', () => {
  const before = lines(xml);
  const after = lines(fillDocument(xml, v));
  for (const s of ['　沖縄 花子', '〒900－8570', '那覇市泉崎1-2-2', '  電話番号：098-000-0000', 'メールアドレス：hanako@example.jp', '18ページ 5行', '一行目', '三行目']) {
    assert.equal(after.filter((l) => l === s).length, 1, s);
  }
  const boxes = ['　', '〒　　　－', '  電話番号：           （         ）', 'メールアドレス：', '　　ページ、　行目'];
  for (const l of before.filter((s) => s && !boxes.includes(s))) assert.ok(after.includes(l), l);
});

test('書かなかった任意の欄は、用紙の印字のまま残す', () => {
  const after = lines(fillDocument(xml, { ...v, zip: '', tel: '', mail: '', opinions: [{ place: '', text: 'あ' }] }));
  for (const s of ['〒　　　－', '  電話番号：           （         ）', 'メールアドレス：', '　　ページ、　行目', '団体の場合：担当者名（　　　　　　　　　　　）']) assert.ok(after.includes(s), s);
  assert.ok(lines(fillDocument(xml, { ...v, person: '那覇 太郎' })).includes('団体の場合：担当者名（　那覇 太郎　）'));
});

test('意見が2つ以上なら、それぞれの頭に場所を書く', () => {
  const opinions = [{ place: '18ページ 5行', text: 'あ' }, { place: '', text: 'い\r\nう' }];
  assert.deepEqual(opinionLines(opinions), ['【意見1】18ページ 5行', 'あ', '', '【意見2】', 'い', 'う']);
  assert.ok(lines(fillDocument(xml, { ...v, opinions })).includes('複数（下の欄に記入）'));
});

test('opinionText: 書いてある意見だけを、場所と一緒に平文にする', () => {
  assert.equal(opinionText([{ place: '18ページ 5行', text: 'あ\n\nい\n' }, { place: '20ページ', text: ' ' }]), '18ページ 5行\nあ\n\nい');
  assert.equal(opinionText([{ place: '', text: 'あ' }]), 'あ');
  assert.equal(opinionText([{ place: '1ページ', text: 'あ' }, { place: '', text: 'い' }]), '【意見1】1ページ\nあ\n\n【意見2】\nい');
  assert.equal(opinionText([{ place: '1ページ', text: '' }]), '');
});

test('XML の印や $ の入った字も、そのまま書ける', () => {
  assert.equal(xmlText('<a>&\u0000\u000b\ud800x𠮷'), '&lt;a&gt;&amp;x𠮷');
  const s = "$& $1 $' <b>";
  const out = fillDocument(xml, { ...v, name: s, person: s, address: s, tel: s, opinions: [{ place: s, text: s }] });
  assert.equal(out.split("$&amp; $1 $' &lt;b&gt;").length - 1, 6);
});

test('zipDigits: 全角・〒・いろいろなハイフンを読む', () => {
  assert.equal(zipDigits('〒９００－８５７０'), '9008570');
  assert.equal(zipDigits('900ー8570'), '9008570');
  assert.equal(zipDigits('900-857'), null);
});

test('zipStore: 元の用紙と同じ並びのファイルを持つ zip になる', () => {
  const filled = fillForm(youshikiParts(), v);
  assert.deepEqual(unzipText(Buffer.from(zipStore(filled))), filled);
  assert.equal(filled[0][0], '[Content_Types].xml');
});
