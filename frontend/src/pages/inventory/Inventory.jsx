import { useEffect, useState } from "react";
import { getActiveProducts } from "../../services/productService";
import {
  adjustInventory,
  createInventoryRecord,
  getBranches,
  getInventory,
  getInventorySummary,
  getTransactions,
} from "../../services/inventoryService";

const EMPTY_STOCK_FORM = {
  branch: "",
  product: "",
  quantity: 0,
  reorder_level: 0,
};

const EMPTY_ADJUSTMENT = {
  transaction_type: "PURCHASE",
  quantity: "",
  reason: "",
  note: "",
};

const TRANSACTION_TYPES = [
  { value: "PURCHASE", label: "Purchase (add stock)", direction: 1 },
  { value: "RETURN", label: "Customer return (add stock)", direction: 1 },
  { value: "SALE", label: "Sale (remove stock)", direction: -1 },
  { value: "DAMAGE", label: "Damaged stock (remove stock)", direction: -1 },
  { value: "ADJUSTMENT", label: "Adjustment (add stock)", direction: 1 },
  { value: "CORRECTION", label: "Correction (add stock)", direction: 1 },
];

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

function formatAmount(value) {
  return Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function StockStatus({ status }) {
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

function Inventory() {
  const [inventory, setInventory] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [products, setProducts] = useState([]);
  const [summary, setSummary] = useState({
    total_inventory_value: "0.00",
    total_products: 0,
    total_units: 0,
    low_stock: 0,
    out_of_stock: 0,
    branches: [],
  });
  const [inventoryPagination, setInventoryPagination] = useState({ count: 0, next: null, previous: null });
  const [transactionPagination, setTransactionPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [transactionPage, setTransactionPage] = useState(1);
  const [branch, setBranch] = useState("");
  const [stockStatus, setStockStatus] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("stock");
  const [stockFormOpen, setStockFormOpen] = useState(false);
  const [stockForm, setStockForm] = useState(EMPTY_STOCK_FORM);
  const [adjustingRecord, setAdjustingRecord] = useState(null);
  const [adjustmentForm, setAdjustmentForm] = useState(EMPTY_ADJUSTMENT);
  const [saving, setSaving] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const requestKey = JSON.stringify([
    page,
    transactionPage,
    branch,
    stockStatus,
    search,
    refreshKey,
  ]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    Promise.all([getBranches(), getActiveProducts()])
      .then(([branchData, productData]) => {
        if (!active) return;
        setBranches(branchData);
        setProducts(productData);
        setStockForm((current) => ({
          ...current,
          branch: current.branch || (branchData[0] ? String(branchData[0].id) : ""),
          product: current.product || (productData[0] ? String(productData[0].id) : ""),
        }));
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    let active = true;

    const filters = {
      page,
      page_size: 10,
      branch: branch || undefined,
      stock_status: stockStatus || undefined,
      search: search || undefined,
    };
    const transactionFilters = {
      page: transactionPage,
      page_size: 10,
      branch: branch || undefined,
      search: search || undefined,
    };

    Promise.all([
      getInventory(filters),
      getInventorySummary({ branch: branch || undefined }),
      getTransactions(transactionFilters),
    ])
      .then(([inventoryResponse, summaryResponse, transactionResponse]) => {
        if (!active) return;
        setError("");
        const inventoryData = inventoryResponse.data;
        const transactionData = transactionResponse.data;
        setInventory(Array.isArray(inventoryData) ? inventoryData : inventoryData.results || []);
        setInventoryPagination({
          count: Array.isArray(inventoryData) ? inventoryData.length : inventoryData.count || 0,
          next: Array.isArray(inventoryData) ? null : inventoryData.next,
          previous: Array.isArray(inventoryData) ? null : inventoryData.previous,
        });
        setSummary(summaryResponse.data);
        setTransactions(Array.isArray(transactionData) ? transactionData : transactionData.results || []);
        setTransactionPagination({
          count: Array.isArray(transactionData) ? transactionData.length : transactionData.count || 0,
          next: Array.isArray(transactionData) ? null : transactionData.next,
          previous: Array.isArray(transactionData) ? null : transactionData.previous,
        });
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
  }, [page, transactionPage, branch, stockStatus, search, refreshKey, requestKey]);

  const openStockForm = () => {
    setStockForm({
      ...EMPTY_STOCK_FORM,
      branch: branch || (branches[0] ? String(branches[0].id) : ""),
      product: products[0] ? String(products[0].id) : "",
    });
    setStockFormOpen(true);
  };

  const openAdjustmentForm = (record) => {
    setAdjustingRecord(record);
    setAdjustmentForm(EMPTY_ADJUSTMENT);
  };

  const closeModals = () => {
    setStockFormOpen(false);
    setAdjustingRecord(null);
    setStockForm(EMPTY_STOCK_FORM);
    setAdjustmentForm(EMPTY_ADJUSTMENT);
  };

  const handleStockSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await createInventoryRecord({
        branch: Number(stockForm.branch),
        product: Number(stockForm.product),
        quantity: Number(stockForm.quantity),
        reorder_level: Number(stockForm.reorder_level),
      });
      closeModals();
      setPage(1);
      setTransactionPage(1);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustmentSubmit = async (event) => {
    event.preventDefault();
    if (!adjustingRecord || saving) return;
    const selectedType = TRANSACTION_TYPES.find((type) => type.value === adjustmentForm.transaction_type);
    if (!selectedType) return;

    setSaving(true);
    setError("");
    try {
      await adjustInventory({
        inventory: adjustingRecord.id,
        transaction_type: adjustmentForm.transaction_type,
        quantity_change: Number(adjustmentForm.quantity) * selectedType.direction,
        reason: adjustmentForm.reason.trim(),
        note: adjustmentForm.note.trim(),
      });
      closeModals();
      setTransactionPage(1);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const applySearch = (event) => {
    event.preventDefault();
    setPage(1);
    setTransactionPage(1);
    setSearch(searchInput.trim());
  };

  const summaryCards = [
    { label: "Units in stock", value: formatAmount(summary.total_units), tone: "text-gray-900" },
    { label: "Products stocked", value: formatAmount(summary.total_products), tone: "text-gray-900" },
    { label: "Low stock records", value: formatAmount(summary.low_stock), tone: "text-amber-700" },
    { label: "Inventory value", value: formatAmount(summary.total_inventory_value), tone: "text-indigo-700" },
  ];

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Inventory</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Inventory &amp; Stock Ledger</h1>
          <p className="mt-1 text-sm text-gray-500">Track quantities by branch and keep a history of every stock movement.</p>
        </div>
        <button
          type="button"
          onClick={openStockForm}
          disabled={!branches.length || !products.length}
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add stock record
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <div key={card.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-gray-500">{card.label}</p>
            <p className={`mt-2 text-2xl font-bold ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {summary.branches?.length > 0 && (
        <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3">
            <h2 className="font-semibold text-gray-900">Stock by branch</h2>
            <p className="mt-1 text-xs text-gray-500">Branch totals for your workspace.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {summary.branches.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => { setBranch(String(item.id)); setPage(1); setTransactionPage(1); }}
                className={`rounded-lg border p-3 text-left transition-colors ${branch === String(item.id) ? "border-indigo-300 bg-indigo-50" : "border-gray-200 hover:bg-gray-50"}`}
              >
                <p className="font-semibold text-gray-900">{item.name}</p>
                <p className="mt-0.5 text-xs text-gray-500">{item.code}</p>
                <p className="mt-3 text-sm font-medium text-gray-700">{formatAmount(item.units)} units · {item.skus} SKUs</p>
                <p className="mt-1 text-xs text-gray-500">{item.low_stock} low · {item.out_of_stock} out of stock</p>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">{view === "stock" ? "Current stock" : "Movement ledger"}</h2>
            <p className="mt-1 text-xs text-gray-500">
              {view === "stock" ? `${inventoryPagination.count} stock record${inventoryPagination.count === 1 ? "" : "s"}` : `${transactionPagination.count} stock movement${transactionPagination.count === 1 ? "" : "s"}`}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={applySearch} className="flex gap-2">
              <label className="sr-only" htmlFor="inventory-search">Search inventory</label>
              <input
                id="inventory-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search product or branch"
                className="min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <button type="submit" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">Search</button>
            </form>
            <label className="sr-only" htmlFor="inventory-branch">Filter by branch</label>
            <select
              id="inventory-branch"
              value={branch}
              onChange={(event) => { setBranch(event.target.value); setPage(1); setTransactionPage(1); }}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="">All branches</option>
              {branches.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
            </select>
            {view === "stock" && (
              <>
                <label className="sr-only" htmlFor="inventory-stock-status">Filter by stock status</label>
                <select
                  id="inventory-stock-status"
                  value={stockStatus}
                  onChange={(event) => { setStockStatus(event.target.value); setPage(1); }}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                >
                  <option value="">All stock statuses</option>
                  <option value="in_stock">In stock</option>
                  <option value="low_stock">Low stock</option>
                  <option value="out_of_stock">Out of stock</option>
                </select>
              </>
            )}
          </div>
        </div>

        <div className="flex gap-2 border-b border-gray-100 px-4 pt-3">
          <button type="button" onClick={() => setView("stock")} className={`border-b-2 px-2 pb-2 text-sm font-semibold ${view === "stock" ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-500 hover:text-gray-800"}`}>
            Current stock
          </button>
          <button type="button" onClick={() => setView("ledger")} className={`border-b-2 px-2 pb-2 text-sm font-semibold ${view === "ledger" ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-500 hover:text-gray-800"}`}>
            Movement ledger
          </button>
        </div>

        <div className="overflow-x-auto">
          {view === "stock" ? (
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Branch</th>
                  <th className="px-4 py-3 font-semibold">Quantity</th>
                  <th className="px-4 py-3 font-semibold">Reorder level</th>
                  <th className="px-4 py-3 font-semibold">Stock value</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan="7" className="px-4 py-10 text-center text-gray-500">Loading inventory…</td></tr>
                ) : inventory.length ? inventory.map((record) => (
                  <tr key={record.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900">{record.product_name}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{record.sku} · {record.category_name}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{record.branch_code} · {record.branch_name}</td>
                    <td className="px-4 py-3 font-semibold text-gray-900">{formatAmount(record.quantity)} {record.unit}</td>
                    <td className="px-4 py-3 text-gray-700">{formatAmount(record.reorder_level)} {record.unit}</td>
                    <td className="px-4 py-3 text-gray-700">{formatAmount(record.inventory_value)}</td>
                    <td className="px-4 py-3"><StockStatus status={record.stock_status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => openAdjustmentForm(record)} className="font-semibold text-indigo-600 hover:text-indigo-800">
                        Adjust stock
                      </button>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan="7" className="px-4 py-10 text-center text-gray-500">No inventory records match these filters.</td></tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Branch</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Change</th>
                  <th className="px-4 py-3 font-semibold">Balance</th>
                  <th className="px-4 py-3 font-semibold">Reason</th>
                  <th className="px-4 py-3 font-semibold">Recorded by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan="8" className="px-4 py-10 text-center text-gray-500">Loading stock movements…</td></tr>
                ) : transactions.length ? transactions.map((entry) => (
                  <tr key={entry.id} className="hover:bg-gray-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-gray-600">{formatDate(entry.created_at)}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900">{entry.product_name}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{entry.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{entry.branch_code}</td>
                    <td className="px-4 py-3 text-gray-700">{entry.transaction_type.replaceAll("_", " ")}</td>
                    <td className={`px-4 py-3 font-semibold ${entry.quantity_change < 0 ? "text-rose-700" : "text-emerald-700"}`}>
                      {entry.quantity_change > 0 ? "+" : ""}{formatAmount(entry.quantity_change)}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{formatAmount(entry.quantity_after)}</td>
                    <td className="px-4 py-3 text-gray-700">{entry.reason || "—"}</td>
                    <td className="px-4 py-3 text-gray-700">{entry.created_by_name}</td>
                  </tr>
                )) : (
                  <tr><td colSpan="8" className="px-4 py-10 text-center text-gray-500">No stock movements found.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3">
          <p className="text-xs text-gray-500">
            {view === "stock" ? `Page ${page}` : `Page ${transactionPage}`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading || !(view === "stock" ? inventoryPagination.previous : transactionPagination.previous)}
              onClick={() => view === "stock" ? setPage((current) => Math.max(1, current - 1)) : setTransactionPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || !(view === "stock" ? inventoryPagination.next : transactionPagination.next)}
              onClick={() => view === "stock" ? setPage((current) => current + 1) : setTransactionPage((current) => current + 1)}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {stockFormOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/40 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeModals();
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="stock-form-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-5">
              <h2 id="stock-form-title" className="text-lg font-bold text-gray-900">Add stock record</h2>
              <p className="mt-1 text-sm text-gray-500">Opening stock is added to the movement ledger automatically.</p>
            </div>
            <form onSubmit={handleStockSubmit} className="space-y-4">
              <label className="block space-y-1 text-sm font-medium text-gray-700">
                Branch
                <select required value={stockForm.branch} onChange={(event) => setStockForm({ ...stockForm, branch: event.target.value })} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal outline-none focus:border-indigo-500">
                  <option value="" disabled>Select a branch</option>
                  {branches.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-sm font-medium text-gray-700">
                Product
                <select required value={stockForm.product} onChange={(event) => setStockForm({ ...stockForm, product: event.target.value })} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal outline-none focus:border-indigo-500">
                  <option value="" disabled>Select a product</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}
                </select>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1 text-sm font-medium text-gray-700">
                  Opening quantity
                  <input required min="0" step="1" type="number" value={stockForm.quantity} onChange={(event) => setStockForm({ ...stockForm, quantity: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
                </label>
                <label className="space-y-1 text-sm font-medium text-gray-700">
                  Reorder level
                  <input required min="0" step="1" type="number" value={stockForm.reorder_level} onChange={(event) => setStockForm({ ...stockForm, reorder_level: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
                <button type="button" onClick={closeModals} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                  {saving ? "Saving…" : "Create record"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {adjustingRecord && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/40 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeModals();
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="adjustment-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-5">
              <h2 id="adjustment-title" className="text-lg font-bold text-gray-900">Adjust stock</h2>
              <p className="mt-1 text-sm text-gray-500">
                {adjustingRecord.product_name} at {adjustingRecord.branch_name} · Current: {adjustingRecord.quantity} {adjustingRecord.unit}
              </p>
            </div>
            <form onSubmit={handleAdjustmentSubmit} className="space-y-4">
              <label className="block space-y-1 text-sm font-medium text-gray-700">
                Movement type
                <select value={adjustmentForm.transaction_type} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, transaction_type: event.target.value })} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal outline-none focus:border-indigo-500">
                  {TRANSACTION_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-sm font-medium text-gray-700">
                Quantity
                <input required min="1" step="1" type="number" value={adjustmentForm.quantity} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, quantity: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="block space-y-1 text-sm font-medium text-gray-700">
                Reason
                <input required maxLength={100} value={adjustmentForm.reason} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, reason: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <label className="block space-y-1 text-sm font-medium text-gray-700">
                Note (optional)
                <textarea rows="2" value={adjustmentForm.note} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, note: event.target.value })} className="w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500" />
              </label>
              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
                <button type="button" onClick={closeModals} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                  {saving ? "Saving…" : "Record movement"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

export default Inventory;