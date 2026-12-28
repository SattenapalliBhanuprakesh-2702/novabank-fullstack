import { useEffect, useState } from "react";
import {
  CreditCard,
  Download,
  Lock,
  RefreshCw,
  Search,
  TrendingUp,
  Unlock,
  Wallet,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import BankCard from "../components/BankCard";
import StatCard from "../components/StatCard";
import TxnTable from "../components/TxnTable";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "https://api.bhanuprakash.me";

export default function CustomerDashboard({ onGoToTransfers }) {
  const { token } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [txnSearch, setTxnSearch] = useState("");
  const [txnTypeFilter, setTxnTypeFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [downloading, setDownloading] = useState(false);

  const [dailyLimitInput, setDailyLimitInput] = useState("5000");
  const [updatingControls, setUpdatingControls] = useState(false);
  const [controlMsg, setControlMsg] = useState({ type: "", text: "" });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadAccounts() {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/me/accounts");
      setAccounts(data);
      if (data.length > 0) {
        const current =
          data.find((a) => a.account_id === selectedAccount?.account_id) ||
          data[0];
        setSelectedAccount(current);
        setDailyLimitInput(String(current.daily_limit ?? 5000));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadTransactions(accountId) {
    try {
      const data = await apiRequest(`/accounts/${accountId}/transactions`);
      setTransactions(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleFreeze() {
    if (!selectedAccount) return;
    const nextStatus =
      selectedAccount.status === "active" ? "frozen" : "active";
    setUpdatingControls(true);
    setControlMsg({ type: "", text: "" });
    try {
      await apiRequest(`/accounts/${selectedAccount.account_id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setControlMsg({
        type: "ok",
        text: `Account #${selectedAccount.account_id} is now ${nextStatus}.`,
      });
      await loadAccounts();
    } catch (err) {
      setControlMsg({ type: "err", text: err.message });
    } finally {
      setUpdatingControls(false);
    }
  }

  async function handleSaveLimit() {
    if (!selectedAccount) return;
    const val = Number(dailyLimitInput);
    if (Number.isNaN(val) || val < 100 || val > 50000) {
      setControlMsg({
        type: "err",
        text: "Daily limit must be between $100 and $50,000.",
      });
      return;
    }
    setUpdatingControls(true);
    setControlMsg({ type: "", text: "" });
    try {
      await apiRequest(`/accounts/${selectedAccount.account_id}/limit`, {
        method: "PATCH",
        body: JSON.stringify({ daily_limit: val }),
      });
      setControlMsg({
        type: "ok",
        text: `Daily transfer limit updated to $${val.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}.`,
      });
      await loadAccounts();
    } catch (err) {
      setControlMsg({ type: "err", text: err.message });
    } finally {
      setUpdatingControls(false);
    }
  }

  async function handleDownloadStatement() {
    if (!selectedAccount?.account_id) return;
    setDownloading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (startDate) params.append("start_date", startDate);
      if (endDate) params.append("end_date", endDate);
      const query = params.toString() ? `?${params.toString()}` : "";

      const authToken = token || localStorage.getItem("novabank_token") || "";
      const res = await fetch(
        `${API_BASE}/accounts/${selectedAccount.account_id}/statement${query}`,
        {
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to download statement");
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `novabank_statement_${selectedAccount.account_number}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloading(false);
    }
  }

  useEffect(() => {
    loadAccounts();
  }, []);

  useEffect(() => {
    if (selectedAccount?.account_id) {
      loadTransactions(selectedAccount.account_id);
      setDailyLimitInput(String(selectedAccount.daily_limit ?? 5000));
    }
  }, [selectedAccount?.account_id]);

  const filteredTransactions = transactions.filter((t) => {
    const typeVal = String(t.txn_type || t.type || "").toUpperCase();
    const matchesType = txnTypeFilter === "ALL" || typeVal === txnTypeFilter;
    const q = txnSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      String(t.description || t.note || "").toLowerCase().includes(q) ||
      typeVal.toLowerCase().includes(q) ||
      String(t.amount || "").toLowerCase().includes(q) ||
      String(t.txn_id || t.id || "").toLowerCase().includes(q);
    return matchesType && matchesQuery;
  });

  const totalBalance = accounts.reduce(
    (sum, acc) => sum + Number(acc.balance),
    0
  );
  const activeCount = accounts.filter((a) => a.status === "active").length;

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1>Account Overview</h1>
          <p className="subtitle">
            Monitor your balances, cards, and recent ledger activity
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={loadAccounts}
          >
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onGoToTransfers}
          >
            Move Money
          </button>
        </div>
      </div>

      {error && <div className="alert alert-err">{error}</div>}

      <div className="stats-grid">
        <StatCard
          label="Total Balance"
          value={`$${totalBalance.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`}
          icon={Wallet}
          subtitle="Across all accounts"
          accent="green"
        />
        <StatCard
          label="Active Accounts"
          value={activeCount}
          icon={CreditCard}
          subtitle={`${accounts.length} total opened`}
          accent="blue"
        />
        <StatCard
          label="Recent Transactions"
          value={transactions.length}
          icon={TrendingUp}
          subtitle={
            selectedAccount
              ? `Account #${selectedAccount.account_id}`
              : "Select an account"
          }
          accent="amber"
        />
      </div>

      <section className="cards-section">
        <h3>Your Accounts</h3>
        {loading ? (
          <p className="subtitle">Loading your accounts...</p>
        ) : accounts.length === 0 ? (
          <p className="subtitle">No accounts found yet.</p>
        ) : (
          <div className="cards-grid">
            {accounts.map((acc) => (
              <BankCard
                key={acc.account_id}
                account={acc}
                isSelected={selectedAccount?.account_id === acc.account_id}
                onSelect={(clicked) => {
                  setSelectedAccount(clicked);
                  setControlMsg({ type: "", text: "" });
                }}
              />
            ))}
          </div>
        )}
      </section>

      {selectedAccount && (
        <div
          className="panel"
          style={{
            marginBottom: "1rem",
            display: "flex",
            flexWrap: "wrap",
            gap: "1rem",
            alignItems: "flex-end",
            justifyContent: "space-between",
          }}
        >
          <div>
            <h4 style={{ margin: "0 0 0.25rem 0" }}>
              Account #{selectedAccount.account_id} Controls
            </h4>
            <p className="subtitle" style={{ margin: 0, fontSize: "0.85rem" }}>
              Status:{" "}
              <strong>{selectedAccount.status.toUpperCase()}</strong> • Daily
              Limit:{" "}
              <strong>
                $
                {Number(selectedAccount.daily_limit ?? 5000).toLocaleString(
                  undefined,
                  { minimumFractionDigits: 2, maximumFractionDigits: 2 }
                )}
              </strong>
            </p>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0.75rem",
              alignItems: "flex-end",
            }}
          >
            <div>
              <label
                htmlFor="daily-limit-input"
                style={{
                  display: "block",
                  fontSize: "0.8rem",
                  marginBottom: "0.25rem",
                }}
              >
                Daily Transfer Limit ($)
              </label>
              <input
                id="daily-limit-input"
                type="number"
                min="100"
                max="50000"
                step="100"
                value={dailyLimitInput}
                onChange={(e) => setDailyLimitInput(e.target.value)}
                style={{ width: "130px" }}
              />
            </div>

            <button
              type="button"
              className="btn-secondary"
              disabled={updatingControls}
              onClick={handleSaveLimit}
            >
              Save Limit
            </button>

            <button
              type="button"
              className={
                selectedAccount.status === "active"
                  ? "btn-logout"
                  : "btn-primary"
              }
              disabled={updatingControls}
              onClick={handleToggleFreeze}
            >
              {selectedAccount.status === "active" ? (
                <>
                  <Lock size={14} />
                  <span>Freeze Account</span>
                </>
              ) : (
                <>
                  <Unlock size={14} />
                  <span>Unfreeze Account</span>
                </>
              )}
            </button>
          </div>

          {controlMsg.text && (
            <div
              className={`alert ${
                controlMsg.type === "ok" ? "alert-ok" : "alert-err"
              }`}
              style={{ width: "100%", marginTop: "0.25rem" }}
            >
              {controlMsg.text}
            </div>
          )}
        </div>
      )}

      {selectedAccount && (
        <div
          className="panel"
          style={{
            marginBottom: "1rem",
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
            alignItems: "flex-end",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
            <div>
              <label
                htmlFor="stmt-start"
                style={{
                  display: "block",
                  fontSize: "0.8rem",
                  marginBottom: "0.25rem",
                }}
              >
                Start Date (optional)
              </label>
              <input
                id="stmt-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="stmt-end"
                style={{
                  display: "block",
                  fontSize: "0.8rem",
                  marginBottom: "0.25rem",
                }}
              >
                End Date (optional)
              </label>
              <input
                id="stmt-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary"
            disabled={downloading}
            onClick={handleDownloadStatement}
          >
            <Download size={15} />
            <span>
              {downloading ? "Downloading..." : "Download CSV Statement"}
            </span>
          </button>
        </div>
      )}

      <div
        className="panel"
        style={{
          marginBottom: "1rem",
          display: "flex",
          flexWrap: "wrap",
          gap: "0.75rem",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            flex: "1 1 240px",
          }}
        >
          <Search size={16} color="#94a3b8" />
          <input
            type="text"
            placeholder="Search by description, type, amount, or ID..."
            value={txnSearch}
            onChange={(e) => setTxnSearch(e.target.value)}
            style={{ width: "100%" }}
          />
        </div>

        <select
          value={txnTypeFilter}
          onChange={(e) => setTxnTypeFilter(e.target.value)}
          aria-label="Filter transactions by type"
          style={{
            padding: "0.45rem 0.75rem",
            borderRadius: "8px",
            background: "#0f172a",
            color: "#f8fafc",
            border: "1px solid rgba(148, 163, 184, 0.28)",
          }}
        >
          <option value="ALL">All Types</option>
          <option value="DEPOSIT">Deposits</option>
          <option value="WITHDRAWAL">Withdrawals</option>
          <option value="TRANSFER">Transfers</option>
        </select>
      </div>

      <TxnTable transactions={filteredTransactions} />
    </div>
  );
}
