#!/usr/bin/env python3
"""新・沖縄21世紀ビジョン基本計画の改定（案）の本文を取り出し、いまの基本計画の本文と比べて、変わった所を付ける。

使い方（解析用コンテナ内で実行する。先に scripts/extract_kihon.py でいまの本文を取っておく）:
  docker compose run --rm tools python scripts/extract_kaitei.py

入力: data/raw/kaitei/ の改定（案）の本文と新旧対照表、data/extracted/kihon/honbun.json（いまの本文）
出力: data/extracted/kaitei/
  honbun.json   改定（案）の本文を頭から順に並べ、いまの本文から消える所を、あった位置に挟んだもの。
                形は kihon/honbun.json と同じで、どの行も change を持つ:
                  same  変わらない
                  edit  文を直した。diff に [印, 字] の並び（印は = 同じ・+ 足した・- 消した）
                  add   改定（案）で足した
                  del   改定（案）で消した（字・ページはいまの本文のもの。見出しの id は del- を付けたもの）
                  move  ほかの所から動かした（字が違えば diff を持つ。元の del には moved_to、こちらには moved_from）
                改定（案）のかたまりは、印字の行番号の頭と終わり（line・line_end。ページをまたぐときは page_end も）を持つ。
                審議会の委員の意見書は「章・頁・行」で場所を書くので、それに使う。
                見出しの印が変わったもの（前に施策が足されて「①」が「②」になった）は、いまの印と id を old_mark・old_id に持つ。
                第4章の「⑴」「ア」「①」は、いまの本文の同じ見出しから沖縄県PDCA の ID（pdca）を受け継ぐ。
  sources.json  出典

比べ方: かたまり（見出し・段落など）の並びを、空白を除いた字が同じものでそろえ、そろわない所は字の似たものどうしを組にする
（組にならないものが add・del）。組にしたものは、空白を除いた字で比べる。消した字と足した字のあいだの1〜2字だけの同じ字は、
読みやすいように消した・足したの側に入れる。
確かめ: 新旧対照表では、改定（案）の側に、足した字を赤字で、消す字を赤字の取り消し線で印字している（消す字は、いまの側に下線を
引くだけのこともある）。赤字と、ここで足した（+）・消した（-）とした字が合うかを確かめる。
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from pathlib import Path

import pdfplumber

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_kihon import build, check_toc, read_lines, read_toc  # noqa: E402
from extract_soukatsu import load_manifest, write_json  # noqa: E402

SOURCE = "kaitei"
HONBUN = "r8_74_shiryou4.pdf"   # 改定（案）本文
TAISHO = "r8_74_shiryou5.pdf"   # 改定（案）新旧対照表
TOC_PAGES = range(2, 6)
BODY_FROM = 6
# 組にする似かたの下限（空白を除いた字の SequenceMatcher.ratio）。組にならずに隣り合って残った段落どうし・同じ段の見出しどうしは、
# REWRITE_MIN までなら書き直したもの（見出しは名前を変えたもの）として組にする。離れた所に足したものと消したものは、MOVE_MIN までなら
# 動かしたものとする
PAIR_MIN = 0.45
REWRITE_MIN = 0.25
MOVE_MIN = 0.6
# 消した字と足した字のあいだの、この字数までの同じ字は、消した・足したの側に入れる
FOLD_MAX = 1
# 確かめで知らせる、赤字とここで足した字のずれの字数の下限
REPORT_MIN = 4

# 確かめで、新旧対照表の赤字とここでの比べた結果が合わないが、ページの画像で確かめたもの（字, 理由, 確かめた日）
KNOWN: list[tuple[str, str, str]] = [
    ("（削除）※基本施策3-(9)へ移動", "新旧対照表の注記（1-(4)-ウ-③ e スポーツを 3-(9) へ移す）。本文の字ではない", "2026-11-29"),
    ("ました。本県においても、入域観光客数の大幅な減少など、観光産業への影響はもとより経済全体で大きな打撃を受け",
     "本文（資料4）の 3-(2) の前置き（91ページ 30〜31行）は、同じ句を2度印字している。新旧対照表（19ページ）は1度だけ", "2026-11-29"),
    # 以下は、新旧対照表とここで、同じ字をどちらの位置の字とみるかが違うだけのもの（どちらの読み方でも、いまの字から改定（案）の字になる）
    ("を行う医療従事者の育成・スキルアップなど遠隔医療", "2-(8)-ウ-①。県は前の「遠隔医療」を残し、ここでは後ろの「遠隔医療」を残す", "2026-11-29"),
    ("起点となる航空機整備事業", "3-(4)-イ-②。県は句を消して足す。ここでは書き直した段落として字で比べる", "2026-11-29"),
    ("市街化調整区域を多く有する", "第6章 中部圏域。県は「市町村」の前の句を消し、ここでは初めの「市」の後ろから消す", "2026-11-29"),
    ("ラグジュアリーな宿泊施設の立地促進など、", "第6章 宮古圏域。県は「、」の後ろを、ここでは前を消す", "2026-11-29"),
    ("解決の取組をスタートアップなど民間事業者の持つ新たな視点・手法を活用してビジネス化する取組に転換する支援や民間事業者との協働を通じてソーシャル・イノベーションの促進に取り組みます。",
     "3-(6)-ア-③。前の段落の終わりの文を、独立した段落に移した。県は動かした文を黒字のままにする", "2026-11-29"),
    ("児童生徒の", "5-(2)-イ-④。県は「学校における児童生徒の体力向上」を前の文から動かした字とみる", "2026-11-29"),
    ("なお、普天間飛行場については、", "第5章 1 ⑴ イ。県は、消した「ただし、普天間飛行場については」から動かした字とみる", "2026-11-29"),
    ("存・活用", "第6章 中部・南部圏域。「保存・活用」が何か所もあり、赤字の位置を本文に当てるときに別の所に当たる", "2026-11-29"),
]


def squash(s: str) -> str:
    return re.sub(r"\s+", "", s)


def body(b: dict) -> str:
    return b.get("title") if b["kind"] == "h" else b.get("text", "")


def key(b: dict) -> str:
    if b["kind"] == "fig":
        return "fig"
    lv = b.get("level", "")
    return f"{b['kind']}{lv}:{squash(body(b))}"


def similar(a: dict, b: dict) -> float:
    if a["kind"] != b["kind"] or a.get("level") != b.get("level") or a["kind"] == "fig":
        return 0.0
    sa, sb = squash(body(a)), squash(body(b))
    m = difflib.SequenceMatcher(None, sa, sb, autojunk=False)
    if a["kind"] == "h" and a["mark"] == b["mark"]:
        # 同じ位置（同じ印）の見出しは、名前を書き直したもの（3-(12)-エ「シームレスな交通体系の整備」→「持続可能な総合交通ネットワークの構築」）
        r = m.ratio()
        return max(r, PAIR_MIN) if r >= REWRITE_MIN else r
    return m.ratio() if m.quick_ratio() >= PAIR_MIN else 0.0


def pair(olds: list[dict], news: list[dict]) -> list[tuple[dict | None, dict | None]]:
    """そろわなかった所のかたまりを、順を保ったまま似たものどうし組にする（似かたの和が大きくなる組み方）。"""
    n, m = len(olds), len(news)
    sim = [[similar(a, b) for b in news] for a in olds]
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            s = sim[i][j]
            best[i][j] = max(best[i + 1][j], best[i][j + 1], (s + best[i + 1][j + 1]) if s >= PAIR_MIN else 0.0)
    out: list[tuple[dict | None, dict | None]] = []
    i = j = 0
    while i < n or j < m:
        if i < n and j < m and sim[i][j] >= PAIR_MIN and best[i][j] == sim[i][j] + best[i + 1][j + 1]:
            out.append((olds[i], news[j]))
            i, j = i + 1, j + 1
        elif j < m and (i == n or best[i][j] == best[i][j + 1]):
            out.append((None, news[j]))
            j += 1
        else:
            out.append((olds[i], None))
            i += 1
    return out


def pair_rewrites(pairs: list[tuple[dict | None, dict | None]]) -> list[tuple[dict | None, dict | None]]:
    """消すものと足すものが隣り合い、どちらも段落（または同じ段の見出し）で似ているなら、書き直したもの（見出しは名前を変えたもの）として組にする。"""
    out = list(pairs)
    k = 0
    while k + 1 < len(out):
        (a, b), (c, d) = out[k], out[k + 1]
        old, new = (a, d) if b is None and c is None else (c, b) if a is None and d is None else (None, None)
        if (old is not None and new is not None and old["kind"] == new["kind"] and old["kind"] in ("p", "h")
                and old.get("level") == new.get("level")):
            if difflib.SequenceMatcher(None, squash(body(old)), squash(body(new)), autojunk=False).ratio() >= REWRITE_MIN:
                out[k:k + 2] = [(old, new)]
        k += 1
    return out


def char_diff(old: str, new: str) -> list[list[str]]:
    """old から new への字の差。空白を除いて比べ、字は空白を含めて返す（同じ・足した字は new の、消した字は old の空白のまま）。"""
    def index(s: str) -> tuple[str, list[int]]:
        pos = [i for i, c in enumerate(s) if not c.isspace()]
        return "".join(s[i] for i in pos), pos

    so, po = index(old)
    sn, pn = index(new)

    def cut(s: str, pos: list[int], a: int, b: int) -> str:
        start = 0 if a == 0 else pos[a]
        end = len(s) if b >= len(pos) else pos[b]
        return s[start:end]

    ops = [list(op) for op in difflib.SequenceMatcher(None, so, sn, autojunk=False).get_opcodes()]
    # 変わった所のあいだの短い同じ字は、変わった所に入れる（「あり」→「あることから」が「あ」「る」…と細切れにならないように）
    merged: list[list] = []
    for k, op in enumerate(ops):
        tag = op[0]
        if (tag == "equal" and 0 < k < len(ops) - 1 and op[2] - op[1] <= FOLD_MAX):
            tag = "replace"
        if merged and tag != "equal" and merged[-1][0] != "equal":
            merged[-1] = ["replace", merged[-1][1], op[2], merged[-1][3], op[4]]
        else:
            merged.append([tag, op[1], op[2], op[3], op[4]])
    out: list[list[str]] = []
    for tag, i1, i2, j1, j2 in merged:
        if tag == "equal":
            out.append(["=", cut(new, pn, j1, j2)])
            continue
        if i2 > i1:
            out.append(["-", cut(old, po, i1, i2)])
        if j2 > j1:
            out.append(["+", cut(new, pn, j1, j2)])
    return [seg for seg in out if seg[1]]


def locate(b: dict, start: int, end: int) -> dict:
    """かたまりの字の start〜end を切り出したかたまり。行番号は breaks から、その字のある行にする。"""
    piece = {k: v for k, v in b.items() if k not in ("breaks", "line", "line_end", "page_end")}
    piece["text"] = b["text"][start:end].strip()
    brs = b.get("breaks")
    if brs:
        head = [br for br in brs if br[0] <= start][-1]
        tail = [br for br in brs if br[0] < end][-1]
        piece.update(page=head[1], line=head[2], line_end=tail[2])
        if tail[1] != head[1]:
            piece["page_end"] = tail[1]
        piece["breaks"] = [[br[0] - start, br[1], br[2]] for br in brs if start <= br[0] < end]
    return piece


def split_to_match(blocks: list[dict], others: list[dict]) -> list[dict]:
    """段落の切れ目だけが違うもの（いまは2つの段落が、改定（案）では字下げが無く1つの段落に印字されている）をそろえる。
    blocks の段落のうち、空白を除いた字が others の続いた2つ以上の段落をつないだものと同じなら、others の切れ目で分ける。"""
    plain = [squash(o.get("text", "")) if o["kind"] == "p" else None for o in others]
    have = {t for t in plain if t}
    out: list[dict] = []
    for b in blocks:
        t = squash(b.get("text", "")) if b["kind"] == "p" else ""
        cut = None
        if t and t not in have:
            for i, first in enumerate(plain):
                if not first or not t.startswith(first) or first == t:
                    continue
                parts, k = [first], i + 1
                while k < len(plain) and plain[k] and len("".join(parts)) < len(t) and t.startswith("".join(parts) + plain[k]):
                    parts.append(plain[k])
                    k += 1
                if "".join(parts) == t and len(parts) >= 2:
                    cut = parts
                    break
        if not cut:
            out.append(b)
            continue
        # 空白を除いた字の切れ目を、空白を含む字の位置に直す
        pos = [i for i, c in enumerate(b["text"]) if not c.isspace()]
        n, start = 0, 0
        for part in cut:
            n += len(part)
            end = pos[n] if n < len(pos) else len(b["text"])
            out.append(locate(b, start, end))
            start = end
    return out


def compare(olds: list[dict], news: list[dict]) -> list[dict]:
    """いまの本文（olds）と改定（案）（news）を比べて、change を付けた改定（案）の並び（消えるものを挟む）。"""
    news = split_to_match(news, olds)
    olds = split_to_match(olds, news)
    sm = difflib.SequenceMatcher(None, [key(b) for b in olds], [key(b) for b in news], autojunk=False)
    pairs: list[tuple[dict | None, dict | None]] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        pairs += list(zip(olds[i1:i2], news[j1:j2])) if tag == "equal" else pair(olds[i1:i2], news[j1:j2])
    rows: list[dict] = []
    for a, b in pair_rewrites(pairs):
        if b is None:
            assert a is not None
            row = {k: v for k, v in a.items() if k not in ("page", "printed", "source", "pdca")}
            if row["kind"] == "h":
                row["id"] = "del-" + a["id"]
            row.update(change="del", old_page=a["page"], old_printed=a.get("printed"))
            rows.append(row)
            continue
        row = dict(b)
        if a is None:
            row["change"] = "add"
        elif key(a) == key(b):
            row["change"] = "same"
        else:
            row["change"] = "edit"
            row["diff"] = char_diff(body(a), body(b))
        if a is not None:
            row["old_page"], row["old_printed"] = a["page"], a.get("printed")
            if a["kind"] == "h":
                if a["id"] != b["id"]:
                    row["old_id"], row["old_mark"] = a["id"], a["mark"]
                if "pdca" in a:
                    row["pdca"] = a["pdca"]
        rows.append(row)
    return mark_moves(rows)


def mark_moves(rows: list[dict]) -> list[dict]:
    """足したものと消したもののうち、字の似たもの（MOVE_MIN 以上）を、動かしたものとする（基本施策 3-(6) の e スポーツを 3-(9) へ、など）。
    動かした先は change を move にして、字が違えば diff を付け、見出しは沖縄県PDCA の ID を受け継ぐ。動かした先と元には、
    相手のいちばん近い前の見出しの id（ページの # に使う）を moved_from・moved_to に入れる。"""
    def head_before(k: int) -> str:
        return next(r["id"] for r in reversed(rows[:k + 1]) if r["kind"] == "h")

    dels = [k for k, r in enumerate(rows) if r["change"] == "del" and r["kind"] in ("h", "p")]
    for k, r in enumerate(rows):
        if r["change"] != "add" or r["kind"] not in ("h", "p"):
            continue
        best, best_k = 0.0, None
        for d in dels:
            o = rows[d]
            if o["kind"] != r["kind"] or o.get("level") != r.get("level") or "moved_to" in o:
                continue
            ratio = difflib.SequenceMatcher(None, squash(body(o)), squash(body(r)), autojunk=False).ratio()
            if ratio > best:
                best, best_k = ratio, d
        if best_k is None or best < MOVE_MIN:
            continue
        o = rows[best_k]
        r["change"] = "move"
        if key(o) != key(r):
            r["diff"] = char_diff(body(o), body(r))
        r["old_page"], r["old_printed"] = o["old_page"], o["old_printed"]
        if r["kind"] == "h":
            old_id = o["id"].removeprefix("del-")
            r["old_id"], r["old_mark"] = old_id, o["mark"]
            if old_id.startswith("4-") and len(old_id.split("-")) >= 3:
                r["pdca"] = old_id[2:]
        r["moved_from"] = head_before(best_k)
        o["moved_to"] = head_before(k)
    return rows


