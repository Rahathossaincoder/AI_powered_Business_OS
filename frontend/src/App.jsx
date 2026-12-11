import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./layouts/DashboardLayout";
import AIAnalyst from "./pages/analytics/AIAnalyst";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import Products from "./pages/catalog/Products";
import Inventory from "./pages/inventory/Inventory";
import AuditLogs from "./pages/audit/AuditLogs";
import Dashboard from "./pages/dashboard/Dashboard";
import Customers from "./pages/customers/Customers";
import Orders from "./pages/orders/Orders";
import Invoices from "./pages/billing/Invoices";

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<DashboardLayout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/ai-analyst" element={<AIAnalyst />} />
              <Route path="/catalog" element={<Products />} />
              <Route path="/inventory" element={<Inventory />} />
              <Route path="/audit-logs" element={<AuditLogs />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/billing" element={<Invoices />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
/* 

BrowserRouter: Enables routing in your React application. It watches the browser URL
and handles navigation without reloading the entire page.



Routes: Acts as a container for all your route definitions. 
It checks the current URL and finds the matching route.



Route: Defines which React component should render for a particular URL.
*/