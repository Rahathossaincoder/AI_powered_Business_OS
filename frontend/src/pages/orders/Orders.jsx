import { useEffect, useMemo, useState } from "react";
import { cancelOrder, completeOrder, createOrder, getOrderSummary, getOrders } from "../../services/orderService";
import { getAllActiveCustomers } from "../../services/customerService";
import { getActiveProducts } from "../../services/productService";
import { getBranches } from "../../services/inventoryService";
import ReceiptModal from "../../components/ReceiptModal";
import { paymentMethodLabel } from "../../components/printDocument";
import {
  ErrorBanner,
  ModalShell,
  Pager,
  StatusBadge,
  SummaryCards,
  formatDate,
  formatMoney,
  getErrorMessage,
  inputClass,
} from "../../components/ui";

const PAYMENT_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "CARD", label: "Card" },
  { value: "MOBILE_PAYMENT", label: "Mobile payment" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "OTHER", label: "Other" },
];

const EMPTY_ORDER = {
  customer: "",
  branch: "",
  payment_method: "CASH",
  discount: "0",
  tax_rate: "0",
  notes: "",
  lines: [{ product: "", quantity: "1" }],
};

function Orders() {
  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({});
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState(EMPTY_ORDER);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [detail, setDetail] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [payMethod, setPayMethod] = useState("CASH");
  const [acting, setActing] = useState(false);

  const requestKey = JSON.stringify([page, search, status, refreshKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    Promise.all([
      getOrders({ page, page_size: 10, search: search || undefined, status: status || undefined }),
      getOrderSummary(),
    ])
      .then(([listResponse, summaryResponse]) => {
        if (!active) return;
        setError("");
        const data = listResponse.data;
        setOrders(data.results || []);
        setPagination({ count: data.count || 0, next: data.next, previous: data.previous });
        setSummary(summaryResponse.data);
        setLoadedKey(requestKey);
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError));
          setLoadedKey(requestKey);
        }
      });
    return () => {
      active = false;
    };
  }, [page, search, status, refreshKey, requestKey]);

  const productById = useMemo(() => new Map(products.map((p) => [String(p.id), p])), [products]);

  const totals = useMemo(() => {
    const subtotal = form.lines.reduce((sum, line) => {
      const product = productById.get(String(line.product));
      return sum + (product ? Number(product.selling_price) * Number(line.quantity || 0) : 0);
    }, 0);
    const discount = Math.min(Number(form.discount || 0), subtotal);
    const tax = ((subtotal - discount) * Number(form.tax_rate || 0)) / 100;
    return { subtotal, discount, tax, total: subtotal - discount + tax };
  }, [form, productById]);

  const openForm = async () => {
    setFormError("");
    setForm(EMPTY_ORDER);
    setFormOpen(true);
    try {
      const [customerList, productList, branchList] = await Promise.all([
        getAllActiveCustomers(),
        getActiveProducts(),
        getBranches(),
      ]);
      setCustomers(customerList);
      setProducts(productList);
      setBranches(branchList);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    }
  };

  const closeForm = () => {
    setFormOpen(false);
    setForm(EMPTY_ORDER);
    setFormError("");
  };

  const setLine = (index, patch) =>
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    }));

  const addLine = () => setForm((current) => ({ ...current, lines: [...current.lines, { product: "", quantity: "1" }] }));

  const removeLine = (index) =>
    setForm((current) => ({ ...current, lines: current.lines.filter((_, i) => i !== index) }));

  const submitOrder = async (orderStatus) => {
    if (saving) return;
    const lines = form.lines.filter((line) => line.product);
    if (!lines.length) {
      setFormError("Add at least one product.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await createOrder({
        customer: form.customer ? Number(form.customer) : null,
        branch: form.branch ? Number(form.branch) : null,
        status: orderStatus,
        payment_method: form.payment_method,
        discount: String(form.discount || 0),
        tax_rate: String(form.tax_rate || 0),
        notes: form.notes,
        items: lines.map((line) => ({ product: Number(line.product), quantity: Number(line.quantity) })),
      });
      closeForm();
      setPage(1);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (action) => {
    if (acting) return;
    setActing(true);
    setError("");
    try {
      await action();
      setDetail(null);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setDetail(null);
    } finally {
      setActing(false);
    }
  };

  const applySearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const canPay = detail && (detail.status === "PENDING" || detail.status === "DRAFT");
  const canCancel = detail && detail.status !== "CANCELLED";

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Sales</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Orders &amp; POS</h1>
          <p className="mt-1 text-sm text-gray-500">
            Create an order, take payment, and stock and invoices update automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={openForm}
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          + New order
        </button>
      </header>

      <ErrorBanner message={error} />

      <SummaryCards
        cards={[
          { label: "All orders", value: summary.total ?? 0 },
          { label: "Pending", value: summary.pending ?? 0, tone: "text-amber-700" },
          { label: "Completed", value: summary.completed ?? 0, tone: "text-emerald-700" },
          { label: "Revenue", value: formatMoney(summary.revenue), tone: "text-emerald-700" },
        ]}
      />

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            {pagination.count} order{pagination.count === 1 ? "" : "s"}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={applySearch} className="flex gap-2">
              <label className="sr-only" htmlFor="order-search">Search orders</label>
              <input
                id="order-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Order number or customer"
                className="min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <button type="submit" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">
                Search
              </button>
            </form>
            <label className="sr-only" htmlFor="order-status">Status</label>
            <select
              id="order-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="COMPLETED">Completed</option>
              <option value="DRAFT">Draft</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Branch</th>
                <th className="px-4 py-3 font-semibold">Items</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Payment</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 text-right font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan="9" className="px-4 py-10 text-center text-gray-500">Loading orders…</td></tr>
              ) : orders.length ? (
                orders.map((order) => (
                  <tr key={order.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 text-gray-700">{formatDate(order.created_at)}</td>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-indigo-600">{order.order_number}</td>
                    <td className="px-4 py-3 text-gray-900">{order.customer_name}</td>
                    <td className="px-4 py-3 text-gray-700">{order.branch_name}</td>
                    <td className="px-4 py-3 text-gray-700">{order.items_count}</td>
                    <td className="px-4 py-3"><StatusBadge status={order.status} /></td>
                    <td className="px-4 py-3 text-gray-700">{paymentMethodLabel(order.payment_method)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900">{formatMoney(order.total_amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setPayMethod("CASH");
                            setDetail(order);
                          }}
                          className="font-medium text-indigo-600 hover:text-indigo-800"
                        >
                          View
                        </button>
                        {order.status === "COMPLETED" && (
                          <button type="button" onClick={() => setReceipt(order)} className="font-medium text-emerald-700 hover:text-emerald-900">
                            Receipt
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan="9" className="px-4 py-10 text-center text-gray-500">No orders match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <Pager page={page} setPage={setPage} pagination={pagination} loading={loading} />
      </section>

      {formOpen && (
        <ModalShell title="New order" subtitle="Stock is reduced when the order is paid." onClose={closeForm} wide>
          <div className="space-y-4 text-sm font-medium text-gray-700">
            <ErrorBanner message={formError} />

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1">
                Customer
                <select value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })} className={`${inputClass} bg-white`}>
                  <option value="">Walk-in customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.customer_code}: {c.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                Branch
                <select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} className={`${inputClass} bg-white`}>
                  <option value="">My default branch</option>
                  {branches.map((b) => (
                    <option key={b.id ?? b.branch_id} value={b.id ?? b.branch_id}>{b.code ? `${b.code}: ` : ""}{b.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <p>Products</p>
              {form.lines.map((line, index) => {
                const product = productById.get(String(line.product));
                return (
                  <div key={index} className="grid grid-cols-[1fr_90px_auto] items-center gap-2">
                    <select
                      value={line.product}
                      onChange={(e) => setLine(index, { product: e.target.value })}
                      className={`${inputClass} bg-white`}
                    >
                      <option value="">Select a product</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku}: {p.name} ({formatMoney(p.selling_price)}, stock {p.stock})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={line.quantity}
                      onChange={(e) => setLine(index, { quantity: e.target.value })}
                      aria-label="Quantity"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => removeLine(index)}
                      disabled={form.lines.length === 1}
                      aria-label="Remove line"
                      className="rounded-lg px-2 py-2 text-gray-400 hover:bg-gray-100 hover:text-rose-600 disabled:opacity-30"
                    >
                      ✕
                    </button>
                    {product && (
                      <p className="col-span-3 -mt-1 text-xs font-normal text-gray-500">
                        Line total: {formatMoney(Number(product.selling_price) * Number(line.quantity || 0))}
                      </p>
                    )}
                  </div>
                );
              })}
              <button type="button" onClick={addLine} className="text-sm font-semibold text-indigo-600 hover:text-indigo-800">
                + Add another product
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-1">
                Discount (amount)
                <input type="number" min="0" step="0.01" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} className={inputClass} />
              </label>
              <label className="space-y-1">
                Tax rate (%)
                <input type="number" min="0" max="100" step="0.01" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} className={inputClass} />
              </label>
              <label className="space-y-1">
                Payment method
                <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className={`${inputClass} bg-white`}>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              Notes
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
            </label>

            <dl className="space-y-1 rounded-xl bg-gray-50 p-4 text-sm font-normal text-gray-700">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(totals.subtotal)}</dd></div>
              <div className="flex justify-between"><dt>Discount</dt><dd>-{formatMoney(totals.discount)}</dd></div>
              <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(totals.tax)}</dd></div>
              <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-bold text-gray-900">
                <dt>Total</dt><dd>{formatMoney(totals.total)}</dd>
              </div>
            </dl>

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-gray-100 pt-4 sm:flex-row">
              <button type="button" onClick={closeForm} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button type="button" disabled={saving} onClick={() => submitOrder("PENDING")} className="rounded-lg border border-indigo-600 px-4 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50">
                Save as pending
              </button>
              <button type="button" disabled={saving} onClick={() => submitOrder("COMPLETED")} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                {saving ? "Saving…" : "Create & take payment"}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {receipt && <ReceiptModal order={receipt} onClose={() => setReceipt(null)} />}

      {detail && (
        <ModalShell
          title={detail.order_number}
          subtitle={`${detail.customer_name} · ${detail.branch_name} · ${formatDate(detail.created_at)}`}
          onClose={() => setDetail(null)}
        >
          <div className="space-y-4 text-sm">
            <div className="flex items-center gap-3">
              <StatusBadge status={detail.status} />
              {detail.invoice_number && (
                <span className="text-xs text-gray-500">
                  Invoice {detail.invoice_number} <StatusBadge status={detail.invoice_status} />
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full min-w-[420px] text-left">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Product</th>
                    <th className="px-3 py-2 font-semibold">Qty</th>
                    <th className="px-3 py-2 font-semibold">Price</th>
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {detail.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">
                        <p className="font-medium text-gray-900">{item.product_name}</p>
                        <p className="text-xs text-gray-500">{item.product_sku}</p>
                      </td>
                      <td className="px-3 py-2">{item.quantity}</td>
                      <td className="px-3 py-2">{formatMoney(item.unit_price)}</td>
                      <td className="px-3 py-2 text-right font-medium">{formatMoney(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <dl className="space-y-1 text-gray-700">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(detail.subtotal)}</dd></div>
              <div className="flex justify-between"><dt>Discount</dt><dd>-{formatMoney(detail.discount)}</dd></div>
              <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(detail.tax)}</dd></div>
              <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-bold text-gray-900">
                <dt>Total</dt><dd>{formatMoney(detail.total_amount)}</dd>
              </div>
            </dl>

            {detail.status === "COMPLETED" && (
              <button
                type="button"
                onClick={() => {
                  setReceipt(detail);
                  setDetail(null);
                }}
                className="rounded-lg border border-emerald-300 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                View receipt
              </button>
            )}

            {(canPay || canCancel) && (
              <div className="flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                {canPay ? (
                  <div className="flex gap-2">
                    <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} aria-label="Payment method" className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500">
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={acting}
                      onClick={() => runAction(() => completeOrder(detail.id, payMethod))}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Take payment
                    </button>
                  </div>
                ) : (
                  <span />
                )}
                {canCancel && (
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => {
                      if (window.confirm(`Cancel ${detail.order_number}? ${detail.status === "COMPLETED" ? "Stock will be returned." : ""}`)) {
                        runAction(() => cancelOrder(detail.id));
                      }
                    }}
                    className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    Cancel order
                  </button>
                )}
              </div>
            )}
          </div>
        </ModalShell>
      )}
    </section>
  );
}

export default Orders;
