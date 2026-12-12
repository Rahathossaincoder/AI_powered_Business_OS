import api from "./api";

export function getInvoices(params = {}) {
  return api.get("billing/invoices/", { params });
}

export function getInvoiceSummary() {
  return api.get("billing/invoices/summary/");
}

export function getSubscription() {
  return api.get("billing/subscription/");
}

export function changePlan(plan, billingCycle) {
  return api.put("billing/subscription/plan/", { plan, billing_cycle: billingCycle });
}

export function savePaymentMethod(card) {
  return api.put("billing/subscription/payment-method/", card);
}

export function removeBackupPaymentMethod() {
  return api.delete("billing/subscription/payment-method/backup/");
}

export function downloadInvoicePdf(id) {
  return api.get(`billing/invoices/${id}/pdf/`, { responseType: "blob" });
}
