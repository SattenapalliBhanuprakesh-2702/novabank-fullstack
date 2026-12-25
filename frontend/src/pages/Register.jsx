import { useState } from "react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function Register({ onSwitchToLogin }) {
  const { login } = useAuth();
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    password: "",
    branch_code: "NB001",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify(form),
      });
      login(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-hero">
        <div className="brand">
          <span className="brand-dot" />
          <span>NovaBank</span>
        </div>
        <h1>Open your account in seconds.</h1>
        <p>
          Every new customer automatically receives a verified Savings account
          with a $1,000.00 welcome bonus recorded on our PostgreSQL ledger.
        </p>
      </div>

      <div className="auth-card-wrap">
        <div className="auth-card">
          <h2>Create Customer Account</h2>
          <p className="subtitle">Start banking with NovaBank today</p>

          <form onSubmit={handleSubmit}>
            <label htmlFor="reg-name">Full Name</label>
            <input
              id="reg-name"
              type="text"
              required
              minLength={2}
              placeholder="Bhanu Prakash"
              value={form.full_name}
              onChange={(e) => updateField("full_name", e.target.value)}
            />

            <label htmlFor="reg-email">Email Address</label>
            <input
              id="reg-email"
              type="email"
              required
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => updateField("email", e.target.value)}
            />

            <label htmlFor="reg-phone">Phone Number</label>
            <input
              id="reg-phone"
              type="tel"
              required
              minLength={7}
              placeholder="9876543210"
              value={form.phone}
              onChange={(e) => updateField("phone", e.target.value)}
            />

            <label htmlFor="reg-password">Password</label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={6}
              placeholder="Minimum 6 characters"
              value={form.password}
              onChange={(e) => updateField("password", e.target.value)}
            />

            {error && <div className="alert alert-err">{error}</div>}

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <div className="auth-footer">
            Already have an account?{" "}
            <button
              type="button"
              className="link-btn"
              onClick={onSwitchToLogin}
            >
              Sign in
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}