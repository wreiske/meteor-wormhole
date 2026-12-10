import { Meteor } from 'meteor/meteor';
import { Tinytest } from 'meteor/tinytest';
import {
  sanitizeToolName,
  jsonSchemaToZod,
  genericInputSchema,
  McpBridge,
} from '../lib/mcp-bridge';
import { MethodRegistry } from '../lib/registry';

// --- sanitizeToolName tests ---

Tinytest.add('McpBridge - sanitizeToolName: dots become underscores', function (test) {
  test.equal(sanitizeToolName('todos.add'), 'todos_add');
  test.equal(sanitizeToolName('a.b.c.d'), 'a_b_c_d');
});

Tinytest.add('McpBridge - sanitizeToolName: hyphens are preserved', function (test) {
  test.equal(sanitizeToolName('my-method'), 'my-method');
});

Tinytest.add('McpBridge - sanitizeToolName: alphanumeric preserved', function (test) {
  test.equal(sanitizeToolName('method123'), 'method123');
});

Tinytest.add('McpBridge - sanitizeToolName: special chars become underscores', function (test) {
  test.equal(sanitizeToolName('method:name'), 'method_name');
  test.equal(sanitizeToolName('method/name'), 'method_name');
  test.equal(sanitizeToolName('method name'), 'method_name');
});

Tinytest.add('McpBridge - sanitizeToolName: empty string', function (test) {
  test.equal(sanitizeToolName(''), '');
});

// --- jsonSchemaToZod tests ---

Tinytest.add('McpBridge - jsonSchemaToZod: null schema returns generic', function (test) {
  const schema = jsonSchemaToZod(null);
  // Should be a zod object with 'args' field
  test.isTrue(schema !== null);
  test.equal(typeof schema.parse, 'function');

  // Should accept { args: [] }
  const result = schema.parse({ args: [1, 2, 3] });
  test.equal(result.args.length, 3);
});

Tinytest.add('McpBridge - jsonSchemaToZod: empty object returns generic', function (test) {
  const schema = jsonSchemaToZod({});
  test.equal(typeof schema.parse, 'function');

  const result = schema.parse({ args: [] });
  test.isTrue(Array.isArray(result.args));
});

Tinytest.add('McpBridge - jsonSchemaToZod: simple object schema', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      name: { type: 'string', description: 'User name' },
      age: { type: 'number' },
    },
    required: ['name'],
  });

  // Should accept valid input
  const result = schema.parse({ name: 'Alice', age: 30 });
  test.equal(result.name, 'Alice');
  test.equal(result.age, 30);
});

Tinytest.add('McpBridge - jsonSchemaToZod: optional fields', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      title: { type: 'string' },
      done: { type: 'boolean' },
    },
    required: ['title'],
  });

  // Should accept input without optional 'done'
  const result = schema.parse({ title: 'Test' });
  test.equal(result.title, 'Test');
  test.equal(result.done, undefined);
});

Tinytest.add('McpBridge - jsonSchemaToZod: integer type', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      count: { type: 'integer' },
    },
    required: ['count'],
  });

  const result = schema.parse({ count: 5 });
  test.equal(result.count, 5);
});

Tinytest.add('McpBridge - jsonSchemaToZod: boolean type', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      active: { type: 'boolean' },
    },
    required: ['active'],
  });

  const result = schema.parse({ active: true });
  test.equal(result.active, true);
});

Tinytest.add('McpBridge - jsonSchemaToZod: array type', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      tags: { type: 'array', items: { type: 'string' } },
    },
    required: ['tags'],
  });

  const result = schema.parse({ tags: ['a', 'b'] });
  test.equal(result.tags.length, 2);
});

// --- genericInputSchema tests ---

Tinytest.add('McpBridge - genericInputSchema: accepts args array', function (test) {
  const schema = genericInputSchema();
  const result = schema.parse({ args: [1, 'hello', true] });
  test.equal(result.args.length, 3);
});

