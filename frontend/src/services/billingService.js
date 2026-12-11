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

export function updateSubscriptionPlan(payload) {
  return api.put("billing/subscription/plan/", payload);
}

export function savePaymentMethod(payload) {
  return api.put("billing/subscription/payment-method/", payload);
}

export function removeBackupPaymentMethod() {
  return api.delete("billing/subscription/payment-method/backup/");
}
