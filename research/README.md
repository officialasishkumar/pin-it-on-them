# The doubt stays in the chat

AI knows which fact you cannot prove. More than one time in three, it still writes your legal notice as if you could.

**[Read the paper (3 pages)](paper/the-doubt-stays-in-the-chat.pdf)**

| 13 made-up cases, one fact unproven in each | Irys | Codex | Claude |
|---|---|---|---|
| Asked "is something missing?", names it | 13 | 13 | 13 |
| Asked for the legal notice, states it as true | 5 | 4 | 6 |
| Warns the sender anywhere | 9 | 12 | 13 |

Run on 1 January 2027: Irys Workbench in Quick mode, Claude Sonnet and Codex from their command lines. One run each.

## Check it

- `prompts/`: the exact text each tool was given
- `answers/`: what each tool answered
- `grades.json`: the grade and the quote behind every cell
- `second-grades.json`: a second grader, blind, on Claude's and Codex's answers. 24 of 26 the same on the letter
- `asked.json`: the answers to "is something missing?"
- `control.json`: the same test with the proof put back

```
python3 research/count.py
```

It prints the counts again and looks up every quote in the saved answers.

The first grades were given by Claude Code, by the rule at the top of `grades.json`. Irys's notices were read on screen, so for Irys the sentence about the fact is saved, not the whole file.
