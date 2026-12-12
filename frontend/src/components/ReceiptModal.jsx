import { ModalShell, StatusBadge, formatDate, formatMoney } from "./ui";
import { downloadReceiptPdf } from "../services/orderService";
import { paymentMethodLabel, printDocument, saveBlob } from "./printDocument";

function ReceiptModal({ order, onClose }) {
  // The PDF is made on the server. If that fails, fall back to the browser print window.
  const downloadPdf = async () => {
    try {
      const response = await downloadReceiptPdf(order.id);
      saveBlob(response.data, `${order.receipt_number || order.order_number}.pdf`);
    } catch {
      print();
    }
  };

  const print = () =>
    printDocument({
      kind: "Official Receipt",
      number: order.receipt_number || order.order_number,
      organization: order.organization_name,
      customer: order.customer_name,
      date: order.completed_at || order.created_at,
      status: "PAID",
      paymentMethod: order.payment_method,
      items: order.items,
      subtotal: order.subtotal,
      discount: order.discount,
      tax: order.tax,
      total: order.total_amount,
    });

  return (
    <ModalShell
      title="Receipt"
      subtitle={`${order.receipt_number || "No receipt number"} · ${order.order_number}`}
      onClose={onClose}
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-gray-500">Customer</p>
            <p className="mt-1 font-semibold text-gray-900">{order.customer_name}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Payment method</p>
            <p className="mt-1 font-semibold text-gray-900">{paymentMethodLabel(order.payment_method)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500">Date</p>
            <p className="mt-1 font-semibold text-gray-900">{formatDate(order.completed_at || order.created_at)}</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full min-w-[380px] text-left">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Item</th>
                <th className="px-3 py-2 font-semibold">Qty</th>
                <th className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2 font-medium text-gray-900">{item.product_name}</td>
                  <td className="px-3 py-2">{item.quantity}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="space-y-1 text-gray-700">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt>Discount</dt><dd>-{formatMoney(order.discount)}</dd></div>
          <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(order.tax)}</dd></div>
          <div className="flex items-center justify-between border-t border-gray-200 pt-2 text-base font-bold text-gray-900">
            <dt>Total paid <StatusBadge status="PAID" /></dt>
            <dd>{formatMoney(order.total_amount)}</dd>
          </div>
        </dl>

        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Close
          </button>
          <button type="button" onClick={print} className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
            Print receipt
          </button>
          <button type="button" onClick={downloadPdf} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Download PDF
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export default ReceiptModal;
