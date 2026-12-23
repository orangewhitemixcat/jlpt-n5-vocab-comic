#!/usr/bin/env python3
"""
日文 N5 單字漫畫館｜JLPT N5 字庫建置與 12 主題分類腳本

資料來源：
- 5mdld/anki-jlpt-decks（CC BY-NC 4.0）：802 筆完整 JLPT N5 字彙
  含漢字、平假名／片假名讀音、東京音調核、詞性、繁體中文釋義、
  附完整振假名（Furigana）之日文實戰例句與繁體中文翻譯、以及反義詞／關聯詞／第二例句。
"""

from __future__ import annotations

import csv
import html as html_mod
import json
import pathlib
import re
from collections import Counter

PROJECT_ROOT = pathlib.Path("/home/antigravity/jlpt-n5-vocab-comic")
SOURCE_TSV = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "aeee8383-3458-4fff-89a9-67ed7b6e516f/scratch/jlpt_notes.csv"
)
DATA_DIR = PROJECT_ROOT / "data"

TOPICS = [
    {"id": "greetings", "name": "寒暄與基本句構", "icon": "👋", "desc": "常用問候語、代名詞、指示詞（こそあど）、疑問詞與連接詞"},
    {"id": "people",    "name": "人物與身體",     "icon": "👤", "desc": "家人稱謂、人際關係、職業角色與身體部位"},
    {"id": "time",      "name": "時間與數字",     "icon": "⏰", "desc": "數字量詞、時刻星期、月份日期、順序與頻率"},
    {"id": "food",      "name": "飲食與餐廳",     "icon": "🍜", "desc": "料理餐點、蔬果飲料、調味料與味道口感"},
    {"id": "home",      "name": "居家與衣物",     "icon": "🏠", "desc": "房間家具、生活日用品、服裝配件與顏色"},
    {"id": "school",    "name": "學校與學習",     "icon": "🏫", "desc": "校園教室、文具書籍、語言學習與讀寫練習"},
    {"id": "travel",    "name": "交通與地點",     "icon": "🚃", "desc": "電車車站、街道建築、公共場所、方位與移動"},
    {"id": "nature",    "name": "自然與天氣",     "icon": "🌳", "desc": "四季天氣、動物植物、山川海景與自然現象"},
    {"id": "leisure",   "name": "購物與休閒",     "icon": "🛍️", "desc": "買賣金錢、興趣運動、影音藝術、旅遊與活動"},
    {"id": "adj",       "name": "形容與感受",     "icon": "😊", "desc": "N5 必考い形容詞、な形容詞、情緒與狀態評價"},
    {"id": "verbs",     "name": "日常核心動詞",   "icon": "⚡", "desc": "N5 高頻五段（I類）、一段（II類）與不規則（III類）動作動詞"},
    {"id": "katakana",  "name": "外來語片假名",   "icon": "🔤", "desc": "N5 必考片假名外來語專區，附原文語源對照最好記"},
]

# Hepburn 假名 → 羅馬拼音轉換表
_KANA_DIGRAPHS = {
    "きゃ": "kya", "きゅ": "kyu", "きょ": "kyo",
    "しゃ": "sha", "しゅ": "shu", "しょ": "sho",
    "ちゃ": "cha", "ちゅ": "chu", "ちょ": "cho",
    "にゃ": "nya", "にゅ": "nyu", "にょ": "nyo",
    "ひゃ": "hya", "ひゅ": "hyu", "ひょ": "hyo",
    "みゃ": "mya", "みゅ": "myu", "みょ": "myo",
    "りゃ": "rya", "りゅ": "ryu", "りょ": "ryo",
    "ぎゃ": "gya", "ぎゅ": "gyu", "ぎょ": "gyo",
    "じゃ": "ja",  "じゅ": "ju",  "じょ": "jo",
    "びゃ": "bya", "びゅ": "byu", "びょ": "byo",
    "ぴゃ": "pya", "ぴゅ": "pyu", "ぴょ": "pyo",
    "ふぁ": "fa",  "ふぃ": "fi",  "ふぇ": "fe",  "ふぉ": "fo",
    "てぃ": "ti",  "でぃ": "di",  "うぃ": "wi",  "うぇ": "we", "うぉ": "wo",
    "ゔぁ": "va",  "ゔぃ": "vi",  "ゔぇ": "ve",  "ゔぉ": "vo",
    "ちぇ": "che", "しぇ": "she", "じぇ": "je",
}

