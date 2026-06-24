import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import CaseworkPage from "./pages/CaseworkPage";
import DashboardPage from "./pages/DashboardPage";
import CreditorsPage from "./pages/CreditorsPage";
import LoginPage from "./pages/LoginPage";
import SettingsPage from "./pages/SettingsPage";
import GlobalSearch from "./components/GlobalSearch";
import "./App.css";

function AppShell() {
  const { counselor, logout, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="app-loading">
        <span className="app-header__mark">§</span>
      </div>
    );
  }

  if (!counselor) {
    return <LoginPage />;
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="app-header__mark">§</span>
        <h1 className="app-header__title">Casefile</h1>
        <span className="app-header__subtitle">Credit Counseling Workspace</span>

        <GlobalSearch />

        <nav className="app-nav">
          <NavLink
            to="/"
            className={({ isActive }) => `app-nav__link ${isActive ? "app-nav__link--active" : ""}`}
            end
          >
            Casework
          </NavLink>
          <NavLink
            to="/creditors"
            className={({ isActive }) => `app-nav__link ${isActive ? "app-nav__link--active" : ""}`}
          >
            Creditors
          </NavLink>
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `app-nav__link ${isActive ? "app-nav__link--active" : ""}`}
          >
            Dashboard
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) => `app-nav__link ${isActive ? "app-nav__link--active" : ""}`}
          >
            Settings
          </NavLink>
        </nav>

        <div className="app-header__user">
          <span className="app-header__user-name">
            {counselor.firstName} {counselor.lastName}
          </span>
          <button className="btn btn--ghost btn--small" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <Routes>
        <Route path="/" element={<CaseworkPage />} />
        <Route path="/creditors" element={<CreditorsPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}
