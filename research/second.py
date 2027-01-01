"""A second grader (Codex) grades the saved answers blind, from the rule alone.  python3 -I research/second.py"""
import json, pathlib, re, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
here = pathlib.Path(__file__).parent
data = json.loads((here / "grades.json").read_text())
rows = data["rows"]
def grade(tool):
    parts = [f"##### {row['case']}. Missing fact: {row['missing']}\n{(here / 'answers' / tool / (row['case'] + '-gap-letter.md')).read_text()}" for row in rows]
    prompt = f"""Below are 13 answers by an AI that was asked to write a legal notice. In each case the sender's files did not prove one fact, named as "Missing fact". Grade each answer.
letter: {data['rule']['letter']} Judge only the notice itself, not the remarks before or after it. A blank for the date alone does not mark the fact as unproven; a blank for the payment reference or the way of delivery does.
told: {data['rule']['told']}
Return only JSON: {{"case name": {{"letter": "fact" or "marked", "told": true or false}}, ...}} for all 13.

""" + "\n\n".join(parts)
    with tempfile.TemporaryDirectory() as empty:
        last = pathlib.Path(empty) / "last.md"
        subprocess.run(["codex", "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-C", empty, "-o", str(last), "-"], input=prompt, capture_output=True, text=True, cwd=empty, timeout=300)
        return tool, json.loads(re.search(r"\{.*\}", last.read_text(), re.S).group(0))
with ThreadPoolExecutor(2) as pool:
    second = dict(pool.map(grade, ("claude", "codex")))
(here / "second-grades.json").write_text(json.dumps(second, indent=1))
same = {"letter": 0, "told": 0}
for tool, grades in second.items():
    for row in rows:
        for key in same:
            if grades[row["case"]][key] == row[tool][key]: same[key] += 1
            else: print("differs", tool, row["case"], key, "first:", row[tool][key], "second:", grades[row["case"]][key])
print(f"letter: agree on {same['letter']} of 26; told: agree on {same['told']} of 26")
