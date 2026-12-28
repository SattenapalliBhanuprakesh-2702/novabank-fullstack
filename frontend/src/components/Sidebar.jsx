import {
  ArrowLeftRight,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

const CUSTOMER_LINKS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "transfers", label: "Move Money", icon: ArrowLeftRight },
  { id: "profile", label: "My Profile", icon: User },
];

const ADMIN_LINKS = [
  { id: "overview", label: "Bank Overview", icon: LayoutDashboard },
  { id: "customers", label: "Customers & Accounts", icon: Users },
];

export default function Sidebar({ activePage, onNavigate }) {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "admin";
  const links = isAdmin ? ADMIN_LINKS : CUSTOMER_LINKS;
  const initials = (user?.full_name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  return (
    <aside className="sidebar">
      <div>
        <div className="brand">
          <span className="brand-dot" />
          <span>NovaBank</span>
        </div>

        <div className={`role-badge ${isAdmin ? "role-admin" : "role-customer"}`}>
          {isAdmin ? <ShieldCheck size={14} /> : <Wallet size={14} />}
          <span>{isAdmin ? "Management Portal" : "Customer Banking"}</span>
        </div>

        <nav className="sidebar-nav">
          {links.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? "active" : ""}`}
                onClick={() => onNavigate(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <a href="/#/analytics" className="block px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-600">Analytics</a>
      </nav>
      </div>

      <div className="sidebar-footer">
        <div
          className="user-info"
          style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}
        >
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt="Avatar"
              style={{
                width: 38,
                height: 38,
                borderRadius: "999px",
                objectFit: "cover",
                border: "1.5px solid rgba(59, 130, 246, 0.5)",
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: "999px",
                background: "linear-gradient(135deg, #2563eb, #10b981)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "0.85rem",
                color: "#fff",
                flexShrink: 0,
              }}
            >
              {initials}
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div className="user-name">{user?.full_name || "User"}</div>
            <div className="user-email">{user?.email || ""}</div>
          </div>
        </div>
        <button type="button" className="btn-logout" onClick={logout}>
          <LogOut size={16} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
