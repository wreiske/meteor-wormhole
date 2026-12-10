export const AUTH_POLICIES = ['required', 'optional', 'none'];

const { z } = Npm.require('zod');

/** A Zod schema (v3 or v4), as opposed to a plain JSON Schema object. */
export function isZodSchema(schema) {
  return !!schema && typeof schema.safeParseAsync === 'function';
}

/**
 * Arguments for a Meteor method call from the caller's input: `toArgs(params)`
 * when the method declares one, otherwise the params object as the single
 * argument (explicit schema) or the spread `args` array (generic mode).
 */
export function methodArgs(entry, params = {}) {
  if (entry.toArgs) return entry.toArgs(params);
  return entry.inputSchema ? [params] : params.args || [];
}

/**
 * MethodRegistry tracks which Meteor methods should be exposed as MCP tools.
 */
export class MethodRegistry {
  constructor() {
    this._methods = new Map();
    this._listeners = [];
  }

  /**
   * Register a method for MCP exposure.
   * @param {string} name - Meteor method name
   * @param {object} options - Tool metadata
   * @param {string} [options.description] - Human-readable description
   * @param {object} [options.inputSchema] - JSON Schema or Zod schema for parameters.
   *   A Zod schema validates (and transforms) input as-is; its JSON Schema is derived.
   * @param {(params: object) => unknown[]} [options.toArgs] - Map the validated params
   *   object to the method's positional arguments
   * @param {object} [options.annotations] - MCP tool annotations (e.g. `{ readOnlyHint: true }`)
   * @param {object} [options.outputSchema] - JSON Schema for return value (used in OpenAPI spec)
   * @param {'required'|'optional'|'none'} [options.auth='optional'] - Session-auth policy:
   *   `'required'` rejects callers without a resolved user, `'optional'` passes the
   *   user through when present, `'none'` always invokes anonymously (login methods).
   */
  register(name, options = {}) {
    const auth = options.auth === undefined ? 'optional' : options.auth;
    if (!AUTH_POLICIES.includes(auth)) {
      throw new Error(
        `Invalid auth policy '${auth}' for method '${name}' (expected one of ${AUTH_POLICIES.join(', ')})`,
      );
    }
    if (options.toArgs !== undefined && typeof options.toArgs !== 'function') {
      throw new Error(`toArgs for method '${name}' must be a function`);
    }
    const zodInputSchema = isZodSchema(options.inputSchema) ? options.inputSchema : null;
    const entry = {
      description: options.description || `Meteor method: ${name}`,
      inputSchema: zodInputSchema
        ? z.toJSONSchema(zodInputSchema, { io: 'input', unrepresentable: 'any' })
        : options.inputSchema || null,
      zodInputSchema,
      toArgs: options.toArgs || null,
      annotations: options.annotations || null,
      outputSchema: options.outputSchema || null,
      auth,
      registeredAt: Date.now(),
    };
    this._methods.set(name, entry);
    this._notify('register', name, entry);
  }

  unregister(name) {
    const existed = this._methods.delete(name);
    if (existed) {
      this._notify('unregister', name);
    }
    return existed;
  }

  get(name) {
    return this._methods.get(name) || null;
  }

  getAll() {
    return new Map(this._methods);
  }

  has(name) {
    return this._methods.has(name);
  }

  size() {
    return this._methods.size;
  }

  clear() {
    this._methods.clear();
    this._notify('clear');
  }

  names() {
    return Array.from(this._methods.keys());
  }

  onChange(fn) {
    this._listeners.push(fn);
    return () => {
      this._listeners = this._listeners.filter((l) => l !== fn);
    };
  }

  _notify(event, ...args) {
    for (const fn of this._listeners) {
      try {
        fn(event, ...args);
      } catch (_) {
        /* ignore listener errors */
      }
    }
  }
}
