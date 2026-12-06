#!/usr/bin/env python3
"""
Build src/data/words.ts: graded answer lists (5-9 letters) plus the valid alternative
anagrams for each answer.

  pip install wordfreq
  npm install            # provides the two word lists below as devDependencies
  python3 scripts/build_words.py

Inputs
  an-array-of-english-words (MIT)  ~275k words: the acceptance dictionary
  wordlist-english (MIT, SCOWL)    answers must be in its shared US/UK lists (no names, no
                                   spelling variants); regional lists widen acceptance
  naughty-words (CC-BY-4.0)        en.json: words never used as answers (build-time only)
  wordfreq (Apache-2.0 / CC-BY-SA) Zipf frequency: how common a word is
  wordnet-db (WordNet 3.1)         short definitions shown after a word is played

Rules for an ANSWER
  * 5-9 letters, a-z only, in the dictionary, common enough (Zipf threshold per length)
  * not an obvious inflection of a shorter dictionary word (-s, -es, -ed, -ing, -ly, -er, -est)
  * in SCOWL's shared US/UK lists (sizes 10-50), which leaves out names and places
  * not offensive (naughty-words, plus a small manual blocklist)
  * the scramble must be solvable without being trivial: at least 3 distinct letters
Difficulty (1 easy … 3 hard) is graded per length from rarity, repeated letters and
"giveaway" endings (-tion, -ment, …) that make a scramble easy to spot.
"""
import json, os, re, sys
from collections import defaultdict
from wordfreq import zipf_frequency

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NM = os.path.join(ROOT, 'node_modules')
DICT = set(json.load(open(os.path.join(NM, 'an-array-of-english-words', 'index.json'))))
BAD = {w.lower() for w in json.load(open(os.path.join(NM, 'naughty-words', 'en.json')))}

# SCOWL (via wordlist-english, MIT). Lists of lower-case words, so names and places are
# mostly absent. The plain "english" lists hold spellings shared by US and UK English, so
# answers never hinge on colour/color. Sizes 10-50 are the common-to-moderate words.
WL = os.path.join(NM, 'wordlist-english')
SHARED = set()
for size in (10, 20, 35, 40, 50):
    SHARED |= set(json.load(open(os.path.join(WL, f'english-words-{size}.json'))))
# Regional spellings are still *accepted* as alternative answers.
for region in ('american', 'british', 'canadian', 'australian'):
    for size in (10, 20, 35, 40, 50, 55, 60):
        DICT |= set(json.load(open(os.path.join(WL, f'{region}-words-{size}.json'))))
for size in (55, 60):
    DICT |= set(json.load(open(os.path.join(WL, f'english-words-{size}.json'))))

LENGTHS = range(5, 10)
ZIPF_MIN = {5: 3.6, 6: 3.4, 7: 3.2, 8: 3.0, 9: 2.9}
# Words wordfreq rates highly because of names, brands or places, or that are otherwise poor answers.
MANUAL_BLOCK = set('''
paris texas china india japan italy spain london jesus allah obama trump biden google apple
disney twitter amazon tesla nokia yahoo kenya ghana syria egypt nepal chile korea cuba
mexico canada brazil sweden norway poland russia ukraine israel turkey greece jordan
susan james david sarah peter jason kevin brian steven robert thomas daniel michael
charles william richard joseph george edward jessica jennifer elizabeth patrick
christian catholic islamic muslim jewish
sexual sexually rapist raped heroin cocaine nazis nazi hitler genocide suicide abortion
'''.split())

GIVEAWAY = ('tion', 'sion', 'ment', 'ness', 'able', 'ible', 'ful', 'less', 'ship', 'ous', 'ing', 'ally')

def is_inflection(w: str) -> bool:
    def base(b): return len(b) >= 3 and b in DICT
    if w.endswith('ies') and base(w[:-3] + 'y'): return True
    if w.endswith('es') and base(w[:-2]): return True
    if w.endswith('s') and not w.endswith('ss') and base(w[:-1]): return True
    if w.endswith('ied') and base(w[:-3] + 'y'): return True
    if w.endswith('ed') and (base(w[:-2]) or base(w[:-1]) or (len(w) > 4 and w[-3] == w[-4] and base(w[:-3]))): return True
    if w.endswith('ing') and (base(w[:-3]) or base(w[:-3] + 'e') or (len(w) > 5 and w[-4] == w[-5] and base(w[:-4]))): return True
    if w.endswith('ly') and (base(w[:-2]) or base(w[:-2] + 'le') or (w.endswith('ily') and base(w[:-3] + 'y'))): return True
    if w.endswith('est') and (base(w[:-3]) or base(w[:-2]) or (w[-4] == w[-5] and base(w[:-4]))): return True
    if w.endswith('er') and len(w) > 5 and w[-3] == w[-4] and base(w[:-3]) and zipf_frequency(w, 'en') < zipf_frequency(w[:-3], 'en'):
        return True  # "hotter", "bigger"
    if w.endswith('er') and (base(w[:-2]) or base(w[:-1])) and zipf_frequency(w, 'en') < zipf_frequency(w[:-2], 'en'):
        return True  # comparatives like "taller"; keeps "teacher", "finger"
    return False

def key(w): return ''.join(sorted(w))

