import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

function compressImageToDataUrl(file, size = 160, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.fillStyle = "#111a2e";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function Profile() {
  const { user, token, login } = useAuth();
  const fileInputRef = useRef(null);

  const [profile, setProfile] = useState(null);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || "");
  const [avatarLoading, setAvatarLoading] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    address: "",
    branch: "",
  });
  const [newEmail, setNewEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [pwLoading, setPwLoading] = useState(false);

  const [status, setStatus] = useState({ type: "", message: "" });
  const [loading, setLoading] = useState(false);

  function syncAuthAvatar(newUrl) {
    if (user && token) {
      login(token, { ...user, avatar_url: newUrl });
    }
  }

  async function loadProfile() {
    try {
      const data = await apiRequest("/me/profile");
      setProfile(data);
      const loadedAvatar = data.customer.avatar_url || "";
      setAvatarUrl(loadedAvatar);
      syncAuthAvatar(loadedAvatar);
      setForm({
        full_name: data.customer.full_name || "",
        phone: data.customer.phone || "",
        address: data.customer.address || "",
        branch: data.customer.branch || "Guntur Main Branch",
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const validExt = /\.(png|jpe?g|webp|gif)$/i.test(file.name || "");
    if (!file.type.startsWith("image/") && !validExt) {
      setStatus({ type: "error", message: "Please select a PNG, JPG, or WEBP image." });
      return;
    }
    setAvatarLoading(true);
    setStatus({ type: "", message: "" });
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await apiRequest("/me/avatar", {
        method: "PUT",
        body: JSON.stringify({ avatar_url: dataUrl }),
      });
      setAvatarUrl(res.avatar_url || "");
      syncAuthAvatar(res.avatar_url || "");
      setStatus({ type: "success", message: "Profile picture updated!" });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setAvatarLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleAvatarRemove() {
    setAvatarLoading(true);
    setStatus({ type: "", message: "" });
    try {
      await apiRequest("/me/avatar", {
        method: "PUT",
        body: JSON.stringify({ avatar_url: "" }),
      });
      setAvatarUrl("");
      syncAuthAvatar("");
      setStatus({ type: "success", message: "Profile picture removed." });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setAvatarLoading(false);
    }
  }

  async function handleProfileSave(e) {
    e.preventDefault();
    setLoading(true);
    setStatus({ type: "", message: "" });
    try {
      await apiRequest("/me/profile", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setStatus({ type: "success", message: "Profile updated successfully!" });
      await loadProfile();
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleSendOtp(e) {
    if (e) e.preventDefault();
    if (!newEmail.trim()) {
      setStatus({ type: "error", message: "Please enter a new email address." });
      return;
    }
    setLoading(true);
    setStatus({ type: "", message: "" });
    try {
      await apiRequest("/me/email/request-otp", {
        method: "POST",
        body: JSON.stringify({ new_email: newEmail.trim() }),
      });
      setOtpSent(true);
      setCooldown(60);
      setStatus({
        type: "success",
        message: `Verification code sent to ${newEmail.trim()}. Check your inbox!`,
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmailChange(e) {
    e.preventDefault();
    setLoading(true);
    setStatus({ type: "", message: "" });
    try {
      const res = await apiRequest("/me/email/verify-otp", {
        method: "POST",
        body: JSON.stringify({
          new_email: newEmail.trim(),
          otp: otp.trim(),
        }),
      });
      setNewEmail("");
      setOtp("");
      setOtpSent(false);
      setCooldown(0);
      setStatus({
        type: "success",
        message: `Email updated! Old email (${res.old_email}) is preserved in your history.`,
      });
      await loadProfile();
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setLoading(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setStatus({ type: "", message: "" });

    if (pwForm.new_password.length < 8) {
      setStatus({
        type: "error",
        message: "New password must be at least 8 characters long.",
      });
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      setStatus({
        type: "error",
        message: "New password and confirmation do not match.",
      });
      return;
    }

    setPwLoading(true);
    try {
      await apiRequest("/me/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: pwForm.current_password,
          new_password: pwForm.new_password,
        }),
      });
      setPwForm({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });
      setStatus({
        type: "success",
        message: "Password updated successfully!",
      });
    } catch (err) {
      setStatus({ type: "error", message: String(err.message || err) });
    } finally {
      setPwLoading(false);
    }
  }

  if (!profile) {
    return (
      <div className="page-content">
        <p className="subtitle">Loading profile...</p>
      </div>
    );
  }

  const initials = (profile.customer.full_name || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1>My Profile</h1>
          <p className="subtitle">
            Manage your photo, details, branch, email history, and account IDs
          </p>
        </div>
      </div>

      {status.message && (
        <div
          className={`alert ${
            status.type === "success" ? "alert-ok" : "alert-err"
          }`}
        >
          {status.message}
        </div>
      )}

      {/* Profile Picture Panel */}
      <div className="panel form-panel">
        <h3>Profile Picture</h3>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "1.25rem",
            marginTop: "0.85rem",
            flexWrap: "wrap",
          }}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="Profile avatar"
              style={{
                width: 84,
                height: 84,
                borderRadius: "999px",
                objectFit: "cover",
                border: "2px solid rgba(59, 130, 246, 0.55)",
                boxShadow: "0 6px 18px rgba(0, 0, 0, 0.35)",
              }}
            />
          ) : (
            <div
              style={{
                width: 84,
                height: 84,
                borderRadius: "999px",
                background: "linear-gradient(135deg, #2563eb, #10b981)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "1.75rem",
                fontWeight: 700,
                color: "#fff",
                border: "2px solid rgba(255, 255, 255, 0.18)",
              }}
            >
              {initials}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp,image/*"
                onChange={handleAvatarChange}
                style={{ display: "none" }}
              />
              <button
                type="button"
                className="btn-primary"
                style={{ marginTop: 0 }}
                disabled={avatarLoading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera size={15} />
                <span>{avatarLoading ? "Saving..." : "Upload Photo"}</span>
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  className="btn-logout"
                  disabled={avatarLoading}
                  onClick={handleAvatarRemove}
                >
                  <Trash2 size={15} />
                  <span>Remove</span>
                </button>
              )}
            </div>
            <p className="subtitle" style={{ marginBottom: 0, fontSize: "0.8rem" }}>
              Auto-cropped & compressed to 160×160 JPEG for fast loading.
            </p>
          </div>
        </div>
      </div>

      <div className="panel form-panel">
        <h3>My Accounts</h3>
        {profile.accounts.map((acc) => (
          <div key={acc.account_id} style={{ marginBottom: "0.6rem" }}>
            <strong>Account #{acc.account_id}</strong> —{" "}
            {acc.account_type.toUpperCase()} | $
            {Number(acc.balance).toFixed(2)} [{acc.status}]
          </div>
        ))}
      </div>

      <div className="panel form-panel">
        <h3>Profile Details</h3>
        <form onSubmit={handleProfileSave}>
          <label>Customer ID</label>
          <input type="text" disabled value={profile.customer.customer_id} />

          <label>Full Name</label>
          <input
            type="text"
            required
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          />

          <label>Phone Number</label>
          <input
            type="text"
            required
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />

          <label>Address</label>
          <input
            type="text"
            placeholder="Street, City, State, PIN"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />

          <label>Branch</label>
          <input
            type="text"
            value={form.branch}
            onChange={(e) => setForm({ ...form, branch: e.target.value })}
          />

          <button type="submit" className="btn-primary" disabled={loading}>
            Save Profile
          </button>
        </form>
      </div>

      <div className="panel form-panel">
        <h3>Update Email (Requires OTP Verification)</h3>
        <p className="subtitle">Current Email: {profile.customer.email}</p>

        {!otpSent ? (
          <form onSubmit={handleSendOtp}>
            <label>New Email Address</label>
            <input
              type="email"
              required
              placeholder="newemail@example.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? "Sending Code..." : "Send Verification Code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyEmailChange}>
            <label>New Email Address</label>
            <input type="email" disabled value={newEmail} />

            <label>6-Digit Verification Code</label>
            <input
              type="text"
              required
              maxLength={6}
              placeholder="123456"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
            />

            <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem", flexWrap: "wrap" }}>
              <button
                type="submit"
                className="btn-primary"
                disabled={loading || otp.trim().length !== 6}
              >
                {loading ? "Verifying..." : "Verify & Update Email"}
              </button>
              <button
                type="button"
                className="btn-logout"
                disabled={loading || cooldown > 0}
                onClick={handleSendOtp}
              >
                {cooldown > 0 ? `Resend (${cooldown}s)` : "Resend Code"}
              </button>
              <button
                type="button"
                className="btn-logout"
                onClick={() => {
                  setOtpSent(false);
                  setOtp("");
                  setCooldown(0);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {profile.email_history.length > 0 && (
          <div style={{ marginTop: "1rem" }}>
            <h4>Email Change History</h4>
            <ul>
              {profile.email_history.map((h, i) => (
                <li key={i}>
                  {h.old_email} → {h.new_email} (
                  {new Date(h.changed_at).toLocaleString()})
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="panel form-panel">
        <h3>Change Password</h3>
        <form onSubmit={handleChangePassword}>
          <label htmlFor="current-password">Current Password</label>
          <input
            id="current-password"
            type="password"
            required
            value={pwForm.current_password}
            onChange={(e) =>
              setPwForm({ ...pwForm, current_password: e.target.value })
            }
          />

          <label htmlFor="new-password">New Password (min 8 chars)</label>
          <input
            id="new-password"
            type="password"
            required
            minLength={8}
            value={pwForm.new_password}
            onChange={(e) =>
              setPwForm({ ...pwForm, new_password: e.target.value })
            }
          />

          <label htmlFor="confirm-password">Confirm New Password</label>
          <input
            id="confirm-password"
            type="password"
            required
            minLength={8}
            value={pwForm.confirm_password}
            onChange={(e) =>
              setPwForm({ ...pwForm, confirm_password: e.target.value })
            }
          />

          <button type="submit" className="btn-primary" disabled={pwLoading}>
            {pwLoading ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>
    </div>
  );
}
