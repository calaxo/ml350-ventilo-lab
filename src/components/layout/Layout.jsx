import { NavLink } from "react-router-dom";

// Barre de navigation entre les 3 pages + conteneur commun.
export default function Layout({ children }) {
  return (
    <>
      <header className="app-header">
        <div className="app-title">
          ML350 Ventilo Lab <small>banc d'expérimentation ventilation</small>
        </div>
        <nav className="app-nav">
          <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
            Dashboard
          </NavLink>
          <NavLink to="/experiments" className={({ isActive }) => (isActive ? "active" : "")}>
            Expériences
          </NavLink>
          <NavLink to="/data" className={({ isActive }) => (isActive ? "active" : "")}>
            Données
          </NavLink>
        </nav>
      </header>
      {children}
    </>
  );
}
