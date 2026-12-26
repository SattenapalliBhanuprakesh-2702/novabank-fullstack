import { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Trash2,
  UserPlus,
} from "lucide-react";
import { apiRequest } from "../api/client";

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
          <p className="subtitle">
            Send deadlock-safe transfers, add funds, or withdraw cash
          </p>
        </div>
      </div>

      <div className="panel form-panel">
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
          />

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
            disabled={loading || accounts.length === 0}
          >
            {loading
              ? "Processing..."
              : mode === "transfer"
              ? "Send Transfer"
              : mode === "deposit"
              ? "Deposit Funds"
              : "Withdraw Funds"}
          </button>
        </form>
      </div>

      <div className="panel form-panel" style={{ marginTop: "1rem" }}>
        <h3>Saved Beneficiaries</h3>
        <p className="subtitle" style={{ marginBottom: "0.75rem" }}>
          Save frequent recipients for one-click transfers
        </p>

        {beneficiaries.length === 0 ? (
          <p className="subtitle" style={{ marginBottom: "0.75rem" }}>
            No saved beneficiaries yet.
          </p>
        ) : (
          <div style={{ display: "grid", gap: "0.5rem", marginBottom: "1rem" }}>
            {beneficiaries.map((b) => (
              <div
                key={b.beneficiary_id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.6rem 0.75rem",
                  border: "1px solid rgba(148, 163, 184, 0.25)",
                  borderRadius: "8px",
                  gap: "0.5rem",
                }}
              >
                <div>
                  <strong>{b.nickname}</strong>
                  <div className="subtitle" style={{ fontSize: "0.85rem" }}>
                    {b.recipient_value}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button
                    type="button"
                    className="btn-secondary"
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
                    onClick={() => handleDeleteBeneficiary(b.beneficiary_id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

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
            style={{ marginTop: "0.5rem" }}
          >
            <UserPlus size={15} />
            <span>{savingBeneficiary ? "Saving..." : "Save Beneficiary"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
