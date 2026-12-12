import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { orderApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import PageHeader from "../../components/PageHeader";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import EmptyState from "../../components/EmptyState";
import StatusBadge from "../../components/StatusBadge";
import { currency, formatDateTime } from "../../utils/format";

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await orderApi.list({ status: status || undefined });
      setOrders(response.data);
      setTotal(response.total ?? response.data.length);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async (order) => {
    const confirmed = window.confirm(
      `Delete order #${order.order_id}? Stock will be restored.`
    );
    if (!confirmed) return;
    try {
      await orderApi.remove(order.order_id);
      setOrders((prev) => prev.filter((item) => item.order_id !== order.order_id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Track orders, fulfillment status and totals."
        actionLabel="Create Order"
        actionTo="/orders/add"
      />

      <ErrorBanner message={error} onClose={() => setError("")} />

      <div className="card">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="input sm:max-w-xs"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="paid">Paid</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <span className="text-sm text-slate-500">
            {total} order{total === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <Loader label="Loading orders..." />
        ) : orders.length === 0 ? (
          <EmptyState
            title="No orders found"
            message="Create an order to record a sale."
            action={
              <Link to="/orders/add" className="btn-primary mt-2">
                Create Order
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Order</th>
                  <th className="th">Customer</th>
                  <th className="th">Date</th>
                  <th className="th">Items</th>
                  <th className="th">Total</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.order_id} className="hover:bg-slate-50">
                    <td className="td font-medium text-slate-900">
                      #{order.order_id}
                    </td>
                    <td className="td">{order.customer_name || order.customer_id}</td>
                    <td className="td">{formatDateTime(order.order_date)}</td>
                    <td className="td">{order.items.length}</td>
                    <td className="td font-medium">{currency(order.total_amount)}</td>
                    <td className="td">
                      <StatusBadge status={order.order_status} />
                    </td>
                    <td className="td text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/orders/view/${order.order_id}`)}
                          className="btn-secondary btn-sm"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(order)}
                          className="btn-danger btn-sm"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
