// Tiny key-value store. Neon Postgres when DATABASE_URL is set, in-memory otherwise (local dev and tests).
import { neon } from "@neondatabase/serverless";

export interface KV {
  get<T>(key: string): Promise<T | null>;
  put(key: string, value: unknown): Promise<void>;
  list<T>(prefix: string): Promise<T[]>;
  claim(key: string): Promise<boolean>; // true only for the first caller: makes "do this once" atomic
}

function memoryStore(): KV {
  const g = globalThis as unknown as { __glowKV?: Map<string, string> };
  const m = (g.__glowKV ??= new Map<string, string>());
  return {
    async get<T>(k: string) { const v = m.get(k); return v ? (JSON.parse(v) as T) : null; },
    async put(k, v) { m.set(k, JSON.stringify(v)); },
    async list<T>(p: string) { return [...m.entries()].filter(([k]) => k.startsWith(p)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => JSON.parse(v) as T); },
    async claim(k) { if (m.has(k)) return false; m.set(k, JSON.stringify({ claimedAt: Date.now() })); return true; },
  };
}

function neonStore(url: string): KV {
  const sql = neon(url);
  let ready: Promise<unknown> | null = null;
  const init = () => (ready ??= sql`create table if not exists kv (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`);
  return {
    async get<T>(k: string) {
      await init();
      const r = await sql`select value from kv where key = ${k}`;
      return r.length ? (r[0].value as T) : null;
    },
    async put(k, v) {
      await init();
      await sql`insert into kv (key, value) values (${k}, ${JSON.stringify(v)}::jsonb)
                on conflict (key) do update set value = excluded.value, updated_at = now()`;
    },
    async list<T>(p: string) {
      await init();
      const r = await sql`select value from kv where key like ${p + "%"} order by key`;
      return r.map((x) => x.value as T);
    },
    async claim(k) {
      await init();
      const r = await sql`insert into kv (key, value) values (${k}, ${JSON.stringify({ claimedAt: Date.now() })}::jsonb)
                          on conflict (key) do nothing returning key`;
      return r.length > 0;
    },
  };
}

let cached: KV | null = null;
export const store = (): KV =>
  (cached ??= process.env.DATABASE_URL ? neonStore(process.env.DATABASE_URL) : memoryStore());

export const persistent = () => Boolean(process.env.DATABASE_URL);
