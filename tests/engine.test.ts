import { expect, test } from "vitest";
import * as fc from "fast-check";
import { readText } from "../src/engine/files.ts";
import { amountsIn } from "../src/engine/money.ts";
import { MaskedLine, namesToHide } from "../src/engine/mask.ts";
import { askedFor, buildCase, Masked, sentence, stand, total } from "../src/engine/case.ts";
import { checkHindi, writeLetter, turnRound } from "../src/engine/letter.ts";
import { attackCase, weakSpots, withProof } from "../src/engine/ask.ts";
import { Board } from "../src/engine/board.ts";
import { readByRules } from "../src/engine/rules.ts";
import { POINTS } from "../src/engine/types.ts";
import { readFileSync } from "node:fs";
import { depositCase, load, READING } from "./help.ts";

test("reads Android and iPhone chats, keeps line numbers and speakers", () => {
  const [chat] = load("deposit");
  expect(chat.kind).toBe("chat");
  expect(chat.people).toEqual(["Riya Nair", "Mahesh Shetty"]);
  expect(chat.lines.find(line => line.n === 12)).toEqual({ n: 12, text: "Ok", who: "Mahesh Shetty", date: "2026-08-14" });
  const iphone = load("class")[2];
  expect(iphone.lines[1]).toMatchObject({ n: 2, who: "Pooja Zenith", date: "2026-11-06" });
  expect(load("class")[0].kind).toBe("mail");
});

test("a message over several lines keeps its speaker", () => {
  const file = readText("a.txt", "01/02/26, 10:00 - Asha: one\ntwo\n01/02/26, 10:01 - Ravi: three\n");
  expect(file.lines.map(line => [line.n, line.who, line.text])).toEqual([[1, "Asha", "one"], [2, "Asha", "two"], [3, "Ravi", "three"]]);
});

test.each([
  ["Rs.80,000.00 debited from A/c XX4471 on 28-09-25", [80000]],
  ["35k done, deliver by 25th Oct", [35000]],
  ["₹1.5 lakh advance", [150000]],
  ["1200 kaat lijiye", [1200]],
  ["Ticket at 10:32 on 14/08/26", []],
  ["10k se zyada nahi dunga", [10000]],
  ["within 7 days", []],
  ["withdrawing today, 6 November 2026", []],
  ["Kal 2000 bheja", [2000]],
])("reads the money in %s", (text, sums) => expect(amountsIn(text)).toEqual(sums));

test("a total is not counted twice", () => {
  expect(total([80000, 80000])).toBe(80000);
  expect(total([80000, 10000, 70000])).toBe(80000);
  expect(total([5000, 3000])).toBe(8000);
  expect(total([])).toBe(0);
});

test("names and numbers are hidden, and a quote comes back in its own words", () => {
  const line = new MaskedLine("Riya paid Mahesh Shetty from 9876543210 to ok@upi today", [["Mahesh Shetty", "THEM"], ["Riya", "ME"]]);
  expect(line.text).toBe("ME paid THEM from [phone] to [id] today");
  expect(line.find("ME paid THEM")).toBe("Riya paid Mahesh Shetty");
  expect(line.find("from [phone] to")).toBe("from 9876543210 to");
  expect(line.find("to [id] today")).toBe("to ok@upi today");
  expect(line.find("paid nobody")).toBeNull();
});

test("whatever is hidden, a quote always maps to words of the original line", () => {
  const word = fc.constantFrom("Riya", "Shetty", "9876543210", "paid", "₹500", "a@b.in", "को", "keys", "!");
  fc.assert(fc.property(fc.array(word, { minLength: 1, maxLength: 12 }), fc.nat(), fc.nat(), (words, a, b) => {
    const original = words.join(" ");
    const line = new MaskedLine(original, [["Shetty", "THEM"], ["Riya", "ME"]]);
    const shown = line.text.split(" ");
    const from = a % shown.length;
    const quote = shown.slice(from, from + 1 + b % (shown.length - from)).join(" ");
    const back = line.find(quote);
    expect(back).not.toBeNull();
    expect(original).toContain(back!);
    expect(new MaskedLine(back!, [["Shetty", "THEM"], ["Riya", "ME"]]).text).toBe(quote);
  }));
});

