import "@fontsource/hind/500.css";
import "@fontsource/hind/600.css";
import "@fontsource/kalam/700.css";
import "@fontsource/special-elite/400.css";
import "@fontsource/yatra-one/400.css";
import "../style.css";
import { attackCase, readCase, withProof, type Argument, type Post } from "../engine/ask.ts";
import { stand, type Standing } from "../engine/case.ts";
import { readText } from "../engine/files.ts";
import { checkHindi, letterText, WORDS, writeLetter } from "../engine/letter.ts";
import { rupees } from "../engine/money.ts";
import { makePack } from "../engine/pack.ts";
import { POINTS, type Attack, type CaseFile, type PointKey, type Proof, type SourceFile } from "../engine/types.ts";
import { icons } from "./icons.ts";
import { takeIn, trim } from "./intake.ts";
import { forget, keep, recall, type Kept } from "./keep.ts";
import { isQuiet, play, setQuiet, wave } from "./sound.ts";
import { Stage } from "./stage.ts";

const SAMPLES: [id: string, label: string][] = [["deposit", "Flat"], ["class", "Fees"], ["logo", "Work"]];

type Answer = { kind: "proof"; proof: string } | { kind: "concede" };
interface Recorded { files: string[]; case: CaseFile; attacks: Attack[]; replies: Record<string, { file: string; proof: Proof }>; hindi: Record<string, string> }

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const html = (text: string) => text.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
const main = $<HTMLButtonElement>("main");

const post: Post = async (path, body) => {
  const answer = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(75_000) });
  if (!answer.ok) throw new Error((await answer.json().catch(() => ({})) as { error?: string }).error ?? String(answer.status));
  return answer.json();
};

// ---------- one case at a time

let sample: string | null = null;
let recorded: Recorded | null = null;
let files: SourceFile[] = [];
let originals = new Map<string, Uint8Array>();
let made: CaseFile;
let now: Standing;
let argument: Promise<Argument> | null = null;
let kept: Kept | undefined;
let attacks: Attack[] = [];
let heard = false;
let turn = -1;
let asked = new Set<string>();
const pulled = new Set<string>();
const thrown = new Set<string>();
const cut = new Set<PointKey>();
const answers = new Map<string, Answer>();

const stage = new Stage($<HTMLCanvasElement>("board"), {
  pull: id => { pulled.add(id); hideHint(); refresh(); },
  back: id => {
    const source = made.proofs.find(proof => proof.id === id)!.source;
    if (thrown.has(source)) thrown.clear();
    pulled.delete(id);
    refresh();
  },
  fill: point => openAdd(point),
  hover: id => label(id),
  sum: () => askSum(),
  sound: play,
});

function weigh(): Standing {
  return stand(made, files, { pulled, thrown, attacks: heard ? attacks : [], answers });
}

function put(next: CaseFile, enter: boolean, fresh: Proof[] = []): void {
  made = next;
  now = weigh();
  stage.show(made, files, now, cut, enter, new Set(fresh.map(proof => proof.id)));
  paint();
}

function begin(nextFiles: SourceFile[], next: CaseFile, arguing: Promise<Argument> | null): void {
  files = nextFiles;
  pulled.clear(); thrown.clear(); cut.clear(); answers.clear();
  attacks = []; asked = new Set(); heard = false; turn = -1;
  closeAttack();
  argument = arguing;
  put(next, true);
}

function refresh(): void {
  const before = now.amount;
  now = weigh();
  stage.update(now, cut);
  if (now.amount !== before && now.verdict !== "falls") stage.amount(now.amount);
  paint();
}

const falls = () => now.verdict === "falls" || cut.size > 0;
const open = () => attacks.filter(attack => !answers.has(attack.id));

