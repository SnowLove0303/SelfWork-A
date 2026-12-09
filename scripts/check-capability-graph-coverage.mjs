#!/usr/bin/env node
/**
 * 0-Token Mechanical Gate: MindMap Capability Graph 100% Coverage Guard.
 *
 * Verifies:
 * 1. Every `handle*` handler in `src/components/MindMapView.tsx` (excluding explicit ephemeral
 *    UI-only helpers) is mapped in `MINDMAP_CAPABILITY_GRAPH.operations[*].binding.uiHandlerRefs`.
 * 2. Every `mcpTool` referenced by `MINDMAP_CAPABILITY_GRAPH` is registered in `MCP_TOOL_DEFINITIONS`.
 * 3. Every `batchOpType` referenced by `MINDMAP_CAPABILITY_GRAPH` is handled in `mindmapCommandExecutor.ts`.
 * 4. Every `requires` edge targets a valid operation ID, with zero duplicate operation IDs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MINDMAP_CAPABILITY_GRAPH } from '../src/components/mindmap/mindmapCapabilityGraph.ts';
import { VALID_BATCH_OP_TYPES } from '../src/components/mindmap/capabilityGraphEngine.ts';
import { MCP_TOOL_DEFINITIONS } from '../mcp-server/tools.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const viewPath = path.join(rootDir, 'src', 'components', 'MindMapView.tsx');
const executorPath = path.join(rootDir, 'src', 'components', 'mindmap', 'mindmapCommandExecutor.ts');

const viewSource = fs.readFileSync(viewPath, 'utf-8');
const executorSource = fs.readFileSync(executorPath, 'utf-8');

// Purely ephemeral UI interaction handlers (clipboard/pointer/hover state with no document/API state)
const EPHEMERAL_UI_ALLOWLIST = new Set([
  'handleSelectNode',
  'handleEditNode',
  'handleClearSelection',
  'handleMarqueeSelect',
  'handleOpenContextMenu',
  'handleCloseContextMenu',
  'handleKeyDown',
  'handleGlobalKeyDown',
  'handleGlobalKeyUp',
  'handleGlobalBlur',
  'handleCopyNodes',
  'handleCutNodes',
  'handlePasteNodes',
  'handleDragOver',
  'handleDragLeave',
  'handleDrop',
]);

const errors = [];

// 1. Check unique op IDs and valid requires edges
const opIds = new Set();
for (const op of MINDMAP_CAPABILITY_GRAPH.operations) {
  if (opIds.has(op.id)) {
    errors.push(`Duplicate capability operation ID: "${op.id}"`);
  }
  opIds.add(op.id);
}
for (const op of MINDMAP_CAPABILITY_GRAPH.operations) {
  for (const reqId of op.requires ?? []) {
    if (!opIds.has(reqId)) {
      errors.push(`Broken requires edge: "${op.id}" -> "${reqId}"`);
    }
  }
}
for (const recipe of MINDMAP_CAPABILITY_GRAPH.recipes) {
  for (const step of recipe.steps) {
    if (!opIds.has(step.opId)) {
      errors.push(`Broken recipe step opId: "${recipe.id}" -> "${step.opId}"`);
    }
  }
}

// 2. Check all mcpTool references exist in MCP_TOOL_DEFINITIONS
const mcpToolNames = new Set(MCP_TOOL_DEFINITIONS.map((t) => t.name));
for (const op of MINDMAP_CAPABILITY_GRAPH.operations) {
  if (!mcpToolNames.has(op.binding.mcpTool)) {
    errors.push(`Capability "${op.id}" binds missing MCP tool "${op.binding.mcpTool}"`);
  }
  if (op.binding.batchOpType) {
    const pattern = new RegExp(`case\\s+['"]${op.binding.batchOpType}['"]\\s*:`);
    if (!pattern.test(executorSource)) {
      errors.push(
        `Capability "${op.id}" binds batchOpType "${op.binding.batchOpType}" missing in mindmapCommandExecutor.ts`,
      );
    }
  }
}

// 2b. Cross-check EVERY VALID_BATCH_OP_TYPES entry against mindmapCommandExecutor.ts case labels
for (const opType of VALID_BATCH_OP_TYPES) {
  const pattern = new RegExp(`case\\s+['"]${opType}['"]\\s*:`);
  if (!pattern.test(executorSource)) {
    errors.push(
      `VALID_BATCH_OP_TYPES contains "${opType}" which has no matching case in mindmapCommandExecutor.ts`,
    );
  }
}

// 3. Extract all top-level `const handleXxx =` in MindMapView.tsx and verify graph coverage
const handlerRegex = /^\s*const\s+(handle[A-Z][A-Za-z0-9_]*)\s*=/gm;
const viewHandlers = new Set();
let match;
while ((match = handlerRegex.exec(viewSource)) !== null) {
  viewHandlers.add(match[1]);
}

const mappedHandlers = new Set();
for (const op of MINDMAP_CAPABILITY_GRAPH.operations) {
  for (const h of op.binding.uiHandlerRefs ?? []) {
    mappedHandlers.add(h);
  }
}

const unmappedHandlers = [];
for (const h of viewHandlers) {
  if (!mappedHandlers.has(h) && !EPHEMERAL_UI_ALLOWLIST.has(h)) {
    unmappedHandlers.push(h);
  }
}
if (unmappedHandlers.length > 0) {
  errors.push(
    `Unmapped MindMapView.tsx handler(s) missing from MINDMAP_CAPABILITY_GRAPH (${unmappedHandlers.length}): ${unmappedHandlers.join(', ')}`,
  );
}

const staleMappedHandlers = [];
for (const h of mappedHandlers) {
  if (!viewHandlers.has(h)) {
    staleMappedHandlers.push(h);
  }
}
if (staleMappedHandlers.length > 0) {
  errors.push(
    `Stale uiHandlerRefs in MINDMAP_CAPABILITY_GRAPH not found in MindMapView.tsx (${staleMappedHandlers.length}): ${staleMappedHandlers.join(', ')}`,
  );
}

if (errors.length > 0) {
  console.error('[check-capability-graph-coverage] FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `[check-capability-graph-coverage] PASS: ${MINDMAP_CAPABILITY_GRAPH.domains.length} domains, ` +
    `${MINDMAP_CAPABILITY_GRAPH.operations.length} operations, ${MCP_TOOL_DEFINITIONS.length} MCP tools, ` +
    `${mappedHandlers.size}/${viewHandlers.size} MindMapView handlers covered (0 unmapped, 0 stale, 0 broken edges).`,
);
