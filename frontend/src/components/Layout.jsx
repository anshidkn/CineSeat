import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { APP_NAME } from '../config.js'
import { CinemaIcon } from './CinemaIcon.jsx'
import styles from './Layout.module.css'

function useRouteFocus() {
  const location = useLocation()
  const mainRef = useRef(null)

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, left: 0 })
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [location.pathname])

  return mainRef
}

function Brand({ to, suffix }) {
  return (
    <Link to={to} className={styles.brand} aria-label={suffix ? `${APP_NAME} operator home` : `${APP_NAME} home`}>
      <span className={styles.mark} aria-hidden="true">
        <CinemaIcon name="ticket" size={32} />
      </span>
      <span className={styles.brandName}>
        <span>Cine<i>Seat</i></span>
        {suffix ? <span className={styles.adminTag}>{suffix}</span> : null}
      </span>
    </Link>
  )
}

function Footer({ note }) {
  return (
    <footer className={styles.footer}>
      <div className={`cs-container ${styles.footerInner}`}>
        <p className="cs-text-sm cs-muted">{note}</p>
        <p className="cs-text-sm cs-muted">Times shown in Asia/Kolkata (IST)</p>
      </div>
    </footer>
  )
}

export function Layout() {
  const mainRef = useRouteFocus()

  return (
    <div className={styles.shell}>
      <a className="cs-skip-link" href="#main">
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={`cs-container ${styles.headerInner}`}>
          <Brand to="/" />
          <nav className={styles.nav} aria-label="Main">
            <NavLink
              to="/"
              end
              className={({ isActive }) => (isActive ? styles.navActive : undefined)}
            >
              Theatres
            </NavLink>
            <NavLink
              to="/lookup"
              className={({ isActive }) => (isActive ? styles.navActive : undefined)}
            >
              <CinemaIcon name="ticket" /> Find booking
            </NavLink>
            <NavLink
              to="/admin"
              className={({ isActive }) => (isActive ? styles.navActive : undefined)}
            >
              Operator <CinemaIcon name="arrow" size={16} />
            </NavLink>
          </nav>
        </div>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className={styles.main}>
        <div className="cs-container">
          <Outlet />
        </div>
      </main>
      <Footer note="CineSeat · Theatre booking" />
    </div>
  )
}

export function AdminLayout() {
  const mainRef = useRouteFocus()
  const { pathname } = useLocation()
  const sections = [
    ['theatres', 'theatre', 'Theatres'],
    ['schedule', 'calendar', 'Show schedule'],
    ['create-show', 'add', 'Create a show'],
    ['availability', 'seat', 'Seat availability'],
  ]

  return (
    <div className={styles.operatorShell}>
      <a className="cs-skip-link" href="#main">Skip to content</a>
      <aside className={styles.operatorRail}>
        <Brand to="/admin" suffix="Operator" />
        <nav className={styles.operatorNav} aria-label="Operator">
          {/^\/admin\/?$/.test(pathname) ? sections.map(([id, icon, title]) => (
            <a key={id} href={`#${id}`}><CinemaIcon name={icon} />{title}</a>
          )) : <Link to="/admin">Shows</Link>}
        </nav>
        <Link to="/" className={styles.customerLink}><CinemaIcon name="arrow" /> Customer site</Link>
      </aside>
      <main id="main" ref={mainRef} tabIndex={-1} className={styles.operatorMain}>
        <Outlet />
      </main>
    </div>
  )
}
