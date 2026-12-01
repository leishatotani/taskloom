const fs = require("fs");
const D = require("docx");
const { Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType, TabStopType, LeaderType, HeadingLevel, VerticalAlign, LineRuleType } = D;
const FONT = "Times New Roman";
const FIG = process.env.FIG_DIR;
const pages = fs.existsSync(__dirname + "/pages.json") ? JSON.parse(fs.readFileSync(__dirname + "/pages.json")) : {};

const S = { chapter: 0, fig: {}, tab: {}, figNo: {}, tabNo: {}, toc: [], lof: [], lot: [], cites: [], citeIdx: {} };
const reset = () => { S.chapter = 0; S.fig = {}; S.tab = {}; S.toc = []; S.lof = []; S.lot = []; S.cites = []; S.citeIdx = {}; };

// ---- citations: numbered in order of first use (IEEE)
const c = (...keys) => "[" + keys.map((k) => { if (!(k in S.citeIdx)) { S.cites.push(k); S.citeIdx[k] = S.cites.length; } return S.citeIdx[k]; }).join("], [") + "]";
// ---- cross references to figures / tables (filled on the second run)
const R = (key) => S.figNo[key] || S.tabNo[key] || "??";

// ---- text runs with **bold**, __italic__ and «code»
function runs(str, base = {}) {
  const out = [];
  str.split(/(\*\*[^*]+\*\*|__[^_]+__|«[^»]+»)/).forEach((part) => {
    if (!part) return;
    if (part.startsWith("**")) out.push(new TextRun({ ...base, text: part.slice(2, -2), bold: true, font: FONT }));
    else if (part.startsWith("__")) out.push(new TextRun({ ...base, text: part.slice(2, -2), italics: true, font: FONT }));
    else if (part.startsWith("«")) out.push(new TextRun({ text: part.slice(1, -1), font: "Courier New", ...base, size: (base.size || 24) - 2 }));
    else out.push(new TextRun({ text: part, font: FONT, ...base }));
  });
  return out;
}
const BODY = { line: 360, lineRule: LineRuleType.AUTO, before: 0, after: 120 };
const P = (str, o = {}) => new Paragraph({ children: runs(str, { size: 24 }), alignment: o.align || AlignmentType.JUSTIFIED, spacing: { ...BODY, ...(o.spacing || {}) }, indent: o.indent, keepNext: o.keepNext, pageBreakBefore: o.pageBreakBefore });
const H1 = (text) => { S.toc.push({ level: 1, text }); return new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, spacing: { before: 0, after: 240, line: 360 }, keepNext: true, children: [new TextRun({ text, bold: true, size: 32, font: FONT })] }); };
const H2 = (text) => { S.toc.push({ level: 2, text }); return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120, line: 360 }, keepNext: true, children: [new TextRun({ text, bold: true, size: 28, font: FONT })] }); };
const H3 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 100, line: 360 }, keepNext: true, children: [new TextRun({ text, bold: true, size: 24, font: FONT })] });
const FRONT = (text, inToc = true) => { if (inToc) S.toc.push({ level: 1, text }); return new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { before: 0, after: 240, line: 360 }, keepNext: true, children: [new TextRun({ text, bold: true, size: 32, font: FONT })] }); };
const bullets = (items) => items.map((t) => new Paragraph({ numbering: { reference: "bul", level: 0 }, children: runs(t, { size: 24 }), spacing: { line: 360, after: 60 }, alignment: AlignmentType.JUSTIFIED }));
const numbered = (items, ref = "num1") => items.map((t) => new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(t, { size: 24 }), spacing: { line: 360, after: 60 }, alignment: AlignmentType.JUSTIFIED }));
const code = (lines) => lines.map((l, i) => new Paragraph({ children: [new TextRun({ text: l || " ", font: "Courier New", size: 19 })], spacing: { line: 260, after: 0 }, shading: { type: ShadingType.CLEAR, fill: "F3F4F6" }, indent: { left: 200, right: 200 }, keepLines: true, keepNext: i < lines.length - 1 }));

