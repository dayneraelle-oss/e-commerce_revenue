export default function EmptyState({ title = "No records found", message, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
      <div className="mb-1 text-3xl">🗂️</div>
      <h3 className="text-base font-semibold text-slate-700">{title}</h3>
      {message && <p className="max-w-md text-sm text-slate-500">{message}</p>}
      {action}
    </div>
  );
}
