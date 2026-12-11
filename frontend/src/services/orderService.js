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

export function completeOrder(id, payment_method) {
  return api.post(`orders/orders/${id}/complete/`, { payment_method });
}

export function cancelOrder(id) {
  return api.post(`orders/orders/${id}/cancel/`);
}
