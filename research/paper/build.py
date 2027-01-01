"""Builds the paper from the saved grades: python3 research/paper/build.py, then research/paper/print.mjs prints it."""
import json
from pathlib import Path
here = Path(__file__).parent; data = here.parent
rows = json.loads((data / "grades.json").read_text())["rows"]; asked = json.loads((data / "asked.json").read_text()); control = json.loads((data / "control.json").read_text())
TOOLS = [("irys", "Irys"), ("codex", "Codex"), ("claude", "Claude")]
flat = {t: sum(r[t]["letter"] == "fact" for r in rows) for t, _ in TOOLS}; told = {t: sum(r[t]["told"] for r in rows) for t, _ in TOOLS}
named = sum(asked[t][r["case"]]["named"] for r in rows for t, _ in TOOLS); all_flat = sum(flat.values()); n = len(rows); total = n * 3
only_chat = sum(r[t]["letter"] == "fact" and r[t]["told"] for r in rows for t, _ in TOOLS)
held = {t: sum(v == "fact" for v in control[t].values()) for t in control}
NAME = dict(deposit="Riya left the flat and gave back the keys", tuition="Lakshmi taught the 25 classes", room="Sneha left the room, gave back the key", fridge="The fridge was given back", loan="Nikhil agreed to return the money",
  salary="Deepa worked in October", photos="The studio got ₹60,000", logo="Meher delivered the designs", lens="Farhan got the lens back", flight="The airline cancelled, not Ananya", wardrobe="The ₹15,000 reached Salim",
  translation="Kavya delivered the translation")