Tinytest.add('McpBridge - genericInputSchema: args is optional', function (test) {
  const schema = genericInputSchema();
  const result = schema.parse({});
  test.equal(result.args, undefined);
});

Tinytest.add('McpBridge - genericInputSchema: args can be empty', function (test) {
  const schema = genericInputSchema();
  const result = schema.parse({ args: [] });
  test.equal(result.args.length, 0);
});

// --- jsonSchemaToZod edge cases ---

Tinytest.add('McpBridge - jsonSchemaToZod: undefined schema returns generic', function (test) {
  const schema = jsonSchemaToZod(undefined);
  test.equal(typeof schema.parse, 'function');
  const result = schema.parse({ args: ['test'] });
  test.equal(result.args.length, 1);
});

Tinytest.add(
  'McpBridge - jsonSchemaToZod: schema with no properties returns generic',
  function (test) {
    const schema = jsonSchemaToZod({ type: 'object' });
    // type: object but no properties → falls through to generic
    test.equal(typeof schema.parse, 'function');
    const result = schema.parse({ args: [] });
    test.isTrue(Array.isArray(result.args));
  },
);

Tinytest.add('McpBridge - jsonSchemaToZod: non-object type returns generic', function (test) {
  const schema = jsonSchemaToZod({ type: 'string' });
  test.equal(typeof schema.parse, 'function');
  const result = schema.parse({ args: [] });
  test.isTrue(Array.isArray(result.args));
});

Tinytest.add('McpBridge - jsonSchemaToZod: unknown property type uses z.any()', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      data: { type: 'customType' },
    },
    required: ['data'],
  });

  // z.any() should accept anything
  const result = schema.parse({ data: { complex: true } });
  test.equal(result.data.complex, true);
});

Tinytest.add('McpBridge - jsonSchemaToZod: nested object property', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      address: {
        type: 'object',
        properties: {
          street: { type: 'string' },
          city: { type: 'string' },
        },
        required: ['street'],
      },
    },
    required: ['address'],
  });

  const result = schema.parse({ address: { street: '123 Main St', city: 'Springfield' } });
  test.equal(result.address.street, '123 Main St');
  test.equal(result.address.city, 'Springfield');
});

Tinytest.add('McpBridge - jsonSchemaToZod: array without items uses z.any()', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      items: { type: 'array' },
    },
    required: ['items'],
  });

  const result = schema.parse({ items: [1, 'two', true] });
  test.equal(result.items.length, 3);
});

Tinytest.add('McpBridge - jsonSchemaToZod: all required fields must be present', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      a: { type: 'string' },
      b: { type: 'string' },
    },
    required: ['a', 'b'],
  });

  // Missing 'b' should fail
  let threw = false;
  try {
    schema.parse({ a: 'hello' });
  } catch (_e) {
    threw = true;
  }
  test.isTrue(threw, 'Should throw when required field is missing');
});

Tinytest.add('McpBridge - jsonSchemaToZod: description is preserved on fields', function (test) {
  const schema = jsonSchemaToZod({
    type: 'object',
    properties: {
      name: { type: 'string', description: 'The user name' },
    },
    required: ['name'],
  });

  // Schema should parse correctly (description is metadata, doesn't affect parsing)
  const result = schema.parse({ name: 'test' });
  test.equal(result.name, 'test');
});

Tinytest.add(
  'McpBridge - jsonSchemaToZod: empty required array makes all optional',
  function (test) {
    const schema = jsonSchemaToZod({
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'number' },
      },
      required: [],
    });

    // All fields optional, empty object should work
    const result = schema.parse({});
    test.equal(result.name, undefined);
    test.equal(result.age, undefined);
  },
);

// --- sanitizeToolName additional edge cases ---

Tinytest.add('McpBridge - sanitizeToolName: underscores preserved', function (test) {
  test.equal(sanitizeToolName('my_method'), 'my_method');
});

