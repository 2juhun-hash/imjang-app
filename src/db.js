import { openDB } from 'idb';

const dbp = openDB('imjang', 2, {
  upgrade(db, oldVersion) {
    if (oldVersion < 1) {
      db.createObjectStore('props', { keyPath: 'id' });
      const ph = db.createObjectStore('photos', { keyPath: 'id' });
      ph.createIndex('propId', 'propId');
      const au = db.createObjectStore('audios', { keyPath: 'id' });
      au.createIndex('propId', 'propId');
    }
    if (oldVersion < 2) {
      // 경매 서류 등 첨부 파일 (감정평가서, 매각물건명세서, 등기부등본, 건축물대장…)
      const dc = db.createObjectStore('docs', { keyPath: 'id' });
      dc.createIndex('propId', 'propId');
    }
  },
});

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function allProps() {
  const list = await (await dbp).getAll('props');
  return list.sort((a, b) => (b.visitDate || '').localeCompare(a.visitDate || '') || b.updatedAt - a.updatedAt);
}
export async function getProp(id) { return (await dbp).get('props', id); }
export async function putProp(p) { p.updatedAt = Date.now(); await (await dbp).put('props', p); return p; }
export async function deleteProp(id) {
  const db = await dbp;
  const tx = db.transaction(['props', 'photos', 'audios', 'docs'], 'readwrite');
  tx.objectStore('props').delete(id);
  for (const s of ['photos', 'audios', 'docs']) {
    const keys = await tx.objectStore(s).index('propId').getAllKeys(id);
    keys.forEach(k => tx.objectStore(s).delete(k));
  }
  await tx.done;
}

export async function photosOf(propId) {
  const l = await (await dbp).getAllFromIndex('photos', 'propId', propId);
  return l.sort((a, b) => a.createdAt - b.createdAt);
}
export async function firstPhoto(propId) {
  const db = await dbp;
  const cur = await db.transaction('photos').store.index('propId').openCursor(propId);
  return cur ? cur.value : null;
}
export async function putPhoto(ph) { await (await dbp).put('photos', ph); return ph; }
export async function deletePhoto(id) { await (await dbp).delete('photos', id); }

export async function audiosOf(propId) {
  const l = await (await dbp).getAllFromIndex('audios', 'propId', propId);
  return l.sort((a, b) => a.createdAt - b.createdAt);
}
export async function getAudio(id) { return (await dbp).get('audios', id); }
export async function putAudio(a) { await (await dbp).put('audios', a); return a; }
export async function deleteAudio(id) { await (await dbp).delete('audios', id); }

export async function docsOf(propId) {
  const l = await (await dbp).getAllFromIndex('docs', 'propId', propId);
  return l.sort((a, b) => a.createdAt - b.createdAt);
}
export async function putDoc(d) { await (await dbp).put('docs', d); return d; }
export async function deleteDoc(id) { await (await dbp).delete('docs', id); }

export async function dumpAll() {
  const db = await dbp;
  return {
    props: await db.getAll('props'),
    photos: await db.getAll('photos'),
    audios: await db.getAll('audios'),
    docs: await db.getAll('docs'),
  };
}
export async function bulkPut(store, items) {
  const tx = (await dbp).transaction(store, 'readwrite');
  items.forEach(i => tx.store.put(i));
  await tx.done;
}