# Every dictionary word of a playable length, grouped by its letters, for alternatives.
by_letters = defaultdict(list)
for w in DICT:
    if len(w) in LENGTHS and re.fullmatch(r'[a-z]+', w):
        by_letters[key(w)].append(w)

answers = {n: [] for n in LENGTHS}
for w in DICT:
    n = len(w)
    if n not in LENGTHS or not re.fullmatch(r'[a-z]+', w): continue
    if w not in SHARED: continue
    if w in BAD or w in MANUAL_BLOCK or any(b in w for b in BAD if len(b) >= 4): continue
    z = zipf_frequency(w, 'en')
    if z < ZIPF_MIN[n]: continue
    if len(set(w)) < 3 or is_inflection(w): continue
    answers[n].append((w, z))

def difficulty_score(w, z):
    s = (6.5 - z) * 1.0                       # rarer → harder
    s += 0.35 * (len(w) - len(set(w)))       # repeated letters make scrambles murkier
    if w.endswith(GIVEAWAY): s -= 0.9         # recognisable ending → easier
    vowels = sum(c in 'aeiou' for c in w) / len(w)
    if vowels < 0.3: s += 0.4                 # consonant-heavy words are harder to see
    return s

out_answers = {}
alternates = {}
for n in LENGTHS:
    scored = sorted(((difficulty_score(w, z), w) for w, z in answers[n]))
    k = len(scored)
    graded = []
    for i, (_, w) in enumerate(scored):
        tier = 1 if i < k / 3 else 2 if i < 2 * k / 3 else 3
        graded.append((w, tier))
        alts = sorted(a for a in by_letters[key(w)] if a != w and a not in BAD)
        if alts: alternates[w.upper()] = [a.upper() for a in alts]
    graded.sort()
    out_answers[n] = graded
    print(f'{n} letters: {k} answers', file=sys.stderr)

lines = [
    '// GENERATED by scripts/build_words.py. Do not edit by hand.',
    '// Answers: common English words (wordfreq), graded 1 (easy) to 3 (hard) per length.',
    '// Alternates: other dictionary words with the same letters (an-array-of-english-words, MIT).',
    '',
    'export type Tier = 1 | 2 | 3;',
    '',
    '/** Answers by length, each entry "WORD:tier". Packed as strings to keep the bundle small. */',
    'export const PACKED: Readonly<Record<number, string>> = {',
]
for n in LENGTHS:
    packed = ' '.join(f'{w.upper()}:{t}' for w, t in out_answers[n])
    lines.append(f'  {n}: "{packed}",')
lines += [
    '};',
    '',
    '/** Other valid words made from the same letters as an answer. */',
    'export const ALTERNATES: Readonly<Record<string, readonly string[]>> = ' + json.dumps(alternates, separators=(',', ':')) + ';',
    '',
]
open(os.path.join(ROOT, 'src', 'data', 'words.generated.ts'), 'w').write('\n'.join(lines))

# ---------- definitions (lazy-loaded JSON) ----------
WN = os.path.join(NM, 'wordnet-db', 'dict')
POS = {'noun': 'n.', 'verb': 'v.', 'adj': 'adj.', 'adv': 'adv.'}

def wn_index(pos):
    idx = {}
    for line in open(os.path.join(WN, f'index.{pos}'), encoding='utf-8'):
        if line.startswith(' '): continue
        parts = line.split()
        lemma, p_cnt = parts[0], int(parts[3])
        tagged = int(parts[5 + p_cnt])          # how often this sense was seen in tagged text
        offsets = parts[6 + p_cnt:]
        idx[lemma] = (tagged, offsets[0])
    return idx

def wn_gloss(pos, offset):
    with open(os.path.join(WN, f'data.{pos}'), 'rb') as f:
        f.seek(int(offset))
        line = f.readline().decode('utf-8')
    gloss = line.split(' | ', 1)[1].strip()
    gloss = re.split(r';\s*"', gloss)[0]       # drop example sentences
    gloss = gloss.split('; ')[0].strip().rstrip(';')
    return gloss

indexes = {pos: wn_index(pos) for pos in POS}
defs = {}
for n in LENGTHS:
    for w, _ in out_answers[n]:
        best = None
        for pos, idx in indexes.items():
            if w in idx and (best is None or idx[w][0] > best[1][0]):
                best = (pos, idx[w])
        prefix = ''
        if not best:
            # Fall back to a base form: happier → happy, ...
            for suffix, repl in (('ier', 'y'), ('iest', 'y'), ('er', ''), ('er', 'e'), ('est', ''), ('ies', 'y'), ('es', ''), ('s', ''), ('ed', ''), ('ed', 'e'), ('ing', ''), ('ing', 'e')):
                if w.endswith(suffix):
                    b = w[: -len(suffix)] + repl
                    for pos, idx in indexes.items():
                        if b in idx and (best is None or idx[b][0] > best[1][0]):
                            best = (pos, idx[b])
                    if best:
                        prefix = f'(form of {b}) '
                        break
        if not best: continue
        gloss = prefix + wn_gloss(best[0], best[1][1])
        if len(gloss) > 110: gloss = gloss[:107].rsplit(' ', 1)[0] + '…'
        defs[w.upper()] = f'{POS[best[0]]} {gloss}'
json.dump(defs, open(os.path.join(ROOT, 'src', 'data', 'definitions.generated.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print(f'definitions: {len(defs)}', file=sys.stderr)
