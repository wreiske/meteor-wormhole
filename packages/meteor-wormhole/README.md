# meteor-wormhole

> A cosmic bridge connecting Meteor methods to AI agents through MCP

[![Meteor Package](https://img.shields.io/badge/meteor-wreiske%3Ameteor--wormhole-blue)](https://atmospherejs.com/wreiske/meteor-wormhole)

**meteor-wormhole** is a server-only Meteor 3 package that exposes your `Meteor.methods` as [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) tools so AI agents (Claude, GPT, Copilot, etc.) can discover and invoke them. It also optionally exposes them as REST endpoints with an auto-generated OpenAPI 3.1 spec and Swagger UI.

## Features

- **All-In Mode** — Automatically expose every Meteor method as an MCP tool
- **Opt-In Mode** — Selectively expose methods with rich metadata and schemas
- **Streamable HTTP Transport** — MCP server embedded in your Meteor app via `WebApp`
- **REST API** — Optional REST endpoints for every exposed method (`POST /api/<method>`)
- **OpenAPI 3.1 Spec** — Auto-generated from your method registry
- **Swagger UI** — Built-in API docs browser at `/api/docs`
- **API Key Authentication** — Optional bearer token auth for MCP and REST endpoints
- **Session Authentication** — Call methods as a signed-in user with a Meteor login token (`this.userId` just works)
- **Input & Output Schemas** — Define JSON Schema for method parameters and return values
- **Smart Defaults** — Auto-excludes internal Meteor, DDP, and Accounts methods
- **Plugin Host** — Register custom transports and HTTP endpoints with `Wormhole.use()`, no forking required
- **App Context** — Pass app-provided dependencies (auth resolvers, audit loggers, storage paths) through to plugins
- **Multiple Bridges** — Run independent instances side by side (e.g. an API-key bridge and a session-auth app API) with `Wormhole.create()`

## Requirements

- Meteor 3.4+
- Server-only (this package does not run on the client)

## Install

```bash
meteor add wreiske:meteor-wormhole
```

## Quick Start

```js
import { Wormhole } from 'meteor/wreiske:meteor-wormhole';

// Expose all Meteor methods as MCP tools (default mode)
Wormhole.init();
```

That's it. Every method defined via `Meteor.methods()` is now available to MCP clients at `http://localhost:3000/mcp`.

## Configuration

### `Wormhole.init(options)`

Initialize the MCP bridge and optionally the REST API. Must be called once at server startup.

```js
Wormhole.init({
  mode: 'all',
  path: '/mcp',
  name: 'my-app',
  version: '1.0.0',
  apiKey: 'my-secret-key',
  exclude: [/^admin\./, 'internalMethod'],
  rest: {
    enabled: true,
    path: '/api',
    docs: true,
  },
});
```

#### Options

| Option           | Type                   | Default             | Description                                                                                                                              |
| ---------------- | ---------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`           | `'all' \| 'opt-in'`    | `'all'`             | `'all'` auto-registers all methods. `'opt-in'` requires explicit `Wormhole.expose()` calls.                                              |
| `path`           | `string`               | `'/mcp'`            | HTTP path where the MCP server listens.                                                                                                  |
| `name`           | `string`               | `'meteor-wormhole'` | Display name for the MCP server.                                                                                                         |
| `version`        | `string`               | `'1.0.0'`           | Semantic version of the MCP server.                                                                                                      |
| `apiKey`         | `string \| null`       | `null`              | Bearer token for authentication. If set, all requests must include `Authorization: Bearer <apiKey>`.                                     |
| `exclude`        | `(string \| RegExp)[]` | `[]`                | Method name patterns to exclude in `'all'` mode. Supports exact strings and RegExp.                                                      |
| `rest`           | `object \| boolean`    | `false`             | REST API configuration (see below). Pass `true` to enable with defaults.                                                                 |
| `auth`           | `boolean \| object`    | `false`             | Session auth for signed-in users: `true` (accounts-base login tokens) or `{ resolveUser(req) }` (see [Authentication](#authentication)). |
| `mcp`            | `object \| boolean`    | `{ enabled: true }` | MCP transport. `{ enabled: false }` mounts no MCP server (REST-only).                                                                    |
| `onBeforeInvoke` | `function`             | `null`              | `async ({ req, methodName, userId, auth })` called before every invocation; throw a `Meteor.Error` to reject.                            |
| `context`        | `object`               | `{}`                | App-provided context object passed to every plugin's `start(api)` (see [Plugins](#plugins)).                                             |

#### REST Options (`options.rest`)

| Option    | Type             | Default                  | Description                         |
| --------- | ---------------- | ------------------------ | ----------------------------------- |
| `enabled` | `boolean`        | `false`                  | Enable the REST API (opt-in).       |
| `path`    | `string`         | `'/api'`                 | Base path for REST endpoints.       |
| `docs`    | `boolean`        | `true`                   | Serve Swagger UI at `<path>/docs`.  |
| `apiKey`  | `string \| null` | _(inherits from parent)_ | Override the API key for REST only. |

#### Default Exclusions (All Mode)

In `'all'` mode, the following methods are always excluded automatically:

- Methods starting with `/` (DDP internal)
- Methods starting with `_` (private convention)
- Accounts methods: `login`, `logout`, `getNewToken`, `removeOtherTokens`, `configureLoginService`, `changePassword`, `forgotPassword`, `resetPassword`, `verifyEmail`, `createUser`, `ATRemoveToken`, `ATCreateUserServer`

Use the `exclude` option to add your own patterns on top of these defaults.

## Exposing Methods

### `Wormhole.expose(methodName, options)`

Explicitly register a Meteor method as an MCP tool. Required in `'opt-in'` mode, but also works in `'all'` mode to enrich auto-registered methods with descriptions and schemas.

```js
Wormhole.expose('todos.add', {
  description: 'Add a new todo item to the list',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'The todo title' },
      priority: {
        type: 'number',
        description: 'Priority level (1=low, 5=high)',
      },
    },
    required: ['title'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      _id: { type: 'string' },
      title: { type: 'string' },
      done: { type: 'boolean' },
    },
  },
});
```

#### Parameters

| Parameter              | Type       | Description                                                                                       |
| ---------------------- | ---------- | ------------------------------------------------------------------------------------------------- |
| `methodName`           | `string`   | The exact Meteor method name (e.g., `'todos.add'`).                                               |
| `options.description`  | `string`   | Human-readable description. Used in MCP tool listings and OpenAPI spec.                           |
| `options.inputSchema`  | `object`   | JSON Schema or Zod schema defining expected input parameters.                                     |
| `options.toArgs`       | `function` | `(params) => unknown[]`: maps the validated params to the method's positional arguments.          |
| `options.annotations`  | `object`   | MCP tool annotations, e.g. `{ readOnlyHint: true }`.                                              |
| `options.outputSchema` | `object`   | JSON Schema for the return value. Used in OpenAPI spec. REST wraps this in `{ result: <value> }`. |

#### Zod schemas and positional methods

The built-in JSON Schema conversion covers flat types only: enums, nullable fields, defaults and open objects are lost. Pass a Zod schema instead and MCP and REST callers are validated with it as written, transforms included; the OpenAPI spec and tool listing use its derived JSON Schema. `toArgs` lets an existing positional method take named parameters:

```js
import { z } from 'zod';

