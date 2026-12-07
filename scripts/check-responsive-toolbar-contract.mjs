#!/usr/bin/env node
/**
 * L2 Static Responsive Toolbar Contract Guard.
 *
 * Parameterized strictly by L1 contract JSON (`scripts/toolbar-layout-contract.json`).
 * Zero business/module literals live in this checker engine.
 *
 * Usage:
 *   node scripts/check-responsive-toolbar-contract.mjs
 *   node scripts/check-responsive-toolbar-contract.mjs --self-test
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CONTRACT_PATH = path.join(__dirname, 'toolbar-layout-contract.json');

function loadContract(contractPath = CONTRACT_PATH) {
  const raw = fs.readFileSync(contractPath, 'utf8');
  return JSON.parse(raw);
}

function collectTsxFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

function lineNumberAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/**
 * Pure L2 validator for L1 CSS breathing-gutter tokens.
 */
export function evaluateTokenContract(cssText, contract) {
  const violations = [];
  for (const token of contract.tokens || []) {
    const escapedName = token.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tokenRe = new RegExp(`${escapedName}\\s*:\\s*(\\d+(?:\\.\\d+)?)px\\s*;`);
    const match = cssText.match(tokenRe);
    if (!match) {
      violations.push({
        code: 'MISSING_GUTTER_TOKEN',
        file: contract.tokensFile,
        line: 1,
        message: `Required L1 token "${token.name}" (>= ${token.minPx}px) is missing.`,
      });
    } else {
      const value = Number(match[1]);
      if (!Number.isFinite(value) || value < token.minPx) {
        violations.push({
          code: 'GUTTER_TOKEN_BELOW_MIN',
          file: contract.tokensFile,
          line: lineNumberAt(cssText, match.index ?? 0),
          message: `Token "${token.name}" is ${value}px, below contract minimum ${token.minPx}px.`,
        });
      }
    }

    if (token.utilityClass) {
      const escapedClass = token.utilityClass.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const utilityRe = new RegExp(
        `${escapedClass}\\s*\\{[^}]*padding-inline\\s*:\\s*var\\(${escapedName}\\)`,
        's'
      );
      if (!utilityRe.test(cssText)) {
        violations.push({
          code: 'MISSING_GUTTER_UTILITY',
          file: contract.tokensFile,
          line: 1,
          message: `Utility "${token.utilityClass}" must bind padding-inline to var(${token.name}).`,
        });
      }
    }
  }
  return violations;
}

/**
 * Extracts a balanced `<div ...>...</div>` JSX block starting at `startIndex`.
 */
function extractBalancedDivBlock(source, startIndex) {
  const tagRe = /<\/?div\b[^>]*>/g;
  tagRe.lastIndex = startIndex;
  let depth = 0;
  let match;
  while ((match = tagRe.exec(source)) !== null) {
    const token = match[0];
    if (token.startsWith('</div')) {
      depth -= 1;
      if (depth <= 0) {
        return source.slice(startIndex, match.index + token.length);
      }
    } else if (!token.endsWith('/>')) {
      depth += 1;
    }
  }
  return source.slice(startIndex, Math.min(source.length, startIndex + 2500));
}

/**
 * Pure L2 validator for stage/split headers carrying contracted gutter roles.
 */
export function evaluateComponentHeaderContract(sourceText, relativeFile, contract) {
  const violations = [];
  const roleClasses = (contract.gutterRoles || []).map((r) => r.className);
  const heightMarker = contract.headerHeightMarker || 'h-[49px]';
  const forbiddenPatterns = (contract.forbiddenViewportLockedHeaderPatterns || []).map((p) => ({
    ...p,
    compiled: new RegExp(p.regex),
  }));

  const divOpenRe = /<div\b[^>]*className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})[^>]*>/g;
  let checkedHeaderCount = 0;
  let match;

  while ((match = divOpenRe.exec(sourceText)) !== null) {
    const classStr = match[1] ?? match[2] ?? match[3] ?? '';
    const hasGutterRole = roleClasses.some((cls) => classStr.includes(cls));
    const isHeaderBar = classStr.includes(heightMarker);
    if (!hasGutterRole || !isHeaderBar) continue;

    checkedHeaderCount += 1;
    const headerLine = lineNumberAt(sourceText, match.index);

    if (!/\bmin-w-0\b/.test(classStr)) {
      violations.push({
        code: 'HEADER_MISSING_MIN_W_0',
        file: relativeFile,
        line: headerLine,
        message: 'Stage/split header carrying breathing gutter must include "min-w-0" to prevent flex overflow.',
      });
    }

    const headerBlock = extractBalancedDivBlock(sourceText, match.index);
    for (const rule of forbiddenPatterns) {
      const hit = headerBlock.match(rule.compiled);
      if (hit) {
        violations.push({
          code: 'FORBIDDEN_VIEWPORT_LOCKED_HEADER_WIDTH',
          file: relativeFile,
          line: lineNumberAt(sourceText, match.index + (hit.index ?? 0)),
          message: `Matched forbidden header pattern "${rule.id}" (${hit[0]}): ${rule.reason}`,
        });
      }
    }
  }

  return { violations, checkedHeaderCount };
}

