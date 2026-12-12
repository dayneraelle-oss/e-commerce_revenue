import { useEffect, useState } from "react";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { revenueApi } from "../api/endpoints";
import { getErrorMessage } from "../api/client";
import Loader from "../components/Loader";
import ErrorBanner from "../components/ErrorBanner";
import EmptyState from "../components/EmptyState";
import StatCard from "../components/StatCard";
import {
  PALETTE,
  baseOptions,
} from "../utils/chartSetup";
import { currency, number } from "../utils/format";

const COLORS = {
  brand: "rgba(99, 102, 241, 0.85)",
  brandSoft: "rgba(99, 102, 241, 0.15)",
  emerald: "rgba(16, 185, 129, 0.85)",
  emeraldSoft: "rgba(16, 185, 129, 0.15)",
  amber: "rgba(245, 158, 11, 0.85)",
  sky: "rgba(14, 165, 233, 0.85)",
};

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await revenueApi.dashboard();
        if (active) setData(response.data);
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

  if (loading) return <Loader label="Loading dashboard..." />;
  if (error) return <ErrorBanner message={error} />;
  if (!data) return <EmptyState title="No dashboard data available" />;

  const monthlyLabels = data.monthly_revenue_chart.map((row) => row.label);
  const monthlyValues = data.monthly_revenue_chart.map((row) =>
    Number(row.gross_revenue)
  );

  const categoryLabels = data.revenue_by_category.map((row) => row.category_name);
  const categoryValues = data.revenue_by_category.map((row) =>
    Number(row.total_revenue)
  );

  const ordersLabels = data.orders_per_month.map((row) => row.label);
  const ordersValues = data.orders_per_month.map((row) => row.order_count);

  const topLabels = data.top_selling_products.map((row) => row.product_name);
  const topValues = data.top_selling_products.map((row) => row.total_quantity);

  const growthLabels = data.revenue_growth.map((row) => row.label);
  const growthValues = data.revenue_growth.map((row) => Number(row.net_revenue));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Business overview, revenue trends and top performers.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Revenue"
          value={currency(data.total_revenue)}
          hint="Gross revenue collected"
          icon="💰"
          accent="emerald"
        />
        <StatCard
          label="Monthly Revenue"
          value={currency(data.monthly_revenue)}
          hint="Current month gross"
          icon="📅"
          accent="brand"
        />
        <StatCard
          label="Total Orders"
          value={number(data.total_orders)}
          hint="All time orders"
          icon="🧾"
          accent="sky"
        />
        <StatCard
          label="Total Customers"
          value={number(data.total_customers)}
          hint={`${number(data.total_products)} products • ${number(
            data.pending_payments
          )} pending payments`}
          icon="👥"
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="card xl:col-span-2">
          <h2 className="mb-1 text-base font-semibold text-slate-800">
            Monthly Revenue
          </h2>
          <p className="mb-4 text-xs text-slate-500">Gross revenue per month</p>
          <div className="h-72">
            {monthlyLabels.length ? (
              <Bar
                data={{
                  labels: monthlyLabels,
                  datasets: [
                    {
                      label: "Gross Revenue",
                      data: monthlyValues,
                      backgroundColor: COLORS.brand,
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{
                  ...baseOptions,
                  plugins: { ...baseOptions.plugins, legend: { display: false } },
                  scales: {
                    y: {
                      beginAtZero: true,
                      ticks: { callback: (value) => `$${value}` },
                    },
                  },
                }}
              />
            ) : (
              <EmptyState title="No revenue recorded yet" />
            )}
          </div>
        </div>

        <div className="card">
          <h2 className="mb-1 text-base font-semibold text-slate-800">
            Revenue by Category
          </h2>
          <p className="mb-4 text-xs text-slate-500">Share of sales revenue</p>
          <div className="h-72">
            {categoryLabels.length ? (
              <Doughnut
                data={{
                  labels: categoryLabels,
                  datasets: [
                    {
                      data: categoryValues,
                      backgroundColor: PALETTE,
                      borderWidth: 2,
                      borderColor: "#fff",
                    },
                  ],
                }}
                options={{ ...baseOptions, cutout: "62%" }}
              />
            ) : (
              <EmptyState title="No category sales yet" />
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="card">
          <h2 className="mb-1 text-base font-semibold text-slate-800">
            Orders per Month
          </h2>
          <p className="mb-4 text-xs text-slate-500">Number of orders placed</p>
          <div className="h-72">
            {ordersLabels.length ? (
              <Bar
                data={{
                  labels: ordersLabels,
                  datasets: [
                    {
                      label: "Orders",
                      data: ordersValues,
                      backgroundColor: COLORS.sky,
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{
                  ...baseOptions,
                  plugins: { ...baseOptions.plugins, legend: { display: false } },
                  scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
                }}
              />
            ) : (
              <EmptyState title="No orders yet" />
            )}
          </div>
        </div>

        <div className="card">
          <h2 className="mb-1 text-base font-semibold text-slate-800">
            Top Selling Products
          </h2>
          <p className="mb-4 text-xs text-slate-500">By units sold</p>
          <div className="h-72">
            {topLabels.length ? (
              <Bar
                data={{
                  labels: topLabels,
                  datasets: [
                    {
                      label: "Units sold",
                      data: topValues,
                      backgroundColor: COLORS.amber,
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{
                  ...baseOptions,
                  indexAxis: "y",
                  plugins: { ...baseOptions.plugins, legend: { display: false } },
                  scales: { x: { beginAtZero: true, ticks: { precision: 0 } } },
                }}
              />
            ) : (
              <EmptyState title="No product sales yet" />
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="mb-1 text-base font-semibold text-slate-800">
          Revenue Growth Trend
        </h2>
        <p className="mb-4 text-xs text-slate-500">Net revenue per month</p>
        <div className="h-72">
          {growthLabels.length ? (
            <Line
              data={{
                labels: growthLabels,
                datasets: [
                  {
                    label: "Net Revenue",
                    data: growthValues,
                    borderColor: "#4f46e5",
                    backgroundColor: COLORS.brandSoft,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: "#4f46e5",
                  },
                ],
              }}
              options={{
                ...baseOptions,
                plugins: { ...baseOptions.plugins, legend: { display: false } },
                scales: {
                  y: {
                    beginAtZero: true,
                    ticks: { callback: (value) => `$${value}` },
                  },
                },
              }}
            />
          ) : (
            <EmptyState title="No revenue trend yet" />
          )}
        </div>
      </div>
    </div>
  );
}
