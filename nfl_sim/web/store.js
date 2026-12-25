// Saved season: one record of settings and one per simulated game, kept in
// this browser. Falls back to memory when storage is blocked.
let db = null;
const mem = new Map();

const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export async function open() {
  try {
    const req = indexedDB.open("nfl-sim", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    db = await ask(req);
    navigator.storage?.persist?.().catch(() => {});
  } catch { db = null; }
  return !!db;
}

const kv = mode => db.transaction("kv", mode).objectStore("kv");

export async function load() {
  if (!db) return new Map(mem);
  const s = kv("readonly"), [keys, vals] = await Promise.all([ask(s.getAllKeys()), ask(s.getAll())]);
  return new Map(keys.map((k, i) => [k, vals[i]]));
}

export async function put(entries) {
  for (const [k, v] of entries) mem.set(k, v);
  if (!db) return;
  const s = kv("readwrite");
  for (const [k, v] of entries) s.put(v, k);
  await new Promise((ok, no) => { s.transaction.oncomplete = ok; s.transaction.onerror = s.transaction.onabort = () => no(s.transaction.error); });
}

export async function drop(keys) {
  for (const k of keys) mem.delete(k);
  if (!db) return;
  const s = kv("readwrite");
  for (const k of keys) s.delete(k);
  await new Promise((ok, no) => { s.transaction.oncomplete = ok; s.transaction.onerror = s.transaction.onabort = () => no(s.transaction.error); });
}
