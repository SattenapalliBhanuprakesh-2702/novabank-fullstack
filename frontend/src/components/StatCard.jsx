export default function StatCard({ label, value, icon: Icon, subtitle, accent = "blue" }) {
  return (
    <div className="stat-card">
      <div className="stat-card-header">
        <span className="stat-label">{label}</span>
        {Icon && (
          <div className={`stat-icon accent-${accent}`}>
            <Icon size={18} />
          </div>
        )}
      </div>

      <div className="stat-value">{value}</div>

      {subtitle && <div className="stat-subtitle">{subtitle}</div>}
    </div>
  );
}