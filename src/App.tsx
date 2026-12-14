import ProfilePage from "./Profile";
import AccountSettings from "./AccountSettings";
import DataControl from "./DataControl";
import PasswordSecurity from "./PasswordSecurity";
import UserManagement from "./UserManagement";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Bell,
  Search,
  CalendarDays,
  ChevronRight,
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
  RefreshCw,
} from "lucide-react";
import Production from "./Production";
import type { ExtractedOrderData } from "./orderImportParser";
import ImportOrder from "./ImportOrder";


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


  | "Reports"
  | "Settings"
  | "Profile"
  | "AccountSettings"
  | "DataControl"
  | "PasswordSecurity"
  | "User Management";

type OrderImportStatus = "Pending" | "Accepted" | "Rejected" | "";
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

type DashboardWorker = {
  id: string;
  status: string;
};

type DashboardMachine = {
  id: string;
  status: string;
  capacity_per_hour: number;
  capacity_unit: string;
};

type DashboardMaterial = {
  id: string;
  name: string;
  current_stock: number;
  minimum_stock: number;
  unit: string;
};
type DashboardProductBomItem = {
  id: string;
  material_id: string;
  material_name: string;
  sku: string;
  unit: string;
  quantity_per_unit: number;
  current_stock: number;
};

type DashboardProductBom = {
  id: string;
  product_name: string;
  created_at: string;
  items: DashboardProductBomItem[];
};

type GlobalSearchBuyer = {
  id: string;
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  country: string;
};

type GlobalSearchWorker = {
  id: string;
  employee_code: string;
  name: string;
  designation: string;
  department: string;
};

type GlobalSearchMachine = {
  id: string;
  machine_code: string;
  name: string;
  machine_type: string;
  brand: string;
  model: string;
};

type GlobalSearchMaterial = {
  id: string;
  sku: string;
  name: string;
  category: string;
};

type GlobalSearchSupplier = {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
};

type GlobalSearchPurchaseOrder = {
  id: string;
  po_number: string;
  supplier_name: string;
  status: string;
};

type GlobalSearchInventory = {
  id: string;
  material_name: string;
  sku: string;
  transaction_type: string;
  reference: string;
};

type DashboardSearchResult = {
  id: string;
  title: string;
  subtitle: string;
  category: PageKey;
};
type Order = {
  id: string;
  buyer: string;
  product: string;
  quantity: string;
  unit_price: number;
  due: string;
  progress: number;
  status: OrderStatus;
  product_category: string;
  fabric_type: string;
  fabric_composition: string;
  fabric_gsm: number | null;
  size_range: string;
  size_breakdown: string;
};
const navGroups = [
  {
    label: "WORKSPACE",
    items: [
      { name: "Dashboard" as PageKey, icon: LayoutDashboard },
      { name: "Orders" as PageKey, icon: ClipboardList },
      { name: "Production" as PageKey, icon: Factory },
      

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
  {
    label: "ADMINISTRATION",
    items: [
      { name: "User Management" as PageKey, icon: Users },
    ],
  },];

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

  const [dashboardWorkers, setDashboardWorkers] =
    useState<DashboardWorker[]>([]);
  const [dashboardMachines, setDashboardMachines] =
    useState<DashboardMachine[]>([]);
  const [dashboardMaterials, setDashboardMaterials] =
    useState<DashboardMaterial[]>([]);
  const [dashboardProductBoms, setDashboardProductBoms] =
    useState<DashboardProductBom[]>([]);
  const [dashboardResourcesLoading, setDashboardResourcesLoading] =
    useState(false);
  const [dashboardResourceError, setDashboardResourceError] =
    useState("");

  const [productionEntries, setProductionEntries] =
  useState<ProductionEntry[]>([]);

const [productionLoading, setProductionLoading] =
  useState(false);

const [productionError, setProductionError] =
  useState("");

  const [databaseLoading, setDatabaseLoading] = useState(true);
  const [databaseError, setDatabaseError] = useState("");

  const [query, setQuery] = useState("");
  const [dashboardSearchQuery, setDashboardSearchQuery] = useState("");
  const [dashboardSearchOpen, setDashboardSearchOpen] = useState(false);
  const [globalSearchBuyers, setGlobalSearchBuyers] = useState<GlobalSearchBuyer[]>([]);
  const [globalSearchWorkers, setGlobalSearchWorkers] = useState<GlobalSearchWorker[]>([]);
  const [globalSearchMachines, setGlobalSearchMachines] = useState<GlobalSearchMachine[]>([]);
  const [globalSearchMaterials, setGlobalSearchMaterials] = useState<GlobalSearchMaterial[]>([]);
  const [globalSearchSuppliers, setGlobalSearchSuppliers] = useState<GlobalSearchSupplier[]>([]);
  const [globalSearchPurchaseOrders, setGlobalSearchPurchaseOrders] = useState<GlobalSearchPurchaseOrder[]>([]);
  const [globalSearchInventory, setGlobalSearchInventory] = useState<GlobalSearchInventory[]>([]);
  const [trendDays, setTrendDays] = useState<7 | 14 | 30>(7);
  const [filter, setFilter] = useState("All orders");

  const dashboardNotifications = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const notifications: {
      id: string;
      orderId: string;
      title: string;
      message: string;
      severity: "critical" | "warning" | "info";
      dateLabel: string;
    }[] = [];

    orders.forEach((order) => {
      if (order.status === "Completed") return;

      const match = order.due.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!match) return;

      const dueDate = new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      );
      dueDate.setHours(0, 0, 0, 0);

      const daysRemaining = Math.round(
        (dueDate.getTime() - today.getTime()) / 86400000
      );

      const dateLabel = dueDate.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });

      if (daysRemaining < 0) {
        notifications.push({
          id: `overdue-${order.id}`,
          orderId: order.id,
          title: "Order overdue",
          message: `${order.id} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· ${order.buyer} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â deadline passed on ${dateLabel}`,
          severity: "critical",
          dateLabel,
        });
      } else if (order.status === "At Risk") {
        notifications.push({
          id: `risk-${order.id}`,
          orderId: order.id,
          title: "Order at risk",
          message: `${order.id} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· ${order.buyer} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â production needs attention`,
          severity: "warning",
          dateLabel,
        });
      } else if (daysRemaining <= 3) {
        notifications.push({
          id: `deadline-${order.id}`,
          orderId: order.id,
          title: "Upcoming delivery deadline",
          message: `${order.id} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· ${order.buyer} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â due ${dateLabel}`,
          severity: "info",
          dateLabel,
        });
      }
    });

    const severityOrder = { critical: 0, warning: 1, info: 2 };

    return notifications.sort(
      (a, b) => severityOrder[a.severity] - severityOrder[b.severity]
    );
  }, [orders]);

  const unreadNotificationCount = dashboardNotifications.filter(
    (notification) => !readNotificationIds.includes(notification.id)
  ).length;

  const openOrderNotification = (orderId: string, notificationId: string) => {
    setReadNotificationIds((previous) =>
      previous.includes(notificationId)
        ? previous
        : [...previous, notificationId]
    );
    setNotificationOpen(false);
    setFilter("All orders");
    setQuery(orderId);
    setPage("Orders");
  };
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [selectedDashboardDate, setSelectedDashboardDate] = useState(() => new Date());
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  const calendarDays = (() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const previousMonthDays = new Date(year, month, 0).getDate();

    return Array.from({ length: 42 }, (_, index) => {
      const dayNumber = index - firstWeekday + 1;
      if (dayNumber < 1) {
        return { date: new Date(year, month - 1, previousMonthDays + dayNumber), outsideMonth: true };
      }
      if (dayNumber > daysInMonth) {
        return { date: new Date(year, month + 1, dayNumber - daysInMonth), outsideMonth: true };
      }
      return { date: new Date(year, month, dayNumber), outsideMonth: false };
    });
  })();

  const formatCalendarDate = (date: Date) =>
    date.toLocaleDateString("en-US", {
      weekday: "short",
      month: "long",
      day: "numeric",
      year: "numeric",
    });

  const isSameCalendarDay = (first: Date, second: Date) =>
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>([]);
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

  // Close notification dropdown on outside click or Escape.
  useEffect(() => {
    if (!notificationOpen) return;

    const handleNotificationPointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (
        target instanceof Element &&
        !target.closest(".notification-container")
      ) {
        setNotificationOpen(false);
      }
    };

    const handleNotificationKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotificationOpen(false);
      }
    };

    document.addEventListener("pointerdown", handleNotificationPointerDown);
    document.addEventListener("keydown", handleNotificationKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handleNotificationPointerDown);
      document.removeEventListener("keydown", handleNotificationKeyDown);
    };
  }, [notificationOpen]);
