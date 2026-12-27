// 基本計画の改定（案）への「意見提出用紙」（Word）に記入する。住所や氏名をサーバーに送らないよう、ブラウザの中だけで動かす（scripts/iken-form.ts）。
// 県の用紙（src/assets/youshiki-kaitei.docx）の中身はビルドで読み（lib/youshiki-template.ts）、ここでは記入欄の段落だけを書き換えて、また1つの docx にする。
// 記入欄は段落の ID（w14:paraId）で探す。県が用紙を差し替えたら ID も変わるので、BOX を直す（test/youshiki.test.ts が落ちる）

// docx（zip）の中のファイル。並びは元の用紙のまま
export type DocxParts = [name: string, text: string][];

export interface Opinion { place: string; text: string }
export interface Applicant { name: string; person: string; zip: string; address: string; tel: string; mail: string }
export interface FormValues extends Applicant { opinions: Opinion[] }

const BOX = {
  name: '63F61506',
  person: '72918355',
  zip: '1DEED5C8',
  address: '6E8C25C8',
  tel: '2C7D61E8',
  mail: '187DCA73',
  place: '2D0A9F35',
  // ご意見記載欄の空の段落（はじめ・書く字の形に使うもの・終わり）
  textFirst: '49A146DC',
  textLine: '64A6D08A',
  textLast: '063A3838',
};
// ご意見記載欄の空の段落の数と、1行に入るおよその字数。書いた行のぶん空の段落を減らし、用紙が2枚目に延びにくいようにする
const TEXT_ROWS = 22;
const TEXT_COLS = 43;

// XML に書けない字（制御文字・組になっていないサロゲート）は除く
export const xmlText = (s: string) =>
  s.replace(/\t/g, ' ').replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const run = (s: string, size = '') =>
  `<w:r><w:rPr><w:rFonts w:hAnsi="ＭＳ ゴシック" w:hint="eastAsia"/><w:color w:val="auto"/>${size}</w:rPr><w:t xml:space="preserve">${xmlText(s)}</w:t></w:r>`;

function paragraph(xml: string, id: string) {
  const at = xml.indexOf(`w14:paraId="${id}"`);
  const start = xml.lastIndexOf('<w:p ', at);
  const end = xml.indexOf('</w:p>', at) + '</w:p>'.length;
  if (at < 0 || start < 0) throw new Error(`用紙に段落 ${id} が無い`);
  return { start, end, text: xml.slice(start, end) };
}
function edit(xml: string, id: string, f: (p: string) => string) {
  const { start, end, text } = paragraph(xml, id);
  const next = f(text);
  if (next === text) throw new Error(`用紙の段落 ${id} に書けない`);
  return xml.slice(0, start) + next + xml.slice(end);
}
const append = (runs: string) => (p: string) => p.replace('</w:p>', () => `${runs}</w:p>`);
// 段落の書式（pPr）だけを残し、中の字を入れ替える
const rewrite = (runs: string) => (p: string) => p.replace(/(<\/w:pPr>)[\s\S]*<\/w:p>$/, (_, ppr: string) => `${ppr}${runs}</w:p>`);

// 郵便番号の7桁の数字。7桁でなければ null
export function zipDigits(s: string) {
  const d = s.normalize('NFKC').replace(/[〒\s\-‐‑–—―−ー]/g, '');
  return /^\d{7}$/.test(d) ? d : null;
}

// ご意見記載欄に書く行。2つ以上あるときは、用紙の「複数ある場合は、ご意見の最初に該当するページ及び行番号を記入」に合わせる
export function opinionLines(opinions: Opinion[]) {
  const body = (s: string) => s.trim().split(/\r\n|\r|\n/);
  if (opinions.length === 1) return body(opinions[0].text);
  return opinions.flatMap((o, i) => [...(i ? [''] : []), `【意見${i + 1}】${o.place.trim()}`, ...body(o.text)]);
}

