/**
 * Async, keyed state persistence for the DSH adapter.
 *
 * DSH still exposes a synchronous system-prompt provider, so prompt rendering
 * uses the hot session cache and schedules persistence in the background. HTTP
 * and tool paths can await flush() when they need a durability boundary.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export const AGENT_KEY_PREFIX = 'agent:';
const CACHE_MAX = 64;
const DEFAULT_WRITE_TIMEOUT_MS = 1500;

export function agentKeyOf(agentId) {
  return `${AGENT_KEY_PREFIX}${String(agentId ?? '')}`;
}

export function agentIdOf(key) {
  const value = String(key ?? '');
  return value.startsWith(AGENT_KEY_PREFIX) ? value.slice(AGENT_KEY_PREFIX.length) : value;
}

export async function waitForWrites(promise, timeoutMs = DEFAULT_WRITE_TIMEOUT_MS) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createJsonFileBackend({ fileOf }) {
  if (typeof fileOf !== 'function') throw new TypeError('fileOf must be a function');
  return {
    async lookup(key) {
      const file = fileOf(agentIdOf(key));
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch (error) {
        if (error?.code === 'ENOENT') return undefined;
        try { await rename(file, `${file}.corrupt-${Date.now()}`); } catch { /* best effort */ }
        throw error;
      }
    },
    async register(key, value) {
      const file = fileOf(agentIdOf(key));
      await mkdir(dirname(file), { recursive: true });
      const temp = `${file}.tmp-${randomUUID()}`;
      try {
        await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
        await rename(temp, file);
      } catch (error) {
        try { await rename(temp, `${temp}.failed`); } catch { /* best effort */ }
        throw error;
      }
    },
  };
}

export class AgentStateStore {
  constructor({ backend, sanitize, defaults, writeTimeoutMs = DEFAULT_WRITE_TIMEOUT_MS, log = {} }) {
    if (!backend || typeof backend.lookup !== 'function' || typeof backend.register !== 'function') throw new TypeError('backend is incomplete');
    this.backend = backend;
    this.sanitize = typeof sanitize === 'function' ? sanitize : (value) => value;
    this.defaults = typeof defaults === 'function' ? defaults : (id) => ({ sessionId: id });
    this.writeTimeoutMs = writeTimeoutMs;
    this.log = log;
    this.cache = new Map();
    this.pending = new Map();
    this.writers = new Map();
    this.locks = new Map();
  }

  async get(agentId) {
    const key = agentKeyOf(agentId);
    const hot = this.cache.get(key);
    if (hot) {
      this.cache.delete(key);
      this.cache.set(key, hot);
      return structuredClone(hot);
    }
    let raw;
    try {
      raw = await this.backend.lookup(key);
    } catch (error) {
      this.log.warn?.(`state lookup failed: ${error instanceof Error ? error.message : String(error)}`);
      throw new Error('会话状态暂时不可用，请稍后重试。', { cause: error });
    }
    const value = raw === undefined ? this.defaults(String(agentId ?? '')) : this.sanitize(raw);
    if (!value.sessionId && !value.agentId) value.sessionId = String(agentId ?? '');
    const newer = this.cache.get(key);
    if (newer) return structuredClone(newer);
    this.cachePut(key, value);
    return structuredClone(value);
  }

  async set(agentId, state) {
    const key = agentKeyOf(agentId);
    const value = this.sanitize(structuredClone(state));
    if (!value.sessionId && !value.agentId) value.sessionId = String(agentId ?? '');
    this.cachePut(key, value);
    this.pending.set(key, value);
    if (!this.writers.has(key)) this.writers.set(key, this.drain(key));
  }

  async drain(key) {
    try {
      for (;;) {
        const value = this.pending.get(key);
        if (!value) return;
        this.pending.delete(key);
        try {
          await this.backend.register(key, value);
        } catch (error) {
          this.log.error?.(`state persist failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } finally {
      this.writers.delete(key);
      if (this.pending.has(key)) this.writers.set(key, this.drain(key));
    }
  }

  async flush(agentId, timeoutMs = this.writeTimeoutMs) {
    const writer = this.writers.get(agentKeyOf(agentId));
    if (writer) await waitForWrites(writer, timeoutMs);
  }

  async flushAll(timeoutMs = this.writeTimeoutMs) {
    await waitForWrites(Promise.all(this.writers.values()), timeoutMs);
  }

  async withAgentLock(agentId, fn) {
    const key = agentKeyOf(agentId);
    const previous = this.locks.get(key) ?? Promise.resolve();
    const run = previous.then(fn, fn);
    const tail = run.then(() => undefined, () => undefined);
    this.locks.set(key, tail);
    void tail.then(() => { if (this.locks.get(key) === tail) this.locks.delete(key); });
    return run;
  }

  async mutate(agentId, fn) {
    return this.withAgentLock(agentId, async () => {
      const state = await this.get(agentId);
      const result = await fn(state);
      await this.set(agentId, state);
      return result;
    });
  }

  async commit(agentId, state) {
    await this.withAgentLock(agentId, async () => {
      await this.set(agentId, state);
      await this.flush(agentId);
    });
  }

  /** Idempotent read-modify-write for host runs. The run id is committed with
   * the state so retries remain deduplicated after a successful flush. */
  async commitWithRun(agentId, runId, build, onAccepted) {
    return this.withAgentLock(agentId, async () => {
      const state = await this.get(agentId);
      const id = typeof runId === 'string' ? runId.trim() : '';
      const recent = Array.isArray(state.recentRuns) ? state.recentRuns : [];
      if (id && recent.includes(id)) return false;
      const next = await build(state);
      if (id) next.recentRuns = [...(Array.isArray(next.recentRuns) ? next.recentRuns : []), id].slice(-128);
      await this.set(agentId, next);
      onAccepted?.();
      await this.flush(agentId);
      return true;
    });
  }

  clear() {
    this.cache.clear();
    this.pending.clear();
  }

  cachePut(key, value) {
    if (this.cache.size >= CACHE_MAX && !this.cache.has(key)) {
      let remaining = Math.ceil(CACHE_MAX / 2);
      for (const oldKey of this.cache.keys()) {
        if (this.writers.has(oldKey)) continue;
        this.cache.delete(oldKey);
        if (--remaining === 0) break;
      }
    }
    this.cache.set(key, value);
  }
}
