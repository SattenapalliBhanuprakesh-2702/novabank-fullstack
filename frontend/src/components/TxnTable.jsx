import { useState } from "react";
import { Download, Search } from "lucide-react";

export default function TxnTable({ transactions = [] }) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const filtered = transactions.filter((txn) => {
    const matchesType = typeFilter === "all" || txn.txn_type === typeFilter;
    const query = search.trim().toLowerCase();
    const matchesSearch =
      !query ||
      txn.reference_id?.toLowerCase().includes(query) ||
      txn.description?.toLowerCase().includes(query);
    return matchesType && matchesSearch;
  });

  function exportCsv() {
    if (filtered.length === 0) return;
    const header = "Date,Type,Reference,Description,Amount";
    const rows = filtered.map((t) => {
      const date = new Date(t.txn_timestamp).toISOString().split("T")[0];
      const desc = `"${(t.description || "").replace(/"/g, '""')}"`;
      return `${date},${t.txn_type},${t.reference_id},${desc},${t.amount}`;
    });
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "novabank-statement.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h3>Recent Transactions</h3>
        <div className="table-controls">
          <div className="search-box">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search ref or note..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">All Types</option>
            <option value="deposit">Deposits</option>
            <option value="withdrawal">Withdrawals</option>
            <option value="transfer_in">Transfer In</option>
            <option value="transfer_out">Transfer Out</option>
          </select>

          <button type="button" className="btn-secondary" onClick={exportCsv}>
            <Download size={15} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Reference</th>
              <th>Description</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan="5" className="empty-row">
                  No matching transactions found.
                </td>
              </tr>
            ) : (
              filtered.map((txn) => {
                const isCredit =
                  txn.txn_type === "deposit" || txn.txn_type === "transfer_in";
                return (
                  <tr key={txn.transaction_id}>
                    <td>{new Date(txn.txn_timestamp).toLocaleDateString()}</td>
                    <td>
                      <span className={`txn-badge ${isCredit ? "credit" : "debit"}`}>
                        {txn.txn_type.replace("_", " ")}
                      </span>
                    </td>
                    <td>
                      <code>{txn.reference_id}</code>
                    </td>
                    <td>{txn.description || "-"}</td>
                    <td className={isCredit ? "amt-pos" : "amt-neg"}>
                      {isCredit ? "+" : "-"}$
                      {Number(txn.amount).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}