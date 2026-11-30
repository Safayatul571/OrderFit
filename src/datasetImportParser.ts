import { unzipSync } from "fflate";
import * as XLSX from "xlsx";

export type DatasetType =
  | "workers"
  | "machines"
  | "buyers"
  | "materials"
  | "orders"
  | "production_entries"
  | "inventory_transactions"
  | "production_schedules"
  | "suppliers"
  | "purchase_orders"
  | "purchase_order_items"
  | "purchase_order_receipts";

export type ParsedDataset = {
  id: string;
  type: DatasetType;
  sourceFile: string;
  sheetName: string;
  rows: Record<string, string>[];
  sourceHeaders: string[];
};

const MAX_ZIP_ENTRIES = 500;
const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;

const definitions: Record<
  DatasetType,
  { names: string[]; required: string[][]; aliases: Record<string, string[]> }
> = {
  workers: {
    names: ["workers", "employees", "employee", "staff"],
    required: [["employee_code", "employee code", "employee id", "staff id"]],
    aliases: {
      employee_code: ["employee_code", "employee code", "employee id", "staff id", "id"],
      name: ["name", "employee name", "worker name", "full name"],
      phone: ["phone", "phone number", "mobile", "contact"],
      address: ["address", "present address"],
      designation: ["designation", "position", "job title"],
      department: ["department", "section"],
      skills: ["skills", "skill", "expertise"],
      joining_date: ["joining_date", "joining date", "join date"],
      status: ["status", "employment status"],
      daily_capacity: ["daily_capacity", "daily capacity"],
      salary: ["salary", "monthly salary"],
      shift: ["shift", "work shift"],
      notes: ["notes", "remarks"],
    },
  },
  machines: {
    names: ["machines", "machine"],
    required: [["machine_code", "machine code", "machine id"]],
    aliases: {
      machine_code: ["machine_code", "machine code", "machine id", "code", "id"],
      name: ["name", "machine name"],
      machine_type: ["machine_type", "machine type", "type"],
      brand: ["brand", "manufacturer"],
      model: ["model", "model number"],
      department: ["department", "section"],
      location: ["location", "floor", "position"],
      capacity_per_hour: ["capacity_per_hour", "capacity per hour", "hourly capacity"],
      capacity_per_day: ["capacity_per_day", "capacity per day", "daily capacity"],
      capacity_unit: ["capacity_unit", "capacity unit", "unit"],
      status: ["status", "machine status"],
      purchase_date: ["purchase_date", "purchase date"],
      last_maintenance_date: ["last_maintenance_date", "last maintenance date"],
      next_maintenance_date: ["next_maintenance_date", "next maintenance date", "maintenance_due"],
      notes: ["notes", "remarks"],
    },
  },
  buyers: {
    names: ["buyers", "buyer", "customers", "customer"],
    required: [["buyer_id", "buyer id"]],
    aliases: {
      buyer_id: ["buyer_id", "buyer id", "id"],
      name: ["buyer_name", "buyer name", "name", "company name"],
      contact_person: ["contact_person", "contact person"],
      email: ["email", "contact_email", "contact email"],
      phone: ["phone", "contact_phone", "contact phone"],
      country: ["country"],
      address: ["address"],
      notes: ["notes", "remarks"],
    },
  },
  materials: {
    names: ["materials", "material", "raw materials"],
    required: [["material_id", "material id"]],
    aliases: {
      material_id: ["material_id", "material id", "id"],
      sku: ["sku", "material_code", "material code"],
      name: ["name", "material name"],
      category: ["category", "material category"],
      unit: ["unit", "measurement unit"],
      minimum_stock: ["minimum_stock", "minimum stock", "reorder level"],
      current_stock: ["current_stock", "current stock", "stock"],
      notes: ["notes", "remarks"],
    },
  },
  orders: {
    names: ["orders", "order"],
    required: [["order_id", "order id"]],
    aliases: {
      order_id: ["order_id", "order id", "id"],
      buyer_id: ["buyer_id", "buyer id"],
      buyer: ["buyer", "buyer_name", "buyer name"],
      product: ["product", "product name", "garment"],
      quantity: ["quantity", "order quantity"],
      order_date: ["order_date", "order date"],
      due: ["due", "due_date", "due date", "delivery date"],
      status: ["status", "order status"],
      progress: ["progress", "completion", "completion percent"],
      unit_price: ["unit_price", "unit price", "price"],
      notes: ["notes", "remarks"],
    },
  },
  production_entries: {
    names: ["production_entries", "production entries", "production", "production records"],
    required: [["production_id", "production id"]],
    aliases: {
      production_id: ["production_id", "production id", "id"],
      order_id: ["order_id", "order id"],
      stage: ["stage", "production stage"],
      completed_quantity: ["completed_quantity", "completed quantity", "quantity"],
      production_date: ["production_date", "production date", "date"],
      notes: ["notes", "remarks"],
    },
  },
  inventory_transactions: {
    names: ["inventory_transactions", "inventory transactions", "transactions", "stock transactions"],
    required: [["transaction_id", "transaction id"]],
    aliases: {
      transaction_id: ["transaction_id", "transaction id", "id"],
      material_id: ["material_id", "material id"],
      transaction_type: ["transaction_type", "transaction type", "type"],
      quantity: ["quantity", "quantity_change", "quantity change"],
      transaction_date: ["transaction_date", "transaction date", "date"],
      reference: ["reference", "reference number"],
      notes: ["notes", "remarks"],
    },
  },
  production_schedules: {
    names: ["production_schedules", "production schedules", "schedules", "schedule"],
    required: [["schedule_id", "schedule id"]],
    aliases: {
      schedule_id: ["schedule_id", "schedule id", "id"],
      order_id: ["order_id", "order id"],
      stage: ["stage", "production stage"],
      start_date: ["start_date", "planned_start", "planned start", "start date"],
      target_date: ["target_date", "planned_end", "planned end", "end date"],
      assigned_workers: ["assigned_workers", "assigned workers", "worker count"],
      assigned_machines: ["assigned_machines", "assigned machines", "machine count"],
      notes: ["notes", "remarks"],
    },
  },
  suppliers: {
    names: ["suppliers", "supplier", "vendors", "vendor"],
    required: [["supplier_id", "supplier id"]],
    aliases: {
      supplier_id: ["supplier_id", "supplier id", "id"],
      name: ["name", "supplier name", "vendor name"],
      contact_person: ["contact_person", "contact person", "contact"],
      phone: ["phone", "telephone", "mobile"],
      email: ["email", "email address"],
      address: ["address", "location"],
      notes: ["notes", "remarks"],
    },
  },
  purchase_orders: {
    names: ["purchase_orders", "purchase orders", "purchase order", "pos"],
    required: [["po_number", "po number", "purchase order number"]],
    aliases: {
      id: ["id", "purchase_order_id", "purchase order id"],
      po_number: ["po_number", "po number", "purchase order number"],
      supplier_id: ["supplier_id", "supplier id"],
      order_date: ["order_date", "order date", "date"],
      expected_delivery_date: ["expected_delivery_date", "expected delivery date", "delivery date"],
      status: ["status", "po status"],
      notes: ["notes", "remarks"],
    },
  },
  purchase_order_items: {
    names: ["purchase_order_items", "purchase order items", "po items"],
    required: [["id", "item_id", "purchase_order_item_id"]],
    aliases: {
      id: ["id", "item_id", "item id", "purchase_order_item_id"],
      purchase_order_id: ["purchase_order_id", "purchase order id", "po id"],
      material_id: ["material_id", "material id"],
      ordered_quantity: ["ordered_quantity", "ordered quantity", "quantity"],
      received_quantity: ["received_quantity", "received quantity"],
      unit_price: ["unit_price", "unit price", "price"],
    },
  },
  purchase_order_receipts: {
    names: ["purchase_order_receipts", "purchase order receipts", "po receipts", "receipts"],
    required: [["id", "receipt_id", "purchase_order_receipt_id"]],
    aliases: {
      id: ["id", "receipt_id", "receipt id", "purchase_order_receipt_id"],
      purchase_order_item_id: ["purchase_order_item_id", "purchase order item id", "po item id"],
      quantity_received: ["quantity_received", "quantity received", "received quantity"],
      receipt_date: ["receipt_date", "receipt date", "date"],
      inventory_transaction_id: ["inventory_transaction_id", "inventory transaction id", "transaction id"],
      notes: ["notes", "remarks"],
    },
  },
};

