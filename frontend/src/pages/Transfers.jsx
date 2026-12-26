import { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ShieldCheck,
  Trash2,
  UserPlus,
  Wallet,
} from "lucide-react";
import { apiRequest } from "../api/client";

const QUICK_AMOUNTS = [50, 100, 250, 500, 1000];

export default function Transfers({ onComplete }) {
  const [accounts, setAccounts] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [bNickname, setBNickname] = useState("");
  const [bRecipient, setBRecipient] = useState("");
  const [savingBeneficiary, setSavingBeneficiary] = useState(false);

  const [mode, setMode] = useState("transfer");
  const [fromId, setFromId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState({ type: "", message: "" });
  const [loading, setLoading] = useState(false);

  const selectedAccount = accounts.find(
    (acc) => String(acc.account_id) === String(fromId)
  );
  const currentBalance = selectedAccount ? Number(selectedAccount.balance) : 0;
  const numericAmount = Number(amount) || 0;
  const projectedBalance =
    mode === "deposit"
      ? currentBalance + numericAmount
      : currentBalance - numericAmount;
  const isInsufficient =
    mode !== "deposit" && numericAmount > 0 && projectedBalance < 0;
  const isFrozen = selectedAccount?.status === "frozen";

  async function loadAccounts() {
    try {
      const data = await apiRequest("/me/accounts");
      setAccounts(data);
      if (data.length > 0 && !fromId) {
        setFromId(String(data[0].account_id));
      }
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    }
  }

  async function loadBeneficiaries() {
    try {
      const data = await apiRequest("/me/beneficiaries");
      setBeneficiaries(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load beneficiaries:", err);
    }
  }

  useEffect(() => {
    loadAccounts();
    loadBeneficiaries();
  }, []);

  async function handleAddBeneficiary(e) {
    e.preventDefault();
    if (!bNickname.trim() || !bRecipient.trim()) return;
    setSavingBeneficiary(true);
    setStatus({ type: "", message: "" });
    try {
      await apiRequest("/me/beneficiaries", {
        method: "POST",
        body: JSON.stringify({
          nickname: bNickname.trim(),
          recipient_value: bRecipient.trim(),
        }),
      });
      setBNickname("");
      setBRecipient("");
      setStatus({ type: "success", message: "Beneficiary saved!" });
      await loadBeneficiaries();
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    } finally {
      setSavingBeneficiary(false);
    }
  }

  async function handleDeleteBeneficiary(id) {
    setStatus({ type: "", message: "" });
    try {
      await apiRequest(`/me/beneficiaries/${id}`, { method: "DELETE" });
      await loadBeneficiaries();
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setStatus({ type: "", message: "" });
    setLoading(true);

    try {
      if (mode === "transfer") {
        const res = await apiRequest("/transfers", {
          method: "POST",
          body: JSON.stringify({
            from_account_id: Number(fromId),
            recipient: recipient.trim(),
            amount: Number(amount),
            description: description || "Online transfer",
          }),
        });
        setStatus({
          type: "success",
          message: `Transfer completed! Ref: ${res.reference_id}`,
        });
      } else {
        const endpoint =
          mode === "deposit"
            ? `/accounts/${fromId}/deposit`
            : `/accounts/${fromId}/withdraw`;
        const res = await apiRequest(endpoint, {
          method: "POST",
          body: JSON.stringify({
            amount: Number(amount),
            description:
              description ||
              (mode === "deposit" ? "Online deposit" : "Online withdrawal"),
          }),
        });
        setStatus({
          type: "success",
          message: `${
            mode === "deposit" ? "Deposit" : "Withdrawal"
          } successful! Ref: ${res.reference_id} | New Balance: $${Number(
            res.new_balance
          ).toFixed(2)}`,
        });
      }

      setAmount("");
      setDescription("");
      setRecipient("");
      await loadAccounts();
      if (onComplete) onComplete();
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1>Move Money</h1>
          <p className="subtitle" style={{ marginBottom: 0 }}>
            Send deadlock-safe transfers, add funds, or withdraw cash
          </p>
        </div>
        <div
          className="status-pill pill-active"
          style={{ padding: "0.4rem 0.85rem", fontSize: "0.78rem" }}
        >
          <ShieldCheck size={14} />
          <span>Protected by Atomic Transactions</span>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))",
          gap: "1.25rem",
          alignItems: "start",
        }}
      >
        {/* Left: Move Money Form */}
        <div className="panel">
          <div className="role-switch">
            <button
              type="button"
              className={`role-btn ${mode === "transfer" ? "active" : ""}`}
              onClick={() => {
                setMode("transfer");
                setStatus({ type: "", message: "" });
              }}
            >
              <ArrowLeftRight size={15} />
              <span>Transfer</span>
            </button>
            <button
              type="button"
              className={`role-btn ${mode === "deposit" ? "active" : ""}`}
              onClick={() => {
                setMode("deposit");
                setStatus({ type: "", message: "" });
              }}
            >
              <ArrowDownLeft size={15} />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              className={`role-btn ${mode === "withdraw" ? "active" : ""}`}
              onClick={() => {
                setMode("withdraw");
                setStatus({ type: "", message: "" });
              }}
            >
              <ArrowUpRight size={15} />
              <span>Withdraw</span>
            </button>
          </div>

          {selectedAccount && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "0.9rem 1rem",
                marginBottom: "1rem",
                borderRadius: "12px",
                background:
                  "linear-gradient(135deg, rgba(59, 130, 246, 0.14), rgba(16, 185, 129, 0.08))",
                border: "1px solid rgba(59, 130, 246, 0.24)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <div className="stat-icon accent-blue" style={{ width: 34, height: 34 }}>
                  <Wallet size={17} />
                </div>
                <div>
                  <div className="stat-label" style={{ fontSize: "0.75rem" }}>
                    Available Balance
                  </div>
                  <div
                    style={{
                      fontSize: "1.25rem",
                      fontWeight: 700,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    ${currentBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
              <span
                className={`status-pill ${
                  isFrozen ? "pill-frozen" : "pill-active"
                }`}
              >
                {selectedAccount.status}
              </span>
            </div>
          )}

          {isFrozen && (
            <div className="alert alert-err" style={{ marginBottom: "0.75rem" }}>
              This account is frozen. Unfreeze it from your Profile or choose another account.
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <label htmlFor="from-account">
              {mode === "deposit" ? "Target Account" : "Source Account"}
            </label>
            <select
              id="from-account"
              required
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
            >
              {accounts.map((acc) => (
                <option key={acc.account_id} value={acc.account_id}>
                  #{acc.account_id} — {acc.account_type.toUpperCase()} ($
                  {Number(acc.balance).toFixed(2)}) [{acc.status}]
                </option>
              ))}
            </select>

            {mode === "transfer" && (
              <>
                <label htmlFor="recipient">
                  Recipient Email, Phone, or Account ID
                </label>
                <input
                  id="recipient"
                  type="text"
                  required
                  placeholder="Enter email, phone number, or account ID"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </>
            )}

            <label htmlFor="txn-amount">Amount ($)</label>
            <input
              id="txn-amount"
              type="number"
              required
              min="0.01"
              step="0.01"
              placeholder="100.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              style={{
                fontSize: "1.1rem",
                fontWeight: 600,
                fontVariantNumeric: "tabular-nums",
              }}
            />

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0.45rem",
                marginTop: "0.15rem",
              }}
            >
              {QUICK_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  className="btn-secondary"
                  style={{
                    padding: "0.35rem 0.7rem",
                    fontSize: "0.78rem",
                    borderRadius: "999px",
                    borderColor:
                      Number(amount) === val
                        ? "rgba(59, 130, 246, 0.7)"
                        : undefined,
                    background:
                      Number(amount) === val
                        ? "rgba(59, 130, 246, 0.18)"
                        : undefined,
                  }}
                  onClick={() => setAmount(String(val))}
                >
                  ${val}
                </button>
              ))}
            </div>

            {numericAmount > 0 && selectedAccount && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "0.65rem 0.85rem",
                  borderRadius: "10px",
                  background: "rgba(7, 13, 24, 0.6)",
                  border: "1px solid var(--border)",
                  fontSize: "0.84rem",
                  marginTop: "0.25rem",
                }}
              >
                <span className="stat-label">Projected Balance</span>
                <strong
                  className={isInsufficient ? "amt-neg" : "amt-pos"}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  ${projectedBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </div>
            )}

            <label htmlFor="txn-desc">Description (optional)</label>
            <input
              id="txn-desc"
              type="text"
              maxLength={200}
              placeholder="e.g. Rent, Savings top-up"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              disabled={loading || accounts.length === 0 || isInsufficient}
              style={{ marginTop: "0.65rem", padding: "0.82rem 1rem" }}
            >
              {loading
                ? "Processing..."
                : mode === "transfer"
                ? `Send${numericAmount > 0 ? ` $${numericAmount.toFixed(2)}` : ""} Transfer`
                : mode === "deposit"
                ? `Deposit${numericAmount > 0 ? ` $${numericAmount.toFixed(2)}` : ""} Funds`
                : `Withdraw${numericAmount > 0 ? ` $${numericAmount.toFixed(2)}` : ""} Funds`}
            </button>
          </form>
        </div>

        {/* Right: Saved Beneficiaries */}
        <div className="panel">
          <div className="panel-header" style={{ marginBottom: "0.65rem" }}>
            <div>
              <h3>Saved Beneficiaries</h3>
              <p className="subtitle" style={{ marginBottom: 0, fontSize: "0.82rem" }}>
                One-click recipients for faster transfers
              </p>
            </div>
            <span className="role-badge role-customer" style={{ margin: 0 }}>
              {beneficiaries.length} saved
            </span>
          </div>

          {beneficiaries.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "1.5rem 1rem",
                borderRadius: "10px",
                border: "1px dashed var(--border-strong)",
                background: "rgba(7, 13, 24, 0.35)",
                marginBottom: "1rem",
              }}
            >
              <p className="subtitle" style={{ marginBottom: 0 }}>
                No saved beneficiaries yet. Add one below for instant reuse.
              </p>
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gap: "0.6rem",
                marginBottom: "1.25rem",
              }}
            >
              {beneficiaries.map((b) => (
                <div
                  key={b.beneficiary_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.75rem 0.9rem",
                    border: "1px solid var(--border-strong)",
                    background: "rgba(7, 13, 24, 0.45)",
                    borderRadius: "12px",
                    gap: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.7rem", minWidth: 0 }}>
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: "999px",
                        background: "rgba(59, 130, 246, 0.16)",
                        color: "#93c5fd",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: "0.85rem",
                        flexShrink: 0,
                      }}
                    >
                      {b.nickname.slice(0, 1).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>
                        {b.nickname}
                      </div>
                      <div
                        className="subtitle"
                        style={{
                          fontSize: "0.8rem",
                          marginBottom: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {b.recipient_value}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "0.45rem", flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "0.42rem 0.75rem", fontSize: "0.8rem" }}
                      onClick={() => {
                        setMode("transfer");
                        setRecipient(b.recipient_value);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      className="btn-logout"
                      title="Delete beneficiary"
                      style={{ padding: "0.42rem 0.6rem" }}
                      onClick={() => handleDeleteBeneficiary(b.beneficiary_id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div
            style={{
              borderTop: "1px solid var(--border)",
              paddingTop: "1rem",
            }}
          >
            <h4 style={{ fontSize: "0.92rem", marginBottom: "0.4rem" }}>
              Add New Beneficiary
            </h4>
            <form onSubmit={handleAddBeneficiary}>
              <label htmlFor="ben-nickname">Nickname</label>
              <input
                id="ben-nickname"
                type="text"
                required
                maxLength={80}
                placeholder="e.g. Mom, Roommate, Landlord"
                value={bNickname}
                onChange={(e) => setBNickname(e.target.value)}
              />

              <label htmlFor="ben-recipient">
                Recipient Email, Phone, or Account ID
              </label>
              <input
                id="ben-recipient"
                type="text"
                required
                maxLength={160}
                placeholder="recipient@example.com or account ID"
                value={bRecipient}
                onChange={(e) => setBRecipient(e.target.value)}
              />

              <button
                type="submit"
                className="btn-secondary"
                disabled={savingBeneficiary}
                style={{ marginTop: "0.5rem", width: "100%" }}
              >
                <UserPlus size={15} />
                <span>{savingBeneficiary ? "Saving..." : "Save Beneficiary"}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