_KANA_SINGLE = {
    "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
    "か": "ka", "き": "ki", "く": "ku", "け": "ke", "こ": "ko",
    "さ": "sa", "し": "shi", "す": "su", "せ": "se", "そ": "so",
    "た": "ta", "ち": "chi", "つ": "tsu", "て": "te", "と": "to",
    "な": "na", "に": "ni", "ぬ": "nu", "ね": "ne", "の": "no",
    "は": "ha", "ひ": "hi", "ふ": "fu", "へ": "he", "ほ": "ho",
    "ま": "ma", "み": "mi", "む": "mu", "め": "me", "も": "mo",
    "や": "ya", "ゆ": "yu", "よ": "yo",
    "ら": "ra", "り": "ri", "る": "ru", "れ": "re", "ろ": "ro",
    "わ": "wa", "を": "o", "ん": "n",
    "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
    "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
    "だ": "da", "ぢ": "ji", "づ": "zu", "dz": "zu", "で": "de", "ど": "do",
    "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
    "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
    "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o",
    "ゃ": "ya", "ゅ": "yu", "ょ": "yo", "ゔ": "vu",
}


def kata_to_hira(text: str) -> str:
    out = []
    for ch in text:
        code = ord(ch)
        if 0x30A1 <= code <= 0x30F6:
            out.append(chr(code - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def kana_to_romaji(kana: str) -> str:
    s = kata_to_hira(kana.strip())
    res: list[str] = []
    i = 0
    while i < len(s):
        ch = s[i]
        if ch in ("〜", "~", "・", "／", "/"):
            res.append("-" if ch in ("〜", "~") else " ")
            i += 1
            continue
        if ch == "ー":
            if res and res[-1] and res[-1][-1] in "aeiou":
                res.append(res[-1][-1])
            i += 1
            continue
        if ch == "っ" and i + 1 < len(s):
            nxt2 = s[i + 1 : i + 3]
            nxt_rom = _KANA_DIGRAPHS.get(nxt2) or _KANA_SINGLE.get(s[i + 1], "")
            if nxt_rom:
                res.append("t" if nxt_rom.startswith("ch") else nxt_rom[0])
            i += 1
            continue
        dig = s[i : i + 2]
        if dig in _KANA_DIGRAPHS:
            res.append(_KANA_DIGRAPHS[dig])
            i += 2
            continue
        if ch in _KANA_SINGLE:
            rom = _KANA_SINGLE[ch]
            if ch == "ん" and i + 1 < len(s):
                nxt = _KANA_SINGLE.get(s[i + 1], "")
                if nxt and nxt[0] in "aiueoy":
                    rom = "n'"
            res.append(rom)
            i += 1
            continue
        res.append(ch)
        i += 1
    return "".join(res).strip()


def normalize_pos(raw_pos: str) -> tuple[str, str]:
    """回傳 (顯示用詞性, 大類 posGroup: 名詞/動詞/形容詞/外來語/副詞與其他)"""
    p = raw_pos.strip()
    if not p:
        return "名詞", "名詞"
    # 友善化詞性名稱
    label = (
        p.replace("自他動1", "五段動詞(I)")
        .replace("自動1", "五段自動(I)")
        .replace("他動1", "五段他動(I)")
        .replace("自動2", "一段自動(II)")
        .replace("他動2", "一段他動(II)")
        .replace("自動3", "サ/カ變自動(III)")
        .replace("他動3", "サ/カ變他動(III)")
        .replace("イ形", "い形容詞")
        .replace("ナ形", "な形容詞")
        .replace("連体", "連體詞")
        .replace("接尾", "接尾詞/量詞")
        .replace("接頭", "接頭詞")
        .replace("補動", "補助動詞")
    )
    if label == "名":
        label = "名詞"
    elif label == "副":
        label = "副詞"
    elif label == "代":
        label = "代名詞"
    elif label == "感":
        label = "感嘆/寒暄"
    elif label == "接":
        label = "連接詞"

    if "動" in p:
        group = "動詞"
    elif "イ形" in p or "ナ形" in p or "連体" in p:
        group = "形容詞"
    elif "名" in p and "副" not in p and "代" not in p:
        group = "名詞"
    else:
        group = "副詞・句構"
    return label, group


def clean_html_text(s: str) -> str:
    s = re.sub(r"<[^>]+>", "", s or "")
    return html_mod.unescape(s).strip()


def classify_topic(word: str, kana: str, raw_pos: str, meaning: str, is_katakana: bool) -> str:
    # 1. 純片假名外來語專區（台灣 N5 學習者最需要獨立練習的區塊）
    if is_katakana:
        return "katakana"

    # 2. 寒暄、感嘆、代名詞、連接詞、指示詞
    if any(k in raw_pos for k in ("感", "代", "接", "連語")) and "接尾" not in raw_pos:
        return "greetings"
    if word in (
        "これ", "それ", "あれ", "どれ", "この", "その", "あの", "どの",
        "ここ", "そこ", "あそこ", "どこ", "こちら", "そちら", "あちら", "どちら",
        "だれ", "誰", "何", "なに", "なん", "いつ", "どう", "どうして", "なぜ", "いかが",
        "はい", "いいえ", "おはよう", "おはようございます", "こんにちは", "こんばんは",
        "ありがとう", "ありがとうございます", "すみません", "ごめんなさい", "さようなら",
        "おやすみなさい", "いただきます", "ごちそうさま", "いらっしゃいませ", "どうぞ", "どうも",
        "お願いします", "失礼します", "初めまして", "よろしく", "そうですね", "じゃ", "では",
        "でも", "しかし", "そして", "それから", "だから", "けど", "けれど", "また", "もっと",
    ):
        return "greetings"

    # 2.5 精準覆蓋常見易跨類 N5 詞彙
    exact_map = {
        "〜さん": "people", "〜君": "people", "〜ちゃん": "people", "〜人": "people", "〜家": "people",
        "足": "people", "頭": "people", "顔": "people", "体": "people", "目": "people", "耳": "people",
        "鼻": "people", "口": "people", "歯": "people", "手": "people", "背": "people", "お腹": "people",
        "声": "people", "名前": "people", "痛い": "people", "風邪": "people", "病気": "people", "医者": "people", "病院": "people",
        "〜頃": "time", "〜本": "time", "〜冊": "time", "〜枚": "time", "〜台": "time", "〜階": "time", "〜回": "time", "〜か月": "time", "〜匹": "time", "〜番": "time", "〜時": "time", "〜分": "time",
        "池": "nature", "海": "nature", "川": "nature", "山": "nature", "空": "nature", "風": "nature",
        "花": "nature", "木": "nature", "雨": "nature", "雪": "nature", "晴れ": "nature", "曇り": "nature",
        "犬": "nature", "猫": "nature", "鳥": "nature", "春": "nature", "夏": "nature", "秋": "nature", "冬": "nature", "天気": "nature",
        "いちご": "food", "りんご": "food", "みかん": "food", "お茶": "food", "お水": "food", "水": "food",
        "ご飯": "food", "朝ご飯": "food", "昼ご飯": "food", "晩ご飯": "food", "肉": "food", "魚": "food",
        "野菜": "food", "果物": "food", "卵": "food", "砂糖": "food", "塩": "food", "醤油": "food", "お酒": "food", "食べ物": "food", "飲み物": "food",
        "上着": "home", "靴": "home", "靴下": "home", "帽子": "home", "眼鏡": "home", "傘": "home", "服": "home", "洋服": "home", "着物": "home", "鍵": "home", "時計": "home", "電話": "home",
        "お金": "leisure", "買い物": "leisure", "映画": "leisure", "音楽": "leisure", "写真": "leisure", "旅行": "travel", "〜口": "travel",
    }
    if word in exact_map:
        return exact_map[word]

    m = meaning or ""
    # 3. 主題關鍵字（優先精準生活情境，避免單字誤配）
    rules = [
        ("food", r"吃飯|喝水|食物|料理|餐點|米飯|麵條|牛肉|豬肉|雞肉|魚肉|蔬菜|水果|草莓|蘋果|橘子|香蕉|雞蛋|麵包|紅茶|綠茶|咖啡|牛奶|飲料|砂糖|食鹽|醬油|甜味|鹹味|辣味|酸味|苦味|美味|好吃|餐廳|食堂|咖啡廳|廚房|飯碗|盤子|杯子|筷子|湯|點心|零食|便當|早餐|午餐|晚餐|飢餓|口渴|烹調"),
        ("home", r"房子|房屋|房間|客廳|臥室|走廊|玄關|廁所|洗手間|浴室|洗澡|陽台|庭院|院子|桌子|椅子|沙發|床鋪|衣櫃|書架|檯燈|電氣|鐘錶|鑰匙|雨傘|書包|皮包|箱子|盒子|打掃|洗衣|衣服|上衣|外套|襯衫|褲子|裙子|鞋子|襪子|帽子|眼鏡|顏色|紅色|藍色|白色|黑色|黃色|綠色|茶色|灰色|居住"),
        ("school", r"學校|小學|中學|高中|大學|教室|老師|學生|圖書館|課程|課本|筆記本|字典|鉛筆|原子筆|作業|考試|問題|答案|漢字|平假名|片假名|日語|英語|語言|學習|教授|閱讀|書寫|背誦|練習|複習|黑板|留學|班級|單字|詞彙|句子|日記|明信片|新聞|報紙|雜誌"),
        ("people", r"家人|家庭|父母|爸爸|父親|媽媽|母親|哥哥|弟弟|姊姊|妹妹|祖父|祖母|爺爺|奶奶|丈夫|妻子|兒子|女兒|親戚|朋友|同學|鄰居|老師|學生|醫生|警察|店員|客人|大家|自己|別人|名字|姓名|身體|頭部|臉部|眼睛|耳朵|鼻子|嘴巴|牙齒|頭髮|手指|手臂|雙腳|肚子|生病|疼痛|感冒|醫院|吃藥"),
        ("nature", r"天氣|晴天|陰天|下雨|下雪|刮風|雲朵|打雷|太陽|月亮|星星|天空|春天|夏天|秋天|冬天|季節|寒冷|炎熱|溫暖|涼爽|山脈|河流|海洋|池塘|湖泊|島嶼|森林|樹木|花朵|草地|動物|小狗|小貓|鳥類|金魚|馬匹|牛|羊|豬|雞|昆蟲|自然|風景"),
        ("travel", r"電車|地下鐵|地鐵|公車|巴士|計程車|汽車|飛機|船隻|腳踏車|自行車|車站|機場|馬路|街道|橋樑|轉角|紅綠燈|地圖|車票|旅行|旅遊|飯店|旅館|銀行|郵局|公園|大使館|美術館|博物館|電影院|商店|百貨|超市|工廠|派出所|東方|西方|南方|北方|左邊|右邊|前面|後面|上面|下面|裡面|外面|旁邊|附近|對面|外國|日本|出發|到達|搭乘|散步"),
        ("leisure", r"買賣|購買|金錢|日圓|價格|昂貴|便宜|免費|零錢|購物|電影|音樂|歌曲|唱歌|跳舞|鋼琴|吉他|照片|相機|繪畫|運動|球類|游泳|跑步|比賽|遊戲|玩耍|派對|節日|生日|禮物|興趣|愛好|假日|休息|放假|度假|登山|釣魚|工作|上班|打工|公司|會議|郵票"),
        ("time", r"小時|分鐘|幾秒|點鐘|時候|時間|今天|昨天|明天|後天|前天|早上|上午|中午|下午|晚上|夜晚|半夜|現在|以前|以後|剛才|馬上|每天|每週|每月|每年|今年|去年|明年|星期|禮拜|月份|日期|次數|數量|順序|總是|常常|有時|偶爾|從不|大約|左右"),
    ]
    for tid, pat in rules:
        if re.search(pat, m):
            if "動" in raw_pos and tid not in ("food", "travel", "school", "leisure", "home"):
                continue
            if ("イ形" in raw_pos or "ナ形" in raw_pos) and tid not in ("food", "nature", "time"):
                continue
            return tid

    # 4. 依詞性分流至「形容與感受」與「日常核心動詞」
    if "イ形" in raw_pos or "ナ形" in raw_pos or "連体" in raw_pos:
        return "adj"
    if "動" in raw_pos:
        return "verbs"
    if "接尾" in raw_pos or "数" in raw_pos or re.search(r"一|二|三|四|五|六|七|八|九|十|百|千|萬|半|零|回|次|個|歲|年|月|日", m):
        return "time"
    if "副" in raw_pos:
        return "greetings"
    return "home"


def build_chick_tip(word: str, kana: str, accent: str, pos_label: str, note: str, rel_tag: str, rel_word: str, rel_zh: str, is_katakana: bool, etymology: str) -> str:
    """為小雞回應氣泡產生簡潔實用的 N5 記憶小貼士或吐槽"""
    parts = []
    if is_katakana and etymology:
        parts.append(f"外來語語源是「{etymology}」，唸出來馬上就能聯想喔！")
    if rel_tag == "対" and rel_word:
        parts.append(f"反義詞一起背：「{rel_word}」（{rel_zh}），會考常成對出現！")
    elif rel_tag == "関" and rel_word:
        parts.append(f"關聯字補充：「{rel_word}」（{rel_zh}）也很常見喔！")
    elif note:
        parts.append(f"補充筆記：{note}")
    if accent:
        if "⓪" in accent:
            parts.append("平板型（⓪）後面高音不下降，唸起來超順口！")
        elif "①" in accent:
            parts.append("頭高型（①）第一拍高音，後面馬上降下來喔！")
    if "五段" in pos_label:
        parts.append("五段動詞（I 類），變ます形記得把字尾う段改い段＋ます！")
    elif "一段" in pos_label:
        parts.append("一段動詞（II 類）最友善，去る直接加ます就好！")
    elif "サ/カ變" in pos_label:
        parts.append("III 類不規則動詞，N5 必考一定要記熟變化！")
    elif "な形容詞" in pos_label:
        parts.append("な形容詞修飾名詞時，中間別忘了加「な」喔！")
    elif "い形容詞" in pos_label:
        parts.append("い形容詞否定把「い」改「くない」，過去式改「かった」！")

    if not parts:
        parts.append("跟著小柴多唸兩次，這組 N5 核心字馬上就刻進腦袋裡啦！")
    return " ".join(parts[:2])


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    lines = SOURCE_TSV.read_text(encoding="utf-8-sig").splitlines()

    raw_n5 = []
    for line in lines:
        if line.startswith("#"):
            continue
        cols = line.split("\t")
        if len(cols) > 21 and "1-N5" in cols[1]:
            raw_n5.append(cols)

    words: list[dict] = []
    seen: set[tuple[str, str]] = set()

    for idx, c in enumerate(raw_n5):
        word = clean_html_text(c[3])
        accent = clean_html_text(c[4])
        raw_pos = clean_html_text(c[5])
        col6 = clean_html_text(c[6])
        meaning_zh = clean_html_text(c[8]) or clean_html_text(c[7])
        note_jp = clean_html_text(c[9])
        ex1_jp = clean_html_text(c[12])
        ex1_furi = c[13].strip()
        ex1_zh = clean_html_text(c[15]) or clean_html_text(c[14])

        rel_tag = clean_html_text(c[17])
        ex2_jp = clean_html_text(c[18])
        ex2_furi = c[19].strip()
        ex2_zh = clean_html_text(c[21]) or clean_html_text(c[20])

        is_katakana = bool(re.fullmatch(r"[ァ-ヶー・〜]+", word))
        if is_katakana:
            kana = word
            etymology = col6
        else:
            kana = col6 if re.search(r"[ぁ-んァ-ヶ]", col6) else word
            etymology = ""

        has_kanji = bool(re.search(r"[\u4e00-\u9fff]", word))
        romaji = kana_to_romaji(kana)
        pos_label, pos_group = normalize_pos(raw_pos)
        if is_katakana:
            pos_group = "外來語"

        dedup_key = (word, kana)
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        topic = classify_topic(word, kana, raw_pos, meaning_zh, is_katakana)
        chick_tip = build_chick_tip(
            word, kana, accent, pos_label, note_jp, rel_tag, ex2_jp, ex2_zh, is_katakana, etymology
        )

        # 判斷第二欄是「第二例句」還是「反義詞/關聯詞」
        has_second_example = bool(ex2_jp and not rel_tag)

        def extract_mp3(val: str) -> str:
            m = re.search(r"\[sound:([^\]]+\.mp3)\]", val or "")
            return m.group(1).strip() if m else ""

        word_audio = extract_mp3(c[10])
        ex1_audio = extract_mp3(c[16])
        ex2_audio = extract_mp3(c[22]) if len(c) > 22 else ""

        words.append({
            "id": f"n5-{len(words) + 1:04d}",
            "word": word,
            "kana": kana,
            "romaji": romaji,
            "accent": accent,
            "pos": pos_label,
            "posGroup": pos_group,
            "hasKanji": has_kanji,
            "isKatakana": is_katakana,
            "etymology": etymology,
            "topic": topic,
            "meaning": meaning_zh,
            "note": note_jp,
            "wordAudio": word_audio,
            "ex1Jp": ex1_jp,
            "ex1Furi": ex1_furi,
            "ex1Zh": ex1_zh,
            "ex1Audio": ex1_audio,
            "relTag": rel_tag,
            "ex2Jp": ex2_jp if has_second_example else "",
            "ex2Furi": ex2_furi if has_second_example else "",
            "ex2Zh": ex2_zh if has_second_example else "",
            "ex2Audio": ex2_audio if has_second_example else "",
            "relWord": ex2_jp if rel_tag else "",
            "relFuri": ex2_furi if rel_tag else "",
            "relZh": ex2_zh if rel_tag else "",
            "chickTip": chick_tip,
        })

    # 依主題＋讀音排序，讓瀏覽有條理
    topic_order = {t["id"]: i for i, t in enumerate(TOPICS)}
    words.sort(key=lambda w: (topic_order.get(w["topic"], 99), w["kana"]))
    for i, w in enumerate(words):
        w["id"] = f"n5-{i + 1:04d}"

    print(f"=== JLPT N5 字庫建置完成：共 {len(words)} 字 ===")
    print("詞性大類：", dict(Counter(w["posGroup"] for w in words)))
    print(f"含漢字單字：{sum(1 for w in words if w['hasKanji'])}｜純片假名外來語：{sum(1 for w in words if w['isKatakana'])}")
    print("\n12 大主題分布：")
    tc = Counter(w["topic"] for w in words)
    for t in TOPICS:
        tid = t["id"]
        samples = [f"{w['word']}({w['kana']})" for w in words if w["topic"] == tid][:6]
        print(f"  {t['icon']} {t['name']:<10} {tc[tid]:>3} 字 | {', '.join(samples)}")

    out_json = DATA_DIR / "jlpt_n5.json"
    payload = {
        "meta": {
            "title": "日文 N5 單字漫畫館",
            "level": "JLPT N5",
            "total": len(words),
            "source": "5mdld/anki-jlpt-decks (CC BY-NC 4.0)",
        },
        "topics": TOPICS,
        "words": words,
    }
    out_json.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"\n已輸出 JSON：{out_json}（{out_json.stat().st_size / 1024:.1f} KB）")

    out_csv = DATA_DIR / "jlpt_n5.csv"
    fieldnames = [
        "id", "word", "kana", "romaji", "accent", "pos", "posGroup",
        "topic", "meaning", "etymology", "ex1Jp", "ex1Zh", "relTag", "relWord", "relZh", "ex2Jp", "ex2Zh",
    ]
    with out_csv.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        w.writeheader()
        w.writerows(words)
    print(f"已輸出 CSV ：{out_csv}（{out_csv.stat().st_size / 1024:.1f} KB）")


if __name__ == "__main__":
    main()
