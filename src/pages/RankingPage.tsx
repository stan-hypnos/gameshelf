import { useMemo, useRef, useState } from 'react'
import { GENRES, GRADES, PLATFORM_GROUPS } from '../constants'
import { useDensity } from '../lib/density'
import { filterGames } from '../lib/utils'
import type { Density, Filters, Game } from '../types'
import { DensitySwitch } from '../components/DensitySwitch'
import { GameCard } from '../components/GameCard'
import {
  Button,
  IconClose,
  IconFilter,
  IconGrip,
  IconPlus,
  IconSearch,
  Label,
  Segmented,
  Select,
} from '../components/ui'

export type RankMode = 'grade' | 'score'

const NONE_KEY = 'none'

const CARD_WIDTH: Record<Density, string> = {
  sm: 'w-[100px] sm:w-[108px] lg:w-[114px]',
  md: 'w-[126px] sm:w-[138px] lg:w-[150px]',
  lg: 'w-[148px] sm:w-[168px] lg:w-[184px]',
}

const CARD_GAP: Record<Density, string> = {
  sm: 'gap-x-3 gap-y-4',
  md: 'gap-x-4 gap-y-5',
  lg: 'gap-x-4 gap-y-6',
}

const EMPTY_FILTERS: Filters = {
  keyword: '',
  platform: '',
  genre: '',
  scoreMin: null,
  scoreMax: null,
  grades: [],
  completion: 'all',
}

/** 0.5 分一档：9.6 归入 9.5 档，10.0 归入 10.0 档 */
function tierOf(score: number | null): number | null {
  if (score == null) return null
  const t = Math.floor(score * 2) / 2
  return Math.min(10, Math.max(0, t))
}

const SCORE_TIERS: number[] = Array.from({ length: 21 }, (_, i) => 10 - i * 0.5)

interface Bucket {
  key: string
  label: string
  sub?: string
  color?: string
  ids: string[]
  emptyText?: string
}

function sortGradeBucket(ids: string[], byId: Map<string, Game>) {
  ids.sort((a, b) => {
    const ga = byId.get(a)!
    const gb = byId.get(b)!
    return ga.rank - gb.rank || ga.createdAt - gb.createdAt
  })
}

function sortScoreBucket(ids: string[], byId: Map<string, Game>) {
  ids.sort((a, b) => {
    const ga = byId.get(a)!
    const gb = byId.get(b)!
    return (gb.score ?? -1) - (ga.score ?? -1) || ga.rank - gb.rank || ga.createdAt - gb.createdAt
  })
}

function sortNewest(ids: string[], byId: Map<string, Game>) {
  ids.sort((a, b) => byId.get(b)!.createdAt - byId.get(a)!.createdAt)
}

/** 未评级分组也要认手动顺序，才排得动 */
function sortUngraded(ids: string[], byId: Map<string, Game>) {
  ids.sort((a, b) => {
    const ga = byId.get(a)!
    const gb = byId.get(b)!
    return ga.rank - gb.rank || gb.createdAt - ga.createdAt
  })
}

function buildBuckets(games: Game[], mode: RankMode): Bucket[] {
  const byId = new Map(games.map((g) => [g.id, g]))

  if (mode === 'grade') {
    const buckets: Bucket[] = GRADES.map((g) => ({
      key: g.key,
      label: g.key,
      sub: g.label,
      color: g.color,
      ids: games.filter((x) => x.grade === g.key).map((x) => x.id),
    }))
    buckets.forEach((b) => sortGradeBucket(b.ids, byId))
    const ungraded = games.filter((g) => !g.grade).map((g) => g.id)
    if (ungraded.length) {
      sortUngraded(ungraded, byId)
      buckets.push({ key: NONE_KEY, label: '未评级', sub: '还没定等级', ids: ungraded })
    }
    return buckets
  }

  const buckets: Bucket[] = SCORE_TIERS.map((t) => ({
    key: `s${t.toFixed(1)}`,
    label: t.toFixed(1),
    sub: '',
    ids: games.filter((g) => tierOf(g.score) === t).map((g) => g.id),
  }))
  buckets.forEach((b) => sortScoreBucket(b.ids, byId))
  const unscored = games.filter((g) => g.score == null).map((g) => g.id)
  if (unscored.length) {
    sortNewest(unscored, byId)
    buckets.push({ key: NONE_KEY, label: '未评分', sub: '还没打分', ids: unscored })
  }
  return buckets
}

