import { useEffect, useState } from 'react'

const serviceMessages = {
  checking: 'Checking service connection…',
  ready: 'Connected to the booking service.',
  unavailable: 'The booking service is unavailable. Refresh the page to retry.',
}

export default function App() {
  const [service, setService] = useState('checking')

  useEffect(() => {
    let active = true

    async function checkService() {
      try {
        const response = await fetch('/api/health/', { cache: 'no-store' })
        const health = response.ok ? await response.json() : null
        if (active) {
          setService(health?.database === 'ok' ? 'ready' : 'unavailable')
        }
      } catch {
        if (active) {
          setService('unavailable')
        }
      }
    }

    checkService()
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="welcome">
      <h1>CineSeat</h1>
      <p role="status">{serviceMessages[service]}</p>
    </main>
  )
}
