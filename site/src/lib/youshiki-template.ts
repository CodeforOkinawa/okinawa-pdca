// 県の「意見提出用紙」（src/assets/youshiki-kaitei.docx。県の募集のページ〔lib/iken.ts の KAITEI_BOSHU〕から 2026-12-25 に取ったまま）を、
// ブラウザで記入できるように、中の XML を並べた JSON にする。ビルドの中でだけ使う（Node の機能を使う）
import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { sha8 } from './hashed.ts';
import { once } from './memo.ts';
import type { DocxParts } from './youshiki.ts';

// zip の終わりの目次をたどって、中のファイルを文字で取り出す（用紙の中は XML だけ）
export function unzipText(zip: Buffer): DocxParts {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let at = zip.readUInt32LE(end + 16);
  return Array.from({ length: zip.readUInt16LE(end + 10) }, () => {
    const [method, size] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20)];
    const [nameLen, extra, comment] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf-8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extra + comment;
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(from, from + size);
    return [name, (method ? inflateRawSync(data) : data).toString('utf-8')];
  });
}

export const youshikiParts = once(() => unzipText(fs.readFileSync(path.resolve(process.cwd(), 'src/assets/youshiki-kaitei.docx'))));
export const youshikiJson = once(() => JSON.stringify(youshikiParts()));
export const youshikiHash = once(() => sha8(youshikiJson()));
