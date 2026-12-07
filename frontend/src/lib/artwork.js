const landscapes = ['/images/forest.jpg', '/images/valley.jpg']

// Stable decorative artwork for screenings that have no uploaded images.
export function movieBackdrop(show) {
  if (show.banner_url || show.poster_url) return show.banner_url || show.poster_url
  const index = show.movie_id ?? Array.from(show.movie_title).reduce((sum, char) => sum + char.codePointAt(0), 0)
  return landscapes[index % landscapes.length]
}