def red_runs(pdf) -> tuple[list[str], list[str]]:
    """新旧対照表の左（改定（案））の欄の赤字のひと続き（空白を除いた字）を、足した字と、取り消し線の付いた消す字に分けて返す。
    取り消し線は、字の高さの中ほどを通る細い赤い四角（下線は字の下の端）。"""
    adds: list[str] = []
    strikes: list[str] = []
    cur, cur_strike = "", False

    def flush() -> None:
        nonlocal cur
        if cur:
            (strikes if cur_strike else adds).append(cur)
        cur = ""

    for page in pdf.pages:
        left = page.crop((0, 0, page.width / 2, page.height))
        bars = [r for r in page.rects if r["height"] < 2 and r["x0"] < page.width / 2]
        for tl in left.extract_text_lines(return_chars=True):
            for c in tl["chars"]:
                if c["text"].isspace():
                    continue
                col = c.get("non_stroking_color") or ()
                red = len(col) == 3 and col[0] > 0.8 and col[1] < 0.3 and col[2] < 0.3
                if not red:
                    flush()
                    continue
                h = c["bottom"] - c["top"]
                struck = any(b["x0"] <= (c["x0"] + c["x1"]) / 2 <= b["x1"]
                             and c["top"] + h * 0.3 < b["top"] < c["bottom"] - h * 0.2 for b in bars)
                if struck != cur_strike:
                    flush()
                    cur_strike = struck
                cur += c["text"]
    flush()
    return adds, strikes


