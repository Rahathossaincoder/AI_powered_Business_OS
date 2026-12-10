import { useEffect, useMemo, useState } from "react";
import { getAuditLogs } from "../../services/auditService";

function getErrorMessage(error) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  return "Unable to load audit logs. Please try again.";
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatActor(log) {
  const actors = [];
  if (log.user) actors.push(`User #${log.user}`);
  if (log.employee) actors.push(`Employee #${log.employee}`);
  return actors.join(" / ") || "System";
}

function AuditDetails({ log }) {
  const details = [
    ["Old values", log.old_values],
    ["New values", log.new_values],
    ["Metadata", log.metadata],
  ].filter(([, value]) => value !== null && value !== undefined);

  if (!details.length) return <span className="text-gray-400">—</span>;

  return (
    <details className="text-left">
      <summary className="cursor-pointer font-semibold text-indigo-600 hover:text-indigo-800">
        View details
      </summary>
      <div className="mt-2 max-w-md space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
        {details.map(([label, value]) => (
          <div key={label}>
            <h3 className="mb-1 text-[11px] font-semibold uppercase text-gray-500">{label}</h3>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words text-[11px] text-gray-700">
              {JSON.stringify(value, null, 2)}
            </pre>
          </div>
        ))}
        {log.user_agent && (
          <div>
            <h3 className="mb-1 text-[11px] font-semibold uppercase text-gray-500">User agent</h3>
            <p className="break-words text-[11px] text-gray-700">{log.user_agent}</p>
          </div>
        )}
      </div>
    </details>
  );
}

function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    getAuditLogs()
      .then(({ data }) => {
        if (!active) return;
        const records = Array.isArray(data) ? data : data.results;
        setLogs(Array.isArray(records) ? records : []);
        setError("");
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const refreshLogs = () => {
    setError("");
    setLoading(true);
    setRefreshKey((key) => key + 1);
  };

  const filteredLogs = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return logs;

    return logs.filter((log) =>
      [
        log.action,
        log.entity_type,
        log.entity_id,
        log.ip_address,
        log.user,
        log.employee,
        log.user_agent,
      ]
        .filter((value) => value !== null && value !== undefined)
        .join(" ")
        .toLocaleLowerCase()
        .includes(term)
    );
  }, [logs, search]);

  return (
    <section className="space-y-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Audit Logs</h1>
          <p className="mt-1 text-sm text-gray-500">
            Review activity records for your organization.
          </p>
        </div>
        <button
          type="button"
          onClick={refreshLogs}
          disabled={loading}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Refresh
        </button>
      </header>

      <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <label className="sr-only" htmlFor="audit-log-search">Search audit logs</label>
          <input
            id="audit-log-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search action, user, entity, or IP address"
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none sm:max-w-md"
          />
          <p className="text-sm text-gray-500">
            {filteredLogs.length} record{filteredLogs.length === 1 ? "" : "s"}
          </p>
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={refreshLogs}
              className="font-semibold underline"
            >
              Try again
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50 text-xs font-semibold uppercase text-gray-500">
                <th scope="col" className="px-3 py-3">Timestamp</th>
                <th scope="col" className="px-3 py-3">Performed by</th>
                <th scope="col" className="px-3 py-3">Action</th>
                <th scope="col" className="px-3 py-3">Entity</th>
                <th scope="col" className="px-3 py-3">IP address</th>
                <th scope="col" className="px-3 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan="6" className="px-3 py-10 text-center text-gray-500">
                    Loading audit logs…
                  </td>
                </tr>
              ) : filteredLogs.length ? (
                filteredLogs.map((log) => (
                  <tr key={log.audit_log_id} className="align-top hover:bg-gray-50/70">
                    <td className="whitespace-nowrap px-3 py-3 text-xs text-gray-500">
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-3 py-3 font-medium text-gray-800">{formatActor(log)}</td>
                    <td className="px-3 py-3">
                      <span className="inline-block rounded bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-gray-700">
                      {log.entity_type}{log.entity_id ? ` (#${log.entity_id})` : ""}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-gray-500">
                      {log.ip_address || "—"}
                    </td>
                    <td className="px-3 py-3">
                      <AuditDetails log={log} />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="px-3 py-10 text-center text-gray-500">
                    {search ? "No audit logs match your search." : "No audit logs are available yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default AuditLogs;
