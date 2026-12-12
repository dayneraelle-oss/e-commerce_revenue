import { Link } from "react-router-dom";

export default function PageHeader({ title, subtitle, actionLabel, actionTo, children }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-2">
        {children}
        {actionLabel && actionTo && (
          <Link to={actionTo} className="btn-primary">
            <span className="text-base leading-none">+</span>
            {actionLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
