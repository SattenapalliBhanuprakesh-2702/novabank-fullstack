import { useEffect, useState } from "react";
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
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [otpLoading, setOtpLoading] = useState(false);
  const [status, setStatus] = useState({ type: "", message: "" });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (field === "email") {
      setOtpSent(false);
      setEmailVerified(false);
      setOtp("");
      setCooldown(0);
    }
  }

  async function handleSendOtp() {
    if (!form.email.trim()) {
      setStatus({ type: "error", message: "Please enter your email first." });
      return;
    }
    setOtpLoading(true);
    setStatus({ type: "", message: "" });
    try {
      await apiRequest("/auth/send-signup-otp", {
        method: "POST",
        body: JSON.stringify({ email: form.email.trim() }),
      });
      setOtpSent(true);
      setCooldown(60);
      setStatus({
        type: "success",
        message: `Verification code sent to ${form.email.trim()}. Check your inbox!`,
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleVerifyOtp() {
    if (otp.trim().length !== 6) {
      setStatus({
        type: "error",
        message: "Please enter the 6-digit verification code.",
      });
      return;
    }
    setOtpLoading(true);
    setStatus({ type: "", message: "" });
    try {
      await apiRequest("/auth/verify-signup-otp", {
        method: "POST",
        body: JSON.stringify({
          email: form.email.trim(),
          otp: otp.trim(),
        }),
      });
      setEmailVerified(true);
      setCooldown(0);
      setStatus({
        type: "success",
        message: "Email verified! You can now create your account.",
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!emailVerified) {
      setStatus({
        type: "error",
        message: "Please verify your email address before creating an account.",
      });
      return;
    }
    setStatus({ type: "", message: "" });
    setLoading(true);

    try {
      const data = await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify(form),
      });
      login(data.token, data.user);
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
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
              value={form.full_name}
              onChange={(e) => updateField("full_name", e.target.value)}
            />

            <label htmlFor="reg-email">Email Address</label>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input
                id="reg-email"
                type="email"
                required
                disabled={emailVerified}
                value={form.email}
                onChange={(e) => updateField("email", e.target.value)}
                style={{ flex: 1 }}
              />
              {!emailVerified && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSendOtp}
                  disabled={otpLoading || !form.email.trim() || cooldown > 0}
                  style={{ width: "auto", whiteSpace: "nowrap" }}
                >
                  {otpLoading
                    ? "Sending..."
                    : cooldown > 0
                    ? `Resend (${cooldown}s)`
                    : otpSent
                    ? "Resend"
                    : "Send OTP"}
                </button>
              )}
            </div>

            {otpSent && !emailVerified && (
              <>
                <label htmlFor="reg-otp">6-Digit Verification Code</label>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <input
                    id="reg-otp"
                    type="text"
                    maxLength={6}
                    placeholder="123456"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleVerifyOtp}
                    disabled={otpLoading || otp.trim().length !== 6}
                    style={{ width: "auto", whiteSpace: "nowrap" }}
                  >
                    {otpLoading ? "Checking..." : "Verify"}
                  </button>
                </div>
              </>
            )}

            <label htmlFor="reg-phone">Phone Number</label>
            <input
              id="reg-phone"
              type="tel"
              required
              minLength={7}
              value={form.phone}
              onChange={(e) => updateField("phone", e.target.value)}
            />

            <label htmlFor="reg-password">Password</label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => updateField("password", e.target.value)}
            />

            {status.message && (
              <div
                className={`alert ${
                  status.type === "success" ? "alert-ok" : "alert-err"
                }`}
              >
                {status.message}
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !emailVerified}
            >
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
