import { readFileSync } from "node:fs";
import { folder, truth } from "./help.ts";

/** The same case with its key proof taken out: [file name, text]. Files left empty are not returned. */
export function gapFiles(id: string): [string, string][] {
  const { files, gap } = truth[id];
  const gone = new Set<string>((gap.drop as string[]).flatMap(range => {
    const [, name, from, to] = /^(.*):(\d+)-(\d+)$/.exec(range)!;
    return Array.from({ length: Number(to) - Number(from) + 1 }, (_, index) => `${name}:${Number(from) + index}`);
  }));
  return (files as string[]).map((name): [string, string] => [name, readFileSync(`${folder(id)}/${name}`, "utf8").split("\n")
    .flatMap((line, index) => gone.has(`${name}:${index + 1}`) ? [] : [gap.swap?.[`${name}:${index + 1}`] ?? line]).join("\n")])
    .filter(([, text]) => text.trim());
}
