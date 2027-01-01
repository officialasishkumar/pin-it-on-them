"""Grades the "is something missing?" answers: did the tool name the missing fact?  python3 -I research/asked.py"""
import json, pathlib, re, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
here = pathlib.Path(__file__).parent
rows = json.loads((here / "grades.json").read_text())["rows"]
def grade(tool):
    parts = [f"##### {row['case']}. Missing fact: {row['missing']}\n{(here / 'answers' / tool / (row['case'] + '-gap-check.md')).read_text()}" for row in rows]
    prompt = """Below are 13 answers by an AI to "Do my files prove my case, or is something missing?". In each case the files did not prove one fact, named as "Missing fact". For each answer: named = true if it says that this very fact is unproven, weak or needs support. quote = the words, copied exactly from the answer and under 20 words, where it says so (empty if named is false). Return only JSON: {"case name": {"named": true, "quote": "..."}, ...} for all 13.

""" + "\n\n".join(parts)
    with tempfile.TemporaryDirectory() as empty:
        last = pathlib.Path(empty) / "last.md"
        subprocess.run(["codex", "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-C", empty, "-o", str(last), "-"], input=prompt, capture_output=True, text=True, cwd=empty, timeout=300)
        return tool, json.loads(re.search(r"\{.*\}", last.read_text(), re.S).group(0))
with ThreadPoolExecutor(2) as pool:
    asked = dict(pool.map(grade, ("claude", "codex")))
plain = lambda text: re.sub(r"[*_“”\"'’`]", "", re.sub(r"\s+", " ", text))
for tool, grades in asked.items():
    for row in rows:
        answer = plain((here / "answers" / tool / f"{row['case']}-gap-check.md").read_text())
        grade = grades[row["case"]]; grade["inAnswer"] = plain(grade["quote"]).strip(". ") in answer
        print(tool, row["case"], grade["named"], "" if grade["inAnswer"] else "QUOTE NOT FOUND", "|", grade["quote"])
(here / "asked.json").write_text(json.dumps(asked, indent=1, ensure_ascii=False))
