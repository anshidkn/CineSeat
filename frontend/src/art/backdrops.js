import projectorBeams from './projector-beams.svg'
import marqueeBulbs from './marquee-bulbs.svg'
import filmStrip from './film-strip.svg'
import curtainFolds from './curtain-folds.svg'
import spotlightCone from './spotlight-cone.svg'
import reelGeometry from './reel-geometry.svg'
import ticketCollage from './ticket-collage.svg'
import neonMarquee from './neon-marquee.svg'
import carpetRunway from './carpet-runway.svg'
import auditoriumRows from './auditorium-rows.svg'

/**
 * Hand-crafted cinematic backdrop motifs (owner Decision B, Option 1).
 * Each film gets its artwork deterministically from its title, so the
 * same movie always presents the same backdrop across sessions.
 */
const BACKDROPS = [
  projectorBeams,
  marqueeBulbs,
  filmStrip,
  curtainFolds,
  spotlightCone,
  reelGeometry,
  ticketCollage,
  neonMarquee,
  carpetRunway,
  auditoriumRows,
]

/** djb2 — stable across runs and environments, never used for security. */
function hashTitle(title) {
  let hash = 5381
  for (const char of String(title)) {
    hash = ((hash << 5) + hash + char.charCodeAt(0)) | 0
  }
  return Math.abs(hash)
}

/** Deterministic backdrop URL for a movie title. */
export function pickBackdrop(movieTitle) {
  const index = hashTitle(movieTitle) % BACKDROPS.length
  return BACKDROPS[index]
}

/**
 * Deterministic, collision-free backdrop assignment for one page's films.
 * Films are ranked by their title hash and dealt distinct motifs in rank
 * order, so no two films on the same page share a backdrop (the owner's
 * no-repeated-look condition) while the assignment stays a pure function
 * of the titles. Beyond BACKDROPS.length films the motifs cycle.
 */
export function assignBackdrops(titles) {
  const sorted = [...new Set(titles)].sort((a, b) => {
    const left = hashTitle(a)
    const right = hashTitle(b)
    if (left !== right) return left - right
    return String(a) < String(b) ? -1 : 1
  })
  const map = new Map()
  sorted.forEach((title, rank) => {
    map.set(title, BACKDROPS[rank % BACKDROPS.length])
  })
  return map
}
