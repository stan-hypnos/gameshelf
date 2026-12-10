import type { Game } from '../types'

const GRADE_KEYS = new Set(['S', 'A', 'B', 'C', 'D'])

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function num(v: unknown, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/**
 * 把一条来路不明的记录修成合法 Game。
 * 从 IndexedDB 读出来的东西一律经过这里：旧版本记录、手改过的备份、
 * 半截写入都可能少字段，页面里到处 `g.thoughts.trim()` 会直接白屏。
 */
export function normalizeRecord(raw: unknown, index = 0): Game | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = str(r.name).trim()
  if (!name) return null

  const gradeRaw = str(r.grade).toUpperCase()
  const grade = (GRADE_KEYS.has(gradeRaw) ? gradeRaw : '') as Game['grade']

  const scoreNum = r.score == null || r.score === '' ? null : Number(r.score)
  const score =
    scoreNum != null && Number.isFinite(scoreNum)
      ? Math.min(10, Math.max(0, Math.round(scoreNum * 2) / 2))
      : null

  const createdAt = num(r.createdAt, Date.now())
  const id = str(r.id).trim() || `rec_${createdAt}_${index}`

  return {
    id,
    name,
    cover: str(r.cover).trim() || null,
    platform: str(r.platform).trim(),
    genre: str(r.genre).trim(),
    score,
    grade,
    completed: Boolean(r.completed),
    thoughts: str(r.thoughts),
    createdAt,
    updatedAt: num(r.updatedAt, createdAt),
    rank: num(r.rank, index),
  }
}

export function normalizeRecords(list: unknown[]): Game[] {
  const out: Game[] = []
  const seen = new Set<string>()
  list.forEach((raw, i) => {
    const g = normalizeRecord(raw, i)
    if (!g) return
    // 极端情况下 id 重复会让 Map 里少一条，这里去重并补 id
    let id = g.id
    let n = 1
    while (seen.has(id)) {
      id = `${g.id}_${n}`
      n += 1
    }
    seen.add(id)
    out.push(id === g.id ? g : { ...g, id })
  })
  return out
}
