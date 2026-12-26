import { useEffect, useState } from "react";
import {
  Activity,
  DollarSign,
  Lock,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Unlock,
  Users,
} from "lucide-react";
import { apiRequest } from "../api/client";
import StatCard from "../components/StatCard";

export default function AdminDashboard({ activeTab = "overview" }) {
  const [overview, setOverview] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [newAcc, setNewAcc] = useState({
    customer_id: "",
    account_type: "checking",
    initial_deposit: "500.00",
  });
  const [status, setStatus] = useState({ type: "", message: "" });
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    setLoading(true);
    try {
      const [ov, custs, accs, logs] = await Promise.all([
        apiRequest("/admin/overview"),
        apiRequest("/admin/customers"),
        apiRequest("/admin/accounts"),
        apiRequest("/admin/audit-logs?limit=50").catch(() => []),
      ]);
      setOverview(ov);
      setCustomers(custs);
      setAccounts(accs);
      setAuditLogs(Array.isArray(logs) ? logs : []);
      if (custs.length > 0 && !newAcc.customer_id) {
        setNewAcc((prev) => ({ ...prev, customer_id: String(custs[0].customer_id) }));
      }
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleToggleStatus(account) {
    const nextStatus = account.status === "active" ? "frozen" : "active";
    setStatus({ type: "", message: "" });
    try {
      await apiRequest(`/admin/accounts/${account.account_id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setStatus({
        type: "success",
        message: `Account #${account.account_id} is now ${nextStatus}.`,
      });
      await loadAll();
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    }
  }

  async function handleCreateAccount(e) {
    e.preventDefault();
    setStatus({ type: "", message: "" });
    try {
      const created = await apiRequest("/admin/accounts", {
        method: "POST",
        body: JSON.stringify({
          customer_id: Number(newAcc.customer_id),
          account_type: newAcc.account_type,
          initial_deposit: Number(newAcc.initial_deposit),
        }),
      });
      setStatus({
        type: "success",
        message: `Opened ${created.account_type} account ${created.account_number}.`,
      });
      await loadAll();
    } catch (err) {
      setStatus({ type: "error", message: err.message });
    }
  }

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1>Management Portal</h1>
          <p className="subtitle">
            Monitor bank liquidity, customers, and account controls
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={loadAll}>
          <RefreshCw size={15} />
          <span>Refresh</span>
        </button>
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

      {loading && !overview ? (
        <p className="subtitle">Loading bank overview...</p>
      ) : (
        overview && (
          <div className="stats-grid">
            <StatCard
              label="Total Deposits"
              value={`$${Number(overview.total_deposits).toLocaleString(
                undefined,
                { minimumFractionDigits: 2, maximumFractionDigits: 2 }
              )}`}
              icon={DollarSign}
              subtitle={`${overview.total_accounts} total accounts`}
              accent="green"
            />
            <StatCard
              label="Total Customers"
              value={overview.total_customers}
              icon={Users}
              subtitle="Verified profiles"
              accent="blue"
            />
            <StatCard
              label="Transactions"
              value={overview.total_transactions}
              icon={Activity}
              subtitle="Recorded ledger rows"
              accent="blue"
            />
            <StatCard
              label="Frozen Accounts"
              value={overview.frozen_accounts}
              icon={Lock}
              subtitle="Blocked from moving funds"
              accent="amber"
            />
          </div>
        )
      )}

      {activeTab === "overview" && (
        <div className="panel form-panel">
          <h3>
            <PlusCircle size={17} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Open New Account for Customer
          </h3>
          <form onSubmit={handleCreateAccount} className="inline-form">
            <select
              value={newAcc.customer_id}
              onChange={(e) =>
                setNewAcc((prev) => ({ ...prev, customer_id: e.target.value }))
              }
              required
            >
              {customers.map((c) => (
                <option key={c.customer_id} value={c.customer_id}>
                  #{c.customer_id} — {c.full_name}
                </option>
              ))}
            </select>

            <select
              value={newAcc.account_type}
              onChange={(e) =>
                setNewAcc((prev) => ({ ...prev, account_type: e.target.value }))
              }
            >
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
            </select>

            <input
              type="number"
              min="0"
              step="0.01"
              value={newAcc.initial_deposit}
              onChange={(e) =>
                setNewAcc((prev) => ({
                  ...prev,
                  initial_deposit: e.target.value,
                }))
              }
              placeholder="Initial deposit"
            />

            <button type="submit" className="btn-primary">
              Create Account
            </button>
          </form>
        </div>
      )}

      <div className="panel">
        <h3>All Bank Accounts</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Account #</th>
                <th>Customer</th>
                <th>Type</th>
                <th>Balance</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((acc) => {
                const isFrozen = acc.status !== "active";
                return (
                  <tr key={acc.account_id}>
                    <td>#{acc.account_id}</td>
                    <td>
                      <code>{acc.account_number}</code>
                    </td>
                    <td>{acc.full_name}</td>
                    <td>{acc.account_type}</td>
                    <td>${Number(acc.balance).toFixed(2)}</td>
                    <td>
                      <span
                        className={`status-pill ${
                          isFrozen ? "pill-frozen" : "pill-active"
                        }`}
                      >
                        {acc.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => handleToggleStatus(acc)}
                      >
                        {isFrozen ? <Unlock size={14} /> : <Lock size={14} />}
                        <span>{isFrozen ? "Unfreeze" : "Freeze"}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {activeTab === "customers" && (
        <div className="panel">
          <h3>Customers Directory</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Accounts</th>
                  <th>Total Balance</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.customer_id}>
                    <td>#{c.customer_id}</td>
                    <td>{c.full_name}</td>
                    <td>{c.email}</td>
                    <td>{c.phone}</td>
                    <td>{c.account_count}</td>
                    <td>${Number(c.total_balance).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="panel" style={{ marginTop: "1rem" }}>
        <h3>
          <ShieldAlert size={17} style={{ verticalAlign: "middle", marginRight: 6 }} />
          Security Audit Logs
        </h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", opacity: 0.7 }}>
                    No audit log entries recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.log_id}>
                    <td>{new Date(log.created_at).toLocaleString()}</td>
                    <td>
                      {log.actor_role} #{log.actor_id ?? "system"}
                    </td>
                    <td>
                      <code>{log.action}</code>
                    </td>
                    <td>
                      {log.target_type ? `${log.target_type} #${log.target_id}` : "—"}
                    </td>
                    <td>{log.details || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
