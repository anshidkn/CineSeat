import { useEffect, useRef, useState } from 'react'
import { useApi } from '../app/ApiContext.jsx'
import { CinemaIcon } from './CinemaIcon.jsx'
import styles from './ArtworkEditor.module.css'

const formats = ['image/jpeg', 'image/png', 'image/webp']
const maxBytes = 5 * 1024 * 1024

const slots = {
  poster: { label: 'Movie poster', aspect: '2 / 3', hint: 'Portrait 2:3 — shown on the ticket' },
  banner: { label: 'Movie banner', aspect: '16 / 7', hint: 'Wide 16:7 — shown behind showtime cards' },
  image: { label: 'Theatre image', aspect: '3 / 2', hint: 'Landscape 3:2 — shown on the theatre card' },
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function validateFile(file) {
  if (!formats.includes(file.type) || file.size === 0 || file.size > maxBytes) {
    return 'Choose a non-empty JPEG, PNG or WebP image up to 5 MiB.'
  }
  return ''
}

/**
 * Custom upload control for one artwork slot. Renders a click- and
 * keyboard-focusable dropzone with drag-and-drop, a preview frame at the
 * slot's real aspect ratio, the selected filename, replace/remove actions
 * and inline validation feedback. The native file input stays in the DOM
 * but is visually hidden.
 */
function ArtworkSlot({ field, savedUrl, file, saving, onSelect, onClear }) {
  const inputRef = useRef(null)
  const dragDepth = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')

  const slot = slots[field]
  const showing = preview || savedUrl

  useEffect(() => {
    if (!file) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function acceptFile(next) {
    setError('')
    if (!next) return
    const rejection = validateFile(next)
    if (rejection) {
      setError(rejection)
      return
    }
    onSelect(field, next)
  }

  function openPicker() {
    if (!saving) inputRef.current?.click()
  }

  function onDrop(event) {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (saving) return
    const dropped = Array.from(event.dataTransfer.files)
    if (dropped.length > 1) {
      setError('Drop one image file at a time.')
      return
    }
    acceptFile(dropped[0])
  }

  function onDragEnter(event) {
    event.preventDefault()
    if (saving) return
    dragDepth.current += 1
    setDragging(true)
  }

  function onDragLeave() {
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  const zoneState = dragging ? 'drag' : showing ? 'filled' : 'empty'

  return (
    <div className={styles.slot}>
      <div className={styles.slotHead}>
        <strong>{slot.label}</strong>
        {file ? (
          <span className={styles.pendingChip}>
            <CinemaIcon name="upload" size={12} />
            New image
          </span>
        ) : null}
      </div>

      <div
        className={styles.zone}
        data-state={zoneState}
        data-saving={saving ? 'true' : undefined}
        role="button"
        tabIndex={0}
        aria-label={`Upload ${slot.label.toLowerCase()}`}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${field}-slot-error` : undefined}
        onClick={openPicker}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openPicker()
          }
        }}
        onDragEnter={onDragEnter}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {showing ? (
          <>
            <div className={styles.frame} style={{ aspectRatio: slot.aspect }}>
              <img src={showing} alt={`${slot.label} preview`} />
              {saving ? (
                <div className={styles.frameVeil}>
                  <span className={styles.spinner} aria-label="Uploading" />
                </div>
              ) : null}
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className="cs-button cs-button--secondary cs-button--sm"
                onClick={(event) => {
                  event.stopPropagation()
                  openPicker()
                }}
                disabled={saving}
              >
                <CinemaIcon name="refresh" size={13} />
                Replace image
              </button>
              {file ? (
                <button
                  type="button"
                  className="cs-button cs-button--ghost cs-button--sm"
                  onClick={(event) => {
                    event.stopPropagation()
                    setError('')
                    onClear(field)
                  }}
                  disabled={saving}
                >
                  <CinemaIcon name="close" size={13} />
                  Remove
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className={styles.empty} style={{ aspectRatio: slot.aspect }}>
            <span className={styles.emptyBadge} data-drag={dragging ? 'true' : undefined}>
              <CinemaIcon name={dragging ? 'upload' : 'image'} size={20} />
            </span>
            <p className={styles.emptyTitle}>
              {dragging ? 'Drop the image here' : 'Drag & drop, or browse'}
            </p>
            <p className={styles.emptyHint}>{slot.hint}</p>
            <p className={styles.emptyFormats}>JPEG · PNG · WebP — up to 5 MiB</p>
          </div>
        )}
      </div>

      <p className={styles.fileLine} title={file ? file.name : undefined}>
        {file ? (
          <>
            <span className={styles.fileName}>{file.name}</span>
            <span className={styles.fileSize}>{formatBytes(file.size)}</span>
          </>
        ) : savedUrl ? (
          <span className={styles.savedNote}>
            <CinemaIcon name="check" size={12} />
            Current artwork saved
          </span>
        ) : (
          <span className={styles.filePlaceholder}>No image selected yet</span>
        )}
      </p>

      {error ? (
        <p id={`${field}-slot-error`} role="alert" className="cs-field__error">
          {error}
        </p>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept={formats.join(',')}
        className="cs-visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          acceptFile(event.target.files[0])
          event.target.value = ''
        }}
      />
    </div>
  )
}

export function ArtworkEditor({ movie, theatre, onSaved, onClose }) {
  const api = useApi()
  const fields = movie ? ['poster', 'banner'] : ['image']
  const record = movie || theatre
  const [files, setFiles] = useState({})
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const pending = Object.values(files).some(Boolean)

  function selectFile(field, file) {
    setSaved(false)
    setError('')
    setFiles((previous) => ({ ...previous, [field]: file }))
  }

  function clearFile(field) {
    setSaved(false)
    setError('')
    setFiles((previous) => ({ ...previous, [field]: null }))
  }

  async function save(event) {
    event.preventDefault()
    if (saving || !pending) return
    const form = new FormData()
    for (const field of fields) if (files[field]) form.append(field, files[field])
    setError('')
    setSaving(true)
    try {
      const result = movie
        ? await api.saveMovieArtwork(movie.movie_id, form)
        : await api.saveTheatreArtwork(theatre.id, form)
      onSaved(result)
      setFiles({})
      setSaved(true)
    } catch (caught) {
      setError(caught.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section id="artwork" className={`cs-card ${styles.editor}`} aria-labelledby="art-heading" tabIndex={-1}>
      <div className={styles.head}>
        <h2 id="art-heading">Artwork · {movie?.movie_title ?? theatre.name}</h2>
        <button
          type="button"
          className="cs-button cs-button--secondary cs-button--sm"
          onClick={onClose}
          disabled={saving}
        >
          Close editor
        </button>
      </div>
      <p className={styles.headNote}>
        {movie ? 'Shared by all showtimes of this film. ' : 'Displayed on this theatre’s card. '}
        Drag images in, or browse to pick files. Uploads replace the saved artwork for each slot.
      </p>
      <form onSubmit={save} className={styles.form}>
        <div className={movie ? styles.gridMovie : styles.gridTheatre}>
          {fields.map((field) => (
            <ArtworkSlot
              key={field}
              field={field}
              savedUrl={record[field + '_url']}
              file={files[field]}
              saving={saving}
              onSelect={selectFile}
              onClear={clearFile}
            />
          ))}
        </div>
        {error ? (
          <p role="alert" className={`cs-field__error ${styles.formError}`}>
            <CinemaIcon name="alert" size={14} />
            {error}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className={styles.success}>
            <CinemaIcon name="check" size={15} />
            Artwork saved. Customers see the new images immediately.
          </p>
        ) : null}
        <button type="submit" className={`cs-button cs-button--primary cs-button--block ${styles.saveButton}`} disabled={saving || !pending}>
          {saving ? (
            <span className={styles.spinner} aria-label="Saving artwork" />
          ) : (
            <CinemaIcon name="upload" size={15} />
          )}
          {saving ? 'Saving artwork…' : error ? 'Retry artwork upload' : 'Save artwork'}
        </button>
      </form>
    </section>
  )
}
