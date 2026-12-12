import api from "./api";

export function getOrders(params = {}) {
  return api.get("orders/orders/", { params });
}

export function getOrderSummary() {
  return api.get("orders/orders/summary/");
}

export function createOrder(payload) {
  return api.post("orders/orders/", payload);
}

export function completeOrder(id, paymentMethod) {
  return api.post(`orders/orders/${id}/complete/`, { payment_method: paymentMethod });
}

export function cancelOrder(id) {
  return api.post(`orders/orders/${id}/cancel/`);
}

export function downloadReceiptPdf(id) {
  return api.get(`orders/orders/${id}/receipt-pdf/`, { responseType: "blob" });
}
