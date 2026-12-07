import ProfilePage from "./Profile";
import AccountSettings from "./AccountSettings";
import DataControl from "./DataControl";
import PasswordSecurity from "./PasswordSecurity";
import UserManagement from "./UserManagement";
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
  | "PasswordSecurity"
  | "User Management";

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

type Order = {
  id: string;
  buyer: string;
  product: string;
  quantity: string;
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
  const [selectedRoadmapOrderId, setSelectedRoadmapOrderId] = useState<string>("");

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
          message: `${order.id} Ã‚Â· ${order.buyer} Ã¢â‚¬â€ deadline passed on ${dateLabel}`,
          severity: "critical",
          dateLabel,
        });
      } else if (order.status === "At Risk") {
        notifications.push({
          id: `risk-${order.id}`,
          orderId: order.id,
          title: "Order at risk",
          message: `${order.id} Ã‚Â· ${order.buyer} Ã¢â‚¬â€ production needs attention`,
          severity: "warning",
          dateLabel,
        });
      } else if (daysRemaining <= 3) {
        notifications.push({
          id: `deadline-${order.id}`,
          orderId: order.id,
          title: "Upcoming delivery deadline",
          message: `${order.id} Ã‚Â· ${order.buyer} Ã¢â‚¬â€ due ${dateLabel}`,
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
  }
}, [page, currentUser]);

  useEffect(() => {
    if (!currentUser) return;

    const handleDataReset = () => {
      void loadOrders();
      if (page === "Dashboard") {
        void loadProductionEntries();
        void loadDashboardResources();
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
    setFormProductCategory("");
    setFormFabricType("");
    setFormFabricComposition("");
    setFormFabricGsm("");
    setFormSizeRange("");
    setFormSizeBreakdown([]);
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
      } else {
        // Create new order in SQLite.
        const newOrder = await invoke<Order>("create_order", {
          buyer,
          product,
          quantity: `${quantityValue} pcs`,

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
const roadmapData = useMemo(() => {
  const activeOrders = orders.filter(
    (order) => order.status !== "Completed"
  );

  const sortedOrders = [...activeOrders].sort((a, b) => {
    if (a.status === "At Risk" && b.status !== "At Risk") return -1;
    if (b.status === "At Risk" && a.status !== "At Risk") return 1;

    const dateA = new Date(a.due).getTime();
    const dateB = new Date(b.due).getTime();

    return (
      (Number.isNaN(dateA) ? Infinity : dateA) -
      (Number.isNaN(dateB) ? Infinity : dateB)
    );
  });

  const order = sortedOrders.find((item) => item.id === selectedRoadmapOrderId) ?? sortedOrders[0];

  if (!order) return null;

  const target = Number.parseInt(
    order.quantity.replace(/,/g, ""),
    10
  ) || 0;

  const matchingBom = dashboardProductBoms.find(
    (bom) =>
      bom.product_name.trim().toLowerCase() ===
      order.product.trim().toLowerCase()
  );

  const materialReadiness = dashboardResourcesLoading
    ? { status: "checking" as const, shortages: [] as {
        materialName: string; shortage: number; unit: string;
      }[] }
    : dashboardResourceError
      ? { status: "unavailable" as const, shortages: [] as {
          materialName: string; shortage: number; unit: string;
        }[] }
      : target <= 0
        ? { status: "invalid-quantity" as const, shortages: [] as {
            materialName: string; shortage: number; unit: string;
          }[] }
      : !matchingBom || matchingBom.items.length === 0
        ? { status: "not-configured" as const, shortages: [] as {
            materialName: string; shortage: number; unit: string;
          }[] }
        : (() => {
            const hasInvalidBomQuantity = matchingBom.items.some(
              (item) =>
                !Number.isFinite(item.quantity_per_unit) ||
                item.quantity_per_unit <= 0 ||
                !Number.isFinite(item.current_stock)
            );

            if (hasInvalidBomQuantity) {
              return {
                status: "invalid-bom" as const,
                shortages: [] as {
                  materialName: string; shortage: number; unit: string;
                }[],
              };
            }

            const shortages = matchingBom.items.flatMap((item) => {
              const required = target * item.quantity_per_unit;
              const available = item.current_stock;
              const shortage = Math.max(0, required - available);

              return shortage > 0
                ? [{
                    materialName: item.material_name,
                    shortage,
                    unit: item.unit,
                  }]
                : [];
            });

            return {
              status: shortages.length === 0
                ? "ready" as const
                : "shortage" as const,
              shortages,
            };
          })();

  const stages = ["Cutting", "Sewing", "Finishing", "QC"].map((stage) => {
    const completed = productionEntries
      .filter(
        (entry) => entry.order_id === order.id && entry.stage === stage
      )
      .reduce(
        (total, entry) => total + entry.completed_quantity,
        0
      );

    const percentage = target > 0
      ? Math.min(100, Math.round((completed / target) * 100))
      : 0;

    return {
      name: stage,
      completed,
      percentage,
      done: target > 0 && completed >= target,
    };
  });

  const currentStageIndex = materialReadiness.status === "ready"
    ? stages.findIndex((stage) => !stage.done)
    : -1;

  const firstIncompleteStageIndex = stages.findIndex((stage) => !stage.done);
  const contiguousCompletedStages = firstIncompleteStageIndex === -1
    ? stages.length
    : firstIncompleteStageIndex;

  const completedRoadmapSteps = materialReadiness.status === "ready"
    ? 1 + contiguousCompletedStages
    : 0;

  const dueDate = new Date(order.due);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const validDueDate = !Number.isNaN(dueDate.getTime());

  const daysBuffer = validDueDate
    ? Math.ceil(
        (new Date(
          dueDate.getFullYear(),
          dueDate.getMonth(),
          dueDate.getDate()
        ).getTime() - today.getTime()) / 86400000
      )
    : null;

  return {
    order,
    target,
    materialReadiness,
    stages,
    currentStageIndex,
    completedRoadmapSteps,
    expectedDate: validDueDate
      ? dueDate.toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        })
      : "Not set",
    daysBuffer,
  };
}, [
  orders,
  productionEntries,
  selectedRoadmapOrderId,
  dashboardProductBoms,
  dashboardMaterials,
  dashboardResourcesLoading,
  dashboardResourceError,
]);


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

              <section className="panel dashboard-order-roadmap">
                {roadmapData ? (
                  <>
                    <div className="roadmap-heading">
                      <div className="roadmap-title-group">
                        <h2 className="roadmap-title">Order Completion Roadmap Ã¢â‚¬â€œ <select className="roadmap-order-select" aria-label="Select running order" value={selectedRoadmapOrderId || roadmapData.order.id} onChange={(event) => setSelectedRoadmapOrderId(event.target.value)}>{orders.filter((order) => order.status !== "Completed").map((order) => (<option key={order.id} value={order.id}>{order.id}</option>))}</select></h2>
                        <span className={`roadmap-status-badge ${roadmapData.order.status === "At Risk" ? "at-risk" : "on-track"}`}>
                          {roadmapData.order.status}
                        </span>
                      </div>

                      <div className="roadmap-meta">
                        <span>
                          Expected: <strong>{roadmapData.expectedDate}</strong>
                        </span>
                        <span className="roadmap-meta-divider">|</span>
                        <strong>
                          {roadmapData.daysBuffer === null
                            ? "Buffer unavailable"
                            : roadmapData.daysBuffer >= 0
                              ? `${roadmapData.daysBuffer} Days Buffer`
                              : `${Math.abs(roadmapData.daysBuffer)} Days Overdue`}
                        </strong>
                      </div>
                    </div>

                    <div className="roadmap-track">
                      <div className="roadmap-connector" style={{ left: "8.333%", width: `${(Math.max(0, roadmapData.completedRoadmapSteps - 1)) * 16.667}%` }} />
                      {[
                        { name: "Material Ready", kind: "material" },
                        ...roadmapData.stages.map((stage) => ({
                          name: stage.name,
                          kind: "production",
                          done: stage.done,
                          percentage: stage.percentage,
                        })),
                        { name: "Shipment", kind: "untracked" },
                      ].map((step, index) => {
                        const isProduction = step.kind === "production";
                        const isMaterial = step.kind === "material";
                        const stageIndex = index - 1;
                        const isDone = (isProduction && ("done" in step) && step.done) ||
                          (isMaterial && roadmapData.materialReadiness.status === "ready");
                        const isCurrent =
                          isProduction &&
                          !isDone &&
                          stageIndex === roadmapData.currentStageIndex;

                        const stateClass = isDone
                          ? "done"
                          : isCurrent
                            ? "in-progress"
                            : "pending";

                        return (
                          <div
                            className={`roadmap-step ${stateClass}`}
                            key={step.name}
                          >
                            <div className="roadmap-marker">
                              {isDone ? (
                                <CheckCircle2 size={17} />
                              ) : isCurrent ? (
                                <Factory size={17} />
                              ) : step.name === "Shipment" ? (
                                <span className="roadmap-flag">Ã¢Å¡â€˜</span>
                              ) : null}
                            </div>

                            <div className="roadmap-step-name">
                              {step.name === "Material Ready" ? (
                                <>Material<br />Ready</>
                              ) : step.name}
                            </div>

                            <div className="roadmap-step-status">
  {isMaterial ? (
    roadmapData.materialReadiness.status === "ready" ? (
      <span className="roadmap-done-label">âœ“ Ready</span>
    ) : roadmapData.materialReadiness.status === "shortage" ? (
      "Shortage"
    ) : roadmapData.materialReadiness.status === "checking" ? (
      "Checking..."
    ) : roadmapData.materialReadiness.status === "invalid-quantity" ? (
      "Check Order Quantity"
    ) : roadmapData.materialReadiness.status === "invalid-bom" ? (
      "Check BOM Quantities"
    ) : roadmapData.materialReadiness.status === "not-configured" ? (
      "Not Configured"
    ) : (
      "Pending"
    )
  ) : isDone ? (
    <span className="roadmap-done-label">âœ“ Done</span>
  ) : isCurrent ? (
    <>
      <span>In Progress</span>
      <strong>({"percentage" in step ? step.percentage : 0}%)</strong>
    </>
  ) : step.kind === "untracked" ? (
    "Not tracked"
  ) : (
    "Pending"
  )}
</div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="roadmap-empty">
                    <h2>Order Completion Roadmap</h2>
                    <p>No active orders available for the roadmap.</p>
                  </div>
                )}
              </section>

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
                    color: "#087F5B",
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
            <span>{order.id} ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {order.product}</span>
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
                            {order.buyer} ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {order.id}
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
              <div className="module-empty-icon">
                                {page === "Orders" ? (
                  <ClipboardList />
                ) : (
                  <Settings />
                )}
              </div>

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
              Ãƒâ€šÃ‚Â© 2026 OrderFit. Manufacturing operations, made clearer.
            </span>

            <span>
              <span className="footer-status" />
              {databaseError
                ? "Database connection issue"
                : "Local workspace"}
              <span className="footer-separator"> Ãƒâ€šÃ‚Â· </span>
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
                <input
                  value={formProductCategory}
                  onChange={(e) => setFormProductCategory(e.target.value)}
                  placeholder="e.g. Knitwear, Woven, Denim"
                />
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

















































