// 新・沖縄21世紀ビジョン実施計画の本文（data/extracted/jisshi。scripts/extract_jisshi.py）のうち、沖縄県PDCA の報告に無いものを、既存のページで使う形にする
// （報告と重なる施策の方向・主な取組・計画値などは報告から出す。docs/data.md の12章）
import { load } from './data.ts';
import { onceBy } from './memo.ts';
import { planSourceLink } from './plans.ts';
import { PLAN_PERIODS, yearsLong } from './years.ts';
import type { HonbunTable } from './types.ts';

export type JisshiPlan = 'zenki' | 'chuki';
const period = (ys: number[]) => yearsLong(ys[0], ys.at(-1));
export const JISSHI_PLANS: Record<JisshiPlan, { name: string; period: string }> = {
  zenki: { name: '前期実施計画', period: period(PLAN_PERIODS[0]) },
  chuki: { name: '中期実施計画', period: period(PLAN_PERIODS[1]) },
};

// 協働が期待される主体と役割（基本施策ごとの表）。役割は印字の「・」の箇条
export interface Kyodo { who: string; roles: string[] }
export interface KyodoTable { rows: Kyodo[]; source: string; pages: number[]; transcribed: boolean }

// セルの改行は、右の端の近くで折り返した行でも入っていることがあるので、「・」で始まらない行は前の箇条の続きとする
const BULLET = /^[・･]\s*/;
function roleItems(text: string): string[] {
  const out: string[] = [];
  for (const l of text.split('\n').map((x) => x.trim()).filter(Boolean)) {
    if (BULLET.test(l) || !out.length) out.push(l.replace(BULLET, ''));
    else out[out.length - 1] += l;
  }
  return out;
}

export function kyodoRows(t: HonbunTable): Kyodo[] {
  return t.body.map(([who, roles]) => ({ who: who.text.replace(/\n/g, ''), roles: roleItems(roles.text) }));
}

const kyodoByKihon = onceBy((plan: JisshiPlan) => {
  const m = new Map<string, KyodoTable>();
  let kihon: string | undefined;
  for (const b of load(`jisshi/${plan}`)) {
    if (b.kind === 'h' && b.level <= 3) kihon = b.level === 3 ? b.pdca : undefined;
    else if (b.kind === 'table' && b.table === 'kyodo' && kihon) {
      m.set(kihon, { rows: kyodoRows(b), source: b.source, pages: b.pages ?? [b.page], transcribed: Boolean(b.transcribed) });
    }
  }
  return m;
});
export const kyodoOf = (plan: JisshiPlan, kihonId: string) => kyodoByKihon(plan).get(kihonId);

// 前期と中期で主体と役割がすべて同じか（同じなら前期は畳んで並べず、同じと書くだけにする）。
// 画像から読んだページは英数字を半角にしている（docs/data.md の12章）ので、全角・半角の違いは同じとする
const flat = (t: KyodoTable) => JSON.stringify(t.rows).normalize('NFKC');
export const sameKyodo = (a: KyodoTable, b: KyodoTable) => flat(a) === flat(b);

// 表の出典（実施計画の PDF の分冊とページ。ページをまたいだ表は「15〜16ページ」）
export function kyodoSourceLink(t: KyodoTable) {
  const s = planSourceLink('jisshi', t.source, t.pages[0]);
  if (!s || t.pages.length < 2) return s;
  return { href: s.href, label: s.label.replace(/ \d+ページ$/, ` ${t.pages[0]}〜${t.pages.at(-1)}ページ`) };
}
