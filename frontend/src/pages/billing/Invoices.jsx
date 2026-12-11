import { useEffect, useState } from "react";
import {
  getInvoiceSummary,
  getInvoices,
  getSubscription,
  removeBackupPaymentMethod,
  savePaymentMethod,
  updateSubscriptionPlan,
} from "../../services/billingService";

const CARD_BRANDS = ["VISA", "MASTERCARD", "AMEX", "OTHER"];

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

function InvoiceStatusBadge({ status }) {
  const styles = {
    PAID: "bg-emerald-50 text-emerald-700",
    PENDING: "bg-amber-50 text-amber-700",
    CANCELLED: "bg-rose-50 text-rose-700",
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[status] || "bg-gray-100 text-gray-600"}`}>
      {status}
    </span>
  );
}

function Invoices() {
  const [activeTab, setActiveTab] = useState("invoices");

  // Invoices state
  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState({
    count: 0,
    paid_count: 0,
    pending_count: 0,
    paid_amount: 0,
    pending_amount: 0,
  });
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [ordering, setOrdering] = useState("-issued_at");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  // Subscription state
  const [subscription, setSubscription] = useState(null);
  const [billingCycle, setBillingCycle] = useState("MONTHLY");
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardForm, setCardForm] = useState({
    brand: "VISA",
    holder_name: "",
    last4: "",
    exp_month: 12,
    exp_year: 2028,
    is_primary: true,
  });
  const [savingSub, setSavingSub] = useState(false);
  const [subError, setSubError] = useState("");

  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const requestKey = JSON.stringify([page, search, statusFilter, ordering]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;

    Promise.all([
      getInvoices({
        page,
        page_size: 10,
        search: search || undefined,
        status: statusFilter || undefined,
        ordering,
      }),
      getInvoiceSummary(),
      getSubscription(),
    ])
      .then(([invRes, sumRes, subRes]) => {
        if (!active) return;
        const data = invRes.data;
        const rows = Array.isArray(data) ? data : data.results ?? [];
        setInvoices(rows);
        setPagination({
          count: Array.isArray(data) ? data.length : data.count ?? rows.length,
          next: Array.isArray(data) ? null : data.next,
          previous: Array.isArray(data) ? null : data.previous,
        });
        setSummary(
          sumRes.data || {
            count: 0,
            paid_count: 0,
            pending_count: 0,
            paid_amount: 0,
            pending_amount: 0,
          }
        );
        setSubscription(subRes.data);
        if (subRes.data?.billing_cycle) {
          setBillingCycle(subRes.data.billing_cycle);
        }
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
  }, [page, search, statusFilter, ordering, requestKey]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const handlePlanChange = async (planCode) => {
    setSubError("");
    setSavingSub(true);
    try {
      const { data } = await updateSubscriptionPlan({
        plan: planCode,
        billing_cycle: billingCycle,
      });
      setSubscription(data);
      setToast(`Subscription updated to ${data.plan_name}.`);
    } catch (err) {
      setSubError(getErrorMessage(err));
    } finally {
      setSavingSub(false);
    }
  };

  const openCardModal = (isPrimary) => {
    setSubError("");
    setCardForm({
      brand: "VISA",
      holder_name: "",
      last4: "",
      exp_month: 12,
      exp_year: 2028,
      is_primary: isPrimary,
    });
    setCardModalOpen(true);
  };

  const handleSaveCard = async (e) => {
    e.preventDefault();
    setSubError("");
    setSavingSub(true);
    try {
      const { data } = await savePaymentMethod({
        ...cardForm,
        exp_month: Number(cardForm.exp_month),
        exp_year: Number(cardForm.exp_year),
      });
      setSubscription(data);
      setCardModalOpen(false);
      setToast("Payment method saved.");
    } catch (err) {
      setSubError(getErrorMessage(err));
    } finally {
      setSavingSub(false);
    }
  };

  const handleRemoveBackup = async () => {
    if (!window.confirm("Remove backup payment method?")) return;
    setSavingSub(true);
    try {
      const { data } = await removeBackupPaymentMethod();
      setSubscription(data);
      setToast("Backup payment method removed.");
    } catch (err) {
      setSubError(getErrorMessage(err));
    } finally {
      setSavingSub(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(pagination.count / 10));

  return (
    <div className="space-y-6">
      {/* Header + Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            Org Settings &amp; Billing
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Review invoices generated by orders and manage your organization&apos;s subscription plan &amp; payment methods.
          </p>
        </div>

        <div className="inline-flex bg-white border border-gray-200 rounded-xl p-1 shadow-xs text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("invoices")}
            className={`px-3.5 py-1.5 rounded-lg transition-colors ${
              activeTab === "invoices"
                ? "bg-indigo-600 text-white"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Invoices
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("subscription")}
            className={`px-3.5 py-1.5 rounded-lg transition-colors ${
              activeTab === "subscription"
                ? "bg-indigo-600 text-white"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Subscription &amp; Cards
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {activeTab === "invoices" ? (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
              <div className="text-xs font-medium text-gray-500">Total Invoices</div>
              <div className="text-2xl font-bold text-gray-900 mt-1">{summary.count}</div>
            </div>
            <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
              <div className="text-xs font-medium text-gray-500">Paid Invoices</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">{summary.paid_count}</div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                {formatMoney(summary.paid_amount)} collected
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
              <div className="text-xs font-medium text-gray-500">Pending Invoices</div>
              <div className="text-2xl font-bold text-amber-600 mt-1">{summary.pending_count}</div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                {formatMoney(summary.pending_amount)} due
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
              <div className="text-xs font-medium text-gray-500">Current Plan</div>
              <div className="text-lg font-bold text-indigo-600 mt-1 truncate">
                {subscription?.plan_name || "—"}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                {subscription ? `${formatMoney(subscription.price)} / ${subscription.billing_cycle.toLowerCase()}` : ""}
              </div>
            </div>
          </div>

          {/* Invoices Table */}
          <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search invoice #, order #, or customer..."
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
                  className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700"
                >
                  <option value="">All statuses</option>
                  <option value="PAID">Paid</option>
                  <option value="PENDING">Pending</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>

                <select
                  value={ordering}
                  onChange={(e) => {
                    setPage(1);
                    setOrdering(e.target.value);
                  }}
                  className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700"
                >
                  <option value="-issued_at">Newest first</option>
                  <option value="issued_at">Oldest first</option>
                  <option value="-total_amount">Highest amount</option>
                  <option value="total_amount">Lowest amount</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left min-w-[760px]">
                <thead>
                  <tr className="border-y border-gray-100 bg-gray-50/70 text-[11px] font-semibold text-gray-500 uppercase">
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">Order #</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Issued</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-gray-400">
                        Loading invoices…
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-gray-400">
                        No invoices yet. Invoices are created automatically from Orders.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-gray-50/80">
                        <td className="py-3 px-3 font-mono font-bold text-indigo-600">
                          {inv.invoice_number}
                        </td>
                        <td className="py-3 px-3 font-mono text-gray-800">{inv.order_number}</td>
                        <td className="py-3 px-3 font-semibold text-gray-900">
                          {inv.customer_name}
                        </td>
                        <td className="py-3 px-3 text-gray-600">{inv.payment_method || "—"}</td>
                        <td className="py-3 px-3 text-right text-gray-700">
                          {formatMoney(inv.subtotal)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-gray-900">
                          {formatMoney(inv.total_amount)}
                        </td>
                        <td className="py-3 px-3">
                          <InvoiceStatusBadge status={inv.status} />
                        </td>
                        <td className="py-3 px-3 text-gray-500">
                          {inv.issued_at ? new Date(inv.issued_at).toLocaleDateString() : "—"}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(inv)}
                            className="text-indigo-600 hover:text-indigo-800 font-semibold"
                          >
                            View / Print
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 text-xs text-gray-500">
              <span>
                Total: <strong>{pagination.count}</strong> invoice(s)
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
        </>
      ) : (
        /* Subscription & Payment Methods Tab */
        <div className="space-y-6">
          {subError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {subError}
            </div>
          )}

          {subscription && (
            <>
              {/* Current Plan Summary */}
              <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-indigo-600 uppercase">Active Plan</div>
                  <h2 className="text-lg font-bold text-gray-900">{subscription.plan_name}</h2>
                  <p className="text-xs text-gray-500">
                    Seats used: <strong>{subscription.seats_used}</strong> / {subscription.seats_total} • Billing cycle:{" "}
                    <strong>{subscription.billing_cycle}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setBillingCycle("MONTHLY")}
                    className={`px-3 py-1.5 rounded-lg border ${
                      billingCycle === "MONTHLY"
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-gray-700 border-gray-200"
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle("YEARLY")}
                    className={`px-3 py-1.5 rounded-lg border ${
                      billingCycle === "YEARLY"
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-gray-700 border-gray-200"
                    }`}
                  >
                    Yearly
                  </button>
                </div>
              </div>

              {/* Available Plans */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(subscription.available_plans || []).map((plan) => {
                  const isCurrent =
                    plan.code === subscription.plan &&
                    billingCycle === subscription.billing_cycle;
                  return (
                    <div
                      key={plan.code}
                      className={`bg-white border rounded-2xl p-5 space-y-4 shadow-xs flex flex-col justify-between ${
                        plan.code === subscription.plan
                          ? "border-indigo-500 ring-1 ring-indigo-500/20"
                          : "border-gray-200"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-gray-900">{plan.name}</h3>
                          {plan.code === subscription.plan && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="text-2xl font-bold text-gray-900">
                          {formatMoney(plan.price)}
                          <span className="text-xs font-normal text-gray-500"> / mo</span>
                        </div>
                        <div className="text-xs text-gray-500">Up to {plan.seats} seats</div>
                        <ul className="space-y-1 pt-2 text-xs text-gray-700">
                          {(plan.features || []).map((feat) => (
                            <li key={feat}>✓ {feat}</li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        disabled={isCurrent || savingSub}
                        onClick={() => handlePlanChange(plan.code)}
                        className="w-full py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40"
                      >
                        {isCurrent ? "Active Plan" : "Select Plan"}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Payment Methods */}
              <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">Payment Methods</h3>
                    <p className="text-xs text-gray-500">
                      Only card brand, last 4 digits, and expiry are stored.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openCardModal(true)}
                      className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold"
                    >
                      Set Primary Card
                    </button>
                    <button
                      type="button"
                      onClick={() => openCardModal(false)}
                      className="px-3.5 py-2 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-semibold"
                    >
                      Set Backup Card
                    </button>
                  </div>
                </div>

                {(subscription.payment_methods || []).length === 0 ? (
                  <p className="text-xs text-gray-400 py-2">No payment cards saved yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {subscription.payment_methods.map((card, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl border border-gray-200 bg-gray-50 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-gray-900">
                            {card.brand} •••• {card.last4}{" "}
                            <span className="ml-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px]">
                              {card.is_primary ? "Primary" : "Backup"}
                            </span>
                          </div>
                          <div className="text-gray-500 mt-0.5">
                            {card.holder_name} • Expires {card.exp_month}/{card.exp_year}
                          </div>
                        </div>
                        {!card.is_primary && (
                          <button
                            type="button"
                            disabled={savingSub}
                            onClick={handleRemoveBackup}
                            className="text-rose-600 hover:text-rose-800 font-semibold"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Invoice Detail / Print Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  Invoice {selectedInvoice.invoice_number}
                </h2>
                <p className="text-gray-500">
                  {selectedInvoice.organization_name} • Order {selectedInvoice.order_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="text-gray-400 hover:text-gray-600 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200">
              <div>
                <span className="text-gray-500">Customer:</span>{" "}
                <strong>{selectedInvoice.customer_name}</strong>
              </div>
              <div>
                <span className="text-gray-500">Status:</span>{" "}
                <InvoiceStatusBadge status={selectedInvoice.status} />
              </div>
              <div>
                <span className="text-gray-500">Payment:</span>{" "}
                <strong>{selectedInvoice.payment_method || "—"}</strong>
              </div>
              <div>
                <span className="text-gray-500">Issued:</span>{" "}
                <strong>
                  {selectedInvoice.issued_at
                    ? new Date(selectedInvoice.issued_at).toLocaleString()
                    : "—"}
                </strong>
              </div>
            </div>

            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] text-gray-500 uppercase">
                  <th className="py-2">Item</th>
                  <th className="py-2 text-center">Qty</th>
                  <th className="py-2 text-right">Price</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(selectedInvoice.items || []).map((item) => (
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
              <div>Subtotal: <strong>{formatMoney(selectedInvoice.subtotal)}</strong></div>
              <div>Discount: <strong>-{formatMoney(selectedInvoice.discount)}</strong></div>
              <div>Tax: <strong>{formatMoney(selectedInvoice.tax)}</strong></div>
              <div className="text-sm font-bold text-gray-900">
                Total: {formatMoney(selectedInvoice.total_amount)}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold"
              >
                Print Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Card Modal */}
      {cardModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl text-xs">
            <h2 className="text-base font-bold text-gray-900">
              {cardForm.is_primary ? "Set Primary Card" : "Set Backup Card"}
            </h2>
            {subError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                {subError}
              </div>
            )}
            <form onSubmit={handleSaveCard} className="space-y-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Brand</label>
                <select
                  value={cardForm.brand}
                  onChange={(e) => setCardForm({ ...cardForm, brand: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-white"
                >
                  {CARD_BRANDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Cardholder Name *</label>
                <input
                  type="text"
                  required
                  value={cardForm.holder_name}
                  onChange={(e) => setCardForm({ ...cardForm, holder_name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Last 4 Digits *</label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  pattern="\d{4}"
                  value={cardForm.last4}
                  onChange={(e) => setCardForm({ ...cardForm, last4: e.target.value })}
                  placeholder="4242"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Exp Month *</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    required
                    value={cardForm.exp_month}
                    onChange={(e) => setCardForm({ ...cardForm, exp_month: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Exp Year *</label>
                  <input
                    type="number"
                    min={2024}
                    max={2100}
                    required
                    value={cardForm.exp_year}
                    onChange={(e) => setCardForm({ ...cardForm, exp_year: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCardModalOpen(false)}
                  className="px-4 py-2 border border-gray-200 rounded-xl font-semibold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSub}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold disabled:opacity-50"
                >
                  {savingSub ? "Saving…" : "Save Card"}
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

export default Invoices;
