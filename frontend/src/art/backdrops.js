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
