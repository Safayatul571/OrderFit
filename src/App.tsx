import ProfilePage from "./Profile";
import AccountSettings from "./AccountSettings";
import DataControl from "./DataControl";
import PasswordSecurity from "./PasswordSecurity";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Bell,
  Search,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  CircleHelp,
  ClipboardList,
  Factory,
  FileBarChart,
  Gauge,
  LayoutDashboard,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
  X,
  Wrench,
} from "lucide-react";
import Production from "./Production";
import Planning from "./Planning";
import InventoryTransactions from "./InventoryTransactions";
import Suppliers from "./Suppliers";
import Buyers from "./Buyers";
import Workers from "./Workers";
import Machines from "./Machines";
import PurchaseOrders from "./PurchaseOrders";
import Reports from "./Reports";
import SettingsPage from "./Settings";
import "./App.css";

type PageKey =
  | "Dashboard"
  | "Orders"
  | "Production"
  | "Buyers"
  | "Workers"
  | "Machines"
  | "Suppliers"
  | "Purchase Orders"
  | "Inventory"
  | "Planning"
  | "Reports"
  | "Settings"
  | "Profile"
  | "AccountSettings"
  | "DataControl"
  | "PasswordSecurity";

type OrderStatus = "On Track" | "At Risk" | "Completed";
type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type ProductionEntry = {
  id: string;
  order_id: string;
  stage: string;
  completed_quantity: number;
  production_date: string;
  notes: string;
  created_at: string;
};

type Order = {
  id: string;
  buyer: string;
  product: string;
  quantity: string;
  due: string;
  progress: number;
  status: OrderStatus;
};

const navGroups = [
  {
    label: "WORKSPACE",
    items: [
      { name: "Dashboard" as PageKey, icon: LayoutDashboard },
      { name: "Orders" as PageKey, icon: ClipboardList },
      { name: "Production" as PageKey, icon: Factory },
      { name: "Planning" as PageKey, icon: CalendarDays },
    ],
  },
  {
    label: "RESOURCES",
    items: [
      { name: "Buyers" as PageKey, icon: Users },
      { name: "Workers" as PageKey, icon: ShieldCheck },
      { name: "Machines" as PageKey, icon: Wrench },
      { name: "Suppliers" as PageKey, icon: Users },
      { name: "Purchase Orders" as PageKey, icon: ClipboardList },
      { name: "Inventory" as PageKey, icon: Truck },
    ],
  },
  {
    label: "INSIGHTS",
    items: [
      { name: "Reports" as PageKey, icon: FileBarChart },
      { name: "Settings" as PageKey, icon: Settings },
    ],
  },
];

function App() {
  const [page, setPage] = useState<PageKey>("Dashboard");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
  const savedTheme = localStorage.getItem("orderfit-theme");
  return savedTheme === "dark" ? "dark" : "light";
});

  // Apply and persist the selected application theme.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("orderfit-theme", theme);
  }, [theme]);
  const [orders, setOrders] = useState<Order[]>([]);

  const [productionEntries, setProductionEntries] =
  useState<ProductionEntry[]>([]);

const [productionLoading, setProductionLoading] =
  useState(false);

const [productionError, setProductionError] =
  useState("");

  const [databaseLoading, setDatabaseLoading] = useState(true);
  const [databaseError, setDatabaseError] = useState("");

  const [query, setQuery] = useState("");
  const [trendDays, setTrendDays] = useState<7 | 14 | 30>(7);
  const [filter, setFilter] = useState("All orders");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
const [authName, setAuthName] = useState("");
const [authEmail, setAuthEmail] = useState("");
const [authPassword, setAuthPassword] = useState("");
const [authSubmitting, setAuthSubmitting] = useState(false);
  
  // Restore the saved authentication session on app startup.
useEffect(() => {
  let cancelled = false;

  const restoreSession = async () => {
    try {
      setAuthError("");

      const user = await invoke<AuthUser | null>("get_current_user");

      if (!cancelled) {
        setCurrentUser(user);
      }
    } catch (error) {
      console.error("Session restoration failed:", error);

      if (!cancelled) {
        setAuthError(String(error));
        setCurrentUser(null);
      }
    } finally {
      if (!cancelled) {
        setAuthLoading(false);
      }
    }
  };

  void restoreSession();

  return () => {
    cancelled = true;
  };
}, []);

