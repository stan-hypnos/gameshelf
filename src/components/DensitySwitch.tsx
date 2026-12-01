import type { Density } from '../types'
import { Segmented } from './ui'

export function DensitySwitch({
  value,
  onChange,
  className = '',
}: {
  value: Density
  onChange: (v: Density) => void
  className?: string
}) {
  return (
    <Segmented<Density>
      value={value}
      onChange={onChange}
      options={[
        { value: 'sm', label: '小图' },
        { value: 'md', label: '中图' },
        { value: 'lg', label: '大图' },
      ]}
      className={className}
    />
  )
}
