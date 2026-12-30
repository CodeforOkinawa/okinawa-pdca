// data/extracted（コミットした抽出結果）を読み、サイトが前提にしていることが成り立つかを確かめる。
// 件数が公表値と合うかは make check で見るので、ここではサイトの側で結び付け・URL・出典が欠けないかを見る
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  load, YEARS, LATEST, nameKey, sameKey, torikumiKey, formerNames, getShisakuList, getSampleShisaku, SAMPLE_SHISAKU, getKihonList, getShuyou, shuyouRows, shuyouAnchor, getShuyouStatus, SHUYOU_BINS, getTorikumiGroups, getSeikaGroups, torikumiPage, budgetOf,
  getTorikumi, getSeika, trendPoints, seikaDept, deptHref, sectionHref, deptSourcePages, shisakuDepts, DEPTS, sourceLink,
  amountEntries, fundAmounts, visionAmountEntries, FUNDS, budgetGroups, budgetKey, isNoBudgetName, sameAmount, budgetProjectSeries, judgeByGrid, seikaGroupsOf, seikaNameMatches, SEIKA_ALIASES, seikaAlias, getShouraizou, getPlanTree, SHUYOU_COUNT, planPath, planParents,
  countStatuses, kiyoOf, seikaKey, seikaFormerNames, seikaHref, renameCandidates, repostsOf, budgetCardsOf, pastBudgetProjectsOf, budgetProjectOf, getBudgetProjects, budgetProjectEntries, amountTotal, commonShisakuCount, distinctTorikumiCount, indicatorOf, katsudouNameKey, firstYearOf, PATTERNS, statusesOf, torikumiRows, getShuyouGroups, shuyouStatusOfCard, type TorikumiGroup,
} from '../src/lib/data.ts';
import { activityRuns } from '../src/lib/katsudou.ts';
import { BUDGET_RENAMES, KATSUDOU_RENAMES, SEIKA_RENAMES, TORIKUMI_RENAMES, TORIKUMI_REPOSTS } from '../src/lib/renames.ts';
import { getThemes, unthemed } from '../src/lib/themes.ts';
import { allHead, futureHead, themeHead, total } from '../src/lib/heads.ts';
import { themeIconSvg } from '../src/lib/icons.ts';
import {
  planSourceLink, kankoSeikaList, kankoShisakuList, RM_JUDGEMENTS, IKKATSU_LATEST, ikkatsuGroups, ikkatsuOf, ikkatsuHref, ikkatsuAnchor, ikkatsuDept,
} from '../src/lib/plans.ts';

// 当てはまらなかったものを、先頭の数件だけメッセージに出す
const none = <T>(bad: T[], show: (x: T) => string) => assert.deepEqual(bad.slice(0, 5).map(show), [], `${bad.length} 件`);

test('抽出側の名前の key（name_key）と、サイトの nameKey が同じ規則になっている', () => {
  // 年度をまたいだ取組のまとまり・部局票や個別計画との結び付けは、どちらも名前の key で照らし合わせる
  for (const file of ['torikumi', 'bukyoku/torikumi', 'bukyoku/kiyo', 'kanko/torikumi', 'kanko/seika', 'ikkatsu/jigyo'] as const) {
    const rows: { name: string; key: string }[] = load(file);
    none(rows.filter((r) => nameKey(r.name) !== r.key), (r) => `${file}: ${r.name} → ${r.key}`);
  }
});

test('施策総括表に印字された判定（A〜G）は、取組の内訳と成果指標の達成率から区分表で計算したものと同じ', () => {
  // 判定・「主な取組数」の内訳・達成率の読み取りが互いに矛盾しないことの確かめ（区分表のマスの置き方の確かめにもなる）。
  // 成果指標が2つ以上ある施策は達成率を平均する（施策総括表の印字はこの平均と合う。概要版の件数は100%で頭打ちにした平均とみられ、少しずれる）
  const bad: string[] = [];
  for (const s of load('shisaku')) {
    if (!s.judge || !s.summary_counts) continue;
    const n = Object.values(s.summary_counts).reduce((a, b) => a + b, 0);
    const rates = load('seika').filter((x) => x.year === s.year && x.shisaku_id === s.id)
      .map((x) => (x.rate != null ? x.rate : x.rate_raw === '達成' ? 100 : x.rate_raw === '未達成' ? 0 : null)).filter((v): v is number => v != null);
    if (!n || !rates.length) continue;
    const k = judgeByGrid((100 * (s.summary_counts['順調'] || 0)) / n, rates.reduce((a, b) => a + b, 0) / rates.length);
    if (k !== s.judge) bad.push(`${s.year} ${s.id}: 印字 ${s.judge}・計算 ${k}`);
  }
  none(bad, (x) => x);
});

test('施策は施策コードの順に並ぶ（1-1-a-2 の次に 1-1-a-10）', () => {
  const tuple = (id: string) => id.split('-').map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const ids = getShisakuList().map((s) => s.id);
  const bad = ids.slice(1).filter((id, i) => {
    const [a, b] = [tuple(ids[i]), tuple(id)];
    const k = a.findIndex((x, j) => x !== b[j]);
    return k >= 0 && a[k] > b[k];
  });
  none(bad, (id) => id);
});

