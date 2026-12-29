"""成果指標検証票（extract_kiyo.py）: 折り返しと改行の見分け方、「－」だけの欄、取組と欄の組、2つの部局の票の同じ文。"""
import unittest
from types import SimpleNamespace

from extract_kiyo import DASH, join_paragraphs, merge_same, read_rows


def page(*tables):
    """表（行ごとの欄の文字）を持つページ。どの欄も同じ高さの行に、1文字の幅10で文字を置く。"""
    chars, out = [], []
    y = 0
    for rows in tables:
        trs = []
        for cells in rows:
            boxes = []
            for j, text in enumerate(cells):
                box = (j * 1000, y, j * 1000 + 1000, y + 20)
                boxes.append(None if text is None else box)
                chars += [{"text": c, "x0": box[0] + i * 10, "x1": box[0] + i * 10 + 10, "top": y + 5, "bottom": y + 15, "size": 10}
                          for i, c in enumerate(text or "")]
            trs.append(SimpleNamespace(cells=boxes))
            y += 20
        out.append(SimpleNamespace(extract=lambda rows=rows: [list(r) for r in rows], rows=trs))
    return SimpleNamespace(chars=chars, find_tables=lambda: out)


HEAD = ["施策番号", "3-(12)-エ-⑤", "主な取組名", "自転車利用\n環境の整備", "対応課", "道路管理課"]


class JoinParagraphsTest(unittest.TestCase):
    def test_wrapped(self):
        """右端まで来た行は折り返しとしてつなぐ。句点で終わっていても、行末が空いていなければ改行にしない。"""
        self.assertEqual(join_paragraphs([("寄与し", 0.5), ("た。", 0.4), ("また、増えた。", 20)]), "寄与した。また、増えた。")

    def test_paragraph(self):
        self.assertEqual(join_paragraphs([("増となっている。 ", 16), ("協議会を開催した。", 20)]), "増となっている。\n協議会を開催した。")
        self.assertEqual(join_paragraphs([("採択した。", 2.4), ("\u3000採択された団体は", 0.5)]), "採択した。\n採択された団体は")

    def test_break_in_sentence(self):
        """文の途中に入った改行は戻す。"""
        self.assertEqual(join_paragraphs([("学習習慣の定着が ", 43), ("期待される。", 40)]), "学習習慣の定着が期待される。")

    def test_dash(self):
        for s in ("－", "ー", "‐", "-", "―", "─", ""):
            self.assertTrue(DASH.match(s), s)
        for s in ("なし。", "事業廃止のため取組無し"):
            self.assertFalse(DASH.match(s), s)


class ReadRowsTest(unittest.TestCase):
    def test_text_and_dash(self):
        warnings = []
        rows, head = read_rows(page([HEAD, ["成果指標への\n寄与の状況", "寄与した。"], HEAD, ["成果指標への\n寄与の状況", "－"]]), 97, None, warnings)
        self.assertEqual([(r["shisaku_id"], r["name"], r["section"], r["text"], r.get("raw"), r["page"]) for r in rows],
                         [("3-12-d-5", "自転車利用環境の整備", "道路管理課", "寄与した。", None, 97),
                          ("3-12-d-5", "自転車利用環境の整備", "道路管理課", "", "－", 97)])
        self.assertEqual((head, warnings), (None, []))

    def test_next_page(self):
        """寄与の欄が次のページに送られた票は、前のページの見出しの取組に付け、欄のあるページを出典にする。"""
        rows, head = read_rows(page([HEAD]), 98, None, [])
        self.assertEqual(rows, [])
        rows, _ = read_rows(page([["成果指標への\n寄与の状況", "寄与した。"]]), 99, head, [])
        self.assertEqual((rows[0]["name"], rows[0]["page"]), ("自転車利用環境の整備", 99))

    def test_no_head(self):
        warnings = []
        rows, _ = read_rows(page([["成果指標への\n寄与の状況", "寄与した。"]]), 1, None, warnings)
        self.assertEqual((rows, len(warnings)), ([], 1))


class MergeSameTest(unittest.TestCase):
    def test_merge(self):
        row = {"year": 2025, "shisaku_id": "3-4-a-3", "key": "a", "text": "寄与した。"}
        rows = [{**row, "source": "doboku"}, {**row, "source": "shoko"}, {**row, "source": "kigyo", "text": "違う文。"}]
        self.assertEqual([r["source"] for r in merge_same(rows)], ["doboku", "kigyo"])


if __name__ == "__main__":
    unittest.main()
