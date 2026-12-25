// 意見提出用紙の中身の、名前の変わらない控え（scripts/fetch-json.ts の getJsonOr）
import { jsonResponse } from '../../lib/hashed.ts';
import { youshikiJson } from '../../lib/youshiki-template.ts';

export const GET = () => jsonResponse(youshikiJson());
