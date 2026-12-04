const store = 'projects';
class StorageBlocked extends Error {}
const unavailable = () => new StorageBlocked('本机存档暂不可用，请关闭其他船坞页面后重试。');

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('haisi-workshop', 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(unavailable());
    };
    request.onupgradeneeded = () => {
      if (blocked) request.transaction.abort();
      else request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function openProjectStorage(key) {
  const legacy = {
    read: () => JSON.parse(localStorage.getItem(key)),
    write: snapshot => localStorage.setItem(key, JSON.stringify(snapshot)),
  };
  let database;
  let initial;
  try {
    database = await openDatabase();
    initial = await new Promise((resolve, reject) => {
      const request = database.transaction(store).objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    database?.close();
    // A readable legacy copy can still be opened. Keep it intact when a
    // blocked or unreadable IndexedDB may contain a newer project.
    if (database || error instanceof StorageBlocked || error?.name === 'VersionError')
      return {read: legacy.read, writable: false, write: () => { throw error; }};
    return legacy;
  }
  database.onversionchange = () => database.close();
  return {
    read: () => initial ?? legacy.read(),
    write: snapshot => new Promise((resolve, reject) => {
      const transaction = database.transaction(store, 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore(store).put(snapshot, key);
    }),
  };
}
