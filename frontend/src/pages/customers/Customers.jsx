import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { customerApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import PageHeader from "../../components/PageHeader";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import EmptyState from "../../components/EmptyState";
import { formatDate } from "../../utils/format";

export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const navigate = useNavigate();

  const load = useCallback(async (term = "") => {
    setLoading(true);
    setError("");
    try {
      const response = await customerApi.list({ search: term || undefined });
      setCustomers(response.data);
      setTotal(response.total ?? response.data.length);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search, load]);

  const handleDelete = async (customer) => {
    const confirmed = window.confirm(
      `Delete customer "${customer.first_name} ${customer.last_name}"? This also removes their orders.`
    );
    if (!confirmed) return;
    try {
      await customerApi.remove(customer.customer_id);
      setCustomers((prev) =>
        prev.filter((item) => item.customer_id !== customer.customer_id)
      );
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Create, view and manage your customer base."
        actionLabel="Add Customer"
        actionTo="/customers/add"
      />

      <ErrorBanner message={error} onClose={() => setError("")} />

      <div className="card">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or email..."
            className="input sm:max-w-xs"
          />
          <span className="text-sm text-slate-500">
            {total} customer{total === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <Loader label="Loading customers..." />
        ) : customers.length === 0 ? (
          <EmptyState
            title="No customers found"
            message="Add your first customer to start creating orders."
            action={
              <Link to="/customers/add" className="btn-primary mt-2">
                Add Customer
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Name</th>
                  <th className="th">Email</th>
                  <th className="th">Phone</th>
                  <th className="th">Address</th>
                  <th className="th">Created</th>
                  <th className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((customer) => (
                  <tr key={customer.customer_id} className="hover:bg-slate-50">
                    <td className="td font-medium text-slate-900">
                      {customer.first_name} {customer.last_name}
                    </td>
                    <td className="td">{customer.email}</td>
                    <td className="td">{customer.phone || "-"}</td>
                    <td className="td max-w-xs truncate">{customer.address || "-"}</td>
                    <td className="td">{formatDate(customer.created_at)}</td>
                    <td className="td text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/customers/edit/${customer.customer_id}`)
                          }
                          className="btn-secondary btn-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(customer)}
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
