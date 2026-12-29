#!/usr/bin/env python3
"""部局別の「成果指標」検証票（様式3）から、取組ごとの「成果指標への寄与の状況」を原文の全文で取り出す。

使い方（解析用コンテナ内で実行する）:
  docker compose run --rm tools python scripts/extract_kiyo.py

入力: data/raw/<部局>/<年度>/ の PDF（YEARS の年度）。「成果指標への寄与の状況」のあるページだけを読む。
出力: data/extracted/bukyoku/kiyo.json  年度×施策×取組。text は文。「－」だけの欄は text が空で、raw に印字を持つ。
  source は bukyoku/files.json の id（県の URL はそこにある）、page は欄のある PDF のページ

票は施策ごとに1つで、成果指標が2つ以上の施策でも取組の欄は1つずつなので、文がどの成果指標の話かは票からは決まらない。
同じ施策の票が2つの部局にあるとき（3-(4)-ア-③ は土木建築部と商工労働部）、同じ取組の同じ文は1行にまとめる。
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pdfplumber
import pymupdf

sys.path.insert(0, str(Path(__file__).parent))
from extract_bukyoku import unradical, unradical_all  # noqa: E402
from extract_soukatsu import clean, name_key, parse_code, shisaku_id, uncid, write_json  # noqa: E402
from fetch_pdca import RELATED_SLUGS  # noqa: E402

YEARS = (2025,)
LABEL = "成果指標への寄与の状況"
# 「－」「ー」「―」だけの欄（文の記載が無い）。「なし。」のような言葉は印字のまま文として持つ
DASH = re.compile(r"^[-‐‑‒–—―─－ーｰ−]*$")
# 折り返しの行末の空きは、禁則で次の行に送られた字の分まで（文字3つ分）。それより空いていれば書いた人の改行
WRAP_GAP = 3.2
SENTENCE_END = re.compile(r"[。．」）)】]$")
NEW_ITEM = re.compile(r"^[\u3000○・●◯〇■◆①-⑳※【［\[]")


def join_paragraphs(lines: list[tuple[str, float]]) -> str:
    """行（文字, 行末の空き＝文字の大きさの何倍か）をつなぐ。文の終わりでの改行だけを残し、折り返しと文の途中の改行は戻す。"""
    out, gap = "", 0.0
    for text, next_gap in lines:
        line = text.strip()
        if not line:
            continue
        if out and SENTENCE_END.search(out) and (gap > WRAP_GAP or NEW_ITEM.match(text)):
            out += "\n"
        elif out and re.search(r"[A-Za-z]$", out) and re.match(r"[A-Za-z]", line):
            out += " "
        out, gap = out + line, next_gap
    return out


def cell_lines(page, box: tuple[float, float, float, float]) -> list[tuple[str, float]]:
    """表の欄の文字を、行ごとに（文字, 行末の空き）で返す。"""
    x0, top, x1, bottom = box
    chars = [c for c in page.chars if x0 <= (c["x0"] + c["x1"]) / 2 < x1 and top <= (c["top"] + c["bottom"]) / 2 < bottom]
    lines: list[list[dict]] = []
    for c in sorted(chars, key=lambda c: (c["top"], c["x0"])):
        if lines and abs(c["top"] - lines[-1][0]["top"]) < 3:
            lines[-1].append(c)
        else:
            lines.append([c])
    out = []
    for line in lines:
        line.sort(key=lambda c: c["x0"])
        text = uncid("".join(c["text"] for c in line)).replace("\t", "")
        ink = [c for c in line if c["text"].strip()]
        if ink:
            out.append((text, (x1 - max(c["x1"] for c in ink)) / max(c["size"] for c in ink)))
    return out


def read_rows(page, pageno: int, head: dict | None, warnings: list[str]) -> tuple[list[dict], dict | None]:
    """1ページの表から取組の欄を読む。head は「施策番号・主な取組名」の行（寄与の欄が次のページに送られた票があるので持ち越す）。"""
    out = []
    for tb in page.find_tables():
        for cells, row in zip(tb.extract(), tb.rows):
            label = clean(cells[0])
            if label == "施策番号":
                v = [x for x in cells if x]
                code = parse_code(v[1]) if len(v) == 6 else None
                if not code or clean(v[2]) != "主な取組名":
                    warnings.append(f"p.{pageno} 取組の見出しを読めない: {v}")
                    head = None
                    continue
                name = clean(v[3])
                head = {"shisaku_id": shisaku_id(code), "name": name, "key": name_key(name), "section": clean(v[5])}
            elif label == LABEL:
                box = next((c for c in row.cells[1:] if c), None)
                if head is None or box is None:
                    warnings.append(f"p.{pageno} 寄与の欄の取組が分からない: {cells}")
                    continue
                text = join_paragraphs(cell_lines(page, box))
                body = {"text": "", "raw": text} if DASH.match(text) else {"text": text}
                out.append({**head, **body, "page": pageno})
                head = None
    return out, head


def squash(s: str) -> str:
    return re.sub(r"\s", "", unradical(uncid(s)))


def read_file(args: tuple[str, str, int, str]) -> tuple[str, list[dict], list[str]]:
    path, source, year, rel = args
    doc = pymupdf.open(path)
    texts = [squash(pg.get_text()) for pg in doc]
    if not any(LABEL in t for t in texts):
        return rel, [], []
    rows, warnings, head = [], [], None
    with pdfplumber.open(path) as pdf:
        for i, page in enumerate(pdf.pages):
            if "施策番号" not in texts[i] and LABEL not in texts[i]:
                continue
            got, head = read_rows(page, i + 1, head, warnings)
            for r in got:
                # 別の読み方（PyMuPDF のページの文字）にも同じ文が続けてあるか
                if squash(r["text"] or r["raw"]) not in texts[i]:
                    warnings.append(f"p.{i + 1} 読み直しと文が違う: {r['name']}")
            rows += got
    heads = sum(t.count("施策番号") for t in texts)
    if heads != len(rows):
        warnings.append(f"取組の見出し {heads} のうち {len(rows)} しか読めない")
    return rel, [unradical_all({"year": year, "dept_source": source, **r, "source": rel}) for r in rows], warnings


def merge_same(rows: list[dict]) -> list[dict]:
    """同じ年度・施策・取組で同じ文の行を1つにする（先の票を残す）。文が違えば両方残す。"""
    out = {}
    for r in rows:
        out.setdefault((r["year"], r["shisaku_id"], r["key"], squash(r["text"])), r)
    return list(out.values())


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", default="data/raw")
    ap.add_argument("--extracted", default="data/extracted")
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    raw, extracted = Path(args.raw), Path(args.extracted)

    tasks = []
    for d in sorted(p for p in raw.iterdir() if p.is_dir() and p.name not in {"soukatsu", *RELATED_SLUGS}):
        for year in YEARS:
            for pdf in sorted((d / f"{year}-r{year - 2018:02d}").glob("*.pdf")):
                tasks.append((str(pdf), d.name, year, str(pdf.relative_to(raw))))

    rows, failed = [], False
    with ProcessPoolExecutor(max_workers=args.jobs) as ex:
        for rel, got, warnings in ex.map(read_file, tasks):
            rows += got
            if got:
                print(f"{len(got):4d}取組（文あり {sum(1 for r in got if r['text'])}） {rel}", file=sys.stderr)
            for w in warnings:
                failed = True
                print(f"  ! {rel} {w}", file=sys.stderr)
    rows = merge_same(rows)
    rows.sort(key=lambda r: (r["year"], r["shisaku_id"], r["source"], r["page"]))
    write_json(extracted / "bukyoku" / "kiyo.json", rows)

    # 総括報告書の取組と、施策と取組名の組で結び付くか
    tori = json.loads((extracted / "soukatsu" / "torikumi.json").read_text(encoding="utf-8"))
    for year in YEARS:
        keys = {(t["shisaku_id"], t["key"]) for t in tori if t["year"] == year}
        got = {(r["shisaku_id"], r["key"]): r for r in rows if r["year"] == year}
        text = sum(1 for k, r in got.items() if k in keys and r["text"])
        print(f"R{year - 2018}: 総括の取組 {len(keys)} = 文あり {text}・「－」{len(keys & got.keys()) - text}・票に無い {len(keys - got.keys())}",
              file=sys.stderr)
        for k in sorted(got.keys() - keys):
            failed = True
            print(f"  ! 総括報告書に無い取組: {k}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