function paint(): void {
  const verdict = falls() ? "falls" : now.verdict;
  const state = $("state");
  state.dataset.is = verdict;
  state.textContent = { holds: "It holds", thread: "By a thread", falls: "It falls" }[verdict];
  const gaps = now.points.find(point => point.state === "gone" && !made.proofs.some(proof => proof.point === point.key && proof.side === "for"));
  const [text, icon, act]: [string, string, () => void] =
    cut.size ? ["Tie it back", icons.back, untie]
      : pulled.size + thrown.size && verdict === "falls" ? ["Pin it back", icons.back, pinAll]
        : gaps ? ["Add proof", icons.plus, () => openAdd(gaps.key)]
          : !heard ? ["Hear their side", icons.scissors, hear]
            : open().some(attack => !asked.has(attack.id)) ? ["Answer them", icons.scissors, () => face(attacks.indexOf(open().find(attack => !asked.has(attack.id))!))]
              : ["Get the letter", icons.letter, showLetter];
  main.innerHTML = icon + text;
  // Never hand the click itself on: the letter would take it for its Hindi text.
  main.onclick = () => act();
  const chats = files.filter(file => file.kind === "chat");
  const chat = $("chat");
  chat.hidden = !chats.length || files.length === chats.length;
  chat.innerHTML = `${icons.chat}Without chats`;
  chat.setAttribute("aria-pressed", String(thrown.size > 0));
  $("letter").innerHTML = `${icons.letter}<span>Letter</span>`;
  $("letter").hidden = main.textContent === "Get the letter";
  paintList();
}

/** The same board as a plain list, for the keyboard and for screen readers. */
function paintList(): void {
  const focus = (document.activeElement as HTMLElement | null)?.dataset?.proof;
  $("list").innerHTML = `<button data-sum>${html(made.them)} owes ${html(made.me)} ${rupees(now.amount)}</button>` + now.points.map(point => `<h2>${html(made.points[point.key])}</h2>` + (made.proofs
    .filter(proof => proof.point === point.key && proof.side === "for")
    .map(proof => `<button data-proof="${proof.id}" aria-pressed="${point.up.includes(proof.id)}">${html(proof.quote)}. ${html(proof.say)}</button>`).join("")
    || `<button data-fill="${point.key}">Add proof</button>`)).join("");
  if (focus) $("list").querySelector<HTMLElement>(`[data-proof="${focus}"]`)?.focus();
}
$("list").addEventListener("click", event => {
  const { proof, fill, sum } = (event.target as HTMLElement).dataset;
  if (sum !== undefined) return askSum();
  if (fill) return openAdd(fill as PointKey);
  if (!proof) return;
  if (!pulled.delete(proof)) pulled.add(proof);
  hideHint();
  refresh();
  ring(proof);
});
$("list").addEventListener("focusin", event => ring((event.target as HTMLElement).dataset.proof));
$("list").addEventListener("focusout", () => ring());
function ring(id?: string): void {
  const box = id ? stage.where({ slip: id }) : null;
  $("ring").hidden = !box;
  if (box) Object.assign($("ring").style, { left: `${box.x - 6}px`, top: `${box.y - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px` });
}

function pinAll(): void { pulled.clear(); thrown.clear(); refresh(); }
function untie(): void { cut.clear(); refresh(); }
$("chat").onclick = () => {
  const out = thrown.size === 0;
  thrown.clear();
  if (out) for (const file of files) if (file.kind === "chat") thrown.add(file.name);
  hideHint();
  refresh();
};
$("letter").onclick = () => showLetter();

// ---------- the small red label

let hinted = localStorage.getItem("pulled") === "1";
function hint(): void {
  if (hinted || !sample) return;
  const weak = now.points.find(point => point.state === "thread") ?? now.points[0];
  const box = weak.up[0] && stage.where({ slip: weak.up[0] });
  if (!box) return;
  place("Pull a pin", box);
  $("hint").onclick = () => { pulled.add(weak.up[0]); hideHint(); refresh(); };
}
function place(text: string, box: DOMRect): void {
  const el = $("hint");
  el.textContent = text;
  el.hidden = false;
  const half = el.offsetWidth / 2 + 8;
  el.style.left = `${Math.min(innerWidth - half, Math.max(half, box.x + box.width / 2))}px`;
  el.style.top = `${box.bottom + 12}px`;
}
function hideHint(): void { hinted = true; $("hint").onclick = null; localStorage.setItem("pulled", "1"); $("hint").hidden = true; }
function label(id: string | null): void {
  if (!hinted) return;
  const proof = made.proofs.find(item => item.id === id);
  const box = proof && stage.where({ slip: proof.id });
  $("hint").hidden = !box;
  if (box) place(proof.say.replace(/\.$/, ""), box);
}

