import { useEffect, useState } from "react";
import { createCustomer, getCustomers } from "../services/sales";

function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const response = await getCustomers();
      setCustomers(response.results || []);
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Unable to load customers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const customer = await createCustomer({ name, email, phone });
      setCustomers((current) => [...current, customer].sort((a, b) => a.name.localeCompare(b.name)));
      setName("");
      setEmail("");
      setPhone("");
      setError("");
    } catch (requestError) {
      setError(requestError.message || "Unable to save the customer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Customers</h1>
        <p className="mt-1 text-sm text-gray-500">Manage customers for your workspace.</p>
      </header>

      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-4">
        <input
          required
          aria-label="Customer name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Customer name"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <input
          type="email"
          aria-label="Customer email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Email"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <input
          aria-label="Customer phone"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="Phone"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Add customer"}
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {loading ? (
          <p className="p-4 text-sm text-gray-500">Loading customers…</p>
        ) : customers.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">No customers yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {customers.map((customer) => (
              <li key={customer.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <span className="font-medium text-gray-900">{customer.name}</span>
                <span className="text-gray-500">{customer.email || customer.phone || "No contact details"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default CustomersPage;