function runSelfTest(contract) {
  const failures = [];

  // 1. Positive control must produce 0 violations
  const cleanCss = `
    :root { --stage-gutter-x: 24px; --split-gutter-x: 20px; }
    .vk-stage-gutter-x { padding-inline: var(--stage-gutter-x); }
    .vk-split-gutter-x { padding-inline: var(--split-gutter-x); }
  `;
  const cleanJsx = `
    <div className="h-[49px] vk-stage-gutter-x vk-header-bar flex items-center justify-between min-w-0 gap-3">
      <div className="min-w-0 flex-1"><h2 className="truncate">Title</h2></div>
      <div style={{ width: 140 }} className="relative shrink-0"><input className="w-full" /></div>
    </div>
  `;
  const posTokenViol = evaluateTokenContract(cleanCss, contract);
  const posJsxRes = evaluateComponentHeaderContract(cleanJsx, 'fixture/clean.tsx', contract);
  if (posTokenViol.length !== 0 || posJsxRes.violations.length !== 0 || posJsxRes.checkedHeaderCount !== 1) {
    failures.push('Positive fixture unexpectedly failed.');
  }

  // 2. Adversarial mutation A: gutter token shrunk below minimum
  const badCss = cleanCss.replace('--stage-gutter-x: 24px', '--stage-gutter-x: 12px');
  const mutA = evaluateTokenContract(badCss, contract);
  if (!mutA.some((v) => v.code === 'GUTTER_TOKEN_BELOW_MIN')) {
    failures.push('Adversarial mutation A (GUTTER_TOKEN_BELOW_MIN) was not caught.');
  }

  // 3. Adversarial mutation B: header missing min-w-0
  const badMinWJsx = cleanJsx.replace('min-w-0 gap-3', 'gap-3');
  const mutB = evaluateComponentHeaderContract(badMinWJsx, 'fixture/no-min-w.tsx', contract);
  if (!mutB.violations.some((v) => v.code === 'HEADER_MISSING_MIN_W_0')) {
    failures.push('Adversarial mutation B (HEADER_MISSING_MIN_W_0) was not caught.');
  }

  // 4. Adversarial mutation C: viewport-locked md:w-44 search width reintroduced
  const badViewportJsx = cleanJsx.replace(
    'style={{ width: 140 }} className="relative shrink-0"',
    'className="relative w-28 sm:w-36 md:w-44 shrink-0"'
  );
  const mutC = evaluateComponentHeaderContract(badViewportJsx, 'fixture/viewport-locked.tsx', contract);
  if (!mutC.violations.some((v) => v.code === 'FORBIDDEN_VIEWPORT_LOCKED_HEADER_WIDTH')) {
    failures.push('Adversarial mutation C (FORBIDDEN_VIEWPORT_LOCKED_HEADER_WIDTH) was not caught.');
  }

  if (failures.length > 0) {
    console.error('=== L2 Static Toolbar Contract Self-Test FAILED ===');
    for (const msg of failures) console.error(`  [FAIL] ${msg}`);
    process.exit(1);
  }

  console.log('=== L2 Static Toolbar Contract Self-Test PASSED (1 positive + 3 adversarial mutations caught) ===');
  process.exit(0);
}

function main() {
  const contract = loadContract();
  if (process.argv.includes('--self-test')) {
    runSelfTest(contract);
    return;
  }

  const allViolations = [];
  const cssPath = path.join(REPO_ROOT, contract.tokensFile);
  const cssText = fs.readFileSync(cssPath, 'utf8');
  allViolations.push(...evaluateTokenContract(cssText, contract));

  const scanRoot = path.join(REPO_ROOT, contract.scanRoot);
  const files = collectTsxFiles(scanRoot);
  let totalCheckedHeaders = 0;

  for (const fullPath of files) {
    const rel = path.relative(REPO_ROOT, fullPath).replace(/\\/g, '/');
    const src = fs.readFileSync(fullPath, 'utf8');
    const { violations, checkedHeaderCount } = evaluateComponentHeaderContract(src, rel, contract);
    totalCheckedHeaders += checkedHeaderCount;
    allViolations.push(...violations);
  }

  if (totalCheckedHeaders === 0) {
    allViolations.push({
      code: 'ZERO_HEADERS_SCANNED',
      file: contract.scanRoot,
      line: 1,
      message: 'No stage/split headers matched the L1 contract gutter roles; guard would be vacuous.',
    });
  }

  if (allViolations.length > 0) {
    console.error('=== Automated L2 Responsive Toolbar Contract Guard FAILED ===');
    for (const v of allViolations) {
      console.error(`  [${v.code}] ${v.file}:${v.line} — ${v.message}`);
    }
    process.exit(1);
  }

  console.log(
    `[PASS] Responsive Toolbar Contract Guard: verified ${contract.tokens.length} L1 gutter token(s) and ${totalCheckedHeaders} stage/split header(s) across ${files.length} component file(s), 0 violations.`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
