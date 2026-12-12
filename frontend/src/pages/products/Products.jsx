import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { categoryApi, productApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import PageHeader from "../../components/PageHeader";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import EmptyState from "../../components/EmptyState";
import StatusBadge from "../../components/StatusBadge";
import { currency } from "../../utils/format";

export default function Products() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      try {
        const response = await categoryApi.list();
        setCategories(response.data);
      } catch {
        /* categories filter is non-critical */
      }
    })();
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await productApi.list({
        search: search.trim() || undefined,
        category_id: categoryId || undefined,
        status: status || undefined,
      });
      setProducts(response.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, categoryId, status]);

  useEffect(() => {
    const timer = setTimeout(load, 300);
    return () => clearTimeout(timer);
  }, [load]);

  const handleDelete = async (product) => {
    const confirmed = window.confirm(`Delete product "${product.product_name}"?`);
    if (!confirmed) return;
    try {
      await productApi.remove(product.product_id);
      setProducts((prev) =>
        prev.filter((item) => item.product_id !== product.product_id)
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Products"
        subtitle="Manage catalog, pricing and inventory levels."
        actionLabel="Add Product"
        actionTo="/products/add"
      />

      <ErrorBanner message={error} onClose={() => setError("")} />

      <div className="card">
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products..."
            className="input lg:col-span-2"
          />
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="input"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.category_id} value={category.category_id}>
                {category.category_name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="input"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="out_of_stock">Out of stock</option>
          </select>
        </div>

        {loading ? (
          <Loader label="Loading products..." />
        ) : products.length === 0 ? (
          <EmptyState
            title="No products found"
            message="Add products to your catalog so customers can order them."
            action={
              <Link to="/products/add" className="btn-primary mt-2">
                Add Product
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Product</th>
                  <th className="th">Category</th>
                  <th className="th">Price</th>
                  <th className="th">Stock</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => (
                  <tr key={product.product_id} className="hover:bg-slate-50">
                    <td className="td">
                      <p className="font-medium text-slate-900">
                        {product.product_name}
                      </p>
                      {product.description && (
                        <p className="max-w-xs truncate text-xs text-slate-400">
                          {product.description}
                        </p>
                      )}
                    </td>
                    <td className="td">{product.category_name || "-"}</td>
                    <td className="td font-medium">{currency(product.price)}</td>
                    <td className="td">
                      <span
                        className={
                          product.stock_quantity <= 10
                            ? "font-semibold text-amber-600"
                            : ""
                        }
                      >
                        {product.stock_quantity}
                      </span>
                      {product.stock_quantity <= 10 && (
                        <span className="ml-2 text-xs text-amber-500">low</span>
                      )}
                    </td>
                    <td className="td">
                      <StatusBadge status={product.status} />
                    </td>
                    <td className="td text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/products/edit/${product.product_id}`)
                          }
                          className="btn-secondary btn-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(product)}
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
