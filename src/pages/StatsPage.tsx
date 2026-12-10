import { GRADES } from '../constants'
import { compareName, formatDate, formatScore } from '../lib/utils'
import type { Game } from '../types'
import { Button, Cover, GradeBadge, IconPlus } from '../components/ui'

function pct(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function last12Months(now = new Date()): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = []
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    out.push({ key: monthKey(d), label: `${d.getMonth() + 1}月` })
  }
  return out
}

const SCORE_BUCKETS = [
  { label: '≤5.9', min: 0, max: 5.99 },
  { label: '6.0–6.9', min: 6, max: 6.99 },
  { label: '7.0–7.9', min: 7, max: 7.99 },
  { label: '8.0–8.9', min: 8, max: 8.99 },
  { label: '9.0–9.9', min: 9, max: 9.99 },
  { label: '10', min: 10, max: 10 },
]

export function StatsPage({
  games,
  onOpen,
  onAdd,
}: {
  games: Game[]
  onOpen: (id: string) => void
  onAdd: () => void
}) {
  const total = games.length
  const completed = games.filter((g) => g.completed).length
  const uncompleted = total - completed
  const rated = games.filter((g) => g.score != null)
  const avgScore = rated.length
    ? rated.reduce((s, g) => s + (g.score as number), 0) / rated.length
    : null
  const graded = games.filter((g) => g.grade).length

  const now = new Date()
  const thisMonthKey = monthKey(now)
  const addedThisMonth = games.filter((g) => monthKey(new Date(g.createdAt)) === thisMonthKey).length
  const addedLast30 = games.filter((g) => g.createdAt >= now.getTime() - 30 * 86400000).length

  const gradeRows = GRADES.map((g) => ({
    key: g.key,
    label: `${g.key} · ${g.label}`,
    color: g.color,
    count: games.filter((x) => x.grade === g.key).length,
  }))
  const ungradedCount = games.filter((g) => !g.grade).length

  const platformMap = new Map<string, number>()
  const genreMap = new Map<string, number>()
  for (const g of games) {
    const p = g.platform || '未填写'
    const t = g.genre || '未填写'
    platformMap.set(p, (platformMap.get(p) || 0) + 1)
    genreMap.set(t, (genreMap.get(t) || 0) + 1)
  }
  const platformRows = [...platformMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
    .map(([label, count]) => ({ key: label, label, count, color: '#e9c46a' }))
  const allGenreRows = [...genreMap.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
    .map(([label, count]) => ({ key: label, label, count, color: '#5bc8d6' }))
  const genreRows = allGenreRows.slice(0, 8)
  const genreRest = allGenreRows.slice(8)

  const scoreRows = SCORE_BUCKETS.map((b) => ({
    key: b.label,
    label: b.label,
    count: rated.filter((g) => (g.score as number) >= b.min && (g.score as number) <= b.max).length,
    color: b.min >= 9 ? '#e9c46a' : b.min >= 8 ? '#ef8354' : b.min >= 7 ? '#5bc8d6' : '#6f6f7c',
  }))

  const months = last12Months(now)
  const monthCounts = months.map((m) => ({
    ...m,
    count: games.filter((g) => monthKey(new Date(g.createdAt)) === m.key).length,
  }))
  const monthMax = Math.max(1, ...monthCounts.map((m) => m.count))

  const topRated = [...games]
    .filter((g) => g.score != null)
    .sort((a, b) => (b.score as number) - (a.score as number) || compareName(a.name, b.name))
    .slice(0, 5)
  const recent = [...games].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5)
  const incomplete = [...games]
    .map((g) => ({
      game: g,
      missing: [
        g.cover ? null : '封面',
        g.score == null ? '评分' : null,
        g.grade ? null : '等级',
        (g.thoughts || '').trim() ? null : '感想',
        g.platform && g.genre ? null : '平台/类型',
      ].filter((x): x is string => Boolean(x)),
    }))
    .filter((x) => x.missing.length > 0)
    .sort((a, b) => b.game.createdAt - a.game.createdAt)
    .slice(0, 6)

  const coverCount = games.filter((g) => g.cover).length
  const health = [
    { label: '封面', n: coverCount, d: total },
    { label: '评分', n: rated.length, d: total },
    { label: '等级', n: graded, d: total },
    { label: '感想', n: games.filter((g) => (g.thoughts || '').trim()).length, d: total },
  ]

  if (!total) {
    return (
      <div className="pb-16">
        <h1 className="text-[27px] font-semibold leading-none tracking-tight">数据看板</h1>
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.015] py-24 text-center">
          <p className="text-[15px] text-ink">还没有可统计的数据</p>
          <p className="mt-1 text-[12.5px] text-muted">先记录几款游戏，这里会自动生成口味、平台、评分和收录节奏</p>
          <Button variant="primary" className="mt-5" onClick={onAdd}>
            <IconPlus className="h-4 w-4" />
            添加游戏
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[27px] font-semibold leading-none tracking-tight">数据看板</h1>
          <p className="mt-2 text-[12.5px] text-muted">
            基于本机 {total} 条款目实时计算 · 更新至 {formatDate(now.getTime()).slice(0, 10)}
          </p>
        </div>
      </div>

      {/* KPI */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="库内游戏" value={String(total)} note="款" sub={`本月新增 ${addedThisMonth} 款 · 近 30 天 ${addedLast30} 款`} />
        <Kpi
          label="已通关"
          value={String(completed)}
          note="款"
          sub={`通关率 ${pct(completed, total)}%（按库内记录计算）`}
          accent="#8fd7a6"
        />
        <Kpi
          label="平均评分"
          value={avgScore == null ? '—' : avgScore.toFixed(1)}
          note="/ 10"
          sub={rated.length ? `已评分 ${rated.length} 款，占 ${pct(rated.length, total)}%` : '还没有评过分的游戏'}
        />
        <Kpi
          label="待通关"
          value={String(uncompleted)}
          note="款"
          sub={uncompleted ? `占库存 ${pct(uncompleted, total)}%，都是还没打完的` : '全部通关，库里没有存货'}
          accent="#ef8354"
        />
      </div>

      {/* 分布 */}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <Panel title="评级分布" desc="S/A/B/C/D 的档位构成，直接反映你的评判尺度">
          <BarList rows={gradeRows} total={total} extra={{ label: '未评级', count: ungradedCount, color: '#4a4a55' }} />
        </Panel>

        <Panel title="平台分布" desc="你主要在哪台机器上玩">
          <BarList rows={platformRows} total={total} />
        </Panel>

        <Panel title="类型偏好" desc="哪类玩法最容易进你的库（前 8 类）">
          <BarList rows={genreRows} total={total} />
          {genreRest.length ? (
            <div className="mt-2.5 text-[10.5px] text-white/30">
              还有 {genreRest.length} 个类型，共 {genreRest.reduce((s, r) => s + r.count, 0)} 款
            </div>
          ) : null}
        </Panel>

        <Panel title="评分分布" desc={avgScore == null ? '打分集中在哪个区间' : `打分集中在哪个区间 · 平均 ${avgScore.toFixed(1)}`}>
          <BarList rows={scoreRows} total={rated.length} hidePct unit="款已评分" />
        </Panel>
      </div>

      {/* 收录节奏 */}
      <div className="mt-3 rounded-2xl border border-line bg-panel/70 p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[14.5px] font-semibold">收录节奏（近 12 个月）</h2>
            <p className="mt-1 text-[11.5px] text-muted">按添加时间统计，看你是哪几个月集中入库</p>
          </div>
          <div className="flex items-center gap-4 text-[11.5px] text-muted">
            <span>
              最高 <span className="tabular-nums text-ink">{Math.max(...monthCounts.map((m) => m.count))}</span> 款/月
            </span>
            <span>
              近 12 个月 <span className="tabular-nums text-ink">{monthCounts.reduce((s, m) => s + m.count, 0)}</span> 款
            </span>
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-end gap-1.5" style={{ height: 120 }}>
            {monthCounts.map((m) => (
              <div
                key={m.key}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                title={`${m.key} · ${m.count} 款`}
              >
                <span className="text-[10.5px] tabular-nums text-muted">{m.count || ''}</span>
                <div
                  className="mx-auto w-full max-w-[46px] rounded-t-[3px] bg-gradient-to-t from-gold/20 to-gold/75"
                  style={{ height: `${m.count ? Math.round((m.count / monthMax) * 92) : 1}px` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5">
            {monthCounts.map((m) => (
              <span key={m.key} className="min-w-0 flex-1 text-center text-[10px] text-white/30">
                {m.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 三栏列表 */}
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Panel title="评分最高" desc="按分数排序的前 5 款">
          {topRated.length ? (
            <ul className="mt-1 divide-y divide-white/[0.05]">
              {topRated.map((g, i) => (
                <li key={g.id}>
                  <button
                    onClick={() => onOpen(g.id)}
                    className="flex w-full items-center gap-2.5 py-2 text-left transition-colors hover:text-gold"
                  >
                    <span className="w-3.5 shrink-0 text-[11px] tabular-nums text-white/25">{i + 1}</span>
                    <Cover file={g.cover} name={g.name} rounded="rounded-[4px]" className="h-8 w-6 shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{g.name}</span>
                    {g.grade ? <GradeBadge grade={g.grade} size="sm" /> : null}
                    <span className="shrink-0 text-[12px] tabular-nums text-gold">{formatScore(g.score)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Hint>还没有评分的游戏</Hint>
          )}
        </Panel>

        <Panel title="最近收录" desc="最近添加的 5 款">
          {recent.length ? (
            <ul className="mt-1 divide-y divide-white/[0.05]">
              {recent.map((g) => (
                <li key={g.id}>
                  <button
                    onClick={() => onOpen(g.id)}
                    className="flex w-full items-center gap-2.5 py-2 text-left transition-colors hover:text-gold"
                  >
                    <Cover file={g.cover} name={g.name} rounded="rounded-[4px]" className="h-8 w-6 shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{g.name}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted">
                      {formatDate(g.createdAt).slice(0, 10)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Hint>还没有收录记录</Hint>
          )}
        </Panel>

        <Panel title="需要补全" desc="缺封面 / 评分 / 等级 / 感想 / 平台类型的条目">
          {incomplete.length ? (
            <ul className="mt-1 divide-y divide-white/[0.05]">
              {incomplete.map(({ game, missing }) => (
                <li key={game.id}>
                  <button
                    onClick={() => onOpen(game.id)}
                    className="flex w-full items-center gap-2.5 py-2 text-left transition-colors hover:text-gold"
                  >
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{game.name}</span>
                    <span className="flex shrink-0 flex-wrap justify-end gap-1">
                      {missing.map((m) => (
                        <span
                          key={m}
                          className="rounded border border-gold/25 bg-gold/[0.07] px-1 py-[1px] text-[10px] text-[#d9c79b]"
                        >
                          {m}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Hint>条目都填全了，很干净</Hint>
          )}
        </Panel>
      </div>

      {/* 完整度 */}
      <div className="mt-3 rounded-2xl border border-line bg-panel/70 p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[14.5px] font-semibold">资料完整度</h2>
            <p className="mt-1 text-[11.5px] text-muted">填得越全，统计和排行越准</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {health.map((h) => (
            <div key={h.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-muted">{h.label}</span>
                <span className="text-[13px] tabular-nums text-ink">{pct(h.n, h.d)}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-gold/50 to-gold"
                  style={{ width: `${pct(h.n, h.d)}%` }}
                />
              </div>
              <div className="mt-1.5 text-[10.5px] text-white/35">
                {h.n} / {h.d}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Kpi({
  label,
  value,
  note,
  sub,
  accent = '#e9c46a',
}: {
  label: string
  value: string
  note: string
  sub: string
  accent?: string
}) {
  return (
    <div className="rounded-2xl border border-line bg-panel/70 p-4">
      <div className="text-[11.5px] tracking-wide text-muted">{label}</div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="text-[30px] font-semibold leading-none tabular-nums" style={{ color: accent }}>
          {value}
        </span>
        <span className="text-[11.5px] text-white/35">{note}</span>
      </div>
      <div className="mt-2 text-[11px] leading-relaxed text-muted">{sub}</div>
    </div>
  )
}

function Panel({
  title,
  desc,
  children,
}: {
  title: string
  desc: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-2xl border border-line bg-panel/70 p-5">
      <h2 className="text-[14.5px] font-semibold">{title}</h2>
      <p className="mt-1 text-[11.5px] text-muted">{desc}</p>
      <div className="mt-4">{children}</div>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <div className="py-8 text-center text-[12px] text-white/30">{children}</div>
}

function BarList({
  rows,
  total,
  extra,
  hidePct = false,
  unit = '款',
}: {
  rows: { key: string; label: string; count: number; color: string }[]
  total: number
  extra?: { label: string; count: number; color: string }
  hidePct?: boolean
  unit?: string
}) {
  const all = extra ? [...rows, { key: '__extra', label: extra.label, count: extra.count, color: extra.color }] : rows
  const visible = all.filter((r) => r.count > 0)
  const max = Math.max(1, ...all.map((r) => r.count))

  if (!visible.length) return <Hint>暂无数据</Hint>

  return (
    <div className="space-y-2">
      {visible.map((r) => (
        <div key={r.key} className="flex items-center gap-2.5">
          <span className="w-[92px] shrink-0 truncate text-[11.5px] text-white/60" title={r.label}>
            {r.label}
          </span>
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.max(2, (r.count / max) * 100)}%`, backgroundColor: r.color }}
            />
          </div>
          <span className="w-8 shrink-0 text-right text-[11.5px] tabular-nums text-ink">{r.count}</span>
          {!hidePct ? (
            <span className="w-9 shrink-0 text-right text-[10.5px] tabular-nums text-white/30">
              {pct(r.count, total)}%
            </span>
          ) : null}
        </div>
      ))}
      {hidePct ? (
        <div className="pt-1 text-[10.5px] text-white/30">
          共 {total} {unit}
          {total ? '' : '，先给几款游戏打分'}
        </div>
      ) : null}
    </div>
  )
}
