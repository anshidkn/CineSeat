import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

if (!HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = () => {}
}

// jsdom implements scrollTo only as a "not implemented" warning; route changes
// call it for focus management, so replace it with a no-op in tests.
window.scrollTo = () => {}

if (!window.matchMedia) {
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })
}

if (!globalThis.crypto?.randomUUID) {
  let counter = 0
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      ...(globalThis.crypto ?? {}),
      randomUUID: () => `test-request-${++counter}`,
    },
  })
}

// jsdom has no blob preview URLs; stub them for upload previews.
if (!globalThis.URL.createObjectURL) {
  let blobCounter = 0
  globalThis.URL.createObjectURL = () => `blob:test-preview-${++blobCounter}`
  globalThis.URL.revokeObjectURL = () => {}
}