Tinytest.add('McpBridge - sanitizeToolName: multiple consecutive special chars', function (test) {
  test.equal(sanitizeToolName('a..b::c'), 'a__b__c');
});

// --- McpBridge constructor and lifecycle ---

Tinytest.add('McpBridge - constructor initializes with registry and options', function (test) {
  const registry = new MethodRegistry();
  const bridge = new McpBridge(registry, { path: '/mcp', name: 'test', version: '1.0.0' });
  test.equal(bridge.activeSessions, 0);
});

Tinytest.add('McpBridge - stop clears all sessions', function (test) {
  const registry = new MethodRegistry();
  const bridge = new McpBridge(registry, { path: '/test-mcp', name: 'test', version: '1.0.0' });
  // stop on a fresh bridge should not throw
  bridge.stop();
  test.equal(bridge.activeSessions, 0);
});

/** Minimal stand-in for McpServer that records registered tools. */
function fakeMcpServer() {
  const tools = new Map();
  return {
    tools,
    registerTool(name, _meta, handler) {
      tools.set(name, handler);
    },
  };
}

Tinytest.add(
  'McpBridge - anonymous sessions behind an apiKey see only public tools',
  function (test) {
    const registry = new MethodRegistry();
    registry.register('login.withCode', { auth: 'none' });
    registry.register('users.me', { auth: 'required' });
    registry.register('feed.list', { auth: 'optional' });
    const bridge = new McpBridge(registry, { apiKey: 'k', name: 't', version: '1' });

    test.isTrue(bridge._hasPublicTools());
    const everything = fakeMcpServer();
    bridge._registerToolsOnServer(everything);
    test.equal([...everything.tools.keys()].sort(), ['feed_list', 'login_withCode', 'users_me']);

    const publicOnly = fakeMcpServer();
    bridge._registerToolsOnServer(publicOnly, { publicOnly: true });
    test.equal([...publicOnly.tools.keys()], ['login_withCode']);

    registry.unregister('login.withCode');
    test.isFalse(bridge._hasPublicTools());
  },
);

Tinytest.addAsync(
  'McpBridge - tool calls use the current registry entry, not the one captured at session start',
  async function (test) {
    const registry = new MethodRegistry();
    registry.register('mcpLive.thing', { auth: 'optional' });
    const bridge = new McpBridge(registry, { apiKey: null, name: 't', version: '1' });
    const server = fakeMcpServer();
    bridge._registerToolsOnServer(server);
    const handler = server.tools.get('mcpLive_thing');

    // Tightened after the session registered its tools: anonymous callers are now rejected
    registry.register('mcpLive.thing', { auth: 'required' });
    const denied = await handler({ args: [] });
    test.isTrue(denied.isError);
    test.matches(denied.content[0].text, /unauthorized/);

    // Unexposed entirely: the stale tool reports not-found instead of invoking
    registry.unregister('mcpLive.thing');
    const gone = await handler({ args: [] });
    test.isTrue(gone.isError);
    test.matches(gone.content[0].text, /not-found/);
  },
);

Meteor.methods({
  'mcpZod.positional'(status, dueAt) {
    return { status, dueAtIsDate: dueAt instanceof Date };
  },
});

