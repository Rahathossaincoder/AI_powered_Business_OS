import { useEffect, useState } from "react";
import { getAllActiveCustomers } from "../../services/customerService";
import { getBranches } from "../../services/inventoryService";
import {
  cancelOrder,
  completeOrder,
  createOrder,
  getOrderSummary,
  getOrders,
} from "../../services/orderService";
import { getActiveProducts } from "../../services/productService";

const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "CARD", label: "Card" },
  { value: "MOBILE_PAYMENT", label: "Mobile Payment" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "OTHER", label: "Other" },
];

const EMPTY_LINE = { product: "", quantity: 1, unit_price: "", discount: 0 };

function getErrorMessage(error) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([field, messages]) => {
        const detail = Array.isArray(messages) ? messages.join(" ") : String(messages);
        return `${field}: ${detail}`;
      })
      .join(" ");
  }
  return "The request could not be completed. Please try again.";
}

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function OrderStatusBadge({ status }) {
  const styles = {
    COMPLETED: "bg-emerald-50 text-emerald-700",
    PENDING: "bg-amber-50 text-amber-700",
    DRAFT: "bg-slate-100 text-slate-700",
    CANCELLED: "bg-rose-50 text-rose-700",
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[status] || "bg-gray-100 text-gray-600"}`}>
      {status}
    </span>
  );
}

function Orders() {
  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    pending: 0,
    completed: 0,
    cancelled: 0,
    revenue: 0,
  });
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [ordering, setOrdering] = useState("-created_at");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [customers, setCustomers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [products, setProducts] = useState([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [orderForm, setOrderForm] = useState({
    customer: "",
    branch: "",
    status: "PENDING",
    payment_method: "CASH",
    discount: 0,
    tax_rate: 0,
    notes: "",
    items: [{ ...EMPTY_LINE }],
  });
  const [savingOrder, setSavingOrder] = useState(false);
  const [formError, setFormError] = useState("");

  const [detailOrder, setDetailOrder] = useState(null);
  const [completingOrder, setCompletingOrder] = useState(null);
  const [completeMethod, setCompleteMethod] = useState("CASH");
  const [actionLoading, setActionLoading] = useState(false);

  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const requestKey = JSON.stringify([page, search, statusFilter, dateFrom, dateTo, ordering, refreshKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;
    Promise.all([getAllActiveCustomers(), getBranches(), getActiveProducts()])
      .then(([custList, branchRes, prodList]) => {
        if (!active) return;
        setCustomers(custList);
        const branchData = branchRes.data;
        const branchList = Array.isArray(branchData) ? branchData : branchData?.results ?? [];
        setBranches(branchList);
        setProducts(prodList);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      getOrders({
        page,
        page_size: 10,
        search: search || undefined,
        status: statusFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        ordering,
      }),
      getOrderSummary(),
    ])
      .then(([listRes, summaryRes]) => {
        if (!active) return;
        const data = listRes.data;
        const rows = Array.isArray(data) ? data : data.results ?? [];
        setOrders(rows);
        setPagination({
          count: Array.isArray(data) ? data.length : data.count ?? rows.length,
          next: Array.isArray(data) ? null : data.next,
          previous: Array.isArray(data) ? null : data.previous,
        });
        setSummary(
          summaryRes.data || { total: 0, pending: 0, completed: 0, cancelled: 0, revenue: 0 }
        );
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [page, search, statusFilter, dateFrom, dateTo, ordering, requestKey]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const openNewOrder = () => {
    const defaultBranchId = branches[0]?.branch_id ?? branches[0]?.id ?? "";
    setOrderForm({
      customer: "",
      branch: defaultBranchId ? String(defaultBranchId) : "",
      status: "PENDING",
      payment_method: "CASH",
      discount: 0,
      tax_rate: 0,
      notes: "",
      items: [{ ...EMPTY_LINE }],
    });
    setFormError("");
    setCreateOpen(true);
  };

  const updateLine = (index, patch) => {
    setOrderForm((prev) => {
      const nextItems = prev.items.map((line, i) => (i === index ? { ...line, ...patch } : line));
      return { ...prev, items: nextItems };
    });
  };

  const handleProductChange = (index, productId) => {
    const prod = products.find((p) => String(p.id) === String(productId));
    updateLine(index, {
      product: productId,
      unit_price: prod ? String(prod.selling_price) : "",
    });
  };

  const addLine = () => {
    setOrderForm((prev) => ({ ...prev, items: [...prev.items, { ...EMPTY_LINE }] }));
  };

  const removeLine = (index) => {
    setOrderForm((prev) => ({
      ...prev,
      items: prev.items.length > 1 ? prev.items.filter((_, i) => i !== index) : prev.items,
    }));
  };

  const lineTotals = orderForm.items.map((line) => {
    const qty = Number(line.quantity || 0);
    const price = Number(line.unit_price || 0);
    const disc = Number(line.discount || 0);
    return Math.max(0, qty * price - disc);
  });
  const subtotalEstimate = lineTotals.reduce((acc, v) => acc + v, 0);
  const afterDiscount = Math.max(0, subtotalEstimate - Number(orderForm.discount || 0));
  const taxEstimate = afterDiscount * (Number(orderForm.tax_rate || 0) / 100);
  const grandTotalEstimate = afterDiscount + taxEstimate;

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setFormError("");
    setSavingOrder(true);

    const payload = {
      customer: orderForm.customer ? Number(orderForm.customer) : null,
      branch: orderForm.branch ? Number(orderForm.branch) : null,
      status: orderForm.status,
      payment_method: orderForm.payment_method,
      discount: Number(orderForm.discount || 0),
      tax_rate: Number(orderForm.tax_rate || 0),
      notes: orderForm.notes.trim(),
      items: orderForm.items.map((line) => ({
        product: Number(line.product),
        quantity: Number(line.quantity),
        ...(line.unit_price !== "" ? { unit_price: Number(line.unit_price) } : {}),
        discount: Number(line.discount || 0),
      })),
    };

    try {
      await createOrder(payload);
      setCreateOpen(false);
      setToast("Order created.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSavingOrder(false);
    }
  };

  const handleCompleteSubmit = async (e) => {
    e.preventDefault();
    if (!completingOrder) return;
    setActionLoading(true);
    try {
      await completeOrder(completingOrder.id, completeMethod);
      setCompletingOrder(null);
      setToast("Order completed and invoice paid.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelOrder = async (order) => {
    if (!window.confirm(`Cancel order ${order.order_number}?`)) return;
    setActionLoading(true);
    try {
      await cancelOrder(order.id);
      setToast("Order cancelled.");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(pagination.count / 10));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            Orders &amp; POS
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Create orders, complete payments, generate invoices &amp; receipts, or cancel pending orders.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewOrder}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-sm"
        >
          <span>+ New Order</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Total Orders</div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{summary.total}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Pending</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{summary.pending}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Completed</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{summary.completed}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Completed Revenue</div>
          <div className="text-2xl font-bold text-indigo-600 mt-1">
            {formatMoney(summary.revenue)}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Main Table Card */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search order #, customer name, or code..."
              className="flex-1 px-3.5 py-2 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-indigo-600"
            />
            <button
              type="submit"
              className="px-3.5 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-lg text-xs font-semibold"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 focus:outline-none focus:border-indigo-600"
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="COMPLETED">Completed</option>
              <option value="DRAFT">Draft</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setPage(1);
                setDateFrom(e.target.value);
              }}
              aria-label="Date from"
              className="px-2.5 py-2 bg-white border border-gray-200 rounded-lg text-xs text-gray-700"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setPage(1);
                setDateTo(e.target.value);
              }}
              aria-label="Date to"
              className="px-2.5 py-2 bg-white border border-gray-200 rounded-lg text-xs text-gray-700"
            />

            <select
              value={ordering}
              onChange={(e) => {
                setPage(1);
                setOrdering(e.target.value);
              }}
              className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 focus:outline-none focus:border-indigo-600"
            >
              <option value="-created_at">Newest first</option>
              <option value="created_at">Oldest first</option>
              <option value="-total_amount">Highest total</option>
              <option value="total_amount">Lowest total</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[820px]">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50/70 text-[11px] font-semibold text-gray-500 uppercase">
                <th className="py-2.5 px-3">Order #</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Branch</th>
                <th className="py-2.5 px-3 text-center">Items</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3">Invoice</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-gray-400">
                    Loading orders…
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-gray-400">
                    No orders found. Click &ldquo;+ New Order&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id} className="hover:bg-gray-50/80">
                    <td className="py-3 px-3 font-mono font-bold text-indigo-600">
                      {order.order_number}
                    </td>
                    <td className="py-3 px-3 font-semibold text-gray-900">
                      {order.customer_name}
                    </td>
                    <td className="py-3 px-3 text-gray-600">{order.branch_name || "—"}</td>
                    <td className="py-3 px-3 text-center text-gray-700">
                      {order.items_count ?? 0}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-gray-900">
                      {formatMoney(order.total_amount)}
                    </td>
                    <td className="py-3 px-3">
                      {order.invoice_number ? (
                        <div className="font-mono text-[11px] text-gray-800">
                          {order.invoice_number}{" "}
                          <span className="text-gray-400">({order.invoice_status})</span>
                        </div>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="py-3 px-3 text-gray-500">
                      {order.created_at ? new Date(order.created_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="py-3 px-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailOrder(order)}
                        className="text-gray-700 hover:text-indigo-600 font-semibold"
                      >
                        View
                      </button>
                      {(order.status === "PENDING" || order.status === "DRAFT") && (
                        <>
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => {
                              setCompleteMethod(order.payment_method || "CASH");
                              setCompletingOrder(order);
                            }}
                            className="text-emerald-600 hover:text-emerald-800 font-semibold"
                          >
                            Complete
                          </button>
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleCancelOrder(order)}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between pt-2 text-xs text-gray-500">
          <span>
            Total: <strong>{pagination.count}</strong> order(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!pagination.previous || page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 border border-gray-200 rounded-lg font-medium hover:bg-gray-50 disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={!pagination.next}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 border border-gray-200 rounded-lg font-medium hover:bg-gray-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-base font-bold text-gray-900">Create New Order</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateOrder} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Customer</label>
                  <select
                    value={orderForm.customer}
                    onChange={(e) => setOrderForm({ ...orderForm, customer: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                  >
                    <option value="">Walk-in customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.customer_code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Branch</label>
                  <select
                    value={orderForm.branch}
                    onChange={(e) => setOrderForm({ ...orderForm, branch: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                  >
                    <option value="">Default main branch</option>
                    {branches.map((b) => {
                      const bid = b.branch_id ?? b.id;
                      return (
                        <option key={bid} value={bid}>
                          {b.name} ({b.code})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Initial Status</label>
                  <select
                    value={orderForm.status}
                    onChange={(e) => setOrderForm({ ...orderForm, status: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                  >
                    <option value="PENDING">Pending (reserve stock later)</option>
                    <option value="COMPLETED">Completed (pay &amp; deduct stock now)</option>
                    <option value="DRAFT">Draft</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Payment Method</label>
                  <select
                    value={orderForm.payment_method}
                    onChange={(e) =>
                      setOrderForm({ ...orderForm, payment_method: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-gray-700">Order Items *</span>
                  <button
                    type="button"
                    onClick={addLine}
                    className="text-indigo-600 hover:text-indigo-800 font-semibold"
                  >
                    + Add Line
                  </button>
                </div>

                <div className="space-y-2">
                  {orderForm.items.map((line, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-gray-50 p-2.5 rounded-xl border border-gray-200"
                    >
                      <div className="col-span-12 sm:col-span-5">
                        <select
                          required
                          value={line.product}
                          onChange={(e) => handleProductChange(idx, e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white"
                        >
                          <option value="">Select product…</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku}) — ${Number(p.selling_price || 0).toFixed(2)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          required
                          value={line.quantity}
                          onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                          placeholder="Qty"
                          className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unit_price}
                          onChange={(e) => updateLine(idx, { unit_price: e.target.value })}
                          placeholder="Price"
                          className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-3 sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.discount}
                          onChange={(e) => updateLine(idx, { discount: e.target.value })}
                          placeholder="Disc"
                          className="w-full px-2.5 py-1.5 border border-gray-200 rounded-lg bg-white"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          disabled={orderForm.items.length === 1}
                          className="text-rose-600 hover:text-rose-800 font-bold disabled:opacity-30"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Order Discount ($)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={orderForm.discount}
                    onChange={(e) => setOrderForm({ ...orderForm, discount: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Tax Rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={orderForm.tax_rate}
                    onChange={(e) => setOrderForm({ ...orderForm, tax_rate: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={orderForm.notes}
                  onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
              </div>

              {/* Totals Preview */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>Subtotal: <strong>{formatMoney(subtotalEstimate)}</strong></span>
                <span>Tax: <strong>{formatMoney(taxEstimate)}</strong></span>
                <span className="text-sm font-bold text-indigo-700">
                  Estimated Total: {formatMoney(grandTotalEstimate)}
                </span>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 border border-gray-200 rounded-xl font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingOrder}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold disabled:opacity-50"
                >
                  {savingOrder ? "Creating…" : "Create Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  Order {detailOrder.order_number}
                </h2>
                <p className="text-gray-500">
                  {detailOrder.customer_name} • {detailOrder.branch_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="text-gray-400 hover:text-gray-600 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200">
              <div>
                <span className="text-gray-500">Status:</span>{" "}
                <OrderStatusBadge status={detailOrder.status} />
              </div>
              <div>
                <span className="text-gray-500">Invoice:</span>{" "}
                <strong>{detailOrder.invoice_number || "—"}</strong>{" "}
                {detailOrder.invoice_status ? `(${detailOrder.invoice_status})` : ""}
              </div>
              <div>
                <span className="text-gray-500">Payment:</span>{" "}
                <strong>{detailOrder.payment_method || "—"}</strong>
              </div>
              <div>
                <span className="text-gray-500">Receipt:</span>{" "}
                <strong>{detailOrder.receipt_number || "—"}</strong>
              </div>
            </div>

            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] text-gray-500 uppercase">
                  <th className="py-2">Product</th>
                  <th className="py-2 text-center">Qty</th>
                  <th className="py-2 text-right">Unit Price</th>
                  <th className="py-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(detailOrder.items || []).map((item) => (
                  <tr key={item.id}>
                    <td className="py-2">
                      <div className="font-semibold text-gray-900">{item.product_name}</div>
                      <div className="text-[11px] font-mono text-gray-400">{item.product_sku}</div>
                    </td>
                    <td className="py-2 text-center">{item.quantity}</td>
                    <td className="py-2 text-right">{formatMoney(item.unit_price)}</td>
                    <td className="py-2 text-right font-semibold">{formatMoney(item.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-gray-200 pt-3 space-y-1 text-right">
              <div>Subtotal: <strong>{formatMoney(detailOrder.subtotal)}</strong></div>
              <div>Discount: <strong>-{formatMoney(detailOrder.discount)}</strong></div>
              <div>Tax: <strong>{formatMoney(detailOrder.tax)}</strong></div>
              <div className="text-sm font-bold text-gray-900">
                Total: {formatMoney(detailOrder.total_amount)}
              </div>
            </div>

            {detailOrder.notes && (
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-gray-700">
                <strong>Notes:</strong> {detailOrder.notes}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Complete Order Modal */}
      {completingOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl text-xs">
            <h2 className="text-base font-bold text-gray-900">
              Complete Order {completingOrder.order_number}
            </h2>
            <p className="text-gray-500">
              Confirm payment method to finalize this order ({formatMoney(completingOrder.total_amount)}).
            </p>
            <form onSubmit={handleCompleteSubmit} className="space-y-4">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Payment Method</label>
                <select
                  value={completeMethod}
                  onChange={(e) => setCompleteMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm.value} value={pm.value}>
                      {pm.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingOrder(null)}
                  className="px-4 py-2 border border-gray-200 rounded-xl font-semibold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold disabled:opacity-50"
                >
                  {actionLoading ? "Processing…" : "Confirm & Pay"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-gray-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default Orders;
