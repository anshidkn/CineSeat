import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { createTestApi } from '../test/testApi.js'
import { renderApp } from '../test/renderApp.jsx'

function imageFile(name = 'poster.png', type = 'image/png', bytes = 1_000) {
  return new File([new Uint8Array(bytes)], name, { type })
}

function zone(label) {
  return screen.getByRole('button', { name: label })
}

function hiddenInput(label) {
  return within(zone(label)).container ?? null
}

function dropOn(target, file) {
  const dataTransfer = {
    files: file ? [file] : [],
    items: [],
    types: ['Files'],
  }
  fireEvent.dragEnter(target, { dataTransfer })
  fireEvent.drop(target, { dataTransfer })
}

async function openMovieEditor() {
  const user = userEvent.setup()
  expect(await screen.findByText('Film A')).toBeInTheDocument()
  await user.click(screen.getAllByRole('button', { name: /^Edit movie artwork for / })[0])
  return (await screen.findByRole('heading', { name: /^Artwork · Film A$/ })).closest('section')
}

describe('artwork editor upload slots', () => {
  it('opens the movie editor with empty dropzones for poster and banner', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/admin' })

    const editor = await openMovieEditor()
    expect(editor).toBeInTheDocument()

    for (const label of ['Upload movie poster', 'Upload movie banner']) {
      const slot = within(editor).getByRole('button', { name: label })
      expect(slot).toBeInTheDocument()
      expect(slot).toHaveAttribute('data-state', 'empty')
    }
    expect(within(editor).getAllByText('Drag & drop, or browse')).toHaveLength(2)
    expect(within(editor).getByRole('button', { name: 'Save artwork' })).toBeDisabled()
  })

  it('accepts a dropped image, shows the preview, filename and pending chip', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/admin' })
    const user = userEvent.setup()

    const editor = await openMovieEditor()
    const posterZone = within(editor).getByRole('button', { name: 'Upload movie poster' })

    dropOn(posterZone, imageFile('lantern-poster.png', 'image/png', 2048))
    expect(posterZone).toHaveAttribute('data-state', 'filled')
    expect(within(posterZone).getByAltText('Movie poster preview')).toBeInTheDocument()
    expect(within(editor).getByText('lantern-poster.png')).toBeInTheDocument()
    expect(within(editor).getByText('2 KB')).toBeInTheDocument()
    expect(within(editor).getByText('New image')).toBeInTheDocument()
    expect(within(posterZone).getByRole('button', { name: 'Replace image' })).toBeInTheDocument()
    expect(within(posterZone).getByRole('button', { name: 'Remove' })).toBeInTheDocument()

    const save = within(editor).getByRole('button', { name: 'Save artwork' })
    await user.click(save)
    expect(await within(editor).findByText('Artwork saved. Customers see the new images immediately.')).toBeInTheDocument()
    expect(await api.listOperatorShows()).toEqual(
      expect.arrayContaining([expect.objectContaining({ poster_url: expect.stringContaining('/media/') })]),
    )
  })

  it('rejects invalid drops per slot and keeps saved artwork untouched', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/admin' })

    const editor = await openMovieEditor()
    const bannerZone = within(editor).getByRole('button', { name: 'Upload movie banner' })

    dropOn(bannerZone, imageFile('notes.txt', 'text/plain', 512))
    expect(
      await within(editor).findAllByText('Choose a non-empty JPEG, PNG or WebP image up to 5 MiB.'),
    ).toHaveLength(1)
    expect(bannerZone).toHaveAttribute('aria-invalid', 'true')
    expect(bannerZone).toHaveAttribute('data-state', 'empty')

    dropOn(bannerZone, imageFile('big.png', 'image/png', 6 * 1024 * 1024))
    expect(within(editor).queryAllByText('Choose a non-empty JPEG, PNG or WebP image up to 5 MiB.')).toHaveLength(1)

    expect(within(editor).getByRole('button', { name: 'Save artwork' })).toBeDisabled()
  })

  it('clears a pending selection with Remove and reselects via the hidden input', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/admin' })
    const user = userEvent.setup()

    const editor = await openMovieEditor()
    const posterZone = within(editor).getByRole('button', { name: 'Upload movie poster' })

    dropOn(posterZone, imageFile('first.png'))
    await user.click(within(posterZone).getByRole('button', { name: 'Remove' }))
    expect(posterZone).toHaveAttribute('data-state', 'empty')
    expect(within(editor).queryByText('first.png')).not.toBeInTheDocument()

    const input = document.querySelector('input[type="file"]')
    await user.upload(input, imageFile('second.png'))
    expect(within(editor).getByText('second.png')).toBeInTheDocument()
    expect(within(editor).getByRole('button', { name: 'Save artwork' })).toBeEnabled()
  })

  it('opens the picker with the keyboard and reports a failed save', async () => {
    const { api } = createTestApi({ faults: { artwork: [{ status: 503, code: 'storage_unavailable', message: 'Artwork storage is briefly unavailable.' }] } })
    renderApp(api, { route: '/admin' })
    const user = userEvent.setup()
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})

    const editor = await openMovieEditor()
    const posterZone = within(editor).getByRole('button', { name: 'Upload movie poster' })
    posterZone.focus()
    await user.keyboard('{Enter}')
    expect(clickSpy).toHaveBeenCalled()

    clickSpy.mockRestore()
    dropOn(posterZone, imageFile('poster.png'))
    await user.click(within(editor).getByRole('button', { name: 'Save artwork' }))
    expect(await within(editor).findByText('Artwork storage is briefly unavailable.')).toBeInTheDocument()
    expect(within(editor).getByRole('button', { name: 'Retry artwork upload' })).toBeInTheDocument()
  })

  it('edits the theatre image through a single landscape slot', async () => {
    const { api } = createTestApi()
    renderApp(api, { route: '/admin' })
    const user = userEvent.setup()

    expect(await screen.findByText('Film A')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit theatre image for Grand Cinema' }))
    const editor = (await screen.findByRole('heading', { name: 'Artwork · Grand Cinema' })).closest('section')

    const imageZone = within(editor).getByRole('button', { name: 'Upload theatre image' })
    expect(imageZone).toHaveAttribute('data-state', 'empty')
    expect(within(editor).queryByRole('button', { name: 'Upload movie poster' })).not.toBeInTheDocument()

    dropOn(imageZone, imageFile('grand-hall.png', 'image/png', 4096))
    expect(within(editor).getByText('grand-hall.png')).toBeInTheDocument()
    await user.click(within(editor).getByRole('button', { name: 'Save artwork' }))
    expect(await within(editor).findByText('Artwork saved. Customers see the new images immediately.')).toBeInTheDocument()
    expect(await api.listTheatres()).toEqual(
      expect.arrayContaining([expect.objectContaining({ image_url: expect.stringContaining('/media/') })]),
    )
  })
})