// Close dashboard calendar on outside click or Escape.
  useEffect(() => {
    if (!calendarOpen) return;

    const handleCalendarPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest(".dashboard-calendar-container")) {
        setCalendarOpen(false);
      }
    };

    const handleCalendarKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCalendarOpen(false);
    };

    document.addEventListener("pointerdown", handleCalendarPointerDown);
    document.addEventListener("keydown", handleCalendarKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handleCalendarPointerDown);
      document.removeEventListener("keydown", handleCalendarKeyDown);
    };
  }, [calendarOpen]);

  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<Order | null>(null);

  const [formBuyer, setFormBuyer] = useState("");
  const [formProduct, setFormProduct] = useState("");
  const [formQuantity, setFormQuantity] = useState("");
  const [formUnitPrice, setFormUnitPrice] = useState("0");
  const [showDraftInvoice, setShowDraftInvoice] = useState(false);
  const [formDue, setFormDue] = useState("");
  const [formProgress, setFormProgress] = useState("0");
  const [formStatus, setFormStatus] = useState<OrderStatus>("On Track");
  // Optional product specification fields for BOM intelligence.
  const [formProductCategory, setFormProductCategory] = useState("");
  const [formFabricType, setFormFabricType] = useState("");
  const [formFabricComposition, setFormFabricComposition] = useState("");
  const [formFabricGsm, setFormFabricGsm] = useState("");
  const [formSizeRange, setFormSizeRange] = useState("");
  const [formSizeBreakdown, setFormSizeBreakdown] = useState<
    Array<{ size: string; quantity: string }>
  >([]);
  const [showPasteMessage, setShowPasteMessage] = useState(false);
  const [showOrderImportHistory, setShowOrderImportHistory] = useState(false);
  const [orderImportId, setOrderImportId] = useState("");
  const [orderImportStatus, setOrderImportStatus] = useState<OrderImportStatus>("");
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
// Load dashboard resource data independently.
const loadDashboardResources = async () => {
  setDashboardResourcesLoading(true);
  setDashboardResourceError("");

  try {
    const results = await Promise.allSettled([
      invoke<DashboardWorker[]>("list_workers"),
      invoke<DashboardMachine[]>("list_machines"),
      invoke<DashboardMaterial[]>("list_materials"),
      invoke<DashboardProductBom[]>("list_product_boms"),
    ]);

    const failures: string[] = [];

    if (results[0].status === "fulfilled") {
      setDashboardWorkers(results[0].value);
    } else {
      failures.push("Workers");
      console.error("Failed to load workers:", results[0].reason);
    }

    if (results[1].status === "fulfilled") {
      setDashboardMachines(results[1].value);
    } else {
      failures.push("Machines");
      console.error("Failed to load machines:", results[1].reason);
    }

    if (results[2].status === "fulfilled") {
      setDashboardMaterials(results[2].value);
    } else {
      failures.push("Materials");
      console.error("Failed to load materials:", results[2].reason);
    }

    if (results[3].status === "fulfilled") {
      setDashboardProductBoms(results[3].value);
    } else {
      failures.push("Product BOMs");
      console.error("Failed to load product BOMs:", results[3].reason);
    }

    if (failures.length > 0) {
      setDashboardResourceError(
        "Unable to load: " + failures.join(", ") + "."
      );
    }
  } finally {
    setDashboardResourcesLoading(false);
  }
};

  const loadGlobalSearchData = async () => {
    const results = await Promise.allSettled([
      invoke<GlobalSearchBuyer[]>("list_buyers"),
      invoke<GlobalSearchWorker[]>("list_workers"),
      invoke<GlobalSearchMachine[]>("list_machines"),
      invoke<GlobalSearchMaterial[]>("list_materials"),
      invoke<GlobalSearchSupplier[]>("list_suppliers"),
      invoke<GlobalSearchPurchaseOrder[]>("list_purchase_orders"),
      invoke<GlobalSearchInventory[]>("list_inventory_transactions"),
    ]);

    if (results[0].status === "fulfilled") setGlobalSearchBuyers(results[0].value);
    if (results[1].status === "fulfilled") setGlobalSearchWorkers(results[1].value);
    if (results[2].status === "fulfilled") setGlobalSearchMachines(results[2].value);
    if (results[3].status === "fulfilled") setGlobalSearchMaterials(results[3].value);
    if (results[4].status === "fulfilled") setGlobalSearchSuppliers(results[4].value);
    if (results[5].status === "fulfilled") setGlobalSearchPurchaseOrders(results[5].value);
    if (results[6].status === "fulfilled") setGlobalSearchInventory(results[6].value);

    results.forEach((result, index) => {
      if (result.status === "rejected") {
        console.error("Global search dataset load failed:", index, result.reason);
      }
    });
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
  if (currentUser && page === "Dashboard") {
    void loadDashboardResources();
    void loadGlobalSearchData();
  }
}, [page, currentUser]);

  useEffect(() => {
    if (!currentUser) return;

    const handleDataReset = () => {
      void loadOrders();
      if (page === "Dashboard") {
        void loadProductionEntries();
        void loadDashboardResources();
    void loadGlobalSearchData();
      }
    };

    window.addEventListener("orderfit:data-reset", handleDataReset);
    return () => window.removeEventListener("orderfit:data-reset", handleDataReset);
  }, [currentUser, page]);
  const dashboardSearchResults = useMemo<DashboardSearchResult[]>(() => {
    const term = dashboardSearchQuery.trim().toLowerCase();
    if (!term) return [];

    const results: DashboardSearchResult[] = [];

    const addResults = (
      records: Array<{ id: string; title: string; subtitle: string; searchText: string; category: PageKey }>
    ) => {
      records.forEach((record) => {
        if (record.searchText.toLowerCase().includes(term)) {
          results.push({
            id: record.id,
            title: record.title,
            subtitle: record.subtitle,
            category: record.category,
          });
        }
      });
    };

    addResults(orders.map((item) => ({
      id: `order:${item.id}`,
      title: item.id,
      subtitle: `${item.buyer} • ${item.product}`,
      searchText: `${item.id} ${item.buyer} ${item.product}`,
      category: "Orders",
    })));

    addResults(globalSearchBuyers.map((item) => ({
      id: `buyer:${item.id}`,
      title: item.name,
      subtitle: `${item.contact_person} • ${item.email}`,
      searchText: `${item.name} ${item.contact_person} ${item.email} ${item.phone} ${item.country}`,
      category: "Buyers",
    })));

    addResults(globalSearchWorkers.map((item) => ({
      id: `worker:${item.id}`,
      title: item.name,
      subtitle: `${item.employee_code} • ${item.designation}`,
      searchText: `${item.name} ${item.employee_code} ${item.department} ${item.designation}`,
      category: "Workers",
    })));

    addResults(globalSearchMachines.map((item) => ({
      id: `machine:${item.id}`,
      title: item.name,
      subtitle: `${item.machine_code} • ${item.machine_type}`,
      searchText: `${item.name} ${item.machine_code} ${item.machine_type} ${item.brand} ${item.model}`,
      category: "Machines",
    })));

    addResults(globalSearchMaterials.map((item) => ({
      id: `material:${item.id}`,
      title: item.name,
      subtitle: `${item.sku} • ${item.category}`,
      searchText: `${item.name} ${item.sku} ${item.category}`,
      category: "Inventory",
    })));

    addResults(globalSearchSuppliers.map((item) => ({
      id: `supplier:${item.id}`,
      title: item.name,
      subtitle: `${item.contact_person} • ${item.phone}`,
      searchText: `${item.name} ${item.contact_person} ${item.email} ${item.phone}`,
      category: "Suppliers",
    })));

    addResults(globalSearchPurchaseOrders.map((item) => ({
      id: `purchase-order:${item.id}`,
      title: item.po_number,
      subtitle: `${item.supplier_name} • ${item.status}`,
      searchText: `${item.po_number} ${item.supplier_name} ${item.status}`,
      category: "Purchase Orders",
    })));

    addResults(globalSearchInventory.map((item) => ({
      id: `inventory:${item.id}`,
      title: item.material_name,
      subtitle: `${item.sku} • ${item.transaction_type}`,
      searchText: `${item.material_name} ${item.sku} ${item.transaction_type} ${item.reference}`,
      category: "Inventory",
    })));

    addResults(productionEntries.map((item) => ({
      id: `production:${item.id}`,
      title: item.order_id,
      subtitle: `${item.stage} • ${item.production_date}`,
      searchText: `${item.order_id} ${item.stage} ${item.notes}`,
      category: "Production",
    })));

    return results.slice(0, 12);
  }, [
    dashboardSearchQuery,
    orders,
    globalSearchBuyers,
    globalSearchWorkers,
    globalSearchMachines,
    globalSearchMaterials,
    globalSearchSuppliers,
    globalSearchPurchaseOrders,
    globalSearchInventory,
    productionEntries,
  ]);
  // Search and filter.
  const filteredOrders = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();

    return orders.filter((order) => {
      const searchableText = [
        order.id,
        order.buyer,
        order.product,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesQuery =
        searchTerm === "" || searchableText.includes(searchTerm);

      const matchesFilter =
        filter === "All orders" || order.status === filter;

      return matchesQuery && matchesFilter;
    });
  }, [orders, query, filter]);

  // Print the invoice preview already displayed in the modal.
  const printDraftInvoice = () => {
    window.print();
  };
  // Populate the existing order form from an analyzed customer message.
  const handleOrderImportChange = (
    data: ExtractedOrderData | null,
    importId: string,
    status: OrderImportStatus
  ) => {
    setOrderImportId(importId);
    setOrderImportStatus(status);

    if (!data) return;

    setFormBuyer(data.buyer || "");
    setFormProduct(data.product || "");
    setFormQuantity(
      (data.quantity || "").replace(/\s*pcs$/i, "").trim()
    );
    setFormUnitPrice(
      data.unit_price == null ? "" : String(data.unit_price)
    );

    const due = data.due.trim();
    const dateParts = due.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const validIsoDate = !!dateParts && (() => {
      const year = Number(dateParts[1]);
      const month = Number(dateParts[2]);
      const day = Number(dateParts[3]);
      const date = new Date(Date.UTC(year, month - 1, day));
      return date.getUTCFullYear() === year
        && date.getUTCMonth() === month - 1
        && date.getUTCDate() === day;
    })();

    setFormDue(validIsoDate ? due : "");
    setFormProductCategory(data.product_category || "");
    setFormFabricType(data.fabric_type || "");
    setFormFabricComposition(data.fabric_composition || "");
    setFormFabricGsm(
      data.fabric_gsm == null ? "" : String(data.fabric_gsm)
    );
    setFormSizeRange(data.size_range || "");

    let parsedSizeBreakdown: Array<{ size: string; quantity: string }> = [];

    try {
      const parsed: unknown = JSON.parse(data.size_breakdown || "[]");

      if (Array.isArray(parsed)) {
        parsedSizeBreakdown = parsed
          .filter(
            (item): item is { size: string; quantity: number | string } =>
              typeof item === "object"
              && item !== null
              && "size" in item
              && "quantity" in item
              && typeof item.size === "string"
              && (typeof item.quantity === "number" || typeof item.quantity === "string")
          )
          .map((item) => ({
            size: item.size.trim(),
            quantity: String(item.quantity),
          }))
          .filter((item) => item.size && /^\d+$/.test(item.quantity));
      }
    } catch {
      parsedSizeBreakdown = [];
    }

    setFormSizeBreakdown(parsedSizeBreakdown);
  };
  // Reset form.
  const resetForm = () => {
    setFormBuyer("");
    setFormProduct("");
    setFormQuantity("");
    setFormUnitPrice("0");
    setShowDraftInvoice(false);
    setFormDue("");
    setFormProgress("0");
    setFormStatus("On Track");
    setFormProductCategory("");
    setFormFabricType("");
    setFormFabricComposition("");
    setFormFabricGsm("");
    setFormSizeRange("");
    setFormSizeBreakdown([]);
    setEditingOrder(null);
    setShowPasteMessage(false);
    setOrderImportId("");
    setOrderImportStatus("");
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
    setShowPasteMessage(false);
    setOrderImportId("");
    setOrderImportStatus("");

    setFormBuyer(order.buyer);
    setFormProduct(order.product);
    setFormQuantity(
      order.quantity.replace(/\s*pcs$/i, "").trim()
    );
    setFormUnitPrice(String(order.unit_price ?? 0));
    setFormDue(
  /^\d{4}-\d{2}-\d{2}$/.test(order.due) ? order.due : ""
);
    setFormProgress(String(order.progress));
    setFormStatus(order.status);
    setFormProductCategory(order.product_category || "");
    setFormFabricType(order.fabric_type || "");
    setFormFabricComposition(order.fabric_composition || "");
    setFormFabricGsm(
      order.fabric_gsm == null ? "" : String(order.fabric_gsm)
    );
    setFormSizeRange(order.size_range || "");
    setFormSizeBreakdown(() => {
      try {
        const parsed: unknown = JSON.parse(order.size_breakdown || "[]");

        if (!Array.isArray(parsed)) return [];

        return parsed.map((item: unknown) => {
          if (typeof item !== "object" || item === null) {
            return { size: "", quantity: "" };
          }

          const row = item as {
            size?: unknown;
            quantity?: unknown;
          };

          return {
            size: String(row.size ?? ""),
            quantity: String(row.quantity ?? ""),
          };
        });
      } catch {
        return [];
      }
    });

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
    const unitPriceValue = Number(formUnitPrice);
    const progressValue = Number(formProgress);

    if (!Number.isFinite(unitPriceValue) || unitPriceValue < 0) {
      setDatabaseError("Unit price must be a valid non-negative amount.");
      return;
    }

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
    // Validate optional product specifications.
    const fabricGsmValue = formFabricGsm.trim()
      ? Number(formFabricGsm)
      : null;

    if (
      fabricGsmValue !== null &&
      (!Number.isInteger(fabricGsmValue) || fabricGsmValue <= 0)
    ) {
      setDatabaseError("Fabric GSM must be a positive whole number.");
      return;
    }

    const normalizedSizeBreakdown = formSizeBreakdown.map((row) => ({
      size: row.size.trim(),
      quantity: Number(row.quantity),
    }));

    if (normalizedSizeBreakdown.length > 0) {
      const hasInvalidRow = normalizedSizeBreakdown.some(
        (row) =>
          !row.size ||
          !Number.isInteger(row.quantity) ||
          row.quantity <= 0
      );

      if (hasInvalidRow) {
        setDatabaseError(
          "Each size needs a name and a positive whole-number quantity."
        );
        return;
      }

      const normalizedSizeNames = normalizedSizeBreakdown.map(
        (row) => row.size.toLowerCase()
      );

      if (new Set(normalizedSizeNames).size !== normalizedSizeNames.length) {
        setDatabaseError("Duplicate sizes are not allowed.");
        return;
      }

      const sizeQuantityTotal = normalizedSizeBreakdown.reduce(
        (total, row) => total + row.quantity,
        0
      );

      if (sizeQuantityTotal !== quantityValue) {
        setDatabaseError(
          `Size breakdown total (${sizeQuantityTotal}) must equal order quantity (${quantityValue}).`
        );
        return;
      }
    }

    const sizeBreakdownPayload = JSON.stringify(
      normalizedSizeBreakdown
    );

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
          unitPrice: unitPriceValue,

      productCategory: formProductCategory.trim(),
      fabricType: formFabricType.trim(),
      fabricComposition: formFabricComposition.trim(),
      fabricGsm: fabricGsmValue,
      sizeRange: formSizeRange.trim(),
      sizeBreakdown: sizeBreakdownPayload,
          due: formDue.trim() || "To be scheduled",
          progress: progressValue,
          status: formStatus,
        });

        await loadOrders();
      } else if (orderImportId) {
        if (orderImportStatus !== "Pending") {
          throw new Error("Only a pending customer-message import can create an order.");
        }

        const extractedData: ExtractedOrderData = {
          buyer,
          product,
          quantity: `${quantityValue} pcs`,
          unit_price: unitPriceValue,
          due: formDue.trim(),
          product_category: formProductCategory.trim(),
          fabric_type: formFabricType.trim(),
          fabric_composition: formFabricComposition.trim(),
          fabric_gsm: fabricGsmValue,
          size_range: formSizeRange.trim(),
          size_breakdown: sizeBreakdownPayload,
        };

        await invoke("update_order_import", {
          id: orderImportId,
          extractedData: JSON.stringify(extractedData),
        });

        await invoke<Order>("accept_order_import", {
          importId: orderImportId,
          buyer,
          product,
          quantity: `${quantityValue} pcs`,
          unitPrice: unitPriceValue,
          due: formDue.trim() || "To be scheduled",
          productCategory: formProductCategory.trim(),
          fabricType: formFabricType.trim(),
          fabricComposition: formFabricComposition.trim(),
          fabricGsm: fabricGsmValue,
          sizeRange: formSizeRange.trim(),
          sizeBreakdown: sizeBreakdownPayload,
        });

        await loadOrders();
      } else {
        // Create new order in SQLite.
        const newOrder = await invoke<Order>("create_order", {
          buyer,
          product,
          quantity: `${quantityValue} pcs`,
          unitPrice: unitPriceValue,
          productCategory: formProductCategory.trim(),
          fabricType: formFabricType.trim(),
          fabricComposition: formFabricComposition.trim(),
          fabricGsm: fabricGsmValue,
          sizeRange: formSizeRange.trim(),
          sizeBreakdown: sizeBreakdownPayload,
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
  const parseProductionDate = (value: string): Date | null => {
    const input = value.trim();

    let year: number;
    let month: number;
    let day: number;

    const isoMatch = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const slashMatch = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);

    if (isoMatch) {
      year = Number(isoMatch[1]);
      month = Number(isoMatch[2]);
      day = Number(isoMatch[3]);
    } else if (slashMatch) {
      month = Number(slashMatch[1]);
      day = Number(slashMatch[2]);
      year = Number(slashMatch[3]);

      if (year < 100) {
        year += 2000;
      }
    } else {
      return null;
    }

    const parsed = new Date(year, month - 1, day);

    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return null;
    }

    return parsed;
  };

  const toDateKey = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  };

  const dailyTotals = new Map<string, number>();
  let latestDate: Date | null = null;

  productionEntries.forEach((entry) => {
    const parsedDate = parseProductionDate(entry.production_date);

    if (!parsedDate) {
      return;
    }

    if (!latestDate || parsedDate.getTime() > latestDate.getTime()) {
      latestDate = parsedDate;
    }

    const dateKey = toDateKey(parsedDate);

    dailyTotals.set(
      dateKey,
      (dailyTotals.get(dateKey) ?? 0) + Number(entry.completed_quantity || 0)
    );
  });

  const anchorDate = latestDate ?? new Date();
  const dateKeys: string[] = [];

  for (let offset = trendDays - 1; offset >= 0; offset--) {
    const date = new Date(anchorDate);
    date.setDate(anchorDate.getDate() - offset);

    const dateKey = toDateKey(date);
    dateKeys.push(dateKey);

    if (!dailyTotals.has(dateKey)) {
      dailyTotals.set(dateKey, 0);
    }
  }

  return dateKeys.map((dateKey) => ({
    date: `${Number(dateKey.slice(5, 7))}/${Number(dateKey.slice(8, 10))}`,
    quantity: dailyTotals.get(dateKey) ?? 0,
  }));
}, [productionEntries, trendDays]);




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
            <div className="brand-mark auth-brand-mark">
  <img src="/orderfit-logo.png" alt="OrderFit logo" />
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
            <div className="brand-mark sidebar-brand-mark">
  <img src="/orderfit-logo.png" alt="OrderFit logo" />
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
            {navGroups.filter((group) => group.label !== "ADMINISTRATION" || currentUser?.role === "Administrator").map((group) => (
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

      <main className={`main-area ${page === "Orders" ? "orders-fixed-page" : ""}`}>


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
  <div className="dashboard-calendar-container">
    <button
      type="button"
      className="dashboard-date"
      onClick={() => setCalendarOpen((previous) => !previous)}
      aria-label="Open dashboard calendar"
      aria-expanded={calendarOpen}
    >
      <CalendarDays size={16} />
      <span>{formatCalendarDate(selectedDashboardDate)}</span>
      <ChevronRight size={14} className={`dashboard-calendar-chevron ${calendarOpen ? "is-open" : ""}`} />
    </button>

    {calendarOpen && (
      <div className="dashboard-calendar-popup">
        <div className="dashboard-calendar-heading">
          <button
            type="button"
            className="dashboard-calendar-nav"
            aria-label="Previous month"
            onClick={() => setCalendarMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() - 1, 1))}
          >
            <ChevronLeft size={17} />
          </button>
          <strong>
            {calendarMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </strong>
          <button
            type="button"
            className="dashboard-calendar-nav"
            aria-label="Next month"
            onClick={() => setCalendarMonth((previous) => new Date(previous.getFullYear(), previous.getMonth() + 1, 1))}
          >
            <ChevronRight size={17} />
          </button>
        </div>

        <div className="dashboard-calendar-weekdays">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="dashboard-calendar-days">
          {calendarDays.map(({ date, outsideMonth }) => {
            const isSelected = isSameCalendarDay(date, selectedDashboardDate);
            const isToday = isSameCalendarDay(date, new Date());

            return (
              <button
                type="button"
                key={`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`}
                className={[
                  "dashboard-calendar-day",
                  outsideMonth ? "is-outside" : "",
                  isSelected ? "is-selected" : "",
                  isToday ? "is-today" : "",
                ].filter(Boolean).join(" ")}
                onClick={() => {
                  setSelectedDashboardDate(date);
                  setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1));
                  setCalendarOpen(false);
                }}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>

        <div className="dashboard-calendar-footer">
          <button
            type="button"
            onClick={() => {
              const today = new Date();
              setSelectedDashboardDate(today);
              setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
              setCalendarOpen(false);
            }}
          >
            Today
          </button>
        </div>
      </div>
    )}
  </div>

  <div className="dashboard-search-wrapper">
    <div className="dashboard-search">
      <Search size={17} />
      <input
        type="search"
        value={dashboardSearchQuery}
        onChange={(event) => {
          setDashboardSearchQuery(event.target.value);
          setDashboardSearchOpen(true);
        }}
        onFocus={() => setDashboardSearchOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setDashboardSearchOpen(false);
          }
        }}
        placeholder="Search orders, buyers, workers, machines..."
        aria-label="Search all OrderFit records"
        aria-expanded={dashboardSearchOpen}
        aria-controls="dashboard-search-results"
      />
      {dashboardSearchQuery.trim() && (
        <button
          type="button"
          className="dashboard-search-clear"
          aria-label="Clear search"
          onClick={() => {
            setDashboardSearchQuery("");
            setDashboardSearchOpen(true);
          }}
        >
          ×
        </button>
      )}
    </div>

    {dashboardSearchOpen && dashboardSearchQuery.trim() && (
      <div className="dashboard-search-results" id="dashboard-search-results">
        {dashboardSearchResults.length > 0 ? (
          dashboardSearchResults.map((result) => (
            <button
              type="button"
              className="dashboard-search-result"
              key={result.id}
              onClick={() => {
                setPage(result.category);
                setDashboardSearchOpen(false);
                setDashboardSearchQuery("");
              }}
            >
              <span className="dashboard-search-result-info">
                <strong>{result.title}</strong>
                <small>{result.subtitle}</small>
              </span>
              <span className="dashboard-search-result-category">
                {result.category}
              </span>
            </button>
          ))
        ) : (
          <div className="dashboard-search-empty">
            No matching records found.
          </div>
        )}
      </div>
    )}
  </div>
  <div className="notification-container">
  <button
    type="button"
    className="dashboard-notification"
    onClick={() => setNotificationOpen((previous) => !previous)}
    aria-label={`Open ${unreadNotificationCount} unread notifications`}
    aria-expanded={notificationOpen}
    title="Notifications"
  >
    <Bell size={19} />
    {unreadNotificationCount > 0 && (
      <span className="dashboard-notification-count">
        {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
      </span>
    )}
  </button>

  {notificationOpen && (
    <div className="notification-dropdown">
      <div className="notification-dropdown-header">
        <div>
          <strong>Notifications</strong>
          <span>{unreadNotificationCount} unread</span>
        </div>
        {unreadNotificationCount > 0 && (
          <button
            type="button"
            onClick={() =>
              setReadNotificationIds(dashboardNotifications.map((item) => item.id))
            }
          >
            Mark all as read
          </button>
        )}
      </div>

      <div className="notification-list">
        {dashboardNotifications.length === 0 ? (
          <div className="notification-empty">
            <Bell size={22} />
            <strong>You're all caught up</strong>
            <span>No order alerts at the moment.</span>
          </div>
        ) : (
          dashboardNotifications.map((notification) => {
            const isRead = readNotificationIds.includes(notification.id);

            return (
              <button
                type="button"
                key={notification.id}
                className={`notification-item notification-${notification.severity} ${isRead ? "is-read" : "is-unread"}`}
                onClick={() =>
                  openOrderNotification(notification.orderId, notification.id)
                }
              >
                <span className="notification-item-indicator" />
                <span className="notification-item-content">
                  <strong>{notification.title}</strong>
                  <span>{notification.message}</span>
                </span>
                {!isRead && <span className="notification-unread-dot" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  )}
</div>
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
        <BarChart
          data={dailyProductionTrend}
          margin={{ top: 12, right: 18, left: 0, bottom: 4 }}
        >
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
          <Tooltip
            cursor={false}
            formatter={(value) => [`${Number(value).toLocaleString()} pcs`, "Production"]}
            labelFormatter={(label) => `Date: ${label}`}
          />
          <Bar
            dataKey="quantity"
            name="Production"
            fill="#2563A6"
            radius={[4, 4, 0, 0]}
            maxBarSize={42}
          >
          </Bar>
        </BarChart>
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
                                #2563A6 0% ${dashboardStats.onTrackPercentage}%,
                                #E97865 ${dashboardStats.onTrackPercentage}% ${
                                  dashboardStats.onTrackPercentage +
                                  dashboardStats.atRiskPercentage
                                }%,
                                #27845B ${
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

<section
                className="panel factory-health-panel"
                style={{ marginBottom: "20px" }}
              >
                <div className="panel-heading">
                  <div>
                    <h2>Factory Health Overview</h2>
                    <p>Live operational status across your factory</p>
                  </div>

                  <button
                    className="text-button"
                    onClick={() => void loadDashboardResources()}
                    disabled={dashboardResourcesLoading}
                  >
                    <RefreshCw size={14} />
                    {dashboardResourcesLoading ? "Refreshing..." : "Refresh"}
                  </button>
                </div>

                {dashboardResourceError && (
                  <p className="deadline-empty">{dashboardResourceError}</p>
                )}

                {dashboardResourcesLoading ? (
                  <p className="deadline-empty">Loading factory resources...</p>
                ) : (
                  <div className="factory-health-grid">

                    <div className="factory-health-card">
                      <div className="factory-health-card-heading">
                        <span className="factory-health-icon workforce">
                          <Users size={19} />
                        </span>
                        <div>
                          <h3>Workforce</h3>
                          <span>Employee availability</span>
                        </div>
                      </div>

                      <div className="factory-health-main-value">
                        <strong>
                          {dashboardWorkers.filter((worker) => worker.status === "Active").length}
                        </strong>
                        <span>/ {dashboardWorkers.length} workers</span>
                      </div>

                      <div className="factory-health-progress">
                        <span
                          className="workforce-progress"
                          style={{
                            width: `${dashboardWorkers.length === 0 ? 0 : (dashboardWorkers.filter((worker) => worker.status === "Active").length / dashboardWorkers.length) * 100}%`
                          }}
                        />
                      </div>

                      <div className="factory-health-details">
                        <span>On Leave <strong>{dashboardWorkers.filter((worker) => worker.status === "On Leave").length}</strong></span>
                        <span>Inactive <strong>{dashboardWorkers.filter((worker) => worker.status === "Inactive").length}</strong></span>
                      </div>
                    </div>

                    <div className="factory-health-card">
                      <div className="factory-health-card-heading">
                        <span className="factory-health-icon machines">
                          <Wrench size={19} />
                        </span>
                        <div>
                          <h3>Machines</h3>
                          <span>Machine availability</span>
                        </div>
                      </div>

                      <div className="factory-health-main-value">
                        <strong>
                          {dashboardMachines.filter((machine) => machine.status === "Active").length}
                        </strong>
                        <span>/ {dashboardMachines.length} machines</span>
                      </div>

                      <div className="factory-health-progress">
                        <span
                          className="machines-progress"
                          style={{
                            width: `${dashboardMachines.length === 0 ? 0 : (dashboardMachines.filter((machine) => machine.status === "Active").length / dashboardMachines.length) * 100}%`
                          }}
                        />
                      </div>

                      <div className="factory-health-details">
                        <span>Idle <strong>{dashboardMachines.filter((machine) => machine.status === "Idle").length}</strong></span>
                        <span>Maintenance <strong>{dashboardMachines.filter((machine) => machine.status === "Maintenance").length}</strong></span>
                        <span>Inactive <strong>{dashboardMachines.filter((machine) => machine.status === "Inactive").length}</strong></span>
                      </div>
                    </div>

                    <div className="factory-health-card">
                      <div className="factory-health-card-heading">
                        <span className="factory-health-icon materials">
                          <Boxes size={19} />
                        </span>
                        <div>
                          <h3>Materials</h3>
                          <span>Inventory stock health</span>
                        </div>
                      </div>

                      <div className="factory-health-main-value">
                        <strong>
                          {dashboardMaterials.filter((material) => material.current_stock > material.minimum_stock).length}
                        </strong>
                        <span>/ {dashboardMaterials.length} healthy items</span>
                      </div>

                      <div className="factory-health-progress">
                        <span
                          className="materials-progress"
                          style={{
                            width: `${dashboardMaterials.length === 0 ? 0 : (dashboardMaterials.filter((material) => material.current_stock > material.minimum_stock).length / dashboardMaterials.length) * 100}%`
                          }}
                        />
                      </div>

                      <div className="factory-health-details">
                        <span>Low Stock <strong>{dashboardMaterials.filter((material) => material.current_stock > 0 && material.current_stock <= material.minimum_stock).length}</strong></span>
                        <span>Out of Stock <strong>{dashboardMaterials.filter((material) => material.current_stock <= 0).length}</strong></span>
                      </div>
                    </div>

                    <div className="factory-health-card">
                      <div className="factory-health-card-heading">
                        <span className="factory-health-icon production">
                          <Gauge size={19} />
                        </span>
                        <div>
                          <h3>Production</h3>
                          <span>Completed production output</span>
                        </div>
                      </div>

                      <div className="factory-health-main-value">
                        <strong>
                          {productionStageData.reduce((total, item) => total + item.completed, 0).toLocaleString()}
                        </strong>
                        <span>pcs completed</span>
                      </div>

                      <div className="factory-health-stage-list">
                        {productionStageData.map((item) => {
                          const totalProduction = productionStageData.reduce(
                            (total, stage) => total + stage.completed,
                            0
                          );

                          return (
                            <div className="factory-health-stage" key={item.stage}>
                              <div>
                                <span>{item.stage}</span>
                                <strong>{item.completed.toLocaleString()}</strong>
                              </div>
                              <div className="factory-health-progress">
                                <span
                                  className="production-progress"
                                  style={{
                                    width: `${totalProduction === 0 ? 0 : (item.completed / totalProduction) * 100}%`
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                  </div>
                )}
              </section>

            </>
            
                    ) : page === "Production" ? (
            <Production orders={orders} />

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
          ) : page === "User Management" ? (
  <UserManagement currentUserId={currentUser.id} />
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

              <div className="module-page-heading">
                <h2>{page} workspace</h2>
                {page === "Orders" && (
                  <button
                    className="button button-primary"
                    onClick={openCreateModal}
                  >
                    <Plus size={16} />
                    Add
                  </button>
                )}
              </div>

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
) : filteredOrders.length === 0 ? (
  <div
    style={{
      padding: "28px 16px",
      textAlign: "center",
      color: "var(--text-muted)",
    }}
  >
    <Search size={28} />
    <p>No matching orders found.</p>
    <span>Try another order ID, buyer name, or product name.</span>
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
            className="create-modal order-specification-modal"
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


            {!editingOrder && (
              <div className="order-import-embedded-panel">
                <div className="order-import-mode-switch">
                  <button
                    type="button"
                    className={!showPasteMessage ? "button button-primary" : "button button-secondary"}
                    onClick={() => setShowPasteMessage(false)}
                    disabled={saving}
                  >
                    Manual Entry
                  </button>

                  <button
                    type="button"
                    className={showPasteMessage ? "button button-primary" : "button button-secondary"}
                    onClick={() => setShowPasteMessage(true)}
                    disabled={saving}
                  >
                    Paste Customer Message
                  </button>
                </div>

                <ImportOrder
                  onImportChange={handleOrderImportChange}
                  showInput={showPasteMessage}
                  historyOpen={showOrderImportHistory}
                  onHistoryOpenChange={setShowOrderImportHistory}
                />

                {orderImportId && orderImportStatus !== "Pending" && (
                  <p className="order-import-review-note">
                    {orderImportStatus === "Accepted"
                      ? "This import has already been accepted. It cannot create another order."
                      : "This import is rejected or unavailable. Select a new message to create an order."}
                  </p>
                )}
              </div>
            )}
            <div className="order-details-scroll">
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
              <select
                value={formProduct}
                onChange={(e) => {
                  setFormProduct(e.target.value);
                  setFormProductCategory("");
                }}
                required
              >
                <option value="">Select a product</option>
                {Array.from(
                  new Set([
                    ...dashboardProductBoms.map((bom) => bom.product_name.trim()),
                    ...orders.map((order) => order.product.trim()),
                  ].filter(Boolean))
                )
                  .sort((a, b) => a.localeCompare(b))
                  .map((product) => (
                    <option key={product} value={product}>
                      {product}
                    </option>
                  ))}
              {formProduct && ![
                  ...dashboardProductBoms.map((bom) => bom.product_name.trim()),
                  ...orders.map((order) => order.product.trim()),
                ].some((item) => item.toLowerCase() === formProduct.trim().toLowerCase()) && (
                  <option value={formProduct}>{formProduct}</option>
                )}</select>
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
              Unit price
              <input
                type="number"
                min="0"
                step="0.01"
                value={formUnitPrice}
                onChange={(e) => setFormUnitPrice(e.target.value)}
                placeholder="Enter unit price"
              />
            </label>

            <label>
              Total order value
              <input
                type="text"
                readOnly
                value={
                  Number.isFinite(Number(formQuantity) * Number(formUnitPrice))
                    ? (Number(formQuantity || 0) * Number(formUnitPrice || 0)).toLocaleString()
                    : "0"
                }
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

            {/* Product specifications for BOM intelligence */}
            <div
              style={{
                gridColumn: "1 / -1",
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "12px",
                padding: "14px",
                border: "1px solid var(--border-color, #e5e7eb)",
                borderRadius: "10px",
              }}
            >
              <div style={{ gridColumn: "1 / -1" }}>
                <strong style={{ fontSize: "14px" }}>Product specifications</strong>
                <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--text-muted)" }}>
                  Optional details used to calculate material requirements.
                </p>
              </div>

              <label>
                Product category
                <select
                  value={formProductCategory}
                  onChange={(e) => setFormProductCategory(e.target.value)}
                  disabled={!formProduct}
                >
                  <option value="">
                    {formProduct ? "Select a category" : "Select a product first"}
                  </option>
                  {Array.from(
                    new Set(
                      orders
                        .filter(
                          (order) =>
                            order.product.trim().toLowerCase() ===
                            formProduct.trim().toLowerCase()
                        )
                        .map((order) => order.product_category?.trim())
                        .filter(Boolean)
                    )
                  )
                    .sort((a, b) => a.localeCompare(b))
                    .map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                Fabric type
                <input
                  value={formFabricType}
                  onChange={(e) => setFormFabricType(e.target.value)}
                  placeholder="e.g. Single Jersey, Twill"
                />
              </label>

              <label>
                Fabric composition
                <input
                  value={formFabricComposition}
                  onChange={(e) => setFormFabricComposition(e.target.value)}
                  placeholder="e.g. 100% Cotton"
                />
              </label>

              <label>
                Fabric GSM
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={formFabricGsm}
                  onChange={(e) => setFormFabricGsm(e.target.value)}
                  placeholder="e.g. 180"
                />
              </label>

              <label style={{ gridColumn: "1 / -1" }}>
                Size range
                <input
                  value={formSizeRange}
                  onChange={(e) => setFormSizeRange(e.target.value)}
                  placeholder="e.g. S-XXL"
                />
              </label>

              <div style={{ gridColumn: "1 / -1", display: "grid", gap: "10px" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: "13px" }}>Size-wise quantity breakdown</strong>
                    <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--text-muted)" }}>
                      Optional. If entered, size quantities must equal the order quantity.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() =>
                      setFormSizeBreakdown((current) => [
                        ...current,
                        { size: "", quantity: "" },
                      ])
                    }
                    disabled={saving}
                  >
                    <Plus size={14} />
                    Add size
                  </button>
                </div>

                {formSizeBreakdown.map((row, index) => (
                  <div
                    key={index}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr auto",
                      gap: "10px",
                      alignItems: "center",
                    }}
                  >
                    <input
                      value={row.size}
                      onChange={(e) =>
                        setFormSizeBreakdown((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, size: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Size (e.g. M)"
                      aria-label={`Size ${index + 1}`}
                    />

                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={row.quantity}
                      onChange={(e) =>
                        setFormSizeBreakdown((current) =>
                          current.map((item, i) =>
                            i === index ? { ...item, quantity: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Quantity (pcs)"
                      aria-label={`Quantity for size ${index + 1}`}
                    />

                    <button
                      type="button"
                      className="icon-button"
                      onClick={() =>
                        setFormSizeBreakdown((current) =>
                          current.filter((_, i) => i !== index)
                        )
                      }
                      disabled={saving}
                      aria-label={`Remove size ${index + 1}`}
                      title="Remove size"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}

                {formSizeBreakdown.length > 0 && (
                  <p style={{ margin: 0, fontSize: "12px", color: "var(--text-muted)" }}>
                    Size total:{" "}
                    <strong>
                      {formSizeBreakdown.reduce(
                        (total, row) => total + (Number(row.quantity) || 0),
                        0
                      ).toLocaleString()}
                    </strong>
                    {" / "}
                    {Number(formQuantity || 0).toLocaleString()} pcs
                  </p>
                )}
              </div>
            </div>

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

            </div>

            {!editingOrder && (
              <div className="order-import-history-trigger">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowOrderImportHistory(true)}
                >
                  Import History
                </button>
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setShowDraftInvoice(true)}
                disabled={saving}
              >
                Bill
              </button>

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

      {showDraftInvoice && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setShowDraftInvoice(false);
            }
          }}
        >
          <div className="create-modal invoice-print-area" style={{ maxWidth: "680px" }}>
            <div className="modal-heading">
              <div>
                <span className="modal-kicker">DRAFT INVOICE PREVIEW</span>
                <h2>Invoice</h2>
                <p>This is a preview. Your order has not been saved.</p>
              </div>

              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: "20px",
                  background: "#e8f1ed",
                  color: "#087f5b",
                  fontSize: "12px",
                  fontWeight: 700,
                }}
              >
                DRAFT
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: "16px", margin: "20px 0" }}>
              <div>
                <strong>OrderFit</strong>
                <p style={{ margin: "5px 0", color: "var(--text-muted, #64748b)" }}>
                  Garment Production Invoice
                </p>
              </div>
              <div style={{ textAlign: "right" }}>
                <strong>{editingOrder ? editingOrder.id : "DRAFT-NEW"}</strong>
                <p style={{ margin: "5px 0", color: "var(--text-muted, #64748b)" }}>
                  Invoice Date: {new Date().toLocaleDateString("en-GB")}
                </p>
              </div>
            </div>

            <div style={{ padding: "16px", borderRadius: "10px", background: "var(--surface, #f6f9f7)", marginBottom: "18px" }}>
              <div style={{ marginBottom: "12px" }}>
                <span style={{ color: "var(--text-muted, #64748b)", fontSize: "12px" }}>BUYER / COMPANY</span>
                <div style={{ fontWeight: 600 }}>{formBuyer || "Not specified"}</div>
              </div>
              <div>
                <span style={{ color: "var(--text-muted, #64748b)", fontSize: "12px" }}>PRODUCT / STYLE</span>
                <div style={{ fontWeight: 600 }}>{formProduct || "Not specified"}</div>
              </div>
            </div>

            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "18px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-color, #dce5df)" }}>
                  <th style={{ textAlign: "left", padding: "12px 8px" }}>Description</th>
                  <th style={{ textAlign: "right", padding: "12px 8px" }}>Quantity</th>
                  <th style={{ textAlign: "right", padding: "12px 8px" }}>Unit Price</th>
                  <th style={{ textAlign: "right", padding: "12px 8px" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: "1px solid var(--border-color, #dce5df)" }}>
                  <td style={{ padding: "14px 8px" }}>{formProduct || "Product"}</td>
                  <td style={{ textAlign: "right", padding: "14px 8px" }}>
                    {Number(formQuantity || 0).toLocaleString()} pcs
                  </td>
                  <td style={{ textAlign: "right", padding: "14px 8px" }}>
                    ?{Number(formUnitPrice || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: "right", padding: "14px 8px", fontWeight: 600 }}>
                    ?{(Number(formQuantity || 0) * Number(formUnitPrice || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tbody>
            </table>

            <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 8px", borderTop: "2px solid var(--border-color, #dce5df)" }}>
              <strong>Total Amount</strong>
              <strong style={{ fontSize: "20px", color: "#087f5b" }}>
                ?{(Number(formQuantity || 0) * Number(formUnitPrice || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </div>

            <div style={{ marginTop: "12px", color: "var(--text-muted, #64748b)", fontSize: "13px" }}>
              Due Date: {formDue || "Not specified"}
            </div>

            <div className="modal-actions invoice-actions" style={{ marginTop: "24px" }}>
              <button
                type="button"
                className="button button-secondary"
                onClick={printDraftInvoice}
              >
                Print / Save PDF
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => setShowDraftInvoice(false)}
              >
                Close Preview
              </button>
            </div>
          </div>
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
    <section
      className={`metric-card metric-card-${tone}`}
      aria-label={`${label}: ${value}${unit ? ` ${unit}` : ""}. ${change}. ${detail}. ${positive ? "Positive" : "Needs attention"}`}
    >
      <div className={`metric-icon metric-icon-circle ${tone}`}>
        {icon}
      </div>

      <div className="metric-card-content">
        <span className="metric-card-label">{label}</span>
        <div className="metric-value">
          {value}
          {unit && <small>{unit}</small>}
        </div>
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









































































