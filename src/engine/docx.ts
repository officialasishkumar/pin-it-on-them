import { strToU8, zipSync } from "fflate";

export type Block =
  | { text: string; bold?: boolean; size?: number; center?: boolean; after?: number; indent?: number; gray?: boolean }
  | { rows: string[][]; widths: number[] };

const safe = (text: string) => text.replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function paragraph(block: Extract<Block, { text: string }>): string {
  const size = (block.size ?? 11) * 2;
  const run = `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Nirmala UI"/>${block.bold ? "<w:b/>" : ""}${block.gray ? '<w:color w:val="666666"/>' : ""}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`;
  const lines = block.text.split("\n").map(line => `<w:t xml:space="preserve">${safe(line)}</w:t>`).join("<w:br/>");
  return `<w:p><w:pPr><w:spacing w:after="${block.after ?? 140}"/>${block.indent ? `<w:ind w:left="${block.indent}"/>` : ""}${block.center ? '<w:jc w:val="center"/>' : ""}</w:pPr><w:r>${run}${lines}</w:r></w:p>`;
}

function table({ rows, widths }: Extract<Block, { rows: string[][] }>): string {
  const border = ["top", "left", "bottom", "right", "insideH", "insideV"].map(side => `<w:${side} w:val="single" w:sz="4" w:color="999999"/>`).join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows
    .map((row, index) => `<w:tr>${row.map((cell, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/></w:tcPr>${paragraph({ text: cell, bold: index === 0, size: 9, after: 40 })}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl><w:p/>`;
}

/** A plain Word file: paragraphs and tables, nothing else. */
export function docx(blocks: Block[]): Uint8Array {
  const body = blocks.map(block => "rows" in block ? table(block) : paragraph(block)).join("");
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zipSync({
    "[Content_Types].xml": strToU8(`${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`),
    "_rels/.rels": strToU8(`${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    "word/document.xml": strToU8(`${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1300" w:right="1300" w:bottom="1300" w:left="1300" w:header="700" w:footer="700" w:gutter="0"/></w:sectPr></w:body></w:document>`),
  });
}
