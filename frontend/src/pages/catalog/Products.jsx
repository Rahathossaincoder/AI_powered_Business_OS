import { useEffect, useState } from "react";
import {
  createCategory,
  createProduct,
  deactivateProduct,
  getCategories,
  getProductSummary,
  getProducts,
  updateProduct,
} from "../../services/productService";

const EMPTY_PRODUCT = {
  sku: "",
  name: "",
  description: "",
  unit: "pcs",
  category: "",
  cost_price: "",
  selling_price: "",
  reorder_level: 0,
  is_active: true,
};

function getErrorMessage(error) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([field, messages]) => {
        const detail = Array.isArray(messages) ? messages.join(" ") : String(messages);
        return `${field}: ${detail}`;
      })
      .join(" ");
  }
  return "The request could not be completed. Please try again.";
}

function formatPrice(value) {
  return Number(value || 0).toFixed(2);
}

function StatusBadge({ status }) {
  const styles = {
    in_stock: "bg-emerald-50 text-emerald-700",
    low_stock: "bg-amber-50 text-amber-700",
    out_of_stock: "bg-rose-50 text-rose-700",
  };
  const labels = {
    in_stock: "In stock",
    low_stock: "Low stock",
    out_of_stock: "Out of stock",
  };

  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || "bg-gray-100 text-gray-600"}`}>
      {labels[status] || status}
    </span>
  );
}

function Products() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState({ total: 0, in_stock: 0, low_stock: 0, out_of_stock: 0 });
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("active");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const requestKey = JSON.stringify([page, search, status, refreshKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;

    Promise.all([
      getProducts({
        page,
        page_size: 10,
        search: search || undefined,
        status: status === "all" ? undefined : status,
      }),
      getProductSummary(),
    ])
      .then(([productResponse, summaryResponse]) => {
        if (!active) return;
        setError("");
        const data = productResponse.data;
        setProducts(Array.isArray(data) ? data : data.results || []);
        setPagination({
          count: Array.isArray(data) ? data.length : data.count || 0,
          next: Array.isArray(data) ? null : data.next,
          previous: Array.isArray(data) ? null : data.previous,
        });
        setSummary(summaryResponse.data);
        setLoadedKey(requestKey);
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError));
          setLoadedKey(requestKey);
        }
      });

    return () => {
      active = false;
    };
  }, [page, search, status, refreshKey, requestKey]);

  useEffect(() => {
    let active = true;
    getCategories()
      .then((data) => {
        if (active) setCategories(data);
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const closeProductForm = () => {
    setProductFormOpen(false);
    setEditingProduct(null);
    setProductForm(EMPTY_PRODUCT);
  };

  const openCreateForm = () => {
    setEditingProduct(null);
    setProductFormOpen(true);
    setProductForm({
      ...EMPTY_PRODUCT,
      category: categories[0] ? String(categories[0].id) : "",
    });
  };

  const openEditForm = (product) => {
    setEditingProduct(product);
    setProductFormOpen(true);
    setProductForm({
      sku: product.sku,
      name: product.name,
      description: product.description || "",
      unit: product.unit || "pcs",
      category: String(product.category),
      cost_price: product.cost_price,
      selling_price: product.selling_price,
      reorder_level: product.reorder_level,
      is_active: product.is_active,
    });
  };

  const handleCreateCategory = async (event) => {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name || categoryLoading) return;

    setCategoryLoading(true);
    setError("");
    try {
      const { data } = await createCategory({ name });
      setCategories((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      setCategoryName("");
      setProductForm((current) => ({
        ...current,
        category: current.category || String(data.id),
      }));
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setCategoryLoading(false);
    }
  };

  const handleProductSubmit = async (event) => {
    event.preventDefault();
    if (savingProduct) return;

    setSavingProduct(true);
    setError("");
    const payload = {
      ...productForm,
      category: Number(productForm.category),
      reorder_level: Number(productForm.reorder_level),
      cost_price: String(productForm.cost_price),
      selling_price: String(productForm.selling_price),
    };

    try {
      if (editingProduct) {
        await updateProduct(editingProduct.id, payload);
      } else {
        await createProduct(payload);
      }
      closeProductForm();
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeactivate = async (product) => {
    if (!window.confirm(`Deactivate ${product.name}? It will no longer appear in the active catalog.`)) return;
    setError("");
    try {
      await deactivateProduct(product.id);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const applySearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const summaryCards = [
    { label: "Catalog products", value: summary.total ?? 0, tone: "text-gray-900" },
    { label: "In stock", value: summary.in_stock ?? 0, tone: "text-emerald-700" },
    { label: "Low stock", value: summary.low_stock ?? 0, tone: "text-amber-700" },
    { label: "Out of stock", value: summary.out_of_stock ?? 0, tone: "text-rose-700" },
  ];

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Catalog</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Products &amp; Categories</h1>
          <p className="mt-1 text-sm text-gray-500">Manage your product details and see current stock at a glance.</p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          disabled={!categories.length}
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add product
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryCards.map((card) => (
          <div key={card.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-gray-500">{card.label}</p>
            <p className={`mt-2 text-2xl font-bold ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Categories</h2>
            <p className="mt-1 text-xs text-gray-500">Create categories to organize your products.</p>
          </div>
          <form onSubmit={handleCreateCategory} className="flex gap-2">
            <label className="sr-only" htmlFor="new-category">New category name</label>
            <input
              id="new-category"
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
              placeholder="Category name"
              maxLength={150}
              required
              className="min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={categoryLoading}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {categoryLoading ? "Adding…" : "Add category"}
            </button>
          </form>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {categories.length ? categories.map((category) => (
            <span key={category.id} className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700">
              {category.name}
            </span>
          )) : <p className="text-sm text-gray-500">No categories yet. Add one before creating a product.</p>}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Product list</h2>
            <p className="mt-1 text-xs text-gray-500">{pagination.count} product{pagination.count === 1 ? "" : "s"}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={applySearch} className="flex gap-2">
              <label className="sr-only" htmlFor="product-search">Search products</label>
              <input
                id="product-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search name or SKU"
                className="min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <button type="submit" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">
                Search
              </button>
            </form>
            <label className="sr-only" htmlFor="product-status">Product status</label>
            <select
              id="product-status"
              value={status}
              onChange={(event) => { setStatus(event.target.value); setPage(1); }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="active">Active products</option>
              <option value="inactive">Inactive products</option>
              <option value="all">All products</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-4 py-3 font-semibold">Category</th>
                <th className="px-4 py-3 font-semibold">Selling price</th>
                <th className="px-4 py-3 font-semibold">Stock</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan="6" className="px-4 py-10 text-center text-gray-500">Loading products…</td></tr>
              ) : products.length ? products.map((product) => (
                <tr key={product.id} className="hover:bg-gray-50/70">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-gray-900">{product.name}</p>
                    <p className="mt-0.5 text-xs text-gray-500">{product.sku} · {product.unit}</p>
                  </td>
                  <td className="px-4 py-3 text-gray-700">{product.category_name}</td>
                  <td className="px-4 py-3 font-medium text-gray-900">{formatPrice(product.selling_price)}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-gray-900">{product.stock} {product.unit}</p>
                    <p className="mt-0.5 text-xs text-gray-500">Reorder at {product.reorder_level}</p>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={product.stock_status} /></td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-3">
                      <button type="button" onClick={() => openEditForm(product)} className="font-medium text-indigo-600 hover:text-indigo-800">
                        Edit
                      </button>
                      {product.is_active && (
                        <button type="button" onClick={() => handleDeactivate(product)} className="font-medium text-rose-600 hover:text-rose-800">
                          Deactivate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan="6" className="px-4 py-10 text-center text-gray-500">No products match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3">
          <p className="text-xs text-gray-500">Page {page}</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!pagination.previous || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.next || loading}
              onClick={() => setPage((current) => current + 1)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {productFormOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/40 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeProductForm();
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="product-form-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="product-form-title" className="text-lg font-bold text-gray-900">
                  {editingProduct ? "Edit product" : "Add product"}
                </h2>
                <p className="mt-1 text-sm text-gray-500">Product details are saved to your workspace catalog.</p>
              </div>
              <button type="button" onClick={closeProductForm} aria-label="Close" className="rounded-lg px-2 py-1 text-gray-500 hover:bg-gray-100">✕</button>
            </div>
            <form onSubmit={handleProductSubmit} className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Product name
                <input required maxLength={255} value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                SKU
                <input required maxLength={100} value={productForm.sku} onChange={(event) => setProductForm({ ...productForm, sku: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal uppercase outline-none focus:border-indigo-500" />
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Category
                <select required value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal outline-none focus:border-indigo-500">
                  <option value="" disabled>Select a category</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Unit
                <input required maxLength={50} value={productForm.unit} onChange={(event) => setProductForm({ ...productForm, unit: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Cost price
                <input required min="0" step="0.01" type="number" value={productForm.cost_price} onChange={(event) => setProductForm({ ...productForm, cost_price: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Selling price
                <input required min="0" step="0.01" type="number" value={productForm.selling_price} onChange={(event) => setProductForm({ ...productForm, selling_price: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Reorder level
                <input required min="0" step="1" type="number" value={productForm.reorder_level} onChange={(event) => setProductForm({ ...productForm, reorder_level: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="space-y-1 text-sm font-medium text-gray-700">
                Description
                <textarea rows="2" value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              {editingProduct && (
                <label className="flex items-center gap-2 text-sm font-medium text-gray-700 sm:col-span-2">
                  <input type="checkbox" checked={productForm.is_active} onChange={(event) => setProductForm({ ...productForm, is_active: event.target.checked })} className="h-4 w-4 rounded border-gray-300 text-indigo-600" />
                  Product is active
                </label>
              )}
              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 sm:col-span-2">
                <button type="button" onClick={closeProductForm} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={savingProduct || !categories.length} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                  {savingProduct ? "Saving…" : editingProduct ? "Save changes" : "Create product"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

export default Products;