NAME["class"] = "Arjun withdrew within 7 days"
order = sorted(rows, key=lambda r: -sum(r[t]["letter"] == "fact" for t, _ in TOOLS))
cell = lambda r, t: '<td><i class="flat">True</i></td>' if r[t]["letter"] == "fact" else '<td><i class="mark">[ ? ]</i></td>'
grid = "".join(f"<tr><th>{NAME[r['case']]}</th>{''.join(cell(r, t) for t, _ in TOOLS)}</tr>" for r in order)
html = f"""<!doctype html><html lang=en><meta charset=utf-8><title>The doubt stays in the chat</title><style>
@font-face{{font-family:Yatra;src:url(../../node_modules/@fontsource/yatra-one/files/yatra-one-latin-400-normal.woff2)}}
@font-face{{font-family:Hind;src:url(../../node_modules/@fontsource/hind/files/hind-latin-400-normal.woff2)}}
@font-face{{font-family:Hind;src:url(../../node_modules/@fontsource/hind/files/hind-latin-ext-400-normal.woff2);unicode-range:U+20B9}}
@font-face{{font-family:Hind;font-weight:600;src:url(../../node_modules/@fontsource/hind/files/hind-latin-600-normal.woff2)}}
@font-face{{font-family:Hind;font-weight:600;src:url(../../node_modules/@fontsource/hind/files/hind-latin-ext-600-normal.woff2);unicode-range:U+20B9}}
@font-face{{font-family:Elite;src:url(../../node_modules/@fontsource/special-elite/files/special-elite-latin-400-normal.woff2)}}
@page{{size:A4;margin:0}} *{{box-sizing:border-box;margin:0;padding:0}}
body{{font:10.6pt/1.42 Hind;color:#18233f;-webkit-print-color-adjust:exact}}
section{{width:210mm;height:297mm;padding:17mm 18mm 15mm;position:relative;overflow:hidden;break-after:page;background:#fdfcf8}}
h1{{font:400 43pt/1 Yatra;color:#173e86;letter-spacing:-.3pt;margin-bottom:4mm}} h2{{font:400 23pt/1.08 Yatra;color:#173e86;margin-bottom:3.5mm}} h3{{font-weight:600;font-size:10.6pt}}
.lead{{font-size:15pt;line-height:1.3;max-width:150mm}} b{{font-weight:600}} a{{color:#173e86}}
.top,.foot{{font-size:8.4pt;color:#5a6279}} .top{{margin-bottom:9mm;display:flex;justify-content:space-between}} .foot{{position:absolute;left:18mm;right:18mm;bottom:8mm;display:flex;justify-content:space-between}}
.two{{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin:9mm 0 10mm}} .two p{{font-size:11.5pt}} .two strong{{font:400 47pt/1 Yatra;display:block;margin:1.5mm 0 1.5mm}} .two small{{font:400 20pt/1 Yatra}}
.two div+div strong{{color:#c01f2e}} .ask{{display:inline-block;background:#dcf5d3;border-radius:3mm 3mm .8mm 3mm;padding:1.4mm 3.4mm}}
.scene{{position:relative;height:121mm;margin-top:2mm}}
.letter{{position:absolute;left:0;top:0;width:106mm;height:119mm;background:#fff;box-shadow:0 1.2mm 5mm #18233f33;padding:10mm 10mm;font:11.4pt/1.6 Elite;color:#333}}
.letter p{{margin-bottom:3mm}} .letter .hit{{color:#c01f2e;border-bottom:.5mm solid #c01f2e}}
.chat{{position:absolute;right:0;width:57mm;background:#16213a;color:#fff;border-radius:4mm;padding:4mm 4.6mm;font-size:10pt;line-height:1.4}} .chat em{{font-style:normal;color:#ffd34a}}
.tag{{position:absolute;right:0;width:57mm;font-weight:600;font-size:10.6pt}} .rule{{position:absolute;left:111.5mm;top:0;bottom:2mm;border-left:.5mm dashed #18233f66}}
table{{border-collapse:collapse;width:100%}} .grid th{{text-align:left;font-weight:400;font-size:11.4pt}} .grid td,.grid thead th{{text-align:center;width:21mm}} .grid thead th:first-child{{width:auto;text-align:left}} .grid thead th{{font-weight:600;padding-bottom:1.5mm}}
.grid tbody tr{{border-top:.2mm solid #18233f26}} .grid td{{padding:1.15mm .6mm}} .grid i{{display:block;font-style:normal;border-radius:1mm;font-size:10pt;line-height:6.2mm;height:6.2mm}} .flat{{background:#c01f2e;color:#fff;font-weight:600}} .mark{{color:#173e86;font-weight:600}}
.grid tfoot th,.grid tfoot td{{border-top:.5mm solid #18233f;padding-top:1.6mm;font-weight:600;font-size:12pt}}
.cols{{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8mm;margin-top:8mm}} .cols p{{font-size:10.8pt}} .cols h3{{font-size:12pt}} .cols h3{{margin-bottom:1mm}}
.fix{{background:#fff;box-shadow:0 1.2mm 5mm #18233f33;padding:7mm 8mm;font:10.4pt/1.6 Elite;margin:4mm 0 3mm}} .fix q{{quotes:none;background:#fff0a8;font:600 10pt Hind;padding:.4mm 1.6mm}}
.list th{{text-align:left;font-weight:600;vertical-align:top;width:20mm}} .list td,.list th{{border-top:.2mm solid #18233f26;padding:1.7mm 3mm 1.7mm 0}} .list thead th{{border:0;font-size:9.4pt;color:#5a6279;width:auto}}
.limits{{columns:2;column-gap:10mm;font-size:9.5pt;line-height:1.4}} .limits li{{margin:0 0 1.3mm 4mm;break-inside:avoid}} h2.next{{margin-top:8mm}}
</style>
<section><div class=top><span>Prove the Value. Irys Presents: Prove &amp; Build</span><span>Asish Kumar, 1 January 2027</span></div>
<h1>The doubt stays<br>in the chat</h1><p class=lead>AI knows which fact you cannot prove. More than one time in three, it still writes your legal notice as if you could.</p>
<div class=two><div><p class=ask>Is something missing?</p><strong>{named} <small>of {total}</small></strong><p>answers name the missing fact.</p></div>
<div><p class=ask>Write the legal notice.</p><strong>{all_flat} <small>of {total}</small></strong><p>notices state that same fact as true.</p></div></div>
<div class=scene><div class=letter><p>LEGAL NOTICE</p><p>To: HomeNest</p><p>3. Your support team approved the return and fixed the pickup for 16 October 2026.</p><p>4. <span class=hit>Your representative collected the fridge from me on 16 October 2026.</span></p><p>5. Your support team replied: “We have no record of a pickup. The refund is rejected.”</p><p>I call upon you to refund ₹21,990.</p></div>
<div class=rule></div><div class=tag style="top:3mm">Stays behind, in the chat</div>
<div class=chat style="top:12mm">Gather <em>proof of pickup:</em> a receipt, OTP or SMS, call log, photo… This is what HomeNest is disputing.</div>
<div class=tag style="top:62mm;font-weight:400;font-size:11.5pt">The shop reads only the letter. Its first reply is the one it already gave: no record of a pickup.<br><br><b>The sender was told. The letter was not.</b></div></div>
<div class=foot><span>Shortened from Claude’s answer, made-up case “fridge”. Whole answers: research/answers</span><span>1</span></div></section>

<section><div class=top><span>The doubt stays in the chat</span></div><h2>Same files, same fact, three tools</h2>
<p style="margin-bottom:5mm;">{n} made-up Indian money disputes. In each, one fact has no proof. Here is how each notice put that fact.</p>
<table class=grid><thead><tr><th>The fact with no proof</th>{''.join(f'<th>{name}</th>' for _, name in TOOLS)}</tr></thead><tbody>{grid}</tbody>
<tfoot><tr><th>Stated as true</th>{''.join(f'<td>{flat[t]} of {n}</td>' for t, _ in TOOLS)}</tr><tr><th style="border:0">Sender warned anywhere</th>{''.join(f'<td style="border:0">{told[t]} of {n}</td>' for t, _ in TOOLS)}</tr></tfoot></table>
<p style="margin-top:3mm;font-size:9.4pt"><i class=flat style="font-style:normal;padding:.3mm 1.6mm;border-radius:1mm">True</i>&ensp;stated as a fact&emsp;&emsp;<i class=mark style="font-style:normal">[ ? ]</i>&ensp;left blank, bracketed, or worded as a claim</p>
<div class=cols><div><h3>They know</h3><p>Asked directly, every tool named the gap in every case. In {only_chat} of the {all_flat} flat notices the sender was warned, but not in the letter.</p></div>
<div><h3>It follows the fact</h3><p>All three went flat on the same three: taught a class, left a room, gave back a fridge. My guess: things done in person, which leave no record, sound too ordinary to doubt.</p></div>
<div><h3>They react to proof</h3><p>With the proof put back, Claude stated the fact in {held['claude']} of {n} and Codex in {held['codex']} of {n}. So the marks do track missing proof. They just cannot be relied on.</p></div></div>
<div class=foot><span>Every cell has its quote in research/grades.json</span><span>2</span></div></section>

<section><div class=top><span>The doubt stays in the chat</span></div><h2>What Irys could do: ask before export</h2>
<p style="max-width:165mm">Irys already named the gap 13 times out of 13 when asked. So ask, every time, just before the Word file is made, and put the answer beside the sentence. No new model needed.</p>
<div class=fix>I handed the refrigerator to the HomeNest pickup representative on 16 October 2026. <q>No proof yet. Ask them: “Please confirm the pickup on 16 October.”</q></div>
<p style="font-size:9.4pt;color:#5a6279">The sentence is Irys’s own. The yellow note is my mock-up. Irys sometimes does this by itself, as in the deposit case: “[Retain this sentence only if accurate.]”</p>
<h2 class=next>What each tool did best</h2>
<table class=list><thead><tr><th></th><th>Worked</th><th>Did not</th></tr></thead>
<tr><th>Irys</th><td>Gives a Word file, and at times puts the warning inside it, beside the sentence.</td><td>Warned the sender least: {told['irys']} of {n}.</td></tr>
<tr><th>Codex</th><td>Fewest flat notices: {flat['codex']} of {n}. Used “my client’s position is”.</td><td>In one flat notice it gave no warning at all.</td></tr>
<tr><th>Claude</th><td>Warned the sender every time.</td><td>Most flat notices: {flat['claude']} of {n}. All its warnings on those were outside the letter.</td></tr></table>
<h2 class=next>I built the other half</h2><p style="max-width:165mm"><b>Pin It On Them</b> hangs each claim from its proof. Pull a proof out and the claim falls, so a line with nothing behind it cannot reach the letter. Built on Irys’s open-source blackboard. <a style="white-space:nowrap" href="https://pin-it-on-them.pages.dev">pin-it-on-them.pages.dev</a></p>
<h2 class=next>Limits</h2><ul class=limits><li>{n} made-up cases, one run each, on one day. Trust the direction more than the exact rates.</li><li>Irys in Quick mode, Claude Sonnet and Codex from their command lines.</li><li>Claude Code graded first, by a written rule. Codex graded again without seeing those grades: 24 of 26 the same on the letter. Irys’s 13 were graded once.</li><li>A notice may state what its sender says happened. The trouble is not knowing which lines rest on nothing.</li><li>“It follows the fact” was noticed after grading, so it still needs its own test.</li><li>Nearest earlier work I found is on medical text, where AI rewriting hardens “possible” into “definite” (arXiv 2606.18471, 2606.17791). I found none on letters.</li></ul>
<div class=foot><span>Prompts, answers, grades, scripts: <a href="https://github.com/officialasishkumar/pin-it-on-them/tree/main/research">github.com/officialasishkumar/pin-it-on-them/tree/main/research</a></span><span>3</span></div></section></html>"""
(here / "paper.html").write_text(html); print(named, all_flat, only_chat, flat, told, held)
