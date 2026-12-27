// 基本計画の改定（案）への意見提出用紙を作るページ（pages/iken/kaitei.astro）。用紙に書き込むのは lib/youshiki.ts。
//  - 氏名・住所・連絡先は、どこにも送らず、残さない。意見は下書き（lib/iken-draft.ts）に残し、ほかのタブで足した場所や直した文もここに出す。締め切りのあとに開いたら下書きを消す
//  - 改定（案）のページから ?basho=（ページと行）付きで来たら、その場所の意見の欄を足す
//  - 用紙を作ったあとに書き直したら、古い用紙を送らないように、作り直すよう知らせる
import { boshuState } from '../lib/iken.ts';
import { DOCX_TYPE, fillForm, opinionText, zipDigits, zipStore, type DocxParts, type FormValues, type Opinion } from '../lib/youshiki.ts';
import { PLACE_MAX, addPlace, onDraftChange, readDraft, writeDraft } from '../lib/iken-draft.ts';
import { getJsonOr } from './fetch-json.ts';
import { moving } from './motion.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = document.querySelector<HTMLFormElement>('#iken-form');

if (form) {
  const { start = '', end = '', src = '', srcFallback = '', file: fileName = '', subject = '' } = form.dataset;
  const isOpen = () => boshuState({ start, end }) === 'open';
  const showState = () => {
    document.querySelector<HTMLElement>('[data-iken-open]')!.hidden = !isOpen();
    document.querySelector<HTMLElement>('[data-iken-closed]')!.hidden = isOpen();
  };
  showState();
  if (boshuState({ start, end }) === 'closed') writeDraft([]);

  const list = $<HTMLOListElement>('ops');
  const status = $('iken-status');
  const shareBox = $('iken-share');
  const shareStatus = $('iken-share-status');
  const items = () => [...list.querySelectorAll<HTMLElement>('[data-op]')];
  const placeOf = (li: HTMLElement) => li.querySelector<HTMLInputElement>('[data-place]')!;
  const textOf = (li: HTMLElement) => li.querySelector<HTMLTextAreaElement>('[data-text]')!;
  const opinions = (): Opinion[] => items().map((li) => ({ place: placeOf(li).value, text: textOf(li).value }));

  let made: File | null = null;
  const changed = () => {
    if (made) {
      made = null;
      shareBox.hidden = true;
      status.textContent = '用紙を作ったあとに内容が変わりました。もう一度、用紙を作ってください。';
    }
  };
  const save = () => writeDraft(opinions());

  const blank = items()[0].cloneNode(true) as HTMLElement;
  let nextId = 2;
  const moveBtn = (li: HTMLElement, dir: number) => li.querySelector<HTMLButtonElement>(`[data-op-move="${dir}"]`)!;
  const renumber = () => {
    const all = items();
    all.forEach((li, i) => {
      for (const n of li.querySelectorAll('[data-op-n]')) n.textContent = String(i + 1);
      li.querySelector<HTMLElement>('[data-op-btns]')!.hidden = all.length === 1;
      moveBtn(li, -1).disabled = i === 0;
      moveBtn(li, 1).disabled = i === all.length - 1;
    });
  };
  const add = () => {
    const li = blank.cloneNode(true) as HTMLElement;
    const id = nextId++;
    for (const el of li.querySelectorAll('[id], [for], [aria-describedby]')) {
      for (const a of ['id', 'for', 'aria-describedby']) {
        const v = el.getAttribute(a);
        if (v) el.setAttribute(a, v.replace(/^(op-\w+-)1/, `$1${id}`));
      }
    }
    list.append(li);
    renumber();
    return li;
  };

  // 欄を、渡した意見のとおりにする。変わらない欄は触らない（書いている途中のカーソルを動かさない）
  const show = (next: Opinion[]) => {
    const want = next.length ? next : [{ place: '', text: '' }];
    if (JSON.stringify(want) === JSON.stringify(opinions())) return;
    while (items().length < want.length) add();
    for (const li of items().slice(want.length)) li.remove();
    items().forEach((li, i) => {
      if (placeOf(li).value !== want[i].place) placeOf(li).value = want[i].place;
      if (textOf(li).value !== want[i].text) textOf(li).value = want[i].text;
    });
    renumber();
    changed();
  };
  show(readDraft());
  onDraftChange(() => show(readDraft()));

  const place = new URLSearchParams(location.search).get('basho')?.slice(0, PLACE_MAX);
  if (place && isOpen()) {
    // 読み込み直しで同じ欄がまた足されないように、URL から外す
    history.replaceState(history.state, '', location.pathname);
    show(addPlace(opinions(), place));
    save();
    textOf(items().find((li) => placeOf(li).value === place)!).focus();
  }

  // 確かめてほしい欄の一覧。直した欄から消える
  const badList = $('iken-bad');
  const showBad = () => {
    const bad = [...form.querySelectorAll<HTMLElement>('[aria-invalid]')];
    badList.replaceChildren(...bad.map((el) => {
      const a = document.createElement('a');
      const op = el.closest<HTMLElement>('[data-op]');
      a.href = `#${el.id}`;
      a.textContent = `${op ? `意見${items().indexOf(op) + 1}: ` : ''}${errorOf(el).textContent}`;
      a.addEventListener('click', (e) => { e.preventDefault(); el.focus(); });
      const li = document.createElement('li');
      li.append(a);
      return li;
    }));
    badList.hidden = !bad.length;
    if (bad.length) status.textContent = `確かめてほしい欄が${bad.length}か所あります`;
    else if (status.classList.contains('bad')) status.textContent = '';
    status.classList.toggle('bad', !!bad.length);
  };
  const errorOf = (el: HTMLElement) => $(el.getAttribute('aria-describedby')!.split(' ').at(-1)!);
  const setError = (el: HTMLElement, message: string) => {
    const err = errorOf(el);
    err.textContent = message;
    err.hidden = !message;
    if (message) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
  };

  form.addEventListener('input', (e) => {
    const el = e.target as HTMLElement;
    if (el.hasAttribute('aria-invalid')) setError(el, '');
    // 電話番号とメールアドレスはどちらかでよいので、メールアドレスを書いたら電話番号の知らせも消す
    if (el.id === 'f-mail') setError(input('tel'), '');
    if (!badList.hidden) showBad();
    changed();
    save();
  });
  $('op-add').addEventListener('click', () => {
    placeOf(add()).focus();
    changed();
    save();
  });
  // 隣の意見と入れ替える。用紙にもこの順で入る
  const move = (li: HTMLElement, dir: number) => {
    const other = items()[items().indexOf(li) + dir];
    if (!other) return;
    const pair = [li, other];
    const from = pair.map((x) => x.getBoundingClientRect().top + scrollY);
    if (dir < 0) other.before(li);
    else other.after(li);
    renumber();
    if (!badList.hidden) showBad();
    // 端まで動くと押したボタンが押せなくなるので、反対のボタンに移す
    (moveBtn(li, dir).disabled ? moveBtn(li, -dir) : moveBtn(li, dir)).focus();
    $('op-status').textContent = `${items().indexOf(li) + 1}番目に動かしました`;
    if (moving()) {
      pair.forEach((x, i) => x.animate([{ transform: `translateY(${from[i] - x.getBoundingClientRect().top - scrollY}px)` }, {}], { duration: 200, easing: 'ease-out' }));
    }
    changed();
    save();
  };
  list.addEventListener('click', (e) => {
    const mover = (e.target as Element).closest<HTMLElement>('[data-op-move]');
    if (mover) return move(mover.closest<HTMLElement>('[data-op]')!, Number(mover.dataset.opMove));
    const btn = (e.target as Element).closest('[data-op-del]');
    const li = btn?.closest<HTMLElement>('[data-op]');
    if (!li) return;
    if (textOf(li).value.trim() && !confirm('この意見を消しますか？')) return;
    const i = items().indexOf(li);
    li.remove();
    renumber();
    if (!badList.hidden) showBad();
    items()[Math.min(i, items().length - 1)].querySelector<HTMLElement>('.op-h')!.focus();
    changed();
    save();
  });

  $('op-clear').addEventListener('click', () => {
    if (!confirm('意見の下書きを全部消しますか？')) return;
    show([]);
    setError(textOf(items()[0]), '');
    if (!badList.hidden) showBad();
    save();
    placeOf(items()[0]).focus();
  });

  let copyTimer = 0;
  $('op-copy').addEventListener('click', async () => {
    const text = opinionText(opinions());
    const say = $('op-copy-status');
    clearTimeout(copyTimer);
    if (!text) say.textContent = '意見がまだ書かれていません';
    else {
      try {
        await navigator.clipboard.writeText(text);
        say.textContent = '✓ コピーしました';
      } catch {
        say.textContent = 'コピーできませんでした。意見の欄から写してください';
      }
    }
    copyTimer = window.setTimeout(() => { say.textContent = ''; }, 4000);
  });

  const input = (id: string) => $<HTMLInputElement>(`f-${id}`);
  // 書かれていない・書き方の違う欄に知らせを出し、その欄を返す
  const check = () => {
    const bad: HTMLElement[] = [];
    const need = (el: HTMLElement, message: string) => {
      setError(el, message);
      if (message) bad.push(el);
    };
    for (const li of items()) need(textOf(li), textOf(li).value.trim() ? '' : items().length > 1 ? '意見を書いてください。書かないときは、上の「消す」で欄を消してください' : '意見を書いてください');
    need(input('name'), input('name').value.trim() ? '' : '氏名か団体名を書いてください');
    need(input('zip'), !input('zip').value.trim() || zipDigits(input('zip').value) ? '' : '郵便番号は7桁の数字で書いてください');
    need(input('address'), input('address').value.trim() ? '' : '住所か所在地を書いてください');
    const [tel, mail] = [input('tel').value.trim(), input('mail').value.trim()];
    need(input('tel'), tel || mail ? '' : '電話番号かメールアドレスのどちらかを書いてください');
    need(input('mail'), !mail || input('mail').validity.valid ? '' : 'メールアドレスの書き方を確かめてください');
    return bad;
  };

  const download = (f: File) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    document.body.append(a);
    a.click();
    a.remove();
    // すぐに消すと、保存が始まる前に無くなるブラウザがある
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };

  const makeBtn = $<HTMLButtonElement>('iken-make-btn');
  makeBtn.addEventListener('click', async () => {
    if (!isOpen()) return showState();
    const bad = check();
    showBad();
    if (bad.length) return bad[0].focus();
    const v: FormValues = {
      name: input('name').value, person: input('person').value, zip: input('zip').value, address: input('address').value,
      tel: input('tel').value, mail: input('mail').value, opinions: opinions(),
    };
    makeBtn.disabled = true;
    try {
      const parts = await getJsonOr<DocxParts>(src, srcFallback);
      made = new File([zipStore(fillForm(parts, v))], fileName, { type: DOCX_TYPE });
      download(made);
      status.textContent = `「${fileName}」を作りました。保存されたことを確かめて、「5. メールに添付して送る」に進んでください。`;
      shareStatus.textContent = '';
      shareBox.hidden = !(matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [made] }));
    } catch {
      status.textContent = '用紙を作れませんでした。通信の状態を確かめて、もう一度押してください。';
    } finally {
      makeBtn.disabled = false;
    }
  });

  $('iken-share-btn').addEventListener('click', async () => {
    if (!made) return;
    shareStatus.textContent = '';
    try {
      await navigator.share({ files: [made], title: subject });
    } catch (e) {
      // 自分で閉じたときは何も言わない。canShare が通っても、Word のファイルを渡せないブラウザがある
      if ((e as DOMException).name !== 'AbortError') shareStatus.textContent = 'このブラウザでは渡せませんでした。「メールを開く」から、保存したファイルを添付してください。';
    }
  });
}
