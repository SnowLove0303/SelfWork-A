/**
 * L2 Pure Rich Export & Import Codec (Zero External Dependencies):
 * - OOXML `.docx` (WordprocessingML via pure RFC 1951 `zipCodec.ts`)
 * - OOXML `.pptx` (PresentationML slide deck via `pitchEngine.ts` + `zipCodec.ts`)
 * - Excel UTF-8 BOM `.csv` (RFC-4180 task & topic matrix)
 * - Bidirectional Mermaid `mindmap` (`treeToMermaidMindmap` / `mermaidMindmapToTree`)
 * - FreeMind `.mm` XML importer (`freemindXmlToTree`)
 */

import type { MindMapNode, MindMapSheet } from '../../types/mindmap.ts';
import { buildPitchSlides } from './pitchEngine.ts';
import { escapeXml, type CodecResult } from './xmindCodec.ts';
import { encodeZip, type ZipEntryInput } from './zipCodec.ts';

const encoder = new TextEncoder();
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_NODES = 20000;
const XML_ILLEGAL_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

function toUtf8Bytes(text: string): Uint8Array {
  return encoder.encode(text);
}

function safeCodePoint(cp: number): string {
  if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    return '';
  }
  const ch = String.fromCodePoint(cp);
  return XML_ILLEGAL_CTRL_RE.test(ch) ? '' : ch;
}

function unescapeXml(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]{1,8});/g, (_m, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d{1,10});/g, (_m, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(XML_ILLEGAL_CTRL_RE, '');
}

// ==================== 1. OOXML Word (.docx) ====================