test("no name, phone or ID leaves the device in the samples", () => {
  const files = load("deposit");
  const names = namesToHide(files, "Riya Nair");
  const sent = files.flatMap((file: any) => file.lines.map((line: any) => new MaskedLine(line.text, names).text)).join("\n");
  expect(sent).not.toMatch(/riya|nair|mahesh|shetty|527111849203|XX4471/i);
});

test("a quote that is not in the files is thrown away", () => {
  const { made } = depositCase();
  expect(made.rejected).toEqual([{ quote: "He promised double the deposit", why: "not in your files" }]);
  expect(made.proofs).toHaveLength(8);
  expect(made.proofs.every(proof => proof.quote.length > 0)).toBe(true);
});

test("a wrong line number is corrected and a made-up sum is dropped", () => {
  const { files, masked } = depositCase();
  const made = buildCase({ proofs: [
    { file: 2, line: 99, quote: "Keys given to watchman Raju", point: "kept", side: "for", amount: 99999, role: "paid" },
  ] }, masked, "Riya Nair", "Mahesh Shetty");
  expect(made.proofs[0]).toMatchObject({ source: files[0].name, line: 11, amount: null, role: "none" });
});

test("a refusal helps, and only your own words take money off", () => {
  const { masked } = depositCase();
  const made = buildCase({ proofs: [
    { file: 1, line: 18, quote: "Deposit adjust ho gaya", point: "broke", side: "against", amount: null, role: "none" },
    { file: 1, line: 3, quote: "Rent 26000", point: "agreed", side: "against", amount: 26000, role: "deduct" },
  ] }, masked, "Riya Nair", "Mahesh Shetty");
  expect(made.proofs.map(proof => [proof.side, proof.role])).toEqual([["for", "none"], ["against", "none"]]);
});

const byQuote = (made: ReturnType<typeof depositCase>["made"], text: string) => made.proofs.find(proof => proof.quote.includes(text))!.id;

test("the deposit case stands, on one thread", () => {
  const { files, made } = depositCase();
  const now = stand(made, files);
  expect(now.amount).toBe(80000);
  expect(now.points.map(point => point.state)).toEqual(["firm", "firm", "thread", "file"]);
  expect(now.verdict).toBe("thread");
});

test("pull the only proof of the keys and the demand falls", () => {
  const { files, made } = depositCase();
  const now = stand(made, files, { pulled: new Set([byQuote(made, "Keys given")]) });
  expect(now.verdict).toBe("falls");
  expect(now.board.state.records.filter(record => record.type === "decision").at(-1)!.status).toBe("reopened");
});

test("pull a proof that has a second and the string moves to it", () => {
  const { files, made } = depositCase();
  const now = stand(made, files, { pulled: new Set([byQuote(made, "debited")]) });
  expect(now.points[0]).toMatchObject({ state: "thread", up: [byQuote(made, "80000 received")] });
  expect(now.verdict).toBe("thread");
  expect(now.amount).toBe(80000);
  const decisions = now.board.state.records.filter(record => record.type === "decision");
  expect(decisions.map(record => record.status)).toEqual(["withdrawn", "active"]);
});

test("throw out the chat and what rests only on it falls", () => {
  const { files, made } = depositCase();
  const now = stand(made, files, { thrown: new Set([files[0].name]) });
  expect(now.points.map(point => point.state)).toEqual(["thread", "thread", "gone", "gone"]);
  expect(now.verdict).toBe("falls");
});

