import { useEffect, useState } from "react";
import { downloadInvoicePdf, getInvoices, saveDownload } from "../services/sales";

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function BillingPage() {
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState(null);

  useEffect(() => {
    let active = true;
    getInvoices()
      .then((response) => {
        if (active) setInvoices(response.results || []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load invoices.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDownload = async (invoice) => {
    setDownloadingId(invoice.id);
    try {
      const pdf = await downloadInvoicePdf(invoice.id);
      saveDownload(pdf, `${invoice.invoice_number}.pdf`);
    } catch (requestError) {
      setError(requestError.message || "Unable to download the invoice.");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Invoices</h1>
        <p className="mt-1 text-sm text-gray-500">Invoices are created from orders and can be downloaded as PDFs.</p>
      </header>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {loading ? (
          <p className="p-4 text-sm text-gray-500">Loading invoices…</p>
        ) : invoices.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">No invoices yet. Create an order to generate one.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="px-4 py-3 font-medium text-gray-900">{invoice.invoice_number}</td>
                    <td className="px-4 py-3">{invoice.order_number}</td>
                    <td className="px-4 py-3">{invoice.customer_name}</td>
                    <td className="px-4 py-3">{invoice.status}</td>
                    <td className="px-4 py-3 text-right">{formatMoney(invoice.total_amount)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownload(invoice)}
                        disabled={downloadingId === invoice.id}
                        className="font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                      >
                        {downloadingId === invoice.id ? "Preparing…" : "Download PDF"}
                      </button>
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

export default BillingPage;