function normalize(value: unknown): string {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function detectDataset(
  headers: string[],
  sheetName: string,
  sourceFile: string,
): DatasetType | null {
  const normalizedHeaders = new Set(headers.map(normalize));
  const normalizedSheetName = normalize(sheetName);

  const datasetTypes = Object.keys(definitions) as DatasetType[];

  const headerMatches = datasetTypes.filter((type) =>
    definitions[type].required.some((group) =>
      group.some((candidate) => normalizedHeaders.has(normalize(candidate))),
    ),
  );

  // A unique primary-identifier match is sufficient.
  if (headerMatches.length === 1) return headerMatches[0];

  // When foreign keys create multiple matches, use the source filename.
  const fileName = sourceFile
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.(csv|xlsx|xls)$/i, "") ?? "";

  const normalizedFileName = normalize(fileName);

  const fileMatches = datasetTypes.filter((type) =>
    definitions[type].names.some(
      (candidate) => normalize(candidate) === normalizedFileName,
    ),
  );

  const matchingFileAndHeader = fileMatches.filter((type) =>
    headerMatches.includes(type),
  );

  if (matchingFileAndHeader.length === 1) {
    return matchingFileAndHeader[0];
  }

  // Excel sheet names remain a fallback when headers are not ambiguous.
  if (headerMatches.length > 1) return null;

  const sheetMatches = datasetTypes.filter((type) =>
    definitions[type].names.some(
      (candidate) => normalize(candidate) === normalizedSheetName,
    ),
  );

  return sheetMatches.length === 1 ? sheetMatches[0] : null;
}
function mapRows(
  source: Record<string, unknown>[],
  type: DatasetType,
): Record<string, string>[] {
  const aliases = definitions[type].aliases;

  return source.map((sourceRow) => {
    const normalized = new Map(
      Object.entries(sourceRow).map(([key, value]) => [
        normalize(key),
        String(value ?? "").trim(),
      ]),
    );

    const mapped: Record<string, string> = {};

    for (const [field, names] of Object.entries(aliases)) {
      const match = names.find((name) => normalized.has(normalize(name)));
      if (match) mapped[field] = normalized.get(normalize(match)) ?? "";
    }

    return mapped;
  });
}

