import { useEffect, useState } from 'react'
import type { Density } from '../types'

export const DENSITY_KEY = 'gameshelf:density'

export function readDensity(): Density {
  try {
    const v = window.localStorage.getItem(DENSITY_KEY)
    if (v === 'sm' || v === 'md' || v === 'lg') return v
  } catch {
    /* 忽略 */
  }
  return 'md'
}

/** 游戏库与我的排行共用同一个密度设置，切换后互相记忆 */
export function useDensity() {
  const [density, setDensity] = useState<Density>(readDensity)

  useEffect(() => {
    try {
      window.localStorage.setItem(DENSITY_KEY, density)
    } catch {
      /* 忽略 */
    }
  }, [density])

  return [density, setDensity] as const
}
