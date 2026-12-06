import { useEffect, useRef, useState } from 'react'

import { parseInstant } from '../lib/time.js'

/** Default monotonic reference; wall-clock changes cannot move a countdown. */
export function performanceNow() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * Count down to `expiresAt` using the server's clock as the anchor.
 *
 * `serverTime` is sampled by the API response. We pair it with `performance.now`
 * so a wrong or adjusted client clock cannot extend or shorten a hold. The
 * server still decides validity for every action; this only drives the display
 * and disables controls once the countdown reaches zero.
 */
export function useServerCountdown({
  expiresAt,
  serverTime,
  now = performanceNow,
  tickMs = 250,
} = {}) {
  const anchorRef = useRef(null)
  const [serverNow, setServerNow] = useState(() => parseInstant(serverTime))

  useEffect(() => {
    const anchor = parseInstant(serverTime)
    anchorRef.current = { anchor, perf: now() }
    setServerNow(anchor)
  }, [serverTime, now])

  useEffect(() => {
    const id = setInterval(() => {
      const current = anchorRef.current
      if (!current || Number.isNaN(current.anchor)) return
      setServerNow(current.anchor + (now() - current.perf))
    }, tickMs)
    return () => clearInterval(id)
  }, [serverTime, now, tickMs])

  const expires = parseInstant(expiresAt)
  const valid = Number.isFinite(expires) && Number.isFinite(serverNow)
  const remainingMs = valid ? Math.max(0, expires - serverNow) : 0

  return {
    serverNow,
    remainingMs,
    valid,
    expired: valid && remainingMs <= 0,
  }
}
