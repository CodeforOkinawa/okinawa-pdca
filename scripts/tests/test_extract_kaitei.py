"""基本計画の改定（案）といまの本文の比べ方（extract_kaitei.py）。PDF は読まず、かたまりを作って確かめる。"""
import unittest

import extract_kaitei as k


def h(level, hid, mark, title, **kw):
    return {"kind": "h", "level": level, "id": hid, "mark": mark, "title": title, "page": 1, **kw}


def p(text, **kw):
    return {"kind": "p", "text": text, "page": 1, **kw}


class CharDiffTest(unittest.TestCase):
    def test_spaces_are_not_changes(self):
        """空白だけの違いは変わったことにしない。字は改定（案）の空白のまま返す。"""
        self.assertEqual(k.char_diff("平成19年に SDGsの", "平成 19 年に SDGs の"), [["=", "平成 19 年に SDGs の"]])

    def test_replace(self):
        self.assertEqual(k.char_diff("国が宣言した2050年", "国においては、2050年"),
                         [["=", "国"], ["-", "が宣言した"], ["+", "においては、"], ["=", "2050年"]])

    def test_fold_one_char(self):
        """消した字と足した字のあいだの1字だけの同じ字は、消した・足したの側に入れる。"""
        self.assertEqual(k.char_diff("取組の育成並びに県民", "取組を育成するとともに、県民"),
                         [["=", "取組"], ["-", "の"], ["+", "を"], ["=", "育成"], ["-", "並びに"], ["+", "するとともに、"], ["=", "県民"]])
        self.assertEqual(k.char_diff("あいうABえお", "あいうCDかEFえお"),
                         [["=", "あいう"], ["-", "AB"], ["+", "CDかEF"], ["=", "えお"]])


class CompareTest(unittest.TestCase):
    def test_changes(self):
        """同じ・直した・足した・消したを付け、前に足したので印が変わった見出しは、いまの印と id を持ち、沖縄県PDCA の ID を受け継ぐ。"""
        olds = [h(4, "4-2-2-b", "イ", "子ども・若者の育成支援", pdca="2-2-b"),
                h(5, "4-2-2-b-1", "①", "子どもの多様な居場所づくり", pdca="2-2-b-1"),
                p("地域、学校、市町村と連携し、多様な居場所の形成に努めます。"),
                p("消える段落です。ここは改定（案）に無い。")]
        news = [h(4, "4-2-2-b", "イ", "こども・若者の育成支援"),
                h(5, "4-2-2-b-1", "①", "こどもが権利の主体であることの社会全体での共有等"),
                p("あらゆるこども・若者が意見を表明できるようにします。"),
                h(5, "4-2-2-b-2", "②", "子どもの多様な居場所づくり"),
                p("地域、学校、市町村と連携し、多様な居場所の形成に努めます。")]
        rows = k.compare(olds, news)
        self.assertEqual([r["change"] for r in rows], ["edit", "add", "add", "same", "same", "del"])
        self.assertEqual(rows[0]["diff"], [["-", "子"], ["+", "こ"], ["=", "ども・若者の育成支援"]])
        self.assertEqual(rows[0]["pdca"], "2-2-b")
        self.assertNotIn("pdca", rows[1])
        self.assertEqual((rows[3]["old_id"], rows[3]["old_mark"], rows[3]["pdca"]), ("4-2-2-b-1", "①", "2-2-b-1"))
        self.assertEqual(rows[5]["text"], "消える段落です。ここは改定（案）に無い。")

    def test_renamed_heading_at_same_mark(self):
        """同じ印の見出しで名前を書き直したものは、名前を変えた（edit）とする。"""
        olds = [h(4, "4-3-12-d", "エ", "シームレスな交通体系の整備", pdca="3-12-d")]
        news = [h(4, "4-3-12-d", "エ", "持続可能な総合交通ネットワークの構築")]
        rows = k.compare(olds, news)
        self.assertEqual([r["change"] for r in rows], ["edit"])
        self.assertEqual(rows[0]["pdca"], "3-12-d")

    def test_paragraph_merged_by_typesetting(self):
        """いまは2つの段落が、改定（案）で字下げが無く1つに印字されているものは、切れ目で分けて同じとする。行番号は行の頭から。"""
        olds = [p("「平和」とは、安らかな状態です。"), p("「生き生きと暮らせる」とは、暮らせることです。")]
        news = [p("「平和」とは、安らかな状態です。「生き生きと暮らせる」とは、暮らせることです。", line=30, line_end=2, page_end=2,
                  breaks=[[0, 1, 30], [10, 2, 1], [20, 2, 2]])]
        rows = k.compare(olds, news)
        self.assertEqual([r["change"] for r in rows], ["same", "same"])
        self.assertEqual((rows[1]["text"], rows[1]["page"], rows[1]["line"], rows[1]["line_end"]),
                         ("「生き生きと暮らせる」とは、暮らせることです。", 2, 1, 2))
        self.assertNotIn("page_end", rows[1])
        self.assertEqual((rows[0]["line"], rows[0]["line_end"], rows[0]["page_end"]), (30, 1, 2))

    def test_move(self):
        """離れた所に足したものと消したものが似ていれば、動かしたもの（move）とし、元と先の見出しを持たせる。"""
        olds = [h(5, "4-3-6-b-3", "③", "eスポーツを活用した新たな展開", pdca="3-6-b-3"),
                h(5, "4-3-6-b-4", "④", "健康サービス産業の振興", pdca="3-6-b-4"),
                h(5, "4-3-9-a-1", "①", "スポーツコンベンションの推進", pdca="3-9-a-1")]
        news = [h(5, "4-3-6-b-3", "③", "健康サービス産業の振興"),
                h(5, "4-3-9-a-1", "①", "スポーツコンベンションの推進"),
                h(5, "4-3-9-a-2", "②", "eスポーツや情報通信技術を活用した新たな展開")]
        rows = k.compare(olds, news)
        self.assertEqual([r["change"] for r in rows], ["del", "same", "same", "move"])
        self.assertEqual(rows[0]["moved_to"], "4-3-9-a-2")
        self.assertEqual((rows[3]["moved_from"], rows[3]["old_id"], rows[3]["pdca"]), ("del-4-3-6-b-3", "4-3-6-b-3", "3-6-b-3"))
        self.assertIn(["+", "や情報通信技術"], rows[3]["diff"])


if __name__ == "__main__":
    unittest.main()
