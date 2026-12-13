import { useEffect, useState } from "react";
import {
  createOrder,
  downloadReceiptPdf,
  getCustomers,
  getOrders,
  getProducts,
  saveDownload,
} from "../services/sales";

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function OrdersPage() {
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [customerId, setCustomerId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [productResponse, customerResponse, orderResponse] = await Promise.all([
        getProducts(),
        getCustomers(),
        getOrders(),
      ]);
      setProducts((productResponse.results || []).filter((product) => product.is_active));
      setCustomers((customerResponse.results || []).filter((customer) => customer.is_active));
      setOrders(orderResponse.results || []);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Unable to load orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const order = await createOrder({
        status: "COMPLETED",
        payment_method: "CASH",
        customer: customerId ? Number(customerId) : null,
        items: [{ product: Number(productId), quantity: Number(quantity) }],
      });
      setOrders((current) => [order, ...current]);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Unable to create the order.");
    } finally {
      setSaving(false);
    }
  };

  const handleReceiptDownload = async (order) => {
    setDownloadingId(order.id);
    try {
      const pdf = await downloadReceiptPdf(order.id);
      saveDownload(pdf, `${order.receipt_number || order.order_number}.pdf`);
    } catch (requestError) {
      setError(requestError.message || "Unable to download the receipt.");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Orders</h1>
        <p className="mt-1 text-sm text-gray-500">Create paid orders and download their receipts.</p>
      </header>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-4">
        <select
          required
          aria-label="Product"
          value={productId}
          onChange={(event) => setProductId(event.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">Select product</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name} · {formatMoney(product.selling_price)}
            </option>
          ))}
        </select>
        <input
          required
          min="1"
          type="number"
          aria-label="Quantity"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <select
          aria-label="Customer"
          value={customerId}
          onChange={(event) => setCustomerId(event.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          <option value="">Walk-in customer</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>{customer.name}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={saving || !products.length}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Creating…" : "Create paid order"}
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {loading ? (
          <p className="p-4 text-sm text-gray-500">Loading orders…</p>
        ) : orders.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">No orders yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td className="px-4 py-3 font-medium text-gray-900">{order.order_number}</td>
                    <td className="px-4 py-3">{order.customer_name}</td>
                    <td className="px-4 py-3">{order.status}</td>
                    <td className="px-4 py-3 text-right">{formatMoney(order.total_amount)}</td>
                    <td className="px-4 py-3 text-right">
                      {order.status === "COMPLETED" && (
                        <button
                          type="button"
                          onClick={() => handleReceiptDownload(order)}
                          disabled={downloadingId === order.id}
                          className="font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                        >
                          {downloadingId === order.id ? "Preparing…" : "Download PDF"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default OrdersPage;
