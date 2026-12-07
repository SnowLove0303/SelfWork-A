#!/usr/bin/env node
/**
 * L2 Static Guard for Tailwind v3 Color Opacity Modifiers.
 *
 * Dynamically loads the active Tailwind opacity scale from `tailwindcss/defaultTheme.js`
 * merged with `tailwind.config.js` (zero hardcoded opacity lists). Fails if any frontend
 * source file contains a Tailwind color utility using an unbracketed numeric `/NN` modifier
 * outside the active scale (which Tailwind v3 silently drops at build time).
 *
 * Usage:
 *   node scripts/check-tailwind-opacity.mjs
 *   node scripts/check-tailwind-opacity.mjs --self-test
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import defaultTheme from 'tailwindcss/defaultTheme.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const SCAN_EXTENSIONS = new Set(['.tsx', '.ts', '.jsx', '.js', '.html', '.css']);

// Matches Tailwind color utilities with unbracketed numeric `/NN` modifier.
const COLOR_UTILITY_OPACITY_RE =
  /(?:^|[\s"'`:!])((?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|divide|outline|shadow|from|via|to|fill|stroke|decoration|placeholder|caret|accent)-(?:\[[^\]]+\]|[a-z][a-z0-9-]*)\/(\d{1,3}))(?![\d.%\]/a-zA-Z_-])/g;

// Tailwind typography shorthand `text-sm/6`, `text-[13px]/5` uses `/N` for line-height, not color opacity.
const TEXT_LINE_HEIGHT_BASE_RE =
  /^text-(?:xs|sm|base|lg|\d*xl|\[\d+(?:\.\d+)?(?:px|rem|em)\])$/;

export async function loadActiveOpacityScale(repoRoot = REPO_ROOT) {
  const keys = new Set(Object.keys(defaultTheme.opacity || {}));
  const configPath = path.join(repoRoot, 'tailwind.config.js');
  if (fs.existsSync(configPath)) {
    const mod = await import(pathToFileURL(configPath).href);
    const cfg = mod?.default ?? mod ?? {};
    const overrideOpacity = cfg?.theme?.opacity;
    if (overrideOpacity && typeof overrideOpacity === 'object') {
      keys.clear();
      for (const k of Object.keys(overrideOpacity)) keys.add(String(k));
    }
    const extendedOpacity = cfg?.theme?.extend?.opacity;
    if (extendedOpacity && typeof extendedOpacity === 'object') {
      for (const k of Object.keys(extendedOpacity)) keys.add(String(k));
    }
  }
  return keys;
}

export function suggestArbitraryOpacity(rawDigits) {
  const n = Number(rawDigits);
  if (!Number.isFinite(n) || n < 0 || n > 100) return '[0.15]';
  return `[${(n / 100).toFixed(2)}]`;
}

export function scanTextForInvalidTailwindOpacity(sourceText, fileLabel, validOpacityKeys) {
  const violations = [];
  const lines = sourceText.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    COLOR_UTILITY_OPACITY_RE.lastIndex = 0;
    let match;
    while ((match = COLOR_UTILITY_OPACITY_RE.exec(line)) !== null) {
      const fullToken = match[1];
      const rawOpacity = match[2];
      const slashIdx = fullToken.lastIndexOf('/');
      const baseUtility = fullToken.slice(0, slashIdx);

      if (TEXT_LINE_HEIGHT_BASE_RE.test(baseUtility)) {
        continue;
      }

      if (!validOpacityKeys.has(rawOpacity)) {
        const suggested = `${baseUtility}/${suggestArbitraryOpacity(rawOpacity)}`;
        violations.push({
          file: fileLabel,
          line: i + 1,
          token: fullToken,
          opacity: rawOpacity,
          suggested,
        });
      }
    }
  }

  return violations;
}

function collectSourceFiles(rootDir) {
  const files = [];
  const srcDir = path.join(rootDir, 'src');
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && SCAN_EXTENSIONS.has(path.extname(entry.name))) {
        files.push(full);
      }
    }
  };
  walk(srcDir);

  const indexHtml = path.join(rootDir, 'index.html');
  if (fs.existsSync(indexHtml)) files.push(indexHtml);
  return files;
}

function runSelfTest(validOpacityKeys) {
  const badSample = [
    '<div className="bg-[#3b95eb]/14 hover:bg-[#e95454]/22 border-t-[#7cc4ff]/34">',
    '  <span className="to-[#6f5ad6]/05 border-white/12 bg-[#0c101a]/98" />',
    '</div>',
  ].join('\n');
  const badHits = scanTextForInvalidTailwindOpacity(badSample, 'bad-fixture.tsx', validOpacityKeys);
  if (badHits.length !== 6) {
    console.error(`[FAIL] --self-test expected 6 bad hits, got ${badHits.length}`, badHits);
    process.exit(1);
  }
  if (badHits[0].suggested !== 'bg-[#3b95eb]/[0.14]' || badHits[3].suggested !== 'to-[#6f5ad6]/[0.05]') {
    console.error('[FAIL] --self-test suggestion mismatch', badHits);
    process.exit(1);
  }

  const goodSample = [
    '<div className="bg-[#3b95eb]/[0.14] hover:bg-white/15 border-white/[0.08] text-sm/6 text-[13px]/5">',
    '  <a href="https://example.com/14">docs 2/14 12/25</a>',
    '</div>',
  ].join('\n');
  const goodHits = scanTextForInvalidTailwindOpacity(goodSample, 'good-fixture.tsx', validOpacityKeys);
  if (goodHits.length !== 0) {
    console.error(`[FAIL] --self-test expected 0 false positives, got ${goodHits.length}`, goodHits);
    process.exit(1);
  }

  console.log('[PASS] Tailwind v3 Opacity Guard --self-test passed (6/6 violations caught, 0 false positives).');
}

async function main() {
  const validOpacityKeys = await loadActiveOpacityScale(REPO_ROOT);

  if (process.argv.includes('--self-test')) {
    runSelfTest(validOpacityKeys);
    return;
  }

  const files = collectSourceFiles(REPO_ROOT);
  const allViolations = [];

  for (const absPath of files) {
    const rel = path.relative(REPO_ROOT, absPath).replace(/\\/g, '/');
    const content = fs.readFileSync(absPath, 'utf8');
    allViolations.push(...scanTextForInvalidTailwindOpacity(content, rel, validOpacityKeys));
  }

  if (allViolations.length > 0) {
    console.error(
      `[FAIL] Tailwind v3 Opacity Guard found ${allViolations.length} silently dropped opacity modifier(s):`
    );
    for (const v of allViolations) {
      console.error(`  - ${v.file}:${v.line}  "${v.token}" -> use "${v.suggested}" (or a standard 5-step key)`);
    }
    process.exit(1);
  }

  console.log(
    `[PASS] Tailwind v3 Opacity Guard: verified ${files.length} source file(s) against ${validOpacityKeys.size} active scale keys, 0 violations.`
  );
}

main().catch((err) => {
  console.error('[FAIL] Tailwind v3 Opacity Guard crashed:', err);
  process.exit(1);
});
