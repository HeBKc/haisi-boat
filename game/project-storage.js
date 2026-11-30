const store = 'projects';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('haisi-workshop', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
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
  } catch {
    database?.close();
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
