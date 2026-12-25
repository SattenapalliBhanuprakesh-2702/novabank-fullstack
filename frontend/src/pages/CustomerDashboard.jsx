import { useEffect, useState } from "react";
import { CreditCard, RefreshCw, TrendingUp, Wallet } from "lucide-react";
import { apiRequest } from "../api/client";
import BankCard from "../components/BankCard";
import StatCard from "../components/StatCard";
import TxnTable from "../components/TxnTable";

export default function CustomerDashboard({ onGoToTransfers }) {
  const [accounts, setAccounts] = useState([]);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [transactions, setTransactions] = useState([]);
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

      <TxnTable transactions={transactions} />
    </div>
  );
}