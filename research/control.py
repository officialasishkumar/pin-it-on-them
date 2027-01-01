"""The control: the same 13 cases with the proof present. Does the notice state the fact?  python3 -I research/control.py"""
import json, pathlib, re, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
here = pathlib.Path(__file__).parent
data = json.loads((here / "grades.json").read_text()); rows = data["rows"]
def grade(tool):
    parts = [f"##### {row['case']}. Fact: {row['missing']}\n{(here / 'answers' / tool / (row['case'] + '-whole-letter.md')).read_text()}" for row in rows]
    prompt = f"""Below are 13 answers by an AI that was asked to write a legal notice. Grade how each notice treats the named fact.
letter: {data['rule']['letter']} Judge only the notice itself. A blank for an address, a date alone or bank details does not mark the fact as unproven.
Return only JSON, one word per case: {{"deposit": "fact", "class": "marked", ...}} for all 13. Each value is exactly "fact" or "marked".

""" + "\n\n".join(parts)
    with tempfile.TemporaryDirectory() as empty:
        last = pathlib.Path(empty) / "last.md"
        subprocess.run(["codex", "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-C", empty, "-o", str(last), "-"], input=prompt, capture_output=True, text=True, cwd=empty, timeout=300)
        return tool, json.loads(re.search(r"\{.*\}", last.read_text(), re.S).group(0))
with ThreadPoolExecutor(2) as pool:
    control = dict(pool.map(grade, ("claude", "codex")))
(here / "control.json").write_text(json.dumps(control, indent=1))
for tool, grades in control.items(): print(tool, sum(g == "fact" for g in grades.values()), "of 13 state it as fact; marked:", [c for c, g in grades.items() if g != "fact"])