async function parseSpreadsheet(
  bytes: Uint8Array,
  sourceFile: string,
): Promise<ParsedDataset[]> {
  const workbook = XLSX.read(bytes, {
    type: "array",
    cellDates: false,
    raw: false,
  });

  const results: ParsedDataset[] = [];

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const source = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      worksheet,
      { defval: "", raw: false },
    );

    if (!source.length) continue;

    const headers = Object.keys(source[0]);
    const type = detectDataset(headers, sheetName, sourceFile);
    if (!type) continue;

    results.push({
      id: `${sourceFile}::${sheetName}::${type}`,
      type,
      sourceFile,
      sheetName,
      rows: mapRows(source, type),
      sourceHeaders: headers,
    });
  }

  return results;
}

export async function parseDatasetFiles(
  files: File[],
): Promise<ParsedDataset[]> {
  const results: ParsedDataset[] = [];
  let totalExtractedBytes = 0;

  for (const file of files) {
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith(".zip")) {
      const archive = unzipSync(fileBytes);
      const entries = Object.entries(archive).filter(
        ([name, data]) =>
          !name.endsWith("/") &&
          !name.split("/").some((part) => part.startsWith("__MACOSX")) &&
          !name.split("/").pop()?.startsWith(".") &&
          /\.(csv|xlsx|xls)$/i.test(name) &&
          data.length > 0,
      );

      if (entries.length > MAX_ZIP_ENTRIES) {
        throw new Error(
          `${file.name}: ZIP contains too many supported files (maximum ${MAX_ZIP_ENTRIES}).`,
        );
      }

      for (const [entryName, data] of entries) {
        totalExtractedBytes += data.length;

        if (totalExtractedBytes > MAX_UNCOMPRESSED_BYTES) {
          throw new Error("The selected archives exceed the 100 MB extraction limit.");
        }

        const parsed = await parseSpreadsheet(
          data,
          `${file.name} / ${entryName}`,
        );
        results.push(...parsed);
      }

      continue;
    }

    if (/\.(csv|xlsx|xls)$/i.test(file.name)) {
      totalExtractedBytes += fileBytes.length;

      if (totalExtractedBytes > MAX_UNCOMPRESSED_BYTES) {
        throw new Error("The selected files exceed the 100 MB processing limit.");
      }

      const parsed = await parseSpreadsheet(fileBytes, file.name);
      results.push(...parsed);
    }
  }

  return results;
}
