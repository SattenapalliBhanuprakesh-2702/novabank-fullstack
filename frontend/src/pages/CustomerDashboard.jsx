import { useEffect, useState } from "react";
import { CreditCard, Download, RefreshCw, TrendingUp, Wallet } from "lucide-react";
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
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [downloading, setDownloading] = useState(false);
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
    }
  }, [selectedAccount?.account_id]);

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
                onSelect={(clicked) => setSelectedAccount(clicked)}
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
            gap: "0.75rem",
            alignItems: "flex-end",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
            <div>
              <label
                htmlFor="stmt-start"
                style={{ display: "block", fontSize: "0.8rem", marginBottom: "0.25rem" }}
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
                style={{ display: "block", fontSize: "0.8rem", marginBottom: "0.25rem" }}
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
            <span>{downloading ? "Downloading..." : "Download CSV Statement"}</span>
          </button>
        </div>
      )}

      <TxnTable transactions={transactions} />
    </div>
  );
}
