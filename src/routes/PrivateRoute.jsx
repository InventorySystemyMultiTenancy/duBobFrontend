import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import { TOTEM_SLUG_KEY } from "../lib/totemMode.js";
import ForbiddenPage from "../pages/ForbiddenPage.jsx";

// allowVisitor: abre também para quem não entrou na conta (menos no totem)
function PrivateRoute({ allowedRoles = [], allowVisitor = false }) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    if (localStorage.getItem("pc_totem_mode") === "true") {
      const totemSlug = localStorage.getItem(TOTEM_SLUG_KEY);
      return <Navigate to={totemSlug ? `/${totemSlug}` : "/totem"} replace />;
    }

    if (allowVisitor) return <Outlet />;

    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(location.pathname)}`}
        replace
      />
    );
  }

  if (allowedRoles.length && !allowedRoles.includes(user?.role)) {
    return <ForbiddenPage />;
  }

  return <Outlet />;
}

export default PrivateRoute;
