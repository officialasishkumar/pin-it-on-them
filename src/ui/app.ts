import "@fontsource/hind/500.css";
import "@fontsource/hind/600.css";
import "@fontsource/kalam/700.css";
import "@fontsource/special-elite/400.css";
import "@fontsource/yatra-one/400.css";
import "../style.css";
import { attackCase, readCase, withProof, type Argument, type Post } from "../engine/ask.ts";
import { stand, type Standing } from "../engine/case.ts";
import { readText } from "../engine/files.ts";
import { writeLetter } from "../engine/letter.ts";
import { rupees } from "../engine/money.ts";
import { makePack } from "../engine/pack.ts";
import { POINTS, type Attack, type CaseFile, type PointKey, type Proof, type SourceFile } from "../engine/types.ts";
import { icons } from "./icons.ts";
import { takeIn, trim } from "./intake.ts";
import { Stage } from "./stage.ts";

const SAMPLES: [id: string, label: string][] = [["deposit", "Flat"], ["class", "Fees"], ["logo", "Work"]];

type Answer = { kind: "proof"; proof: string } | { kind: "concede" };
interface Recorded { files: string[]; case: CaseFile; attacks: Attack[]; replies: Record<string, { file: string; proof: Proof }> }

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
  main.onclick = act;
  const chats = files.filter(file => file.kind === "chat");
  const chat = $("chat");
  chat.hidden = !chats.length || files.length === chats.length;
  chat.innerHTML = `${icons.chat}No chats`;
  chat.setAttribute("aria-pressed", String(thrown.size > 0));
  $("letter").innerHTML = `${icons.letter}<span>Letter</span>`;
  $("letter").hidden = main.textContent === "Get the letter";
  paintList();
}

/** The same board as a plain list, for the keyboard and for screen readers. */
function paintList(): void {
  const focus = (document.activeElement as HTMLElement | null)?.dataset?.proof;
  $("list").innerHTML = `<p>${html(made.them)} owes ${html(made.me)} ${rupees(now.amount)}</p>` + now.points.map(point => `<h2>${html(made.points[point.key])}</h2>` + (made.proofs
    .filter(proof => proof.point === point.key && proof.side === "for")
    .map(proof => `<button data-proof="${proof.id}" aria-pressed="${point.up.includes(proof.id)}">${html(proof.quote)}. ${html(proof.say)}</button>`).join("")
    || `<button data-fill="${point.key}">Add proof</button>`)).join("");
  if (focus) $("list").querySelector<HTMLElement>(`[data-proof="${focus}"]`)?.focus();
}
$("list").addEventListener("click", event => {
  const { proof, fill } = (event.target as HTMLElement).dataset;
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
}
function place(text: string, box: DOMRect): void {
  const el = $("hint");
  el.textContent = text;
  el.hidden = false;
  const half = el.offsetWidth / 2 + 8;
  el.style.left = `${Math.min(innerWidth - half, Math.max(half, box.x + box.width / 2))}px`;
  el.style.top = `${box.bottom + 12}px`;
}
function hideHint(): void { hinted = true; localStorage.setItem("pulled", "1"); $("hint").hidden = true; }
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
  main.disabled = false;
  refresh();
  if (attacks.length) face(0);
  else { stage.threaten(null); toast("They have nothing"); }
}

