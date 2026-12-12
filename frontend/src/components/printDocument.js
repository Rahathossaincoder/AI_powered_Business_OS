import { formatDate, formatMoney } from "./ui";

const METHOD_LABELS = {
  CASH: "Cash",
  CARD: "Card",
  MOBILE_PAYMENT: "Mobile payment",
  BANK_TRANSFER: "Bank transfer",
  OTHER: "Other",
};

export function paymentMethodLabel(method) {
  return METHOD_LABELS[method] || "-";
}

// Every value that comes from the database is escaped before it goes into the HTML.
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Opens a clean printable page. In the print window choose "Save as PDF"
 * to download the document as a PDF file.
 */
export function printDocument({ kind, number, organization, customer, date, status, paymentMethod, items, subtotal, discount, tax, total }) {
  const rows = items
    .map(
      (item) => `<tr>
        <td>${esc(item.product_name)}<br><small>${esc(item.product_sku)}</small></td>
        <td class="r">${esc(item.quantity)}</td>
        <td class="r">${formatMoney(item.unit_price)}</td>
        <td class="r">${formatMoney(item.line_total)}</td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(kind)} ${esc(number)}</title>
  <style>
    body{font-family:Arial,Helvetica,sans-serif;color:#111;max-width:640px;margin:32px auto;padding:0 16px}
    h1{font-size:22px;margin:0}.muted{color:#666;font-size:13px}
    table{width:100%;border-collapse:collapse;margin:20px 0;font-size:14px}
    th{text-align:left;border-bottom:2px solid #111;padding:8px 4px;font-size:12px;text-transform:uppercase}
    td{border-bottom:1px solid #ddd;padding:8px 4px;vertical-align:top}.r{text-align:right}
    small{color:#777}.totals{margin-left:auto;width:260px;font-size:14px}
    .totals div{display:flex;justify-content:space-between;padding:3px 0}
    .grand{border-top:2px solid #111;margin-top:6px;padding-top:8px!important;font-weight:bold;font-size:16px}
    .meta{display:flex;justify-content:space-between;margin:18px 0;font-size:14px;gap:16px}
    .badge{display:inline-block;border:1px solid #111;border-radius:12px;padding:2px 10px;font-size:12px}
    @media print{button{display:none}}
  </style></head><body>
    <div class="meta"><div><h1>${esc(organization)}</h1><div class="muted">${esc(kind)}</div></div>
    <div style="text-align:right"><strong>${esc(number)}</strong><br><span class="muted">${esc(formatDate(date))}</span><br>
    ${status ? `<span class="badge">${esc(status)}</span>` : ""}</div></div>
    <div class="meta"><div><span class="muted">Customer</span><br>${esc(customer)}</div>
    <div style="text-align:right"><span class="muted">Payment method</span><br>${esc(paymentMethodLabel(paymentMethod))}</div></div>
    <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="totals">
      <div><span>Subtotal</span><span>${formatMoney(subtotal)}</span></div>
      <div><span>Discount</span><span>-${formatMoney(discount)}</span></div>
      <div><span>Tax</span><span>${formatMoney(tax)}</span></div>
      <div class="grand"><span>Total</span><span>${formatMoney(total)}</span></div>
    </div>
    <p class="muted" style="margin-top:32px;text-align:center">Thank you for your business.</p>
    <script>window.onload=function(){window.focus();window.print();}</script>
  </body></html>`;

  const win = window.open("", "_blank", "width=800,height=900");
  if (!win) {
    window.alert("Please allow pop-ups for this site to print or download.");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

// Saves a file that came from the server (for example a PDF) to the user's computer.
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
