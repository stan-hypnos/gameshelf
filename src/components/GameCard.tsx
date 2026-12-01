import type { Density } from '../types'
import type { Game } from '../types'
import { formatScore } from '../lib/utils'
import { Cover, GradeBadge } from './ui'

const NAME_SIZE: Record<Density, string> = {
  sm: 'text-[11.5px]',
  md: 'text-[13px]',
  lg: 'text-[13.5px]',
}

const SUB_SIZE: Record<Density, string> = {
  sm: 'text-[10.5px]',
  md: 'text-[11px]',
  lg: 'text-[11.5px]',
}

export function GameCard({
  game,
  onOpen,
  density = 'md',
  className = '',
}: {
  game: Game
  onOpen: (id: string) => void
  density?: Density
  className?: string
}) {
  const compact = density === 'sm'

  return (
    <button
      type="button"
      data-testid="game-card"
      data-game-name={game.name}
      data-density={density}
      onClick={() => onOpen(game.id)}
      className={`group block w-full text-left outline-none ${className}`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[9px] border border-white/[0.07] bg-panel transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-gold/35 group-hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] group-focus-visible:border-gold/60">
        <Cover
          file={game.cover}
          name={game.name}
          rounded="rounded-none"
          className="h-full w-full"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/0 to-black/10" />

        {game.grade ? (
          <div className={compact ? 'absolute left-1 top-1 scale-[0.82] origin-top-left' : 'absolute left-1.5 top-1.5'}>
            <GradeBadge grade={game.grade} size={compact ? 'sm' : 'md'} />
          </div>
        ) : null}

        {game.completed ? (
          <div
            className={`absolute rounded border border-[#3f6b4f]/60 bg-[#12251a]/90 font-medium tracking-wide text-[#8fd7a6] ${
              compact
                ? 'right-1 top-1 px-1 py-[1px] text-[9px]'
                : 'right-1.5 top-1.5 px-1.5 py-[3px] text-[10px]'
            }`}
          >
            {compact ? '通' : '通关'}
          </div>
        ) : null}

        {density !== 'sm' ? (
          <div className="absolute bottom-1.5 left-2 right-2 flex items-end justify-between">
            <span className="rounded bg-black/45 px-1.5 py-0.5 text-[11px] tabular-nums text-white/85 backdrop-blur-sm">
              {game.score == null ? '未评分' : formatScore(game.score)}
            </span>
          </div>
        ) : game.score != null ? (
          <div className="absolute bottom-1 right-1 rounded bg-black/50 px-1 text-[9.5px] tabular-nums text-white/80 backdrop-blur-sm">
            {formatScore(game.score)}
          </div>
        ) : null}
      </div>

      <div className={compact ? 'mt-1 px-0.5' : 'mt-1.5 px-0.5'}>
        <div
          className={`truncate font-medium leading-snug text-ink ${NAME_SIZE[density]}`}
          title={game.name}
        >
          {game.name}
        </div>
        {density === 'lg' ? (
          <div className={`mt-0.5 flex items-center justify-between gap-2 text-muted ${SUB_SIZE[density]}`}>
            <span className="truncate">
              {[game.platform, game.genre].filter(Boolean).join(' · ') || '未设置'}
            </span>
          </div>
        ) : density === 'md' ? (
          <div className={`mt-0.5 truncate text-muted ${SUB_SIZE[density]}`}>
            {[game.platform, game.genre].filter(Boolean).join(' · ') || '未设置'}
          </div>
        ) : null}
      </div>
    </button>
  )
}
