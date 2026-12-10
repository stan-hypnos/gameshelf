import type { Game } from '../types'

const DB_NAME = 'gameshelf'
const STORE = 'games'
const VERSION = 1

let dbPromise: Promise<IDBDatabase> | null = null

/**
 * 打开数据库。
 * 关键点：失败一次不能把这个 rejected promise 永久缓存下来，
 * 否则之后所有读写都会复用它 —— 一次偶发的 IndexedDB 故障会让整个会话报废。
 */
function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => {
      const db = req.result
      // 连接被外部关掉 / 版本变化后不能再复用，下次调用重新打开
      db.onclose = () => {
        if (dbPromise === p) dbPromise = null
      }
      db.onversionchange = () => {
        db.close()
        if (dbPromise === p) dbPromise = null
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error)
    req.onblocked = () =>
      reject(new Error('本地数据库被其它窗口占用（可能有进程没退干净），请完全退出 GameShelf 后重试'))
  })
  dbPromise = p
  p.catch(() => {
    if (dbPromise === p) dbPromise = null
  })
  return p
}

export async function loadGames(): Promise<unknown[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => resolve((req.result || []) as unknown[])
    req.onerror = () => reject(req.error)
  })
}

/**
 * 一次事务里完成「写入当前全部 + 删除已不存在的记录」。
 * 只 put 不全删会导致被移出集合的记录继续躺在库里，
 * 重启后又单独冒出来（幽灵记录）。
 */
export async function writeGames(games: Game[], removeIds: string[] = []): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    for (const id of removeIds) store.delete(id)
    for (const g of games) store.put(g)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('写入被中止'))
  })
}

export async function putGames(games: Game[]): Promise<void> {
  return writeGames(games)
}

export async function removeGameRecord(id: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('删除被中止'))
  })
}

export async function replaceAllGames(games: Game[]): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    store.clear()
    games.forEach((g) => store.put(g))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('写入被中止'))
  })
}