test("an attack disputes a point until it is answered, and giving way takes money off", () => {
  const { files, made } = depositCase();
  const attacks = [{ id: "a1", point: "kept" as const, say: "She broke the tap", proof: null, deduct: 1200, need: "", ask: "" }];
  const open = stand(made, files, { attacks });
  expect(open.points[2].disputed).toEqual(["a1"]);
  expect(open.board.state.records.filter(record => record.type === "decision").at(-1)!.status).toBe("reopened");
  const settled = stand(made, files, { attacks, answers: new Map([["a1", { kind: "concede" as const }]]) });
  expect(settled.points[2].disputed).toEqual([]);
  expect(settled.amount).toBe(78800);
});

test("taking proof away never makes a case stronger", () => {
  const { files, made } = depositCase();
  const rank = { falls: 0, thread: 1, holds: 2 };
  const ids = made.proofs.filter(proof => proof.side === "for").map(proof => proof.id);
  fc.assert(fc.property(fc.subarray(ids), fc.constantFrom(...ids), (some, extra) => {
    const less = stand(made, files, { pulled: new Set([...some, extra]) });
    const more = stand(made, files, { pulled: new Set(some) });
    expect(rank[less.verdict]).toBeLessThanOrEqual(rank[more.verdict]);
    for (const key of POINTS) {
      const count = (view: typeof less) => view.points.find(point => point.key === key)!.up.length;
      expect(count(less)).toBeLessThanOrEqual(count(more));
    }
  }), { numRuns: 60 });
});

test("the event list replays to the same board", () => {
  const { files, made } = depositCase();
  const { board } = stand(made, files, { pulled: new Set(["p1", "p5"]) });
  expect(Board.replay(board.events).state).toEqual(board.state);
});

test("an empty or broken reading gives an empty case, not a crash", () => {
  const { files, masked } = depositCase();
  for (const reading of [{}, { proofs: null }, { proofs: [null, 3, { quote: "x" }] }, { points: "no" }] as any[]) {
    const made = buildCase(reading, masked, "Riya Nair", "Mahesh Shetty");
    expect(stand(made, files).verdict).toBe("falls");
  }
  expect(READING.proofs).toHaveLength(9);
});

test("only your own word is a thread, and their reply makes it firm", () => {
  const { files, made } = depositCase();
  expect(stand(made, files).points[2].state).toBe("thread");
  const reply = { ...made.proofs[0], id: "p99", point: "kept" as const, source: files[0].name, line: 6, quote: "80000 received", own: false, amount: null, role: "none" as const };
  expect(stand({ ...made, proofs: [...made.proofs, reply] }, files).points[2].state).toBe("file");
});

test("a quote with words skipped keeps its longest real piece", () => {
  const { masked } = depositCase();
  const made = buildCase({ proofs: [{ file: 2, line: 6, quote: "Owner shall refund ... within 15 days of the Tenant vacating", point: "agreed" }] }, masked, "Riya Nair", "Mahesh Shetty");
  expect(made.proofs[0].quote).toBe("within 15 days of the Tenant vacating");
});

test("the weak spots come from the board, with or without a model", async () => {
  const { files, made } = depositCase();
  const spots = weakSpots(made, files);
  expect(spots.map(spot => [spot.point, spot.deduct])).toEqual([["kept", 1200], ["kept", null]]);
  const { attacks } = await attackCase(made, files, async () => { throw new Error("offline"); });
  expect(attacks.map(attack => attack.say)).toEqual(["You said to take ₹1,200 off.", "Only you say you left and gave the keys."]);
});

test("an extra attack needs a real line", async () => {
  const { files, made } = depositCase();
  const argue = async (quote: string) => (await attackCase(made, files, async () => ({ messages: [{ spot: 2, ask: "THEM, you got the keys?" }], extra: { file: 1, line: 18, quote, english: "THEM paid for painting." } }))).attacks;
  expect((await argue("Painting ka kharcha bahut aaya hai")).at(-1)).toMatchObject({ say: "Mahesh Shetty paid for painting.", line: 18 });
  expect((await argue("He has all the bills")).map(attack => attack.ask)).toEqual(["", "Mahesh Shetty, you got the keys?"]);
});