// Handle login and registration.
const handleAuthSubmit = async () => {
  try {
    setAuthSubmitting(true);
    setAuthError("");

    if (authMode === "register") {
      if (authName.trim().length < 2) {
        setAuthError("Name must contain at least 2 characters.");
        return;
      }

      if (authPassword.length < 8) {
        setAuthError("Password must contain at least 8 characters.");
        return;
      }

      await invoke<AuthUser>("register_user", {
        name: authName.trim(),
        email: authEmail.trim(),
        password: authPassword,
      });
    }

    const user = await invoke<AuthUser>("login_user", {
      email: authEmail.trim(),
      password: authPassword,
    });

    setCurrentUser(user);
    setAuthPassword("");
  } catch (error) {
    setAuthError(String(error));
  } finally {
    setAuthSubmitting(false);
  }
};
// Sign out and clear the persistent session.
const handleLogout = async () => {
  try {
    await invoke("logout_user");

    setCurrentUser(null);
    setProfileMenuOpen(false);
    setAuthMode("login");
    setAuthPassword("");
    setAuthError("");
  } catch (error) {
    console.error("Logout failed:", error);
    window.alert(`Logout failed: ${String(error)}`);
  }
};
  useEffect(() => {
  if (!profileMenuOpen) return;

  const handlePointerDown = (event: PointerEvent) => {
    const target = event.target;

    if (
      target instanceof Element &&
      !target.closest(".profile-menu-container")
    ) {
      setProfileMenuOpen(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      setProfileMenuOpen(false);
    }
  };

  document.addEventListener("pointerdown", handlePointerDown);
  document.addEventListener("keydown", handleKeyDown);

  return () => {
    document.removeEventListener("pointerdown", handlePointerDown);
    document.removeEventListener("keydown", handleKeyDown);
  };
}, [profileMenuOpen]);

  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<Order | null>(null);

  const [formBuyer, setFormBuyer] = useState("");
  const [formProduct, setFormProduct] = useState("");
  const [formQuantity, setFormQuantity] = useState("");
  const [formDue, setFormDue] = useState("");
  const [formProgress, setFormProgress] = useState("0");
  const [formStatus, setFormStatus] = useState<OrderStatus>("On Track");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Load orders from SQLite.
  const loadOrders = async () => {
    try {
      setDatabaseLoading(true);
      setDatabaseError("");

      const result = await invoke<Order[]>("list_orders");
      setOrders(result);
    } catch (error) {
      console.error("Failed to load orders:", error);
      setDatabaseError(String(error));
    } finally {
      setDatabaseLoading(false);
    }
  };

  // Load production records from SQLite.
const loadProductionEntries = async () => {
  try {
    setProductionLoading(true);
    setProductionError("");

    const result = await invoke<ProductionEntry[]>(
      "list_production_entries"
    );

    setProductionEntries(result);
  } catch (error) {
    console.error("Failed to load production entries:", error);
    setProductionError(String(error));
  } finally {
    setProductionLoading(false);
  }
};

  useEffect(() => {
  if (currentUser) {
    void loadOrders();
  }
}, [currentUser]);

  useEffect(() => {
  if (currentUser && page === "Dashboard") {
    void loadProductionEntries();
  }
}, [page, currentUser]);

  useEffect(() => {
    if (!currentUser) return;

    const handleDataReset = () => {
      void loadOrders();
      if (page === "Dashboard") {
        void loadProductionEntries();
      }
    };

    window.addEventListener("orderfit:data-reset", handleDataReset);
    return () => window.removeEventListener("orderfit:data-reset", handleDataReset);
  }, [currentUser, page]);
  // Search and filter.
  const filteredOrders = useMemo(
    () =>
      orders.filter((order) => {
        const matchesQuery =
          `${order.id} ${order.buyer} ${order.product}`
            .toLowerCase()
            .includes(query.toLowerCase());

        const matchesFilter =
          filter === "All orders" || order.status === filter;

        return matchesQuery && matchesFilter;
      }),
    [orders, query, filter]
  );

  // Reset form.
  const resetForm = () => {
    setFormBuyer("");
    setFormProduct("");
    setFormQuantity("");
    setFormDue("");
    setFormProgress("0");
    setFormStatus("On Track");
    setEditingOrder(null);
  };

  // Open create modal.
  const openCreateModal = () => {
    resetForm();
    setDatabaseError("");
    setShowOrderModal(true);
  };

  // Open edit modal.
  const openEditModal = (order: Order) => {
    setEditingOrder(order);

    setFormBuyer(order.buyer);
    setFormProduct(order.product);
    setFormQuantity(
      order.quantity.replace(/\s*pcs$/i, "").trim()
    );
    setFormDue(
  /^\d{4}-\d{2}-\d{2}$/.test(order.due) ? order.due : ""
);
    setFormProgress(String(order.progress));
    setFormStatus(order.status);

    setDatabaseError("");
    setShowOrderModal(true);
  };

  // Close order modal.
  const closeOrderModal = () => {
    if (saving) return;

    setShowOrderModal(false);
    resetForm();
  };

  // Create or update order.
  const handleOrderSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    const buyer = formBuyer.trim();
    const product = formProduct.trim();
    const quantityValue = Number(formQuantity);
    const progressValue = Number(formProgress);

    if (!buyer || !product || !formQuantity.trim()) {
      setDatabaseError(
        "Buyer, product and quantity are required."
      );
      return;
    }

    if (
      !Number.isInteger(quantityValue) ||
      quantityValue <= 0
    ) {
      setDatabaseError("Quantity must be a positive whole number.");
      return;
    }

    if (
      !Number.isInteger(progressValue) ||
      progressValue < 0 ||
      progressValue > 100
    ) {
      setDatabaseError("Progress must be between 0 and 100.");
      return;
    }

    try {
      setSaving(true);
      setDatabaseError("");

      if (editingOrder) {
        // Update existing order in SQLite.
        await invoke("update_order", {
          id: editingOrder.id,
          buyer,
          product,
          quantity: `${quantityValue} pcs`,
          due: formDue.trim() || "To be scheduled",
          progress: progressValue,
          status: formStatus,
        });

        await loadOrders();
      } else {
        // Create new order in SQLite.
        const newOrder = await invoke<Order>("create_order", {
          buyer,
          product,
          quantity: `${quantityValue} pcs`,
          due: formDue.trim() || "To be scheduled",
        });

        setOrders((current) => [newOrder, ...current]);
      }

      setShowOrderModal(false);
      resetForm();
      setPage("Orders");
    } catch (error) {
      console.error("Failed to save order:", error);
      setDatabaseError(String(error));
    } finally {
      setSaving(false);
    }
  };

  // Delete order from SQLite.
  const handleDeleteOrder = async () => {
    if (!deletingOrder) return;

    try {
      setDeleting(true);
      setDatabaseError("");

      await invoke("delete_order", {
        id: deletingOrder.id,
      });

      setOrders((current) =>
        current.filter((order) => order.id !== deletingOrder.id)
      );

      setDeletingOrder(null);
    } catch (error) {
      console.error("Failed to delete order:", error);
      setDatabaseError(String(error));
    } finally {
      setDeleting(false);
    }
  };



  

