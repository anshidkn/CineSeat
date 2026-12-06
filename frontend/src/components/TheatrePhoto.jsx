// Replace the local photos here. Slugs without assigned art use the auditorium.
const photos = {
  lotus: '/images/marquee.webp',
  'grand-cinema': '/images/marquee.webp',
  grand: '/images/marquee.webp',
}

export function TheatrePhoto({ slug, className }) {
  return <img className={className} src={photos[slug] ?? '/images/auditorium.webp'} alt="" />
}
