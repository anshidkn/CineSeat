import { useEffect, useRef, useState } from 'react'

import { useServerCountdown } from '../app/useServerCountdown.js'
import { formatDuration } from '../lib/time.js'

/**
 * Visible countdown driven by the server's `server_time` anchor. Announces only
 * at meaningful thresholds so screen readers are not interrupted every second.
 */
export function Countdown({
  expiresAt,
  serverTime,
  label = 'Time left to confirm',
  now,
  onExpire,
}) {
  const { remainingMs, expired, valid } = useServerCountdown({ expiresAt, serverTime, now })
  const [announcement, setAnnouncement] = useState('')
  const stageRef = useRef(0)
  const onExpireRef = useRef(onExpire)
  onExpireRef.current = onExpire

  useEffect(() => {
    stageRef.current = 0
    setAnnouncement('')
  }, [expiresAt, serverTime])

  useEffect(() => {
    if (!valid) return
    const seconds = Math.ceil(remainingMs / 1000)
    if (seconds <= 0 && stageRef.current < 3) {
      stageRef.current = 3
      setAnnouncement('Hold expired. Choose your seats again.')
      onExpireRef.current?.()
    } else if (seconds <= 10 && stageRef.current < 2) {
      stageRef.current = 2
      setAnnouncement('Ten seconds left.')
    } else if (seconds <= 60 && stageRef.current < 1) {
      stageRef.current = 1
      setAnnouncement('One minute left.')
    }
  }, [remainingMs, valid])

  return (
    <div className="cs-countdown" data-expired={expired ? 'true' : 'false'}>
      <span className="cs-countdown__label">{label}</span>
      <span className="cs-countdown__value" role="timer" aria-live="off">
        {formatDuration(remainingMs)}
      </span>
      <span className="cs-visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  )
}
