// Aufnahmen im Gerätespeicher (IndexedDB) – bleiben nur auf diesem Handy.
const DB = 'ellas-geige', STORE = 'recordings';
let dbp = null;

function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
  });
}

// Als ArrayBuffer speichern: zuverlässiger als Blob in älteren Safari-Versionen
export async function saveRecording(rec) {
  const { blob, ...rest } = rec;
  const buf = blob ? await blob.arrayBuffer() : rec.buf;
  return tx('readwrite', s => s.put({ ...rest, buf }));
}
export const deleteRecording = id => tx('readwrite', s => s.delete(id));
export async function listRecordings() {
  const all = await tx('readonly', s => s.getAll());
  return all.map(r => ({ ...r, blob: new Blob([r.buf], { type: r.type }) }));
}
export async function renameRecording(id, name) {
  const all = await listRecordings();
  const r = all.find(x => x.id === id);
  if (r) { r.name = name; await saveRecording(r); }
}