function buildWordParagraph(
  text: string,
  opts: { style?: string; indentTwips?: number; color?: string; italic?: boolean; sizeHalfPt?: number } = {},
): string {
  const pPrParts: string[] = [];
  if (opts.style) pPrParts.push(`<w:pStyle w:val="${escapeXml(opts.style)}"/>`);
  if (opts.indentTwips && opts.indentTwips > 0) {
    pPrParts.push(`<w:ind w:left="${Math.round(opts.indentTwips)}"/>`);
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';

  const rPrParts: string[] = [];
  if (opts.color) rPrParts.push(`<w:color w:val="${escapeXml(opts.color.replace(/^#/, ''))}"/>`);
  if (opts.italic) rPrParts.push('<w:i/>');
  if (opts.sizeHalfPt) rPrParts.push(`<w:sz w:val="${Math.round(opts.sizeHalfPt)}"/>`);
  const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

  const lines = text.split(/\r?\n/);
  const runs = lines
    .map((ln, idx) => `${idx > 0 ? '<w:br/>' : ''}<w:t xml:space="preserve">${escapeXml(ln)}</w:t>`)
    .join('');
  return `<w:p>${pPr}<w:r>${rPr}${runs}</w:r></w:p>`;
}

export async function exportSheetToDocxBytes(
  sheet: MindMapSheet,
  docTitle?: string,
): Promise<Uint8Array> {
  const paragraphs: string[] = [];
  const titleText = (docTitle || sheet.root.title || '思维导图').trim();

  const walk = (node: MindMapNode, depth: number) => {
    const todoPrefix = node.todo ? (node.todo.checked ? '☑ ' : '☐ ') : '';
    const labelsText = node.labels && node.labels.length > 0 ? `  [${node.labels.join(', ')}]` : '';
    const headingTitle = `${todoPrefix}${node.title || '未命名主题'}${labelsText}`;

    if (depth === 0) {
      paragraphs.push(buildWordParagraph(`${todoPrefix}${titleText}${labelsText}`, { style: 'Title' }));
    } else if (depth === 1) {
      paragraphs.push(buildWordParagraph(headingTitle, { style: 'Heading1' }));
    } else if (depth === 2) {
      paragraphs.push(buildWordParagraph(headingTitle, { style: 'Heading2' }));
    } else if (depth === 3) {
      paragraphs.push(buildWordParagraph(headingTitle, { style: 'Heading3' }));
    } else {
      const bulletIndent = Math.max(0, (depth - 3) * 360);
      paragraphs.push(buildWordParagraph(`• ${headingTitle}`, { indentTwips: bulletIndent, sizeHalfPt: 21 }));
    }

    if (node.task) {
      const parts = [
        `状态: ${node.task.status}`,
        node.task.priority ? `P${node.task.priority}` : '',
        typeof node.task.progress === 'number' ? `进度 ${node.task.progress}%` : '',
        node.task.startDate ? `开始 ${node.task.startDate}` : '',
        node.task.endDate ? `截止 ${node.task.endDate}` : '',
        node.task.assignee ? `负责人 ${node.task.assignee}` : '',
      ].filter(Boolean);
      paragraphs.push(
        buildWordParagraph(parts.join(' · '), {
          indentTwips: Math.min(2880, depth * 240 + 180),
          color: '475569',
          sizeHalfPt: 18,
        }),
      );
    }

    if (node.note?.trim()) {
      paragraphs.push(
        buildWordParagraph(node.note.trim(), {
          indentTwips: Math.min(2880, depth * 240 + 180),
          color: '334155',
          italic: true,
          sizeHalfPt: 19,
        }),
      );
    }

    for (const c of node.children ?? []) walk(c, depth + 1);
  };

  walk(sheet.root, 0);

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="44"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:rPr><w:b/><w:color w:val="0F766E"/><w:sz w:val="26"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:rPr><w:b/><w:color w:val="334155"/><w:sz w:val="23"/></w:rPr></w:style>
</w:styles>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const entries: ZipEntryInput[] = [
    { name: '[Content_Types].xml', data: toUtf8Bytes(contentTypesXml) },
    { name: '_rels/.rels', data: toUtf8Bytes(rootRelsXml) },
    { name: 'word/document.xml', data: toUtf8Bytes(documentXml) },
    { name: 'word/styles.xml', data: toUtf8Bytes(stylesXml) },
    { name: 'word/_rels/document.xml.rels', data: toUtf8Bytes(docRelsXml) },
  ];

  return encodeZip(entries);
}

// ==================== 2. OOXML PowerPoint (.pptx) ====================

function buildPptxTextBox(
  id: number,
  name: string,
  x: number,
  y: number,
  cx: number,
  cy: number,
  lines: Array<{ text: string; sizePt: number; bold?: boolean; colorHex: string }>,
): string {
  const paragraphs = lines
    .flatMap((ln) => {
      const sz = Math.round(ln.sizePt * 100);
      const color = escapeXml(ln.colorHex.replace(/^#/, ''));
      const boldAttr = ln.bold ? ' b="1"' : '';
      return ln.text.split(/\r?\n/).map(
        (subLine) =>
          `<a:p><a:r><a:rPr lang="zh-CN" sz="${sz}"${boldAttr}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:rPr><a:t>${escapeXml(
            subLine,
          )}</a:t></a:r></a:p>`,
      );
    })
    .join('');

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="${escapeXml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
    <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${paragraphs}</p:txBody>
  </p:sp>`;
}

export async function exportSheetToPptxBytes(
  sheet: MindMapSheet,
  docTitle?: string,
): Promise<Uint8Array> {
  const slides = buildPitchSlides(sheet.root);
  const entries: ZipEntryInput[] = [];
  const slideOverrides: string[] = [];
  const presRels: string[] = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
  ];
  const sldIdLst: string[] = [];

  slides.forEach((slide, idx) => {
    const num = idx + 1;
    const relId = `rId${num + 1}`;
    const slideId = 256 + idx;
    slideOverrides.push(
      `<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    );
    presRels.push(
      `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`,
    );
    sldIdLst.push(`<p:sldId id="${slideId}" r:id="${relId}"/>`);

    const shapes: string[] = [];
    if (slide.kind === 'cover') {
      shapes.push(
        buildPptxTextBox(2, 'CoverTitle', 914400, 2100000, 10363200, 1400000, [
          { text: docTitle || slide.title || '思维导图演示', sizePt: 40, bold: true, colorHex: 'F8FAFC' },
          { text: `共 ${slides.length} 页 · 玄枢思维导图导出`, sizePt: 16, colorHex: '94A3B8' },
        ]),
      );
    } else {
      const breadcrumbText = slide.breadcrumb.length > 0 ? slide.breadcrumb.join(' / ') : sheet.title;
      shapes.push(
        buildPptxTextBox(2, 'Header', 685800, 457200, 10820400, 1100000, [
          { text: breadcrumbText, sizePt: 12, colorHex: '38BDF8' },
          { text: slide.title, sizePt: 28, bold: true, colorHex: 'F8FAFC' },
        ]),
      );
      const bulletLines =
        slide.bullets.length > 0
          ? slide.bullets.slice(0, 12).map((b, bIdx) => ({
              text: `${String(bIdx + 1).padStart(2, '0')}. ${b.title}${b.note ? ` — ${b.note.slice(0, 60)}` : ''}`,
              sizePt: 16,
              colorHex: 'E2E8F0',
            }))
          : [{ text: slide.note?.trim() || '（无下级要点）', sizePt: 16, colorHex: 'CBD5E1' }];

      shapes.push(buildPptxTextBox(3, 'Body', 685800, 1750000, 10820400, 4600000, bulletLines));
    }

    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
</p:sld>`;

    const slideRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

    entries.push({ name: `ppt/slides/slide${num}.xml`, data: toUtf8Bytes(slideXml) });
    entries.push({ name: `ppt/slides/_rels/slide${num}.xml.rels`, data: toUtf8Bytes(slideRelsXml) });
  });

  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst.join('')}</p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;

  const presRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels.join('\n  ')}
</Relationships>`;

  const slideLayoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`;

  const slideLayoutRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

  const slideMasterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;

  const slideMasterRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SelfWorkDark">
  <a:themeElements>
    <a:clrScheme name="SelfWorkDark">
      <a:dk1><a:srgbClr val="0F172A"/></a:dk1>
      <a:lt1><a:srgbClr val="F8FAFC"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2>
      <a:lt2><a:srgbClr val="E2E8F0"/></a:lt2>
      <a:accent1><a:srgbClr val="38BDF8"/></a:accent1>
      <a:accent2><a:srgbClr val="818CF8"/></a:accent2>
      <a:accent3><a:srgbClr val="34D399"/></a:accent3>
      <a:accent4><a:srgbClr val="FBBF24"/></a:accent4>
      <a:accent5><a:srgbClr val="F472B6"/></a:accent5>
      <a:accent6><a:srgbClr val="A78BFA"/></a:accent6>
      <a:hlink><a:srgbClr val="38BDF8"/></a:hlink>
      <a:folHlink><a:srgbClr val="94A3B8"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="SelfWork">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="SelfWork">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides.join('\n  ')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;

  entries.push(
    { name: '[Content_Types].xml', data: toUtf8Bytes(contentTypesXml) },
    { name: '_rels/.rels', data: toUtf8Bytes(rootRelsXml) },
    { name: 'ppt/presentation.xml', data: toUtf8Bytes(presentationXml) },
    { name: 'ppt/_rels/presentation.xml.rels', data: toUtf8Bytes(presRelsXml) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: toUtf8Bytes(slideMasterXml) },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: toUtf8Bytes(slideMasterRelsXml) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: toUtf8Bytes(slideLayoutXml) },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: toUtf8Bytes(slideLayoutRelsXml) },
    { name: 'ppt/theme/theme1.xml', data: toUtf8Bytes(themeXml) },
  );

  return encodeZip(entries);
}

// ==================== 3. Excel UTF-8 BOM CSV Tasks ====================

function escapeCsvCell(value: string): string {
  // Guard Excel formula injection (=, +, -, @, leading control chars, and leading-whitespace bypasses)
  // while preserving plain signed numbers like -42.5
  let safe = value;
  const trimmedStart = safe.trimStart();
  const isPlainNumber = /^\s*-?\d+(\.\d+)?\s*$/.test(safe);
  if (/^[\t\r\n]/.test(safe) || (/^[=+\-@]/.test(trimmedStart) && !isPlainNumber)) {
    safe = `'${safe}`;
  }
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportSheetToCsvTasks(sheet: MindMapSheet): string {
  const rows: string[][] = [
    ['层级路径', '主题标题', '状态', '优先级', '进度%', '开始日期', '截止日期', '负责人', '标签', '备注'],
  ];

  const walk = (node: MindMapNode, pathStack: string[]) => {
    const nextPath = [...pathStack, node.title || '未命名'];
    const status = node.task
      ? node.task.status
      : node.todo
        ? node.todo.checked
          ? 'done'
          : 'todo'
        : '';
    const priority = node.task?.priority ? `P${node.task.priority}` : '';
    const progress =
      typeof node.task?.progress === 'number'
        ? String(node.task.progress)
        : node.todo
          ? node.todo.checked
            ? '100'
            : '0'
          : '';
    rows.push([
      nextPath.join(' / '),
      node.title || '',
      status,
      priority,
      progress,
      node.task?.startDate || '',
      node.task?.endDate || '',
      node.task?.assignee || '',
      (node.labels ?? []).join('; '),
      (node.note ?? '').replace(/\r?\n/g, ' '),
    ]);
    for (const c of node.children ?? []) walk(c, nextPath);
  };

  walk(sheet.root, []);
  const csvBody = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${csvBody}`;
}

// ==================== 4. Bidirectional Mermaid Mindmap ====================

function sanitizeMermaidTitle(title: string): string {
  return (title || '未命名')
    .replace(/\r?\n/g, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MERMAID_RESERVED_PREFIX_RE = /^(?:%%|:::|::icon\(|```|mindmap$)/i;

export function treeToMermaidMindmap(root: MindMapNode): string {
  const lines: string[] = ['mindmap'];
  const walk = (node: MindMapNode, depth: number) => {
    const indent = '  '.repeat(depth + 1);
    const clean = sanitizeMermaidTitle(node.title);
    if (depth === 0) {
      lines.push(`${indent}root((${clean || '中心主题'}))`);
    } else if (MERMAID_RESERVED_PREFIX_RE.test(clean)) {
      lines.push(`${indent}n["${clean.replace(/"/g, "'")}"]`);
    } else {
      lines.push(`${indent}${clean || '主题'}`);
    }
    for (const c of node.children ?? []) walk(c, depth + 1);
  };
  walk(root, 0);
  return lines.join('\n');
}

function unquoteMermaidLabel(text: string): string {
  const t = text.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function stripMermaidNodeDelimiters(raw: string): string {
  const trimmed = raw.trim();
  const patterns: RegExp[] = [
    /^(?:[a-zA-Z0-9_-]+)?\(\((.+)\)\)$/,
    /^(?:[a-zA-Z0-9_-]+)?\)\)(.+)\(\($/,
    /^(?:[a-zA-Z0-9_-]+)?\((.+)\)$/,
    /^(?:[a-zA-Z0-9_-]+)?\[\[(.+)\]\]$/,
    /^(?:[a-zA-Z0-9_-]+)?\[(.+)\]$/,
    /^(?:[a-zA-Z0-9_-]+)?\{\{(.+)\}\}$/,
    /^(?:[a-zA-Z0-9_-]+)?\)(.+)\($/,
  ];
  for (const re of patterns) {
    const m = re.exec(trimmed);
    if (m && m[1]) return unquoteMermaidLabel(m[1]);
  }
  return unquoteMermaidLabel(trimmed);
}

export function mermaidMindmapToTree(source: string): CodecResult<MindMapNode> {
  if (source.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'MERMAID_INPUT_TOO_LARGE' };
  }
  const rawLines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  const contentLines: Array<{ indent: number; text: string }> = [];
  let sawHeader = false;

  for (const line of rawLines) {
    const stripped = line.replace(/\t/g, '  ');
    const trimmed = stripped.trim();
    if (!trimmed || trimmed.startsWith('%%') || trimmed.startsWith('```')) continue;
    if (!sawHeader && trimmed.toLowerCase() === 'mindmap') {
      sawHeader = true;
      continue;
    }
    if (trimmed.startsWith('::icon(') || trimmed.startsWith(':::')) continue;
    const indent = stripped.length - stripped.trimStart().length;
    const title = stripMermaidNodeDelimiters(trimmed);
    if (title) {
      contentLines.push({ indent, text: title });
      if (contentLines.length > MAX_IMPORT_NODES) {
        return { ok: false, error: 'MERMAID_NODE_LIMIT_EXCEEDED' };
      }
    }
  }

  if (contentLines.length === 0) {
    return { ok: false, error: 'MERMAID_EMPTY_OR_INVALID' };
  }

  let seq = 0;
  const makeNode = (title: string, isRoot = false): MindMapNode => {
    seq += 1;
    return {
      id: isRoot ? 'root-mindmap-topic' : `mm-mmd-${Date.now().toString(36)}-${seq}`,
      title,
      ...(isRoot ? { isRoot: true } : {}),
      children: [],
    };
  };

  const root = makeNode(contentLines[0].text, true);
  const stack: Array<{ indent: number; node: MindMapNode }> = [
    { indent: contentLines[0].indent, node: root },
  ];

  for (let i = 1; i < contentLines.length; i += 1) {
    const item = contentLines[i];
    while (stack.length > 1 && stack[stack.length - 1].indent >= item.indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].node;
    const child = makeNode(item.text);
    parent.children = parent.children ?? [];
    parent.children.push(child);
    stack.push({ indent: item.indent, node: child });
  }

  return { ok: true, value: root };
}

// ==================== 5. FreeMind (.mm) XML Importer ====================

function scanXmlTagEnd(src: string, startIdx: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = startIdx + 1; i < src.length; i += 1) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function parseXmlAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  const len = rawAttrs.length;
  while (i < len) {
    while (i < len && /\s/.test(rawAttrs[i])) i += 1;
    if (i >= len || rawAttrs[i] === '/') break;
    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(rawAttrs[i])) i += 1;
    const name = rawAttrs.slice(nameStart, i).toLowerCase();
    while (i < len && /\s/.test(rawAttrs[i])) i += 1;
    if (i < len && rawAttrs[i] === '=') {
      i += 1;
      while (i < len && /\s/.test(rawAttrs[i])) i += 1;
      const quote = rawAttrs[i];
      if (quote === '"' || quote === "'") {
        i += 1;
        const valStart = i;
        while (i < len && rawAttrs[i] !== quote) i += 1;
        if (name) attrs[name] = unescapeXml(rawAttrs.slice(valStart, i));
        if (i < len) i += 1;
      } else {
        const valStart = i;
        while (i < len && !/[\s/>]/.test(rawAttrs[i])) i += 1;
        if (name) attrs[name] = unescapeXml(rawAttrs.slice(valStart, i));
      }
    }
  }
  return attrs;
}

