import { useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  Users,
  Wrench,
  X,
} from "lucide-react";
import {
  parseDatasetFiles,
  type DatasetType,
  type ParsedDataset,
} from "./datasetImportParser";

type DatasetRow = Record<string, string>;

type DatasetImportSummary = {
  buyers_added: number;
  buyers_skipped: number;
  workers_added: number;
  workers_skipped: number;
  machines_added: number;
  machines_skipped: number;
  materials_added: number;
  materials_skipped: number;
  orders_added: number;
  orders_skipped: number;
  production_entries_added: number;
  production_entries_skipped: number;
  inventory_transactions_added: number;
  inventory_transactions_skipped: number;
  production_schedules_added: number;
  production_schedules_skipped: number;
  suppliers_added: number;
  suppliers_skipped: number;
  purchase_orders_added: number;
  purchase_orders_skipped: number;
  purchase_order_items_added: number;
  purchase_order_items_skipped: number;
  purchase_order_receipts_added: number;
  purchase_order_receipts_skipped: number;  backup_file: string;
};

type DatasetGroup = {
  type: DatasetType;
  rows: DatasetRow[];
  sources: string[];
};

const datasetLabels: Record<DatasetType, string> = {
  workers: "Workers",
  machines: "Machines",
  buyers: "Buyers",
  materials: "Materials",
  orders: "Orders",
  production_entries: "Production Entries",
  inventory_transactions: "Inventory Transactions",
  production_schedules: "Production Schedules",
  suppliers: "Suppliers",
  purchase_orders: "Purchase Orders",
  purchase_order_items: "Purchase Order Items",
  purchase_order_receipts: "Purchase Order Receipts",};


type ValidationResult = {
  errors: string[];
  warnings: string[];
};

