import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Calendar,
  Download,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const API_BASE =
  import.meta.env.VITE_API_URL || "https://novabank-api.bhanuprakash.me";

const TOP_OPTIONS = [5, 10, 15, 25, 50, 100];

const formatINR = (val) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(val || 0);

const formatCompactINR = (val) =>
  new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(val || 0);

const cardStyle = {
  background: "linear-gradient(145deg, rgba(17, 24, 39, 0.92), rgba(15, 23, 42, 0.92))",
  border: "1px solid rgba(148, 163, 184, 0.14)",
  borderRadius: "16px",
  padding: "1.4rem",
  boxShadow: "0 12px 30px rgba(0, 0, 0, 0.28)",
};

const iconBadgeStyle = (bg, color) => ({
  width: 40,
  height: 40,
  borderRadius: "12px",
  background: bg,
  color,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
});

const tooltipStyle = {
  backgroundColor: "#0f172a",
  border: "1px solid rgba(148, 163, 184, 0.25)",
  borderRadius: "10px",
  color: "#f8fafc",
  fontSize: "0.84rem",
};

export default function Analytics() {
  const [data, setData] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [topLimit, setTopLimit] = useState(5);
  const [dateDays, setDateDays] = useState(0);
  const [txnType, setTxnType] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [error, setError] = useState("");

  const fetchSummary = useCallback((limit, days, type) => {
    setLoading(true);
    fetch(`${API_BASE}/analytics/summary?limit=${limit}&days=${days}&txn_type=${type}`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem("novabank_token") || ""}`,
      },
    })
      .then((res) => {
        if (res.status === 401 || res.status === 403) {
          throw new Error("Admin access required");
        }
        if (!res.ok) throw new Error("Failed to load analytics data");
        return res.json();
      })
      .then((json) => {
        setData(json);
        setError("");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const fetchAuditLogs = useCallback(() => {
    fetch(`${API_BASE}/analytics/audit-logs?limit=10`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem("novabank_token") || ""}`,
      },
    })
      .then((res) => (res.ok ? res.json() : { logs: [] }))
      .then((json) => setAuditLogs(json.logs || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchSummary(topLimit, dateDays, txnType);
    fetchAuditLogs();
  }, [topLimit, dateDays, txnType, fetchSummary, fetchAuditLogs]);

  const handleRunEtl = async () => {
    setSyncing(true);
    setSyncMessage("");
    try {
      const res = await fetch(`${API_BASE}/analytics/run-etl`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("novabank_token") || ""}`,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.detail || "ETL run failed");
      }
      setSyncMessage("ETL sync complete — warehouse updated.");
      fetchSummary(topLimit, dateDays, txnType);
      fetchAuditLogs();
    } catch (err) {
      setSyncMessage(`Sync error: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows = [
      ["Section", "Name / Month", "Transactions", "Amount (INR)"],
      ...data.branch_volume.map((b) => ["Branch Volume", b.branch_name, b.txn_count, b.total_volume]),
      ...data.monthly_flow.map((m) => ["Monthly Net Flow", `${m.month_name} ${m.year_num}`, m.txn_count, m.net_flow]),
      ...data.top_customers.map((c, i) => [`Top Customer #${i + 1}`, c.full_name, c.txn_count, c.total_volume]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `novabank-analytics-top${topLimit}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div style={{ padding: "2rem", color: "#94a3b8", fontSize: "0.95rem" }}>
        Loading Star Schema warehouse analytics...
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          padding: "1.5rem",
          margin: "2rem",
          borderRadius: "12px",
          background: "rgba(239, 68, 68, 0.12)",
          border: "1px solid rgba(239, 68, 68, 0.3)",
          color: "#fca5a5",
        }}
      >
        Error loading analytics: {error}
      </div>
    );
  }

  const { totals, branch_volume, monthly_flow, top_customers, last_synced } = data;
  const maxCustomerVol = Math.max(
    ...top_customers.map((c) => Number(c.total_volume) || 0),
    1
  );

  const branchChartData = branch_volume.map((b) => ({
    name: b.branch_name,
    volume: Number(b.total_volume) || 0,
    txns: b.txn_count,
  }));

  const monthlyChartData = monthly_flow.map((m) => ({
    label: `${String(m.month_name).slice(0, 3)} ${m.year_num}`,
    net_flow: Number(m.net_flow) || 0,
    txns: m.txn_count,
  }));

  return (
    <div style={{ padding: "2rem", color: "#f8fafc", maxWidth: "1200px" }}>
      {/* Header */}
      <div
        style={{
          marginBottom: "1.75rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              padding: "0.3rem 0.75rem",
              borderRadius: "999px",
              background: "rgba(59, 130, 246, 0.14)",
              border: "1px solid rgba(59, 130, 246, 0.3)",
              color: "#60a5fa",
              fontSize: "0.75rem",
              fontWeight: 600,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              marginBottom: "0.65rem",
            }}
          >
            <Activity size={13} />
            <span>Data Warehouse &middot; Admin Only</span>
          </div>
          <h1 style={{ fontSize: "1.9rem", fontWeight: 700, margin: 0 }}>
            Warehouse Analytics
          </h1>
          <p style={{ color: "#94a3b8", marginTop: "0.35rem", fontSize: "0.92rem" }}>
            NovaBank Star Schema (<code>dw</code>) &middot;{" "}
            {last_synced ? `Last synced: ${last_synced}` : "Auto-refresh daily at 12:00 AM IST"}
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.4rem" }}>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleExportCsv}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                padding: "0.6rem 0.95rem",
                borderRadius: "10px",
                border: "1px solid rgba(148, 163, 184, 0.3)",
                background: "rgba(15, 23, 42, 0.85)",
                color: "#e2e8f0",
                fontSize: "0.86rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Download size={15} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleRunEtl}
              disabled={syncing}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.6rem 1.05rem",
                borderRadius: "10px",
                border: "1px solid rgba(59, 130, 246, 0.45)",
                background: syncing
                  ? "rgba(37, 99, 235, 0.25)"
                  : "linear-gradient(135deg, #2563eb, #1d4ed8)",
                color: "#f8fafc",
                fontSize: "0.86rem",
                fontWeight: 600,
                cursor: syncing ? "not-allowed" : "pointer",
              }}
            >
              <RefreshCw size={15} />
              <span>{syncing ? "Syncing ETL..." : "Run ETL Now"}</span>
            </button>
          </div>
          {syncMessage && (
            <span
              style={{
                fontSize: "0.78rem",
                color: syncMessage.startsWith("Sync error") ? "#fca5a5" : "#34d399",
              }}
            >
              {syncMessage}
            </span>
          )}
        </div>
      </div>

      {/* Global BI Filter Bar */}
      <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1.25rem", alignItems: "center" }}>
        <select
          value={dateDays}
          onChange={(e) => setDateDays(Number(e.target.value))}
          aria-label="Filter by date range"
          style={{
            background: "#0f172a",
            color: "#f8fafc",
            border: "1px solid rgba(148, 163, 184, 0.28)",
            borderRadius: "8px",
            padding: "0.45rem 0.8rem",
            fontSize: "0.85rem",
            cursor: "pointer",
          }}
        >
          <option value={0}>All Time</option>
          <option value={7}>Last 7 Days</option>
          <option value={30}>Last 30 Days</option>
          <option value={90}>Last 90 Days</option>
        </select>

        <select
          value={txnType}
          onChange={(e) => setTxnType(e.target.value)}
          aria-label="Filter by transaction type"
          style={{
            background: "#0f172a",
            color: "#f8fafc",
            border: "1px solid rgba(148, 163, 184, 0.28)",
            borderRadius: "8px",
            padding: "0.45rem 0.8rem",
            fontSize: "0.85rem",
            cursor: "pointer",
          }}
        >
          <option value="ALL">All Types</option>
          <option value="DEPOSIT">Deposits Only</option>
          <option value="WITHDRAWAL">Withdrawals Only</option>
          <option value="TRANSFER">Transfers Only</option>
        </select>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#94a3b8", fontSize: "0.85rem", fontWeight: 500 }}>
              Total Transactions
            </span>
            <div style={iconBadgeStyle("rgba(59, 130, 246, 0.16)", "#60a5fa")}>
              <Activity size={18} />
            </div>
          </div>
          <div style={{ fontSize: "1.85rem", fontWeight: 700, marginTop: "0.75rem" }}>
            {totals?.total_txns ?? 0}
          </div>
          <div style={{ color: "#64748b", fontSize: "0.8rem", marginTop: "0.25rem" }}>
            Synced from OLTP ledger
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#94a3b8", fontSize: "0.85rem", fontWeight: 500 }}>
              Total Volume
            </span>
            <div style={iconBadgeStyle("rgba(99, 102, 241, 0.16)", "#818cf8")}>
              <Wallet size={18} />
            </div>
          </div>
          <div style={{ fontSize: "1.85rem", fontWeight: 700, marginTop: "0.75rem", color: "#93c5fd" }}>
            {formatINR(totals?.total_volume)}
          </div>
          <div style={{ color: "#64748b", fontSize: "0.8rem", marginTop: "0.25rem" }}>
            Gross transaction value
          </div>
        </div>

        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ color: "#94a3b8", fontSize: "0.85rem", fontWeight: 500 }}>
              Net Cash Flow
            </span>
            <div style={iconBadgeStyle("rgba(16, 185, 129, 0.16)", "#34d399")}>
              <TrendingUp size={18} />
            </div>
          </div>
          <div style={{ fontSize: "1.85rem", fontWeight: 700, marginTop: "0.75rem", color: "#34d399" }}>
            {formatINR(totals?.net_flow)}
          </div>
          <div style={{ color: "#64748b", fontSize: "0.8rem", marginTop: "0.25rem" }}>
            Inflows minus outflows
          </div>
        </div>
      </div>

      {/* Interactive Recharts Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "1.25rem",
          marginBottom: "1.5rem",
        }}
      >
        {/* Volume by Branch BarChart */}
        <div style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", marginBottom: "1.1rem" }}>
            <Building2 size={18} color="#60a5fa" />
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, margin: 0 }}>
              Volume by Branch
            </h2>
          </div>
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={branchChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.12)" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={formatCompactINR} tickLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => [formatINR(value), "Volume"]}
                />
                <Bar dataKey="volume" fill="#3b82f6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Monthly Net Flow AreaChart */}
        <div style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", marginBottom: "1.1rem" }}>
            <Calendar size={18} color="#34d399" />
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, margin: 0 }}>
              Monthly Net Flow
            </h2>
          </div>
          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={monthlyChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="netFlowGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.12)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={formatCompactINR} tickLine={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => [formatINR(value), "Net Flow"]}
                />
                <Area
                  type="monotone"
                  dataKey="net_flow"
                  stroke="#34d399"
                  strokeWidth={2}
                  fill="url(#netFlowGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top N Customers with Dropdown */}
      <div style={cardStyle}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginBottom: "1.1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <Users size={18} color="#a78bfa" />
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, margin: 0 }}>
              Top {topLimit} Customers by Volume
            </h2>
          </div>

          <select
            value={topLimit}
            onChange={(e) => setTopLimit(Number(e.target.value))}
            aria-label="Select number of top customers"
            style={{
              background: "#0f172a",
              color: "#f8fafc",
              border: "1px solid rgba(148, 163, 184, 0.28)",
              borderRadius: "8px",
              padding: "0.4rem 0.75rem",
              fontSize: "0.85rem",
              fontWeight: 500,
              cursor: "pointer",
              outline: "none",
            }}
          >
            {TOP_OPTIONS.map((n) => (
              <option key={n} value={n} style={{ background: "#0f172a", color: "#f8fafc" }}>
                Top {n}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.95rem", opacity: loading ? 0.6 : 1, transition: "opacity 0.2s" }}>
          {top_customers.map((c, i) => {
            const pct = Math.max(((Number(c.total_volume) || 0) / maxCustomerVol) * 100, 3);
            return (
              <div key={i}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.88rem", marginBottom: "0.35rem" }}>
                  <span style={{ color: "#e2e8f0", fontWeight: 500 }}>
                    <span style={{ color: "#64748b", marginRight: "0.5rem" }}>#{i + 1}</span>
                    {c.full_name}
                    <span style={{ color: "#64748b", fontWeight: 400, marginLeft: "0.45rem" }}>
                      ({c.txn_count} txns)
                    </span>
                  </span>
                  <span style={{ color: "#f8fafc", fontWeight: 600 }}>
                    {formatINR(c.total_volume)}
                  </span>
                </div>
                <div style={{ height: 7, borderRadius: "999px", background: "rgba(30, 41, 59, 0.9)", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${pct}%`,
                      height: "100%",
                      borderRadius: "999px",
                      background: "linear-gradient(90deg, #6366f1, #10b981)",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Security Audit Logs */}
      <div style={{ ...cardStyle, marginTop: "1.5rem" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 600, margin: "0 0 1rem 0" }}>
          Recent Admin Audit Logs
        </h2>
        {auditLogs.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: "0.86rem", margin: 0 }}>
            No admin audit events recorded yet. Click <strong>Run ETL Now</strong> to log your first event.
          </p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(148, 163, 184, 0.16)", color: "#64748b", textAlign: "left" }}>
                <th style={{ padding: "0.5rem 0" }}>Action</th>
                <th style={{ padding: "0.5rem 0" }}>Actor</th>
                <th style={{ padding: "0.5rem 0" }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.log_id} style={{ borderBottom: "1px solid rgba(148, 163, 184, 0.08)" }}>
                  <td style={{ padding: "0.6rem 0", color: "#60a5fa", fontWeight: 600 }}>{log.action}</td>
                  <td style={{ padding: "0.6rem 0", color: "#e2e8f0" }}>{log.actor_email}</td>
                  <td style={{ padding: "0.6rem 0", color: "#94a3b8" }}>{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
