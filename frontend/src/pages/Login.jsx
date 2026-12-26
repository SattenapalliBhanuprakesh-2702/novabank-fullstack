import { useEffect, useState } from "react";
import { ShieldCheck, Wallet } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function Login({ onSwitchToRegister }) {
  const { login } = useAuth();
  const [role, setRole] = useState("customer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // "login" | "forgot" | "verify_otp" | "new_password"
  const [mode, setMode] = useState("login");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [resetTimer, setResetTimer] = useState(0);
  const [status, setStatus] = useState({ type: "", message: "" });
  const [loading, setLoading] = useState(false);

  // 60s resend OTP cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Reset-password screen timer (5 minutes = 300s)
  useEffect(() => {
    if (mode !== "new_password" || resetTimer <= 0) return;
    const timer = setInterval(() => {
      setResetTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [mode, resetTimer]);

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }

  function resetToLogin(keepMessage = false) {
    setMode("login");
    setOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setCooldown(0);
    setResetTimer(0);
    if (!keepMessage) setStatus({ type: "", message: "" });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus({ type: "", message: "" });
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
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleSendResetOtp(e) {
    if (e) e.preventDefault();
    if (!email.trim()) {
      setStatus({ type: "error", message: "Please enter your email address." });
      return;
    }
    setStatus({ type: "", message: "" });
    setLoading(true);

    try {
      const data = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setMode("verify_otp");
      setCooldown(60);
      setStatus({
        type: "success",
        message:
          data.message ||
          "If that email is registered, a verification code has been sent.",
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyResetOtp(e) {
    e.preventDefault();
    setStatus({ type: "", message: "" });
    setLoading(true);

    try {
      await apiRequest("/auth/verify-reset-otp", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          otp: otp.trim(),
        }),
      });
      setMode("new_password");
      setNewPassword("");
      setConfirmPassword("");
      setResetTimer(300); // 5-minute countdown to set new password
      setStatus({
        type: "success",
        message: "OTP verified! Please enter and confirm your new password.",
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (resetTimer <= 0) {
      setStatus({
        type: "error",
        message: "Session expired. Please request a new verification code.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus({
        type: "error",
        message: "New password and Confirm password do not match.",
      });
      return;
    }
    setStatus({ type: "", message: "" });
    setLoading(true);

    try {
      await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          otp: otp.trim(),
          new_password: newPassword,
        }),
      });
      setPassword("");
      setStatus({
        type: "success",
        message: "Password updated! You can now sign in with your new password.",
      });
      resetToLogin(true);
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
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

        {mode === "login" && (
          <>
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
                  setStatus({ type: "", message: "" });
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
                  setStatus({ type: "", message: "" });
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              {role === "customer" && (
                <div style={{ textAlign: "right", marginBottom: "0.75rem" }}>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setMode("forgot");
                      setStatus({ type: "", message: "" });
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {status.message && (
                <div
                  className={`alert ${
                    status.type === "success" ? "alert-ok" : "alert-err"
                  }`}
                >
                  {status.message}
                </div>
              )}

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading
                  ? "Signing in..."
                  : role === "admin"
                  ? "Sign in to Management Portal"
                  : "Sign in to Customer Portal"}
              </button>
            </form>

            {role === "customer" && (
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
            )}
          </>
        )}

        {mode === "forgot" && (
          <>
            <h2 style={{ textAlign: "center" }}>Reset Password</h2>
            <p className="subtitle" style={{ textAlign: "center" }}>
              Enter your customer email to receive a 6-digit code
            </p>

            <form onSubmit={handleSendResetOtp}>
              <label htmlFor="forgot-email">Email Address</label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? "Sending code..." : "Send Reset Code"}
              </button>
            </form>

            <div className="auth-footer">
              <button
                type="button"
                className="link-btn"
                onClick={() => resetToLogin(false)}
              >
                Back to Sign in
              </button>
            </div>
          </>
        )}

        {mode === "verify_otp" && (
          <>
            <h2 style={{ textAlign: "center" }}>Verify Code</h2>
            <p className="subtitle" style={{ textAlign: "center" }}>
              Enter the 6-digit code sent to {email}
            </p>

            <form onSubmit={handleVerifyResetOtp}>
              <label htmlFor="reset-otp">6-Digit Verification Code</label>
              <input
                id="reset-otp"
                type="text"
                required
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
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
                disabled={loading || otp.trim().length !== 6}
              >
                {loading ? "Verifying..." : "Verify Code"}
              </button>
            </form>

            <div className="auth-footer">
              {cooldown > 0 ? (
                <span style={{ opacity: 0.75 }}>
                  Resend code in {cooldown}s
                </span>
              ) : (
                <button
                  type="button"
                  className="link-btn"
                  disabled={loading}
                  onClick={handleSendResetOtp}
                >
                  Resend code
                </button>
              )}
              {" · "}
              <button
                type="button"
                className="link-btn"
                onClick={() => resetToLogin(false)}
              >
                Back to Sign in
              </button>
            </div>
          </>
        )}

        {mode === "new_password" && (
          <>
            <h2 style={{ textAlign: "center" }}>Set New Password</h2>
            <p className="subtitle" style={{ textAlign: "center" }}>
              Create a new password for {email}
            </p>

            <div
              style={{
                textAlign: "center",
                fontSize: "0.9rem",
                marginBottom: "1rem",
                opacity: 0.9,
              }}
            >
              {resetTimer > 0 ? (
                <span>Time remaining: <strong>{formatTime(resetTimer)}</strong></span>
              ) : (
                <span style={{ color: "#f87171" }}>
                  Session expired — please request a new code
                </span>
              )}
            </div>

            <form onSubmit={handleResetPassword}>
              <label htmlFor="reset-password">New Password</label>
              <input
                id="reset-password"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />

              <label htmlFor="reset-confirm-password">Confirm Password</label>
              <input
                id="reset-confirm-password"
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />

              {confirmPassword && newPassword !== confirmPassword && (
                <div className="alert alert-err">
                  Passwords do not match.
                </div>
              )}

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
                disabled={
                  loading ||
                  resetTimer <= 0 ||
                  !newPassword ||
                  newPassword !== confirmPassword
                }
              >
                {loading ? "Updating password..." : "Reset Password"}
              </button>
            </form>

            <div className="auth-footer">
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setMode("forgot");
                  setStatus({ type: "", message: "" });
                }}
              >
                Request new code
              </button>
              {" · "}
              <button
                type="button"
                className="link-btn"
                onClick={() => resetToLogin(false)}
              >
                Back to Sign in
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
