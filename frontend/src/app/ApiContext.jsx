import { createContext, useContext } from 'react'

const ApiContext = createContext(null)

export function ApiProvider({ api, children }) {
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
}

export function useApi() {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi must be used inside an ApiProvider')
  return api
}