const dashboardStats = useMemo(() => {
  const totalOrders = orders.length;

  const onTrackCount = orders.filter(
    (order) => order.status === "On Track"
  ).length;

  const atRiskCount = orders.filter(
    (order) => order.status === "At Risk"
  ).length;

  const completedCount = orders.filter(
    (order) => order.status === "Completed"
  ).length;

  const activeOrders = totalOrders - completedCount;

  const averageProgress =
    totalOrders === 0
      ? 0
      : Math.round(
          orders.reduce(
            (total, order) => total + order.progress,
            0
          ) / totalOrders
        );

  const onTrackPercentage =
    totalOrders === 0
      ? 0
      : (onTrackCount / totalOrders) * 100;

  const atRiskPercentage =
    totalOrders === 0
      ? 0
      : (atRiskCount / totalOrders) * 100;

  const completedPercentage =
    totalOrders === 0
      ? 0
      : (completedCount / totalOrders) * 100;

  return {
    totalOrders,
    onTrackCount,
    atRiskCount,
    completedCount,
    activeOrders,
    averageProgress,
    onTrackPercentage,
    atRiskPercentage,
    completedPercentage,
  };
}, [orders]);

const atRiskCount = dashboardStats.atRiskCount;
const productionStageData = useMemo(() => {
  const stages = ["Cutting", "Sewing", "Finishing", "QC"];

  return stages.map((stage) => ({
    stage,
    completed: productionEntries
      .filter((entry) => entry.stage === stage)
      .reduce(
        (total, entry) => total + entry.completed_quantity,
        0
      ),
  }));
}, [productionEntries]);

const dailyProductionTrend = useMemo(() => {
  const today = new Date();
  const dailyTotals = new Map<string, number>();
  const dateKeys: string[] = [];

  for (let offset = trendDays - 1; offset >= 0; offset--) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const dateKey = `${year}-${month}-${day}`;

    dateKeys.push(dateKey);
    dailyTotals.set(dateKey, 0);
  }

  productionEntries.forEach((entry) => {
    const dateKey = entry.production_date.slice(0, 10);

    if (dailyTotals.has(dateKey)) {
      dailyTotals.set(
        dateKey,
        (dailyTotals.get(dateKey) ?? 0) + entry.completed_quantity
      );
    }
  });

  return dateKeys.map((dateKey) => ({
    date: dateKey.slice(5).replace("-", "/"),
    quantity: dailyTotals.get(dateKey) ?? 0,
  }));
}, [productionEntries, trendDays]);
const upcomingDeadlines = useMemo(() => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return orders
    .filter((order) => {
      if (order.status === "Completed") return false;

      const match = order.due.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) return false;

      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);

      const dueDate = new Date(year, month - 1, day);

      if (
        dueDate.getFullYear() !== year ||
        dueDate.getMonth() !== month - 1 ||
        dueDate.getDate() !== day
      ) {
        return false;
      }

      const daysRemaining = Math.round(
        (dueDate.getTime() - today.getTime()) / 86400000
      );

      return daysRemaining <= 7;
    })
    .map((order) => {
      const match = order.due.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)!;

      const dueDate = new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      );

      const daysRemaining = Math.round(
        (dueDate.getTime() - today.getTime()) / 86400000
      );

      return { ...order, daysRemaining, dueDate };
    })
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
    .slice(0, 6);
}, [orders]);



// Authentication loading screen
if (authLoading) {
  return (
    <div className="app-shell">
      <div className="loading-screen">
        <LoaderCircle size={28} />
        <p>Restoring your session...</p>
      </div>
    </div>
  );
}


