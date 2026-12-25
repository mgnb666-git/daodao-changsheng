import type { SaveEnvelope } from './format';

export const DB_NAME = 'daodao_changsheng';
export const DB_VERSION = 1;
export const SAVE_STORE = 'saves';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('当前浏览器环境不支持 IndexedDB，无法保存本地存档。'));
  }
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error('无法打开本地存档数据库。'));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SAVE_STORE)) {
        db.createObjectStore(SAVE_STORE, { keyPath: 'slotId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地存档数据库。'));
    request.onblocked = () => reject(new Error('本地存档数据库被其他页面占用，请关闭旧页面后重试。'));
  });
}

export function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = openDatabase().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('存档操作失败。'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('存档写入失败。'));
    tx.onabort = () => reject(tx.error ?? new Error('存档写入被中止。'));
  });
}

export async function dbGetAllSaves(): Promise<SaveEnvelope[]> {
  const db = await openDb();
  const tx = db.transaction(SAVE_STORE, 'readonly');
  const values = await requestToPromise(tx.objectStore(SAVE_STORE).getAll());
  return values as SaveEnvelope[];
}

export async function dbGetSave(slotId: string): Promise<SaveEnvelope | null> {
  const db = await openDb();
  const tx = db.transaction(SAVE_STORE, 'readonly');
  const value = await requestToPromise(tx.objectStore(SAVE_STORE).get(slotId));
  return (value as SaveEnvelope | undefined) ?? null;
}

export async function dbPutSave(envelope: SaveEnvelope): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVE_STORE, 'readwrite');
  tx.objectStore(SAVE_STORE).put(envelope);
  await transactionDone(tx);
}

export async function dbDeleteSave(slotId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVE_STORE, 'readwrite');
  tx.objectStore(SAVE_STORE).delete(slotId);
  await transactionDone(tx);
}

export async function dbClearAllSaves(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SAVE_STORE, 'readwrite');
  tx.objectStore(SAVE_STORE).clear();
  await transactionDone(tx);
}

/** Test hook; call close + deleteDatabase for clean fake-indexeddb runs. */
export function closeDb(): void {
  if (!dbPromise) return;
  void dbPromise.then((db) => db.close()).catch(() => undefined);
  dbPromise = null;
}
