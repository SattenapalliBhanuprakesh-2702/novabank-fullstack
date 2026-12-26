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
        </nav>
      </div>

      <div className="sidebar-footer">
        <div className="user-info">
          <div className="user-name">{user?.full_name || "User"}</div>
          <div className="user-email">{user?.email || ""}</div>
        </div>
        <button type="button" className="btn-logout" onClick={logout}>
          <LogOut size={16} />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
