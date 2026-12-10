import { useCallback, useEffect, useRef, useState } from 'react'
import type { Game, GameDraft } from '../types'
import { loadGames, putGames, replaceAllGames, writeGames } from './db'
import { normalizeRecords } from './normalize'
import { dupKey, nextRank, normalizeRanks, uid } from './utils'

export interface ImportOutcome {
  added: number
  skipped: number
  total: number
}

export function useLibrary() {
  const [games, setGames] = useState<Game[]>([])
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState<string | null>(null)

  /** 最新数据的唯一事实来源：state 更新要等一次渲染，连续操作会读到旧快照 */
  const gamesRef = useRef<Game[]>([])
  /** 写盘串行化：两次写并发时，后一次的全量快照会盖掉前一次 */
  const writeChain = useRef<Promise<void>>(Promise.resolve())

  const applyState = useCallback((next: Game[]) => {
    gamesRef.current = next
    setGames(next)
  }, [])

  useEffect(() => {
    let alive = true
    loadGames()
      .then((raw) => {
        if (!alive) return
        const list = normalizeRecords(raw)
        const healed = normalizeRanks(list)
        applyState(healed)
        setReady(true)
        if (list.some((g, i) => g.rank !== healed[i]?.rank)) {
          putGames(healed).catch(() => {})
        }
      })
      .catch((e) => {
        if (!alive) return
        setStorageError(String(e?.message || e))
        setReady(true)
      })
    return () => {
      alive = false
    }
  }, [applyState])

  const commit = useCallback(
    async (next: Game[]) => {
      const prev = gamesRef.current
      const keep = new Set(next.map((g) => g.id))
      const removeIds = prev.filter((g) => !keep.has(g.id)).map((g) => g.id)
      applyState(next)

      const run = writeChain.current.then(() => writeGames(next, removeIds))
      writeChain.current = run.then(
        () => undefined,
        () => undefined,
      )

      try {
        await run
        setStorageError(null)
      } catch (e) {
        const msg = '保存失败：' + String((e as Error)?.message || e)
        // 只有还没有更新的写入覆盖时才回滚，避免把后一次成功的结果也抹掉
        if (gamesRef.current === next) applyState(prev)
        setStorageError(msg)
        throw new Error(msg)
      }
    },
    [applyState],
  )

  const addGame = useCallback(
    async (draft: GameDraft) => {
      const list = gamesRef.current
      const now = Date.now()
      const game: Game = {
        id: uid(),
        name: draft.name.trim(),
        cover: draft.cover,
        platform: draft.platform,
        genre: draft.genre,
        score: draft.score,
        grade: draft.grade,
        completed: draft.completed,
        thoughts: draft.thoughts,
        createdAt: now,
        updatedAt: now,
        rank: draft.grade ? nextRank(list, draft.grade) : 0,
      }
      await commit(normalizeRanks([...list, game]))
      return game
    },
    [commit],
  )

  const updateGame = useCallback(
    async (id: string, patch: Partial<GameDraft>) => {
      const list = gamesRef.current
      const prev = list.find((g) => g.id === id)
      if (!prev) return null
      const gradeChanged = 'grade' in patch && patch.grade !== prev.grade
      const rank = gradeChanged ? (patch.grade ? nextRank(list, patch.grade) : 0) : prev.rank
      const updated: Game = {
        ...prev,
        ...patch,
        name: (patch.name ?? prev.name).trim() || prev.name,
        rank,
        updatedAt: Date.now(),
      }
      await commit(normalizeRanks(list.map((g) => (g.id === id ? updated : g))))
      return updated
    },
    [commit],
  )

  const removeGame = useCallback(
    async (id: string) => {
      const list = gamesRef.current
      const game = list.find((g) => g.id === id)
      // 一个事务里同时完成「删记录」和「其余排名写回」，不会中途只做一半
      await commit(normalizeRanks(list.filter((g) => g.id !== id)))
      if (game?.cover) window.api?.deleteCover(game.cover)
    },
    [commit],
  )

  const setGradeOrder = useCallback(
    async (grade: string, orderedIds: string[]) => {
      const target = grade === 'none' ? '' : grade
      const map = new Map(orderedIds.map((id, i) => [id, i]))
      let changed = false
      const next = gamesRef.current.map((g) => {
        if ((g.grade || '') !== target || !map.has(g.id)) return g
        const rank = map.get(g.id)!
        if (g.rank === rank) return g
        changed = true
        return { ...g, rank }
      })
      if (!changed) return
      await commit(next)
    },
    [commit],
  )

  /** 跨等级拖动：改等级 + 落到目标等级的具体位置；grade 传 '' 表示取消评级 */
  const moveGameToGrade = useCallback(
    async (id: string, grade: string, orderedIds: string[]) => {
      const target = grade === 'none' ? '' : grade
      const map = new Map(orderedIds.map((x, i) => [x, i]))
      const next: Game[] = gamesRef.current.map((g) => {
        if (g.id === id) {
          return {
            ...g,
            grade: target as Game['grade'],
            rank: map.get(id) ?? 0,
            updatedAt: Date.now(),
          }
        }
        if ((g.grade || '') === target && map.has(g.id)) {
          const rank = map.get(g.id)!
          return g.rank === rank ? g : { ...g, rank }
        }
        return g
      })
      await commit(normalizeRanks(next))
    },
    [commit],
  )

  /** 浮动改评分：只动分数，不动等级与排名 */
  const setGameScore = useCallback(
    async (id: string, score: number | null) => {
      const next = gamesRef.current.map((g) =>
        g.id === id ? { ...g, score, updatedAt: Date.now() } : g,
      )
      await commit(next)
    },
    [commit],
  )

  const importGames = useCallback(
    async (items: Game[], mode: 'merge' | 'overwrite'): Promise<ImportOutcome> => {
      if (mode === 'overwrite') {
        const list = normalizeRanks(items)
        await replaceAllGames(list)
        applyState(list)
        return { added: list.length, skipped: 0, total: list.length }
      }

      const list = gamesRef.current
      const existingKeys = new Set(list.map((g) => dupKey(g)))
      const existingIds = new Set(list.map((g) => g.id))
      const incoming: Game[] = []
      let skipped = 0
      for (const item of items) {
        const key = dupKey(item)
        if (existingIds.has(item.id) || existingKeys.has(key)) {
          skipped += 1
          continue
        }
        existingKeys.add(key)
        existingIds.add(item.id)
        incoming.push(item)
      }
      const merged = normalizeRanks([...list, ...incoming])
      await commit(merged)
      return { added: incoming.length, skipped, total: items.length }
    },
    [commit, applyState],
  )

  return {
    games,
    ready,
    storageError,
    addGame,
    updateGame,
    removeGame,
    setGradeOrder,
    moveGameToGrade,
    setGameScore,
    importGames,
  }
}
