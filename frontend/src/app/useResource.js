import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Small async loader with explicit loading/ready/error states and a retry
 * counter. Keeps previously loaded data visible while a retry is in flight so
 * the seat map does not disappear during a conflict refresh.
 */
export function useResource(loader, deps) {
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({
    status: 'loading',
    data: null,
    error: null,
    refreshing: false,
  })

  useEffect(() => {
    let active = true
    setState((previous) => ({
      status: previous.data == null ? 'loading' : 'ready',
      data: previous.data,
      error: null,
      refreshing: previous.data != null,
    }))

    Promise.resolve()
      .then(() => loaderRef.current())
      .then((data) => {
        if (!active) return
        setState({ status: 'ready', data, error: null, refreshing: false })
      })
      .catch((error) => {
        if (!active) return
        setState((previous) => ({
          status: previous.data == null ? 'error' : 'ready',
          data: previous.data,
          error,
          refreshing: false,
        }))
      })

    return () => {
      active = false
    }
    // The caller owns the dependency list; attempt forces a refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  return { ...state, retry }
}
