import { useEffect, useRef, useState } from 'react'
import type { CoverResult } from '../types'
import { CoverCropper } from './CoverCropper'
import { Button, Cover, IconExternal, IconSearch, Modal } from './ui'

const thumbCache = new Map<string, string>()

/** 默认关键词：游戏名 + 平台名 + 游戏封面，三者都要才搜得准 */
function defaultKeyword(name: string, platform?: string): string {
  return [name.trim(), (platform || '').trim(), '游戏封面'].filter(Boolean).join(' ')
}

function Thumb({ item }: { item: CoverResult }) {
  const [src, setSrc] = useState<string | null>(thumbCache.get(item.thumb) ?? null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    if (thumbCache.has(item.thumb)) {
      setSrc(thumbCache.get(item.thumb)!)
      return
    }
    setFailed(false)
    window.api?.proxyImage(item.thumb).then((r) => {
      if (!alive) return
      if (r?.dataUrl) {
        thumbCache.set(item.thumb, r.dataUrl)
        setSrc(r.dataUrl)
      } else {
        setFailed(true)
      }
    })
    return () => {
      alive = false
    }
  }, [item.thumb])

  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#141419] text-[11px] text-white/30">
      图片加载失败
      </div>
    )
  }
  if (!src) {
    return <div className="h-full w-full animate-pulse bg-white/[0.05]" />
  }
  return (
    <img
      src={src}
      alt={item.title || '百度图片'}
      draggable={false}
      className="h-full w-full object-cover transition-opacity duration-200 group-hover:opacity-95"
    />
  )
}

