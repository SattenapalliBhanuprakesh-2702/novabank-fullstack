import { useEffect, useState } from "react";

const API_BASE =
  import.meta.env.VITE_API_URL || "https://novabank-api.bhanuprakash.me";

const formatINR = (val) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(val || 0);

export default function Analytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${API_BASE}/analytics/summary`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load analytics data");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-6 text-slate-600">Loading Star Schema analytics...</div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-red-600">Error: {error}</div>
    );
  }

  const { totals, branch_volume, monthly_flow, top_customers } = data;

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">
          Warehouse Analytics
        </h1>
        <p className="text-sm text-slate-500">
          Powered by NovaBank Star Schema (`dw`) &middot; Updated daily at 12:00 AM IST
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl shadow p-5 border border-slate-100">
          <p className="text-sm text-slate-500">Total Transactions</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {totals?.total_txns ?? 0}
          </p>
        </div>
        <div className="bg-white rounded-xl shadow p-5 border border-slate-100">
          <p className="text-sm text-slate-500">Total Volume</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">
            {formatINR(totals?.total_volume)}
          </p>
        </div>
        <div className="bg-white rounded-xl shadow p-5 border border-slate-100">
          <p className="text-sm text-slate-500">Net Cash Flow</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">
            {formatINR(totals?.net_flow)}
          </p>
        </div>
      </div>

      {/* Tables Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Volume by Branch */}
        <div className="bg-white rounded-xl shadow p-5 border border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800 mb-3">
            Volume by Branch
          </h2>
          <table className="w-full text-sm text-left">
            <thead className="text-slate-500 border-b">
              <tr>
                <th className="py-2">Branch</th>
                <th className="py-2 text-right">Txns</th>
                <th className="py-2 text-right">Total Volume</th>
              </tr>
            </thead>
            <tbody>
              {branch_volume.map((b, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2 font-medium text-slate-700">
                    {b.branch_name}
                  </td>
                  <td className="py-2 text-right text-slate-600">
                    {b.txn_count}
                  </td>
                  <td className="py-2 text-right font-semibold text-slate-800">
                    {formatINR(b.total_volume)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Monthly Net Flow */}
        <div className="bg-white rounded-xl shadow p-5 border border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800 mb-3">
            Monthly Net Flow
          </h2>
          <table className="w-full text-sm text-left">
            <thead className="text-slate-500 border-b">
              <tr>
                <th className="py-2">Month</th>
                <th className="py-2 text-right">Txns</th>
                <th className="py-2 text-right">Net Flow</th>
              </tr>
            </thead>
            <tbody>
              {monthly_flow.map((m, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2 font-medium text-slate-700">
                    {m.month_name} {m.year_num}
                  </td>
                  <td className="py-2 text-right text-slate-600">
                    {m.txn_count}
                  </td>
                  <td
                    className={`py-2 text-right font-semibold ${
                      m.net_flow >= 0 ? "text-emerald-600" : "text-red-600"
                    }`}
                  >
                    {formatINR(m.net_flow)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top 5 Customers */}
      <div className="bg-white rounded-xl shadow p-5 border border-slate-100">
        <h2 className="text-lg font-semibold text-slate-800 mb-3">
          Top 5 Customers by Volume
        </h2>
        <table className="w-full text-sm text-left">
          <thead className="text-slate-500 border-b">
            <tr>
              <th className="py-2">Customer</th>
              <th className="py-2 text-right">Txns</th>
              <th className="py-2 text-right">Total Volume</th>
            </tr>
          </thead>
          <tbody>
            {top_customers.map((c, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="py-2 font-medium text-slate-700">
                  {c.full_name}
                </td>
                <td className="py-2 text-right text-slate-600">
                  {c.txn_count}
                </td>
                <td className="py-2 text-right font-semibold text-slate-800">
                  {formatINR(c.total_volume)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
