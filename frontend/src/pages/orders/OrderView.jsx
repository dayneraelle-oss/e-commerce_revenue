import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { orderApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import StatusBadge from "../../components/StatusBadge";
import { currency, formatDateTime } from "../../utils/format";

const STATUSES = ["pending", "processing", "shipped", "delivered", "paid", "cancelled"];

export default function OrderView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await orderApi.get(id);
        if (active) {
          setOrder(response.data);
          setStatus(response.data.order_status);
        }
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const handleUpdateStatus = async () => {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const response = await orderApi.update(id, { order_status: status });
      setOrder(response.data);
      setMessage("Order status updated.");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete order #${id}? Stock will be restored.`)) return;
    try {
      await orderApi.remove(id);
      navigate("/orders");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (loading) return <Loader label="Loading order..." />;
  if (error && !order) return <ErrorBanner message={error} />;
  if (!order) return null;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/orders" className="text-sm text-brand-600 hover:underline">
            &larr; Back to orders
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Order #{order.order_id}
          </h1>
        </div>
        <div className="flex gap-2">
          <Link to="/payments" className="btn-secondary">
            Record Payment
          </Link>
          <button type="button" onClick={handleDelete} className="btn-danger">
            Delete Order
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onClose={() => setError("")} />
      {message && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card">
          <p className="text-xs font-medium uppercase text-slate-400">Customer</p>
          <p className="mt-1 font-semibold text-slate-900">
            {order.customer_name || `Customer #${order.customer_id}`}
          </p>
        </div>
        <div className="card">
          <p className="text-xs font-medium uppercase text-slate-400">Order Date</p>
          <p className="mt-1 font-semibold text-slate-900">
            {formatDateTime(order.order_date)}
          </p>
        </div>
        <div className="card">
          <p className="text-xs font-medium uppercase text-slate-400">Total Amount</p>
          <p className="mt-1 text-lg font-bold text-brand-600">
            {currency(order.total_amount)}
          </p>
        </div>
      </div>

      <div className="card mb-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-600">Status:</span>
            <StatusBadge status={order.order_status} />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="input w-auto"
            >
              {STATUSES.map((option) => (
                <option key={option} value={option}>
                  {option.charAt(0).toUpperCase() + option.slice(1)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleUpdateStatus}
              disabled={saving || status === order.order_status}
              className="btn-primary"
            >
              {saving ? "Saving..." : "Update Status"}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr className="bg-slate-50">
                <th className="th">Product</th>
                <th className="th text-right">Unit Price</th>
                <th className="th text-right">Qty</th>
                <th className="th text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => (
                <tr key={item.order_item_id}>
                  <td className="td font-medium text-slate-900">
                    {item.product_name || `Product #${item.product_id}`}
                  </td>
                  <td className="td text-right">{currency(item.unit_price)}</td>
                  <td className="td text-right">{item.quantity}</td>
                  <td className="td text-right font-medium">
                    {currency(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200">
                <td className="td font-semibold" colSpan={3}>
                  Total
                </td>
                <td className="td text-right text-base font-bold text-slate-900">
                  {currency(order.total_amount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
