import { useEffect, useState } from 'react'
import { useApi } from '../app/ApiContext.jsx'
import styles from '../pages/pages.module.css'

const formats = ['image/jpeg', 'image/png', 'image/webp']
const labels = { poster: 'Poster', banner: 'Banner', image: 'Theatre image' }

function ArtworkField({ field, savedUrl, file, onChange, disabled }) {
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <label className={styles.artField}>
      <strong>{labels[field]}</strong>
      {(preview || savedUrl) && <img src={preview || savedUrl} alt={`${labels[field]} preview`} />}
      <input type="file" accept={formats.join(',')} disabled={disabled} onChange={(event) => {
        onChange(field, event.target.files[0])
        event.target.value = ''
      }} />
      {file && <small>{file.name}</small>}
    </label>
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
  function selectFile(field, file) {
    if (!file) return
    setSaved(false)
    setError('')
    if (!formats.includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
      setError('Choose a non-empty JPEG, PNG or WebP image up to 5 MiB.')
      setFiles((previous) => ({ ...previous, [field]: null }))
      return
    }
    setFiles((previous) => ({ ...previous, [field]: file }))
  }
  async function save(event) {
    event.preventDefault()
    if (saving || !Object.values(files).some(Boolean)) return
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
    <section id="artwork" className={`cs-card ${styles.artEditor}`} aria-labelledby="art-heading" tabIndex={-1}>
      <div className={styles.sectionHead}>
        <h2 id="art-heading">Artwork · {movie?.movie_title ?? theatre.name}</h2>
        <button type="button" className="cs-button cs-button--secondary cs-button--sm" onClick={onClose} disabled={saving}>Close editor</button>
      </div>
      <p className="cs-muted cs-text-sm">{movie ? 'Shared by all shows of this film.' : 'Displayed on this theatre’s card.'} JPEG, PNG or WebP, up to 5 MiB each.</p>
      <form onSubmit={save} className={styles.formCard}>
        <div className={styles.artFields}>
          {fields.map((field) => (
            <ArtworkField key={field} field={field} savedUrl={record[field + '_url']}
              file={files[field]} onChange={selectFile} disabled={saving} />
          ))}
        </div>
        {error && <p role="alert" className="cs-field__error">{error}</p>}
        {saved && <p role="status">Artwork saved.</p>}
        <button type="submit" className="cs-button cs-button--primary" disabled={saving || !Object.values(files).some(Boolean)}>
          {saving ? 'Saving artwork…' : error ? 'Retry artwork upload' : 'Save artwork'}
        </button>
      </form>
    </section>
  )
}
