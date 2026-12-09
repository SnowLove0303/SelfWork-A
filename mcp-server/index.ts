#!/usr/bin/env node
/**
 * SelfWork MindMap MCP Server (Zero-Dependency Node 24 TypeScript).
 *
 * Transports:
 * 1. Default (`--stdio`): Standard MCP JSON-RPC 2.0 over newline-delimited stdin/stdout
 *    (compatible with Antigravity, Claude Code, Codex CLI, Cursor, and MCP Inspector).
 *    All diagnostics write strictly to stderr so stdout remains pure JSON-RPC frames.
 * 2. Optional (`--http [--port 17322]`): Local HTTP MCP endpoint (`POST /mcp`) plus
 *    semantic Local REST API routes (`/api/v1/graph/*`, `/api/v1/catalogs`, `/api/v1/mindmaps/*`)
 *    bound strictly to `127.0.0.1`.
 */

import crypto from 'node:crypto';
import http from 'node:http';
import readline from 'node:readline';
import { MindMapMcpToolExecutor } from './tools.ts';

const MAX_HTTP_BODY_BYTES = 16 * 1024 * 1024;

const SERVER_INFO = {
  name: 'selfwork-mindmap',
  version: '1.0.0',
};

const PROTOCOL_VERSION = '2024-11-05';

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function makeRpcResult(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function makeRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

async function handleJsonRpcMessage(
  executor: MindMapMcpToolExecutor,
  req: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;
  const method = req.method ?? '';

  // JSON-RPC notifications (no id) require no response
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  try {
    if (method === 'initialize') {
      return makeRpcResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions:
          'SelfWork MindMap Deep Editing MCP Server. Start with `mindmap_graph_overview` or `mindmap_graph_discover` to discover exact capabilities, then `mindmap_list_documents` / `mindmap_get_outline` before mutating with `mindmap_batch_mutate`.',
      });
    }

    if (method === 'ping') {
      return makeRpcResult(id, {});
    }

    if (method === 'tools/list') {
      return makeRpcResult(id, {
        tools: executor.getToolDefinitions(),
      });
    }

    if (method === 'tools/call') {
      const params = req.params ?? {};
      const toolName = String(params.name ?? '');
      const toolArgs =
        params.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};
      const exec = await executor.executeTool(toolName, toolArgs);
      return makeRpcResult(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify(exec.data, null, 2),
          },
        ],
        isError: Boolean(exec.isError),
      });
    }

    if (method === 'resources/list') {
      return makeRpcResult(id, {
        resources: executor.getResourceDefinitions(),
      });
    }

    if (method === 'resources/read') {
      const uri = String(req.params?.uri ?? '');
      const resource = await executor.readResource(uri);
      return makeRpcResult(id, {
        contents: [
          {
            uri,
            mimeType: resource.mimeType,
            text: resource.text,
          },
        ],
      });
    }

    if (method === 'prompts/list') {
      return makeRpcResult(id, {
        prompts: executor.getPromptDefinitions(),
      });
    }

    if (method === 'prompts/get') {
      const name = String(req.params?.name ?? '');
      const promptArgs =
        req.params?.arguments && typeof req.params.arguments === 'object'
          ? (req.params.arguments as Record<string, string>)
          : {};
      const prompt = executor.getPrompt(name, promptArgs);
      return makeRpcResult(id, prompt);
    }

    if (req.id === undefined) return null;
    return makeRpcError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    return makeRpcError(
      id,
      -32603,
      err instanceof Error ? err.message : String(err),
    );
  }
}

function startStdioServer(executor: MindMapMcpToolExecutor): void {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      process.stdout.write(`${JSON.stringify(makeRpcError(null, -32700, 'Parse error'))}\n`);
      return;
    }
    const response = await handleJsonRpcMessage(executor, parsed);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });

  process.stderr.write(`[selfwork-mindmap-mcp] stdio server ready (v${SERVER_INFO.version})\n`);
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_HTTP_BODY_BYTES) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf-8').trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text) as Record<string, unknown>);
      } catch {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function constantTimeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isLoopbackHostHeader(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return false;
  const normalized = hostHeader.trim().toLowerCase();
  return (
    normalized === `127.0.0.1:${port}` ||
    normalized === `localhost:${port}` ||
    normalized === '127.0.0.1' ||
    normalized === 'localhost'
  );
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf-8'),
  });
  res.end(body);
}

