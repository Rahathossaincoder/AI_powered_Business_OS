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

export function getInventory(params = {}) {
  return api.get("inventory/inventory/", { params });
}

export function getInventorySummary(params = {}) {
  return api.get("inventory/inventory/summary/", { params });
}

export function getBranches() {
  return getAllPages("inventory/branches/", { page_size: 100 });
}

export function getTransactions(params = {}) {
  return api.get("inventory/inventory-transactions/", { params });
}

export function createInventoryRecord(payload) {
  return api.post("inventory/inventory/", payload);
}

export function adjustInventory(payload) {
  return api.post("inventory/inventory/adjust/", payload);
}
