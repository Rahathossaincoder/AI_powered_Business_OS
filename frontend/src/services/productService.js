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

export function getProducts(params = {}) {
  return api.get("catalog/products/", { params });
}

export function getProductSummary() {
  return api.get("catalog/products/summary/");
}

export function getCategories() {
  return getAllPages("catalog/categories/", { page_size: 100 });
}

export function getActiveProducts() {
  return getAllPages("catalog/products/", {
    page_size: 100,
    status: "active",
    ordering: "name",
  });
}

export function createCategory(payload) {
  return api.post("catalog/categories/", payload);
}

export function createProduct(payload) {
  return api.post("catalog/products/", payload);
}

export function updateProduct(id, payload) {
  return api.patch(`catalog/products/${id}/`, payload);
}

export function deactivateProduct(id) {
  return api.delete(`catalog/products/${id}/`);
}