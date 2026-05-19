const DB_NAME = "pagebrine";
const STORE = "handles";
const ARCHIVE_KEY = "archive-folder";

export async function saveArchiveHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDb();
  await tx(db, "readwrite", (store) => store.put(handle, ARCHIVE_KEY));
}

export async function getArchiveHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openDb();
  return tx<FileSystemDirectoryHandle | null>(db, "readonly", (store) => store.get(ARCHIVE_KEY));
}

export async function clearArchiveHandle(): Promise<void> {
  const db = await openDb();
  await tx(db, "readwrite", (store) => store.delete(ARCHIVE_KEY));
}

export async function verifyPermission(handle: FileSystemDirectoryHandle, writable = true, request = true): Promise<PermissionState> {
  const options = { mode: writable ? "readwrite" : "read" } as FileSystemHandlePermissionDescriptor;
  if (!handle.queryPermission || !handle.requestPermission) return "granted";
  const current = await handle.queryPermission(options);
  if (current === "granted" || !request) return current;
  return handle.requestPermission(options);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE)) as IDBRequest<T> | undefined;
    let result: T;
    if (request) {
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => {
        db.close();
        reject(request.error);
      };
    }
    transaction.oncomplete = () => {
      db.close();
      resolve(result);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error);
    };
  });
}
