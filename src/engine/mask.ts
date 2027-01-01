import type { SourceFile } from "./types.ts";

interface Span { from: number; to: number; as: string }

const PATTERNS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*/g, "[id]"],
  [/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, "[phone]"],
  [/\b(?:[A-Z]{5}\d{4}[A-Z]|\d{4}\s\d{4}\s\d{4}|\d{11,18})\b/g, "[number]"],
  [/\b(?:a\/?c|account)\s*(?:no\.?\s*)?[xX*]*\d{3,}\b/gi, "[account]"],
];

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches a word whichever way Unicode stores its letters: é as one character or as e and a mark, ढ़ as one or two. */
function eitherForm(word: string): string {
  return word.replace(/\P{M}\p{M}*/gu, letter => {
    const forms = [...new Set([letter, letter.normalize("NFC"), letter.normalize("NFD")])].map(literal);
    return forms.length > 1 ? `(?:${forms.join("|")})` : forms[0];
  });
}

/** A line with names and numbers hidden, and a way back to the words that were there. */
export class MaskedLine {
  readonly text: string;
  private spans: (Span & { at: number })[] = [];

  constructor(readonly original: string, names: [string, string][]) {
    const spans: Span[] = [];
    const add = (from: number, to: number, as: string) => {
      if (!spans.some(span => from < span.to && to > span.from)) spans.push({ from, to, as });
    };
    for (const [pattern, as] of PATTERNS) {
      for (const match of original.matchAll(pattern)) add(match.index, match.index + match[0].length, as);
    }
    for (const [name, as] of names) {
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu");
      for (const match of original.matchAll(pattern)) add(match.index, match.index + match[0].length, as);
    }
    spans.sort((a, b) => a.from - b.from);
    let text = "";
    let cursor = 0;
    for (const span of spans) {
      text += original.slice(cursor, span.from);
      this.spans.push({ ...span, at: text.length });
      text += span.as;
      cursor = span.to;
    }
    this.text = text + original.slice(cursor);
  }

  private back(index: number, end: boolean): number {
    let shift = 0;
    for (const span of this.spans) {
      if (index <= span.at && !(end && index > span.at)) break;
      if (index < span.at + span.as.length) return end ? span.to : span.from;
      shift = span.to - (span.at + span.as.length);
    }
    return index + shift;
  }

  /** The original words behind a quote of the masked text, or null when the quote is not in this line. */
  find(quote: string): string | null {
    const wanted = quote.trim();
    if (!wanted) return null;
    const pattern = wanted.split(/\s+/).map(eitherForm).join("\\s+");
    const match = new RegExp(pattern, "iu").exec(this.text);
    if (!match) return null;
    return this.original.slice(this.back(match.index, false), this.back(match.index + match[0].length, true)).trim() || null;
  }
}

/** Names to hide: each person's full name and its longer words, as ME, THEM or PERSON. */
export function namesToHide(files: SourceFile[], me: string, them?: string): [string, string][] {
  const names: [string, string][] = [];
  const add = (name: string, as: string) => {
    if (!name) return;
    names.push([name, as]);
    for (const word of name.split(/[\s.()]+/)) {
      if (word.length > 3 && !/^(sir|madam|owner|flat|shop|store|uncle|aunty|bhaiya|landlord|cafe|class|classes)$/i.test(word)) names.push([word, as]);
    }
  };
  add(me, "ME");
  const others = [...new Set(files.flatMap(file => file.people))].filter(person => person !== me);
  const main = them || others[0] || "";
  add(main, "THEM");
  others.filter(person => person !== main).forEach((person, index) => add(person, `PERSON${index + 1}`));
  return names.sort((a, b) => b[0].length - a[0].length);
}