type DropTarget = { key: string; anchorId: string | null; after: boolean }

export function RankingPage({
  games,
  ready,
  onOpen,
  onAdd,
  onReorder,
  onMoveGrade,
  onSetScore,
  notify,
}: {
  games: Game[]
  ready: boolean
  onOpen: (id: string) => void
  onAdd: () => void
  onReorder: (grade: string, ids: string[]) => Promise<void>
  onMoveGrade: (id: string, grade: string, ids: string[]) => Promise<void>
  onSetScore: (id: string, score: number | null) => Promise<void>
  notify: (msg: string, kind?: 'ok' | 'err') => void
}) {
  const [mode, setModeState] = useState<RankMode>(() => {
    try {
      const v = localStorage.getItem('gameshelf:rankMode')
      return v === 'score' ? 'score' : 'grade'
    } catch {
      return 'grade'
    }
  })
  const setMode = (m: RankMode) => {
    setModeState(m)
    try {
      localStorage.setItem('gameshelf:rankMode', m)
    } catch {
      /* 忽略 */
    }
  }
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [panelOpen, setPanelOpen] = useState(false)
  const [density, setDensity] = useDensity()
  const [drag, setDrag] = useState<{ id: string; fromKey: string } | null>(null)
  const [drop, setDrop] = useState<DropTarget | null>(null)

  // dragstart 到 dragover 只隔几毫秒，React state 来不及落地，事实来源放 ref
  const dragRef = useRef<{ id: string; fromKey: string } | null>(null)
  const dropRef = useRef<DropTarget | null>(null)

  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])) , [games])
  const filtered = useMemo(() => filterGames(games, filters), [games, filters])
  const viewBuckets = useMemo(() => buildBuckets(filtered, mode), [filtered, mode])
  const fullBuckets = useMemo(() => buildBuckets(games, mode), [games, mode])

  const activeCount =
    (filters.platform ? 1 : 0) +
    (filters.genre ? 1 : 0) +
    (filters.grades.length ? 1 : 0) +
    (filters.completion !== 'all' ? 1 : 0)

  const tierBounds = useMemo(() => {
    const tiers = games.map((g) => tierOf(g.score)).filter((t): t is number => t != null)
    if (!tiers.length) return null
    return { max: Math.max(...tiers), min: Math.min(...tiers) }
  }, [games])

  const setDropTarget = (next: DropTarget | null) => {
    dropRef.current = next
    setDrop(next)
  }

  const dragStart = (e: React.DragEvent, id: string, key: string) => {
    dragRef.current = { id, fromKey: key }
    dropRef.current = null
    setDrag({ id, fromKey: key })
    setDrop(null)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }

  const dragOverCard = (e: React.DragEvent, targetId: string, key: string, ids: string[]) => {
    e.preventDefault()
    e.stopPropagation()
    const d = dragRef.current
    if (!d) return
    e.dataTransfer.dropEffect = 'move'
    const rest = ids.filter((x) => x !== d.id)
    if (!rest.includes(targetId)) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const after = rect.width ? e.clientX > rect.left + rect.width / 2 : false
    setDropTarget({ key, anchorId: targetId, after })
  }

  /**
   * 落在分组的空白处（卡片之间的 gap、行末、组末尾）时，按阅读顺序算插入点。
   * 之前这里无条件 anchorId=null，等于「松手就扔到组末尾」。
   */
  const dragOverZone = (e: React.DragEvent, key: string) => {
    e.preventDefault()
    const d = dragRef.current
    if (!d) return
    e.dataTransfer.dropEffect = 'move'

    const zone = e.currentTarget as HTMLElement
    const cards = Array.from(zone.querySelectorAll<HTMLElement>('[data-rank-id]'))
    let anchorId: string | null = null
    let after = true
    for (const el of cards) {
      const id = el.getAttribute('data-rank-id')
      if (!id || id === d.id) continue
      const r = el.getBoundingClientRect()
      const sameRow = e.clientY >= r.top && e.clientY <= r.bottom
      if (e.clientY < r.top || (sameRow && e.clientX < r.left + r.width / 2)) {
        anchorId = id
        after = false
        break
      }
      anchorId = id
      after = true
    }
    setDropTarget({ key, anchorId, after })
  }

  /** 目标分组按完整数据（含被筛掉的）重排，避免筛选状态下把顺序写乱 */
  const commitOrder = async (id: string, target: DropTarget) => {
    const bucket = fullBuckets.find((b) => b.key === target.key)
    if (!bucket) return
    const rest = bucket.ids.filter((x) => x !== id)
    let index = rest.length
    if (target.anchorId) {
      const at = rest.indexOf(target.anchorId)
      if (at >= 0) index = at + (target.after ? 1 : 0)
    }
    index = Math.max(0, Math.min(index, rest.length))
    const arr = [...rest]
    arr.splice(index, 0, id)
    const unchanged = bucket.ids.length === arr.length && bucket.ids.every((x, i) => x === arr[i])
    if (unchanged) return

    if (target.key === NONE_KEY) {
      try {
        await onMoveGrade(id, '', arr)
        notify(mode === 'grade' ? '已取消评级' : '已清空评分')
      } catch {
        notify('保存失败，已还原', 'err')
      }
      return
    }
    try {
      await onMoveGrade(id, target.key, arr)
      notify(`已移到 ${target.key} 级并保存`)
    } catch {
      notify('保存失败，已还原', 'err')
    }
  }

  const finishDrag = async () => {
    const d = dragRef.current
    const t = dropRef.current
    dragRef.current = null
    dropRef.current = null
    setDrag(null)
    setDrop(null)
    if (!d || !t) return

    try {
      if (mode === 'grade') {
        if (t.key === d.fromKey) {
          const bucket = fullBuckets.find((b) => b.key === t.key)
          if (!bucket) return
          const rest = bucket.ids.filter((x) => x !== d.id)
          let index = rest.length
          if (t.anchorId) {
            const at = rest.indexOf(t.anchorId)
            if (at >= 0) index = at + (t.after ? 1 : 0)
          }
          const arr = [...rest]
          arr.splice(Math.max(0, Math.min(index, rest.length)), 0, d.id)
          if (bucket.ids.every((x, i) => x === arr[i])) return
          // 未评级分组的等级值是空字符串，直接传 'none' 会匹配不到任何记录
          await onReorder(t.key === NONE_KEY ? '' : t.key, arr)
          notify('排名顺序已保存')
          return
        }
        await commitOrder(d.id, t)
        return
      }

      // 分数模式：拖到哪一档就改成哪一档的分数；同档不动
      if (t.key === d.fromKey) return
      if (t.key === NONE_KEY) {
        await onSetScore(d.id, null)
        notify('评分已清空，移到未评分')
        return
      }
      const value = Number(t.key.slice(1))
      if (!Number.isFinite(value)) return
      await onSetScore(d.id, value)
      notify(`评分已改为 ${value.toFixed(1)}`)
    } catch {
      notify('保存失败，已还原', 'err')
    }
  }

  const cancelDrag = () => {
    dragRef.current = null
    dropRef.current = null
    setDrag(null)
    setDrop(null)
  }

  const graded = games.filter((g) => g.grade).length
  const scored = games.filter((g) => g.score != null).length

  const dropHint = (b: Bucket) => {
    const t = drop
    if (!t || !drag || t.key !== b.key) return null
    if (mode === 'score') {
      if (b.key === NONE_KEY) return '松手改为未评分'
      if (b.key === drag.fromKey) return `松手不变 · ${b.label} 档`
      return `松手改评分 ${b.label}`
    }
    if (t.key === NONE_KEY) return '松手取消评级'
    if (b.key === drag.fromKey) {
      const anchor = t.anchorId ? byId.get(t.anchorId)?.name : ''
      return anchor ? `松手插到「${anchor}」${t.after ? '后' : '前'}` : '松手移到末尾'
    }
    return `松手改到 ${b.key} 级`
  }

  return (
    <div className="pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[27px] font-semibold leading-none tracking-tight">我的排行</h1>
          <p className="mt-2 text-[12.5px] text-muted">
            {mode === 'grade' ? (
              <>
                按 S / A / B / C / D 分组 · 已评级 {graded} 款
                {games.length - graded > 0 ? ` · 还有 ${games.length - graded} 款未评级` : ''}
              </>
            ) : (
              <>
                按 0.5 分一档从 10.0 往下排 · 已评分 {scored} 款
                {games.length - scored > 0 ? ` · 还有 ${games.length - scored} 款未评分` : ''}
              </>
            )}
          </p>
        </div>
        <Button variant="primary" size="lg" onClick={onAdd} data-testid="rank-add-game">
          <IconPlus className="h-4 w-4" />
          添加游戏
        </Button>
      </div>

      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={filters.keyword}
            onChange={(e) => setFilters((f) => ({ ...f, keyword: e.target.value }))}
            placeholder="搜索游戏名称…"
            spellCheck={false}
            data-testid="rank-search"
            className="h-10 w-full rounded-xl border border-line bg-panel-2 pl-10 pr-9 text-[13px] text-ink outline-none transition-colors placeholder:text-white/25 hover:border-white/20 focus:border-gold/50"
          />
          {filters.keyword ? (
            <button
              onClick={() => setFilters((f) => ({ ...f, keyword: '' }))}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-white/10 hover:text-ink"
              aria-label="清空搜索"
            >
              <IconClose className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={mode}
            onChange={(v) => {
              setMode(v)
              cancelDrag()
            }}
            options={[
              { value: 'grade', label: '按等级' },
              { value: 'score', label: '按分数' },
            ]}
          />
          <DensitySwitch value={density} onChange={setDensity} className="shrink-0" />
          <Button
            variant={activeCount ? 'soft' : 'ghost'}
            onClick={() => setPanelOpen((v) => !v)}
            className={activeCount ? 'border border-gold/30' : ''}
            data-testid="rank-filter-toggle"
          >
            <IconFilter className="h-4 w-4" />
            筛选
            {activeCount ? (
              <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-gold/20 px-1 text-[10.5px] font-semibold text-gold">
                {activeCount}
              </span>
            ) : null}
          </Button>
        </div>
      </div>

      {panelOpen ? (
        <div className="mt-3 rounded-2xl border border-line bg-panel/70 p-4" data-testid="rank-filter-panel">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>平台</Label>
              <Select
                ariaLabel="按平台筛选"
                value={filters.platform}
                onChange={(v) => setFilters((f) => ({ ...f, platform: v }))}
                options={[{ value: '', label: '全部平台' }]}
                groups={PLATFORM_GROUPS}
              />
            </div>
            <div>
              <Label>类型</Label>
              <Select
                ariaLabel="按类型筛选"
                value={filters.genre}
                onChange={(v) => setFilters((f) => ({ ...f, genre: v }))}
                options={[{ value: '', label: '全部类型' }, ...GENRES.map((p) => ({ value: p, label: p }))]}
              />
            </div>
            <div>
              <Label>等级</Label>
              <div className="flex flex-wrap gap-1.5">
                {GRADES.map((g) => {
                  const act = filters.grades.includes(g.key)
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() =>
                        setFilters((f) => ({
                          ...f,
                          grades: f.grades.includes(g.key)
                            ? f.grades.filter((x) => x !== g.key)
                            : [...f.grades, g.key],
                        }))
                      }
                      className={`h-8 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                        act ? 'border-transparent text-[#141414]' : 'border-line text-muted hover:text-ink'
                      }`}
                      style={act ? { backgroundColor: g.color } : undefined}
                      title={g.label}
                    >
                      {g.key}
                    </button>
                  )
                })}
              </div>
            </div>
            <div>
              <Label>通关状态</Label>
              <Segmented
                value={filters.completion}
                onChange={(v) => setFilters((f) => ({ ...f, completion: v }))}
                options={[
                  { value: 'all', label: '全部' },
                  { value: 'completed', label: '已通关' },
                  { value: 'uncompleted', label: '未通关' },
                ]}
                className="w-full justify-between"
              />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3">
            <span className="text-[12px] text-muted">
              {filtered.length === games.length
                ? `共 ${games.length} 款`
                : `筛选出 ${filtered.length} / ${games.length} 款`}
            </span>
            <Button
              variant="text"
              size="sm"
              onClick={() => setFilters({ ...EMPTY_FILTERS, keyword: filters.keyword })}
            >
              清除筛选条件
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[11.5px] text-muted">
        <IconGrip className="h-4 w-4 text-white/35" />
        {mode === 'grade'
          ? '按住卡片拖到别的等级，松手就改等级；同一等级内左右拖动落点决定先后，都会自动保存'
          : '按住卡片拖到别的分数档，松手就把评分改成那一档（每 0.5 分一档），自动保存'}
      </div>

      {ready && games.length === 0 ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-white/10 py-16 text-center">
          <p className="text-[14px] text-ink">还没有游戏</p>
          <p className="mt-1 text-[12.5px] text-muted">先添加一款，打个分或定个等级，排行就有内容了</p>
          <Button variant="primary" className="mt-4" onClick={onAdd}>
            <IconPlus className="h-4 w-4" />
            添加游戏
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-white/10 py-16 text-center">
          <p className="text-[14px] text-ink">没有符合条件的游戏</p>
          <p className="mt-1 text-[12.5px] text-muted">换个关键词，或清掉筛选条件</p>
          <Button variant="ghost" size="sm" className="mt-4" onClick={() => setFilters(EMPTY_FILTERS)}>
            清除筛选
          </Button>
        </div>
      ) : null}

      {viewBuckets.map((b) => {
        // 分数模式下只展示有内容的分档，以及紧邻最高/最低分档的空档，避免 21 个空分组把页面撑爆
        if (mode === 'score' && b.ids.length === 0) {
          if (b.key === NONE_KEY) return null
          const t = Number(b.label)
          if (!tierBounds) return null
          if (t > tierBounds.max + 1 || t < tierBounds.min - 1) return null
        }
        const list = b.ids.map((id) => byId.get(id)).filter((x): x is Game => Boolean(x))
        const active = Boolean(drag) && drop?.key === b.key
        const hint = dropHint(b)
        return (
          <section key={b.key} className={mode === 'score' && list.length === 0 ? 'mt-2' : 'mt-9'}>
            <div className="flex items-center gap-3">
              {b.color ? (
                <span className="font-display text-[30px] leading-none" style={{ color: b.color }}>
                  {b.label}
                </span>
              ) : (
                <span className="font-display text-[24px] leading-none text-white/80 tabular-nums">
                  {b.label}
                </span>
              )}
              {b.sub ? <span className="text-[13px] text-white/70">{b.sub}</span> : null}
              <span className="text-[11.5px] text-white/30">{list.length} 款</span>
              {hint ? (
                <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10.5px] text-gold">
                  {hint}
                </span>
              ) : null}
              <div
                className={`ml-2 h-px flex-1 transition-colors ${
                  active ? 'bg-gold/50' : 'bg-white/[0.08]'
                }`}
              />
            </div>

            <div
              data-drop-zone={b.key}
              onDragOver={(e) => dragOverZone(e, b.key)}
              onDrop={(e) => e.preventDefault()}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return
                if (drop?.key === b.key && drag) setDropTarget(null)
              }}
              className={`mt-4 rounded-xl transition-colors ${
                active ? 'bg-gold/[0.05] ring-1 ring-gold/25' : ''
              } ${mode === 'score' && list.length === 0 ? 'mt-1.5' : ''}`}
            >
              {list.length === 0 ? (
                <div className="flex min-h-[36px] items-center gap-2 px-3 py-1.5 text-[11.5px] text-white/25">
                  <span className="h-px w-4 bg-white/15" />
                  {mode === 'score' ? '这一档还没有游戏，拖一张过来就改成这个分' : '这个等级还没有游戏，拖一张卡片过来就能加进来'}
                </div>
              ) : (
                <div className={`flex flex-wrap ${CARD_GAP[density]}`}>
                  {list.map((game) => {
                    const isDragging = drag?.id === game.id
                    const showBefore = active && drop?.anchorId === game.id && !drop.after
                    const showAfter = active && drop?.anchorId === game.id && drop.after
                    return (
                      <div key={game.id} className="relative">
                        {showBefore ? (
                          <span className="absolute -left-2 top-0 z-10 h-full w-[3px] rounded bg-gold" />
                        ) : null}
                        {showAfter ? (
                          <span className="absolute -right-2 top-0 z-10 h-full w-[3px] rounded bg-gold" />
                        ) : null}
                        <div
                          data-testid="rank-card"
                          data-rank-id={game.id}
                          data-rank-bucket={b.key}
                          draggable
                          onDragStart={(e) => dragStart(e, game.id, b.key)}
                          onDragOver={(e) => dragOverCard(e, game.id, b.key, b.ids)}
                          onDrop={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                          }}
                          onDragEnd={finishDrag}
                          onClickCapture={(e) => {
                            if (drag) {
                              e.preventDefault()
                              e.stopPropagation()
                              cancelDrag()
                            }
                          }}
                          className={`drag-card relative cursor-grab rounded-[9px] transition-opacity ${CARD_WIDTH[density]} ${
                            isDragging ? 'opacity-30' : ''
                          }`}
                        >
                          <GameCard game={game} density={density} onOpen={onOpen} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
