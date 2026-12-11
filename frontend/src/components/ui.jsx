// Small shared helpers used by Customers, Orders and Invoices pages.

export function getErrorMessage(error) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([field, messages]) => {
        const detail = Array.isArray(messages)
          ? messages.map((m) => (typeof m === "object" ? JSON.stringify(m) : m)).join(" ")
          : typeof messages === "object"
            ? JSON.stringify(messages)
            : String(messages);
        return `${field}: ${detail}`;
      })
      .join(" ");
  }
  return "The request could not be completed. Please try again.";
}

export function formatMoney(value) {
  return Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const BADGE_TONES = {
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-rose-50 text-rose-700",
  gray: "bg-gray-100 text-gray-600",
};

export function Badge({ tone = "gray", children }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  );
}

const STATUS_TONE = {
  COMPLETED: "green",
  PAID: "green",
  PENDING: "amber",
  DRAFT: "gray",
  CANCELLED: "red",
};

export function StatusBadge({ status }) {
  if (!status) return <span className="text-gray-400">-</span>;
  return <Badge tone={STATUS_TONE[status] || "gray"}>{status}</Badge>;
}

export function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {message}
    </div>
  );
}

export function SummaryCards({ cards }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((card) => (
        <div key={card.label} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-gray-500">{card.label}</p>
          <p className={`mt-2 text-2xl font-bold ${card.tone || "text-gray-900"}`}>{card.value}</p>
        </div>
      ))}
    </div>
  );
}

export function Pager({ page, setPage, pagination, loading }) {
  return (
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
  );
}

export function ModalShell({ title, subtitle, onClose, children, wide = false }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6 ${wide ? "max-w-3xl" : "max-w-2xl"}`}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg px-2 py-1 text-gray-500 hover:bg-gray-100">
            ✕
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 font-normal outline-none focus:border-indigo-500";
