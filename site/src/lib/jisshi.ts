// 新・沖縄21世紀ビジョン実施計画の本文（data/extracted/jisshi。scripts/extract_jisshi.py）のうち、沖縄県PDCA の報告に無いものを、既存のページで使う形にする
// （報告と重なる施策の方向・主な取組・計画値などは報告から出す。docs/data.md の12章）
import { load, nameKey, periodName, sameKey, type ShuyouGroup } from './data.ts';
import { onceBy } from './memo.ts';
import { planSourceLink } from './plans.ts';
import { PLAN_PERIODS, yearsLong } from './years.ts';
import type { HonbunTable, JisshiHonbunRow } from './types.ts';

export type JisshiPlan = 'zenki' | 'chuki';
// 報告の年度の計画期間の実施計画
export const planOfYear = (y: number): JisshiPlan => (periodName(y) === '前期' ? 'zenki' : 'chuki');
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

// 表の後ろに続く、県が書いた考え方などの文（小見出しと段落）
export interface PlanText { kind: 'label' | 'p'; text: string }

// 主要指標（基本施策ごとの表。2つの指標がある基本施策もある）。targets は R9・R13（前期は R6 も）の目標値、national は全国の現状（参考）。
// reason は表の後ろの「【指標設定の考え方】」「【目標値設定の考え方】」の文（表の指標すべてについて1つ）
export interface ShuyouPlan { name: string; targets: { label: string; v: string }[]; national: string }
export interface ShuyouPlanTable { rows: ShuyouPlan[]; reason: PlanText[]; source: string; page: number; transcribed: boolean }

