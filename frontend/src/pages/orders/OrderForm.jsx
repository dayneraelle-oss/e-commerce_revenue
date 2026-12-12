import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { customerApi, orderApi, productApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import ErrorBanner from "../../components/ErrorBanner";
import { Spinner } from "../../components/Loader";
import { currency } from "../../utils/format";

const newItem = () => ({ product_id: "", quantity: "1" });

export default function OrderForm() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [orderStatus, setOrderStatus] = useState("pending");
  const [items, setItems] = useState([newItem()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [custRes, prodRes] = await Promise.all([
          customerApi.list(),
          productApi.list(),
        ]);
        if (active) {
          setCustomers(custRes.data);
          setProducts(prodRes.data);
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
  }, []);

  const productMap = useMemo(() => {
    const map = {};
    products.forEach((product) => {
      map[product.product_id] = product;
    });
    return map;
  }, [products]);

  const updateItem = (index, field, value) => {
    setItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  };

  const addItem = () => setItems((prev) => [...prev, newItem()]);
  const removeItem = (index) =>
    setItems((prev) => prev.filter((_, idx) => idx !== index));

  const total = items.reduce((sum, item) => {
    const product = productMap[Number(item.product_id)];
    const qty = Number(item.quantity) || 0;
    return sum + (product ? Number(product.price) * qty : 0);
  }, 0);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!customerId) {
      setError("Please select a customer.");
      return;
    }
    const validItems = items
      .filter((item) => item.product_id && Number(item.quantity) > 0)
      .map((item) => ({
        product_id: Number(item.product_id),
        quantity: Number(item.quantity),
      }));

    if (validItems.length === 0) {
      setError("Add at least one product to the order.");
      return;
    }

    const seen = new Set();
    for (const item of validItems) {
      if (seen.has(item.product_id)) {
        setError("Each product can only appear once. Combine quantities instead.");
        return;
      }
      seen.add(item.product_id);
      const product = productMap[item.product_id];
      if (product && item.quantity > product.stock_quantity) {
        setError(
          `Insufficient stock for "${product.product_name}" (available: ${product.stock_quantity}).`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const response = await orderApi.create({
        customer_id: Number(customerId),
        order_status: orderStatus,
        items: validItems,
      });
      navigate(`/orders/view/${response.data.order_id}`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <Link to="/orders" className="text-sm text-brand-600 hover:underline">
          &larr; Back to orders
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Create Order</h1>
      </div>

      <ErrorBanner message={error} onClose={() => setError("")} />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="card space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="customer">
                Customer *
              </label>
              <select
                id="customer"
                value={customerId}
                onChange={(event) => setCustomerId(event.target.value)}
                className="input"
                required
              >
                <option value="">Select customer</option>
                {customers.map((customer) => (
                  <option key={customer.customer_id} value={customer.customer_id}>
                    {customer.first_name} {customer.last_name} ({customer.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="order_status">
                Order status
              </label>
              <select
                id="order_status"
                value={orderStatus}
                onChange={(event) => setOrderStatus(event.target.value)}
                className="input"
              >
                <option value="pending">Pending</option>
                <option value="processing">Processing</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-800">Order Items</h2>
            <button type="button" onClick={addItem} className="btn-secondary btn-sm">
              + Add item
            </button>
          </div>

          <div className="space-y-3">
            {items.map((item, index) => {
              const product = productMap[Number(item.product_id)];
              const lineTotal = product
                ? Number(product.price) * (Number(item.quantity) || 0)
                : 0;
              return (
                <div
                  key={index}
                  className="grid grid-cols-1 items-end gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-12"
                >
                  <div className="sm:col-span-6">
                    <label className="label">Product</label>
                    <select
                      value={item.product_id}
                      onChange={(event) =>
                        updateItem(index, "product_id", event.target.value)
                      }
                      className="input"
                      required
                    >
                      <option value="">Select product</option>
                      {products.map((p) => (
                        <option
                          key={p.product_id}
                          value={p.product_id}
                          disabled={p.stock_quantity <= 0}
                        >
                          {p.product_name} — {currency(p.price)} (stock:{" "}
                          {p.stock_quantity})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Qty</label>
                    <input
                      type="number"
                      min="1"
                      value={item.quantity}
                      onChange={(event) =>
                        updateItem(index, "quantity", event.target.value)
                      }
                      className="input"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Subtotal</label>
                    <div className="input bg-white text-right font-medium">
                      {currency(lineTotal)}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      disabled={items.length === 1}
                      className="btn-danger btn-sm w-full"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4">
            <span className="text-sm font-medium text-slate-600">Order Total</span>
            <span className="text-xl font-bold text-slate-900">
              {currency(total)}
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Link to="/orders" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Creating..." : "Create Order"}
          </button>
        </div>
      </form>
    </div>
  );
}
