// Reactive reduced-motion decision for UI classes. The rain driver makes the same decision
// internally for the canvas loop; this hook only drives CSS (`tm-reduced`) and ARIA hints.
import { useEffect, useState } from 'react'
import type { ReducedMotionSetting } from '../../shared/config.ts'

function systemPrefersReduced(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function useReducedMotion(setting: ReducedMotionSetting): boolean {
  const [system, setSystem] = useState<boolean>(systemPrefersReduced)
  useEffect(() => {
    if (setting !== 'system') return undefined
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined
    let mq: MediaQueryList
    try {
      mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    } catch {
      return undefined
    }
    const onChange = (): void => setSystem(mq.matches)
    setSystem(mq.matches)
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    return undefined
  }, [setting])
  if (setting === 'on') return true
  if (setting === 'off') return false
  return system
}