function face(index: number): void {
  turn = index;
  const attack = attacks[index];
  stage.threaten(attack.point);
  const own = attack.source && files.find(file => file.name === attack.source)?.lines.find(line => line.n === attack.line)?.who === made.me;
  const card = $("attack");
  card.innerHTML = `<div class="count">${attacks.map((item, i) => `<i class="${answers.has(item.id) ? "ok" : i === index ? "on" : ""}"></i>`).join("")}</div>
    <h2>${html(attack.say)}</h2>
    ${attack.quote ? `<q class="${own ? "own" : ""}">${html(attack.quote)}</q>` : ""}
    <div class="row">${attack.deduct
      ? `<button class="go" data-do="concede">Take ${rupees(attack.deduct)} off</button>`
      : `${attack.ask ? '<button class="go" data-do="ask">Ask them</button>' : ""}<button data-do="add">${icons.plus}Proof</button>`}
      <button class="cut" data-do="cut" aria-label="No answer">${icons.scissors}</button></div>`;
  card.hidden = false;
  document.body.classList.add("facing");
  seat();
  card.onclick = event => {
    const act = (event.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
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
  if (attack) { closeAttack(); setTimeout(next, 1300); }
}

function settle(attack: Attack, answer: Answer): void {
  answers.set(attack.id, answer);
  refresh();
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

// ---------- your own files

interface Draft { files: SourceFile[]; originals: Map<string, Uint8Array>; me: string; them: string; busy: string; paste: boolean }

function openAdd(point?: PointKey, attack?: Attack): void {
  const draft: Draft = { files: [], originals: new Map(), me: point ? made.me : "", them: point ? made.them : "", busy: "", paste: false };
  const box = $<HTMLDialogElement>("add");
  const people = () => [...new Set(draft.files.flatMap(file => file.people))];
  const draw = () => {
    const names = people();
    if (!point && names.length && !draft.them && draft.me) draft.them = names.find(name => name !== draft.me) ?? "";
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
      ${draft.files.length || draft.paste ? "" : '<button class="link" data-do="paste">Paste text</button>'}
      <div class="small">${icons.lock}Names and numbers are hidden before reading</div></div>`;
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
    if (!point && people().length === 2 && !draft.me) draft.me = "";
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

// ---------- the letter

function showLetter(): void {
  hideHint();
  if (falls()) return toast(cut.size ? "It fell. Tie it back first." : "It fell. Pin it back first.");
  const conceded = attacks.reduce((sum, attack) => sum + (answers.get(attack.id)?.kind === "concede" ? attack.deduct ?? 0 : 0), 0);
  const letter = writeLetter(made, files, now, conceded);
  const box = $<HTMLDialogElement>("paper");
  box.innerHTML = `<div class="sheetwrap"><div class="tools">
      <button data-do="print">${icons.print}<span class="label">Print</span></button>
      <button class="go" data-do="pack">${icons.down}Everything</button>
      <button class="x" data-do="close" aria-label="Close">${icons.close}</button></div>
    <div class="scroll"><article class="letter" contenteditable="plaintext-only" spellcheck="false" aria-label="Letter">
      <p>${letter.date}</p><p>To<br>${html(letter.to)}</p>
      <p class="sum">${letter.sum}</p>
      <ol>${letter.facts.map(fact => `<li>${html(fact.text)}${fact.refs.map(ref => `<span class="ref">“${html(ref.quote)}” ${ref.mark}, ${ref.where}</span>`).join("")}</li>`).join("")}</ol>
      ${letter.off ? `<p>I have already taken off ${letter.off}.</p>` : ""}
      <p><b>${letter.pay}</b><br>${letter.next}</p><p>${html(letter.from)}</p>
      <p class="ref">${letter.annexures.map(item => `${item.mark}. ${html(item.name)}`).join("<br>")}</p></article></div></div>`;
  box.onclick = event => {
    if (event.target === box) return box.close();
    const act = (event.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
    if (act === "close") box.close();
    if (act === "print") print();
    if (act === "pack") {
      const url = URL.createObjectURL(new Blob([makePack(letter, made, files, now, originals) as BlobPart], { type: "application/zip" }));
      Object.assign(document.createElement("a"), { href: url, download: `${made.them} owes ${made.me}.zip` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  };
  box.showModal();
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
  $("samples").innerHTML = SAMPLES.map(([id, text]) => `<button data-id="${id}" aria-pressed="${id === sample}">${text}</button>`).join("");
}
$("samples").onclick = event => {
  const { id } = (event.target as HTMLElement).dataset;
  if (id) void openSample(id);
};
$("mine").onclick = () => openAdd();

let toasting = 0;
function toast(text: string): void {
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
const wanted = new URLSearchParams(location.search).get("case");
await openSample(SAMPLES.some(([id]) => id === wanted) ? wanted! : "deposit");
if (import.meta.env.DEV || location.search.includes("film")) Object.assign(window, { stage, pin: { POINTS } });
