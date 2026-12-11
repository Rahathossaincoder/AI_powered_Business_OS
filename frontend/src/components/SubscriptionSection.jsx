import { useEffect, useState } from "react";
import {
  changePlan,
  getSubscription,
  removeBackupPaymentMethod,
  savePaymentMethod,
} from "../services/billingService";
import { Badge, ErrorBanner, ModalShell, formatMoney, getErrorMessage, inputClass } from "./ui";

const BRANDS = [
  { value: "VISA", label: "Visa" },
  { value: "MASTERCARD", label: "Mastercard" },
  { value: "AMEX", label: "American Express" },
  { value: "OTHER", label: "Other" },
];

const brandLabel = (brand) => BRANDS.find((b) => b.value === brand)?.label || brand;
const CURRENT_YEAR = new Date().getFullYear();
const pad = (n) => String(n).padStart(2, "0");

function UpgradeModal({ subscription, onClose, onSaved }) {
  const [plan, setPlan] = useState(subscription.plan);
  const [cycle, setCycle] = useState(subscription.billing_cycle);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await changePlan(plan, cycle);
      onSaved(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Change plan" subtitle="Choose the subscription tier for your organization." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 text-sm">
        <ErrorBanner message={error} />
        <div className="grid gap-3 sm:grid-cols-3">
          {subscription.available_plans.map((option) => (
            <label
              key={option.code}
              className={`cursor-pointer rounded-xl border p-4 ${plan === option.code ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:bg-gray-50"}`}
            >
              <input type="radio" name="plan" value={option.code} checked={plan === option.code} onChange={() => setPlan(option.code)} className="sr-only" />
              <p className="font-bold text-gray-900">{option.name.replace("Wavespace ", "")}</p>
              <p className="mt-1 text-lg font-bold text-indigo-700">
                {formatMoney(option.price)}<span className="text-xs font-normal text-gray-500"> / month</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">Up to {option.seats} users</p>
              <ul className="mt-2 space-y-1 text-xs text-gray-600">
                {option.features.map((feature) => (
                  <li key={feature}>✓ {feature}</li>
                ))}
              </ul>
            </label>
          ))}
        </div>
        <label className="block space-y-1 font-medium text-gray-700">
          Billing cycle
          <select value={cycle} onChange={(e) => setCycle(e.target.value)} className={`${inputClass} bg-white`}>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
          </select>
        </label>
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
            {saving ? "Saving…" : "Save plan"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function CardModal({ card, isPrimary, onClose, onSaved }) {
  const year = CURRENT_YEAR;
  const [form, setForm] = useState({
    brand: card?.brand || "VISA",
    holder_name: card?.holder_name || "",
    last4: card?.last4 || "",
    exp_month: card?.exp_month || 12,
    exp_year: card?.exp_year || year + 3,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await savePaymentMethod({
        ...form,
        exp_month: Number(form.exp_month),
        exp_year: Number(form.exp_year),
        is_primary: isPrimary,
      });
      onSaved(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={card ? "Edit card" : isPrimary ? "Add payment method" : "Add backup payment method"}
      subtitle="Only the card brand, last 4 digits and expiry are saved. Never enter the full card number."
      onClose={onClose}
    >
      <form onSubmit={submit} className="grid gap-4 text-sm font-medium text-gray-700 sm:grid-cols-2">
        <div className="sm:col-span-2"><ErrorBanner message={error} /></div>
        <label className="space-y-1">
          Card brand
          <select value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className={`${inputClass} bg-white`}>
            {BRANDS.map((b) => (<option key={b.value} value={b.value}>{b.label}</option>))}
          </select>
        </label>
        <label className="space-y-1">
          Last 4 digits
          <input required inputMode="numeric" pattern="\d{4}" maxLength={4} value={form.last4} onChange={(e) => setForm({ ...form, last4: e.target.value.replace(/\D/g, "") })} className={inputClass} placeholder="4242" />
        </label>
        <label className="space-y-1 sm:col-span-2">
          Name on card
          <input required maxLength={100} value={form.holder_name} onChange={(e) => setForm({ ...form, holder_name: e.target.value })} className={inputClass} />
        </label>
        <label className="space-y-1">
          Expiry month
          <input required type="number" min="1" max="12" value={form.exp_month} onChange={(e) => setForm({ ...form, exp_month: e.target.value })} className={inputClass} />
        </label>
        <label className="space-y-1">
          Expiry year
          <input required type="number" min={year} max="2100" value={form.exp_year} onChange={(e) => setForm({ ...form, exp_year: e.target.value })} className={inputClass} />
        </label>
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 sm:col-span-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
          <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
            {saving ? "Saving…" : "Save card"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function CardRow({ card, label, onEdit, onRemove }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
      <div>
        <p className="font-semibold text-gray-900">
          {brandLabel(card.brand)} •••• {card.last4} <Badge tone={card.is_primary ? "green" : "gray"}>{label}</Badge>
        </p>
        <p className="mt-0.5 text-xs text-gray-500">
          {card.holder_name} · expires {pad(card.exp_month)}/{card.exp_year}
        </p>
      </div>
      <div className="flex gap-3 text-sm">
        <button type="button" onClick={onEdit} className="font-medium text-indigo-600 hover:text-indigo-800">Edit</button>
        {onRemove && <button type="button" onClick={onRemove} className="font-medium text-rose-600 hover:text-rose-800">Remove</button>}
      </div>
    </div>
  );
}

function SubscriptionSection() {
  const [subscription, setSubscription] = useState(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null); // "plan" | "primary" | "backup"

  useEffect(() => {
    let active = true;
    getSubscription()
      .then(({ data }) => active && setSubscription(data))
      .catch((requestError) => active && setError(getErrorMessage(requestError)));
    return () => {
      active = false;
    };
  }, []);

  const saved = (data) => {
    setSubscription(data);
    setModal(null);
  };

  const removeBackup = async () => {
    if (!window.confirm("Remove the backup payment method?")) return;
    try {
      const { data } = await removeBackupPaymentMethod();
      setSubscription(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  if (error) return <ErrorBanner message={error} />;
  if (!subscription) return <p className="text-sm text-gray-500">Loading subscription…</p>;

  const primary = subscription.payment_methods.find((m) => m.is_primary);
  const backup = subscription.payment_methods.find((m) => !m.is_primary);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Current plan</p>
            <h2 className="mt-1 text-xl font-bold text-gray-900">{subscription.plan_name}</h2>
            <p className="mt-1 text-sm text-gray-600">
              {formatMoney(subscription.price)} / month · billed {subscription.billing_cycle.toLowerCase()}
            </p>
          </div>
          <button type="button" onClick={() => setModal("plan")} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Upgrade tier
          </button>
        </div>
        <p className="mt-4 text-sm text-gray-700">
          <span className="font-semibold">{subscription.seats_used}</span> of {subscription.seats_total} user seats used
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, (subscription.seats_used / subscription.seats_total) * 100)}%` }} />
        </div>
        <ul className="mt-4 space-y-1 text-sm text-gray-600">
          {subscription.features.map((feature) => (<li key={feature}>✓ {feature}</li>))}
        </ul>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Payment method</p>
        <div className="mt-3 space-y-3">
          {primary ? (
            <CardRow card={primary} label="Primary" onEdit={() => setModal("primary")} />
          ) : (
            <button type="button" onClick={() => setModal("primary")} className="w-full rounded-xl border border-dashed border-gray-300 p-4 text-sm font-semibold text-indigo-600 hover:bg-gray-50">
              + Add payment method
            </button>
          )}
          {backup ? (
            <CardRow card={backup} label="Backup" onEdit={() => setModal("backup")} onRemove={removeBackup} />
          ) : (
            primary && (
              <button type="button" onClick={() => setModal("backup")} className="w-full rounded-xl border border-dashed border-gray-300 p-3 text-sm font-semibold text-indigo-600 hover:bg-gray-50">
                + Add backup payment method
              </button>
            )
          )}
        </div>
      </section>

      {modal === "plan" && <UpgradeModal subscription={subscription} onClose={() => setModal(null)} onSaved={saved} />}
      {modal === "primary" && <CardModal card={primary} isPrimary onClose={() => setModal(null)} onSaved={saved} />}
      {modal === "backup" && <CardModal card={backup} isPrimary={false} onClose={() => setModal(null)} onSaved={saved} />}
    </div>
  );
}

export default SubscriptionSection;
