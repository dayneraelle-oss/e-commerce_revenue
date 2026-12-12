import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { categoryApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import PageHeader from "../../components/PageHeader";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import EmptyState from "../../components/EmptyState";

export default function Categories() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await categoryApi.list();
      setCategories(response.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (category) => {
    const confirmed = window.confirm(
      `Delete category "${category.category_name}"? All products in this category will also be deleted.`
    );
    if (!confirmed) return;
    try {
      await categoryApi.remove(category.category_id);
      setCategories((prev) =>
        prev.filter((item) => item.category_id !== category.category_id)
      );
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Categories"
        subtitle="Organize products into categories."
        actionLabel="Add Category"
        actionTo="/categories/add"
      />

      <ErrorBanner message={error} onClose={() => setError("")} />

      <div className="card">
        {loading ? (
          <Loader label="Loading categories..." />
        ) : categories.length === 0 ? (
          <EmptyState
            title="No categories found"
            message="Create a category before adding products."
            action={
              <Link to="/categories/add" className="btn-primary mt-2">
                Add Category
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">#</th>
                  <th className="th">Category</th>
                  <th className="th">Description</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((category) => (
                  <tr key={category.category_id} className="hover:bg-slate-50">
                    <td className="td text-slate-400">{category.category_id}</td>
                    <td className="td font-medium text-slate-900">
                      {category.category_name}
                    </td>
                    <td className="td max-w-md truncate">
                      {category.description || "-"}
                    </td>
                    <td className="td text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/categories/edit/${category.category_id}`)
                          }
                          className="btn-secondary btn-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(category)}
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