test('取組のページの URL が重複しない', () => {
  const hrefs = getTorikumiGroups().map((g) => g.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
});

test('成果指標のカードの id とシェア用のページの URL が重複せず、どの成果指標（各年度の行）もどれかのまとまりに入る', () => {
  const groups = getSeikaGroups();
  assert.equal(new Set(groups.map((g) => g.href)).size, groups.length);
  assert.equal(new Set(groups.map((g) => g.share)).size, groups.length);
  const inGroups = new Set(groups.flatMap((g) => Object.values(g.years)));
  none(load('seika').filter((x) => !inGroups.has(x)), (x) => `${x.year} ${x.shisaku_id} ${x.name}`);
});

test('印字の名前で見分けられない成果指標は、どれも内訳の名前で出し、その名前のほかの年度の指標とまとめる（SEIKA_ALIASES）', () => {
  // 同じ施策の同じ年度に同じ名前の指標が2つ以上ある行は、どれも SEIKA_ALIASES で名前が付く（新しい年度の報告で増えたら、ページの画像で内訳を確かめて足す）
  const rows = load('seika');
  const count = new Map<string, number>();
  for (const x of rows) count.set(`${x.year}|${x.shisaku_id}|${nameKey(x.name)}`, (count.get(`${x.year}|${x.shisaku_id}|${nameKey(x.name)}`) || 0) + 1);
  const twins = rows.filter((x) => count.get(`${x.year}|${x.shisaku_id}|${nameKey(x.name)}`)! > 1);
  none(twins.filter((x) => !seikaAlias(x)), (x) => `${x.year} ${x.shisaku_id} ${x.name}`);
  // 表の名前はどれも使われている（抽出を直して印字の名前が変わったら、ここで分かる）
  const used = new Set(rows.flatMap((x) => seikaAlias(x)?.name ?? []));
  none(SEIKA_ALIASES.flatMap((a) => Object.values(a.names).filter((n) => !used.has(n))), (n) => n);
  // 内訳の名前のページは、内訳の名前で載っている年度とまとまる（R7 の就職内定率は R4〜R6 の（大学）（短大）（専門学校）と）
  const g = getSeikaGroups().filter((x) => x.shisaku.id === '5-3-c-3');
  assert.deepEqual(g.map((x) => [x.name.replace(/^.*の就職内定率/, ''), Object.keys(x.years).join(',')]), [
    ['（大学）', '2022,2023,2024,2025'], ['（短大）', '2022,2023,2024,2025'], ['（専門学校）', '2022,2023,2024,2025'],
  ]);
});

test('部局票の「対応する成果指標」は、その施策のその年度の成果指標すべてに当たる（県は施策の成果指標をまとめて書いている）', () => {
  // 取組ごとに分かれていないので、成果指標と取組を名前で結び付けない（成果指標は施策のページで、施策の取組と並べて出す）。
  // 「〜及び〜」「野菜・果樹・花き類の〜」「〜児童生徒の割合」のようにまとめた名前でも、内訳の指標に当たること（seikaNameMatches）。
  // 県が取組ごとに書き分けるようになったら、ここが落ちる。そのときは成果指標と取組を結び付けて見せるかを考える
  const bad = load('bukyoku/torikumi').flatMap((b) =>
    seikaGroupsOf(b.shisaku_id).filter((x) => x.years[b.year] && !seikaNameMatches(b.seika_name, x.years[b.year].name)).map((x) => [b, x] as const));
  none(bad, ([b, x]) => `${b.year} ${b.shisaku_id} ${b.name}: 「${b.seika_name}」→「${x.years[b.year].name}」`);
});


test('どの施策も、いずれかのくらしのテーマに入る', () => {
  none(unthemed(), (s) => `${s.id} ${s.name}`);
});

test('くらしのテーマの include・exclude の施策 ID が実在する', () => {
  const ids = new Set(getShisakuList().map((s) => s.id));
  const themes = getThemes();
  assert.equal(new Set(themes.map((t) => t.id)).size, themes.length, 'テーマの id が重複している');
  none(themes.flatMap((t) => [...t.include, ...t.exclude].filter((id) => !ids.has(id)).map((id) => `${t.id}: ${id}`)), (x) => x);
});

test('くらしのテーマの決め方の言葉に、正規表現の記号が残らない', () => {
  // テーマのページの「このサイト独自の分類」の説明に「〇〇」「〇〇」と出す
  none(getThemes().flatMap((t) => t.words.filter((w) => !w || /[()[\]?*+.\\^$]/.test(w)).map((w) => `${t.id}: ${w}`)), (x) => x);
});

test('どのくらしのテーマも4年度とも主な取組と成果指標があり、4年間の推移の最新の年度は頭の数と同じ', () => {
  // 推移は年度ごとの行（trendPoints）、頭は年度をまたいでまとめた取組・成果指標（lib/heads.ts）で数えるので、最新の年度で数がずれないか
  const bad = getThemes().flatMap((t) => {
    const pick = (x: { shisaku_id: string }) => t.idSet.has(x.shisaku_id);
    const points = trendPoints(pick, pick);
    const head = themeHead(t);
    const last = points.at(-1)!;
    return [
      ...points.filter((p) => !p.aN || !p.bN).map((p) => `${t.id} ${p.y}: 取組 ${p.aN}・成果指標 ${p.bN}`),
      ...(last.aN !== total(head.tori) || last.aOk !== (head.tori['順調'] || 0) || last.bN !== head.seika || last.bOk !== head.reached
        ? [`${t.id}: 推移 ${last.aOk}/${last.aN}・${last.bOk}/${last.bN}、頭 ${head.tori['順調']}/${total(head.tori)}・${head.reached}/${head.seika}`]
        : []),
    ];
  });
  none(bad, (x) => x);
});

test('県全体の頭の主な取組の内訳は、取組をさがすの最新の年度の件数と同じで、将来像ごとの頭の合計とも同じ', () => {
  // 頭は最新の年度の行（lib/heads.ts）、取組をさがすは年度をまたいでまとめた取組で数えるので、トップの3つの段の数とリンク先の件数がずれないか
  const all = allHead();
  const latest = getTorikumiGroups().flatMap((g) => g.statuses.at(-1) ?? []);
  assert.deepEqual(all.tori, countStatuses(latest, (s) => s));
  const futures = getShouraizou().map((v) => futureHead(v.id));
  for (const k of Object.keys(all.tori)) assert.equal(futures.reduce((n, h) => n + (h.tori[k] || 0), 0), all.tori[k], k);
  assert.equal(futures.reduce((n, h) => n + h.seika, 0), all.seika);
});

test('どのくらしのテーマにもアイコンがある', () => {
  // アイコンは lib/icons.ts の THEME_ICONS。テーマを足したらここにも足す
  none(getThemes().filter((t) => !/<(path|circle|rect)/.test(themeIconSvg(t.id))), (t) => `${t.id} ${t.label}`);
});

test('沖縄県PDCA の抽出結果は、どの行も出典（県の PDF のページ）にたどれる', () => {
  for (const file of ['shisaku', 'kihon', 'torikumi', 'seika', 'shuyou', 'shuyou_gaiyou', 'bukyoku/torikumi', 'bukyoku/kiyo'] as const) {
    const rows: { source: string; page: number }[] = load(file);
    none(rows.filter((r) => !r.page || !sourceLink(r.source, r.page)), (r) => `${file}: ${r.source} p.${r.page}`);
  }
});

test('成果指標への寄与の状況は、どの行も同じ施策の最新の報告の取組に結び付き、どの施策にも票がある', () => {
  const rows = load('bukyoku/kiyo');
  const linked = new Set(getTorikumiGroups().flatMap((g) => kiyoOf(g)?.rows ?? []));
  none(rows.filter((r) => !linked.has(r)), (r) => `${r.shisaku_id} ${r.name}`);
  // 文か「－」のどちらかを必ず持つ（読めなかった欄を「記載なし」にしない）
  none(rows.filter((r) => !r.text === !r.raw), (r) => `${r.shisaku_id} ${r.name}`);
  // 票を読めていない施策があると、その取組がすべて「票に載っていない」になる
  const read = new Set(rows.map((r) => r.shisaku_id));
  none(getShisakuList().filter((s) => !read.has(s.id)), (s) => s.id);
  // 再掲の取組も、ほかの施策の文を出さない
  none(getTorikumiGroups().filter((g) => kiyoOf(g)?.rows.some((r) => r.shisaku_id !== g.shisaku.id)), (g) => g.href);
});

test('個別計画などの抽出結果も、どの行も出典にたどれる', () => {
  for (const file of ['kanko/shisaku', 'kanko/torikumi', 'kanko/seika', 'ikkatsu/jigyo', 'hyoka/kihon'] as const) {
    const kind = file.split('/')[0] as 'kanko' | 'ikkatsu' | 'hyoka';
    const rows: { source: string; page: number }[] = load(file);
    none(rows.filter((r) => !r.page || !planSourceLink(kind, r.source, r.page)), (r) => `${file}: ${r.source} p.${r.page}`);
  }
});

test('最新の年度の取組・成果指標の部局には、どれも部局のページがある', () => {
  const depts = new Set([
    ...getTorikumi(LATEST).map((t) => t.dept),
    ...getSeika(LATEST).map(seikaDept),
    ...getTorikumiGroups().map((g) => g.dept),
  ]);
  none([...depts].filter((d) => !deptHref(d)), (d) => d || '（空）');
});

test('最新の年度の取組の所管部課は、部局のページの課ごとの図に行がある', () => {
  // 取組のページの「所管」のリンクは、部局のページのその課の行へ飛ぶ。部局のページの課の行は、最新の年度の取組の所管部課で作る
  none(getTorikumi(LATEST).filter((t) => !sectionHref(t.section)?.includes('#') || deptHref(t.section) !== deptHref(t.dept)), (t) => `${t.shisaku_id} ${t.name}: ${t.section}（${t.dept}）`);
});

test('施策にかかわる部局（関係部等と取組の部局）には、どれも部局のページがある', () => {
  // 部局のページの施策の一覧と、施策をさがすの部局の絞り込みは、shisakuDepts で同じように数える
  none(getShisakuList().flatMap((s) => shisakuDepts(s).filter((d) => !deptHref(d.dept)).map((d) => `${s.id}: ${d.dept}`)), (x) => x);
});

test('どの部局のページにも、出典の検証票のページがある', () => {
  none(DEPTS.filter((d) => !deptSourcePages(d.name).length), (d) => d.name);
});

test('書き方の違いだけで名前が変わった取組・成果指標（R7からの「こども」など）は、年度をまたいで1つにまとまる', () => {
  // 同じ施策に、sameKey が同じ取組のまとまりが2つ以上ない
  const seen = new Map<string, number>();
  for (const g of getTorikumiGroups()) {
    const k = `${g.shisaku.id}|${sameKey(g.key)}`;
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  none([...seen].filter(([, n]) => n > 1), ([k]) => k);
  // 例: R4〜R6 は「沖縄子供の…」、R7 は「沖縄こどもの…」
  const g = getTorikumiGroups().find((x) => x.shisaku.id === '2-1-a-1' && x.latest.name === '沖縄こどもの貧困緊急対策事業（支援コーディネーターの配置）');
  assert.ok(g);
  assert.deepEqual(g.statuses.map(Boolean), [true, true, true, true]);
  assert.equal(g.years[2022].name, '沖縄子供の貧困緊急対策事業（支援コーディネーターの配置）');
  // どの年度の名前から引いても、まとめたページと部局票の記載にたどれる
  for (const y of YEARS) {
    assert.equal(torikumiPage('2-1-a-1', g.years[y].key), g.href);
    assert.ok(budgetOf(y, '2-1-a-1', g.key), `${y} の部局票`);
  }
  // 成果指標も、R6までの「子供の…」とR7の「こどもの…」が1つの行になる
  const s = getSeikaGroups().find((x) => x.shisaku.id === '2-1-a-1' && x.latest.name === 'こどもの貧困対策支援員による支援人数');
  assert.ok(s);
  assert.deepEqual(YEARS.filter((y) => s.years[y]), YEARS);
});

test('名前が変わった成果指標（SEIKA_RENAMES）は、前の名前の年度と新しい名前の年度が1つの指標にまとまる', () => {
  const rows = load('seika');
  const rowsOf = (shisaku: string, name: string) => rows.filter((x) => x.shisaku_id === shisaku && sameKey(nameKey(x.name)) === sameKey(nameKey(name)));
  for (const r of SEIKA_RENAMES) {
    const from = rowsOf(r.shisaku, r.from);
    const to = rowsOf(r.shisaku, r.to);
    assert.ok(from.length && to.length, `${r.shisaku}: ${r.from} → ${r.to} が報告に無い`);
    // 前の名前の報告が終わった後に、新しい名前の報告が始まる（同じ年度に両方は載っていない）。担当部課は同じ
    assert.ok(Math.max(...from.map((x) => x.year)) < Math.min(...to.map((x) => x.year)), `${r.shisaku}: ${r.from} と ${r.to} の年度が重なる`);
    const last = from.reduce((a, b) => (b.year > a.year ? b : a));
    assert.equal(seikaDept(last), seikaDept(to[0]), `${r.shisaku}: ${r.to} の担当部課`);
    // 新しい名前のまとまりに、前の名前の年度も入り、ページは新しい名前の key のもの
    const g = seikaGroupsOf(r.shisaku).find((x) => x.latest.name === r.to);
    assert.ok(g, `${r.shisaku}: ${r.to}`);
    assert.deepEqual(from.filter((x) => g.years[x.year]?.name !== r.from), [], `${r.shisaku}: ${r.from}`);
    assert.equal(g.href, seikaHref(r.shisaku, `${seikaKey(r.shisaku, nameKey(r.from))}#1`));
    assert.deepEqual(seikaFormerNames(g), [{ name: r.from, years: from.map((x) => x.year).sort() }]);
  }
  // 1つのまとまりに、同じ年度の指標が2つ入らない（2つの指標を同じ新しい名前に読み替えていない。同じ印字の名前で並ぶ指標は SEIKA_ALIASES で分けるので除く）
  const seen = new Map<string, number>();
  for (const x of rows) {
    if (seikaAlias(x)) continue;
    const k = `${x.year}|${x.shisaku_id}|${seikaKey(x.shisaku_id, nameKey(x.name))}`;
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  none([...seen].filter(([, n]) => n > 1), ([k]) => k);
  // 例: 1-1-b-1 の「一般廃棄物のリサイクル率」は R4〜R6 の「一般廃棄物及び産業廃棄物のリサイクル率（一般廃棄物のリサイクル率）」と4年分つながる
  const g = getSeikaGroups().find((x) => x.shisaku.id === '1-1-b-1' && x.name === '一般廃棄物のリサイクル率');
  assert.ok(g);
  assert.deepEqual(YEARS.filter((y) => g.years[y]), YEARS);
  // 読み替えの無い指標には前の名前が無い
  assert.deepEqual(seikaFormerNames(getSeikaGroups().find((x) => x.shisaku.id === '1-1-a-1')!), []);
});

test('名前が変わった取組（TORIKUMI_RENAMES）は、前の名前の年度と新しい名前の年度が1つの取組にまとまる', () => {
  const rows = load('torikumi');
  const yearsOf = (shisaku: string, name: string) => rows.filter((t) => t.shisaku_id === shisaku && t.key === nameKey(name)).map((t) => t.year);
  for (const r of TORIKUMI_RENAMES) {
    for (const s of r.shisaku) {
      // 前の名前の報告が終わった後に、新しい名前の報告が始まる（同じ年度に両方は載っていない）
      const from = yearsOf(s, r.from);
      const to = yearsOf(s, r.to);
      assert.ok(from.length && to.length, `${s}: ${r.from} → ${r.to} が報告に無い`);
      assert.ok(Math.max(...from) < Math.min(...to), `${s}: ${r.from} と ${r.to} の年度が重なる`);
      // 新しい名前のまとまりに、前の名前の年度も入る
      const g = getTorikumiGroups().find((x) => x.shisaku.id === s && x.latest.name === r.to);
      assert.ok(g, `${s}: ${r.to}`);
      assert.deepEqual(from.filter((y) => g.years[y]?.name !== r.from), [], `${s}: ${r.from}`);
      assert.equal(torikumiPage(s, nameKey(r.from)), g.href);
    }
  }
  // 1つのまとまりに、同じ年度の取組が2つ入らない（2つの取組を同じ新しい名前に読み替えていない）
  const seen = new Map<string, number>();
  for (const t of rows) {
    const k = `${t.year}|${t.shisaku_id}|${torikumiKey(t.shisaku_id, t.key)}`;
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  none([...seen].filter(([, n]) => n > 1), ([k]) => k);
  // 例: R6までは「〜導入促進事業（講演会・体験学習等啓発イベント）」、R7は「〜導入促進（講演会・体験学習等啓発イベント）」。どの年度も部局票の記載にたどれる
  const g = getTorikumiGroups().find((x) => x.shisaku.id === '1-1-a-2' && x.latest.name === '鉄軌道を含む新たな公共交通システムの導入促進（講演会・体験学習等啓発イベント）');
  assert.ok(g);
  assert.deepEqual(g.statuses.map(Boolean), [true, true, true, true]);
  for (const y of YEARS) assert.ok(budgetOf(y, '1-1-a-2', g.key), `${y} の部局票`);
  assert.deepEqual(formerNames(g), [{ name: '鉄軌道を含む新たな公共交通システムの導入促進事業（講演会・体験学習等啓発イベント）', years: [2022, 2023, 2024] }]);
  // 前の名前のまま R7 にも載っている施策では、読み替えない（3-2-a-1 の「ICTを活用した観光危機情報の収集・発信」は R7 で活動指標が変わった別の中身）
  const ict = getTorikumiGroups().find((x) => x.shisaku.id === '3-2-a-1' && x.latest.name === 'ICTを活用した観光危機情報の収集・発信');
  assert.ok(ict);
  assert.deepEqual(formerNames(ict), []);
});

const groupOf = (shisaku: string, name: string) => getTorikumiGroups().find((x) => x.shisaku.id === shisaku && x.latest.name === name)!;

test('名前が変わった活動指標（KATSUDOU_RENAMES）は、前の名前の年度と新しい名前の年度が1つの図と表にまとまる', () => {
  for (const r of KATSUDOU_RENAMES) {
    for (const s of r.shisaku) {
      const g = groupOf(s, r.torikumi);
      assert.ok(g, `${s}: ${r.torikumi}`);
      // 前の名前の年度が終わった後に、新しい名前の年度が始まる（同じ年度に両方は載っていない）
      const yearsOf = (name: string) => YEARS.filter((y) => g.years[y] && katsudouNameKey(indicatorOf(g, y)) === katsudouNameKey(name));
      const [from, to] = [yearsOf(r.from), yearsOf(r.to)];
      assert.ok(from.length && to.length, `${s} ${r.torikumi}: ${r.from} → ${r.to} が報告に無い`);
      assert.ok(Math.max(...from) < Math.min(...to), `${s} ${r.torikumi}: ${r.from} と ${r.to} の年度が重なる`);
      // いまの活動指標（group 0）に前の名前の年度も入り、見出しは新しい名前、前の名前は formers に残る
      const run = activityRuns(g).find((x) => x.group === 0)!;
      assert.deepEqual([...from, ...to].filter((y) => !run.years.some((x) => x.y === y)), [], `${s} ${r.torikumi}`);
      assert.equal(katsudouNameKey(run.indicator), katsudouNameKey(r.to));
      assert.ok(run.formers.some((f) => katsudouNameKey(f.name) === katsudouNameKey(r.from)), `${s} ${r.torikumi}: 前の名前`);
    }
  }
});

test('活動指標は、書き方の違いと「（累計）」「（内訳）」の付け外しをそろえて年度をつなぎ、測るものが変わったものは分ける', () => {
  const runs = (s: string, name: string) => activityRuns(groupOf(s, name)).filter((r, i, all) => all.findIndex((x) => x.group === r.group) === i);
  // 「子供の居場所の箇所数（内訳）」→「こどもの居場所の箇所数（内訳）」は書き方の違いだけなので4年分つなぐ
  const kodomo = runs('2-1-b-1', '沖縄こどもの貧困緊急対策事業（市町村事業）');
  assert.equal(kodomo.length, 1);
  assert.deepEqual(kodomo[0].years.filter((y) => !y.future).map((y) => y.y), YEARS);
  // R6 の「〜支援数（内訳）」と R7 の「〜支援数（累計）」は同じ活動指標。前の名前を出す
  const gan = runs('3-7-c-5', '含蜜糖振興対策（設備更新）');
  assert.equal(gan.length, 1);
  assert.deepEqual(gan[0].formers.map((f) => f.name), ['含蜜糖製造事業者への支援数（内訳）']);
  // 測るものが変わった活動指標（サポート・相談対応件数 → 実証実験支援件数）は、別の図と表のまま
  assert.equal(runs('3-3-a-2', 'デジタル技術・サービスを活用した実証実験に対する支援').length, 2);
});

test('書き方の違いだけの前の名前も、取組・成果指標・活動指標で同じように出典に出す', () => {
  const r4to6 = [2022, 2023, 2024];
  assert.deepEqual(formerNames(groupOf('2-1-a-2', '沖縄こども調査')), [{ name: '沖縄子ども調査', years: r4to6 }]);
  assert.deepEqual(seikaFormerNames(getSeikaGroups().find((x) => x.shisaku.id === '2-1-b-1' && x.name === 'こどもの居場所の利用者数')!), [{ name: '子供の居場所の利用者数', years: r4to6 }]);
  const run = activityRuns(groupOf('2-1-b-1', '沖縄こどもの貧困緊急対策事業（市町村事業）'))[0];
  assert.deepEqual(run.formers, [{ name: '子供の居場所の箇所数（内訳）', years: r4to6 }]);
});

test('別の施策に移った取組は、前回までの取組・後続の取組に出し、同じ施策の再掲には出さない', () => {
  // R6 まで 3-(9)-ア-③、R7 から 3-(9)-イ-③ に載っている（予算事業「スポーツイベント支援事業」と活動指標が同じ）
  const ev6 = groupOf('3-9-a-3', 'スポーツイベント開催支援');
  const ev7 = groupOf('3-9-b-3', 'スポーツイベント開催の支援');
  assert.ok(renameCandidates(ev6).some((c) => c.group === ev7 && c.moved && c.after));
  assert.ok(renameCandidates(ev7).some((c) => c.group === ev6 && c.moved && !c.after));
  // 同じ名前で施策を移った「沖縄平和賞の開催」は、年度が重ならないので再掲ではない
  const p6 = groupOf('4-1-a-2', '沖縄平和賞の開催');
  const p7 = groupOf('4-1-a-1', '沖縄平和賞の開催');
  assert.deepEqual(repostsOf(p6), []);
  assert.ok(renameCandidates(p6).some((c) => c.group === p7 && c.moved));
  // 別の施策の候補は、同じ予算事業があり、境目の年度の活動指標が同じもの
  for (const g of getTorikumiGroups()) {
    for (const c of renameCandidates(g).filter((x) => x.moved)) {
      const [a, b] = c.after ? [indicatorOf(g, g.latest.year), indicatorOf(c.group, firstYearOf(c.group))] : [indicatorOf(g, firstYearOf(g)), indicatorOf(c.group, c.group.latest.year)];
      assert.ok(c.shared.length && katsudouNameKey(a) === katsudouNameKey(b), `${g.href} → ${c.group.href}`);
    }
  }
});

test('再掲は、同じ年度に同じ名前で載っている別の施策の取組と、名前を変えて載っている取組（TORIKUMI_REPOSTS）で、互いに出る', () => {
  // 名前を変えて載っている取組は、両方が載っている年度のすべてで、所管課・決算見込額・活動指標と計画・実績・進捗状況が同じ（書き方の違いはそろえる）
  const same = (s: string) => s.normalize('NFKC').replace(/\s/g, '');
  for (const set of TORIKUMI_REPOSTS) {
    const gs = set.map((r) => groupOf(r.shisaku, r.name));
    for (const a of gs) {
      for (const b of gs.filter((x) => x !== a)) {
        assert.notEqual(a.shisaku.id, b.shisaku.id);
        const r = repostsOf(a).find((x) => x.group === b);
        assert.ok(r, `${a.href} → ${b.href}`);
        assert.deepEqual([r.name, r.partial, r.years.length > 0], [b.latest.name, false, true]);
        for (const y of r.years) {
          const [x, z] = [a.years[y]!, b.years[y]!];
          assert.deepEqual([x.section, x.budget, same(x.indicator), same(x.target), same(x.actual), x.status], [z.section, z.budget, same(z.indicator), same(z.target), same(z.actual), z.status], `${y} ${a.href} ${b.href}`);
        }
      }
    }
  }
  // 名前は年度ごとにも比べる。R6まで同じ名前で、R7で 2-4-a-1 だけ名前が変わった取組は、R4〜R6 の再掲
  const ict = repostsOf(groupOf('2-4-a-1', 'ICTを活用した関係機関との連携体制構築')).find((x) => x.group === groupOf('3-2-a-1', 'ICTを活用した観光危機情報の収集・発信'));
  assert.ok(ict);
  assert.deepEqual([ict.years, ict.partial, ict.name], [[2022, 2023, 2024], true, null]);
  // どちらの取組のページにも、同じ年度の再掲として出る
  for (const g of getTorikumiGroups()) {
    for (const r of repostsOf(g)) assert.ok(repostsOf(r.group).some((x) => x.group === g && x.years.join() === r.years.join()), `${g.href} → ${r.group.href}`);
  }
  // 「2施策に共通」の数は、再掲の相手とこの取組を合わせた施策の数。年度を渡すと、その年度に再掲だったものだけ（R7 は ICT の取組を数えない）
  const ict7 = groupOf('2-4-a-1', 'ICTを活用した関係機関との連携体制構築');
  assert.deepEqual([commonShisakuCount(ict7), commonShisakuCount(ict7, LATEST)], [2, 0]);
  // 重なりを除いた取組の数（トップに添える）は、どの年度も延べ件数より少ない。R7 は 1,534件 → 1,335件（2026-10-17 に数えた）
  for (const y of YEARS) assert.ok(distinctTorikumiCount(y) < getTorikumiGroups().filter((g) => g.years[y]).length, String(y));
  assert.equal(distinctTorikumiCount(2025), 1335);
});

test('財源が「―」の金額は、同じ報告・同じ予算事業名・同じ金額で財源の書かれたものがあれば数えない', () => {
  for (const report of YEARS) {
    for (const kind of ['settled', 'estimate', 'initial'] as const) {
      const es = amountEntries(report, kind);
      const src = (e: (typeof es)[number]) => (kind === 'initial' ? e.source_next : e.source);
      const written = new Set(es.filter((e) => !isNoBudgetName(src(e))).map((e) => `${budgetKey(e.budgetName)}|${e.amount}`));
      for (const e of es) if (isNoBudgetName(src(e))) assert.ok(!written.has(`${budgetKey(e.budgetName)}|${e.amount}`), `${report} ${kind} ${e.budgetName}`);
    }
  }
  // 家畜伝染病予防事業の R7 の決算見込額 1.5億円は、取組によって財源が「各省計上」と「―」
  assert.equal(amountTotal(budgetProjectEntries(budgetProjectOf('家畜伝染病予防事業')!).filter((e) => e.report === 2025 && e.kind === 'estimate')), 149955);
});

test('同じ報告・同じ予算事業名・同じ財源で、違いが1%以下の金額は1回だけ数える（最初に出てくる取組の金額）', () => {
  for (const report of YEARS) {
    for (const kind of ['settled', 'estimate', 'initial'] as const) {
      const es = amountEntries(report, kind);
      const src = (e: (typeof es)[number]) => (kind === 'initial' ? e.source_next : e.source);
      for (const [, xs] of Map.groupBy(es, (e) => `${budgetKey(e.budgetName)}|${budgetKey(src(e))}`)) {
        for (const [i, a] of xs.entries()) for (const b of xs.slice(i + 1)) assert.ok(!sameAmount(a.amount, b.amount), `${report} ${kind} ${a.budgetName} ${a.amount} ${b.amount}`);
      }
    }
  }
  // マングース対策事業の R7 の決算見込額は、取組によって 100,119千円と 100,118千円
  const mongoose = budgetProjectOf('マングース対策事業')!;
  assert.equal(amountTotal(budgetProjectEntries(mongoose).filter((e) => e.report === 2025 && e.kind === 'estimate')), 100119);
});

test('予算事業の金額の推移は、決算額を書いている取組が決算見込額を書いている取組より少ない年度は、決算見込額にする', () => {
  // 農業集落排水事業の R6 は、R6 の報告の決算見込額が2取組（再掲は1件）、R7 の報告の決算額が1取組（2-8-b-2 の取組の R7 の票に金額が無い）
  const s = budgetProjectSeries(budgetProjectOf('農業集落排水事業')!);
  assert.deepEqual(s.filter((x) => x.fy === 2023 || x.fy === 2024).map((x) => [x.fy, x.kind]), [[2023, 'settled'], [2024, 'estimate']]);
});

test('予算事業は、名前の変更を翌年度の予算事業名でつなぎ、取組が続いている別の予算事業に乗り換えたものはつながない', () => {
  // R6「琉球歴史文化芸術興隆事業」→ R7「伝統文化活性化事業」（名前は似ていないが、同じ取組の予算事業の名前の変更。lib/renames.ts の BUDGET_RENAMES）
  const dento = budgetProjectOf('伝統文化活性化事業');
  assert.ok(dento);
  assert.equal(budgetProjectOf('琉球歴史文化芸術興隆事業'), dento);
  // R6 の「琉球歴史文化芸術興隆事業」に1つになった前の予算事業はつながない（2つ以上が1つになったもの）
  for (const n of ['国立劇場おきなわ鑑賞層拡大事業', '琉球歴史文化の日周知啓発推進事業']) assert.notEqual(budgetProjectOf(n), dento, n);
  // 名前の似ていない、題材の変わった予算事業（ヘチマ → クルマエビの研究）・広い予算から個別の事業へ移ったものはつながない
  assert.notEqual(budgetProjectOf('PAV耐性クルマエビ導入事業'), budgetProjectOf('ネクストブレイク島野菜！ナーベーラー特産化事業'));
  assert.notEqual(budgetProjectOf('プラスチック問題対策普及啓発事業'), budgetProjectOf('万国津梁会議費'));
  // 名前の似ている変更はつなぐ
  assert.equal(budgetProjectOf('新たな公共交通システム導入促進事業'), budgetProjectOf('鉄軌道を含む新たな公共交通システム導入促進事業'));
  // 「文化資源を活用した沖縄観光の魅力アップ支援事業」は、R6 にも別の取組で続いているので、この取組が乗り換えただけ
  assert.notEqual(budgetProjectOf('文化資源を活用した沖縄観光の魅力アップ支援事業'), dento);
  assert.notEqual(budgetProjectOf('与那原マリーナ管理運営費'), budgetProjectOf('港湾調査費'));
  // 書き方の違い（子供・こども）と、同じ名前のくり返しは同じ予算事業。予算事業の欄の「国直轄」「市町村事業」「事業なし」「予算措置なし」は県の予算事業の名前ではない
  assert.equal(budgetProjectOf('沖縄子供の貧困緊急対策事業'), budgetProjectOf('沖縄こどもの貧困緊急対策事業'));
  assert.equal(budgetProjectOf('犯罪抑止対策強化事業犯罪抑止対策強化事業'), budgetProjectOf('犯罪抑止対策強化事業'));
  assert.equal(budgetProjectOf('犯罪抑止対策強化事業')!.name, '犯罪抑止対策強化事業');
  for (const n of ['国直轄', '市町村事業', '市町村事業市町村事業', '事業なし', '予算措置なし', '予算事業なし', '―']) assert.equal(budgetProjectOf(n), undefined, n);
  // 確かめた名前の変更（BUDGET_RENAMES）は、どれも予算事業の名前で、つながっている
  for (const r of BUDGET_RENAMES) assert.ok(budgetProjectOf(r.from) && budgetProjectOf(r.from) === budgetProjectOf(r.to), `${r.from} → ${r.to}`);
  // 予算事業ごとの金額（重複を除いたもの）は、予算と財源の合計の一部（名前の無い予算事業の分だけ少ない）
  const projects = getBudgetProjects();
  for (const report of YEARS) {
    const sum = projects.reduce((a, p) => a + amountTotal(budgetProjectEntries(p).filter((e) => e.report === report && e.kind === 'estimate')), 0);
    assert.ok(sum <= amountTotal(amountEntries(report, 'estimate')) && sum > 0, String(report));
  }
});

test('予算の金額は、財源ごと・将来像ごとに分けて足すと全体の金額になる（トップの予算の全体像・予算と財源・将来像のページ）', () => {
  for (const report of YEARS) {
    for (const kind of ['settled', 'estimate', 'initial'] as const) {
      const all = amountTotal(amountEntries(report, kind));
      const byFund = fundAmounts(amountEntries(report, kind));
      assert.deepEqual(Object.keys(byFund), FUNDS.map((f) => f.key));
      assert.equal(Object.values(byFund).reduce((a, n) => a + n, 0), all, `${report} ${kind} 財源`);
      assert.equal(getShouraizou().reduce((a, v) => a + amountTotal(visionAmountEntries(report, kind, v.id)), 0), all, `${report} ${kind} 将来像`);
    }
  }
});

test('取組の予算は、最後の報告の予算事業ごとの決算見込額と同じ予算事業の取組にし、ほかの取組と同じ額のくり返し（予算事業全体の金額）を数える', () => {
  // クリーンエネルギーアイランド推進事業の R7 の決算見込額 2,081万円は5つの取組に同じ額で書かれている
  const mg = budgetCardsOf(groupOf('1-1-a-1', '地域マイクログリッドの導入促進'));
  assert.deepEqual(mg.map((c) => [c.name, c.amount, c.sharedWith, c.others.length]), [['クリーンエネルギーアイランド推進事業', 20813, 4, 4]]);
  // 取組ごとに違う額が書かれている予算事業（街路）は、くり返しではない
  assert.deepEqual(budgetCardsOf(groupOf('1-1-c-4', '街路整備事業（県管理道路）')).map((c) => [c.amount, c.sharedWith, c.others.length]), [[1314857, 0, 1]]);
  // 最後の報告（R6）の部局票が無い取組は、前の報告の予算事業のページへつなぐ
  const umi = groupOf('2-4-c-6', '安全対策優良海域レジャー提供業者の普及、取得促進');
  assert.equal(budgetCardsOf(umi).length, 0);
  assert.deepEqual(pastBudgetProjectsOf(umi).map((x) => x.years), [[2022, 2023]]);
  // 3つの施策に載っている「伝統芸能の海外公演」は1件（報告書の順で最初の施策）
  const dento = budgetCardsOf(groupOf('1-4-a-2', '国立劇場おきなわの伝統芸能県外公演'));
  assert.deepEqual(dento[0].others.filter((x) => x.group.latest.name === '伝統芸能の海外公演').map((x) => x.group.shisaku.id), ['1-4-a-2']);
  for (const g of getTorikumiGroups()) {
    const reposts = repostsOf(g).map((r) => r.group);
    for (const c of budgetCardsOf(g)) {
      assert.ok(c.sharedWith <= c.others.length, g.href);
      for (const x of c.others) {
        assert.ok(x.group !== g && !reposts.includes(x.group) && x.years.includes(g.latest.year), `${g.href} → ${x.group.href}`);
      }
    }
  }
});

test('主要指標は、基準値の年が同じで基準値が違えば、名前が変わった年度を別の指標にする', () => {
  // 5-(2) の「将来の夢や目標を持ち、〜」は R7 で設問が変わった（R3 の基準値が 小学校82.3% → 78.3%）
  assert.deepEqual(shuyouRows('5-2').map((g) => Object.keys(g.years).map(Number)), [[2025], [2022, 2023, 2024]]);
  // 名前が変わっても、基準値の年が変わった指標（2-(7) の都市公園面積）・基準値が同じ指標（2-(1) のこども調査）は4年分つなぐ
  for (const k of ['2-1', '2-7']) assert.deepEqual(shuyouRows(k).map((g) => Object.keys(g.years).length), [4], k);
});

test('主要指標の達成状況の行き先（基本施策ページのカードの id）は、基本施策ごとに重ならず、最新の報告の指標が先に並ぶ', () => {
  for (const k of getKihonList()) {
    const groups = shuyouRows(k.id);
    const ids = groups.map((g) => shuyouAnchor(groups, g));
    assert.equal(new Set(ids).size, ids.length, k.id);
    const latest = groups.map((g) => g.latest.year === LATEST);
    assert.deepEqual(latest, [...latest].sort((a, b) => Number(b) - Number(a)), `${k.id}: 最新の報告の指標が先にない`);
  }
});

test('主要指標の達成状況（概要版）は、最新の年度の49指標で、区分ごとの数が概要版の集計と同じ', () => {
  const rows = getShuyouStatus();
  assert.equal(rows.length, 49);
  // 概要版（R7）「主要指標の達成状況1」の表: 100%以上 11・60%以上 8・0%超60%未満 14・横ばい 1・後退 11・その他 4
  assert.deepEqual(SHUYOU_BINS.map((b) => rows.filter((r) => r.bin === b.key).length), [11, 8, 14, 1, 11, 4]);
  // 将来像ごとの数（概要版の将来像ごとの棒の合計）
  assert.deepEqual([1, 2, 3, 4, 5].map((v) => rows.filter((r) => r.kihon.shouraizou === v).length), [5, 14, 18, 5, 7]);
});

test('主要指標の達成状況の名前は、基本施策ページのその指標のカードへ向く（基本施策に主要指標が2つあれば名前で選ぶ）', () => {
  for (const r of getShuyouStatus()) {
    const groups = shuyouRows(r.kihon_id);
    const ids = groups.filter((g) => g.latest.year === LATEST).map((g) => `/kihon/${r.kihon_id}/#${shuyouAnchor(groups, g)}`);
    assert.ok(ids.includes(r.href), `${r.code} ${r.name}: ${r.href}`);
  }
  const k312 = getShuyouStatus().filter((r) => r.kihon_id === '3-12');
  assert.equal(new Set(k312.map((r) => r.href)).size, 2, '3-(12) の2つの指標が同じカードに向いている');
});

test('主要指標のカードの達成状況の札は、概要版の49指標がどれも1回ずつ出て、部分に分けたカードは部分ごとに1つ', () => {
  const placed = getShuyouGroups().flatMap((g) => {
    const t = shuyouStatusOfCard(g);
    // 最新の報告に無い指標（R6まで使われていた指標）のカードには、最新の年度の札は無い
    if (g.latest.year !== LATEST) assert.equal(t.head.length + t.parts.flat().length, 0, `${g.kihon.id} ${g.latest.name}`);
    else if (g.parts.length > 1 && t.head.length === 0) assert.ok(t.parts.every((p) => p.length === 1), `${g.kihon.id} ${g.latest.name}: 札の無い部分がある`);
    return [...t.head, ...t.parts.flat()];
  });
  assert.equal(placed.length, 49);
  assert.equal(new Set(placed).size, 49);
  // 部分に分けたカードは、概要版の行の名前に部分の名前が入る（概要版も付属資料の欄の中と同じ順。3-(4) の「港湾」は概要版では「那覇港」）
  const pairs = getShuyouGroups().flatMap((g) => shuyouStatusOfCard(g).parts.flatMap((p, i) => p.map((r) => [g.parts[i].label.replace(/^[①-⑳]/, ''), r.name])));
  assert.deepEqual(pairs.filter(([label, name]) => !name.includes(label)), [['港湾', '那覇港の外貿取扱貨物量']]);
});

test('主要指標を年度をまたいでまとめても、行が落ちたり2回出たりしない', () => {
  for (const k of getKihonList()) {
    const used = shuyouRows(k.id).flatMap((g) => Object.values(g.years));
    assert.equal(new Set(used).size, used.length, `${k.id}: 2回出た行がある`);
    assert.equal(used.length, getShuyou(k.id).length, `${k.id}: 落ちた行がある`);
  }
});

test('取組の4年間の進捗状況は、報告の年度の順に並ぶ', () => {
  for (const g of getTorikumiGroups()) {
    assert.equal(g.statuses.length, YEARS.length);
    assert.deepEqual(g.statuses.map(Boolean), YEARS.map((y) => Boolean(g.years[y])), g.href);
  }
});

test('取組の活動指標のまとまりは、報告の年度を1回ずつ含み、この先の年度の計画は最新の報告にある取組のいまの活動指標にだけ付く', () => {
  const bad: string[] = [];
  for (const g of getTorikumiGroups()) {
    // 2行以上の活動指標は行ごとの run（part）になるので、同じ活動指標（group）の最初の run だけで見る
    const runs = activityRuns(g).filter((r, i, all) => all.findIndex((x) => x.group === r.group) === i);
    // 新しい活動指標が先なので、まとまりを古い順に並べ直すと報告の年度の順になる
    const reported = [...runs].reverse().flatMap((r) => r.years.filter((y) => !y.future).map((y) => y.y));
    if (reported.join() !== YEARS.filter((y) => g.years[y]).join()) bad.push(`${g.href} 年度 ${reported.join()}`);
    const future = runs.flatMap((r) => r.years.filter((y) => y.future).map((y) => ({ i: r.group, y: y.y })));
    if (future.some((f) => f.i > 0 || f.y <= LATEST || g.latest.year !== LATEST)) bad.push(`${g.href} この先の年度 ${future.map((f) => f.y).join()}`);
    // 図に置く値は、まとまりの単位でそろっている（単位の違う値は null）
    if (runs.some((r) => r.chart !== r.years.some((y) => y.actual != null))) bad.push(`${g.href} 図の有無`);
  }
  none(bad, (x) => x);
});

test('観光ロードマップの成果指標の一覧は、良い・悪いで並べ替えず報告書の順（施策の順）に並べる', () => {
  const order = kankoShisakuList().map((s) => s.id);
  const rows = kankoSeikaList();
  none(rows.filter((r) => !RM_JUDGEMENTS.some((j) => j.key === r.judgement)), (r) => `${r.x.name}: 知らない達成状況 ${r.judgement}`);
  const ranks = rows.map((r) => order.indexOf(r.rm.id));
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
});

test('予算事業ごとにまとめても、決算見込額の合計は変わらない', () => {
  const total = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0));
  const groups = budgetGroups(LATEST);
  assert.equal(total(groups.map((g) => g.estimate)), total(amountEntries(LATEST, 'estimate').map((e) => e.amount)));
  assert.equal(new Set(groups.map((g) => g.key)).size, groups.length, '同じ予算事業が2行ある');
  none(groups.filter((g) => !g.related.length), (g) => `${g.name}: 書かれている取組が無い`);
});

test('一括交付金の事業は、どれも施策のページの事業のカードにたどれる', () => {
  const groups = ikkatsuGroups();
  const anchors = groups.map((g) => ikkatsuAnchor(g.key));
  assert.equal(new Set(anchors).size, anchors.length, '事業のカードの id が重複している');
  // 施策のコードが決まらない事業（R5 の1件）だけは行き先が無い
  const bad = groups.filter((g) => {
    const href = ikkatsuHref(g);
    if (!href) return Object.values(g.years).some((r) => r.shisaku_ids.length);
    const sid = href.match(/^\/shisaku\/([^/]+)\//)![1];
    return !ikkatsuOf(sid).some((x) => x.key === g.key);
  });
  none(bad, (g) => g.latest.name);
});

test('最新の年度の一括交付金の事業の担当部局には、どれも部局のページがある', () => {
  // R4 で終わった事業には、R5 の再編の前の部局（保健医療部など）のものがある
  const latest = ikkatsuGroups().filter((g) => g.years[IKKATSU_LATEST]);
  none(latest.filter((g) => g.latest.dept && !deptHref(ikkatsuDept(g.latest.dept))), (g) => `${g.latest.name}: ${g.latest.dept}`);
});

test('将来像の名前は、印字の「〜島を目指して」から語尾を外した「〜島」になる（lib/data.ts の shouraizouName）', () => {
  const printed = load('shouraizou').filter((s) => s.year === LATEST);
  assert.equal(printed.length, 5);
  assert.ok(printed.every((s) => s.name.endsWith('島を目指して')), '報告書の印字の形が変わったら shouraizouName を見直す');
  assert.ok(getShouraizou().every((v) => v.name.endsWith('島')));
});

test('planPath: ページの階層は 将来像 → 基本施策 → 施策展開 → 施策 で、番号は施策の番号を段ごとに分けたもの', () => {
  assert.deepEqual(planPath({ shisaku: '3-1-a-1' }).map((p) => [p.code ?? '', p.label, p.href ?? '']), [
    ['', '希望と活力にあふれる豊かな島', '/future/3/'],
    ['(1)', '県民所得の着実な向上につながる企業の「稼ぐ力」の強化', '/kihon/3-1/'],
    ['ア', '全産業における労働生産性の向上', ''],
    ['①', 'リゾテックおきなわの推進による産業ＤＸの加速化', '/shisaku/3-1-a-1/'],
  ]);
  // 基本施策・施策のページは自身を入れない
  assert.deepEqual(planParents({ kihon: '3-1' }).map((p) => p.label), ['希望と活力にあふれる豊かな島']);
  assert.deepEqual(planParents({ shisaku: '3-1-a-1' }).map((p) => p.label).slice(-1), ['全産業における労働生産性の向上']);
  // どの施策でも作れて、将来像の番号と段ごとの番号をつなぐと施策の番号に戻る
  for (const s of getShisakuList()) {
    const p = planPath({ shisaku: s.id });
    assert.equal([p[0].sz, ...p.slice(1).map((x) => x.code)].join('-'), s.code);
  }
});

test('計画の目次の木には、将来像・基本施策・施策展開・施策が1回ずつ報告書の順に、最新の年度の主な取組がどれも1回ずつ報告書の番号の順に入る', () => {
  const tree = getPlanTree();
  assert.deepEqual(tree.map((v) => v.vision.id), getShouraizou().map((v) => v.id));
  const kihon = tree.flatMap((v) => v.kihon);
  assert.deepEqual(kihon.map((k) => k.kihon.id), getKihonList().map((k) => k.id));
  // 施策展開は1回ずつ。番号は基本施策の番号から続き、施策の番号の頭になる（施策が施策展開ごとにまとまって並んでいなければ、下の施策の順の比べ方で落ちる）
  const tenkai = kihon.flatMap((k) => k.tenkai.map((t) => ({ k: k.kihon, t })));
  assert.equal(new Set(tenkai.map(({ t }) => t.id)).size, tenkai.length);
  none(tenkai.filter(({ k, t }) => !t.code.startsWith(`${k.code}-`) || t.shisaku.some((s) => !s.shisaku.code.startsWith(`${t.code}-`))), ({ t }) => `${t.id} ${t.code}`);
  const shisaku = tenkai.flatMap(({ t }) => t.shisaku);
  assert.deepEqual(shisaku.map((s) => s.shisaku.id), getShisakuList().map((s) => s.id));
  const key = (shisakuId: string, no: number) => `${shisakuId}|${no}`;
  const inTree = shisaku.flatMap((s) => s.torikumi.map((g) => key(s.shisaku.id, g.latest.no)));
  assert.deepEqual([...inTree].sort(), getTorikumi(LATEST).map((t) => key(t.shisaku_id, t.no)).sort());
  none(shisaku.filter((s) => s.torikumi.some((g, i) => i > 0 && g.latest.no <= s.torikumi[i - 1].latest.no)), (s) => s.shisaku.id);
});

test('計画の目次の木の指標は、最新の年度の主要指標（概要版の数え方）と成果指標がどれも1回ずつ、その基本施策・施策の下に入る', () => {
  const kihon = getPlanTree().flatMap((v) => v.kihon);
  const shuyou = kihon.flatMap((k) => k.shuyou);
  assert.equal(shuyou.length, SHUYOU_COUNT[LATEST]);
  none(kihon.filter((k) => !k.shuyou.length || k.shuyou.some((r) => r.kihon_id !== k.kihon.id)), (k) => k.kihon.id);
  const shisaku = kihon.flatMap((k) => k.tenkai.flatMap((t) => t.shisaku));
  const seika = shisaku.flatMap((s) => s.seika.map((g) => ({ s, g })));
  assert.equal(seika.length, getSeika(LATEST).length);
  assert.equal(new Set(seika.map(({ g }) => g.href)).size, seika.length);
  none(seika.filter(({ s, g }) => g.shisaku.id !== s.shisaku.id || g.latest.year !== LATEST), ({ g }) => g.href);
});

test('「R7から」の札（施策のページの取組の行）は、取組をさがすの「R7で新しく出た」と同じ取組に付く', () => {
  const tagged = new Set(getShisakuList().flatMap((s) => torikumiRows(s).filter((r) => PATTERNS.new(statusesOf(r))).map((r) => `${s.id}|${r.key}`)));
  const filtered = new Set(getTorikumiGroups().filter((g) => g.patterns.includes('new')).map((g) => `${g.shisaku.id}|${g.key}`));
  assert.deepEqual([...tagged].sort(), [...filtered].sort());
  assert.ok(tagged.size > 0);
  // 例: R7の報告から載っている「公共交通機関のオープンデータ整備」
  const g = getTorikumiGroups().find((x) => x.shisaku.id === '3-2-d-4' && x.latest.name === '公共交通機関のオープンデータ整備');
  assert.ok(g);
  assert.ok(g.patterns.includes('new'));
  assert.equal(firstYearOf(g), LATEST);
});

test('トップの施策のサンプルは3つで、将来像がそれぞれ違い、判定が3つとも同じではなく、成果指標と主な取組がある', () => {
  // 判定が3つとも同じになったら、lib/data.ts の SAMPLE_SHISAKU を選び直す
  const items = getSampleShisaku();
  assert.deepEqual(items.map((s) => s.id), SAMPLE_SHISAKU);
  assert.equal(items.length, 3);
  assert.equal(new Set(items.map((s) => s.shouraizou)).size, 3);
  assert.ok(items.every((s) => s.judges[LATEST]));
  assert.ok(new Set(items.map((s) => s.judges[LATEST])).size > 1);
  none(items.filter((s) => !seikaGroupsOf(s.id).some((g) => g.latest.year === LATEST) || !s.torikumi.some((t) => t.year === LATEST)), (s) => s.id);
});
