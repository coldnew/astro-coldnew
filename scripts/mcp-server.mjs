#!/usr/bin/env node
// Minimal MCP (Model Context Protocol) server exposing the local notes workspace.
// Transport: stdio (JSON-RPC 2.0). Configure via env:
//   NOTES_BASE_URL  (default http://127.0.0.1:4321)
//   NOTES_WORKSPACE (optional workspace id filter)
import readline from 'node:readline';

const BASE = process.env.NOTES_BASE_URL || 'http://127.0.0.1:4321';
const WORKSPACE = process.env.NOTES_WORKSPACE || '';

async function api(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok)
    throw new Error(json?.error || `${res.status} ${res.statusText}`);
  return json;
}

function send(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

const TOOLS = [
  {
    name: 'list_pages',
    description: 'List pages in the notes workspace.',
    inputSchema: {
      type: 'object',
      properties: { workspace: { type: 'string' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_page',
    description: 'Read a page by path.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'save_page',
    description: 'Save or create a page.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        markdown: { type: 'string' },
        title: { type: 'string' },
        workspace: { type: 'string' },
      },
      required: ['markdown'],
      additionalProperties: false,
    },
  },
  {
    name: 'run_sandbox',
    description: 'Run code in the local sandbox (JS/TS/Python/C/C++/Rust).',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        code: { type: 'string' },
        stdin: { type: 'string' },
        wasm: { type: 'boolean' },
      },
      required: ['lang', 'code'],
      additionalProperties: false,
    },
  },
];

async function callTool(name, args) {
  switch (name) {
    case 'list_pages': {
      const ws = args?.workspace || WORKSPACE;
      const q = ws ? `?workspace=${encodeURIComponent(ws)}` : '';
      const data = await api(`/api/workspace/pages${q}`);
      return [{ type: 'text', text: JSON.stringify(data, null, 2) }];
    }
    case 'get_page': {
      const data = await api(
        `/api/cms/post?path=${encodeURIComponent(args.path)}`
      );
      return [{ type: 'text', text: JSON.stringify(data, null, 2) }];
    }
    case 'save_page': {
      if (args.path) {
        const current = await api(
          `/api/cms/post?path=${encodeURIComponent(args.path)}`
        );
        const payload = {
          path: args.path,
          revision: current.post?.revision,
          frontmatter: {
            title: args.title || current.post?.frontmatter?.title || 'Untitled',
          },
          markdown: args.markdown,
        };
        const data = await api('/api/cms/post', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return [{ type: 'text', text: JSON.stringify(data, null, 2) }];
      }
      const data = await api('/api/workspace/page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          frontmatter: {
            title: args.title || 'Untitled',
            workspaceId: args.workspace || WORKSPACE || undefined,
          },
          markdown: args.markdown,
        }),
      });
      return [{ type: 'text', text: JSON.stringify(data, null, 2) }];
    }
    case 'run_sandbox': {
      const lang = args.lang;
      const wasmLangs = ['c', 'cpp', 'rust'];
      const endpoint =
        args.wasm && wasmLangs.includes(String(lang).toLowerCase())
          ? '/api/workspace/leetcode/wasm'
          : '/api/workspace/leetcode/sandbox';
      const data = await api(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          code: args.code,
          stdin: args.stdin || '',
        }),
      });
      return [{ type: 'text', text: JSON.stringify(data, null, 2) }];
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = req;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'coldnew-notes', version: '0.1.0' },
      },
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    try {
      const content = await callTool(params.name, params.arguments || {});
      send({ jsonrpc: '2.0', id, result: { content, isError: false } });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: String(err?.message || err) }],
          isError: true,
        },
      });
    }
    return;
  }
  if (method === 'resources/list') {
    try {
      const data = await api(
        `/api/workspace/pages${WORKSPACE ? `?workspace=${encodeURIComponent(WORKSPACE)}` : ''}`
      );
      const resources = (data.posts || []).map((p) => ({
        uri: `notes://page/${p.path}`,
        name: p.title || p.id,
        mimeType: 'text/markdown',
      }));
      send({ jsonrpc: '2.0', id, result: { resources } });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: String(err?.message || err) },
      });
    }
    return;
  }
  if (method === 'resources/read') {
    try {
      const uri = params.uri || '';
      const m = uri.match(/^notes:\/\/page\/(.+)$/);
      if (!m) throw new Error('Unknown resource URI');
      const data = await api(`/api/cms/post?path=${encodeURIComponent(m[1])}`);
      send({
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            { uri, mimeType: 'text/markdown', text: data.post?.markdown || '' },
          ],
        },
      });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: String(err?.message || err) },
      });
    }
    return;
  }
  send({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
});
