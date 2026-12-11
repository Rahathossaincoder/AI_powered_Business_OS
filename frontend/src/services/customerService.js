import api from "./api";

async function getAllPages(url, params = {}) {
  const items = [];
  let nextUrl = url;
  let nextParams = params;

  while (nextUrl) {
    const { data } = await api.get(nextUrl, { params: nextParams });
    items.push(...(Array.isArray(data) ? data : data.results ?? []));
    nextUrl = Array.isArray(data) ? null : data.next;
    nextParams = undefined;
  }

  return items;
}

export function getCustomers(params = {}) {
  return api.get("customers/customers/", { params });
}

export function getAllActiveCustomers() {
  return getAllPages("customers/customers/", {
    page_size: 100,
    status: "active",
    ordering: "name",
  });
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

export function deactivateCustomer(id) {
  return api.delete(`customers/customers/${id}/`);
}
