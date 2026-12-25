const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem("novabank_token");

  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  // Handle expired or invalid tokens cleanly
  if (response.status === 401 && !path.startsWith("/auth/")) {
    localStorage.removeItem("novabank_token");
    localStorage.removeItem("novabank_user");
    window.dispatchEvent(new Event("novabank:unauthorized"));
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.detail || `Request failed (${response.status})`);
  }

  return data;
}