Wormhole.expose('todos.setStatus', {
  description: 'Set the status of a todo',
  inputSchema: z.object({
    todoId: z.string(),
    status: z.enum(['open', 'done']),
    dueAt: z.iso
      .datetime()
      .transform((value) => new Date(value))
      .nullable(),
  }),
  // Meteor.methods({ 'todos.setStatus'(todoId, status, dueAt) { ... } })
  toArgs: ({ todoId, status, dueAt }) => [todoId, status, dueAt],
  annotations: { readOnlyHint: false },
});
```

### `Wormhole.unexpose(methodName)`

Remove a method from MCP/REST exposure.

```js
Wormhole.unexpose('todos.add'); // returns true if it was registered
```

### Tool Name Mapping

Method names are sanitized for MCP and REST: special characters (`.`, `-`, `/`) are replaced with underscores.

| Meteor Method          | MCP Tool / REST Route  |
| ---------------------- | ---------------------- |
| `todos.add`            | `todos_add`            |
| `user-service.getUser` | `user_service_getUser` |

## MCP Transport

The MCP server uses **Streamable HTTP** transport, mounted at the configured `path` (default `/mcp`).

### Connecting an MCP Client

Configure your MCP client (Claude Desktop, VS Code, etc.) to connect:

```json
{
  "mcpServers": {
    "my-meteor-app": {
      "type": "streamablehttp",
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

With API key authentication:

```json
{
  "mcpServers": {
    "my-meteor-app": {
      "type": "streamablehttp",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer my-secret-key"
      }
    }
  }
}
```

### How It Works

- **POST** `/mcp` — Send JSON-RPC 2.0 requests. First request creates a session; subsequent requests include the `mcp-session-id` header.
- **GET** `/mcp` — Long-poll/stream events for an existing session.
- **DELETE** `/mcp` — Close a session.

### Tool Invocation

When an MCP client calls a tool:

- **With `toArgs`**: Its result is spread as positional arguments.
- **With `inputSchema`**: The entire params object is passed as a single argument to the Meteor method.
- **Without `inputSchema`**: The `args` array is spread as positional arguments.

A request with an unknown or expired `mcp-session-id` gets `404`, so clients start a new session (for example after a server restart).

Errors from Meteor methods are returned as MCP error content:

```json
{
  "content": [{ "type": "text", "text": "not-found: Todo not found" }],
  "isError": true
}
```

## REST API

Enable the REST API to call exposed methods via standard HTTP.

```js
Wormhole.init({
  mode: 'all',
  rest: { enabled: true },
});
```

### Endpoints

| Method | Path                | Description        | Auth Required         |
| ------ | ------------------- | ------------------ | --------------------- |
| `POST` | `/api/<tool_name>`  | Invoke a method    | Yes (if `apiKey` set) |
| `GET`  | `/api/`             | List all endpoints | Yes (if `apiKey` set) |
| `GET`  | `/api/openapi.json` | OpenAPI 3.1 spec   | No                    |
| `GET`  | `/api/docs`         | Swagger UI         | No                    |

### Calling a Method

```bash
curl -X POST http://localhost:3000/api/todos_add \
  -H 'Content-Type: application/json' \
  -d '{"title": "Buy milk", "priority": 3}'
```

**Success response:**

```json
{
  "result": { "_id": "abc123", "title": "Buy milk", "done": false }
}
```

**Error response:**

```json
{
  "error": "not-found",
  "reason": "Todo not found",
  "message": "Todo not found [not-found]"
}
```

### Request Limits

- **Max body size**: 1 MB
- **Content-Type**: Must be `application/json`

## Plugins

The built-in MCP and REST bridges cover most cases, but some apps need their own
transport (e.g. a custom Fastify server) or a bespoke HTTP endpoint (e.g. a file
ingest route) — and they often need app-specific dependencies inside those
endpoints, like "who is the current user", an audit logger, or a storage path.

The plugin host lets you add those **without forking the package**. Register a
plugin with `Wormhole.use()` and it receives a small, stable API plus any
app-provided `context`.

### `Wormhole.use(plugin)`

Register a plugin. May be called **before or after** `Wormhole.init()` — plugins
registered after init start immediately.

```js
import { Wormhole } from 'meteor/wreiske:meteor-wormhole';

const myTransport = {
  name: 'my-transport', // unique; duplicate names throw
  start(api) {
    // Mount a connect-style handler on Meteor's web server.
    api.mount('/my-endpoint', (req, res, next) => {
      const user = api.context.resolveUser?.(req);
      res.end(JSON.stringify({ exposed: api.registry.names(), user: user?._id }));
    });
  },
  stop() {
    // Optional: clean up when Wormhole is reset/destroyed.
  },
};

Wormhole.init({
  mode: 'opt-in',
  context: {
    resolveUser: (req) => /* ...resolve from headers... */ null,
    audit: (action, meta) => AuditLog.record(action, meta),
    storagePath: process.env.STORAGE_PATH,
  },
});

Wormhole.use(myTransport);
```

### Plugin shape

```ts
interface WormholePlugin<TContext = Record<string, unknown>> {
  name: string;
  start(api: WormholePluginApi<TContext>): void | Promise<void>;
  stop?(): void | Promise<void>;
}
```

### The `api` passed to `start()`

| Property              | Description                                                         |
| --------------------- | ------------------------------------------------------------------- |
| `api.registry`        | The method registry — inspect which methods are exposed.            |
| `api.options`         | The resolved `Wormhole.init()` options.                             |
| `api.context`         | The app-provided `context` object from `init()`.                    |
| `api.mount(path, fn)` | Mount a connect-style `(req, res, next)` handler on the web server. |

### Lifecycle & error handling

- Plugins start in registration order; a plugin that throws (or rejects) during
  `start()` is logged and skipped without taking down the others.
- On `Wormhole._reset()` the host calls each plugin's `stop()` in **reverse**
  order, awaiting each one (and any `start()` still in flight) before the next.
  Host state is cleared synchronously so `init()` can run again immediately;
  `_reset()` returns a promise that settles when every `stop()` has finished.
- A plugin whose async `start()` resolves after the host stopped is stopped
  again right away, and its stale `api.mount()` throws instead of leaking a
  handler into the next generation.
- Registering two plugins with the same `name` throws.

### `sanitizeToolName(name)`

Exported helper that maps a Meteor method name to the same URL/tool-safe name the
built-in bridges use (e.g. `Listen.End` → `Listen_End`). Useful when your custom
transport needs to route to exposed methods.

```js
import { sanitizeToolName } from 'meteor/wreiske:meteor-wormhole';

sanitizeToolName('todos.add'); // 'todos_add'
```

## Authentication

Wormhole supports two kinds of callers, both sent as `Authorization: Bearer <token>`:

| Caller          | Token                   | Enabled by      | `this.userId` |
| --------------- | ----------------------- | --------------- | ------------- |
| Service / agent | the configured `apiKey` | `apiKey: '...'` | `null`        |
| Signed-in user  | a Meteor login token    | `auth: true`    | the user id   |

### API key (agents)

When `apiKey` is set, all MCP and REST requests (except Swagger UI and the OpenAPI spec) require it:

```bash
curl -H "Authorization: Bearer my-secret-key" http://localhost:3000/mcp
```

### Session auth (mobile apps, SPAs, authenticated clients)

Enable `auth` to let clients call methods **as a signed-in user**. The REST bridge resolves the
Bearer token to a user id and invokes the method with `this.userId` set, exactly as a DDP
client would. `this.connection.clientAddress` and `this.connection.httpHeaders` are populated
from the HTTP request.

```js
Wormhole.init({
  mode: 'opt-in',
  mcp: { enabled: false }, // REST-only app API
  auth: true, // accepts Meteor login tokens (accounts-base)
  rest: { enabled: true, path: '/api/app', spec: 'auth' },
});

Wormhole.expose('login.withGoogle', {
  auth: 'none',
  inputSchema: {
    /* ... */
  },
});
Wormhole.expose('todos.add', {
  auth: 'required',
  inputSchema: {
    /* ... */
  },
});
Wormhole.expose('feed.list', { auth: 'optional' }); // default
```

`auth: true` uses `accounts-base`: the token is hashed with `Accounts._hashLoginToken` and looked
up in `services.resume.loginTokens`; expired tokens are rejected. Issue tokens from your own login
method with `Accounts._generateStampedLoginToken()` + `Accounts._insertLoginToken()`, or let a web
client reuse `Accounts._storedLoginToken()`.

To plug in a different scheme (JWTs, your own session store), pass a resolver instead:

```js
Wormhole.init({
  auth: {
    resolveUser: async (req) => {
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      return (await Sessions.findOneAsync({ token }))?.userId ?? null;
    },
  },
});
```

A custom resolver also runs for requests without a Bearer token, so it can read a session cookie or,
for a local-only tool, return a fixed service user. A request it resolves no user for stays anonymous
(`401` only for an invalid Bearer token).

#### Per-method policy (`expose(name, { auth })`)

| Policy       | Behaviour                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------- |
| `'optional'` | Default. Invoked with the caller's user id when a valid token is present, otherwise `null`. |
| `'required'` | `401` unless a valid **user** token is presented (the service `apiKey` does not count).     |
| `'none'`     | Always invoked anonymously and exempt from the `apiKey` gate (use for login methods).       |

An invalid or expired Bearer token is always `401`, whatever the policy. When `apiKey` is set,
anonymous callers are rejected on `'optional'` and `'required'` methods.

#### Hooks

`onBeforeInvoke` runs before every REST and MCP invocation. Throw a `Meteor.Error` to reject,
for example to rate limit login attempts per IP:

```js
Wormhole.init({
  onBeforeInvoke: async ({ req, methodName, userId, auth }) => {
    if (methodName.startsWith('login.') && (await tooManyAttempts(req))) {
      throw new Meteor.Error('rate-limited', 'Too many attempts'); // → HTTP 429
    }
  },
});
```

`Wormhole.resolveAuth(req)` returns `{ kind, userId, token }` for any request, so app-owned
HTTP routes can share the same credential rules. Plugins receive the same resolver as
`api.auth.resolve(req)`.

### HTTP status mapping

REST responses map thrown errors to statuses instead of a blanket `500`:

| Thrown                                                                               | Status                               |
| ------------------------------------------------------------------------------------ | ------------------------------------ |
| `Match.Error` (from `check`)                                                         | `400`                                |
| `Meteor.Error(404, ...)` (any numeric 4xx/5xx code)                                  | that code                            |
| `not-authorized`, `forbidden`                                                        | `403`                                |
| `unauthorized`, `not-logged-in`, `*-login-failed`, `invalid-code`, `session-expired` | `401`                                |
| `not-found`, `no-such-*`                                                             | `404`                                |
| `already-exists`, `account-exists`                                                   | `409`                                |
| `rate-limited`, `too-many-requests`                                                  | `429`                                |
| any other `Meteor.Error`                                                             | `400`                                |
| any other error                                                                      | `500` (message hidden in production) |

The body is `{ error, message }`; `reason` is added for `Meteor.Error` / `Match.Error` responses and
`details` when the thrown `Meteor.Error` carried one. Generic `500` and credential rejections
carry only `error` and `message`.

### Disabling the MCP transport

`Wormhole.init({ mcp: { enabled: false } })` mounts no MCP server; only the REST bridge (and
your plugins) are served. Without this, an MCP server with neither `apiKey` nor `auth` is
reachable anonymously and Wormhole logs a warning at startup.

### OpenAPI spec visibility

`rest.spec` controls `<path>/openapi.json`: `true` (default), `false`, or `'auth'` to require
an API key or user token. Each operation carries `x-meteor-method` and `x-wormhole-auth`, and
`security` reflects the method's policy, so generated clients know which calls need a token.
The spec declares two bearer schemes: `bearerAuth` (the service API key) and `sessionAuth` (a
Meteor login token). `auth: 'required'` operations reference only `sessionAuth`, because an API
key is rejected there with `401`.

### Client address behind proxies

`this.connection.clientAddress` follows Meteor's own trust model: set `HTTP_FORWARDED_COUNT` to
the number of proxies in front of the app and the matching `X-Forwarded-For` entry is used;
without it the socket address is reported. Proxy headers are never trusted blindly, so an
IP-based limiter in `onBeforeInvoke` cannot be bypassed by a spoofed header.

## Additional API

### `Wormhole.registry`

Read-only access to the internal method registry.

```js
Wormhole.registry.names(); // ['todos.add', 'todos.list', ...]
Wormhole.registry.size(); // 5
Wormhole.registry.has('todos.add'); // true
Wormhole.registry.get('todos.add');
// { description: '...', inputSchema: {...}, outputSchema: {...}, registeredAt: 1709... }
```

### `Wormhole.initialized`

`boolean` — Whether `Wormhole.init()` has been called.

### `Wormhole.options`

Returns a copy of the resolved configuration options.

### `Wormhole.use(plugin)`

Register a Wormhole plugin (custom transport or HTTP endpoint). See [Plugins](#plugins).

### `Wormhole.create(options?)`

Create an independent instance with its own registry, MCP/REST bridges, auth configuration, `onBeforeInvoke` hook and plugin host. Use it when one app needs bridges with different auth rules — for example an API-key bridge for a game plugin next to a session-authenticated API for mobile apps:

```js
import { Wormhole } from 'meteor/wreiske:meteor-wormhole';

// Bridge 1: per-server API keys checked inside each method
Wormhole.init({
  mode: 'opt-in',
  mcp: { enabled: false },
  rest: { enabled: true, path: '/api/v1/plugin' },
});
Wormhole.expose('Plugin.heartbeat', { inputSchema: { ... } });

// Bridge 2: mobile app API authenticated with Meteor login tokens
const AppApi = Wormhole.create({
  mode: 'opt-in',
  mcp: { enabled: false },
  auth: true,
  rest: { enabled: true, path: '/api/app/rpc', spec: 'auth' },
  onBeforeInvoke: async ({ req, methodName }) => { /* rate limit */ },
});
AppApi.expose('Users.me', { auth: 'required' });
```

Each instance only sees the methods exposed on it, and serves its own `openapi.json`. The same Meteor method may be exposed on several instances. Rules:

- Only one instance per process may use `mode: 'all'` (it patches `Meteor.methods`); `init()` throws for a second one.
- Initialized instances may not share or nest MCP/REST paths, compared case-insensitively like the web server does (`/api` and `/API/app` conflict, `/api` and `/api2` do not); `init()` throws on overlap. Paths are released by `_reset()`, and a failed `init()` claims none.
- `create()` without options returns an uninitialized instance; call `init()` on it later.

### `generateOpenApiSpec(registry, options)`

Generate an OpenAPI 3.1.0 spec object from a registry. Exported for advanced use cases.

```js
import { generateOpenApiSpec } from 'meteor/wreiske:meteor-wormhole';

const spec = generateOpenApiSpec(Wormhole.registry, {
  name: 'My API',
  version: '2.0.0',
  restPath: '/api',
  apiKey: 'secret',
  description: 'My custom API',
});
```

## Full Example

```js
import { Meteor } from 'meteor/meteor';
import { Wormhole } from 'meteor/wreiske:meteor-wormhole';

// Initialize with all features
Wormhole.init({
  mode: 'all',
  path: '/mcp',
  name: 'my-app',
  version: '1.0.0',
  apiKey: process.env.MCP_API_KEY || null,
  exclude: [/^admin\./],
  rest: {
    enabled: true,
    path: '/api',
    docs: true,
  },
});

// Enrich specific methods with schemas
Wormhole.expose('todos.add', {
  description: 'Add a new todo item',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string' },
    },
    required: ['title'],
  },
  outputSchema: {
    type: 'object',
    properties: {
      _id: { type: 'string' },
      title: { type: 'string' },
      done: { type: 'boolean' },
    },
  },
});

// Define the actual Meteor method
Meteor.methods({
  'todos.add'({ title }) {
    const todoId = TodosCollection.insertAsync({ title, done: false });
    return TodosCollection.findOneAsync(todoId);
  },
});
```

Now available:

- **MCP**: `http://localhost:3000/mcp` — AI agents can discover and call `todos_add`
- **REST**: `POST http://localhost:3000/api/todos_add` — HTTP clients can call the method
- **Docs**: `http://localhost:3000/api/docs` — Interactive Swagger UI
- **Spec**: `http://localhost:3000/api/openapi.json` — OpenAPI 3.1 spec

## Testing

```bash
# Run package unit tests (Tinytest)
cd apps/test-app && meteor test-packages ../../packages/meteor-wormhole

# Run MCP integration test client
meteor npm run test:client
```

## License

MIT

## Links

- [Model Context Protocol](https://modelcontextprotocol.io/)
- [Atmosphere Package](https://atmospherejs.com/wreiske/meteor-wormhole)
- [Repository](https://github.com/wreiske/meteor-wormhole)
