import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { customerApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import ErrorBanner from "../../components/ErrorBanner";
import { Spinner } from "../../components/Loader";

const EMPTY = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  address: "",
};

export default function CustomerForm() {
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
        const response = await customerApi.get(id);
        if (active) {
          const c = response.data;
          setForm({
            first_name: c.first_name || "",
            last_name: c.last_name || "",
            email: c.email || "",
            phone: c.phone || "",
            address: c.address || "",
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
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      address: form.address.trim() || null,
    };
    try {
      if (isEdit) {
        await customerApi.update(id, payload);
      } else {
        await customerApi.create(payload);
      }
      navigate("/customers");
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
        <Link to="/customers" className="text-sm text-brand-600 hover:underline">
          &larr; Back to customers
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {isEdit ? "Edit Customer" : "Add Customer"}
        </h1>
      </div>

      <div className="card">
        <ErrorBanner message={error} onClose={() => setError("")} />
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="first_name">
                First name *
              </label>
              <input
                id="first_name"
                name="first_name"
                value={form.first_name}
                onChange={handleChange}
                className="input"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="last_name">
                Last name *
              </label>
              <input
                id="last_name"
                name="last_name"
                value={form.last_name}
                onChange={handleChange}
                className="input"
                required
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="email">
              Email *
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={form.email}
              onChange={handleChange}
              className="input"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="phone">
              Phone
            </label>
            <input
              id="phone"
              name="phone"
              value={form.phone}
              onChange={handleChange}
              className="input"
            />
          </div>
          <div>
            <label className="label" htmlFor="address">
              Address
            </label>
            <textarea
              id="address"
              name="address"
              value={form.address}
              onChange={handleChange}
              rows={3}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Link to="/customers" className="btn-secondary">
              Cancel
            </Link>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Update Customer" : "Create Customer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