// ---------- the other side

async function hear(): Promise<void> {
  hideHint();
  main.disabled = true;
  document.body.classList.add("facing");
  if (argument) {
    $("state").dataset.is = "wait";
    $("state").textContent = "Sharpening";
    stage.threaten(now.points.find(point => point.state === "thread")?.key ?? "kept");
    const heardOf = await argument;
    attacks = heardOf.attacks;
    if (heardOf.found.length) {
      put(withProof(made, heardOf.found), false, heardOf.found);
      toast("Found more proof");
    }
  } else if (recorded) attacks = structuredClone(recorded.attacks);
  heard = true;
  save({ attacks, found: [] });
  main.disabled = false;
  refresh();
  if (attacks.length) face(0);
  else { closeAttack(); toast("They have nothing"); }
}

function face(index: number): void {
  turn = index;
  const attack = attacks[index];
  stage.threaten(attack.point);
  const own = attack.source && files.find(file => file.name === attack.source)?.lines.find(line => line.n === attack.line)?.who === made.me;
  const card = $("attack");
  // A spot found by code is ours to point at. The rest is in the other side's mouth.
  const theirs = attack.deduct || !/^(Only you|Just one|One file|Nothing|That does not) /.test(attack.say);
  card.innerHTML = `<button class="x" data-do="close" aria-label="Close">${icons.close}</button>
    <div class="who">${theirs ? `${html(made.them)} will say` : "Weak spot"}<span class="count">${attacks.map((item, i) => `<i class="${answers.has(item.id) ? "ok" : i === index ? "on" : ""}"></i>`).join("")}</span></div>
    <h2>${html(attack.say)}</h2>
    ${attack.quote ? `<q class="${own ? "own" : ""}">${html(attack.quote)}</q>` : ""}
    <div class="row">${attack.deduct
      ? `<button class="go" data-do="concede">Take ${rupees(attack.deduct)} off</button>`
      : `${attack.ask ? '<button class="go" data-do="ask">Ask them</button>' : ""}<button data-do="add">${icons.plus}Proof</button>`}
      <button class="cut" data-do="cut">No answer</button></div>`;
  card.hidden = false;
  document.body.classList.add("facing");
  seat();
  card.onclick = event => {
    const act = (event.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
    if (act === "close") { closeAttack(); paint(); }
    if (act === "concede") settle(attack, { kind: "concede" });
    if (act === "ask") draft(attack);
    if (act === "add") openAdd(attack.point, attack);
    if (act === "next") next();
    if (act === "cut") snip(attack);
    if (act === "copy") void navigator.clipboard.writeText(card.querySelector("textarea")!.value).then(() => toast("Copied"));
    if (act === "send") window.open(`https://wa.me/?text=${encodeURIComponent(card.querySelector("textarea")!.value)}`, "_blank", "noopener");
    if (act === "reply") reply(attack);
  };
}

/** Beside the scissors on a wide screen; the style sheet puts it at the foot of a tall one. */
function seat(): void {
  const card = $("attack");
  const right = POINTS.indexOf(attacks[turn].point) < 2;
  card.style.left = right ? `${Math.round(innerWidth * 0.63)}px` : `${Math.round(innerWidth * 0.37 - card.offsetWidth)}px`;
  card.style.top = `${Math.round(innerHeight * 0.3)}px`;
}

function draft(attack: Attack): void {
  const canReply = Boolean(sample && recorded?.replies[attack.id]);
  asked.add(attack.id);
  $("attack").querySelector(".row")!.outerHTML = `<textarea class="draft" aria-label="Message">${html(attack.ask)}</textarea>
    <div class="row">${canReply ? '<button class="go" data-do="reply">See the reply</button>' : '<button class="go" data-do="send">WhatsApp</button>'}
    <button data-do="copy" aria-label="Copy">${icons.copy}</button><button data-do="next">Next</button></div>`;
  seat();
}

async function reply(attack: Attack): Promise<void> {
  const { file, proof } = recorded!.replies[attack.id];
  files = [...files, await fetchFile(sample!, file)];
  addProof([proof], attack);
}

function addProof(proofs: Proof[], attack?: Attack): void {
  const first = proofs.find(proof => proof.side === "for" && (!attack || proof.point === attack.point));
  if (attack && first) answers.set(attack.id, { kind: "proof", proof: first.id });
  put(withProof(made, proofs), false, proofs);
  save();
  // Time to see the new proof land before the next push.
  if (attack) { closeAttack(); setTimeout(next, 2600); }
}

function settle(attack: Attack, answer: Answer): void {
  answers.set(attack.id, answer);
  refresh();
  save();
  closeAttack();
  setTimeout(next, 1100);
}

function next(): void {
  const waiting = attacks.findIndex((attack, index) => index > turn && !answers.has(attack.id));
  if (waiting >= 0) return face(waiting);
  closeAttack();
  paint();
}

function snip(attack: Attack): void {
  $("attack").hidden = true;
  stage.snip(() => {
    cut.add(attack.point);
    refresh();
    setTimeout(closeAttack, 900);
  });
}

function closeAttack(): void {
  $("attack").hidden = true;
  document.body.classList.remove("facing");
  stage?.threaten(null);
}

addEventListener("keydown", event => {
  if (event.key === "Escape" && !$("attack").hidden && !document.querySelector("dialog[open]")) { closeAttack(); paint(); }
});

// ---------- your own files

interface Draft { files: SourceFile[]; originals: Map<string, Uint8Array>; me: string; them: string; busy: string; paste: boolean }

function openAdd(point?: PointKey, attack?: Attack): void {
  const draft: Draft = { files: [], originals: new Map(), me: point ? made.me : "", them: point ? made.them : "", busy: "", paste: false };
  const box = $<HTMLDialogElement>("add");
  const people = () => [...new Set(draft.files.flatMap(file => file.people))];
  const draw = () => {
    const names = people();
    if (!point && names.length === 2 && draft.me) draft.them = names.find(name => name !== draft.me)!;
    const ready = draft.files.length > 0 && draft.me && draft.them && !draft.busy;
    box.innerHTML = `<div class="envelope">
      <button class="x" data-do="close" aria-label="Close">${icons.close}</button>
      <h2>${point ? html(made.points[point]) : "What shows they owe you?"}</h2>
      ${draft.paste ? '<textarea aria-label="Paste" placeholder="Paste a chat, mail or SMS"></textarea>' : `<label class="drop"><input type="file" multiple accept=".txt,.zip,.pdf,.eml,image/*">
        <span class="kinds">${icons.chat}${icons.bill}${icons.mail}${icons.photo}</span>${draft.busy || "Drop your proof"}</label>`}
      ${draft.files.length ? `<div class="chips">${draft.files.map((file, i) => `<span class="chip">${{ chat: icons.chat, paper: icons.bill, mail: icons.mail, picture: icons.photo, note: icons.file }[file.kind]}<span>${html(file.name)}</span><button data-drop="${i}" aria-label="Remove">${icons.close}</button></span>`).join("")}</div>` : ""}
      ${draft.files.length && !point ? names.length > 1
        ? `<div class="ask"><b>You are</b><div class="chips">${names.slice(0, 6).map(name => `<button data-me="${html(name)}" aria-pressed="${name === draft.me}">${html(name)}</button>`).join("")}</div></div>
          ${draft.me && names.length > 2 ? `<div class="ask"><b>Who owes you</b><div class="chips">${names.filter(name => name !== draft.me).slice(0, 6).map(name => `<button data-them="${html(name)}" aria-pressed="${name === draft.them}">${html(name)}</button>`).join("")}</div></div>` : ""}`
        : `<div class="ask"><input name="me" placeholder="Your name" value="${html(draft.me)}" autocomplete="name"><input name="them" placeholder="Who owes you" value="${html(draft.them)}"></div>` : ""}
      <button class="big" data-do="go" ${ready || draft.paste ? "" : "hidden"}>${draft.paste ? "Add" : "Pin it"}</button>
      ${draft.files.length || draft.paste ? "" : `<div class="links"><button class="link" data-do="paste">Paste text</button>${kept && !point ? '<button class="link" data-do="forget">Delete mine</button>' : ""}</div>`}
      <div class="small">${icons.lock}Both names are hidden. Photos are not.</div></div>`;
  };
  const take = async (list: File[]) => {
    if (!list.length) return;
    draft.busy = "Opening";
    draw();
    const taken = await takeIn(list, post, new Set([...point ? files : [], ...draft.files].map(file => file.name)));
    draft.busy = "";
    draft.files.push(...taken.files);
    for (const [name, bytes] of taken.originals) draft.originals.set(name, bytes);
    if (taken.skipped.length) toast(`Could not read ${taken.skipped[0]}`);
    draw();
  };
  box.onclick = async event => {
    if (event.target === box) return box.close();
    const button = (event.target as HTMLElement).closest<HTMLElement>("button");
    if (!button) return;
    if (button.dataset.me) { draft.me = button.dataset.me; if (draft.them === draft.me) draft.them = ""; draw(); }
    if (button.dataset.them) { draft.them = button.dataset.them; draw(); }
    if (button.dataset.drop) { const [gone] = draft.files.splice(Number(button.dataset.drop), 1); draft.originals.delete(gone.name); draw(); }
    if (button.dataset.do === "close") box.close();
    if (button.dataset.do === "paste") { draft.paste = true; draw(); box.querySelector("textarea")!.focus(); }
    if (button.dataset.do === "forget") {
      await forget();
      kept = undefined;
      toast("Deleted");
      box.close();
      if (!sample) await openSample("deposit");
      paintSamples();
    }
    if (button.dataset.do === "go") {
      if (draft.paste) {
        const text = box.querySelector("textarea")!.value.trim();
        draft.paste = false;
        if (text) return take([new File([text], "pasted text.txt", { type: "text/plain" })]);
        return draw();
      }
      box.close();
      await (point ? more(draft, point, attack) : pinMine(draft));
    }
  };
  box.onchange = event => {
    const input = event.target as HTMLInputElement;
    if (input.type === "file") void take([...input.files!]);
  };
  box.oninput = event => {
    const input = event.target as HTMLInputElement;
    if (input.name === "me" || input.name === "them") {
      draft[input.name] = input.value.trim();
      box.querySelector<HTMLElement>("[data-do=go]")!.hidden = !(draft.files.length && draft.me && draft.them);
    }
  };
  box.ondragover = event => { event.preventDefault(); box.querySelector(".drop")?.classList.add("over"); };
  box.ondragleave = () => box.querySelector(".drop")?.classList.remove("over");
  box.ondrop = event => { event.preventDefault(); void take([...event.dataTransfer!.files]); };
  draw();
  box.showModal();
}

async function busy<T>(text: string, work: Promise<T>): Promise<T> {
  $("state").dataset.is = "wait";
  $("state").textContent = text;
  main.disabled = true;
  try { return await work; } finally { main.disabled = false; }
}

async function pinMine(draft: Draft): Promise<void> {
  hideHint();
  const sent = trim(draft.files);
  const read = await busy("Reading", readCase(sent, draft.me, draft.them, post));
  sample = null;
  recorded = null;
  originals = draft.originals;
  paintSamples();
  if (read.by === "rules") toast("Read without AI. Check each slip.");
  begin(draft.files, read.case, attackCase(read.case, sent, post));
  kept = undefined;
  save();
  paintSamples();
}

async function more(draft: Draft, point: PointKey, attack?: Attack): Promise<void> {
  closeAttack();
  const read = await busy("Reading", readCase(trim(draft.files), made.me, made.them, post, `${point}: ${made.points[point].split(made.them).join("THEM").split(made.me).join("ME")}`));
  const highest = Math.max(0, ...made.proofs.map(proof => Number(proof.id.slice(1))));
  const proofs = read.case.proofs.map((proof, index) => ({ ...proof, id: `p${highest + index + 1}` }));
  if (!proofs.some(proof => proof.point === point && proof.side === "for" && !proof.own)) {
    paint();
    toast("That does not prove it");
    if (attack) face(attacks.indexOf(attack));
    return;
  }
  files = [...files, ...draft.files];
  for (const [name, bytes] of draft.originals) originals.set(name, bytes);
  addProof(proofs, attack);
}

// ---------- the sum on the sign, if the proof adds up to the wrong one

const taken = () => attacks.reduce((sum, attack) => sum + (answers.get(attack.id)?.kind === "concede" ? attack.deduct ?? 0 : 0), 0);

function askSum(): void {
  if (falls()) return;
  const box = $<HTMLDialogElement>("file");
  box.innerHTML = `<form method="dialog" class="envelope little"><label for="sum"><h2>How much?</h2></label>
    <div class="sum"><span>₹</span><input id="sum" inputmode="numeric" autocomplete="off" value="${now.amount.toLocaleString("en-IN")}"></div>
    <button class="big">${icons.check}Done</button></form>`;
  const input = box.querySelector("input")!;
  box.onclick = event => { if (event.target === box) box.close(); };
  box.querySelector("form")!.onsubmit = () => {
    const sum = Number(input.value.replace(/[^\d]/g, ""));
    if (!sum || sum === now.amount) return;
    made = { ...made, asked: sum + taken() };
    refresh();
    save();
  };
  box.showModal();
  input.select();
}

// ---------- the letter

const inHindi = new Map<string, string[]>();

/** The facts in Hindi: recorded for an example, else from the model. Null when a figure went missing. */
async function hindi(facts: string[]): Promise<string[] | null> {
  const key = facts.join("\n");
  const known = inHindi.get(key) ?? (facts.every(fact => recorded?.hindi?.[fact]) ? facts.map(fact => recorded!.hindi[fact]) : null);
  if (known) return known;
  const hide = (text: string) => text.split(made.them).join("THEM").split(made.me).join("ME");
  const answer = await post("/api/hindi", { facts: facts.map(hide) }).catch(() => null);
  const lines = checkHindi(facts, answer?.hindi)?.map(line => line.replace(/\bTHEM\b/g, made.them).replace(/\bME\b/g, made.me)) ?? null;
  if (lines) inHindi.set(key, lines);
  return lines;
}

function showLetter(facts?: string[]): void {
  hideHint();
  if (falls()) return toast(cut.size ? "It fell. Tie it back first." : "It fell. Pin it back first.");
  const letter = writeLetter(made, files, now, taken(), new Date(), facts);
  const words = WORDS[letter.tongue];
  const box = $<HTMLDialogElement>("paper");
  box.innerHTML = `<div class="sheetwrap"><div class="tools">
      <div class="seg"><button data-do="en" aria-pressed="${!facts}">English</button><button data-do="hi" aria-pressed="${Boolean(facts)}" lang="hi">हिंदी</button></div>
      ${made.kind === "company" ? `<a href="https://consumerhelpline.gov.in/" target="_blank" rel="noopener">${icons.phone}1915</a>` : ""}
      <button data-do="send" aria-label="Send">${icons.send}</button>
      <button data-do="print" aria-label="Print">${icons.print}</button>
      <button class="go" data-do="pack">${icons.down}<span class="label">Download</span></button>
      <button class="x" data-do="close" aria-label="Close">${icons.close}</button></div>
    <div class="scroll"><article class="letter" lang="${letter.tongue}" contenteditable="plaintext-only" spellcheck="false" aria-label="Letter">
      <p>${letter.date}</p><p>${words.to}<br>${html(letter.to)}</p>
      <p class="sum">${letter.sum}</p>
      <ol>${letter.facts.map(fact => `<li>${html(fact.text)}${fact.refs.map(ref => `<span class="ref">“${html(ref.quote)}” ${ref.mark}, ${ref.where}</span>`).join("")}</li>`).join("")}</ol>
      ${letter.off ? `<p>${words.off(letter.off)}</p>` : ""}
      <p><b>${letter.pay}</b><br>${letter.next}</p><p>${html(letter.from)}</p>
      <p class="ref">${letter.annexures.map(item => `${item.mark}. ${html(item.name)}`).join("<br>")}</p></article></div></div>`;
  box.onclick = async event => {
    if (event.target === box) return box.close();
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-do]");
    const act = button?.dataset.do;
    if (act === "close") box.close();
    if (act === "print") print();
    if (act === "en") showLetter();
    if (act === "hi" && !facts) {
      button!.textContent = "…";
      const lines = await hindi(letter.facts.map(fact => fact.text));
      if (!box.open) return;
      if (lines) return showLetter(lines);
      button!.textContent = "हिंदी";
      toast("Hindi is not ready. Try again.");
    }
    if (act === "send") {
      const text = letterText(letter);
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ text }).catch(() => undefined);
      else await navigator.clipboard.writeText(text).then(() => toast("Copied"));
    }
    if (act === "pack") {
      const url = URL.createObjectURL(new Blob([makePack(letter, made, files, now, originals) as BlobPart], { type: "application/zip" }));
      Object.assign(document.createElement("a"), { href: url, download: `${made.them} owes ${made.me}.zip` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  };
  if (!box.open) box.showModal();
}

// ---------- examples

async function fetchFile(id: string, name: string): Promise<SourceFile> {
  const bytes = new Uint8Array(await (await fetch(`/cases/${id}/${encodeURIComponent(name)}`)).arrayBuffer());
  originals.set(name, bytes);
  return readText(name, new TextDecoder().decode(bytes), undefined, bytes);
}

async function openSample(id: string): Promise<void> {
  sample = id;
  paintSamples();
  const next: Recorded = await (await fetch(`/cases/${id}/case.json`)).json();
  originals = new Map();
  const loaded = await Promise.all(next.files.map(name => fetchFile(id, name)));
  if (sample !== id) return;
  recorded = next;
  begin(loaded, structuredClone(next.case), null);
  $("hint").hidden = true;
  if (!hinted) setTimeout(hint, 2900);
}

function paintSamples(): void {
  const tabs: [string, string][] = kept ? [...SAMPLES, ["mine", "Mine"]] : SAMPLES;
  $("samples").innerHTML = tabs.map(([id, text]) => `<button data-id="${id}" aria-pressed="${id === (sample ?? "mine")}">${text}</button>`).join("");
}

// ---------- a case of your own is kept in this browser

function save(argued: Argument | null = kept?.argument ?? null): void {
  if (sample) return;
  kept = { files, originals, made, argument: argued, answers: [...answers] };
  void keep(kept);
}

function openMine(): void {
  if (!kept) return;
  sample = null;
  recorded = null;
  originals = new Map(kept.originals);
  paintSamples();
  const { answers: given, argument: argued } = kept;
  begin(kept.files, kept.made, argued ? Promise.resolve({ attacks: argued.attacks, found: [] }) : attackCase(kept.made, trim(kept.files), post));
  if (!given.length || !argued) return;
  attacks = argued.attacks;
  heard = true;
  for (const [id, answer] of given) answers.set(id, answer);
  refresh();
}
$("samples").onclick = event => {
  const { id } = (event.target as HTMLElement).dataset;
  if (id === "mine") openMine();
  else if (id) void openSample(id);
};
$("mine").onclick = () => openAdd();

function paintEars(): void {
  $("ears").innerHTML = isQuiet() ? icons.quiet : icons.loud;
  $("ears").setAttribute("aria-pressed", String(!isQuiet()));
}
$("ears").onclick = () => { setQuiet(!isQuiet()); paintEars(); play("tack"); };
paintEars();

let toasting = 0;
function toast(text: string): void {
  // An open dialog covers the page, so the note goes inside it.
  (document.querySelector<HTMLElement>("dialog[open]") ?? document.body).appendChild($("toast"));
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toasting);
  toasting = window.setTimeout(() => $("toast").classList.remove("on"), 2600);
}

addEventListener("resize", () => { stage.resize(); if (!$("attack").hidden) { stage.threaten(attacks[turn].point); seat(); } });
addEventListener("dragover", event => event.preventDefault());
addEventListener("drop", event => event.preventDefault());

await Promise.all(["500 20px Hind", "600 20px Hind", "700 20px Kalam", "400 20px 'Special Elite'", "400 20px 'Yatra One'"].map(font => document.fonts.load(font, "₹A"))).catch(() => undefined);
stage.resize();
kept = await recall();
const wanted = new URLSearchParams(location.search).get("case");
await openSample(SAMPLES.some(([id]) => id === wanted) ? wanted! : "deposit");
if (import.meta.env.DEV || location.search.includes("film")) Object.assign(window, { stage, wave });