const headLabel = (s: string) => s.normalize('NFKC').replace(/\s/g, '');
// セルの行を印字の順に1行にする。文の途中の折り返し（ひらがなや「、」で終わる行）は詰め、ほかは空白で区切る（「男性72.57年 女性75.45年」）
const cellLine = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean)
  .reduce((a, l) => (!a ? l : /[\u3041-\u309f、（(]$/.test(a) || /^[（(]/.test(l) ? a + l : `${a} ${l}`), '');

export function shuyouPlanRows(t: HonbunTable): ShuyouPlan[] {
  const labels = t.head[0].map((c) => headLabel(c.text));
  return t.body.map((r) => ({
    name: r[0].text.replace(/\n/g, ''),
    targets: labels.flatMap((l, i) => (/^R\d+年度目標値$/.test(l) ? [{ label: l.replace(/目標値$/, ''), v: cellLine(r[i].text) }] : [])),
    national: cellLine(r[labels.findIndex((l) => l.startsWith('全国'))]?.text ?? ''),
  }));
}

// 表の後ろの考え方の文。次の表・図・見出しか、協働の主体の小見出しで終わる。終わりの図の出典（「出典：…」）と、
// その前の図の題名（句点の無い短い行）は、図を読まないので除く
export function reasonAfter(blocks: JisshiHonbunRow[], i: number): PlanText[] {
  const out: PlanText[] = [];
  for (let j = i + 1; j < blocks.length; j++) {
    const b = blocks[j];
    if ((b.kind !== 'label' && b.kind !== 'p') || b.text === '協働が期待される主体と役割') break;
    out.push({ kind: b.kind, text: b.text });
  }
  while (out.length && out.at(-1)!.kind === 'p' && (out.at(-1)!.text.startsWith('出典') || !out.at(-1)!.text.includes('。'))) out.pop();
  return out;
}

const shuyouByKihon = onceBy((plan: JisshiPlan) => {
  const m = new Map<string, ShuyouPlanTable>();
  let kihon: string | undefined;
  const blocks = load(`jisshi/${plan}`);
  blocks.forEach((b, i) => {
    if (b.kind === 'h' && b.level <= 3) kihon = b.level === 3 ? b.pdca : undefined;
    else if (b.kind === 'table' && b.table === 'shuyou' && kihon) {
      m.set(kihon, { rows: shuyouPlanRows(b), reason: reasonAfter(blocks, i), source: b.source, page: b.page, transcribed: Boolean(b.transcribed) });
    }
  });
  return m;
});
export const shuyouPlanTable = (plan: JisshiPlan, kihonId: string) => shuyouByKihon(plan).get(kihonId);

// 報告の主要指標（年度をまたいだまとまり）に当たる、その最後の報告の計画期間の実施計画の行。名前で結び付ける
export function shuyouPlanOf(kihonId: string, g: ShuyouGroup) {
  const plan = planOfYear(g.latest.year);
  const t = shuyouPlanTable(plan, kihonId);
  const k = sameKey(nameKey(g.latest.name));
  const row = t?.rows.find((r) => sameKey(nameKey(r.name)) === k);
  return t && row ? { plan, table: t, row } : null;
}

// 成果指標（施策ごとに表が1つ。報告では男女別などに分かれて複数の成果指標になっているものもある）。
// targets は表の目標値（中期は R9、前期は R6）と表の後ろの行（「R13年度の目標値：19.0％（挑戦的な目標27.8％）」）、national は全国の現状値（参考）、
// refs は基準値に添えた【参考値】などと、表の後ろの「※」の注記
export interface SeikaPlan { targets: { label: string; v: string; note: string }[]; national: string; refs: string[]; source: string; page: number; transcribed: boolean }

// セルの値（「8.2％\n（R２年度）\n【参考値】\n7.5％\n（R元年度）」）を、値と【参考値】などの後ろに分ける
function cellValue(text: string): { v: string; refs: string[] } {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const k = lines.findIndex((l) => l.startsWith('【'));
  const refs: string[] = [];
  if (k >= 0) {
    for (const l of lines.slice(k)) {
      if (l.startsWith('【')) refs.push(`${l.replace(/^【(.+)】$/, '$1')}: `);
      else refs[refs.length - 1] += refs[refs.length - 1].endsWith(': ') || /^[（(]/.test(l) ? l : ` ${l}`;
    }
  }
  return { v: cellLine((k < 0 ? lines : lines.slice(0, k)).join('\n')), refs };
}

const TARGET_LINE = /^(R[0-9０-９]+年度)の目標値\s*[：:]\s*(.+)$/s;
function targetOf(label: string, text: string) {
  const p = text.match(/^(.*\S)\s*[（(]([^（()）]+)[）)]$/);
  return { label: label.normalize('NFKC'), v: p ? p[1] : text, note: p ? p[2] : '' };
}

export function seikaPlanOf(t: HonbunTable, after: string[]): SeikaPlan | null {
  const labels = t.head[0]?.map((c) => headLabel(c.text)) ?? [];
  const row = t.body[0];
  if (!row || t.body.length !== 1 || row.length !== labels.length) return null;
  const cells = labels.map((l, i) => ({ l, ...cellValue(row[i].text) }));
  const goal = cells.find((c) => /^R\d+年度の目標値$/.test(c.l));
  const base = cells.find((c) => c.l.endsWith('基準値') && !c.l.startsWith('全国'));
  const nat = cells.find((c) => c.l.startsWith('全国'));
  // 目標値の行は折り返して次の行に続くことがある（指標が2つの成果指標の「…利用者数2,615人」「登録者数1,200人（累計）」など）ので、
  // 目標値でも「※」の注記でもない行は、前の目標値の続きとする
  const lines: { label: string; text: string }[] = [];
  const notes: string[] = [];
  for (const a of after) {
    const m = a.match(TARGET_LINE);
    if (m) lines.push({ label: m[1], text: m[2].trim() });
    else if (a.startsWith('※')) notes.push(a);
    else if (lines.length) lines[lines.length - 1].text += ` ${a}`;
  }
  return {
    targets: [
      ...(goal ? [targetOf(goal.l.replace(/の目標値$/, ''), goal.v)] : []),
      ...lines.map((x) => targetOf(x.label, x.text)),
    ],
    national: nat?.v ?? '',
    refs: [...(base?.refs ?? []).map((r) => `基準値の${r}`), ...notes],
    source: t.source,
    page: t.page,
    transcribed: false,
  };
}

const seikaByShisaku = onceBy((plan: JisshiPlan) => {
  const m = new Map<string, SeikaPlan>();
  let shisaku: string | undefined;
  const blocks = load(`jisshi/${plan}`);
  blocks.forEach((b, i) => {
    if (b.kind === 'h') shisaku = b.level === 5 ? b.pdca : undefined;
    else if (b.kind === 'table' && b.table === 'seika' && shisaku) {
      const after: string[] = [];
      for (let j = i + 1; j < blocks.length; j++) {
        const n = blocks[j];
        if (n.kind !== 'p') break;
        after.push(n.text);
      }
      const p = seikaPlanOf(b, after);
      if (p) m.set(shisaku, { ...p, transcribed: Boolean(b.transcribed) });
    }
  });
  return m;
});
export const seikaPlan = (plan: JisshiPlan, shisakuId: string) => seikaByShisaku(plan).get(shisakuId);