// 用紙を自分で作る人が写すための、書いてある意見の全文。用紙の場所の欄に当たるものが無いので、1つだけのときも場所を頭に書く
export function opinionText(opinions: Opinion[]) {
  const written = opinions.filter((o) => o.text.trim());
  const place = written.length === 1 ? written[0].place.trim() : '';
  return written.length ? [...(place ? [place] : []), ...opinionLines(written)].join('\n') : '';
}

export function fillDocument(xml: string, v: FormValues) {
  let x = edit(xml, BOX.name, append(run(v.name.trim())));
  if (v.person.trim()) x = edit(x, BOX.person, rewrite(run(`団体の場合：担当者名（　${v.person.trim()}　）`)));
  const zip = zipDigits(v.zip);
  if (zip) x = edit(x, BOX.zip, rewrite(run(`〒${zip.slice(0, 3)}－${zip.slice(3)}`)));
  x = edit(x, BOX.address, append(run(v.address.trim())));
  // 「電話番号」の字は均等割り付けのフィールドなので残し、その後ろ（：　（　））だけを書き換える
  if (v.tel.trim()) {
    x = edit(x, BOX.tel, (p) => p.replace(/(w:fldCharType="end"\/><\/w:r>)[\s\S]*<\/w:p>$/, (_, end: string) => `${end}${run(`：${v.tel.trim()}`)}</w:p>`));
  }
  if (v.mail.trim()) x = edit(x, BOX.mail, append(run(v.mail.trim())));

  const place = v.opinions.length > 1 ? '複数（下の欄に記入）' : v.opinions[0].place.trim();
  if (place) x = edit(x, BOX.place, rewrite(run(place, '<w:sz w:val="24"/><w:szCs w:val="24"/>')));

  const line = paragraph(x, BOX.textLine).text.replace(/ w14:(paraId|textId)="\w+"/g, '');
  const lines = opinionLines(v.opinions);
  const used = lines.reduce((n, l) => n + Math.max(1, Math.ceil([...l].length / TEXT_COLS)), 0);
  const filled = lines.map((l) => (l ? append(run(l))(line) : line)).join('') + line.repeat(Math.max(0, TEXT_ROWS - used));
  return x.slice(0, paragraph(x, BOX.textFirst).start) + filled + x.slice(paragraph(x, BOX.textLast).end);
}

export const fillForm = (parts: DocxParts, v: FormValues): DocxParts =>
  parts.map(([name, text]) => [name, name === 'word/document.xml' ? fillDocument(text, v) : text]);

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// 圧縮しない zip にする（ブラウザの圧縮の機能の有無によらず作れるように）。ファイルの名前は英数字だけ
export function zipStore(parts: DocxParts): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const files = parts.map(([name, text]) => {
    const data = enc.encode(text);
    return { name: enc.encode(name), data, crc: crc32(data) };
  });
  const local = files.reduce((n, f) => n + 30 + f.name.length + f.data.length, 0);
  const central = files.reduce((n, f) => n + 46 + f.name.length, 0);
  const out = new Uint8Array(local + central + 22);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (n: number) => { view.setUint16(at, n, true); at += 2; };
  const u32 = (n: number) => { view.setUint32(at, n, true); at += 4; };
  const bytes = (b: Uint8Array) => { out.set(b, at); at += b.length; };
  // 要る版・印・圧縮なし・時刻・日付（1980-01-01）・CRC・大きさ・名前の長さ・追加の欄
  const common = (f: (typeof files)[number]) => {
    u16(20); u16(0); u16(0); u16(0); u16(0x21); u32(f.crc); u32(f.data.length); u32(f.data.length); u16(f.name.length); u16(0);
  };
  const offsets = files.map((f) => {
    const offset = at;
    u32(0x04034b50); common(f); bytes(f.name); bytes(f.data);
    return offset;
  });
  files.forEach((f, i) => {
    u32(0x02014b50); u16(20); common(f); u16(0); u16(0); u16(0); u32(0); u32(offsets[i]); bytes(f.name);
  });
  u32(0x06054b50); u16(0); u16(0); u16(files.length); u16(files.length); u32(central); u32(local); u16(0);
  return out;
}

export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
