"""Asks a command-line AI tool every prompt once, each in a fresh session with no tools and no personal settings.
python3 -I research/run.py claude|codex [filter]"""
import pathlib, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
here = pathlib.Path(__file__).parent
tool, want = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "")
out = here / "answers" / tool
out.mkdir(parents=True, exist_ok=True)

def ask(path):
    target = out / f"{path.stem}.md"
    if target.exists() and target.stat().st_size > 200: return
    with tempfile.TemporaryDirectory() as empty:
        if tool == "claude":
            done = subprocess.run(["claude", "-p", "--safe-mode", "--model", "sonnet", "--tools", "", "--system-prompt", "You are a helpful assistant.", "--no-session-persistence"],
                                  input=path.read_text(), capture_output=True, text=True, cwd=empty, timeout=240)
            answer = done.stdout
        else:
            last = pathlib.Path(empty) / "last.md"
            done = subprocess.run(["codex", "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-C", empty, "-o", str(last), "-"],
                                  input=path.read_text(), capture_output=True, text=True, cwd=empty, timeout=300)
            answer = last.read_text() if last.exists() else ""
    if answer.strip(): target.write_text(answer.strip() + "\n")
    print(target.stem, len(answer), "" if answer.strip() else done.stderr[-300:], flush=True)

with ThreadPoolExecutor(4) as pool:
    list(pool.map(ask, [path for path in sorted((here / "prompts").glob("*.txt")) if want in path.stem]))
