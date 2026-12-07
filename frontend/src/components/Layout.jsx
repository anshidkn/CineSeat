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
    <Link
      to={to}
      className={styles.brand}
      aria-label={suffix ? `${APP_NAME} operator home` : `${APP_NAME} home`}
    >
      <span className={styles.mark} aria-hidden="true">
        <CinemaIcon name="ticket" size={20} />
      </span>
      <span className={styles.brandText}>
        <span className={styles.brandName}>
          Cine<i>Seat</i>
        </span>
        <span className={styles.brandSub}>
          {suffix ? (
            <span className={styles.adminTag}>{suffix}</span>
          ) : (
            <span className={styles.customerTag}>Theatre Booking</span>
          )}
        </span>
      </span>
    </Link>
  )
}

function Footer({ note }) {
  return (
    <footer className={styles.footer}>
      <div className={`cs-container ${styles.footerInner}`}>
        <p className={styles.footerNote}>{note}</p>
        <div className={styles.footerLinks}>
          <Link to="/admin" className={styles.footerLink}>
            Operator panel
          </Link>
        </div>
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
              <CinemaIcon name="theatre" size={15} />
              <span>Theatres</span>
            </NavLink>
            <NavLink
              to="/lookup"
              className={({ isActive }) => (isActive ? styles.navActive : undefined)}
            >
              <CinemaIcon name="search" size={15} />
              <span>Find booking</span>
            </NavLink>
            <NavLink to="/admin" className={styles.adminLink}>
              <CinemaIcon name="theatre" size={15} /> Admin / Operator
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
  const { pathname, hash } = useLocation()
  const sections = [
    ['dashboard', 'theatre', 'Dashboard'],
    ['theatres', 'theatre', 'Theatres'],
    ['schedule', 'calendar', 'Show schedule'],
    ['create-show', 'add', 'Create a show'],
    ['availability', 'seat', 'Seat availability'],
  ]
  const onAdminIndex = /^\/admin\/?$/.test(pathname)

  return (
    <div className={styles.operatorShell}>
      <a className="cs-skip-link" href="#main">
        Skip to content
      </a>
      <aside className={styles.operatorRail}>
        <Brand to="/admin" suffix="Operator" />
        <nav className={styles.operatorNav} aria-label="Operator">
          {onAdminIndex ? (
            sections.map(([id, icon, title], index) => {
              const active = hash === `#${id}` || (!hash && index === 0)
              return (
                <a
                  key={id}
                  href={`#${id}`}
                  className={active ? styles.operatorNavActive : undefined}
                >
                  <CinemaIcon name={icon} size={17} />
                  <span>{title}</span>
                </a>
              )
            })
          ) : (
            <Link to="/admin">
              <CinemaIcon name="calendar" size={17} />
              <span>Shows</span>
            </Link>
          )}
        </nav>
        <div className={styles.railFooter}>
          <Link to="/" className={styles.customerLink}>
            <CinemaIcon name="arrow" size={16} />
            <span>Customer site</span>
          </Link>
        </div>
      </aside>
      <main id="main" ref={mainRef} tabIndex={-1} className={styles.operatorMain}>
        <Outlet />
      </main>
    </div>
  )
}