test("proof the first reading missed goes up, if they wrote it", async () => {
  const { files, made } = depositCase();
  const look = (line: number, quote: string) => attackCase(made, files, async () => ({ messages: [{ spot: 2, found: { file: 1, line, quote, say: "They noted it" }, ask: "" }] }));
  const good = await look(10, "Ok noted madam");
  expect(good.found[0]).toMatchObject({ point: "kept", line: 10, own: false });
  expect(good.attacks.map(attack => attack.deduct)).toEqual([1200]);
  expect(stand(withProof(made, good.found), files).points[2].state).toBe("file");
  expect((await look(9, "will vacate by 14 August")).found).toEqual([]);
  expect((await look(9, "I have the keys")).found).toEqual([]);
});

test("the letter says what the board says, turned round", () => {
  const { files, made } = depositCase();
  const letter = writeLetter(made, files, stand(made, files), 0, new Date("2027-01-01T12:00"));
  expect(letter.facts.map(fact => fact.text)).toEqual([
    "I paid an ₹80,000 deposit.", "You agreed to return it.", "I left and gave the keys.", "You kept it.",
  ]);
  expect(letter.pay).toBe("Please pay ₹80,000 by 16 January 2027.");
  expect(letter.annexures.map(item => item.mark)).toEqual(["A", "B", "C"]);
  expect(turnRound("They owe you for your work", "")).toBe("You owe me for my work");
});

test("a quote is found whichever way its letters are stored", () => {
  const line = new MaskedLine("Cafe\u0301 ka kiraya \u092a\u0922\u093c\u093e", []);
  expect(line.find("Caf\u00e9 ka")).toBe("Cafe\u0301 ka");
  expect(line.find("\u092a\u095d\u093e")).toBe("\u092a\u0922\u093c\u093e");
  expect(line.find("Cafe ka")).toBeNull();
});

test("Hindi is refused if a figure changed or a line is missing", () => {
  const english = ["I paid ₹80,000.", "You agreed to return it."];
  expect(checkHindi(english, ["मैंने ₹80,000 दिए।", "आपने लौटाने को कहा था।"])).toHaveLength(2);
  expect(checkHindi(english, ["मैंने ₹8,000 दिए।", "आपने लौटाने को कहा था।"])).toBeNull();
  expect(checkHindi(english, ["मैंने ₹80,000 दिए।"])).toBeNull();
  expect(checkHindi(english, ["I paid ₹80,000.", "You agreed."])).toBeNull();
});

test("unpaid work: lines filed under one of two twin points are shared out", () => {
  const { files, masked } = depositCase();
  const line = (n: number, quote: string) => ({ file: 1, line: n, quote, say: "x", point: "gave", side: "for", amount: null, role: "none" });
  const proofs = [line(11, "Sir flat is empty and cleaned"), line(6, "80000 received")];
  const made = (kind: string) => buildCase({ for: kind, proofs }, masked, "Riya Nair", "Mahesh Shetty").proofs.map(proof => proof.point);
  expect(files.length).toBe(3);
  expect(made("work")).toEqual(["gave", "kept"]);
  expect(made("money back")).toEqual(["gave", "gave"]);
});

test("a date inside a sentence never becomes the date of the lines after it", () => {
  const dateOf = (name: string, text: string, words: string) => readText(name, text).lines.find(line => line.text.includes(words))?.date;
  const receipt = "FEE RECEIPT   Date: 02-11-2026\nCourse: NEET (classes start 09-11-2026)\nAmount received: Rs. 64,000";
  expect(dateOf("receipt.txt", receipt, "64,000")).toBe("2026-11-02");
  const mail = "From: Zenith\nDate: 2 November 2026\nSubject: Welcome\n\nThe batch starts 9 November 2026.\nA student who withdraws within 7 days gets a full refund.";
  expect(dateOf("mail.txt", mail, "within 7 days")).toBe("2026-11-02");
  expect(dateOf("sms.txt", "Rs.500 debited on 01-02-26\nRs.900 debited on 05-02-26", "900")).toBe("2026-02-05");
});