function validateDatasetGroups(
  groups: DatasetGroup[],
): Record<DatasetType, ValidationResult> {
  const result: Record<DatasetType, ValidationResult> = {
    buyers: { errors: [], warnings: [] },
    workers: { errors: [], warnings: [] },
    machines: { errors: [], warnings: [] },
    materials: { errors: [], warnings: [] },
    orders: { errors: [], warnings: [] },
    production_entries: { errors: [], warnings: [] },
    inventory_transactions: { errors: [], warnings: [] },
    production_schedules: { errors: [], warnings: [] },
    suppliers: { errors: [], warnings: [] },
    purchase_orders: { errors: [], warnings: [] },
    purchase_order_items: { errors: [], warnings: [] },
    purchase_order_receipts: { errors: [], warnings: [] },  };

  const grouped = new Map(groups.map((g) => [g.type, g.rows]));
  const rows = (type: DatasetType) => grouped.get(type) ?? [];

  const validDate = (value: string) => {
    if (!value?.trim()) return false;
    const parsed = Date.parse(value.trim());
    return Number.isFinite(parsed);
  };

  const numeric = (value: string) => {
    if (!value?.trim()) return null;
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  };

  const duplicateCheck = (
    type: DatasetType,
    field: string,
    label = field.replace(/_/g, " "),
  ) => {
    const seen = new Set<string>();

    rows(type).forEach((row, index) => {
      const value = row[field]?.trim().toLowerCase();

      if (!value) return;

      if (seen.has(value)) {
        result[type].errors.push(
          `${label}: duplicate "${row[field]}" at row ${index + 2}.`,
        );
      }

      seen.add(value);
    });
  };

  const requiredCheck = (
    type: DatasetType,
    fields: string[],
  ) => {
    rows(type).forEach((row, index) => {
      fields.forEach((field) => {
        if (!row[field]?.trim()) {
          result[type].errors.push(
            `Row ${index + 2}: ${field.replace(/_/g, " ")} is required.`,
          );
        }
      });
    });
  };

  const numericCheck = (
    type: DatasetType,
    field: string,
    options: { required?: boolean; min?: number; max?: number } = {},
  ) => {
    rows(type).forEach((row, index) => {
      const value = row[field]?.trim();

      if (!value) {
        if (options.required) {
          result[type].errors.push(
            `Row ${index + 2}: ${field.replace(/_/g, " ")} is required.`,
          );
        }
        return;
      }

      const quantityMatch = type === "orders" && field === "quantity"
        ? value.match(/^\s*\d+(?:\.\d+)?/)
        : null;
      const parsed = numeric(value) ?? (quantityMatch ? Number(quantityMatch[0]) : null);

      if (parsed === null) {
        result[type].errors.push(
          `Row ${index + 2}: ${field.replace(/_/g, " ")} must be numeric.`,
        );
        return;
      }

      if (options.min !== undefined && parsed < options.min) {
        result[type].errors.push(
          `Row ${index + 2}: ${field.replace(/_/g, " ")} must be at least ${options.min}.`,
        );
      }

      if (options.max !== undefined && parsed > options.max) {
        result[type].errors.push(
          `Row ${index + 2}: ${field.replace(/_/g, " ")} must not exceed ${options.max}.`,
        );
      }
    });
  };

  const dateCheck = (
    type: DatasetType,
    field: string,
    required = false,
  ) => {
    rows(type).forEach((row, index) => {
      const value = row[field]?.trim();

      if (!value) {
        if (required) {
          result[type].errors.push(
            `Row ${index + 2}: ${field.replace(/_/g, " ")} is required.`,
          );
        }
        return;
      }

      if (!validDate(value)) {
        result[type].errors.push(
          `Row ${index + 2}: invalid ${field.replace(/_/g, " ")} "${value}".`,
        );
      }
    });
  };

  const enumCheck = (
    type: DatasetType,
    field: string,
    allowed: string[],
  ) => {
    rows(type).forEach((row, index) => {
      const value = row[field]?.trim();

      if (!value) return;

      if (!allowed.some((item) => item.toLowerCase() === value.toLowerCase())) {
        result[type].errors.push(
          `Row ${index + 2}: invalid ${field.replace(/_/g, " ")} "${value}".`,
        );
      }
    });
  };

  // Buyers
  requiredCheck("buyers", ["buyer_id", "name"]);
  duplicateCheck("buyers", "buyer_id", "Buyer ID");
  duplicateCheck("buyers", "name", "Buyer name");

  // Workers
  requiredCheck("workers", ["employee_code", "name"]);
  duplicateCheck("workers", "employee_code", "Employee code");
  enumCheck("workers", "status", ["Active", "Inactive", "On Leave"]);
  numericCheck("workers", "daily_capacity", { min: 0 });
  numericCheck("workers", "salary", { min: 0 });
  dateCheck("workers", "joining_date");

  // Machines
  requiredCheck("machines", ["machine_code", "name", "machine_type"]);
  duplicateCheck("machines", "machine_code", "Machine code");
  enumCheck("machines", "status", ["Active", "Running", "Idle", "Maintenance", "Inactive"]);
  numericCheck("machines", "capacity_per_hour", { min: 0 });
  numericCheck("machines", "capacity_per_day", { min: 0 });
  dateCheck("machines", "purchase_date");
  dateCheck("machines", "last_maintenance_date");
  dateCheck("machines", "next_maintenance_date");

  // Materials
  requiredCheck("materials", ["material_id", "sku", "name", "category", "unit"]);
  duplicateCheck("materials", "material_id", "Material ID");
  duplicateCheck("materials", "sku", "Material SKU");
  numericCheck("materials", "minimum_stock", { min: 0 });
  numericCheck("materials", "current_stock", { min: 0 });

  // Orders
  requiredCheck("orders", ["order_id", "product", "quantity", "due"]);
  duplicateCheck("orders", "order_id", "Order ID");
  numericCheck("orders", "quantity", { min: 1 });
  numericCheck("orders", "progress", { min: 0, max: 100 });
  numericCheck("orders", "unit_price", { min: 0 });
  dateCheck("orders", "order_date");
  dateCheck("orders", "due", true);

  rows("orders").forEach((row, index) => {
    const orderDate = row.order_date?.trim();
    const dueDate = row.due?.trim();

    if (orderDate && dueDate && validDate(orderDate) && validDate(dueDate)) {
      if (Date.parse(dueDate) < Date.parse(orderDate)) {
        result.orders.errors.push(
          `Row ${index + 2}: due date cannot precede order date.`,
        );
      }
    }

    const status = row.status?.trim();
    const progress = numeric(row.progress);

    if (status && !["On Track", "At Risk", "Completed"].includes(status)) {
      result.orders.errors.push(
        `Row ${index + 2}: invalid order status "${status}".`,
      );
    }

    if (
      status &&
      progress !== null &&
      ((status === "Completed" && progress !== 100) ||
        (status !== "Completed" && progress === 100))
    ) {
      result.orders.warnings.push(
        `Row ${index + 2}: status "${status}" and progress ${progress}% are inconsistent.`,
      );
    }
  });

  // Production Entries
  requiredCheck("production_entries", [
    "production_id",
    "order_id",
    "stage",
    "completed_quantity",
    "production_date",
  ]);
  duplicateCheck("production_entries", "production_id", "Production ID");
  enumCheck("production_entries", "stage", ["Cutting", "Sewing", "Finishing", "QC"]);
  numericCheck("production_entries", "completed_quantity", { min: 1 });
  dateCheck("production_entries", "production_date", true);

  // Inventory Transactions
  requiredCheck("inventory_transactions", [
    "transaction_id",
    "material_id",
    "transaction_type",
    "quantity",
    "transaction_date",
  ]);
  duplicateCheck("inventory_transactions", "transaction_id", "Transaction ID");
  enumCheck("inventory_transactions", "transaction_type", [
    "Stock In",
    "Stock Out",
    "Adjustment",
  ]);
  numericCheck("inventory_transactions", "quantity", { min: 0.0000001 });
  dateCheck("inventory_transactions", "transaction_date", true);

  // Production Schedules
  requiredCheck("production_schedules", [
    "schedule_id",
    "order_id",
    "stage",
    "start_date",
    "target_date",
    "assigned_workers",
    "assigned_machines",
  ]);
  duplicateCheck("production_schedules", "schedule_id", "Schedule ID");
  enumCheck("production_schedules", "stage", ["Cutting", "Sewing", "Finishing", "QC"]);
  numericCheck("production_schedules", "assigned_workers", { min: 0 });
  numericCheck("production_schedules", "assigned_machines", { min: 0 });
  dateCheck("production_schedules", "start_date", true);
  dateCheck("production_schedules", "target_date", true);

  rows("production_schedules").forEach((row, index) => {
    if (
      row.start_date &&
      row.target_date &&
      validDate(row.start_date) &&
      validDate(row.target_date) &&
      Date.parse(row.target_date) < Date.parse(row.start_date)
    ) {
      result.production_schedules.errors.push(
        `Row ${index + 2}: target date cannot precede start date.`,
      );
    }
  });

// Suppliers
  requiredCheck("suppliers", ["supplier_id", "name"]);
  duplicateCheck("suppliers", "supplier_id", "Supplier ID");
  duplicateCheck("suppliers", "name", "Supplier name");

  // Purchase Orders
  requiredCheck("purchase_orders", ["id", "po_number", "supplier_id", "order_date"]);
  duplicateCheck("purchase_orders", "id", "Purchase order ID");
  duplicateCheck("purchase_orders", "po_number", "PO number");
  enumCheck("purchase_orders", "status", [
    "Draft", "Pending", "Ordered", "Partially Received", "Received", "Cancelled",
  ]);
  dateCheck("purchase_orders", "order_date", true);
  dateCheck("purchase_orders", "expected_delivery_date");

  rows("purchase_orders").forEach((row, index) => {
    const orderDate = row.order_date?.trim();
    const expectedDate = row.expected_delivery_date?.trim();

    if (orderDate && expectedDate && validDate(orderDate) && validDate(expectedDate)
      && Date.parse(expectedDate) < Date.parse(orderDate)) {
      result.purchase_orders.errors.push(
        `Row ${index + 2}: expected delivery date cannot precede order date.`,
      );
    }
  });

  // Purchase Order Items
  requiredCheck("purchase_order_items", [
    "id", "purchase_order_id", "material_id",
    "ordered_quantity", "received_quantity", "unit_price",
  ]);
  duplicateCheck("purchase_order_items", "id", "Purchase order item ID");
  numericCheck("purchase_order_items", "ordered_quantity", { min: 0.0000001 });
  numericCheck("purchase_order_items", "received_quantity", { min: 0 });
  numericCheck("purchase_order_items", "unit_price", { min: 0 });

  const purchaseItemPairs = new Set<string>();

  rows("purchase_order_items").forEach((row, index) => {
    const poId = row.purchase_order_id?.trim().toLowerCase();
    const materialId = row.material_id?.trim().toLowerCase();
    const ordered = numeric(row.ordered_quantity);
    const received = numeric(row.received_quantity);

    if (ordered !== null && received !== null && received > ordered) {
      result.purchase_order_items.errors.push(
        `Row ${index + 2}: received quantity cannot exceed ordered quantity.`,
      );
    }

    if (poId && materialId) {
      const pair = `${poId}::${materialId}`;
      if (purchaseItemPairs.has(pair)) {
        result.purchase_order_items.errors.push(
          `Row ${index + 2}: duplicate material "${row.material_id}" in purchase order "${row.purchase_order_id}".`,
        );
      }
      purchaseItemPairs.add(pair);
    }
  });

  // Purchase Order Receipts
  requiredCheck("purchase_order_receipts", [
    "id", "purchase_order_item_id", "quantity_received",
    "receipt_date", "inventory_transaction_id",
  ]);
  duplicateCheck("purchase_order_receipts", "id", "Receipt ID");
  duplicateCheck("purchase_order_receipts", "inventory_transaction_id", "Receipt transaction ID");
  numericCheck("purchase_order_receipts", "quantity_received", { min: 0.0000001 });
  dateCheck("purchase_order_receipts", "receipt_date", true);

  //   // Foreign-key checks only when the related dataset is present.
  const buyerIds = new Set(rows("buyers").map((row) => String(row.buyer_id ?? "").trim().toLowerCase()));
  const materialIds = new Set(rows("materials").map((row) => String(row.material_id ?? "").trim().toLowerCase()));
  const orderIds = new Set(rows("orders").map((row) => String(row.order_id ?? "").trim().toLowerCase()));

  if (grouped.has("buyers")) {
    rows("orders").forEach((row, index) => {
      const buyerId = row.buyer_id?.trim().toLowerCase();

      if (buyerId && !buyerIds.has(buyerId)) {
        result.orders.errors.push(
          `Row ${index + 2}: buyer ID "${row.buyer_id}" was not found in the imported Buyers dataset.`,
        );
      }
    });
  }

  if (grouped.has("orders")) {
    rows("production_entries").forEach((row, index) => {
      const orderId = row.order_id?.trim().toLowerCase();

      if (orderId && !orderIds.has(orderId)) {
        result.production_entries.errors.push(
          `Row ${index + 2}: order ID "${row.order_id}" was not found in the imported Orders dataset.`,
        );
      }
    });

    rows("production_schedules").forEach((row, index) => {
      const orderId = row.order_id?.trim().toLowerCase();

      if (orderId && !orderIds.has(orderId)) {
        result.production_schedules.errors.push(
          `Row ${index + 2}: order ID "${row.order_id}" was not found in the imported Orders dataset.`,
        );
      }
    });
  }

  if (grouped.has("materials")) {
    rows("inventory_transactions").forEach((row, index) => {
      const materialId = row.material_id?.trim().toLowerCase();

      if (materialId && !materialIds.has(materialId)) {
        result.inventory_transactions.errors.push(
          `Row ${index + 2}: material ID "${row.material_id}" was not found in the imported Materials dataset.`,
        );
      }
    });
  }

  // Procurement foreign-key checks
  const supplierIds = new Set(
    rows("suppliers").map((row) => row.supplier_id?.trim().toLowerCase()),
  );
  const purchaseOrderIds = new Set(
    rows("purchase_orders").map((row) => row.id?.trim().toLowerCase()),
  );
  const purchaseItemIds = new Set(
    rows("purchase_order_items").map((row) => row.id?.trim().toLowerCase()),
  );
  const transactionRows = new Map(
    rows("inventory_transactions").map((row) => [
      row.transaction_id?.trim().toLowerCase(),
      row,
    ]),
  );

  if (grouped.has("suppliers")) {
    rows("purchase_orders").forEach((row, index) => {
      const id = row.supplier_id?.trim().toLowerCase();
      if (id && !supplierIds.has(id)) {
        result.purchase_orders.errors.push(
          `Row ${index + 2}: supplier ID "${row.supplier_id}" was not found.`,
        );
      }
    });
  }

  if (grouped.has("purchase_orders")) {
    rows("purchase_order_items").forEach((row, index) => {
      const id = row.purchase_order_id?.trim().toLowerCase();
      if (id && !purchaseOrderIds.has(id)) {
        result.purchase_order_items.errors.push(
          `Row ${index + 2}: purchase order "${row.purchase_order_id}" was not found.`,
        );
      }
    });
  }

  if (grouped.has("materials")) {
    rows("purchase_order_items").forEach((row, index) => {
      const id = row.material_id?.trim().toLowerCase();
      if (id && !materialIds.has(id)) {
        result.purchase_order_items.errors.push(
          `Row ${index + 2}: material "${row.material_id}" was not found.`,
        );
      }
    });
  }

  if (grouped.has("purchase_order_items")) {
    rows("purchase_order_receipts").forEach((row, index) => {
      const id = row.purchase_order_item_id?.trim().toLowerCase();
      if (id && !purchaseItemIds.has(id)) {
        result.purchase_order_receipts.errors.push(
          `Row ${index + 2}: purchase order item "${row.purchase_order_item_id}" was not found.`,
        );
      }
    });
  }

  if (grouped.has("inventory_transactions")) {
    rows("purchase_order_receipts").forEach((row, index) => {
      const id = row.inventory_transaction_id?.trim().toLowerCase();
      if (id && !transactionRows.has(id)) {
        result.purchase_order_receipts.errors.push(
          `Row ${index + 2}: inventory transaction "${row.inventory_transaction_id}" was not found.`,
        );
      }
    });
  }

  // Receipt totals must match PO item received quantities and linked Stock In transactions.
  const receiptTotals = new Map<string, number>();
  const purchaseItemsById = new Map(
    rows("purchase_order_items").map((row) => [
      row.id?.trim().toLowerCase(), row,
    ]),
  );

  rows("purchase_order_receipts").forEach((row, index) => {
    const itemId = row.purchase_order_item_id?.trim().toLowerCase();
    const transactionId = row.inventory_transaction_id?.trim().toLowerCase();
    const quantity = numeric(row.quantity_received);
    const item = itemId ? purchaseItemsById.get(itemId) : undefined;
    const transaction = transactionId ? transactionRows.get(transactionId) : undefined;

    if (itemId && quantity !== null) {
      receiptTotals.set(itemId, (receiptTotals.get(itemId) ?? 0) + quantity);
    }

    if (item && transaction) {
      if (transaction.transaction_type?.trim().toLowerCase() !== "stock in") {
        result.purchase_order_receipts.errors.push(
          `Row ${index + 2}: linked inventory transaction must be Stock In.`,
        );
      }

      if (
        transaction.material_id?.trim().toLowerCase() !==
        item.material_id?.trim().toLowerCase()
      ) {
        result.purchase_order_receipts.errors.push(
          `Row ${index + 2}: receipt material does not match inventory transaction material.`,
        );
      }

      const transactionQuantity = numeric(transaction.quantity);
      if (
        quantity !== null && transactionQuantity !== null &&
        Math.abs(quantity - transactionQuantity) > 0.000001
      ) {
        result.purchase_order_receipts.errors.push(
          `Row ${index + 2}: receipt quantity does not match inventory transaction quantity.`,
        );
      }
    }
  });

  rows("purchase_order_items").forEach((row, index) => {
    const id = row.id?.trim().toLowerCase();
    const received = numeric(row.received_quantity);
    const total = id ? receiptTotals.get(id) ?? 0 : 0;

    if (received !== null && Math.abs(received - total) > 0.000001) {
      result.purchase_order_items.errors.push(
        `Row ${index + 2}: received quantity (${received}) does not match receipt total (${total}).`,
      );
    }
  });

  //   // Detect schedule uniqueness collisions in the imported data.
  const schedulePairs = new Set<string>();

  rows("production_schedules").forEach((row, index) => {
    const pair = `${String(row.order_id ?? "").trim().toLowerCase()}::${String(row.stage ?? "").trim().toLowerCase()}`;

    if (!row.order_id?.trim() || !row.stage?.trim()) return;

    if (schedulePairs.has(pair)) {
      result.production_schedules.errors.push(
        `Row ${index + 2}: duplicate schedule for order "${row.order_id}" and stage "${row.stage}".`,
      );
    }

    schedulePairs.add(pair);
  });

  // Compare material snapshots against the signed inventory ledger.
  if (grouped.has("materials") && grouped.has("inventory_transactions")) {
    const ledger = new Map<string, number>();

    rows("inventory_transactions").forEach((row) => {
      const id = String(row.material_id ?? "").trim().toLowerCase();
      const quantity = numeric(row.quantity);

      if (quantity === null || !id) return;

      const signed = String(row.transaction_type ?? "").toLowerCase() === "stock out"
        ? -quantity
        : quantity;

      ledger.set(id, (ledger.get(id) ?? 0) + signed);
    });

    rows("materials").forEach((row, index) => {
      const id = String(row.material_id ?? "").trim().toLowerCase();
      const snapshot = numeric(row.current_stock);
      const balance = ledger.get(id);

      if (snapshot !== null && balance !== undefined && Math.abs(snapshot - balance) > 0.000001) {
        result.materials.warnings.push(
          `Row ${index + 2}: current stock snapshot ${snapshot} differs from imported ledger balance ${balance}.`,
        );
      }
    });
  }

  // Historical production events are preserved; aggregate quantities are warnings only.
  if (grouped.has("orders") && grouped.has("production_entries")) {
    const targets = new Map<string, number>();
    const totals = new Map<string, number>();

    rows("orders").forEach((row) => {
      const quantity = numeric(row.quantity);
      if (quantity !== null) targets.set(String(row.order_id ?? "").trim().toLowerCase(), quantity);
    });

    rows("production_entries").forEach((row) => {
      const id = String(row.order_id ?? "").trim().toLowerCase();
      const quantity = numeric(row.completed_quantity);

      if (quantity !== null) totals.set(id, (totals.get(id) ?? 0) + quantity);
    });

    rows("orders").forEach((row, index) => {
      const id = String(row.order_id ?? "").trim().toLowerCase();
      const target = targets.get(id);
      const total = totals.get(id);

      if (target !== undefined && total !== undefined && total > target) {
        result.orders.warnings.push(
          `Row ${index + 2}: production event aggregate ${total} exceeds order quantity ${target}. Historical records will be preserved.`,
        );
      }
    });
  }

  return result;
}

