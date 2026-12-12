import { useEffect, useState } from "react";
import SubscriptionSection from "../../components/SubscriptionSection";
import { printDocument, saveBlob } from "../../components/printDocument";
import { downloadInvoicePdf, getInvoiceSummary, getInvoices } from "../../services/billingService";
import {
  ErrorBanner,
  Pager,
  StatusBadge,
  SummaryCards,
  formatDate,
  formatMoney,
  getErrorMessage,
} from "../../components/ui";

const METHOD_LABELS = {
  CASH: "Cash",
  CARD: "Card",
  MOBILE_PAYMENT: "Mobile payment",
  BANK_TRANSFER: "Bank transfer",
  OTHER: "Other",
};

function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState({});
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const requestKey = JSON.stringify([page, search, status]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    Promise.all([
      getInvoices({ page, page_size: 10, search: search || undefined, status: status || undefined }),
      getInvoiceSummary(),
    ])
      .then(([listResponse, summaryResponse]) => {
        if (!active) return;
        setError("");
        const data = listResponse.data;
        setInvoices(data.results || []);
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
  }, [page, search, status, requestKey]);

  // The PDF is made on the server. If that fails, fall back to the browser print window.
  const downloadPdf = async (invoice) => {
    try {
      const response = await downloadInvoicePdf(invoice.id);
      saveBlob(response.data, `${invoice.invoice_number}.pdf`);
    } catch {
      printInvoice(invoice);
    }
  };

  const printInvoice = (invoice) =>
    printDocument({
      kind: "Invoice",
      number: invoice.invoice_number,
      organization: invoice.organization_name,
      customer: invoice.customer_name,
      date: invoice.issued_at,
      status: invoice.status,
      paymentMethod: invoice.payment_method,
      items: invoice.items,
      subtotal: invoice.subtotal,
      discount: invoice.discount,
      tax: invoice.tax,
      total: invoice.total_amount,
    });

  const applySearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <section className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Billing</p>
        <h1 className="mt-1 text-2xl font-bold text-gray-900">Billing &amp; Subscriptions</h1>
        <p className="mt-1 text-sm text-gray-500">
          Your plan, payment methods and invoice history. Invoices are created automatically from orders.
        </p>
      </header>

      <SubscriptionSection />

      <ErrorBanner message={error} />

      <SummaryCards
        cards={[
          { label: "Invoices", value: summary.count ?? 0 },
          { label: "Paid amount", value: formatMoney(summary.paid_amount), tone: "text-emerald-700" },
          { label: "Unpaid amount", value: formatMoney(summary.pending_amount), tone: "text-amber-700" },
          { label: "Unpaid invoices", value: summary.pending_count ?? 0, tone: "text-amber-700" },
        ]}
      />

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            {pagination.count} invoice{pagination.count === 1 ? "" : "s"}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={applySearch} className="flex gap-2">
              <label className="sr-only" htmlFor="invoice-search">Search invoices</label>
              <input
                id="invoice-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Invoice, order or customer"
                className="min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <button type="submit" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">
                Search
              </button>
            </form>
            <label className="sr-only" htmlFor="invoice-status">Status</label>
            <select
              id="invoice-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="">All statuses</option>
              <option value="PAID">Paid</option>
              <option value="PENDING">Pending</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Invoice</th>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Payment</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 text-right font-semibold">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan="8" className="px-4 py-10 text-center text-gray-500">Loading invoices…</td></tr>
              ) : invoices.length ? (
                invoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 text-gray-700">{formatDate(invoice.issued_at)}</td>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-indigo-600">{invoice.invoice_number}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-700">{invoice.order_number}</td>
                    <td className="px-4 py-3 text-gray-900">{invoice.customer_name}</td>
                    <td className="px-4 py-3 text-gray-700">{METHOD_LABELS[invoice.payment_method] || "-"}</td>
                    <td className="px-4 py-3"><StatusBadge status={invoice.status} /></td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900">{formatMoney(invoice.total_amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => downloadPdf(invoice)} className="font-medium text-indigo-600 hover:text-indigo-800">
                        Download PDF
                      </button>
                      <button type="button" onClick={() => printInvoice(invoice)} className="ml-3 font-medium text-gray-500 hover:text-gray-700">
                        Print
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan="8" className="px-4 py-10 text-center text-gray-500">No invoices match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <Pager page={page} setPage={setPage} pagination={pagination} loading={loading} />
      </section>
    </section>
  );
}

export default Invoices;