export function CoverPickerModal({
  open,
  gameName,
  platform,
  currentCover,
  onClose,
  onPick,
  notify,
}: {
  open: boolean
  gameName: string
  platform?: string
  currentCover: string | null
  onClose: () => void
  onPick: (file: string) => void
  notify: (msg: string, kind?: 'ok' | 'err') => void
}) {
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState<CoverResult[]>([])
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState<string | null>(null)
  /** 选中的图先拿回底图，进裁剪编辑器再落盘 */
  const [cropSrc, setCropSrc] = useState<string | null>(null)

  /** 请求序号：慢网下旧请求后到，不能盖掉新一轮的结果 */
  const seqRef = useRef(0)

  async function runSearch(kw: string, targetPage: number, append: boolean) {
    if (!kw) {
      setError('请先输入游戏名称或搜索关键词')
      return
    }
    const my = seqRef.current + 1
    seqRef.current = my
    if (append) setLoadingMore(true)
    else setLoading(true)
    setError(null)
    if (!window.api) {
      setError('封面搜索需要在桌面端应用内使用')
      setLoading(false)
      setLoadingMore(false)
      return
    }
    const r = await window.api.searchCovers(kw, targetPage)
    if (my !== seqRef.current) return
    setLoading(false)
    setLoadingMore(false)
    if (r.error) {
      setError(
        r.error === 'blocked'
          ? '百度暂时限制了自动请求，可以稍后重试，或点击「在百度图片网页中挑选」。'
          : `百度图片搜索失败：${r.error}`,
      )
      return
    }
    setResults((prev) => {
      if (!append) return r.items
      const seen = new Set(prev.map((p) => p.thumb))
      return [...prev, ...r.items.filter((i) => !seen.has(i.thumb))]
    })
    setPage(targetPage)
    setTotal(r.total)
  }

  useEffect(() => {
    if (!open) return
    const kw = defaultKeyword(gameName, platform)
    setKeyword(kw)
    setResults([])
    setPage(0)
    setError(null)
    setCropSrc(null)
    if (gameName.trim()) runSearch(kw, 0, false)
    else setError('先填写游戏名称，再搜索封面')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, gameName, platform])

  const applyCover = async (item: CoverResult) => {
    if (!window.api || applying) return
    const url = item.full || item.thumb
    setApplying(url)
    const r = await window.api.readCoverImage(url)
    setApplying(null)
    if (r?.dataUrl) {
      setCropSrc(r.dataUrl)
      return
    }
    // 取不回底图时退回老路子，至少先把封面存下来
    const fallback = await window.api.saveCoverFromUrl(url)
    if (fallback.file) onPick(fallback.file)
    else notify(fallback.error || r?.error || '封面保存失败，换一张试试', 'err')
  }

  return (
    <Modal open={open} onClose={onClose} width="max-w-[1020px]" z="z-[60]">
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.07] px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="text-[15.5px] font-semibold">百度图片搜索封面</h2>
          <p className="mt-0.5 truncate text-[11.5px] text-muted">
            鼠标移到图片上点「设为封面」，然后拖动画面调整裁剪位置和大小
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2 px-5 py-3">
        <div className="relative flex-1">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runSearch(keyword.trim(), 0, false)
            }}
            placeholder="游戏名 + 平台 + 封面，例如：黑神话 悟空 PC 游戏封面"
            spellCheck={false}
            className="h-9 w-full rounded-lg border border-line bg-panel px-9 text-[13px] text-ink outline-none placeholder:text-white/25 focus:border-gold/50"
          />
        </div>
        <Button variant="primary" size="md" onClick={() => runSearch(keyword.trim(), 0, false)}>
          搜索
        </Button>
        <Button
          variant="ghost"
          size="md"
          onClick={() => {
            const kw = keyword.trim()
            if (!kw) {
              notify('先输入关键词', 'err')
              return
            }
            window.api?.openBaiduPage(kw)
            notify('已打开百度图片网页，鼠标移到图片上点「设为封面」即可')
          }}
          title="打开真实百度图片网页，鼠标移到图片上点「设为封面」"
        >
          <IconExternal className="h-4 w-4" />
          网页中挑选
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        {currentCover ? (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11.5px] text-muted">
            当前封面
            <Cover file={currentCover} name={gameName} className="h-10 w-[66px]" />
            <span>点任意图片上的「设为封面」即可替换</span>
          </div>
        ) : null}

        {error ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#5a3a3a]/60 bg-[#1b1416]/40 py-14 text-center">
            <p className="max-w-[520px] text-[12.5px] leading-relaxed text-[#e2b0ac]">{error}</p>
            {keyword.trim() ? (
              <Button
                variant="ghost"
                size="sm"
                className="mt-4"
                onClick={() => runSearch(keyword.trim(), 0, false)}
              >
                重试
              </Button>
            ) : null}
          </div>
        ) : loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="aspect-[2/3] animate-pulse rounded-lg bg-white/[0.05]" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-muted">没有搜到结果，换个关键词试试</div>
        ) : (
          <>
            <div className="mb-2 flex items-center justify-between text-[11.5px] text-muted">
              <span>百度图片 · 约 {total || results.length} 张结果</span>
              <span>鼠标移到图片上 → 点「设为封面」</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {results.map((item, i) => (
                <div
                  key={item.thumb + i}
                  onContextMenu={(e) => e.preventDefault()}
                  data-testid="cover-tile"
                  className="group relative aspect-[2/3] overflow-hidden rounded-lg border border-white/[0.08] bg-[#0e0e12] transition-colors hover:border-gold/60"
                  title={item.title || '百度图片'}
                >
                  <Thumb item={item} />
                  <button
                    type="button"
                    onClick={() => applyCover(item)}
                    className="absolute inset-x-2 bottom-2 hidden h-8 items-center justify-center rounded-md bg-gold text-[12px] font-semibold text-[#15130c] shadow-[0_6px_18px_rgba(0,0,0,0.5)] transition-colors hover:bg-[#f1d284] group-hover:flex"
                  >
                    设为封面
                  </button>
                  {applying === (item.full || item.thumb) ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gold border-t-transparent" />
                      <span className="text-[11px] text-white/80">载入原图…</span>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                disabled={loadingMore}
                onClick={() => runSearch(keyword.trim(), page + 1, true)}
              >
                {loadingMore ? '加载中…' : '加载更多'}
              </Button>
            </div>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.07] px-5 py-3 text-[11.5px] text-muted">
        <span>图片会下载到本地保存，之后原链接失效也不影响显示</span>
        <span className="hidden sm:inline">点「设为封面」后可拖动、缩放调整裁剪</span>
      </div>

      <CoverCropper
        open={!!cropSrc}
        src={cropSrc}
        gameName={gameName}
        onCancel={() => setCropSrc(null)}
        onDone={(file) => {
          setCropSrc(null)
          onPick(file)
        }}
        notify={notify}
      />
    </Modal>
  )
}
