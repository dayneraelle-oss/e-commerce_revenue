import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { categoryApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import ErrorBanner from "../../components/ErrorBanner";
import { Spinner } from "../../components/Loader";

const EMPTY = { category_name: "", description: "" };

export default function CategoryForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isEdit) return;
    let active = true;
    (async () => {
      try {
        const response = await categoryApi.get(id);
        if (active) {
          setForm({
            category_name: response.data.category_name || "",
            description: response.data.description || "",
          });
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
      category_name: form.category_name.trim(),
      description: form.description.trim() || null,
    };
    try {
      if (isEdit) {
        await categoryApi.update(id, payload);
      } else {
        await categoryApi.create(payload);
      }
      navigate("/categories");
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
        <Link to="/categories" className="text-sm text-brand-600 hover:underline">
          &larr; Back to categories
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {isEdit ? "Edit Category" : "Add Category"}
        </h1>
      </div>

      <div className="card">
        <ErrorBanner message={error} onClose={() => setError("")} />
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label" htmlFor="category_name">
              Category name *
            </label>
            <input
              id="category_name"
              name="category_name"
              value={form.category_name}
              onChange={handleChange}
              className="input"
              required
            />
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
            <Link to="/categories" className="btn-secondary">
              Cancel
            </Link>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Update Category" : "Create Category"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
