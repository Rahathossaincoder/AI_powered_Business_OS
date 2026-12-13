import { request, requestBlob } from "./api/client";

export function getCustomers() {
  return request("/customers/?page_size=100");
}

export function createCustomer(customer) {
  return request("/customers/", {
    method: "POST",
    body: JSON.stringify(customer),
  });
}

export function getProducts() {
  return request("/products/?page_size=100");
}

export function getOrders() {
  return request("/orders/orders/?page_size=100");
}

export function createOrder(order) {
  return request("/orders/orders/", {
    method: "POST",
    body: JSON.stringify(order),
  });
}

export function getInvoices() {
  return request("/billing/invoices/?page_size=100");
}

export function downloadInvoicePdf(id) {
  return requestBlob(`/billing/invoices/${id}/pdf/`);
}

export function downloadReceiptPdf(id) {
  return requestBlob(`/orders/orders/${id}/receipt-pdf/`);
}

export function saveDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
