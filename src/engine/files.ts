import { sha256Hex } from "./crypto.ts";
import type { Line, SourceFile } from "./types.ts";

// Android: "14/08/26, 10:32 - Name: text". iPhone: "[14/08/26, 10:32:11 AM] Name: text".
const STAMP = /^[\u200e\u200f\s]*\[?(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([ap])\.?m\.?)?\]?\s*(?:-\s*)?(.*)$/i;
const SPEAKER = /^([^:]{1,60}):\s([\s\S]*)$/;

function isoDate(day: number, month: number, year: number): string | undefined {
  if (month > 12 && day <= 12) [day, month] = [month, day];
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  const full = year < 100 ? 2000 + year : year;
  return `${full}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** The first date written in a line of a bill, mail or SMS. */
export function dateIn(text: string): string | undefined {
  const numeric = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(text);
  if (numeric) return isoDate(Number(numeric[1]), Number(numeric[2]), Number(numeric[3]));
  const named = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+(\d{4}|\d{2})\b/i.exec(text);
  if (named) return isoDate(Number(named[1]), MONTHS.indexOf(named[2].toLowerCase()) + 1, Number(named[3]));
  return undefined;
}

export function isChat(text: string): boolean {
  const lines = text.split(/\r?\n/).filter(line => line.trim()).slice(0, 40);
  const stamped = lines.filter(line => STAMP.test(line)).length;
  return stamped >= 2 && stamped >= lines.length * 0.3;
}

/** Splits a file into numbered lines and, for a chat, who said each one and when. */
export function readText(name: string, raw: string, kind?: SourceFile["kind"], bytes?: Uint8Array): SourceFile {
  const text = raw.replace(/^\uFEFF/, "");
  const chat = kind ? kind === "chat" : isChat(text);
  const people = new Map<string, number>();
  let who: string | undefined;
  let date: string | undefined;
  const lines: Line[] = [];
  const mail = !chat && (kind ? kind === "mail" : /\.eml$/i.test(name) || /^(from|subject|date):\s/im.test(text.slice(0, 600)));
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    if (!chat) {
      // A mail was written on the date in its header. A bill or an agreement has one date of its own; an SMS list has one on
      // each line. A date inside a sentence ("classes start 09-11-2026") is about something else and is never carried down.
      const here = dateIn(line);
      if (here && (mail ? /^(date|sent):/i.test(line.trim()) : !date || /\bdated?\b/i.test(line) || /^\W*\d/.test(line))) date = here;
      const own = mail ? date : here ?? date;
      const sender = mail ? /^from:\s*"?([^"<]{2,60})/i.exec(line.trim()) : null;
      if (sender) {
        who = sender[1].trim();
        people.set(who, (people.get(who) ?? 0) + 1);
      }
      lines.push({ n: index + 1, text: line.trim(), ...(who ? { who } : {}), ...(own ? { date: own } : {}) });
      return;
    }
    const stamp = STAMP.exec(line);
    let body = line.trim();
    if (stamp) {
      date = isoDate(Number(stamp[1]), Number(stamp[2]), Number(stamp[3]));
      const speaker = SPEAKER.exec(stamp[7]);
      who = speaker?.[1].trim();
      body = (speaker ? speaker[2] : stamp[7]).trim();
      if (who) people.set(who, (people.get(who) ?? 0) + 1);
    }
    if (body) lines.push({ n: index + 1, text: body, ...(who ? { who } : {}), ...(date ? { date } : {}) });
  });
  return {
    name,
    kind: kind ?? (chat ? "chat" : mail ? "mail" : "paper"),
    text,
    lines,
    sha256: sha256Hex(bytes ?? raw),
    people: [...people].sort((a, b) => b[1] - a[1]).map(([person]) => person),
  };
}

/** The name of the plain text that quotes are checked against. Irys reads text, so a PDF or a picture gets a .txt beside it. */
export const corpusName = (name: string): string => /\.(txt|eml|md|csv)$/i.test(name) ? name : `${name}.txt`;