function startHttpServer(executor: MindMapMcpToolExecutor, port: number): void {
  const httpToken =
    process.env.SELFWORK_MCP_HTTP_TOKEN?.trim() || crypto.randomBytes(32).toString('hex');
  const expectedAuth = `Bearer ${httpToken}`;

  const server = http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const pathname = urlObj.pathname;

    // DNS rebinding & browser CSRF guard
    if (!isLoopbackHostHeader(req.headers.host, port)) {
      return sendJson(res, 403, { error: 'FORBIDDEN_HOST' });
    }
    if (req.headers.origin) {
      return sendJson(res, 403, { error: 'CROSS_ORIGIN_FORBIDDEN' });
    }

    try {
      if (method === 'GET' && pathname === '/health') {
        return sendJson(res, 200, { ok: true, server: SERVER_INFO });
      }

      const auth = String(req.headers.authorization || '');
      if (!constantTimeCompare(auth, expectedAuth)) {
        return sendJson(res, 401, { error: 'UNAUTHORIZED' });
      }

      if (method === 'POST' && pathname === '/mcp') {
        const body = (await readJsonBody(req)) as JsonRpcRequest;
        const rpcResp = await handleJsonRpcMessage(executor, body);
        return sendJson(res, 200, rpcResp ?? { ok: true });
      }

      // Semantic REST endpoints mapping cleanly to the exact same MCP tool executor
      if (method === 'GET' && pathname === '/api/v1/graph/overview') {
        const r = await executor.executeTool('mindmap_graph_overview');
        return sendJson(res, r.isError ? 400 : 200, r.data);
      }
      if (method === 'POST' && pathname === '/api/v1/graph/discover') {
        const body = await readJsonBody(req);
        const r = await executor.executeTool('mindmap_graph_discover', body);
        return sendJson(res, r.isError ? 400 : 200, r.data);
      }
      if (method === 'GET' && pathname.startsWith('/api/v1/graph/ops/')) {
        const id = decodeURIComponent(pathname.slice('/api/v1/graph/ops/'.length));
        const r = await executor.executeTool('mindmap_graph_explain', { id });
        return sendJson(res, r.isError ? 404 : 200, r.data);
      }
      if (method === 'GET' && pathname === '/api/v1/catalogs') {
        const sec = urlObj.searchParams.get('sections');
        const r = await executor.executeTool('mindmap_list_catalogs', {
          sections: sec ? sec.split(',').filter(Boolean) : undefined,
        });
        return sendJson(res, r.isError ? 400 : 200, r.data);
      }
      if (method === 'GET' && pathname === '/api/v1/mindmaps') {
        const r = await executor.executeTool('mindmap_list_documents', {
          includeDeleted: urlObj.searchParams.get('includeDeleted') === 'true',
        });
        return sendJson(res, r.isError ? 400 : 200, r.data);
      }
      if (method === 'POST' && pathname === '/api/v1/tools/call') {
        const body = await readJsonBody(req);
        const r = await executor.executeTool(
          String(body.tool ?? ''),
          (body.arguments as Record<string, unknown>) ?? {},
        );
        return sendJson(res, r.isError ? 400 : 200, r.data);
      }

      return sendJson(res, 404, { error: `Route not found: ${method} ${pathname}` });
    } catch (err) {
      return sendJson(res, 500, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  server.listen(port, '127.0.0.1', () => {
    process.stderr.write(
      `[selfwork-mindmap-mcp] HTTP MCP + REST API listening on http://127.0.0.1:${port} (Bearer auth enabled; token=${httpToken})\n`,
    );
  });
}

const args = process.argv.slice(2);
const executor = new MindMapMcpToolExecutor();
if (args.includes('--http')) {
  const portIdx = args.indexOf('--port');
  const port = portIdx >= 0 && args[portIdx + 1] ? Number.parseInt(args[portIdx + 1], 10) : 17322;
  startHttpServer(executor, Number.isFinite(port) ? port : 17322);
} else {
  startStdioServer(executor);
}
