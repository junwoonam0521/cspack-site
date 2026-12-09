// Passes the box maker's spec image to the quote form, inside this browser only.
// IndexedDB keeps the file as is; sessionStorage is the fallback.
window.CSPACK_HANDOFF = (() => {
  const DB = 'cspack', STORE = 'handoff', KEY = 'quote-image', SS = 'cspack-quote-image';
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => { const t = db.transaction(STORE, mode); const q = fn(t.objectStore(STORE)); t.oncomplete = () => { db.close(); res(q && q.result); }; t.onerror = () => rej(t.error); });
  };
  const toData = (blob) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  async function put(blob, name) {
    try { await tx('readwrite', (s) => s.put({ blob, name, at: Date.now() }, KEY)); return true; }
    catch (e) { try { sessionStorage.setItem(SS, JSON.stringify({ data: await toData(blob), name })); return true; } catch (e2) { return false; } }
  }
  async function take() {
    try {
      const v = await tx('readonly', (s) => s.get(KEY));
      if (v && v.blob) { await tx('readwrite', (s) => s.delete(KEY)); return new File([v.blob], v.name, { type: v.blob.type || 'image/png' }); }
    } catch (e) { /* fall through */ }
    try {
      const raw = sessionStorage.getItem(SS); if (!raw) return null;
      sessionStorage.removeItem(SS);
      const { data, name } = JSON.parse(raw); const b = await (await fetch(data)).blob();
      return new File([b], name, { type: b.type || 'image/png' });
    } catch (e) { return null; }
  }
  return { put, take };
})();
