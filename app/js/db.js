// Almacén clave-valor sobre IndexedDB + sync local (/api/vault) + sync opcional por GitHub Gist privado.
const DB_NAME = 'raices';
const STORE = 'kv';
const GIST_KEY = 'raices-gist-cfg';
const GIST_FILE = 'raices-vault.json';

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

export function getGistConfig() {
  try { return JSON.parse(localStorage.getItem(GIST_KEY) || 'null'); } catch { return null; }
}

export function setGistConfig(cfg) {
  if (!cfg || !cfg.token || !cfg.gistId) localStorage.removeItem(GIST_KEY);
  else localStorage.setItem(GIST_KEY, JSON.stringify({ token: cfg.token.trim(), gistId: cfg.gistId.trim() }));
}

export async function pullGist(cfg = getGistConfig()) {
  if (!cfg?.token || !cfg?.gistId) return null;
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub Gist HTTP ${res.status}`);
  const gist = await res.json();
  const file = gist.files?.[GIST_FILE] || Object.values(gist.files || {})[0];
  if (!file) return null;
  const raw = file.truncated && file.raw_url ? await (await fetch(file.raw_url, { cache: 'no-store' })).text() : file.content;
  if (!raw || !raw.trim()) return null;
  return JSON.parse(raw);
}

export async function pushGist(vault, cfg = getGistConfig()) {
  if (!cfg?.token || !cfg?.gistId) return false;
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(vault) } } }),
  });
  if (!res.ok) throw new Error(`GitHub Gist HTTP ${res.status}`);
  return true;
}

const tsOf = (v) => v?.data?.updatedAt || v?.updatedAt || '';

export async function kvGet(k) {
  if (k === 'vault') {
    const cfg = getGistConfig();
    const local = await tx('readonly', (s) => s.get(k)).catch(() => null);
    if (cfg) {
      try {
        const remote = await pullGist(cfg);
        if (remote && (!local || !tsOf(local) || tsOf(remote) >= tsOf(local))) {
          await tx('readwrite', (s) => s.put(remote, k)).catch(() => {});
          fetch('api/vault', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(remote) }).catch(() => {});
          return remote;
        }
      } catch { /* sin red o token inválido: fallback local */ }
    }
    try {
      const res = await fetch('api/vault', { cache: 'no-store' });
      if (res.ok) {
        const srv = await res.json();
        await tx('readwrite', (s) => s.put(srv, k)).catch(() => {});
        return srv;
      }
      if (res.status === 404 && local) {
        fetch('api/vault', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(local) }).catch(() => {});
      }
    } catch { /* sin servidor local: fallback a IndexedDB */ }
    return local;
  }
  return tx('readonly', (s) => s.get(k));
}

export async function kvSet(k, v) {
  await tx('readwrite', (s) => s.put(v, k));
  if (k === 'vault') {
    fetch('api/vault', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }).catch(() => {});
    const cfg = getGistConfig();
    if (cfg) pushGist(v, cfg).catch(() => {});
  }
}

export async function kvDel(k) {
  await tx('readwrite', (s) => s.delete(k));
  if (k === 'vault') {
    fetch('api/vault', { method: 'DELETE' }).catch(() => {});
  }
}
