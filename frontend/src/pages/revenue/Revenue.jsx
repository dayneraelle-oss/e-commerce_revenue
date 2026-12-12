import { useEffect, useState } from "react";
import { Bar } from "react-chartjs-2";
import { revenueApi } from "../../api/endpoints";
import { getErrorMessage } from "../../api/client";
import PageHeader from "../../components/PageHeader";
import Loader from "../../components/Loader";
import ErrorBanner from "../../components/ErrorBanner";
import EmptyState from "../../components/EmptyState";
import StatCard from "../../components/StatCard";
import { baseOptions } from "../../utils/chartSetup";
import { currency, formatDate, number } from "../../utils/format";

const TABS = [
  { key: "daily", label: "Daily" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
];

export default function Revenue() {
  const [summary, setSummary] = useState(null);
  const [daily, setDaily] = useState([]);
  const [monthly, setMonthly] = useState([]);
  const [yearly, setYearly] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("monthly");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [sumRes, dailyRes, monthlyRes, yearlyRes] = await Promise.all([
          revenueApi.summary(),
          revenueApi.daily(),
          revenueApi.monthly(),
          revenueApi.yearly(),
        ]);
        if (active) {
          setSummary(sumRes.data);
          setDaily(dailyRes.data);
          setMonthly(monthlyRes.data);
          setYearly(yearlyRes.data);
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

  if (loading) return <Loader label="Loading revenue reports..." />;
  if (error) return <ErrorBanner message={error} />;

  const chartLabels = monthly.map((row) => row.label);
  const grossValues = monthly.map((row) => Number(row.gross_revenue));
  const netValues = monthly.map((row) => Number(row.net_revenue));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revenue Reports"
        subtitle="Daily, monthly and yearly revenue with tax breakdown."
      />

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Gross Revenue"
            value={currency(summary.total_revenue)}
            hint="Sum of completed payments"
            icon="💰"
            accent="emerald"
          />
          <StatCard
            label="Tax Collected (12%)"
            value={currency(summary.total_tax)}
            hint="Gross revenue × 0.12"
            icon="🧮"
            accent="amber"
          />
          <StatCard
            label="Net Revenue"
            value={currency(summary.total_net_revenue)}
            hint="Gross revenue − tax"
            icon="📈"
            accent="brand"
          />
          <StatCard
            label="This Month"
            value={currency(summary.monthly_revenue)}
            hint={`${number(summary.pending_payments)} pending payment(s)`}
            icon="📅"
            accent="sky"
          />
        </div>
      )}

      <div className="card">
        <h2 className="mb-1 text-base font-semibold text-slate-800">
          Monthly Gross vs Net Revenue
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Compare revenue before and after tax.
        </p>
        <div className="h-80">
          {chartLabels.length ? (
            <Bar
              data={{
                labels: chartLabels,
                datasets: [
                  {
                    label: "Gross Revenue",
                    data: grossValues,
                    backgroundColor: "rgba(99, 102, 241, 0.85)",
                    borderRadius: 6,
                  },
                  {
                    label: "Net Revenue",
                    data: netValues,
                    backgroundColor: "rgba(16, 185, 129, 0.85)",
                    borderRadius: 6,
                  },
                ],
              }}
              options={{
                ...baseOptions,
                scales: {
                  y: { beginAtZero: true, ticks: { callback: (v) => `$${v}` } },
                },
              }}
            />
          ) : (
            <EmptyState title="No revenue recorded yet" />
          )}
        </div>
      </div>

      <div className="card">
        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={
                tab === item.key
                  ? "btn-primary btn-sm"
                  : "btn-secondary btn-sm"
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {tab === "daily" && (
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Date</th>
                  <th className="th text-right">Gross</th>
                  <th className="th text-right">Tax</th>
                  <th className="th text-right">Net</th>
                  <th className="th text-right">Payments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {daily.length === 0 ? (
                  <tr>
                    <td className="td text-slate-500" colSpan={5}>
                      No daily revenue data.
                    </td>
                  </tr>
                ) : (
                  daily.map((row) => (
                    <tr key={row.date} className="hover:bg-slate-50">
                      <td className="td font-medium">{formatDate(row.date)}</td>
                      <td className="td text-right">{currency(row.gross_revenue)}</td>
                      <td className="td text-right">{currency(row.tax_amount)}</td>
                      <td className="td text-right">{currency(row.net_revenue)}</td>
                      <td className="td text-right">{row.payment_count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "monthly" && (
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Month</th>
                  <th className="th text-right">Gross</th>
                  <th className="th text-right">Tax</th>
                  <th className="th text-right">Net</th>
                  <th className="th text-right">Payments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthly.length === 0 ? (
                  <tr>
                    <td className="td text-slate-500" colSpan={5}>
                      No monthly revenue data.
                    </td>
                  </tr>
                ) : (
                  monthly.map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50">
                      <td className="td font-medium">{row.label}</td>
                      <td className="td text-right">{currency(row.gross_revenue)}</td>
                      <td className="td text-right">{currency(row.tax_amount)}</td>
                      <td className="td text-right">{currency(row.net_revenue)}</td>
                      <td className="td text-right">{row.order_count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "yearly" && (
            <table className="table-base">
              <thead>
                <tr className="bg-slate-50">
                  <th className="th">Year</th>
                  <th className="th text-right">Gross</th>
                  <th className="th text-right">Tax</th>
                  <th className="th text-right">Net</th>
                  <th className="th text-right">Payments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yearly.length === 0 ? (
                  <tr>
                    <td className="td text-slate-500" colSpan={5}>
                      No yearly revenue data.
                    </td>
                  </tr>
                ) : (
                  yearly.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50">
                      <td className="td font-medium">{row.year}</td>
                      <td className="td text-right">{currency(row.gross_revenue)}</td>
                      <td className="td text-right">{currency(row.tax_amount)}</td>
                      <td className="td text-right">{currency(row.net_revenue)}</td>
                      <td className="td text-right">{row.order_count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
