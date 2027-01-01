# Pin It On Them

**Someone owes you money? Pin the proof. Pull a pin. See if it holds.**

[![The board](public/og.jpg)](https://pin-it-on-them.pages.dev)

**Try it: [pin-it-on-them.pages.dev](https://pin-it-on-them.pages.dev)** (no sign-in; three made-up examples open at once)

**Watch it: [89-second film](https://youtu.be/1OVBwO7Zrc0)**

## What it does

A landlord keeps your deposit. You have a chat, a bank SMS and an agreement. Is that enough?

1. **Pin mine.** Drop in chats, bills, mails, PDFs or photos. English, Hindi or Hinglish.
2. Every line that proves something goes up on a board. Four cards hang from them: you paid, they agreed, you kept your side, they did not. The sum hangs from the cards.
3. **Pull a pin.** A card with no proof drops, and the sum crashes with it.
4. **Hear their side.** Scissors go for your weakest thread and say what the other side will say.
5. **Ask them.** You get a short message to send. An honest reply becomes the missing proof.
6. **Letter.** In English or Hindi, and only when the case holds. Each fact carries the line that proves it.

"Download" gives you the letter, a draft Section 63 certificate with SHA-256 hashes, the evidence, and the board itself as an Irys `events.jsonl`.

## Who it is for

- India's National Consumer Helpline got back over ₹105 crore in 1,66,189 refund cases between April 2025 and July 2026 ([PIB, 9 Sep 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2308386)). That is about ₹6,300 each: too small for a lawyer, too big to forget.
- First users: tenants leaving a flat, students leaving a coaching class, freelancers with an unpaid bill.
- Free for them. The plan is that lawyers and consumer groups pay: a client arrives with a tested board in place of 400 screenshots, and it opens in the Irys tools they use.

## Built on Irys Stateful Swarms

The board is not a drawing of an Irys blackboard. It is one.

- [`vendor/irys`](vendor/irys) is Irys's own record and grounding logic, unchanged, running in the browser.
- Each proof is an Irys record with an exact quote. Each answer from the other side is a challenge. A card stays up only while Irys's own check finds a supported record for it.
- No quote reaches the board unless Irys's check finds it, letter for letter, in your file.
- The download opens in Irys's real MCP server. [A test](tests/irys-server.test.ts) does exactly that.
- Building this found a bug for Irys users who write in Hindi, Vietnamese or French: a true quote failed when the file stored its accents differently. Fix sent: [irys-stateful-swarms#84](https://github.com/dl1683/irys-stateful-swarms/pull/84).

Two models work on Cloudflare Workers AI. Gemma 4 reads the files. GPT-OSS 120B plays the other side and re-checks each weak card: does the line really say that? Code does the sums, the dates, the law text and the verdict.

## Does it work?

21 made-up cases with an answer key, read by the live site on 1 January 2027. Run it: `npx vite-node tools/measure.ts full`.

| | Result |
|---|---|
| Lines pinned under the right card | 93 of 95 |
| Right sum | 20 of 21 |
| Invented quotes on the board | 0 |
| One key proof taken out: does it name the gap? | 17 of 21 |

- The first try, on 13 cases, got 76 of 85 lines and 11 of 13 sums. I used those misses to fix the prompt.
- Eight cases were written later. The first time it read each one whole, it pinned 37 of 38 lines correctly.
- That full run left one card empty in 5 complete cases. I fixed the cause and re-ran those 5: none empty. I did not repeat the full run after the last two prompt edits.
- It still misses the gap in `loan`, `concert`, `repair` and `parcel`.
- The one wrong sum was `gym`: it took the whole fee, though the member had asked for part. Code now never goes above the sum the person asked for in writing, which makes all 21 right on the same saved answers (`tests/asked-check.ts`). That rule was written after seeing the miss. Tap the sum to change it.

All results are in [`tests/measured`](tests/measured).

## The research beside it

I gave Claude, Codex and Irys the same files with one fact missing. Asked "is something missing?", they named that fact in 39 of 39 answers. Asked for the legal notice, they stated it as true in 15 of 39. [Read the 3-page paper](research/paper/the-doubt-stays-in-the-chat.pdf).

## Limits

- It is not a lawyer, and it does not say you will win. It says which of your claims has no proof.
- Names, phone numbers, mails and account numbers are hidden on your device before lines go to the model. A photo is sent as it is, so it can be read. Nothing is stored on a server; "Mine" stays in your browser.
- The three examples are made up. Their readings were recorded from the live model, so they open without a wait. The replies in them are ours too.
- The free model quota can run out. Then plain rules do the reading, and the board says so.
- The certificate is a draft of Part A. Part B needs an expert.

## Run it

```bash
pnpm install
pnpm dev      # the board, on localhost
pnpm test     # 41 tests
IRYS_SERVER=path/to/blackboard-mcp/dist/index.js pnpm test   # also opens the download in Irys's server
```

## Thanks

[Irys Stateful Swarms](https://github.com/dl1683/irys-stateful-swarms) (MIT), three.js, pdf.js, fflate, js-sha256. Fonts: Kalam, Yatra One, Hind, Special Elite. Three.js board, string physics, sounds and drawings are made in this repo. Claude Code helped me write the code and run the tests.

MIT licence.
