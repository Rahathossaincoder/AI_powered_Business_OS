import api from "./api";

export function getCustomers(params = {}) {
  return api.get("customers/customers/", { params });
}

export function getCustomerSummary() {
  return api.get("customers/customers/summary/");
}

export function createCustomer(payload) {
  return api.post("customers/customers/", payload);
}

export function updateCustomer(id, payload) {
  return api.patch(`customers/customers/${id}/`, payload);
}

// The backend only marks the customer inactive, the row is kept.
export function deactivateCustomer(id) {
  return api.delete(`customers/customers/${id}/`);
}

export async function getAllActiveCustomers() {
  const items = [];
  let page = 1;
  for (;;) {
    const { data } = await api.get("customers/customers/", {
      params: { status: "active", page_size: 100, page },
    });
    items.push(...(data.results ?? []));
    if (!data.next) return items;
    page += 1;
  }
}
