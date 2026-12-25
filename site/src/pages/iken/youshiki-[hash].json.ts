// 意見提出用紙の中身（lib/youshiki-template.ts）。名前に中身のハッシュを入れて書き出し、ずっとキャッシュさせる（public/_headers）
import { jsonResponse } from '../../lib/hashed.ts';
import { youshikiHash, youshikiJson } from '../../lib/youshiki-template.ts';

export const getStaticPaths = () => [{ params: { hash: youshikiHash() } }];

export const GET = () => jsonResponse(youshikiJson());
