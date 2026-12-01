import Sidebar from "../components/Sidebar";
import { Outlet } from "react-router-dom";

function DashboardLayout() {
  return (
    <>
      <Sidebar />
      <main className="md:ml-64 min-w-0 p-4 sm:p-6 md:p-8">
        <Outlet />
      </main>
    </>
  );
}

export default DashboardLayout;
