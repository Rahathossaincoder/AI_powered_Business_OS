import { useEffect, useState } from "react";
import { getBranches, getOrganizations } from "../../services/coreService";

function getErrorMessage(error) {
  const data = error.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  return "Unable to load your workspace overview. Please try again.";
}

function getRecords(data) {
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.results) ? data.results : [];
}

function formatLocation(record) {
  const location = [record.city, record.state, record.country].filter(Boolean).join(", ");
  return location || record.address_line1 || "Location not provided";
}

function Dashboard() {
  const [organizations, setOrganizations] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    Promise.all([getOrganizations(), getBranches()])
      .then(([organizationResponse, branchResponse]) => {
        if (!active) return;
        setOrganizations(getRecords(organizationResponse.data));
        setBranches(getRecords(branchResponse.data));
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

  const activeBranches = branches.filter((branch) => branch.is_active);
  const primaryBranches = branches.filter((branch) => branch.is_main_branch);

  const refreshOverview = () => {
    setError("");
    setLoading(true);
    setRefreshKey((key) => key + 1);
  };

  const summaryCards = [
    { label: "Organizations", value: organizations.length, tone: "text-gray-900" },
    { label: "Branches", value: branches.length, tone: "text-gray-900" },
    { label: "Active branches", value: activeBranches.length, tone: "text-emerald-700" },
    { label: "Main branches", value: primaryBranches.length, tone: "text-indigo-700" },
  ];

  return (
    <section className="space-y-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Overview</h1>
          <p className="mt-1 text-sm text-gray-500">
            Organization and branch information from your workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={refreshOverview}
          disabled={loading}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
          <span>{error}</span>
          <button type="button" onClick={refreshOverview} className="font-semibold underline">
            Try again
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <div key={card.label} className="space-y-2 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-gray-500">{card.label}</p>
            <p className={`text-2xl font-bold ${card.tone}`}>
              {loading ? "—" : card.value}
            </p>
          </div>
        ))}
      </div>

      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Organizations</h2>
          <p className="mt-1 text-sm text-gray-500">Workspace details and registered branches.</p>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-gray-500">Loading workspace overview…</p>
        ) : organizations.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">
            No organizations are linked to your account.
          </p>
        ) : (
          <div className="space-y-4">
            {organizations.map((organization) => {
              const organizationBranches = branches.filter(
                (branch) => branch.organization === organization.organization_id
              );

              return (
                <article
                  key={organization.organization_id}
                  className="rounded-xl border border-gray-200 p-4 sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-gray-900">
                        {organization.name}
                      </h3>
                      <p className="mt-1 text-sm text-gray-500">
                        {organization.business_type || "Business type not set"}
                      </p>
                    </div>
                    <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${
                      organization.is_active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-gray-100 text-gray-600"
                    }`}>
                      {organization.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>

                  <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs font-medium text-gray-500">Location</dt>
                      <dd className="mt-1 text-gray-800">{formatLocation(organization)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-gray-500">Currency</dt>
                      <dd className="mt-1 text-gray-800">{organization.currency || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-gray-500">Time zone</dt>
                      <dd className="mt-1 text-gray-800">{organization.timezone || "—"}</dd>
                    </div>
                  </dl>

                  <div className="mt-5 border-t border-gray-100 pt-4">
                    <h4 className="mb-3 text-sm font-semibold text-gray-800">
                      Branches ({organizationBranches.length})
                    </h4>
                    {organizationBranches.length ? (
                      <ul className="divide-y divide-gray-100">
                        {organizationBranches.map((branch) => (
                          <li
                            key={branch.branch_id}
                            className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                          >
                            <div>
                              <p className="font-medium text-gray-900">
                                {branch.name}
                                {branch.is_main_branch && (
                                  <span className="ml-2 text-xs font-medium text-indigo-600">Main</span>
                                )}
                              </p>
                              <p className="mt-0.5 text-xs text-gray-500">
                                {branch.code} · {formatLocation(branch)}
                              </p>
                            </div>
                            <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${
                              branch.is_active
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-gray-100 text-gray-600"
                            }`}>
                              {branch.is_active ? "Active" : "Inactive"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-gray-500">No branches have been added.</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

    </section>
  );
}

export default Dashboard;
