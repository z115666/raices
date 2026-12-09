// Almacén clave-valor sobre IndexedDB + sincronización automática local con serve.ps1 (/api/vault).
// Si la app corre en GitHub Pages o sin servidor local, hace fallback silencioso a IndexedDB.
const DB_NAME = 'raices';
const STORE = 'kv';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r?.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function kvGet(k) {
  if (k === 'vault') {
    try {
      const res = await fetch('api/vault', { cache: 'no-store' });
      if (res.ok) {
        const remote = await res.json();
        await tx('readwrite', (s) => s.put(remote, k)).catch(() => {});
        return remote;
      }
      if (res.status === 404) {
        const local = await tx('readonly', (s) => s.get(k));
        if (local) {
          fetch('api/vault', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(local) }).catch(() => {});
        }
        return local;
      }
    } catch { /* sin servidor local: fallback a IndexedDB */ }
  }
  return tx('readonly', (s) => s.get(k));
}

export async function kvSet(k, v) {
  await tx('readwrite', (s) => s.put(v, k));
  if (k === 'vault') {
    fetch('api/vault', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }).catch(() => {});
  }
}

export async function kvDel(k) {
  await tx('readwrite', (s) => s.delete(k));
  if (k === 'vault') {
    fetch('api/vault', { method: 'DELETE' }).catch(() => {});
  }
}
