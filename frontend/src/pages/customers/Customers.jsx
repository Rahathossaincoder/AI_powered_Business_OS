import { useEffect, useState } from "react";
import {
  createCustomer,
  deactivateCustomer,
  getCustomerSummary,
  getCustomers,
  updateCustomer,
} from "../../services/customerService";

const EMPTY_CUSTOMER = {
  customer_code: "",
  name: "",
  phone: "",
  email: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  postal_code: "",
  country: "",
  notes: "",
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

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function Customers() {
  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("active");
  const [ordering, setOrdering] = useState("name");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const requestKey = JSON.stringify([page, search, status, ordering, refreshKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let active = true;

    Promise.all([
      getCustomers({
        page,
        page_size: 10,
        search: search || undefined,
        status: status === "all" ? undefined : status,
        ordering,
      }),
      getCustomerSummary(),
    ])
      .then(([listRes, summaryRes]) => {
        if (!active) return;
        const data = listRes.data;
        const rows = Array.isArray(data) ? data : data.results ?? [];
        setCustomers(rows);
        setPagination({
          count: Array.isArray(data) ? data.length : data.count ?? rows.length,
          next: Array.isArray(data) ? null : data.next,
          previous: Array.isArray(data) ? null : data.previous,
        });
        setSummary(summaryRes.data || { total: 0, active: 0, inactive: 0 });
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey);
      });

    return () => {
      active = false;
    };
  }, [page, search, status, ordering, requestKey]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const openCreateModal = () => {
    setEditingCustomer(null);
    setForm(EMPTY_CUSTOMER);
    setFormError("");
    setModalOpen(true);
  };

  const openEditModal = (customer) => {
    setEditingCustomer(customer);
    setForm({
      customer_code: customer.customer_code || "",
      name: customer.name || "",
      phone: customer.phone || "",
      email: customer.email || "",
      address_line1: customer.address_line1 || "",
      address_line2: customer.address_line2 || "",
      city: customer.city || "",
      state: customer.state || "",
      postal_code: customer.postal_code || "",
      country: customer.country || "",
      notes: customer.notes || "",
      is_active: Boolean(customer.is_active),
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);

    const payload = {
      ...form,
      customer_code: form.customer_code.trim(),
      name: form.name.trim(),
      email: form.email.trim() || null,
      phone: form.phone.trim(),
      address_line1: form.address_line1.trim(),
      address_line2: form.address_line2.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      postal_code: form.postal_code.trim(),
      country: form.country.trim(),
      notes: form.notes.trim(),
    };

    try {
      if (editingCustomer) {
        await updateCustomer(editingCustomer.id, payload);
        setToast("Customer updated.");
      } else {
        await createCustomer(payload);
        setToast("Customer created.");
      }
      setModalOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (customer) => {
    const actionLabel = customer.is_active ? "deactivate" : "reactivate";
    if (!window.confirm(`Are you sure you want to ${actionLabel} "${customer.name}"?`)) {
      return;
    }

    try {
      if (customer.is_active) {
        await deactivateCustomer(customer.id);
        setToast("Customer deactivated.");
      } else {
        await updateCustomer(customer.id, { is_active: true });
        setToast("Customer reactivated.");
      }
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleExportCsv = () => {
    if (customers.length === 0) return;
    const headers = ["Code", "Name", "Email", "Phone", "Address", "City", "Orders", "Total Spent", "Status"];
    const escapeCell = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = customers.map((c) => [
      c.customer_code,
      c.name,
      c.email || "",
      c.phone || "",
      c.address_line1 || "",
      c.city || "",
      c.orders_count ?? 0,
      Number(c.total_spent || 0).toFixed(2),
      c.is_active ? "Active" : "Inactive",
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "customers.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = Math.max(1, Math.ceil(pagination.count / 10));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
            Customers CRM
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Manage customer profiles, contact details, order volume, and lifetime spend.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={customers.length === 0}
            className="px-3.5 py-2 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition-colors shadow-sm"
          >
            <span>+ Add Customer</span>
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Total Customers</div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{summary.total}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Active</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{summary.active}</div>
        </div>
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs font-medium text-gray-500">Inactive</div>
          <div className="text-2xl font-bold text-gray-500 mt-1">{summary.inactive}</div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Main Card */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-xs">
        {/* Toolbar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search code, name, email, phone, or city..."
              className="flex-1 px-3.5 py-2 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-indigo-600"
            />
            <button
              type="submit"
              className="px-3.5 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-lg text-xs font-semibold"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
              className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 focus:outline-none focus:border-indigo-600"
            >
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
              <option value="all">All statuses</option>
            </select>

            <select
              value={ordering}
              onChange={(e) => {
                setPage(1);
                setOrdering(e.target.value);
              }}
              className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 focus:outline-none focus:border-indigo-600"
            >
              <option value="name">Name (A–Z)</option>
              <option value="-created_at">Newest first</option>
              <option value="-orders_count">Most orders</option>
              <option value="-total_spent">Highest spent</option>
              <option value="customer_code">Customer code</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[760px]">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50/70 text-[11px] font-semibold text-gray-500 uppercase">
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Contact</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3 text-center">Orders</th>
                <th className="py-2.5 px-3 text-right">Total Spent</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-400">
                    Loading customers…
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-gray-400">
                    No customers found. Click &ldquo;+ Add Customer&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-gray-50/80">
                    <td className="py-3 px-3 font-mono font-bold text-indigo-600">
                      {c.customer_code}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-gray-900">{c.name}</div>
                      {c.notes && (
                        <div className="text-[11px] text-gray-400 truncate max-w-[200px]">
                          {c.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-gray-800">{c.email || "—"}</div>
                      <div className="text-[11px] text-gray-400">{c.phone || "—"}</div>
                    </td>
                    <td className="py-3 px-3 text-gray-600">
                      {[c.city, c.country].filter(Boolean).join(", ") || c.address_line1 || "—"}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold text-gray-800">
                      {c.orders_count ?? 0}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-gray-900">
                      {formatMoney(c.total_spent)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          c.is_active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-gray-100 text-gray-500"
                        }`}
                      >
                        {c.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="text-indigo-600 hover:text-indigo-800 font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(c)}
                        className={`font-semibold ${
                          c.is_active
                            ? "text-rose-600 hover:text-rose-800"
                            : "text-emerald-600 hover:text-emerald-800"
                        }`}
                      >
                        {c.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between pt-2 text-xs text-gray-500">
          <span>
            Total: <strong>{pagination.count}</strong> customer(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!pagination.previous || page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 border border-gray-200 rounded-lg font-medium hover:bg-gray-50 disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={!pagination.next}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 border border-gray-200 rounded-lg font-medium hover:bg-gray-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-base font-bold text-gray-900">
                {editingCustomer ? "Edit Customer" : "Add Customer"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Customer Code (optional)
                  </label>
                  <input
                    type="text"
                    value={form.customer_code}
                    onChange={(e) => setForm({ ...form, customer_code: e.target.value })}
                    placeholder="Auto-generated if blank"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg font-mono focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Customer name"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="customer@example.com"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+880..."
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Address Line 1</label>
                  <input
                    type="text"
                    value={form.address_line1}
                    onChange={(e) => setForm({ ...form, address_line1: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">City</label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">State</label>
                  <input
                    type="text"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Postal Code</label>
                  <input
                    type="text"
                    value={form.postal_code}
                    onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Country</label>
                  <input
                    type="text"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-600"
                />
              </div>

              <label className="flex items-center gap-2 font-semibold text-gray-700">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="rounded border-gray-300"
                />
                <span>Active customer</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-gray-200 rounded-xl font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold disabled:opacity-50"
                >
                  {saving ? "Saving…" : editingCustomer ? "Save Changes" : "Create Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-gray-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default Customers;
