import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { categoryApi, productApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import ErrorBanner from "../../components/ErrorBanner";
import { Spinner } from "../../components/Loader";

const EMPTY = {
  category_id: "",
  product_name: "",
  description: "",
  price: "",
  stock_quantity: "0",
  status: "active",
};

export default function ProductForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const catResponse = await categoryApi.list();
        if (active) setCategories(catResponse.data);

        if (isEdit) {
          const response = await productApi.get(id);
          const p = response.data;
          if (active) {
            setForm({
              category_id: String(p.category_id),
              product_name: p.product_name || "",
              description: p.description || "",
              price: String(p.price ?? ""),
              stock_quantity: String(p.stock_quantity ?? 0),
              status: p.status || "active",
            });
          }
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
  }, [id, isEdit]);

  const handleChange = (event) => {
    setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    const payload = {
      category_id: Number(form.category_id),
      product_name: form.product_name.trim(),
      description: form.description.trim() || null,
      price: form.price === "" ? 0 : Number(form.price),
      stock_quantity: form.stock_quantity === "" ? 0 : Number(form.stock_quantity),
      status: form.status,
    };
    try {
      if (isEdit) {
        await productApi.update(id, payload);
      } else {
        await productApi.create(payload);
      }
      navigate("/products");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <Link to="/products" className="text-sm text-brand-600 hover:underline">
          &larr; Back to products
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {isEdit ? "Edit Product" : "Add Product"}
        </h1>
      </div>

      <div className="card">
        <ErrorBanner message={error} onClose={() => setError("")} />
        {categories.length === 0 && (
          <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-700">
            You need at least one category before adding a product.{" "}
            <Link to="/categories/add" className="font-semibold underline">
              Create a category
            </Link>
            .
          </p>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="product_name">
              Product name *
            </label>
            <input
              id="product_name"
              name="product_name"
              value={form.product_name}
              onChange={handleChange}
              className="input"
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="category_id">
                Category *
              </label>
              <select
                id="category_id"
                name="category_id"
                value={form.category_id}
                onChange={handleChange}
                className="input"
                required
              >
                <option value="">Select category</option>
                {categories.map((category) => (
                  <option key={category.category_id} value={category.category_id}>
                    {category.category_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="status">
                Status
              </label>
              <select
                id="status"
                name="status"
                value={form.status}
                onChange={handleChange}
                className="input"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="out_of_stock">Out of stock</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="price">
                Price (USD) *
              </label>
              <input
                id="price"
                name="price"
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={handleChange}
                className="input"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="stock_quantity">
                Stock quantity *
              </label>
              <input
                id="stock_quantity"
                name="stock_quantity"
                type="number"
                min="0"
                step="1"
                value={form.stock_quantity}
                onChange={handleChange}
                className="input"
                required
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="description">
              Description
            </label>
            <textarea
              id="description"
              name="description"
              value={form.description}
              onChange={handleChange}
              rows={3}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Link to="/products" className="btn-secondary">
              Cancel
            </Link>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Update Product" : "Create Product"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
