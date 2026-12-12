import { useCallback, useEffect, useMemo, useState } from "react";
import { orderApi, paymentApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import PageHeader from "../../components/PageHeader";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import EmptyState from "../../components/EmptyState";
import StatusBadge from "../../components/StatusBadge";
import Modal from "../../components/Modal";
import { currency, formatDateTime, titleCase } from "../../utils/format";

const METHODS = ["cash", "credit_card", "debit_card", "paypal", "bank_transfer"];
const FILTERS = ["", "pending", "completed", "failed"];

const emptyForm = {
  order_id: "",
  amount_paid: "",
  payment_method: "cash",
  payment_status: "completed",
};

export default function Payments() {
  const [payments, setPayments] = useState([]);
  const [total, setTotal] = useState(0);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await paymentApi.list({
        status: statusFilter || undefined,
      });
      setPayments(response.data);
      setTotal(response.total ?? response.data.length);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    (async () => {
      try {
        const response = await orderApi.list({ limit: 500 });
        setOrders(response.data);
      } catch {
        /* non-critical */
      }
    })();
  }, []);

  const paidOrderIds = useMemo(
    () => new Set(payments.map((payment) => payment.order_id)),
    [payments]
  );

  const availableOrders = useMemo(
    () => orders.filter((order) => !paidOrderIds.has(order.order_id)),
    [orders, paidOrderIds]
  );

  const openModal = () => {
    setForm(emptyForm);
    setFormError("");
    setModalOpen(true);
  };

  const handleOrderSelect = (orderId) => {
    const order = orders.find((item) => String(item.order_id) === orderId);
    setForm((prev) => ({
      ...prev,
      order_id: orderId,
      amount_paid: order ? String(order.total_amount) : "",
    }));
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!form.order_id) {
      setFormError("Please select an order.");
      return;
    }
    setSaving(true);
    try {
      await paymentApi.create({
        order_id: Number(form.order_id),
        amount_paid: Number(form.amount_paid || 0),
        payment_method: form.payment_method,
        payment_status: form.payment_status,
      });
      setModalOpen(false);
      await loadPayments();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const markCompleted = async (payment) => {
    try {
      await paymentApi.update(payment.payment_id, {
        payment_status: "completed",
      });
      await loadPayments();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleDelete = async (payment) => {
    const confirmed = window.confirm(
      `Delete payment #${payment.payment_id}? This removes its revenue entry and reopens the order.`
    );
    if (!confirmed) return;
    try {
      await paymentApi.remove(payment.payment_id);
      setPayments((prev) =>
        prev.filter((item) => item.payment_id !== payment.payment_id)
      );
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Record payments and track settlement status."
      >
        <button type="button" onClick={openModal} className="btn-primary">
          + Record Payment
        </button>
      </PageHeader>

      <ErrorBanner message={error} onClose={() => setError("")} />

      <div className="card">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="input sm:max-w-xs"
          >
            {FILTERS.map((value) => (
              <option key={value || "all"} value={value}>
                {value ? titleCase(value) : "All statuses"}
              </option>
            ))}
          </select>
          <span className="text-sm text-slate-500">
            {total} payment{total === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <Loader label="Loading payments..." />
        ) : payments.length === 0 ? (
          <EmptyState
            title="No payments recorded"
            message="Record a payment against an order to recognize revenue."
            action={
              <button type="button" onClick={openModal} className="btn-primary mt-2">
                Record Payment
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Payment</th>
                  <th className="th">Order</th>
                  <th className="th">Customer</th>
                  <th className="th">Amount</th>
                  <th className="th">Method</th>
                  <th className="th">Status</th>
                  <th className="th">Date</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((payment) => (
                  <tr key={payment.payment_id} className="hover:bg-slate-50">
                    <td className="td font-medium text-slate-900">
                      #{payment.payment_id}
                    </td>
                    <td className="td">#{payment.order_id}</td>
                    <td className="td">{payment.customer_name || "-"}</td>
                    <td className="td font-medium">
                      {currency(payment.amount_paid)}
                    </td>
                    <td className="td">{titleCase(payment.payment_method)}</td>
                    <td className="td">
                      <StatusBadge status={payment.payment_status} />
                    </td>
                    <td className="td">{formatDateTime(payment.payment_date)}</td>
                    <td className="td text-right">
                      <div className="flex justify-end gap-2">
                        {payment.payment_status !== "completed" && (
                          <button
                            type="button"
                            onClick={() => markCompleted(payment)}
                            className="btn-secondary btn-sm"
                          >
                            Mark Completed
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(payment)}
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

      <Modal
        open={modalOpen}
        title="Record Payment"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payment-form"
              className="btn-primary"
              disabled={saving}
            >
              {saving ? "Saving..." : "Record Payment"}
            </button>
          </>
        }
      >
        <ErrorBanner message={formError} onClose={() => setFormError("")} />
        <form id="payment-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="label" htmlFor="order_id">
              Order *
            </label>
            <select
              id="order_id"
              value={form.order_id}
              onChange={(event) => handleOrderSelect(event.target.value)}
              className="input"
              required
            >
              <option value="">Select an unpaid order</option>
              {availableOrders.map((order) => (
                <option key={order.order_id} value={order.order_id}>
                  #{order.order_id} — {order.customer_name || "Customer"}{" "}
                  ({currency(order.total_amount)})
                </option>
              ))}
            </select>
            {availableOrders.length === 0 && (
              <p className="mt-1 text-xs text-amber-600">
                All orders already have a payment record.
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="amount_paid">
                Amount paid *
              </label>
              <input
                id="amount_paid"
                type="number"
                min="0"
                step="0.01"
                value={form.amount_paid}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, amount_paid: event.target.value }))
                }
                className="input"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="payment_method">
                Method
              </label>
              <select
                id="payment_method"
                value={form.payment_method}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    payment_method: event.target.value,
                  }))
                }
                className="input"
              >
                {METHODS.map((method) => (
                  <option key={method} value={method}>
                    {titleCase(method)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="payment_status">
              Payment status
            </label>
            <select
              id="payment_status"
              value={form.payment_status}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, payment_status: event.target.value }))
              }
              className="input"
            >
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Completed payments generate revenue automatically (12% tax).
            </p>
          </div>
        </form>
      </Modal>
    </div>
  );
}