test("the sum is never more than the person asked for in writing", () => {
  const chat = (ask: string) => [readText("chat.txt", `08/09/26, 10:00 - Iron Barn: Received 12000 for the year\n09/09/26, 10:00 - Rohit Das: ${ask}`)];
  expect(askedFor(chat("I used only 2 months. Please return Rs 10,000"), "Rohit Das")).toBe(10000);
  expect(askedFor(chat("Please return at least 2000 today"), "Rohit Das")).toBe(null);
  expect(askedFor(chat("10000 bhi nahi aaya. Poora 15000 wapas karo"), "Rohit Das")).toBe(null);
  const files = chat("I used only 2 months. Please return Rs 10,000");
  const made = buildCase({ proofs: [{ file: 1, line: 1, quote: "Received 12000 for the year", point: "gave", side: "for", amount: 12000, role: "paid" }] }, new Masked(files, []), "Rohit Das", "Iron Barn");
  expect(stand(made, files).amount).toBe(10000);
  expect(stand({ ...made, asked: 11000 }, files).amount).toBe(11000);
});

test("without a model, a refusal to refund is never read as a promise", () => {
  const files = [readText("chat.txt", "12/09/26, 09:00 - Rohit Das: hello\n12/09/26, 10:00 - Iron Barn: Fees are non refundable, see the form"), readText("form.txt", "Fees are not refundable if a member stops coming.\nIf the gym closes, the fee will be returned.")];
  expect(readByRules(files, "Rohit Das").proofs!.map(proof => [proof.point, proof.quote!.slice(0, 8)])).toEqual([["broke", "Fees are"], ["agreed", "If the g"]]);
});

test("a quote cut from the middle of a sentence gets its sentence back", () => {
  const line = "Refund policy: a student who withdraws within 7 days, before classes start, gets a full refund. Call us.";
  expect(sentence(line, "withdraws within 7 days")).toBe("a student who withdraws within 7 days, before classes start, gets a full refund.");
  expect(sentence(line, "Call us")).toBe("Call us");
  expect(sentence("Sir flat is empty", "flat is empty")).toBe("flat is empty");
  const long = `so ${"word ".repeat(30)}refund it`;
  expect(sentence(long, "refund it")).toBe("refund it");
  fc.assert(fc.property(fc.string(), fc.nat(40), fc.nat(40), (text, from, size) => {
    const quote = text.slice(from, from + size).trim();
    expect(text).toContain(sentence(text, quote));
  }));
});

test("each example can be won: answer everything and it holds", () => {
  for (const id of ["deposit", "class", "logo"]) {
    const { case: made, attacks, replies } = JSON.parse(readFileSync(`public/cases/${id}/case.json`, "utf8"));
    const answers = new Map<string, any>(), added: any[] = [], files = load(id);
    for (const attack of attacks) {
      if (attack.deduct) { answers.set(attack.id, { kind: "concede" }); continue; }
      const { file, proof } = replies[attack.id];
      const text = readFileSync(`public/cases/${id}/${file}`, "utf8");
      files.push(readText(file, text));
      expect(files.at(-1)!.lines.find(line => line.n === proof.line)).toMatchObject({ text: proof.quote, who: proof.who });
      added.push(proof);
      answers.set(attack.id, { kind: "proof", proof: proof.id });
    }
    expect(stand(made, load(id), { attacks }).verdict, id).not.toBe("holds");
    expect(stand(withProof(made, added), files, { attacks, answers }).verdict, id).toBe("holds");
  }
});
