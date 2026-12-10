import { useEffect, useState } from "react";
import {
  createCustomer,
  deactivateCustomer,
  getCustomerSummary,
  getCustomers,
  updateCustomer,
} from "../../services/customerService";
import {
  Badge,
  ErrorBanner,
  ModalShell,
  Pager,
  SummaryCards,
  formatMoney,
  getErrorMessage,
  inputClass,
} from "../../components/ui";

const EMPTY_CUSTOMER = {
  customer_code: "",
  name: "",
  email: "",
  phone: "",
  address_line1: "",
  city: "",
  state: "",
  country: "",
  notes: "",
  is_active: true,
};

function Customers() {
  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, inactive: 0 });
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("active");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(EMPTY_CUSTOMER);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const requestKey = JSON.stringify([page, search, status, refreshKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    Promise.all([
      getCustomers({
        page,
        page_size: 10,
        search: search || undefined,
        status: status === "all" ? undefined : status,
      }),
      getCustomerSummary(),
    ])
      .then(([listResponse, summaryResponse]) => {
        if (!active) return;
        setError("");
        const data = listResponse.data;
        setCustomers(data.results || []);
        setPagination({ count: data.count || 0, next: data.next, previous: data.previous });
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

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setForm(EMPTY_CUSTOMER);
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_CUSTOMER);
    setFormOpen(true);
  };

  const openEdit = (customer) => {
    setEditing(customer);
    setForm({
      customer_code: customer.customer_code,
      name: customer.name,
      email: customer.email || "",
      phone: customer.phone || "",
      address_line1: customer.address_line1 || "",
      city: customer.city || "",
      state: customer.state || "",
      country: customer.country || "",
      notes: customer.notes || "",
      is_active: customer.is_active,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      if (editing) {
        await updateCustomer(editing.id, form);
      } else {
        await createCustomer(form);
      }
      closeForm();
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (customer) => {
    if (!window.confirm(`Deactivate ${customer.name}? Their past orders are kept.`)) return;
    setError("");
    try {
      await deactivateCustomer(customer.id);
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

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">CRM</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Customers</h1>
          <p className="mt-1 text-sm text-gray-500">Customer records for your organization.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          + Add customer
        </button>
      </header>

      <ErrorBanner message={error} />

      <SummaryCards
        cards={[
          { label: "All customers", value: summary.total ?? 0 },
          { label: "Active", value: summary.active ?? 0, tone: "text-emerald-700" },
          { label: "Inactive", value: summary.inactive ?? 0, tone: "text-gray-500" },
        ]}
      />

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            {pagination.count} customer{pagination.count === 1 ? "" : "s"}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <form onSubmit={applySearch} className="flex gap-2">
              <label className="sr-only" htmlFor="customer-search">Search customers</label>
              <input
                id="customer-search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search code, name, email, phone"
                className="min-w-0 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <button type="submit" className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50">
                Search
              </button>
            </form>
            <label className="sr-only" htmlFor="customer-status">Status</label>
            <select
              id="customer-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="all">All</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Code</th>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">City</th>
                <th className="px-4 py-3 font-semibold">Orders</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan="7" className="px-4 py-10 text-center text-gray-500">Loading customers…</td></tr>
              ) : customers.length ? (
                customers.map((customer) => (
                  <tr key={customer.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-indigo-600">{customer.customer_code}</td>
                    <td className="px-4 py-3 font-semibold text-gray-900">{customer.name}</td>
                    <td className="px-4 py-3">
                      <p className="text-gray-900">{customer.email || "-"}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{customer.phone || "-"}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{customer.city || "-"}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900">{customer.orders_count}</p>
                      <p className="mt-0.5 text-xs text-gray-500">{formatMoney(customer.total_spent)} spent</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={customer.is_active ? "green" : "gray"}>
                        {customer.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-3">
                        <button type="button" onClick={() => openEdit(customer)} className="font-medium text-indigo-600 hover:text-indigo-800">
                          Edit
                        </button>
                        {customer.is_active && (
                          <button type="button" onClick={() => handleDeactivate(customer)} className="font-medium text-rose-600 hover:text-rose-800">
                            Deactivate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan="7" className="px-4 py-10 text-center text-gray-500">No customers match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <Pager page={page} setPage={setPage} pagination={pagination} loading={loading} />
      </section>

      {formOpen && (
        <ModalShell
          title={editing ? "Edit customer" : "Add customer"}
          subtitle="Saved to your organization's database."
          onClose={closeForm}
        >
          <form onSubmit={handleSubmit} className="grid gap-4 text-sm font-medium text-gray-700 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              Full name
              <input required maxLength={255} value={form.name} onChange={set("name")} className={inputClass} />
            </label>
            <label className="space-y-1">
              Email
              <input type="email" value={form.email} onChange={set("email")} className={inputClass} />
            </label>
            <label className="space-y-1">
              Phone
              <input maxLength={30} value={form.phone} onChange={set("phone")} className={inputClass} />
            </label>
            <label className="space-y-1 sm:col-span-2">
              Address
              <input maxLength={255} value={form.address_line1} onChange={set("address_line1")} className={inputClass} />
            </label>
            <label className="space-y-1">
              City
              <input maxLength={100} value={form.city} onChange={set("city")} className={inputClass} />
            </label>
            <label className="space-y-1">
              Country
              <input maxLength={100} value={form.country} onChange={set("country")} className={inputClass} />
            </label>
            <label className="space-y-1">
              Customer code
              <input
                maxLength={50}
                value={form.customer_code}
                onChange={set("customer_code")}
                placeholder="Leave empty to auto-generate"
                className={`${inputClass} uppercase`}
              />
            </label>
            <label className="space-y-1">
              Notes
              <input value={form.notes} onChange={set("notes")} className={inputClass} />
            </label>
            {editing && (
              <label className="flex items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(event) => setForm({ ...form, is_active: event.target.checked })}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                />
                Customer is active
              </label>
            )}
            <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 sm:col-span-2">
              <button type="button" onClick={closeForm} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                {saving ? "Saving…" : editing ? "Save changes" : "Create customer"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </section>
  );
}

export default Customers;
