
import { useEffect, useState } from "react";
import {
  Wallet,
  ShoppingCart,
  CheckCircle2,
  Clock,
  Users,
  Package,
  AlertTriangle,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import api from "../../services/api";

const formatMoney = (value) =>
  `৳${Number(value || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (value) => {
  if (!value) return "N/A";
  return new Date(value).toLocaleDateString("en-GB");
};

function StatCard({ title, value, subtitle, icon: Icon }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-500">{title}</p>
        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
          <Icon size={19} />
        </div>
      </div>
      <h2 className="text-2xl font-bold text-gray-900 mt-3">{value}</h2>
      <p className="text-xs text-gray-400 mt-1">{subtitle}</p>
    </div>
  );
}

function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await api.get("analytics/dashboard/");
      setData(response.data);
    } catch (err) {
      console.error("Dashboard API error:", err);
      setError(
        err.response?.data?.detail ||
        "Unable to load dashboard data. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-64 gap-3 text-gray-500">
        <RefreshCw className="animate-spin" size={20} />
        Loading dashboard data...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-center">
        <p className="text-red-600 mb-4">{error}</p>
        <button
          onClick={fetchDashboard}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm"
        >
          Try Again
        </button>
      </div>
    );
  }

  const sales = data.sales_overview || [];
  const maxRevenue = Math.max(
    ...sales.map((item) => Number(item.revenue || 0)),
    1
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Overview Dashboard
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Business performance and operational summary
          </p>
        </div>

        <button
          onClick={fetchDashboard}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm hover:bg-gray-50"
        >
          <RefreshCw size={15} />
          Refresh Data
        </button>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Gross Revenue"
          value={formatMoney(data.total_revenue)}
          subtitle="Revenue from completed orders"
          icon={Wallet}
        />

        <StatCard
          title="Total Orders"
          value={data.total_orders ?? 0}
          subtitle={`${data.completed_orders ?? 0} completed orders`}
          icon={ShoppingCart}
        />

        <StatCard
          title="Pending Orders"
          value={data.pending_orders ?? 0}
          subtitle="Orders waiting for completion"
          icon={Clock}
        />

        <StatCard
          title="Completed Orders"
          value={data.completed_orders ?? 0}
          subtitle="Successfully completed orders"
          icon={CheckCircle2}
        />

        <StatCard
          title="Total Customers"
          value={data.total_customers ?? 0}
          subtitle="Active customers"
          icon={Users}
        />

        <StatCard
          title="Total Products"
          value={data.total_products ?? 0}
          subtitle="Active products"
          icon={Package}
        />

        <StatCard
          title="Low Stock Items"
          value={data.low_stock_count ?? 0}
          subtitle="Products needing restocking"
          icon={AlertTriangle}
        />
      </div>

      {/* Sales Overview and Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-5">
            <TrendingUp className="text-indigo-600" size={19} />
            <div>
              <h2 className="font-bold text-gray-900">Sales Overview</h2>
              <p className="text-xs text-gray-500">
                Monthly revenue from completed orders
              </p>
            </div>
          </div>

          {sales.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">
              No sales data available.
            </p>
          ) : (
            <div className="space-y-5">
              {sales.map((item, index) => (
                <div key={index}>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-gray-600">
                      {new Date(item.month).toLocaleDateString("en-GB", {
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <span className="font-semibold text-gray-900">
                      {formatMoney(item.revenue)}
                    </span>
                  </div>

                  <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{
                        width: `${(Number(item.revenue || 0) / maxRevenue) * 100}%`,
                      }}
                    />
                  </div>

                  <p className="text-xs text-gray-400 mt-1">
                    {item.orders} orders
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-5">
            <AlertTriangle className="text-amber-500" size={19} />
            <div>
              <h2 className="font-bold text-gray-900">Low Stock Products</h2>
              <p className="text-xs text-gray-500">
                Products at or below reorder level
              </p>
            </div>
          </div>

          {!data.low_stock_products?.length ? (
            <p className="text-sm text-gray-400 py-8 text-center">
              No low-stock products.
            </p>
          ) : (
            <div className="space-y-3">
              {data.low_stock_products.map((product, index) => (
                <div
                  key={index}
                  className="flex justify-between items-center border-b border-gray-100 pb-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-gray-800">
                      {product.name}
                    </p>
                    <p className="text-xs text-gray-400">
                      SKU: {product.sku}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-amber-600">
                    {product.quantity} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Orders */}
      <section className="bg-white border border-gray-200 rounded-xl p-5">
        <h2 className="font-bold text-gray-900 mb-1">
          Recent Customer Orders
        </h2>
        <p className="text-xs text-gray-500 mb-4">
          Latest five orders from your organization
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left min-w-[600px]">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs uppercase">
                <th className="p-3">Order ID</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Date</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Amount</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {(data.recent_orders || []).map((order, index) => (
                <tr key={index} className="hover:bg-gray-50">
                  <td className="p-3 font-semibold text-indigo-600">
                    {order.order_number}
                  </td>
                  <td className="p-3 text-gray-800">
                    {order.customer || "N/A"}
                  </td>
                  <td className="p-3 text-gray-500">
                    {formatDate(order.created_at)}
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-700 text-xs">
                      {order.status}
                    </span>
                  </td>
                  <td className="p-3 text-right font-semibold">
                    {formatMoney(order.total_amount)}
                  </td>
                </tr>
              ))}

              {!data.recent_orders?.length && (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-gray-400">
                    No recent orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
