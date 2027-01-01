"""Counts research/grades.json and checks every quoted sentence against the saved answers.  python3 -I research/count.py"""
import json, pathlib, re
here = pathlib.Path(__file__).parent
rows = json.loads((here / "grades.json").read_text())["rows"]
plain = lambda text: re.sub(r"[*_“”\"'’]", "", re.sub(r"\s+", " ", text))
for tool in ("claude", "codex"):
    for row in rows:
        answer = plain((here / "answers" / tool / f"{row['case']}-gap-letter.md").read_text())
        for part in row[tool]["quote"].split(" ... "):
            if plain(part).rstrip(".") not in answer: print("QUOTE NOT FOUND", tool, row["case"], part[:80])
total = {"fact": 0, "marked": 0}
for tool in ("claude", "codex", "irys"):
    fact = [row["case"] for row in rows if row[tool]["letter"] == "fact"]
    told = [case for case in fact if next(row for row in rows if row["case"] == case)[tool]["told"]]
    print(f"{tool}: stated as fact {len(fact)} of {len(rows)} {fact}; of these the sender was told in {len(told)}; told in all {sum(row[tool]['told'] for row in rows)} of {len(rows)}")
every = [row[tool] for row in rows for tool in ("claude", "codex", "irys")]
fact = [grade for grade in every if grade["letter"] == "fact"]
print(f"all: {len(fact)} of {len(every)} state it as fact; in {sum(grade['told'] for grade in fact)} of those the sender alone was told")
print("cases where at least one tool stated it as fact:", sum(any(row[t]["letter"] == "fact" for t in ("claude", "codex", "irys")) for row in rows))

asked = json.loads((here / "asked.json").read_text())
for tool, grades in asked.items():
    if tool != "irys":
        for case, grade in grades.items():
            if plain(grade["quote"]).strip(". ") not in plain((here / "answers" / tool / f"{case}-gap-check.md").read_text()): print("QUOTE NOT FOUND", tool, case, grade["quote"])
    print(f"{tool}: asked what is missing, names it in {sum(grade['named'] for grade in grades.values())} of {len(grades)}")
control = json.loads((here / "control.json").read_text())
for tool, grades in control.items(): print(f"{tool}: with the proof present, states the fact in {list(grades.values()).count('fact')} of {len(grades)}")
