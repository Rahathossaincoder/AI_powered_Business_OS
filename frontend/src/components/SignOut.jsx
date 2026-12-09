import { useAuth } from "../context/useAuth";

export default function SignOut() {
  const { user, logout } = useAuth();
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");

  return (
    <div className="space-y-2">
      <div className="truncate px-3 text-xs text-gray-500">{name || user?.email}</div>
      <button
        type="button"
        onClick={logout}
        className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900"
      >
        Sign out
      </button>
    </div>
  );
}