def check_red(rows: list[dict], adds: list[str], strikes: list[str]) -> list[str]:
    """新旧対照表の赤字と、ここで比べた結果が合うか。足した字（赤字）は、ここで足した（+）字と、取り消し線の赤字は、ここで消した（-）字と
    比べる。ずれた字のひと続きを返す（KNOWN のものは除く）。新旧対照表は、消す字を改定（案）の側に取り消し線で示すときと、
    いまの側だけに示すときがあるので、ここで消した字が取り消し線の赤字に無いことは知らせない。"""
    text, plus, minus = [], [], []
    for r in rows:
        if r["change"] == "del":
            minus.append(squash(body(r)))
            continue
        if r["kind"] == "fig":
            continue
        if r["kind"] == "h":
            # 新旧対照表は見出しの印も印字している
            mark = squash(r["mark"]) if r["level"] > 1 else f"第{r['mark']}章"
            text.append(mark)
            plus += [r["change"] == "add"] * len(mark)
        if r["change"] == "edit":
            for op, s in r["diff"]:
                t = squash(s)
                if op == "-":
                    minus.append(t)
                    continue
                text.append(t)
                plus += [op == "+"] * len(t)
        else:
            t = squash(body(r))
            text.append(t)
            plus += [r["change"] == "add"] * len(t)
    whole = "".join(text)
    removed = "".join(minus)  # 消した字（段落ごと消したものを含む）
    red = [False] * len(whole)
    errors = []
    known = {k for k, _, _ in KNOWN}
    cursor = 0
    for run in adds:
        at = whole.find(run, cursor)
        if at < 0:
            at = whole.find(run)
        if at < 0:
            if len(run) >= REPORT_MIN and run not in known:
                errors.append(f"新旧対照表の赤字が本文に無い: {run}")
            continue
        for k in range(at, at + len(run)):
            red[k] = True
        cursor = at + len(run)
    for run in strikes:
        if len(run) >= REPORT_MIN and run not in removed and run not in known:
            errors.append(f"新旧対照表で取り消し線の字が、ここで消した字に無い: {run}")
    # 新旧対照表は句のまとまりで赤字にするが、ここでは字で比べるので、赤字の句の中の、いまと同じ字は同じ字とする。
    # このずれ（新旧対照表では赤字、ここでは同じ字）は数えるだけにする
    same_red = sum(1 for p_, r_ in zip(plus, red) if r_ and not p_)
    for want, label in ((True, "ここでは足した字、新旧対照表では黒字"),):
        k = 0
        while k < len(whole):
            if plus[k] == want and red[k] != want:
                e = k
                while e < len(whole) and plus[e] == want and red[e] != want:
                    e += 1
                s = whole[k:e]
                # 段落の中や段落の間で動かした文は、新旧対照表では黒字のまま（ここでは消した所と足した所になる）
                moved = want and s in removed
                if len(s) >= REPORT_MIN and s not in known and not moved:
                    errors.append(f"{label}: {whole[max(0, k - 8):k]}【{s}】{whole[e:e + 8]}")
                k = e
            else:
                k += 1
    covered = sum(p and r for p, r in zip(plus, red))
    print(f"確かめ: 新旧対照表の赤字（足した字）{sum(red):,}字 / ここで足した字 {sum(plus):,}字 / 両方 {covered:,}字"
          f" / 赤字でここでは同じ字 {same_red:,}字 / 取り消し線 {sum(map(len, strikes)):,}字", file=sys.stderr)
    return errors