export default function FactoryDatasetImport() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [parsedDatasets, setParsedDatasets] = useState<ParsedDataset[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [importResult, setImportResult] = useState<DatasetImportSummary | null>(null);
  const [showWarnings, setShowWarnings] = useState(false);

  const datasetGroups = useMemo<DatasetGroup[]>(() => {
    const groups = new Map<DatasetType, DatasetGroup>();

    for (const dataset of parsedDatasets) {
      const existing = groups.get(dataset.type);

      if (existing) {
        existing.rows.push(...dataset.rows);
        existing.sources.push(`${dataset.sourceFile} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· ${dataset.sheetName}`);
      } else {
        groups.set(dataset.type, {
          type: dataset.type,
          rows: [...dataset.rows],
          sources: [`${dataset.sourceFile} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· ${dataset.sheetName}`],
        });
      }
    }

    return Array.from(groups.values());
  }, [parsedDatasets]);

  const validationResults = validateDatasetGroups(datasetGroups);

  const totalErrors = datasetGroups.reduce(
    (total, group) => total + validationResults[group.type].errors.length,
    0,
  );

  const totalWarnings = datasetGroups.reduce(
    (total, group) => total + validationResults[group.type].warnings.length,
    0,
  );

  const importableRows = datasetGroups.reduce(
    (total, group) => total + group.rows.length,
    0,
  );
  const requiredDatasetTypes: DatasetType[] = [
    "buyers",
    "workers",
    "machines",
    "materials",
    "orders",
    "production_entries",
    "inventory_transactions",
    "production_schedules",
    "suppliers",
    "purchase_orders",
    "purchase_order_items",
    "purchase_order_receipts",  ];

  const getRows = (type: DatasetType): DatasetRow[] =>
    datasetGroups.find((group) => group.type === type)?.rows ?? [];

  const allDatasetsPresent = requiredDatasetTypes.every(
    (type) => getRows(type).length > 0,
  );

  const canImport = allDatasetsPresent && totalErrors === 0;

  const readFiles = async (files: File[]) => {
    if (!files.length) return;

    setLoading(true);
    setError("");
    setImportResult(null);
    setParsedDatasets([]);
    setFileName(files.map((file) => file.name).join(", "));

    try {
      const parsed = await parseDatasetFiles(files);

      if (!parsed.length) {
        throw new Error(
          "No supported dataset was detected. Check the file format, sheet names and column headers.",
        );
      }

      setParsedDatasets(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setFileName("");
      setParsedDatasets([]);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!canImport || loading) return;

    setLoading(true);
    setError("");
    setImportResult(null);

    try {
      const result = await invoke<DatasetImportSummary>("import_factory_dataset", {
        buyers: getRows("buyers"),
        workers: getRows("workers"),
        machines: getRows("machines"),
        materials: getRows("materials"),
        orders: getRows("orders"),
        productionEntries: getRows("production_entries"),
        inventoryTransactions: getRows("inventory_transactions"),
        productionSchedules: getRows("production_schedules"),
        suppliers: getRows("suppliers"),
        purchaseOrders: getRows("purchase_orders"),
        purchaseOrderItems: getRows("purchase_order_items"),
        purchaseOrderReceipts: getRows("purchase_order_receipts"),      });

      setImportResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setFileName("");
    setParsedDatasets([]);
    setError("");
    setImportResult(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  return (
    <div className="settings-module">
      <section className="panel dataset-upload-panel">
        <div className="panel-heading">
          <div>
            <h2>Factory Dataset</h2>
            <p>Import multiple factory data files or a ZIP archive in one step.</p>
          </div>
          <div className="dataset-file-icon"><FileSpreadsheet size={20} /></div>
        </div>

        <div className="dataset-upload-area">
          <div className="dataset-upload-icon"><Upload size={22} /></div>
          <strong>Upload your factory dataset</strong>
          <p>Choose one or more ZIP, Excel or CSV files.</p>
          <input
            ref={fileInput}
            type="file"
            accept=".zip,.xlsx,.xls,.csv"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              void readFiles(files);
              event.currentTarget.value = "";
            }}
          />
          <button
            className="button button-primary"
            onClick={() => fileInput.current?.click()}
            disabled={loading}
          >
            <Upload size={15} /> {loading ? "Reading datasets..." : "Choose datasets"}
          </button>
          <small>
            ZIP archives can contain multiple CSV and Excel files. Excel workbooks can contain multiple sheets.
          </small>
        </div>

        {fileName && (
          <div className="dataset-selected-file">
            <FileSpreadsheet size={17} />
            <span>{fileName}</span>
            <button className="icon-button" onClick={reset} aria-label="Remove datasets">
              <X size={16} />
            </button>
          </div>
        )}

        {error && (
          <div className="dataset-alert dataset-alert-error">
            <AlertCircle size={16} /> {error}
          </div>
        )}
      </section>

      {datasetGroups.length > 0 && (
        <>
          <div className="dataset-section-heading">
            <div>
              <h2>Dataset preview</h2>
              <p>Review detected records before importing supported data.</p>
            </div>
          </div>

          <div className="dataset-summary-grid">
            {datasetGroups.map((group) => (
              <div className="panel dataset-summary-card" key={group.type}>
                {group.type === "workers" ? (
                  <Users size={19} />
                ) : group.type === "machines" ? (
                  <Wrench size={19} />
                ) : (
                  <FileSpreadsheet size={19} />
                )}
                <span>{datasetLabels[group.type]}</span>
                <strong>{group.rows.length}</strong>
              </div>
            ))}
            <div className="panel dataset-summary-card">
              {totalErrors ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}
              <span>Validation errors</span>
              <strong>{totalErrors}</strong>
            </div>
            <button
  type="button"
  className="panel dataset-summary-card"
  onClick={() => setShowWarnings((current) => !current)}
  disabled={totalWarnings === 0}
  aria-expanded={showWarnings}
>
  <AlertCircle size={19} />
  <span>Validation warnings</span>
  <strong>{totalWarnings}</strong>
  <small>{showWarnings ? "Hide details" : "View details"}</small>
</button>
            <div className="panel dataset-summary-card">
              <FileSpreadsheet size={19} />
              <span>Datasets detected</span>
              <strong>{datasetGroups.length} / 12</strong>
            </div>
          </div>
          {showWarnings && totalWarnings > 0 && (
  <section className="panel dataset-warning-details">
    <div className="dataset-preview-heading">
      <div>
        <h3>Validation Warning Details</h3>
        <p>{totalWarnings} warnings across detected datasets</p>
      </div>
      <button
        type="button"
        className="button button-secondary"
        onClick={() => setShowWarnings(false)}
      >
        <X size={14} />
        Close
      </button>
    </div>

    {datasetGroups.map((group) => {
      const warnings = validationResults[group.type].warnings;

      if (warnings.length === 0) return null;

      return (
        <div key={group.type} className="dataset-warning-group">
          <h4>
            {datasetLabels[group.type]} ({warnings.length})
          </h4>

          {warnings.map((warning, index) => (
            <p key={index}>
              <AlertCircle size={13} />
              {warning}
            </p>
          ))}
        </div>
      );
    })}
  </section>
)}


          {importableRows > 0 ? (
            <div className="dataset-import-footer panel">
              <div>
                <strong>
                  {canImport ? "All factory datasets ready for import" : "Fix validation issues first"}
                </strong>
                <p>
                  All 12 required datasets will be imported together. Existing records will not be automatically deleted.
                  Existing records will not be automatically deleted.
                </p>
              </div>
              <button
                className="button button-primary"
                onClick={handleImport}
                disabled={!canImport || loading}
              >
                {loading ? "Importing..." : "Import all datasets"}
              </button>
            </div>
          ) : (
            <div className="dataset-import-footer panel">
              <div>
                <strong>Datasets parsed successfully</strong>
                <p>
                  No complete factory dataset was detected. Add all 12 required datasets to enable import.
                </p>
              </div>
            </div>
          )}

          {importResult && (
            <div className="dataset-alert dataset-alert-success">
              <CheckCircle2 size={16} />
              <div>
                <strong>Dataset imported successfully.</strong>
                <p>Buyers: {importResult.buyers_added} added, {importResult.buyers_skipped} unchanged.</p>
                <p>Workers: {importResult.workers_added} added, {importResult.workers_skipped} unchanged.</p>
                <p>Machines: {importResult.machines_added} added, {importResult.machines_skipped} unchanged.</p>
                <p>Materials: {importResult.materials_added} added, {importResult.materials_skipped} unchanged.</p>
                <p>Orders: {importResult.orders_added} added, {importResult.orders_skipped} unchanged.</p>
                <p>Production entries: {importResult.production_entries_added} added, {importResult.production_entries_skipped} unchanged.</p>
                <p>Inventory transactions: {importResult.inventory_transactions_added} added, {importResult.inventory_transactions_skipped} unchanged.</p>
                <p>Production schedules: {importResult.production_schedules_added} added, {importResult.production_schedules_skipped} unchanged.</p>
                <p>Suppliers: {importResult.suppliers_added} added, {importResult.suppliers_skipped} unchanged.</p>
                <p>Purchase orders: {importResult.purchase_orders_added} added, {importResult.purchase_orders_skipped} unchanged.</p>
                <p>Purchase order items: {importResult.purchase_order_items_added} added, {importResult.purchase_order_items_skipped} unchanged.</p>
                <p>Purchase order receipts: {importResult.purchase_order_receipts_added} added, {importResult.purchase_order_receipts_skipped} unchanged.</p>                <p>Database backup: {importResult.backup_file}</p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}




