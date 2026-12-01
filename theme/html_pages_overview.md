# HTML Pages Overview — Wavespace Business OS

12 HTML files found in the project. The app is a multi-page **Business OS / Wavespace** SaaS dashboard.

---

## 🔐 Auth Pages (No Sidebar)

### 1. `login.html`
> **Sign In — Wavespace**

| Feature | Details |
|---|---|
| Sign-in form | Email + password fields |
| Navigation | Link to signup & reset password |
| Branding | Wavespace logo/brand header |

---

### 2. `signup.html`
> **Create Account — Wavespace**

| Feature | Details |
|---|---|
| Registration form | Create a new Wavespace account |
| Navigation | Link back to login |

---

### 3. `reset-password.html`
> **Reset Password — Wavespace**

| Feature | Details |
|---|---|
| Password reset form | Enter email/new password to reset credentials |
| Navigation | Link back to login |

---

## 📊 App Pages (With Sidebar Navigation)

All app pages share a **collapsible sidebar** with navigation links and a **mobile backdrop overlay** for responsive behavior.

---

### 4. `dashboard.html`
> **Overview Dashboard — Business OS / Wavespace**

| Feature | Details |
|---|---|
| KPI stat cards | Key business metrics at a glance |
| Revenue & Fanout Trends chart | Visual revenue trend visualization |
| System Activity panel | Real-time or recent system events |
| Recent Customer Orders table | Mini orders summary table |
| Mobile-responsive sidebar | Toggle-able on small screens |

---

### 5. `orders.html`
> **Orders & POS Terminal — Business OS / Wavespace**

| Feature | Details |
|---|---|
| Orders table | Full listing of all orders |
| POS Checkout modal | `#pos-modal` — New Point-of-Sale transaction form |
| Receipt modal | `#receipt-modal` — Printable receipt view (customer name, payment method, amount) |
| Mobile sidebar toggle | Responsive sidebar |

---

### 6. `customers.html`
> **Customers CRM — Business OS / Wavespace**

| Feature | Details |
|---|---|
| CRM data table | Full customer listing |
| Add New Customer modal | `#add-cust-modal` — Form to add a customer record |
| Search/filter | Filter the customer table |
| Mobile sidebar toggle | Responsive sidebar |

---

### 7. `products.html`
> **Products Catalog — Business OS / Wavespace**

| Feature | Details |
|---|---|
| Products table | 429 SKUs listing with SKU, name, category, cost, price |
| SKU search | `#prod-search` — Live search by SKU or product name |
| Category filter | `#cat-filter` — Dropdown to filter by category |
| Add New Product modal | `#add-prod-modal` — Form fields: name, SKU, category, cost, price |
| Mobile sidebar toggle | Responsive sidebar |

---

### 8. `inventory.html`
> **Inventory Ledger — Business OS / Wavespace**

| Feature | Details |
|---|---|
| Inventory & Warehouses table | Stock ledger across locations |
| Add New Inventory Record modal | `#add-inv-modal` — Form to add stock record |
| Inventory Transaction/Adjustment modal | `#adjustment-modal` — Record stock in/out transactions |
| Mobile sidebar toggle | Responsive sidebar |

---

### 9. `audit-logs.html`
> **System Audit Log — Business OS / Wavespace**

| Feature | Details |
|---|---|
| Immutable audit log table | Tracks all user actions, entity mutations, and IP telemetry |
| Audit State JSON Diff modal | `#diff-modal` — Shows before/after JSON diff of audit entries |
| Mobile sidebar toggle | Responsive sidebar |

---

### 10. `billing.html`
> **Billing & Subscriptions — Business OS / Wavespace**

| Feature | Details |
|---|---|
| Current plan card | Shows active plan (e.g., "Wavespace Pro Business") |
| Payment method section | Saved card details with Edit action |
| Add backup payment method | Button to add a second payment method |
| Billing History & Invoices table | Past invoices list |
| Upgrade modal | `#upgrade-modal` — Upgrade organization tier form |
| Mobile sidebar toggle | Responsive sidebar |

---

### 11. `settings.html`
> **Employees, Roles & Org Settings — Business OS / Wavespace**

| Feature | Details |
|---|---|
| **Tab: Employees Roster** | `#panel-ROSTER` — Employee table with name, title, branch, role |
| **Tab: Roles & Permission Matrix** | `#panel-ROLES` — Role/permission matrix table; `#roles-matrix-table` |
| **Tab: Branch Locations** | `#panel-BRANCHES` — Branch listing table |
| Add New Employee modal | `#add-emp-modal` — Fields: first name, last name, title, branch, role |
| Add New Branch Location modal | `#add-branch-modal` — Fields: code, name, city, country, is-main flag |
| Create New Role modal | `#create-role-modal` — Fields: role name, description |
| Mobile sidebar toggle | Responsive sidebar |

---

### 12. `ai-analyst.html`
> **Answer Engine Insights — Business OS / Wavespace**

| Feature | Details |
|---|---|
| AI Answer Engine interface | Query-driven business insight panel |
| Insights display | "Answer Engine Insights" heading — AI-generated analysis |
| Mobile sidebar toggle | Responsive sidebar |

---

## 📋 Summary Table

| File | Page Title | Type | Key Features |
|---|---|---|---|
| `login.html` | Sign In | Auth | Login form |
| `signup.html` | Create Account | Auth | Registration form |
| `reset-password.html` | Reset Password | Auth | Password reset form |
| `dashboard.html` | Overview Dashboard | App | KPIs, charts, orders table |
| `orders.html` | Orders & POS Terminal | App | Orders table, POS modal, receipt modal |
| `customers.html` | Customers CRM | App | CRM table, add customer modal |
| `products.html` | Products Catalog | App | SKU table, search/filter, add product modal |
| `inventory.html` | Inventory Ledger | App | Stock table, add/adjust inventory modals |
| `audit-logs.html` | System Audit Log | App | Audit table, JSON diff modal |
| `billing.html` | Billing & Subscriptions | App | Plan info, invoices table, upgrade modal |
| `settings.html` | Employees, Roles & Org | App | 3-tab panel: roster, roles matrix, branches |
| `ai-analyst.html` | Answer Engine Insights | App | AI-powered business insights |
