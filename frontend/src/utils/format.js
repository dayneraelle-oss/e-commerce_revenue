export const currency = (value) => {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
};

export const number = (value) => {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat("en-US").format(Number.isFinite(num) ? num : 0);
};

export const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

export const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const titleCase = (value) => {
  if (!value) return "";
  return String(value)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

export const statusClasses = (status) => {
  const key = String(status || "").toLowerCase();
  switch (key) {
    case "completed":
    case "paid":
    case "active":
    case "delivered":
      return "bg-emerald-100 text-emerald-700";
    case "pending":
    case "processing":
      return "bg-amber-100 text-amber-700";
    case "shipped":
      return "bg-sky-100 text-sky-700";
    case "failed":
    case "cancelled":
    case "inactive":
      return "bg-red-100 text-red-700";
    case "out_of_stock":
      return "bg-slate-200 text-slate-600";
    default:
      return "bg-slate-100 text-slate-600";
  }
};
