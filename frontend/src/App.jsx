import { useState } from "react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Sidebar from "./components/Sidebar";
import Login from "./pages/Login";
import Register from "./pages/Register";
import CustomerDashboard from "./pages/CustomerDashboard";
import Transfers from "./pages/Transfers";
import Profile from "./pages/Profile";
import AdminDashboard from "./pages/AdminDashboard";
import Analytics from "./pages/Analytics";

function AppShell() {
  const { user } = useAuth();
  const [authView, setAuthView] = useState("login");
  const [activePage, setActivePage] = useState("overview");

  // 1. Not logged in: show Login or Register
  if (!user) {
    if (authView === "register") {
      return <Register onSwitchToLogin={() => setAuthView("login")} />;
    }
    return <Login onSwitchToRegister={() => setAuthView("register")} />;
  }

  // 2. Logged in: render the matching portal + Sidebar
  const isAdmin = user.role === "admin";

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <main className="main-area">
        {isAdmin && activePage === "analytics" ? (
          <Analytics />
        ) : isAdmin ? (
          <AdminDashboard activeTab={activePage} />
        ) : activePage === "transfers" ? (
          <Transfers onComplete={() => setActivePage("overview")} />
        ) : activePage === "profile" ? (
          <Profile />
        ) : (
          <CustomerDashboard onGoToTransfers={() => setActivePage("transfers")} />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
