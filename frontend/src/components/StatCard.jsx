export default function StatCard({ label, value, hint, icon, accent = "brand" }) {
  const accents = {
    brand: "bg-brand-50 text-brand-600",
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    sky: "bg-sky-50 text-sky-600",
    rose: "bg-rose-50 text-rose-600",
  };

  return (
    <div className="card flex items-start justify-between">
      <div>
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      </div>
      {icon && (
        <span
          className={`flex h-11 w-11 items-center justify-center rounded-lg text-lg ${
            accents[accent] || accents.brand
          }`}
        >
          {icon}
        </span>
      )}
    </div>
  );
}
