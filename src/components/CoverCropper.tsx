import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, IconClose, Modal } from './ui'

/** 预览画布逻辑尺寸，2:3 与书架卡片同比例 */
const VW = 300
const VH = 450
/** 落盘尺寸：600×900，足够大图密度下依旧清晰 */
const OUT_W = 600
const OUT_H = 900
const MAX_ZOOM = 4

type CropState = {
  /** 刚好铺满画布的缩放比（cover） */
  base: number
  /** 整张图完整放进画布的缩放比（contain），缩放下限 */
  min: number
  scale: number
  ox: number
  oy: number
}

function clampOffsets(st: CropState, iw: number, ih: number) {
  const w = iw * st.scale
  const h = ih * st.scale
  // 比画布大：夹住边界，保证不留缝；比画布小：锁在轴上居中，不让人拖到一半悬空
  st.ox = w <= VW ? (VW - w) / 2 : Math.min(0, Math.max(VW - w, st.ox))
  st.oy = h <= VH ? (VH - h) / 2 : Math.min(0, Math.max(VH - h, st.oy))
}

export function CoverCropper({
  open,
  src,
  gameName,
  onCancel,
  onDone,
  notify,
}: {
  open: boolean
  src: string | null
  gameName?: string
  onCancel: () => void
  onDone: (file: string) => void
  notify: (msg: string, kind?: 'ok' | 'err') => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewRef = useRef<HTMLCanvasElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const stRef = useRef<CropState | null>(null)
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number; id: number } | null>(null)

  const [loaded, setLoaded] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [minRatio, setMinRatio] = useState(1)
  const [dragging, setDragging] = useState(false)
  const [applying, setApplying] = useState(false)

  const draw = useCallback(() => {
    const img = imgRef.current
    const st = stRef.current
    const c = canvasRef.current
    if (!img || !st) return
    if (c) {
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const cw = Math.round(VW * dpr)
      if (c.width !== cw || c.height !== Math.round(VH * dpr)) {
        c.width = cw
        c.height = Math.round(VH * dpr)
      }
      const ctx = c.getContext('2d')
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.imageSmoothingQuality = 'high'
        ctx.fillStyle = '#141414'
        ctx.fillRect(0, 0, VW, VH)
        ctx.drawImage(img, st.ox, st.oy, img.naturalWidth * st.scale, img.naturalHeight * st.scale)
      }
    }
    const p = previewRef.current
    if (p) {
      const pw = 84
      const ph = 126
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      if (p.width !== Math.round(pw * dpr)) {
        p.width = Math.round(pw * dpr)
        p.height = Math.round(ph * dpr)
      }
      const ctx = p.getContext('2d')
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.imageSmoothingQuality = 'high'
        ctx.fillStyle = '#141414'
        ctx.fillRect(0, 0, pw, ph)
        // 直接缩小预览画布，保证「书架效果」与最终裁切结果完全一致
        if (c && c.width) ctx.drawImage(c, 0, 0, pw, ph)
        else if (st) {
          const k = pw / VW
          ctx.drawImage(
            img,
            st.ox * k,
            st.oy * k,
            img.naturalWidth * st.scale * k,
            img.naturalHeight * st.scale * k,
          )
        }
      }
    }
  }, [])

  // 打开或换图时重新载入底图并复位
  useEffect(() => {
    if (!open || !src) return
    setLoaded(false)
    setZoom(1)
    setApplying(false)
    stRef.current = null
    imgRef.current = null
    const img = new Image()
    img.onload = () => {
      imgRef.current = img
      const base = Math.max(VW / img.naturalWidth, VH / img.naturalHeight)
      const min = Math.min(base, Math.min(VW / img.naturalWidth, VH / img.naturalHeight))
      stRef.current = {
        base,
        min,
        scale: base,
        ox: (VW - img.naturalWidth * base) / 2,
        oy: (VH - img.naturalHeight * base) / 2,
      }
      setMinRatio(min / base)
      setLoaded(true)
      requestAnimationFrame(draw)
    }
    img.onerror = () => {
      notify('这张图加载失败了，换一张试试', 'err')
      onCancel()
    }
    img.src = src
    return () => {
      img.onload = null
      img.onerror = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, src])

  useEffect(() => {
    if (loaded) draw()
  }, [loaded, draw])

  const zoomAt = useCallback(
    (nextScale: number, cx: number, cy: number) => {
      const st = stRef.current
      const img = imgRef.current
      if (!st || !img) return
      const s = Math.min(st.base * MAX_ZOOM, Math.max(st.min, nextScale))
      const k = s / st.scale
      st.ox = cx - (cx - st.ox) * k
      st.oy = cy - (cy - st.oy) * k
      st.scale = s
      clampOffsets(st, img.naturalWidth, img.naturalHeight)
      setZoom(s / st.base)
      draw()
    },
    [draw],
  )

  // 滚轮缩放：以指针位置为中心，比按钮缩放顺手得多
  useEffect(() => {
    const c = canvasRef.current
    if (!open || !c) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = c.getBoundingClientRect()
      if (!r.width || !r.height) return
      const cx = ((e.clientX - r.left) / r.width) * VW
      const cy = ((e.clientY - r.top) / r.height) * VH
      const st = stRef.current
      if (!st) return
      zoomAt(st.scale * Math.exp(-e.deltaY * 0.0015), cx, cy)
    }
    c.addEventListener('wheel', onWheel, { passive: false })
    return () => c.removeEventListener('wheel', onWheel)
  }, [open, zoomAt])

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (!st) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, ox: st.ox, oy: st.oy, id: e.pointerId }
    setDragging(true)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current
    const st = stRef.current
    const img = imgRef.current
    if (!d || !st || !img || d.id !== e.pointerId) return
    st.ox = d.ox + (e.clientX - d.x)
    st.oy = d.oy + (e.clientY - d.y)
    clampOffsets(st, img.naturalWidth, img.naturalHeight)
    draw()
  }

  const endDrag = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
  }

  const reset = () => {
    const st = stRef.current
    const img = imgRef.current
    if (!st || !img) return
    st.scale = st.base
    st.ox = (VW - img.naturalWidth * st.base) / 2
    st.oy = (VH - img.naturalHeight * st.base) / 2
    setZoom(1)
    draw()
  }

  /** 整张图完整放进封面框，会露出底色，但画面一点不丢 */
  const fitAll = () => {
    const st = stRef.current
    const img = imgRef.current
    if (!st || !img) return
    zoomAt(st.min, VW / 2, VH / 2)
  }

  const apply = async () => {
    const img = imgRef.current
    const st = stRef.current
    if (!img || !st || applying) return
    setApplying(true)
    try {
      const out = document.createElement('canvas')
      out.width = OUT_W
      out.height = OUT_H
      const ctx = out.getContext('2d')
      if (!ctx) throw new Error('画布不可用')
      ctx.imageSmoothingQuality = 'high'
      ctx.fillStyle = '#141414'
      ctx.fillRect(0, 0, OUT_W, OUT_H)
      const k = OUT_W / VW
      ctx.drawImage(img, st.ox * k, st.oy * k, img.naturalWidth * st.scale * k, img.naturalHeight * st.scale * k)
      const dataUrl = out.toDataURL('image/jpeg', 0.92)
      const r = await window.api?.saveCoverDataUrl(dataUrl)
      if (r?.file) {
        onDone(r.file)
      } else {
        notify(r?.error || '封面保存失败', 'err')
        setApplying(false)
      }
    } catch (e) {
      notify('封面保存失败：' + String((e as Error)?.message || e), 'err')
      setApplying(false)
    }
  }

  return (
    <Modal open={open} onClose={onCancel} width="max-w-[780px]" z="z-[80]">
      <div className="flex shrink-0 items-start justify-between border-b border-white/[0.07] px-6 py-4">
        <div>
          <h2 className="text-[16px] font-semibold">调整封面</h2>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {gameName ? `《${gameName}》` : ''}拖动图片选择位置，滚轮或滑杆缩放
          </p>
        </div>
        <button
          onClick={onCancel}
          aria-label="关闭"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white/[0.07] hover:text-ink"
        >
          <IconClose className="h-4 w-4" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5 sm:flex-row">
        <div className="flex flex-col items-center gap-2">
          <div
            className={`relative overflow-hidden rounded-xl border bg-[#141414] ${
              dragging ? 'cursor-grabbing border-gold/70' : 'cursor-grab border-line hover:border-gold/40'
            }`}
            style={{ width: VW, height: VH }}
          >
            <canvas
              ref={canvasRef}
              data-testid="crop-canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onDoubleClick={reset}
              className="block h-full w-full touch-none select-none"
              style={{ width: VW, height: VH }}
            />
            {!loaded ? (
              <div className="absolute inset-0 flex items-center justify-center text-[12px] text-muted">
                载入图片…
              </div>
            ) : null}
            {/* 三分线，帮助构图 */}
            {loaded ? (
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute left-1/3 top-0 h-full w-px bg-white/15" />
                <div className="absolute left-2/3 top-0 h-full w-px bg-white/15" />
                <div className="absolute left-0 top-1/3 h-px w-full bg-white/15" />
                <div className="absolute left-0 top-2/3 h-px w-full bg-white/15" />
              </div>
            ) : null}
          </div>
          <p className="text-[11px] text-muted">2 : 3 封面框 · 双击复位</p>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex items-start gap-4">
            <div className="shrink-0">
              <div className="overflow-hidden rounded-lg border border-line bg-[#141414]" style={{ width: 84, height: 126 }}>
                <canvas ref={previewRef} style={{ width: 84, height: 126 }} className="block" />
              </div>
              <p className="mt-1.5 text-center text-[10.5px] text-muted">书架效果</p>
            </div>
            <ul className="space-y-2 text-[12px] leading-relaxed text-muted">
              <li>· 按住图片拖动，调整取景位置</li>
              <li>· 滚轮缩放，或拖动下方滑杆</li>
              <li>· 往左能一直缩到看清整张图，也可以放大到 4 倍</li>
              <li>· 缩到小于铺满时两侧会露出深色底，画面一点不丢</li>
              <li>· 确认后按 600×900 存成 JPEG</li>
            </ul>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-muted">
              <span>缩放</span>
              <span className={`tabular-nums ${zoom < 0.999 ? 'text-gold' : 'text-ink'}`}>
                {zoom.toFixed(2)}×{zoom < 0.999 ? ' · 未铺满' : ''}
              </span>
            </div>
            <input
              type="range"
              data-testid="crop-zoom"
              min={minRatio}
              max={MAX_ZOOM}
              step="any"
              value={zoom}
              disabled={!loaded}
              onChange={(e) => {
                const st = stRef.current
                if (!st) return
                zoomAt(st.base * Number(e.target.value), VW / 2, VH / 2)
              }}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#e9c46a]"
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="soft" onClick={reset} disabled={!loaded} data-testid="crop-reset">
                铺满封面
              </Button>
              <Button variant="soft" onClick={fitAll} disabled={!loaded} data-testid="crop-fit">
                完整显示
              </Button>
            </div>
          </div>

          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            铺满适合绝大多数封面；实在不想切就缩到「未铺满」，整张留着，代价是露出深色底。
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.07] px-6 py-3.5">
        <Button variant="ghost" onClick={onCancel}>
          取消
        </Button>
        <Button variant="primary" onClick={apply} disabled={!loaded || applying} data-testid="crop-apply">
          {applying ? '保存中…' : '使用这张'}
        </Button>
      </div>
    </Modal>
  )
}