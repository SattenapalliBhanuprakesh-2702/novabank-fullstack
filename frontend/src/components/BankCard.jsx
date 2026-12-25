import { CreditCard, Lock, CheckCircle2 } from "lucide-react";

export default function BankCard({ account, isSelected = false, onSelect }) {
  const isSavings = account.account_type === "savings";
  const isFrozen = account.status !== "active";
  const maskedNumber = account.account_number
    ? `••••  ••••  ${account.account_number.slice(-4)}`
    : "••••  ••••  0000";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect && onSelect(account)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onSelect && onSelect(account);
      }}
      className={`bank-card ${isSavings ? "card-savings" : "card-checking"} ${
        isSelected ? "selected" : ""
      } ${isFrozen ? "frozen" : ""}`}
    >
      <div className="bank-card-top">
        <span className="bank-card-type">
          {account.account_type.toUpperCase()} ACCOUNT
        </span>
        <CreditCard size={20} />
      </div>

      <div className="bank-card-balance">
        ${Number(account.balance).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </div>

      <div className="bank-card-number">{maskedNumber}</div>

      <div className="bank-card-bottom">
        <span className="bank-card-id">ID: #{account.account_id}</span>
        <span className={`status-pill ${isFrozen ? "pill-frozen" : "pill-active"}`}>
          {isFrozen ? <Lock size={12} /> : <CheckCircle2 size={12} />}
          {isFrozen ? "Frozen" : "Active"}
        </span>
      </div>
    </div>
  );
}