def collapse_figs(blocks: list[dict]) -> list[dict]:
    """同じページに続く図（1つの図が何枚かの画像に分かれているもの）を1つにする。"""
    out: list[dict] = []
    for b in blocks:
        if b["kind"] == "fig" and out and out[-1]["kind"] == "fig" and out[-1]["page"] == b["page"]:
            continue
        out.append(b)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", default="data/raw")
    ap.add_argument("--extracted", default="data/extracted")
    args = ap.parse_args()
    raw, extracted = Path(args.raw), Path(args.extracted)

    files = {Path(p).name: (p, r) for p, r in load_manifest(raw).items() if r.get("source") == SOURCE}
    if HONBUN not in files or TAISHO not in files:
        print("警告: 改定（案）の本文・新旧対照表が見つからない（先に make fetch）", file=sys.stderr)
        return 1
    sources = []
    for name in (HONBUN, TAISHO):
        local_path, r = files[name]
        ref = r["referrers"][0]
        sources.append({"id": local_path, "file_url": r["file_url"], "link_text": ref["link_text"],
                        "page_url": ref["page_url"], "page_title": ref["page_title"]})

    errors: list[str] = []
    local_path = files[HONBUN][0]
    with pdfplumber.open(raw / local_path) as pdf:
        lines, figs = read_lines(pdf, range(BODY_FROM, len(pdf.pages) + 1), line_no=True)
        news = collapse_figs(build(lines, figs))
        errors += check_toc(news, read_toc(pdf, TOC_PAGES), offset=BODY_FROM - 1)
    for b in news:
        b["source"] = local_path

    # 改定（案）には「はじめに」が無い（改定した計画を決めるときに書く）ので、いまの本文の「はじめに」は比べない
    olds = json.loads((extracted / "kihon" / "honbun.json").read_text(encoding="utf-8"))
    first = next(i for i, b in enumerate(olds) if b["kind"] == "h" and b["level"] == 1 and b["id"] != "0")
    rows = compare(olds[first:], news)
    for r in rows:
        if r["change"] != "del":
            r["printed"] = r["page"] - (BODY_FROM - 1)

    with pdfplumber.open(raw / files[TAISHO][0]) as pdf:
        errors += check_red(rows, *red_runs(pdf))

    for r in rows:
        r.pop("breaks", None)
        if "page_end" in r:
            r["printed_end"] = r["page_end"] - (BODY_FROM - 1)
    count = {c: sum(r["change"] == c for r in rows) for c in ("same", "edit", "add", "del", "move")}
    print(f"かたまり {len(rows)}（同じ {count['same']} / 直した {count['edit']} / 足した {count['add']} / 消した {count['del']} / 動かした {count['move']}）"
          f" / 沖縄県PDCA の ID {sum('pdca' in r for r in rows)}", file=sys.stderr)
    for e in errors:
        print(f"  ! {e}", file=sys.stderr)
    write_json(extracted / "kaitei" / "honbun.json", rows)
    write_json(extracted / "kaitei" / "sources.json", sources)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
