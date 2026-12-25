import { useState } from "react";
import { ShieldCheck, Wallet } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function Login({ onSwitchToRegister }) {
  const { login } = useAuth();
  const [role, setRole] = useState("customer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const endpoint =
        role === "admin" ? "/auth/admin/login" : "/auth/customer/login";
      const data = await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      login(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="auth-card-wrap"
      style={{
        minHeight: "100vh",
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div className="auth-card">
        <div
          className="brand"
          style={{ justifyContent: "center", marginBottom: "1rem" }}
        >
          <span className="brand-dot" />
          <span>NovaBank</span>
        </div>

        <h2 style={{ textAlign: "center" }}>Sign in to NovaBank</h2>
        <p className="subtitle" style={{ textAlign: "center" }}>
          Choose your portal to continue
        </p>

        <div className="role-switch">
          <button
            type="button"
            className={`role-btn ${role === "customer" ? "active" : ""}`}
            onClick={() => {
              setRole("customer");
              setError("");
            }}
          >
            <Wallet size={15} />
            <span>Customer</span>
          </button>
          <button
            type="button"
            className={`role-btn ${role === "admin" ? "active" : ""}`}
            onClick={() => {
              setRole("admin");
              setError("");
            }}
          >
            <ShieldCheck size={15} />
            <span>Management</span>
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <label htmlFor="login-email">Email Address</label>
          <input
            id="login-email"
            type="email"
            required
            placeholder={
              role === "admin" ? "admin@novabank.com" : "you@example.com"
            }
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            required
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <div className="alert alert-err">{error}</div>}

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading
              ? "Signing in..."
              : role === "admin"
              ? "Sign in to Management Portal"
              : "Sign in to Customer Portal"}
          </button>
        </form>

        {role === "customer" ? (
          <div className="auth-footer">
            New to NovaBank?{" "}
            <button
              type="button"
              className="link-btn"
              onClick={onSwitchToRegister}
            >
              Open a free account
            </button>
          </div>
        ) : (
          <div className="demo-hint">
            <strong>Demo Manager Credentials:</strong>
            <br />
            <code>admin@novabank.com</code> &nbsp;|&nbsp;{" "}
            <code>Admin@123</code>
          </div>
        )}
      </div>
    </div>
  );
}