// Login required
if (!currentUser) {
  return (
    <div className="app-shell">
      <div className="auth-screen">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="brand-mark">
              <Factory size={24} strokeWidth={2.3} />
            </div>
            <div>
              <h1>OrderFit</h1>
              <p>MANUFACTURING OS</p>
            </div>
          </div>

          <div className="auth-heading">
            <h2>
              {authMode === "login"
                ? "Welcome back"
                : "Create your account"}
            </h2>
            <p>
              {authMode === "login"
                ? "Sign in to continue to your workspace."
                : "Set up your account to get started with OrderFit."}
            </p>
          </div>

          <form
            className="auth-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleAuthSubmit();
            }}
          >
            {authMode === "register" && (
              <div className="auth-field">
                <label htmlFor="auth-name">Full name</label>
                <input
                  id="auth-name"
                  type="text"
                  value={authName}
                  onChange={(event) => setAuthName(event.target.value)}
                  placeholder="Enter your full name"
                  autoComplete="name"
                  required
                  minLength={2}
                />
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="auth-email">Email address</label>
              <input
                id="auth-email"
                type="email"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                placeholder="Enter your password"
                autoComplete={
                  authMode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={8}
              />
            </div>

            {authError && (
              <div className="auth-error">
                <AlertTriangle size={16} />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              className="auth-submit"
              disabled={authSubmitting}
            >
              {authSubmitting
                ? "Please wait..."
                : authMode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>

          <div className="auth-switch">
            {authMode === "login" ? (
              <>
                Don't have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setAuthError("");
                  }}
                >
                  Create account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}



  return (
    <div className="app-shell">
      {sidebarOpen && (
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">
              <Factory size={21} strokeWidth={2.3} />
            </div>

            <div>
              <div className="brand-name">OrderFit</div>
            </div>

            <button
              className="icon-button sidebar-collapse"
              aria-label="Collapse sidebar"
              onClick={() => setSidebarOpen(false)}
            >
              <ChevronLeft size={17} />
            </button>
          </div>

          <nav className="side-nav">
            {navGroups.map((group) => (
              <div className="nav-group" key={group.label}>
                <div className="nav-label">{group.label}</div>

                {group.items.map(({ name, icon: Icon }) => (
                  <button
                    key={name}
                    onClick={() => setPage(name)}
                    className={`nav-item ${
                      page === name ? "active" : ""
                    }`}
                  >
                    <Icon size={18} />
                    <span>{name}</span>

                    {name === "Orders" && (
                      <span className="nav-count">
                        {orders.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="help-card">
              <div className="help-icon">
                <CircleHelp size={17} />
              </div>

              <div>
                <strong>Need a hand?</strong>
                <span>Explore the workspace guide</span>
              </div>

              <ArrowRight size={15} />
            </div>

            <div className="profile-menu-container">
  <button
    className="profile-row"
    type="button"
    aria-expanded={profileMenuOpen}
    onClick={() => setProfileMenuOpen((open) => !open)}
  >
    <div className="profile-avatar">
  {currentUser.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("")}
</div>

<div className="profile-copy">
  <strong>{currentUser.name}</strong>
  <span>{currentUser.role}</span>
</div>

    <MoreHorizontal size={18} className="muted-icon" />
  </button>

  {profileMenuOpen && (
    <div className="profile-dropdown">
      <div className="profile-dropdown-heading">
  <strong>{currentUser.name}</strong>
  <span>{currentUser.email}</span>
  <span>{currentUser.role}</span>
</div>

      <div className="profile-dropdown-section">
        <span className="profile-dropdown-label">PROFILE</span>
        <button
  type="button"
  onClick={() => {
    setPage("Profile");
    setProfileMenuOpen(false);
  }}
>
  <Users size={16} />
  My Profile
</button>
      </div>

      <div className="profile-dropdown-section">
        <span className="profile-dropdown-label">ACCOUNT</span>
        <button type="button" onClick={() => {
          setPage("AccountSettings");
          setProfileMenuOpen(false);
        }}>
          <Settings size={16} />
          Account Settings
        </button>
        <button type="button" onClick={() => {
          setPage("DataControl");
          setProfileMenuOpen(false);
        }}>
          <Boxes size={16} />
          Data Control
        </button>
        <button type="button" onClick={() => {
          setPage("PasswordSecurity");
          setProfileMenuOpen(false);
        }}>
          <ShieldCheck size={16} />
          Password & Security
        </button>
      </div>

      <div className="profile-dropdown-section">
        <span className="profile-dropdown-label">OTHERS</span>
        <button type="button" onClick={() => setProfileMenuOpen(false)}>
          <CircleHelp size={16} />
          Help & Support
        </button>
        <button type="button" onClick={() => setProfileMenuOpen(false)}>
          <Factory size={16} />
          About OrderFit
        </button>
      </div>

      <div className="profile-dropdown-section">
        <button
          type="button"
          className="profile-logout"
          onClick={() => void handleLogout()}
        >
          <X size={16} />
          Logout
        </button>
      </div>
    </div>
  )}
</div>
          </div>
        </aside>
      )}

      <main className="main-area">


        <div className="content">
          {databaseError && (
            <div
              className="panel"
              style={{ padding: "14px", marginBottom: "16px" }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <AlertTriangle size={18} />
                <strong>Database error</strong>
              </div>

              <p style={{ overflowWrap: "anywhere" }}>
                {databaseError}
              </p>

              <button
                className="button button-secondary"
                onClick={() => void loadOrders()}
                disabled={databaseLoading}
              >
                Retry connection
              </button>
            </div>
          )}

          {page === "Dashboard" ? (
  <>
    <div className="dashboard-header">
  <div className="dashboard-date">
    <CalendarDays size={16} />
    <span>
      {new Date().toLocaleDateString("en-US", {
        weekday: "short",
        month: "long",
        day: "numeric",
        year: "numeric",
      })}
    </span>
  </div>

  <div className="dashboard-search">
    <Search size={17} />
    <input
      type="search"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      placeholder="Search orders, buyers, products..."
      aria-label="Search orders"
    />
    <kbd>Search</kbd>
  </div>

  <button
    type="button"
    className="dashboard-notification"
    onClick={() => {
      setFilter("At Risk");
      setPage("Orders");
    }}
    aria-label={`Open ${atRiskCount} at-risk orders`}
    title="View at-risk orders"
  >
    <Bell size={19} />
    {atRiskCount > 0 && (
      <span className="dashboard-notification-count">
        {atRiskCount > 99 ? "99+" : atRiskCount}
      </span>
    )}
  </button>
</div>

<div className="dashboard-title-row">
  <div>
    <span className="dashboard-eyebrow">FACTORY OVERVIEW</span>
    <h1>Dashboard</h1>
    <p>Your factory performance at a glance.</p>
  </div>
</div>

    <div className="metric-grid dashboard-metrics">
                
<MetricCard
  label="Total Orders"
  value={String(dashboardStats.totalOrders)}
  change="Live database"
  positive
  detail="All saved orders"
  icon={<ClipboardList size={18} />}
  tone="violet"
/>

<MetricCard
  label="Active Orders"
  value={String(dashboardStats.activeOrders)}
  change="Currently in progress"
  positive
  detail="Not yet completed"
  icon={<Gauge size={18} />}
  tone="blue"
/>

<MetricCard
  label="Completed Orders"
  value={String(dashboardStats.completedCount)}
  change="Successfully completed"
  positive
  detail="Completed orders"
  icon={<Truck size={18} />}
  tone="green"
/>

<MetricCard
  label="At Risk Orders"
  value={String(dashboardStats.atRiskCount)}
  change="Require attention"
  positive={false}
  detail="Orders needing review"
  icon={<AlertTriangle size={18} />}
  tone="orange"
/>

              </div>

              <div className="dashboard-grid dashboard-trend-grid">
<section className="panel dashboard-trend-panel">
  <div className="panel-heading">
    <div>
      <h2>Daily Production Trend</h2>
      <p>Completed production output over the selected period</p>
    </div>
    <div className="trend-period-selector">
      {[7, 14, 30].map((days) => (
        <button
          key={days}
          type="button"
          className={trendDays === days ? "active" : ""}
          onClick={() => setTrendDays(days as 7 | 14 | 30)}
        >
          {days}D
        </button>
      ))}
    </div>
  </div>

  <div className="dashboard-trend-chart">
    {productionLoading ? (
      <div className="dashboard-chart-message">Loading production data...</div>
    ) : productionError ? (
      <div className="dashboard-chart-message">Unable to load production data.</div>
    ) : productionEntries.length === 0 ? (
      <div className="dashboard-chart-message">No production records available yet.</div>
    ) : (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={dailyProductionTrend}
          margin={{ top: 12, right: 18, left: 0, bottom: 4 }}
        >
          <defs>
            <linearGradient id="productionTrendGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#705cdd" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#705cdd" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            minTickGap={18}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "var(--text-secondary)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip />
          <Area
            type="monotone"
            dataKey="quantity"
            name="Production"
            stroke="#705cdd"
            strokeWidth={3}
            fill="url(#productionTrendGradient)"
            activeDot={{ r: 6, strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    )}
  </div>
</section>
<section className="panel status-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Order status</h2>
                      <p>Current order distribution</p>
                    </div>

                    
                  </div>


                  <div className="donut-wrap">
                    <div
                      className="donut"
                      style={{
                        background:
                          dashboardStats.totalOrders === 0
                            ? "conic-gradient(#eceef4 0 100%)"
                            : `conic-gradient(
                                #705cdd 0% ${dashboardStats.onTrackPercentage}%,
                                #8eb5ed ${dashboardStats.onTrackPercentage}% ${
                                  dashboardStats.onTrackPercentage +
                                  dashboardStats.atRiskPercentage
                                }%,
                                #72c29a ${
                                  dashboardStats.onTrackPercentage +
                                  dashboardStats.atRiskPercentage
                                }% 100%
                              )`,
                      }}
                    >
                      <div className="donut-center">
                        <strong>{dashboardStats.totalOrders}</strong>
                        <span>Total orders</span>
                      </div>
                    </div>
                  </div>


                  <div className="status-legend">
                    <div>
                      <span>
                        <i className="status-dot dot-violet" />
                        On Track
                      </span>
                      <strong>
  {dashboardStats.onTrackCount} ({dashboardStats.onTrackPercentage.toFixed(1)}%)
</strong>
                    </div>

                    <div>
                      <span>
                        <i className="status-dot dot-blue" />
                        At Risk
                      </span>
                      <strong>
  {dashboardStats.atRiskCount} ({dashboardStats.atRiskPercentage.toFixed(1)}%)
</strong>
                    </div>

                    <div>
                      <span>
                        <i className="status-dot dot-green" />
                        Completed
                      </span>
                      <strong>
  {dashboardStats.completedCount} ({dashboardStats.completedPercentage.toFixed(1)}%)
</strong>
                    </div>
                  </div>
                </section>
</div>

<div className="dashboard-stage-row">
<section className="panel production-panel">
  <div className="panel-heading">
    <div>
      <h2>Production by Stage</h2>
<p>Recorded output across all production stages</p>
    </div>

    
  </div>

  {productionLoading ? (
    <div
      style={{
        minHeight: "240px",
        display: "grid",
        placeItems: "center",
        color: "var(--text-muted)",
      }}
    >
      Loading production data...
    </div>
  ) : productionError ? (
    <div
      style={{
        minHeight: "240px",
        display: "grid",
        placeItems: "center",
        color: "var(--text-muted)",
        textAlign: "center",
      }}
    >
      <div>
        <Gauge size={30} />
        <p>Unable to load production data.</p>
        <span>{productionError}</span>
      </div>
    </div>
  ) : (
        <div style={{ paddingTop: "12px" }}>
      {productionStageData.map((item) => {
        const maxOutput = Math.max(
          0,
          ...productionStageData.map((stage) => stage.completed)
        );

        const percentage =
          maxOutput > 0 ? (item.completed / maxOutput) * 100 : 0;

        return (
          <div
            key={item.stage}
            style={{
              marginBottom: "22px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                marginBottom: "9px",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <strong style={{ fontSize: "13px", color: "var(--text-primary)" }}>
                  {item.stage}
                </strong>
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#705cdd",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {item.completed.toLocaleString()} pcs completed
                </span>
              </div>
            </div>

            <div
              style={{
                width: "100%",
                height: "11px",
                borderRadius: "20px",
                background: "var(--border-color)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${percentage}%`,
                  height: "100%",
                  borderRadius: "20px",
                  background: "var(--primary)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>
        );
      })}

      <div
        style={{
          borderTop: "1px solid var(--border-color)",
          paddingTop: "14px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <div>
          <span style={{ display: "block", fontSize: "12px", color: "var(--text-muted)" }}>
            Total production records
          </span>
          <strong style={{ fontSize: "19px" }}>
            {productionEntries.length}
          </strong>
        </div>

        <div style={{ textAlign: "right" }}>
          <span style={{ display: "block", fontSize: "12px", color: "var(--text-muted)" }}>
            QC completed
          </span>
          <strong style={{ fontSize: "19px" }}>
            {productionStageData
              .find((item) => item.stage === "QC")
              ?.completed.toLocaleString() ?? 0} pcs
          </strong>
        </div>
      </div>
    </div>
  )}
</section>


                
</div>
<section className="panel upcoming-deadlines-panel">
  <div className="panel-heading">
    <div>
      <h2>Upcoming deadlines</h2>
      <p>Orders requiring delivery within the next 7 days</p>
    </div>

    <button
      className="text-button"
      onClick={() => setPage("Orders")}
    >
      View all orders <ArrowRight size={15} />
    </button>
  </div>

  {databaseLoading ? (
    <p className="deadline-empty">Loading order deadlines...</p>
  ) : databaseError ? (
    <p className="deadline-empty">Unable to load order deadlines.</p>
  ) : upcomingDeadlines.length === 0 ? (
    <p className="deadline-empty">
      No upcoming or overdue deadlines found.
    </p>
  ) : (
    <div className="deadline-list">
      {upcomingDeadlines.map((order) => (
        <div className="deadline-item" key={order.id}>
          <div className="deadline-date">
            <span>
              {order.due.slice(8, 10)}
            </span>
            <small>
              {order.due.slice(5, 7)}/{order.due.slice(0, 4)}
            </small>
          </div>

          <div className="deadline-details">
            <strong>{order.buyer}</strong>
            <span>{order.id} Ã‚Â· {order.product}</span>
            <small>{order.quantity}</small>
          </div>

          <div
            className={`deadline-status ${
              order.daysRemaining < 0
                ? "overdue"
                : order.daysRemaining === 0
                  ? "due-today"
                  : "due-soon"
            }`}
          >
            {order.daysRemaining < 0
              ? `${Math.abs(order.daysRemaining)}d overdue`
              : order.daysRemaining === 0
                ? "Due today"
                : `${order.daysRemaining}d left`}
          </div>

          <button
            className="icon-button"
            aria-label="Edit order"
            onClick={() => openEditModal(order)}
          >
            <Pencil size={15} />
          </button>
        </div>
      ))}
    </div>
  )}
</section>
<div className="lower-grid">
                <section className="panel orders-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Recent orders</h2>
                      <p>Latest orders saved in your database</p>
                    </div>

                    <button
                      className="text-button"
                      onClick={() => setPage("Orders")}
                    >
                      View all orders <ArrowRight size={15} />
                    </button>
                  </div>

                  {databaseLoading ? (
                    <p style={{ padding: "20px" }}>
                      Loading orders...
                    </p>
                  ) : (
                    <OrderTable
                      orders={orders.slice(0, 4)}
                      compact
                      onEdit={openEditModal}
                      onDelete={setDeletingOrder}
                    />
                  )}
                </section>

                <section className="panel attention-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Needs attention</h2>
                      <p>Orders that may need your review</p>
                    </div>

                    <span className="attention-count">
                      {atRiskCount}
                    </span>
                  </div>

                  {orders
                    .filter((o) => o.status === "At Risk")
                    .map((order) => (
                      <div className="attention-item" key={order.id}>
                        <div className="attention-icon warning">
                          <AlertTriangle size={17} />
                        </div>

                        <div className="attention-copy">
                          <strong>Order delivery at risk</strong>
                          <span>
                            {order.buyer} Ã‚Â· {order.id}
                          </span>
                          <small>{order.due}</small>
                        </div>

                        <button
                          className="icon-button"
                          aria-label="Edit order"
                          onClick={() => openEditModal(order)}
                        >
                          <Pencil size={15} />
                        </button>
                      </div>
                    ))}

                  {atRiskCount === 0 && (
                    <p
                      style={{
                        padding: "16px",
                        color: "var(--text-muted)",
                      }}
                    >
                      No orders currently need attention.
                    </p>
                  )}

                  <button
                    className="attention-link"
                    onClick={() => setPage("Orders")}
                  >
                    Review all orders <ArrowRight size={14} />
                  </button>
                </section>
              </div>
            </>
            
                    ) : page === "Production" ? (
            <Production orders={orders} />
          ) : page === "Planning" ? (
            <Planning orders={orders} />
          ) : page === "Machines" ? (
            <Machines />
          ) : page === "Workers" ? (
            <Workers />
          ) : page === "Buyers" ? (
            <Buyers orders={orders} />
          ) : page === "Suppliers" ? (
            <Suppliers />
          ) : page === "Purchase Orders" ? (
            <PurchaseOrders />
          ) : page === "Reports" ? (
            <Reports />
          ) : page === "Inventory" ? (
            <InventoryTransactions />
          ) : page === "DataControl" ? (
  <DataControl />
) : page === "Profile" ? (
  <ProfilePage
  user={currentUser}
  onUserUpdated={setCurrentUser}
/>
) : page === "AccountSettings" ? (
  <AccountSettings />
) : page === "PasswordSecurity" ? (
  <PasswordSecurity />
) : page === "Settings" ? (
  <SettingsPage theme={theme} onThemeChange={setTheme} />
) : (
            <section className={`panel module-panel ${page === "Orders" ? "orders-page" : ""}`}>
              <div className="module-empty-icon">
                                {page === "Orders" ? (
                  <ClipboardList />
                ) : (
                  <Settings />
                )}
              </div>

              <h2>{page} workspace</h2>

              <p>
                {page === "Orders"
                  ? "Manage orders saved in your local SQLite database."
                  : "This module's database-backed workflows are planned for the next implementation milestone."}
              </p>

              {page === "Orders" ? (
                <>
                  <div className="module-toolbar">
                    <div className="filter-tabs">
                      {[
                        "All orders",
                        "On Track",
                        "At Risk",
                        "Completed",
                      ].map((f) => (
                        <button
                          key={f}
                          className={filter === f ? "selected" : ""}
                          onClick={() => setFilter(f)}
                        >
                          {f}
                        </button>
                      ))}
                    </div>

                    <div className="dashboard-search orders-search">
                        <Search size={17} />
                        <input
                          type="search"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder="Search orders, buyers, products..."
                          aria-label="Search orders"
                        />
                        <kbd>Search</kbd>
                      </div>

                    <button
                      className="button button-primary"
                      onClick={openCreateModal}
                    >
                      <Plus size={16} />
                      New order
                    </button>
                  </div>

                  {databaseLoading ? (
  <p style={{ padding: "20px", color: "var(--text-muted)" }}>
    Loading orders...
  </p>
) : databaseError ? (
  <p style={{ padding: "20px", color: "#dc2626" }}>
    Unable to load recent orders.
  </p>
) : orders.length === 0 ? (
  <div
    style={{
      padding: "28px 16px",
      textAlign: "center",
      color: "var(--text-muted)",
    }}
  >
    <ClipboardList size={28} />
    <p>No orders yet.</p>
    <span>Create your first order to see it here.</span>
  </div>
) : (
  <OrderTable
    orders={filteredOrders}
    compact
    onEdit={openEditModal}
    onDelete={setDeletingOrder}
  />
)}
                </>
              ) : (
                <button
                  className="button button-secondary"
                  onClick={() => setPage("Dashboard")}
                >
                  Back to dashboard
                </button>
              )}
            </section>
          )}

          <footer className="footer">
            <span>
              Â© 2026 OrderFit. Manufacturing operations, made clearer.
            </span>

            <span>
              <span className="footer-status" />
              {databaseError
                ? "Database connection issue"
                : "Local workspace"}
              <span className="footer-separator"> Â· </span>
              SQLite
            </span>
          </footer>
        </div>
      </main>

      {/* Create / Edit Order Modal */}
      {showOrderModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeOrderModal();
            }
          }}
        >
          <form
            className="create-modal"
            onSubmit={handleOrderSubmit}
          >
            <div className="modal-heading">
              <div>
                <span className="modal-kicker">
                  ORDER MANAGEMENT
                </span>

                <h2>
                  {editingOrder ? "Edit order" : "Create new order"}
                </h2>

                <p>
                  {editingOrder
                    ? `Update order ${editingOrder.id}.`
                    : "Save a new order to your local database."}
                </p>
              </div>

              <button
                type="button"
                className="icon-button"
                onClick={closeOrderModal}
                aria-label="Close"
                disabled={saving}
              >
                <X size={19} />
              </button>
            </div>

            {editingOrder && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "9px",
                  background: "var(--surface-secondary, #f5f3ff)",
                  marginBottom: "14px",
                  fontSize: "13px",
                }}
              >
                <strong>Order ID:</strong> {editingOrder.id}
              </div>
            )}

            <label>
              Buyer / company
              <input
                autoFocus
                value={formBuyer}
                onChange={(e) => setFormBuyer(e.target.value)}
                placeholder="e.g. Northstar Apparel"
                required
              />
            </label>

            <label>
              Product / style
              <input
                value={formProduct}
                onChange={(e) => setFormProduct(e.target.value)}
                placeholder="e.g. Cotton T-Shirt / Basic"
                required
              />
            </label>

            <label>
              Order quantity (pcs)
              <input
                type="number"
                min="1"
                step="1"
                value={formQuantity}
                onChange={(e) => setFormQuantity(e.target.value)}
                placeholder="e.g. 2400"
                required
              />
            </label>

            <label>
              Due date / delivery schedule
              <input
  type="date"
  value={formDue}
  onChange={(e) => setFormDue(e.target.value)}
/>
            </label>

            {editingOrder && (
              <>
                <label>
                  Production progress (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={formProgress}
                    onChange={(e) => setFormProgress(e.target.value)}
                    required
                  />
                </label>

                <label>
                  Order status
                  <select
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as OrderStatus)
                    }
                  >
                    <option value="On Track">On Track</option>
                    <option value="At Risk">At Risk</option>
                    <option value="Completed">Completed</option>
                  </select>
                </label>
              </>
            )}

            {databaseError && (
              <p
                style={{
                  color: "#dc2626",
                  fontSize: "13px",
                  overflowWrap: "anywhere",
                }}
              >
                {databaseError}
              </p>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={closeOrderModal}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="button button-primary"
                disabled={saving}
              >
                {saving ? (
                  <>
                    <LoaderCircle size={16} />
                    Saving...
                  </>
                ) : editingOrder ? (
                  <>
                    <CheckCircle2 size={16} />
                    Save changes
                  </>
                ) : (
                  <>
                    <Plus size={16} />
                    Create order
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingOrder && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deleting) {
              setDeletingOrder(null);
            }
          }}
        >
          <div className="create-modal">
            <div className="modal-heading">
              <div>
                <span className="modal-kicker">
                  ORDER MANAGEMENT
                </span>
                <h2>Delete order?</h2>
                <p>
                  This action will permanently remove this order
                  from your local database.
                </p>
              </div>

              <button
                className="icon-button"
                onClick={() => setDeletingOrder(null)}
                disabled={deleting}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>

            <div
              style={{
                padding: "14px",
                border: "1px solid var(--border-color, #e5e7eb)",
                borderRadius: "10px",
                marginBottom: "18px",
              }}
            >
              <strong>{deletingOrder.buyer}</strong>
              <p style={{ margin: "6px 0" }}>
                {deletingOrder.product}
              </p>
              <small>{deletingOrder.id}</small>
            </div>

            <div className="modal-actions">
              <button
                className="button button-secondary"
                onClick={() => setDeletingOrder(null)}
                disabled={deleting}
              >
                Cancel
              </button>

              <button
                className="button button-primary"
                style={{ background: "#dc2626" }}
                onClick={() => void handleDeleteOrder()}
                disabled={deleting}
              >
                {deleting ? (
                  <>
                    <LoaderCircle size={16} />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={16} />
                    Delete permanently
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  unit,
  change,
  positive,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  unit?: string;
  change: string;
  positive: boolean;
  detail: string;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <section className={`metric-card metric-card-${tone}`}>
      <div className="metric-top">
        <span>{label}</span>
        <div className={`metric-icon ${tone}`}>{icon}</div>
      </div>

      <div className="metric-value">
        {value}
        <small>{unit}</small>
      </div>

      <div className="metric-bottom">
        <span
          className={`metric-change ${
            positive ? "positive" : "negative"
          }`}
        >
          {positive ? (
            <ArrowUpRight size={14} />
          ) : (
            <ArrowDownRight size={14} />
          )}
          {change}
        </span>

        <span>{detail}</span>
      </div>
    </section>
  );
}

function OrderTable({
  orders,
  compact = false,
  onEdit,
  onDelete,
}: {
  orders: Order[];
  compact?: boolean;
  onEdit?: (order: Order) => void;
  onDelete?: (order: Order) => void;
}) {
  return (
    <div className={`table-wrap ${compact ? "compact-table" : ""}`}>
      <table>
        <thead>
          <tr>
            <th>ORDER ID</th>
            <th>BUYER</th>
            <th>PRODUCT</th>
            <th>QUANTITY</th>
            <th>DUE DATE</th>
            <th>PROGRESS</th>
            <th>STATUS</th>
            {(onEdit || onDelete) && <th>ACTIONS</th>}
          </tr>
        </thead>

        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>
                <strong className="order-id">{order.id}</strong>
              </td>

              <td>
                <span className="buyer-cell">
                  <span className="buyer-avatar">
                    {order.buyer
                      .split(" ")
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  {order.buyer}
                </span>
              </td>

              <td>{order.product}</td>
              <td>{order.quantity}</td>
              <td>{order.due}</td>

              <td>
                <div className="progress-cell">
                  <div className="progress-track">
                    <i style={{ width: `${order.progress}%` }} />
                  </div>
                  <span>{order.progress}%</span>
                </div>
              </td>

              <td>
                <span
                  className={`status-pill ${order.status
                    .toLowerCase()
                    .replace(" ", "-")}`}
                >
                  <i />
                  {order.status}
                </span>
              </td>

              {(onEdit || onDelete) && (
                <td>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    {onEdit && (
                      <button
                        type="button"
                        className="icon-button"
                        title="Edit order"
                        aria-label={`Edit ${order.id}`}
                        onClick={() => onEdit(order)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}

                    {onDelete && (
                      <button
                        type="button"
                        className="icon-button"
                        title="Delete order"
                        aria-label={`Delete ${order.id}`}
                        onClick={() => onDelete(order)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}

          {orders.length === 0 && (
            <tr>
              <td
                colSpan={onEdit || onDelete ? 8 : 7}
                className="empty-row"
              >
                No orders found. Create your first order to get started.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default App;



