function stripHtmlTagsLinear(html: string): string {
  let out = '';
  let i = 0;
  while (i < html.length) {
    if (html[i] === '<') {
      const end = scanXmlTagEnd(html, i);
      if (end === -1) break;
      out += ' ';
      i = end + 1;
    } else {
      out += html[i];
      i += 1;
    }
  }
  return unescapeXml(out).replace(/\s+/g, ' ').trim();
}

export function freemindXmlToTree(xmlText: string): CodecResult<MindMapNode> {
  if (xmlText.length > MAX_IMPORT_BYTES) {
    return { ok: false, error: 'FREEMIND_INPUT_TOO_LARGE' };
  }
  const cleaned = xmlText.replace(/^\uFEFF/, '').trim();
  if (!/<map[\s>]/i.test(cleaned) || !/<node[\s>]/i.test(cleaned)) {
    return { ok: false, error: 'INVALID_FREEMIND_XML' };
  }

  let seq = 0;
  const usedIds = new Set<string>();
  const stack: MindMapNode[] = [];
  let root: MindMapNode | null = null;
  let pos = 0;

  while (pos < cleaned.length) {
    const lt = cleaned.indexOf('<', pos);
    if (lt === -1) break;

    // Skip comments and CDATA cleanly
    if (cleaned.startsWith('<!--', lt)) {
      const endComment = cleaned.indexOf('-->', lt + 4);
      if (endComment === -1) break;
      pos = endComment + 3;
      continue;
    }
    if (cleaned.startsWith('<![CDATA[', lt)) {
      const endCdata = cleaned.indexOf(']]>', lt + 9);
      if (endCdata === -1) break;
      pos = endCdata + 3;
      continue;
    }

    const gt = scanXmlTagEnd(cleaned, lt);
    if (gt === -1) break;

    const rawTag = cleaned.slice(lt + 1, gt).trim();
    pos = gt + 1;

    if (!rawTag || rawTag.startsWith('?') || rawTag.startsWith('!')) continue;

    const isClose = rawTag.startsWith('/');
    const body = isClose ? rawTag.slice(1).trim() : rawTag;
    const isSelfClose = !isClose && body.endsWith('/');
    const tagContent = isSelfClose ? body.slice(0, -1).trim() : body;
    const spaceIdx = tagContent.search(/\s/);
    const tagName = (spaceIdx === -1 ? tagContent : tagContent.slice(0, spaceIdx)).toLowerCase();
    const attrText = spaceIdx === -1 ? '' : tagContent.slice(spaceIdx + 1);

    if (tagName === 'richcontent' && !isClose && !isSelfClose) {
      const lowerRest = cleaned.slice(pos).toLowerCase();
      const closeRel = lowerRest.indexOf('</richcontent>');
      if (closeRel !== -1) {
        const inner = cleaned.slice(pos, pos + closeRel);
        pos = pos + closeRel + '</richcontent>'.length;
        const attrs = parseXmlAttributes(attrText);
        const rcType = (attrs.type || '').toUpperCase();
        const current = stack[stack.length - 1];
        if (current) {
          const plain = stripHtmlTagsLinear(inner);
          if (plain) {
            if (rcType === 'NOTE') {
              current.note = current.note ? `${current.note}\n${plain}` : plain;
            } else if (rcType === 'NODE' && (!current.title || current.title === '未命名主题')) {
              current.title = plain;
            }
          }
        }
      }
      continue;
    }

    if (tagName !== 'node') continue;

    if (isClose) {
      if (stack.length > 0) stack.pop();
      continue;
    }

    seq += 1;
    if (seq > MAX_IMPORT_NODES) {
      return { ok: false, error: 'FREEMIND_NODE_LIMIT_EXCEEDED' };
    }

    const attrs = parseXmlAttributes(attrText);
    const isRoot = root === null;
    const rawId = attrs.id?.trim();
    let finalId = rawId || (isRoot ? 'root-mindmap-topic' : `mm-fm-${seq}`);
    if (usedIds.has(finalId)) {
      finalId = `${finalId}-${seq}`;
    }
    usedIds.add(finalId);

    const node: MindMapNode = {
      id: finalId,
      title: attrs.text || '未命名主题',
      ...(isRoot ? { isRoot: true } : {}),
    };
    if (attrs.link) node.link = attrs.link;
    if (attrs.folded?.toLowerCase() === 'true' && !isRoot) {
      node.collapsed = true;
    }

    if (isRoot) {
      root = node;
    } else {
      const parent = stack[stack.length - 1];
      if (parent) {
        parent.children = parent.children ?? [];
        parent.children.push(node);
      }
    }

    if (!isSelfClose) {
      stack.push(node);
    }
  }

  if (!root) {
    return { ok: false, error: 'FREEMIND_NO_ROOT_NODE' };
  }
  return { ok: true, value: root };
}