// ---- figures (caption below, centred, numbered by chapter)
function png(file) { const b = fs.readFileSync(file); return { data: b, w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }
function fig(key, file, caption, maxW = 580, maxH = 560) {
  const n = (S.fig[S.chapter] = (S.fig[S.chapter] || 0) + 1); const label = `Figure ${S.chapter}.${n}`; S.figNo[key] = label; S.lof.push({ label, caption });
  const im = png(`${FIG}/${file}`); let w = maxW, h = (im.h / im.w) * w; if (h > maxH) { h = maxH; w = (im.w / im.h) * h; }
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60, line: 240 }, keepNext: true, children: [new ImageRun({ type: "png", data: im.data, transformation: { width: Math.round(w), height: Math.round(h) }, altText: { title: label, description: caption, name: key } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200, line: 276 }, children: [new TextRun({ text: `${label}: ${caption}`, font: FONT, size: 22, bold: true })] }),
  ];
}
// ---- tables (caption above, centred, numbered by chapter)
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: "555555" };
const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
function tbl(key, caption, header, rows, widths, o = {}) {
  let label = "";
  if (!o.nocap) { const n = (S.tab[S.chapter] = (S.tab[S.chapter] || 0) + 1); label = `Table ${S.chapter}.${n}`; S.tabNo[key] = label; S.lot.push({ label, caption }); }
  const total = widths.reduce((a, b) => a + b, 0); const sz = o.size || 21;
  const cell = (t, i, head) => new TableCell({ borders: BORDERS, width: { size: widths[i], type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER, margins: { top: 60, bottom: 60, left: 90, right: 90 },
    shading: head ? { type: ShadingType.CLEAR, fill: "E5E7EB" } : undefined,
    children: String(t).split("\n").map((line) => new Paragraph({ spacing: { line: 252, after: 0 }, alignment: o.center && i > 0 ? AlignmentType.CENTER : AlignmentType.LEFT, children: runs(line, { size: sz, bold: head }) })) });
  return [
    ...(o.nocap ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 80, line: 276 }, keepNext: true, children: [new TextRun({ text: caption, font: FONT, size: 22, bold: true })] })] : [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 160, after: 80, line: 276 }, keepNext: true, children: [new TextRun({ text: `${label}: ${caption}`, font: FONT, size: 22, bold: true })] })]),
    new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: widths, alignment: AlignmentType.CENTER,
      rows: [new TableRow({ tableHeader: true, cantSplit: true, children: header.map((h, i) => cell(h, i, true)) }), ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, i, false)) }))] }),
    new Paragraph({ spacing: { after: 160 }, children: [] }),
  ];
}
// ---- contents lists with dot leaders and page numbers (filled from pages.json after a measuring pass)
const RIGHT = 9026;
const leader = (left, pg, o = {}) => new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: RIGHT, leader: LeaderType.DOT }], spacing: { line: o.line || 320, after: o.after ?? 40 }, indent: { left: o.indent || 0, hanging: 0 }, children: [new TextRun({ text: left, font: FONT, size: o.size || 24, bold: !!o.bold }), new TextRun({ text: "\t" + (pg || "0"), font: FONT, size: o.size || 24 })] });
const tocParas = () => S.toc.map((e) => leader(e.text, pages["H:" + e.text], { indent: e.level === 2 ? 360 : 0, bold: e.level === 1, size: e.level === 1 ? 23 : 22, line: 262, after: 10 }));
const lofParas = () => S.lof.map((e) => leader(`${e.label}: ${e.caption}`, pages["F:" + e.label], { size: 22, line: 300 }));
const lotParas = () => S.lot.map((e) => leader(`${e.label}: ${e.caption}`, pages["T:" + e.label], { size: 22, line: 300 }));
const center = (text, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before || 0, after: o.after ?? 120, line: o.line || 360 }, children: [new TextRun({ text, font: FONT, size: o.size || 24, bold: !!o.bold, italics: !!o.italics })] });
module.exports = { D, FONT, S, reset, c, R, runs, P, H1, H2, H3, FRONT, bullets, numbered, code, fig, tbl, tocParas, lofParas, lotParas, center, setChapter: (n) => (S.chapter = n), pages };