Tinytest.addAsync(
  'McpBridge - a Zod inputSchema reaches the SDK as-is and toArgs maps params',
  async function (test) {
    const { z } = Npm.require('zod');
    const registry = new MethodRegistry();
    const schema = z.object({
      status: z.enum(['open', 'done']),
      dueAt: z.iso.datetime().transform((value) => new Date(value)),
    });
    registry.register('mcpZod.positional', {
      inputSchema: schema,
      toArgs: ({ status, dueAt }) => [status, dueAt],
      annotations: { readOnlyHint: true },
    });
    const bridge = new McpBridge(registry, { apiKey: null, name: 't', version: '1' });
    const registered = {};
    bridge._registerToolsOnServer({
      registerTool(name, meta, handler) {
        registered[name] = { meta, handler };
      },
    });

    const { meta, handler } = registered.mcpZod_positional;
    test.equal(meta.inputSchema, schema);
    test.equal(meta.annotations, { readOnlyHint: true });

    // The SDK hands the handler parsed params, transforms applied
    const result = await handler(schema.parse({ status: 'done', dueAt: '2026-01-01T00:00:00Z' }));
    test.isFalse(result.isError);
    test.equal(JSON.parse(result.content[0].text), { status: 'done', dueAtIsDate: true });
  },
);

Tinytest.addAsync('McpBridge - an unknown session id gets 404', async function (test) {
  const registry = new MethodRegistry();
  const bridge = new McpBridge(registry, { path: '/test-mcp-404', name: 't', version: '1' });
  bridge.start();
  try {
    const base = Meteor.absoluteUrl().replace(/\/$/, '');
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'mcp-session-id': 'expired',
    };
    const post = await fetch(`${base}/test-mcp-404`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    test.equal(post.status, 404);
    const get = await fetch(`${base}/test-mcp-404`, { headers });
    test.equal(get.status, 404);
  } finally {
    bridge.stop();
  }
});

Tinytest.add('McpBridge - re-registering a server follows registry changes', function (test) {
  const registry = new MethodRegistry();
  registry.register('mcpSync.kept');
  registry.register('mcpSync.dropped');
  const bridge = new McpBridge(registry, { apiKey: null, name: 't', version: '1' });
  const live = new Map();
  const server = {
    registerTool(name, meta) {
      live.set(name, meta);
      return { remove: () => live.delete(name) };
    },
  };
  bridge._registerToolsOnServer(server);
  const kept = live.get('mcpSync_kept');

  registry.unregister('mcpSync.dropped');
  registry.register('mcpSync.added');
  bridge._registerToolsOnServer(server);
  test.equal([...live.keys()].sort(), ['mcpSync_added', 'mcpSync_kept']);
  test.isTrue(live.get('mcpSync_kept') === kept, 'unchanged tools are not re-registered');

  registry.register('mcpSync.kept', { description: 'Updated' });
  bridge._registerToolsOnServer(server);
  test.equal(live.get('mcpSync_kept').description, 'Updated');
});

Tinytest.addAsync(
  'McpBridge - open sessions see exposed tools; malformed JSON gets a parse error',
  async function (test) {
    const registry = new MethodRegistry();
    // The SDK answers tools/list only once a server has a tool
    registry.register('mcpSync.early');
    const bridge = new McpBridge(registry, { path: '/test-mcp-sync', name: 't', version: '1' });
    bridge.start();
    const url = `${Meteor.absoluteUrl().replace(/\/$/, '')}/test-mcp-sync`;
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    let id = 0;
    const rpc = async (method, params, session) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: session ? { ...headers, 'mcp-session-id': session } : headers,
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      });
      const text = await res.text();
      const data = text.startsWith('event:')
        ? text
            .split('\n')
            .find((line) => line.startsWith('data: '))
            .slice(6)
        : text;
      return { session: res.headers.get('mcp-session-id'), body: JSON.parse(data) };
    };
    try {
      const { session } = await rpc('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      });
      const names = async () =>
        (await rpc('tools/list', {}, session)).body.result.tools.map((tool) => tool.name).sort();
      test.equal(await names(), ['mcpSync_early']);

      registry.register('mcpSync.late');
      registry.unregister('mcpSync.early');
      test.equal(await names(), ['mcpSync_late']);

      const malformed = await fetch(url, { method: 'POST', headers, body: '{' });
      test.equal(malformed.status, 400);
      test.equal((await malformed.json()).error.code, -32700);
    } finally {
      bridge.stop();
    }
  },
);
