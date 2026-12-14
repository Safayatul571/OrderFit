use std::collections::{HashMap, HashSet};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::{RngCore, rngs::OsRng};
use sha2::{Digest, Sha256};

// Public user information returned to the frontend.
// Never include password hashes in this structure.
#[derive(Debug, Serialize, Deserialize, Clone)]
struct AuthUser {
    id: String,
    name: String,
    email: String,
    role: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct ManagedUser {
    id: String,
    name: String,
    email: String,
    role: String,
    created_at: String,
}

// Generate a cryptographically random ID.
fn generate_secure_id(prefix: &str) -> Result<String, String> {
    let mut random_bytes = [0u8; 16];

    OsRng
        .try_fill_bytes(&mut random_bytes)
        .map_err(|e| format!("Could not generate secure ID: {e}"))?;

    let random_hex: String = random_bytes
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();

    Ok(format!("{prefix}-{random_hex}"))
}

// Hash a password using Argon2 with a randomly generated salt.
fn hash_password(password: &str) -> Result<String, String> {
    let mut rng = OsRng;
    let salt = SaltString::generate(&mut rng);

    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| format!("Password hashing failed: {e}"))
}

// Verify a password against its stored Argon2 hash.
fn verify_password(password: &str, stored_hash: &str) -> Result<bool, String> {
    let parsed_hash = PasswordHash::new(stored_hash)
        .map_err(|e| format!("Stored password hash is invalid: {e}"))?;

    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed_hash)
        .is_ok())
}

// Generate a cryptographically random session token.
fn generate_session_token() -> Result<String, String> {
    let mut random_bytes = [0u8; 32];

    OsRng
        .try_fill_bytes(&mut random_bytes)
        .map_err(|e| format!("Could not generate session token: {e}"))?;

    Ok(URL_SAFE_NO_PAD.encode(random_bytes))
}

// Store only the SHA-256 hash of a session token in SQLite.
fn hash_session_token(token: &str) -> String {
    let digest = Sha256::digest(token.as_bytes());

    digest
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
// Save the session token in Windows Credential Manager.
fn save_session_token(token: &str) -> Result<(), String> {
    let entry = keyring::Entry::new("OrderFit", "session")
        .map_err(|e| format!("Could not access secure storage: {e}"))?;

    entry
        .set_password(token)
        .map_err(|e| format!("Could not save session securely: {e}"))
}

// Read the saved session token from Windows Credential Manager.
fn load_session_token() -> Result<Option<String>, String> {
    let entry = keyring::Entry::new("OrderFit", "session")
        .map_err(|e| format!("Could not access secure storage: {e}"))?;

    match entry.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Could not read saved session: {e}")),
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct OrderReportSummary {
    total_orders: i64,
    active_orders: i64,
    completed_orders: i64,
    at_risk_orders: i64,
    average_progress: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct ProductionStageSummary {
    stage: String,
    record_count: i64,
    completed_quantity: i64,
}

#[derive(Debug, Serialize, Deserialize)]
struct InventoryReportSummary {
    total_materials: i64,
    low_stock_materials: i64,
    out_of_stock_materials: i64,
}

#[derive(Debug, Serialize, Deserialize)]
struct ProcurementReportSummary {
    total_purchase_orders: i64,
    open_purchase_orders: i64,
    received_purchase_orders: i64,
    ordered_value: f64,
    outstanding_value: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct MachineReportSummary {
    total_machines: i64,
    active_machines: i64,
    idle_machines: i64,
    maintenance_machines: i64,
    inactive_machines: i64,
    total_maintenance_cost: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct ReportsSummary {
    orders: OrderReportSummary,
    production_by_stage: Vec<ProductionStageSummary>,
    inventory: InventoryReportSummary,
    procurement: ProcurementReportSummary,
    machines: MachineReportSummary,
}
#[derive(Debug, Serialize, Deserialize)]
struct FactoryHealthReport {
    generated_at: String,
    overall_status: String,
    summary: ReportsSummary,
    overdue_order_count: i64,
    delayed_schedule_count: i64,
    late_purchase_order_count: i64,
    machine_attention_count: i64,
    order_issues: Vec<ReportOrderIssue>,
    production_schedules: Vec<ReportScheduleIssue>,
    material_issues: Vec<ReportMaterialIssue>,
    late_purchase_orders: Vec<ReportPurchaseOrderIssue>,
    machine_issues: Vec<ReportMachineIssue>,
}

#[derive(Debug, Serialize, Deserialize)]
struct ReportOrderIssue {
    id: String,
    buyer: String,
    product: String,
    quantity: String,
    due: String,
    progress: i32,
    status: String,
    is_overdue: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct ReportScheduleIssue {
    id: String,
    order_id: String,
    buyer: String,
    product: String,
    stage: String,
    planned_quantity: i64,
    actual_quantity: i64,
    target_date: String,
    status: String,
    behind_plan: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct ReportMaterialIssue {
    id: String,
    sku: String,
    name: String,
    category: String,
    unit: String,
    current_stock: f64,
    minimum_stock: f64,
    is_out_of_stock: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct ReportPurchaseOrderIssue {
    id: String,
    po_number: String,
    supplier_name: String,
    expected_delivery_date: String,
    status: String,
    outstanding_value: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct ReportMachineIssue {
    id: String,
    machine_code: String,
    name: String,
    department: String,
    status: String,
    next_maintenance_date: String,
    attention_reason: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct Order {
    id: String,
    buyer: String,
    product: String,
    quantity: String,
    unit_price: f64,
    due: String,
    progress: i32,
    status: String,
    product_category: String,
    fabric_type: String,
    fabric_composition: String,
    fabric_gsm: Option<i32>,
    size_range: String,
    size_breakdown: String,

}

#[derive(Debug, Serialize, Deserialize)]
struct OrderImport {
    id: String,
    raw_message: String,
    extracted_data: String,
    status: String,
    order_id: Option<String>,
    created_at: String,
    updated_at: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct ProductionEntry {
    id: String,
    order_id: String,
    stage: String,
    completed_quantity: i64,
    production_date: String,
    notes: String,
    created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct ProductionControlStatus {
    order_id: String,
    status: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct ProductionSchedule {
    id: String,
    order_id: String,
    buyer: String,
    product: String,
    order_quantity: String,
    stage: String,
    planned_quantity: i64,
    actual_quantity: i64,
    start_date: String,
    target_date: String,
    status: String,
    notes: String,
    created_at: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct ScheduleWorkerAllocation {
    schedule_id: String,
    worker_id: String,
    employee_code: String,
    worker_name: String,
    designation: String,
    department: String,
    status: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct ScheduleMachineAllocation {
    schedule_id: String,
    machine_id: String,
    machine_code: String,
    machine_name: String,
    machine_type: String,
    department: String,
    capacity_per_hour: f64,
    capacity_unit: String,
    status: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct Material {
    id: String,
    sku: String,
    name: String,
    category: String,
    unit: String,
    minimum_stock: f64,
    current_stock: f64,
    notes: String,
    created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct ProductBomItem {
    id: String,
    material_id: String,
    material_name: String,
    sku: String,
    unit: String,
    quantity_per_unit: f64,
    current_stock: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct ProductBom {
    id: String,
    product_name: String,
    created_at: String,
    items: Vec<ProductBomItem>,
}

#[derive(Debug, Serialize, Deserialize)]
struct ConsumptionRuleItem {
    id: String,
    material_id: String,
    material_name: String,
    sku: String,
    unit: String,
    quantity_per_unit: f64,
    wastage_percent: f64,
}

#[derive(Debug, Serialize, Deserialize)]
struct ConsumptionRule {
    id: String,
    rule_name: String,
    product_category: String,
    fabric_type: String,
    fabric_composition: String,
    gsm_min: Option<i32>,
    gsm_max: Option<i32>,
    is_active: bool,
    created_at: String,
    items: Vec<ConsumptionRuleItem>,
}
#[derive(Debug, Deserialize)]
struct ProductBomItemInput {
    material_id: String,
    quantity_per_unit: f64,
}
#[derive(Debug, Deserialize)]
struct ProductBomImportInput {
    product_name: String,
    items: Vec<ProductBomItemInput>,
}
#[derive(Debug, Serialize, Deserialize)]
struct Machine {
    id: String,
    machine_code: String,
    name: String,
    machine_type: String,
    brand: String,
    model: String,
    department: String,
    location: String,
    capacity_per_hour: f64,
    capacity_unit: String,
    status: String,
    purchase_date: String,
    last_maintenance_date: String,
    next_maintenance_date: String,
    notes: String,
    created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct MachineMaintenance {
    id: String,
    machine_id: String,
    machine_code: String,
    machine_name: String,
    service_date: String,
    maintenance_type: String,
    description: String,
    cost: f64,
    next_service_date: String,
    performed_by: String,
    notes: String,
    created_at: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct Worker {
    id: String,
    employee_code: String,
    name: String,
    phone: String,
    address: String,
    designation: String,
    department: String,
    skills: String,
    joining_date: String,
    status: String,
    notes: String,
    created_at: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct Supplier {
    id: String,
    name: String,
    contact_person: String,
    phone: String,
    email: String,
    address: String,
    notes: String,
    created_at: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct MaterialSupplierPreference {
    material_id: String,
    material_name: String,
    material_sku: String,
    supplier_id: String,
    supplier_name: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct Buyer {
    id: String,
    name: String,
    contact_person: String,
    email: String,
    phone: String,
    country: String,
    address: String,
    notes: String,
    created_at: String,
}

// Inventory transaction history entry.
#[derive(Debug, Serialize, Deserialize)]
struct InventoryTransaction {
    id: String,
    material_id: String,
    material_name: String,
    sku: String,
    transaction_type: String,
    quantity_change: f64,
    transaction_date: String,
    reference: String,
    notes: String,
    created_at: String,
}
#[derive(Debug, Serialize, Deserialize)]
struct PurchaseOrder {
    id: String,
    po_number: String,
    supplier_id: String,
    supplier_name: String,
    order_date: String,
    expected_delivery_date: String,
    status: String,
    notes: String,
    total_amount: f64,
    created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct PurchaseOrderItem {
    id: String,
    purchase_order_id: String,
    material_id: String,
    material_name: String,
    sku: String,
    unit: String,
    ordered_quantity: f64,
    received_quantity: f64,
    unit_price: f64,
    subtotal: f64,
}

#[derive(Debug, Deserialize)]
struct PurchaseOrderItemInput {
    material_id: String,
    ordered_quantity: f64,
    unit_price: f64,
}
#[derive(Debug, Serialize, Deserialize)]
struct PurchaseOrderReceipt {
    id: String,
    purchase_order_item_id: String,
    material_id: String,
    material_name: String,
    quantity_received: f64,
    receipt_date: String,
    inventory_transaction_id: String,
    notes: String,
    created_at: String,
}
const PRODUCTION_STAGES: [&str; 4] = ["Cutting", "Sewing", "Finishing", "QC"];

fn database_connection(app: &AppHandle) -> Result<Connection, String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;

    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;

    let database_path = directory.join("orderfit.db");

    let connection = Connection::open(database_path).map_err(|e| e.to_string())?;

    // Enable foreign keys for every database connection.
    connection
        .execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|e| e.to_string())?;

    Ok(connection)
}

fn initialize_database(app: &AppHandle) -> Result<(), String> {
    let mut connection = database_connection(app)?;

    connection
        .execute(
            "CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                buyer TEXT NOT NULL,
                product TEXT NOT NULL,
                quantity TEXT NOT NULL,
                due TEXT NOT NULL,
                progress INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'On Track'
            )",
            [],
        )
        .map_err(|e| e.to_string())?;

    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS production_entries (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL,
                stage TEXT NOT NULL
                    CHECK(stage IN ('Cutting', 'Sewing', 'Finishing', 'QC')),
                completed_quantity INTEGER NOT NULL
                    CHECK(completed_quantity > 0),
                production_date TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(order_id)
                    REFERENCES orders(id)
                    ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS
                idx_production_entries_order_stage
            ON production_entries(order_id, stage);

            CREATE INDEX IF NOT EXISTS
                idx_production_entries_date
            ON production_entries(production_date);",
        )
        .map_err(|e| e.to_string())?;

    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS production_control_status (
                order_id TEXT PRIMARY KEY,
                status TEXT NOT NULL
                    CHECK(status IN ('Started', 'Stopped')),
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(order_id)
                    REFERENCES orders(id)
                    ON DELETE CASCADE
            );",
        )
        .map_err(|e| e.to_string())?;

    // Inventory materials and stock transaction history.
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS materials (
                id TEXT PRIMARY KEY,
                sku TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                unit TEXT NOT NULL,
                minimum_stock REAL NOT NULL DEFAULT 0
                    CHECK(minimum_stock >= 0),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS inventory_transactions (
                id TEXT PRIMARY KEY,
                material_id TEXT NOT NULL,
                transaction_type TEXT NOT NULL
                    CHECK(transaction_type IN (
                        'Stock In',
                        'Stock Out',
                        'Adjustment'
                    )),
                quantity_change REAL NOT NULL
                    CHECK(quantity_change != 0),
                transaction_date TEXT NOT NULL,
                reference TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(material_id)
                    REFERENCES materials(id)
                    ON DELETE RESTRICT
            );

            CREATE INDEX IF NOT EXISTS
                idx_inventory_transactions_material
            ON inventory_transactions(material_id);

            CREATE INDEX IF NOT EXISTS
                idx_inventory_transactions_date
            ON inventory_transactions(transaction_date);",
        )
        .map_err(|e| e.to_string())?;

    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS product_boms (
                id TEXT PRIMARY KEY,
                product_name TEXT NOT NULL COLLATE NOCASE UNIQUE,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS product_bom_items (
                id TEXT PRIMARY KEY,
                bom_id TEXT NOT NULL,
                material_id TEXT NOT NULL,
                quantity_per_unit REAL NOT NULL CHECK(quantity_per_unit > 0),
                UNIQUE(bom_id, material_id),
                FOREIGN KEY(bom_id) REFERENCES product_boms(id) ON DELETE CASCADE,
                FOREIGN KEY(material_id) REFERENCES materials(id) ON DELETE RESTRICT
            );

            CREATE INDEX IF NOT EXISTS idx_product_bom_items_bom
            ON product_bom_items(bom_id);

            CREATE INDEX IF NOT EXISTS idx_product_bom_items_material
            ON product_bom_items(material_id);

            CREATE TABLE IF NOT EXISTS suppliers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                contact_person TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS
                idx_suppliers_name
            ON suppliers(name);",
        )
        .map_err(|e| e.to_string())?;

    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS buyers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL COLLATE NOCASE UNIQUE,
                contact_person TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                country TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_buyers_name
                ON buyers(name);",
        )
        .map_err(|e| e.to_string())?;

    // Preserve existing order buyer names during migration.
    connection
        .execute(
            "INSERT OR IGNORE INTO buyers (id, name)
             SELECT
                'BUY-MIG-' || lower(hex(randomblob(8))),
                TRIM(buyer)
             FROM orders
             WHERE TRIM(buyer) <> ''
             GROUP BY TRIM(buyer) COLLATE NOCASE",
            [],
        )
        .map_err(|e| e.to_string())?;
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS workers (
                id TEXT PRIMARY KEY,
                employee_code TEXT NOT NULL COLLATE NOCASE UNIQUE,
                name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                designation TEXT NOT NULL DEFAULT '',
                department TEXT NOT NULL DEFAULT '',
                skills TEXT NOT NULL DEFAULT '',
                joining_date TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'Active'
                    CHECK(status IN ('Active', 'Inactive', 'On Leave')),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_workers_name
                ON workers(name);

            CREATE INDEX IF NOT EXISTS idx_workers_status
                ON workers(status);

            CREATE INDEX IF NOT EXISTS idx_workers_department
                ON workers(department);",
        )
        .map_err(|e| e.to_string())?;
    // Machine registry and maintenance history.
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS machines (
                id TEXT PRIMARY KEY,
                machine_code TEXT NOT NULL COLLATE NOCASE UNIQUE,
                name TEXT NOT NULL,
                machine_type TEXT NOT NULL,
                brand TEXT NOT NULL DEFAULT '',
                model TEXT NOT NULL DEFAULT '',
                department TEXT NOT NULL DEFAULT '',
                location TEXT NOT NULL DEFAULT '',
                capacity_per_hour REAL NOT NULL DEFAULT 0
                    CHECK(capacity_per_hour >= 0),
                capacity_unit TEXT NOT NULL DEFAULT 'pcs',
                status TEXT NOT NULL DEFAULT 'Active'
                    CHECK(status IN ('Active', 'Idle', 'Maintenance', 'Inactive')),
                purchase_date TEXT NOT NULL DEFAULT '',
                last_maintenance_date TEXT NOT NULL DEFAULT '',
                next_maintenance_date TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS idx_machines_name
                ON machines(name);

            CREATE INDEX IF NOT EXISTS idx_machines_status
                ON machines(status);

            CREATE INDEX IF NOT EXISTS idx_machines_department
                ON machines(department);

            CREATE TABLE IF NOT EXISTS machine_maintenance (
                id TEXT PRIMARY KEY,
                machine_id TEXT NOT NULL,
                service_date TEXT NOT NULL,
                maintenance_type TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                cost REAL NOT NULL DEFAULT 0 CHECK(cost >= 0),
                next_service_date TEXT NOT NULL DEFAULT '',
                performed_by TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(machine_id)
                    REFERENCES machines(id)
                    ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_machine_maintenance_machine
                ON machine_maintenance(machine_id);

            CREATE INDEX IF NOT EXISTS idx_machine_maintenance_date
                ON machine_maintenance(service_date);",
        )
        .map_err(|e| e.to_string())?;
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS purchase_orders (
                id TEXT PRIMARY KEY,
                po_number TEXT NOT NULL UNIQUE,
                supplier_id TEXT NOT NULL,
                order_date TEXT NOT NULL,
                expected_delivery_date TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'Draft'
                    CHECK(status IN (
                        'Draft',
                        'Pending',
                        'Ordered',
                        'Partially Received',
                        'Received',
                        'Cancelled'
                    )),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(supplier_id)
                    REFERENCES suppliers(id)
                    ON DELETE RESTRICT
            );

            CREATE TABLE IF NOT EXISTS purchase_order_items (
                id TEXT PRIMARY KEY,
                purchase_order_id TEXT NOT NULL,
                material_id TEXT NOT NULL,
                ordered_quantity REAL NOT NULL
                    CHECK(ordered_quantity > 0),
                received_quantity REAL NOT NULL DEFAULT 0
                    CHECK(received_quantity >= 0
                        AND received_quantity <= ordered_quantity),
                unit_price REAL NOT NULL
                    CHECK(unit_price >= 0),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(purchase_order_id)
                    REFERENCES purchase_orders(id)
                    ON DELETE CASCADE,
                FOREIGN KEY(material_id)
                    REFERENCES materials(id)
                    ON DELETE RESTRICT,
                UNIQUE(purchase_order_id, material_id)
            );

            CREATE TABLE IF NOT EXISTS purchase_order_receipts (
                id TEXT PRIMARY KEY,
                purchase_order_item_id TEXT NOT NULL,
                quantity_received REAL NOT NULL
                    CHECK(quantity_received > 0),
                receipt_date TEXT NOT NULL,
                inventory_transaction_id TEXT NOT NULL UNIQUE,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(purchase_order_item_id)
                    REFERENCES purchase_order_items(id)
                    ON DELETE RESTRICT,
                FOREIGN KEY(inventory_transaction_id)
                    REFERENCES inventory_transactions(id)
                    ON DELETE RESTRICT
            );

            CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier
                ON purchase_orders(supplier_id);

            CREATE INDEX IF NOT EXISTS idx_purchase_orders_status
                ON purchase_orders(status);

            CREATE INDEX IF NOT EXISTS idx_purchase_order_items_order
                ON purchase_order_items(purchase_order_id);

            CREATE INDEX IF NOT EXISTS idx_purchase_order_receipts_item
                ON purchase_order_receipts(purchase_order_item_id);",
        )
        .map_err(|e| e.to_string())?;
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS production_schedules (
                id TEXT PRIMARY KEY,
                order_id TEXT NOT NULL,
                stage TEXT NOT NULL
                    CHECK(stage IN ('Cutting', 'Sewing', 'Finishing', 'QC')),
                planned_quantity INTEGER NOT NULL CHECK(planned_quantity > 0),
                start_date TEXT NOT NULL,
                target_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Planned'
                    CHECK(status IN ('Planned', 'In Progress', 'Completed', 'Delayed')),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
                UNIQUE(order_id, stage)
            );

            CREATE INDEX IF NOT EXISTS idx_production_schedules_order
                ON production_schedules(order_id);
            CREATE INDEX IF NOT EXISTS idx_production_schedules_dates
                ON production_schedules(start_date, target_date);
            CREATE INDEX IF NOT EXISTS idx_production_schedules_status
                ON production_schedules(status);",
        )
        .map_err(|e| e.to_string())?;
    // Production schedule resource allocations.
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS production_schedule_workers (
                schedule_id TEXT NOT NULL,
                worker_id TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY(schedule_id, worker_id),
                FOREIGN KEY(schedule_id) REFERENCES production_schedules(id) ON DELETE CASCADE,
                FOREIGN KEY(worker_id) REFERENCES workers(id) ON DELETE RESTRICT
            );

            CREATE INDEX IF NOT EXISTS idx_schedule_workers_worker
                ON production_schedule_workers(worker_id);

            CREATE TABLE IF NOT EXISTS production_schedule_machines (
                schedule_id TEXT NOT NULL,
                machine_id TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY(schedule_id, machine_id),
                FOREIGN KEY(schedule_id) REFERENCES production_schedules(id) ON DELETE CASCADE,
                FOREIGN KEY(machine_id) REFERENCES machines(id) ON DELETE RESTRICT
            );

            CREATE INDEX IF NOT EXISTS idx_schedule_machines_machine
                ON production_schedule_machines(machine_id);",
        )
        .map_err(|e| e.to_string())?;
            // Authentication tables
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'Factory Manager'
                    CHECK(role IN ('Administrator', 'Factory Manager', 'Production Manager')),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS auth_sessions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_auth_sessions_user
                ON auth_sessions(user_id);

            CREATE INDEX IF NOT EXISTS idx_auth_sessions_expiry
                ON auth_sessions(expires_at);",
        )
            .map_err(|e| e.to_string())?;

    migrate_database(&mut connection)?;

    Ok(())
}

// Extract the numeric part from quantities such as "500 pcs".
fn parse_order_quantity(quantity: &str) -> Result<i64, String> {
    let digits: String = quantity
        .trim()
        .chars()
        .take_while(|character| character.is_ascii_digit())
        .collect();

    let value = digits
        .parse::<i64>()
        .map_err(|_| "Order quantity must start with a valid whole number.".to_string())?;

    if value <= 0 {
        return Err("Order quantity must be greater than zero.".into());
    }

    Ok(value)
}

fn validate_production_stage(stage: &str) -> Result<(), String> {
    if !PRODUCTION_STAGES.contains(&stage) {
        return Err("Invalid stage. Use Cutting, Sewing, Finishing or QC.".into());
    }

    Ok(())
}

fn validate_production_quantity(
    connection: &Connection,
    order_id: &str,
    stage: &str,
    completed_quantity: i64,
    excluded_entry_id: Option<&str>,
) -> Result<(), String> {
    if completed_quantity <= 0 {
        return Err("Completed quantity must be greater than zero.".into());
    }

    let order_quantity: String = connection
        .query_row(
            "SELECT quantity FROM orders WHERE id = ?1",
            params![order_id],
            |row| row.get(0),
        )
        .map_err(|_| "Order not found.".to_string())?;

    let target_quantity = parse_order_quantity(&order_quantity)?;

    // Allow non-increasing corrections to an existing legacy entry.
    let is_legacy_correction = if let Some(entry_id) = excluded_entry_id {
        let (old_order_id, old_stage, old_quantity): (String, String, i64) =
            connection
                .query_row(
                    "SELECT order_id, stage, completed_quantity
                     FROM production_entries WHERE id = ?1",
                    params![entry_id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
                )
                .map_err(|e| e.to_string())?;

        old_order_id == order_id
            && old_stage == stage
            && completed_quantity <= old_quantity
    } else {
        false
    };

    if is_legacy_correction {
        let next_stage = match stage {
            "Cutting" => Some("Sewing"),
            "Sewing" => Some("Finishing"),
            "Finishing" => Some("QC"),
            _ => None,
        };

        if let (Some(next_stage), Some(entry_id)) = (next_stage, excluded_entry_id) {
            let revised_quantity: i64 = connection
                .query_row(
                    "SELECT COALESCE(SUM(completed_quantity), 0)
                     FROM production_entries
                     WHERE order_id = ?1 AND stage = ?2 AND id != ?3",
                    params![order_id, stage, entry_id],
                    |row| row.get::<_, i64>(0),
                )
                .map_err(|e| e.to_string())?
                + completed_quantity;

            let next_quantity: i64 = connection
                .query_row(
                    "SELECT COALESCE(SUM(completed_quantity), 0)
                     FROM production_entries
                     WHERE order_id = ?1 AND stage = ?2",
                    params![order_id, next_stage],
                    |row| row.get(0),
                )
                .map_err(|e| e.to_string())?;

            if revised_quantity < next_quantity {
                return Err(format!(
                    "Cannot reduce {} below the already recorded {} quantity ({} pcs).",
                    stage, next_stage, next_quantity
                ));
            }
        }
    }
    if !is_legacy_correction {
        let previous_stage = match stage {
            "Sewing" => Some("Cutting"),
            "Finishing" => Some("Sewing"),
            "QC" => Some("Finishing"),
            "Cutting" => None,
            _ => return Err("Invalid production stage.".into()),
        };

        if let Some(previous_stage) = previous_stage {
            let previous_quantity: i64 = connection
                .query_row(
                    "SELECT COALESCE(SUM(completed_quantity), 0)
                     FROM production_entries
                     WHERE order_id = ?1 AND stage = ?2",
                    params![order_id, previous_stage],
                    |row| row.get(0),
                )
                .map_err(|e| e.to_string())?;

            if previous_quantity < target_quantity {
                return Err(format!(
                    "{} is locked. Complete {} first ({} / {} pcs).",
                    stage, previous_stage, previous_quantity, target_quantity
                ));
            }
        }
    }

    let existing_quantity: i64 = if let Some(entry_id) = excluded_entry_id {
        connection
            .query_row(
                "SELECT COALESCE(SUM(completed_quantity), 0)
                 FROM production_entries
                 WHERE order_id = ?1 AND stage = ?2 AND id != ?3",
                params![order_id, stage, entry_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?
    } else {
        connection
            .query_row(
                "SELECT COALESCE(SUM(completed_quantity), 0)
                 FROM production_entries
                 WHERE order_id = ?1 AND stage = ?2",
                params![order_id, stage],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?
    };

    if existing_quantity + completed_quantity > target_quantity {
        return Err(format!(
            "Production quantity exceeds the order quantity of {} pcs for {}.",
            target_quantity, stage
        ));
    }

    Ok(())
}

#[tauri::command]
fn get_reports_summary(app: AppHandle) -> Result<ReportsSummary, String> {
    let connection = database_connection(&app)?;

    let orders = connection
        .query_row(
            "SELECT
                COUNT(*),
                COALESCE(SUM(CASE WHEN status <> 'Completed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'At Risk' THEN 1 ELSE 0 END), 0),
                COALESCE(AVG(progress), 0)
             FROM orders",
            [],
            |row| {
                Ok(OrderReportSummary {
                    total_orders: row.get(0)?,
                    active_orders: row.get(1)?,
                    completed_orders: row.get(2)?,
                    at_risk_orders: row.get(3)?,
                    average_progress: row.get(4)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    let production_by_stage = {
        let mut statement = connection
            .prepare(
                "SELECT
                    stages.stage,
                    COUNT(p.id),
                    COALESCE(SUM(p.completed_quantity), 0)
                 FROM (
                    SELECT 'Cutting' AS stage
                    UNION ALL SELECT 'Sewing'
                    UNION ALL SELECT 'Finishing'
                    UNION ALL SELECT 'QC'
                 ) stages
                 LEFT JOIN production_entries p
                    ON p.stage = stages.stage
                 GROUP BY stages.stage
                 ORDER BY CASE stages.stage
                    WHEN 'Cutting' THEN 1
                    WHEN 'Sewing' THEN 2
                    WHEN 'Finishing' THEN 3
                    WHEN 'QC' THEN 4
                 END",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok(ProductionStageSummary {
                    stage: row.get(0)?,
                    record_count: row.get(1)?,
                    completed_quantity: row.get(2)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut result = Vec::new();

        for row in rows {
            result.push(row.map_err(|e| e.to_string())?);
        }

        result
    };

    let inventory = connection
        .query_row(
            "SELECT
                COUNT(*),
                COALESCE(SUM(
                    CASE WHEN stock <= minimum_stock THEN 1 ELSE 0 END
                ), 0),
                COALESCE(SUM(
                    CASE WHEN stock <= 0 THEN 1 ELSE 0 END
                ), 0)
             FROM (
                SELECT
                    m.id,
                    m.minimum_stock,
                    COALESCE(SUM(t.quantity_change), 0) AS stock
                FROM materials m
                LEFT JOIN inventory_transactions t
                    ON t.material_id = m.id
                GROUP BY m.id
             ) material_stock",
            [],
            |row| {
                Ok(InventoryReportSummary {
                    total_materials: row.get(0)?,
                    low_stock_materials: row.get(1)?,
                    out_of_stock_materials: row.get(2)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    let procurement = connection
        .query_row(
            "SELECT
                COUNT(DISTINCT p.id),
                COUNT(DISTINCT CASE WHEN p.status IN (
                    'Draft', 'Pending', 'Ordered', 'Partially Received'
                ) THEN p.id END),
                COUNT(DISTINCT CASE WHEN p.status = 'Received' THEN p.id END),
                COALESCE(SUM(
                    CASE WHEN p.status <> 'Cancelled'
                        THEN i.ordered_quantity * i.unit_price
                        ELSE 0
                    END
                ), 0),
                COALESCE(SUM(
                    CASE WHEN p.status <> 'Cancelled'
                        THEN (i.ordered_quantity - i.received_quantity) * i.unit_price
                        ELSE 0
                    END
                ), 0)
             FROM purchase_orders p
             LEFT JOIN purchase_order_items i
                ON i.purchase_order_id = p.id",
            [],
            |row| {
                Ok(ProcurementReportSummary {
                    total_purchase_orders: row.get(0)?,
                    open_purchase_orders: row.get(1)?,
                    received_purchase_orders: row.get(2)?,
                    ordered_value: row.get(3)?,
                    outstanding_value: row.get(4)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    let machines = connection
        .query_row(
            "SELECT
                COUNT(*),
                COALESCE(SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'Idle' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'Maintenance' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'Inactive' THEN 1 ELSE 0 END), 0),
                COALESCE((
                    SELECT SUM(cost) FROM machine_maintenance
                ), 0)
             FROM machines",
            [],
            |row| {
                Ok(MachineReportSummary {
                    total_machines: row.get(0)?,
                    active_machines: row.get(1)?,
                    idle_machines: row.get(2)?,
                    maintenance_machines: row.get(3)?,
                    inactive_machines: row.get(4)?,
                    total_maintenance_cost: row.get(5)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    Ok(ReportsSummary {
        orders,
        production_by_stage,
        inventory,
        procurement,
        machines,
    })
}
#[tauri::command]
fn get_factory_health_report(app: AppHandle) -> Result<FactoryHealthReport, String> {
    let connection = database_connection(&app)?;
    let summary = get_reports_summary(app.clone())?;

    let generated_at: String = connection
        .query_row(
            "SELECT datetime('now', 'localtime')",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let order_issues = {
        let mut statement = connection
            .prepare(
                "SELECT
                    id, buyer, product, quantity, due, progress, status,
                    CASE
                        WHEN due <> '' AND date(due) < date('now', 'localtime')
                        THEN 1 ELSE 0
                    END
                 FROM orders
                 WHERE status <> 'Completed'
                   AND (
                        status = 'At Risk'
                        OR (
                            due <> ''
                            AND date(due) < date('now', 'localtime')
                        )
                   )
                 ORDER BY
                    CASE WHEN due <> '' AND date(due) < date('now', 'localtime')
                        THEN 0 ELSE 1 END,
                    due ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok(ReportOrderIssue {
                    id: row.get(0)?,
                    buyer: row.get(1)?,
                    product: row.get(2)?,
                    quantity: row.get(3)?,
                    due: row.get(4)?,
                    progress: row.get(5)?,
                    status: row.get(6)?,
                    is_overdue: row.get::<_, i64>(7)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        items
    };

    let production_schedules = {
        let mut statement = connection
            .prepare(
                "SELECT
                    s.id,
                    s.order_id,
                    o.buyer,
                    o.product,
                    s.stage,
                    s.planned_quantity,
                    COALESCE(SUM(p.completed_quantity), 0),
                    s.target_date,
                    s.status,
                    CASE
                        WHEN s.status = 'Delayed' THEN 1
                        WHEN date(s.target_date) < date('now', 'localtime')
                             AND COALESCE(SUM(p.completed_quantity), 0)
                                 < s.planned_quantity
                        THEN 1
                        ELSE 0
                    END
                 FROM production_schedules s
                 JOIN orders o ON o.id = s.order_id
                 LEFT JOIN production_entries p
                    ON p.order_id = s.order_id
                    AND p.stage = s.stage
                 GROUP BY s.id
                 HAVING s.status <> 'Completed'
                    OR COALESCE(SUM(p.completed_quantity), 0)
                        < s.planned_quantity
                 ORDER BY
                    CASE WHEN s.status = 'Delayed' THEN 0 ELSE 1 END,
                    s.target_date ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok(ReportScheduleIssue {
                    id: row.get(0)?,
                    order_id: row.get(1)?,
                    buyer: row.get(2)?,
                    product: row.get(3)?,
                    stage: row.get(4)?,
                    planned_quantity: row.get(5)?,
                    actual_quantity: row.get(6)?,
                    target_date: row.get(7)?,
                    status: row.get(8)?,
                    behind_plan: row.get::<_, i64>(9)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        items
    };

    let material_issues = {
        let mut statement = connection
            .prepare(
                "SELECT
                    m.id,
                    m.sku,
                    m.name,
                    m.category,
                    m.unit,
                    COALESCE(SUM(t.quantity_change), 0),
                    m.minimum_stock,
                    CASE
                        WHEN COALESCE(SUM(t.quantity_change), 0) <= 0
                        THEN 1 ELSE 0
                    END
                 FROM materials m
                 LEFT JOIN inventory_transactions t
                    ON t.material_id = m.id
                 GROUP BY m.id
                 HAVING COALESCE(SUM(t.quantity_change), 0)
                    <= m.minimum_stock
                 ORDER BY
                    CASE WHEN COALESCE(SUM(t.quantity_change), 0) <= 0
                        THEN 0 ELSE 1 END,
                    m.name ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok(ReportMaterialIssue {
                    id: row.get(0)?,
                    sku: row.get(1)?,
                    name: row.get(2)?,
                    category: row.get(3)?,
                    unit: row.get(4)?,
                    current_stock: row.get(5)?,
                    minimum_stock: row.get(6)?,
                    is_out_of_stock: row.get::<_, i64>(7)? != 0,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        items
    };

    let late_purchase_orders = {
        let mut statement = connection
            .prepare(
                "SELECT
                    p.id,
                    p.po_number,
                    s.name,
                    p.expected_delivery_date,
                    p.status,
                    COALESCE(SUM(
                        (i.ordered_quantity - i.received_quantity) * i.unit_price
                    ), 0)
                 FROM purchase_orders p
                 JOIN suppliers s ON s.id = p.supplier_id
                 LEFT JOIN purchase_order_items i
                    ON i.purchase_order_id = p.id
                 WHERE p.status IN ('Pending', 'Ordered', 'Partially Received')
                   AND p.expected_delivery_date <> ''
                   AND date(p.expected_delivery_date) < date('now', 'localtime')
                 GROUP BY p.id
                 ORDER BY p.expected_delivery_date ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok(ReportPurchaseOrderIssue {
                    id: row.get(0)?,
                    po_number: row.get(1)?,
                    supplier_name: row.get(2)?,
                    expected_delivery_date: row.get(3)?,
                    status: row.get(4)?,
                    outstanding_value: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        items
    };

    let machine_issues = {
        let mut statement = connection
            .prepare(
                "SELECT
                    id,
                    machine_code,
                    name,
                    department,
                    status,
                    next_maintenance_date,
                    CASE
                        WHEN status = 'Maintenance' THEN 'Currently under maintenance'
                        WHEN status = 'Inactive' THEN 'Machine is inactive'
                        ELSE 'Maintenance date is due'
                    END
                 FROM machines
                 WHERE status IN ('Maintenance', 'Inactive')
                    OR (
                        next_maintenance_date <> ''
                        AND date(next_maintenance_date) <= date('now', 'localtime')
                    )
                 ORDER BY
                    CASE
                        WHEN status = 'Inactive' THEN 0
                        WHEN status = 'Maintenance' THEN 1
                        ELSE 2
                    END,
                    name ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok(ReportMachineIssue {
                    id: row.get(0)?,
                    machine_code: row.get(1)?,
                    name: row.get(2)?,
                    department: row.get(3)?,
                    status: row.get(4)?,
                    next_maintenance_date: row.get(5)?,
                    attention_reason: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for row in rows {
            items.push(row.map_err(|e| e.to_string())?);
        }
        items
    };

    let overdue_order_count = order_issues
        .iter()
        .filter(|item| item.is_overdue)
        .count() as i64;

    let delayed_schedule_count = production_schedules
        .iter()
        .filter(|item| item.behind_plan)
        .count() as i64;

    let late_purchase_order_count = late_purchase_orders.len() as i64;
    let machine_attention_count = machine_issues.len() as i64;

    let critical_issues =
        overdue_order_count
        + late_purchase_order_count
        + summary.inventory.out_of_stock_materials;

    let attention_issues =
        summary.orders.at_risk_orders
        + delayed_schedule_count
        + summary.inventory.low_stock_materials
        + machine_attention_count;

    let overall_status = if critical_issues > 0 {
        "Critical"
    } else if attention_issues > 0 {
        "Needs Attention"
    } else {
        "Good"
    };

    Ok(FactoryHealthReport {
        generated_at,
        overall_status: overall_status.to_string(),
        summary,
        overdue_order_count,
        delayed_schedule_count,
        late_purchase_order_count,
        machine_attention_count,
        order_issues,
        production_schedules,
        material_issues,
        late_purchase_orders,
        machine_issues,
    })
}
fn validate_order_size_breakdown(
    quantity: &str,
    size_breakdown: &str,
) -> Result<(), String> {
    let parsed: serde_json::Value =
        serde_json::from_str(size_breakdown)
            .map_err(|_| "Size breakdown must be valid JSON.".to_string())?;

    let entries = parsed
        .as_array()
        .ok_or_else(|| "Size breakdown must be a JSON array.".to_string())?;

    if entries.is_empty() {
        return Ok(());
    }

    let target_quantity = parse_order_quantity(quantity)?;
    let mut total_quantity = 0_i64;

    for entry in entries {
        let size = entry
            .get("size")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("")
            .trim();

        let size_quantity = entry
            .get("quantity")
            .and_then(serde_json::Value::as_i64)
            .ok_or_else(|| "Each size needs a whole-number quantity.".to_string())?;

        if size.is_empty() {
            return Err("Each size entry needs a size name.".into());
        }

        if size_quantity <= 0 {
            return Err("Size quantities must be greater than zero.".into());
        }

        total_quantity = total_quantity
            .checked_add(size_quantity)
            .ok_or_else(|| "Size quantity total is too large.".to_string())?;
    }

    if total_quantity != target_quantity {
        return Err(format!(
            "Size breakdown total ({total_quantity}) must equal order quantity ({target_quantity})."
        ));
    }

    Ok(())
}
#[tauri::command]
fn list_orders(app: AppHandle) -> Result<Vec<Order>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT id, buyer, product, quantity, unit_price, due, progress, status,
        product_category, fabric_type, fabric_composition,
        fabric_gsm, size_range, size_breakdown
 FROM orders ORDER BY rowid DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(Order {
    id: row.get(0)?,
    buyer: row.get(1)?,
    product: row.get(2)?,
    quantity: row.get(3)?,
    unit_price: row.get(4)?,
    due: row.get(5)?,
    progress: row.get(6)?,
    status: row.get(7)?,
    product_category: row.get(8)?,
    fabric_type: row.get(9)?,
    fabric_composition: row.get(10)?,
    fabric_gsm: row.get(11)?,
    size_range: row.get(12)?,
    size_breakdown: row.get(13)?,
})
        })
        .map_err(|e| e.to_string())?;

    let mut orders = Vec::new();

    for order in rows {
        orders.push(order.map_err(|e| e.to_string())?);
    }

    Ok(orders)
}
#[tauri::command]
fn list_order_imports(app: AppHandle) -> Result<Vec<OrderImport>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT id, raw_message, extracted_data, status,
                    order_id, created_at, updated_at
             FROM order_imports
             ORDER BY created_at DESC, rowid DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(OrderImport {
                id: row.get(0)?,
                raw_message: row.get(1)?,
                extracted_data: row.get(2)?,
                status: row.get(3)?,
                order_id: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut imports = Vec::new();

    for import in rows {
        imports.push(import.map_err(|e| e.to_string())?);
    }

    Ok(imports)
}
#[tauri::command]
fn update_order_import(
    app: AppHandle,
    id: String,
    extracted_data: String,
) -> Result<(), String> {
    if id.trim().is_empty() {
        return Err("Import ID is required.".into());
    }

    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "UPDATE order_imports
             SET extracted_data = ?1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?2 AND status = 'Pending'",
            params![extracted_data, id.trim()],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Pending import not found or already processed.".into());
    }

    Ok(())
}
#[tauri::command]
fn reject_order_import(
    app: AppHandle,
    id: String,
) -> Result<(), String> {
    if id.trim().is_empty() {
        return Err("Import ID is required.".into());
    }

    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "UPDATE order_imports
             SET status = 'Rejected',
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?1 AND status = 'Pending'",
            params![id.trim()],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Pending import not found or already processed.".into());
    }

    Ok(())
}
#[tauri::command]
fn create_order_import(
    app: AppHandle,
    raw_message: String,
    extracted_data: String,
) -> Result<OrderImport, String> {
    if raw_message.trim().is_empty() {
        return Err("Original customer message cannot be empty.".into());
    }

    let mut connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let id = format!("IMP-{timestamp}");

    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    transaction
        .execute(
            "INSERT INTO order_imports
             (id, raw_message, extracted_data, status)
             VALUES (?1, ?2, ?3, 'Pending')",
            params![id, raw_message, extracted_data],
        )
        .map_err(|e| {
            let message = e.to_string();
            if message.contains("UNIQUE constraint failed: order_imports.raw_message") {
                "This exact message has already been imported.".to_string()
            } else {
                message
            }
        })?;

    let imported = transaction
        .query_row(
            "SELECT id, raw_message, extracted_data, status,
                    order_id, created_at, updated_at
             FROM order_imports WHERE id = ?1",
            params![id],
            |row| {
                Ok(OrderImport {
                    id: row.get(0)?,
                    raw_message: row.get(1)?,
                    extracted_data: row.get(2)?,
                    status: row.get(3)?,
                    order_id: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(imported)
}
#[tauri::command]
fn create_order(
    app: AppHandle,
    buyer: String,
    product: String,
    quantity: String,
    unit_price: f64,
    due: String,
    product_category: String,
    fabric_type: String,
    fabric_composition: String,
    fabric_gsm: Option<i32>,
    size_range: String,
    size_breakdown: String,
) -> Result<Order, String> {
    if buyer.trim().is_empty() || product.trim().is_empty() || quantity.trim().is_empty() {
        return Err("Buyer, product and quantity are required.".into());
    }
    if !unit_price.is_finite() || unit_price < 0.0 {
    return Err("Unit price must be a valid non-negative amount.".into());
}

    if fabric_gsm.is_some_and(|gsm| gsm <= 0) {
        return Err("Fabric GSM must be greater than zero.".into());
    }

    validate_order_size_breakdown(&quantity, &size_breakdown)?;

    let mut connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let id = format!("ORD-{timestamp}");
    let buyer_id = format!("BUY-{timestamp}");

    let order = Order {
    id,
    buyer: buyer.trim().to_string(),
    product: product.trim().to_string(),
    quantity: quantity.trim().to_string(),
    unit_price,
    due: due.trim().to_string(),
    progress: 0,
    status: "On Track".to_string(),
    product_category: product_category.trim().to_string(),
    fabric_type: fabric_type.trim().to_string(),
    fabric_composition: fabric_composition.trim().to_string(),
    fabric_gsm,
    size_range: size_range.trim().to_string(),
    size_breakdown,
};

    let transaction = connection.transaction().map_err(|e| e.to_string())?;

    transaction
        .execute(
            "INSERT OR IGNORE INTO buyers (id, name)
             VALUES (?1, ?2)",
            params![buyer_id, order.buyer],
        )
        .map_err(|e| e.to_string())?;

    transaction
        .execute(
            "INSERT INTO orders
 (id, buyer, product, quantity, unit_price, due, progress, status,
  product_category, fabric_type, fabric_composition,
  fabric_gsm, size_range, size_breakdown)
 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                order.id,
                order.buyer,
                order.product,
                order.quantity,
                order.unit_price,
                order.due,
                order.progress,
                order.status,
                order.product_category,
                order.fabric_type,
                order.fabric_composition,
                order.fabric_gsm,
                order.size_range,
                order.size_breakdown
            ],
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(order)
}
#[tauri::command]
fn accept_order_import(
    app: AppHandle,
    import_id: String,
    buyer: String,
    product: String,
    quantity: String,
    unit_price: f64,
    due: String,
    product_category: String,
    fabric_type: String,
    fabric_composition: String,
    fabric_gsm: Option<i32>,
    size_range: String,
    size_breakdown: String,
) -> Result<Order, String> {
    if import_id.trim().is_empty() {
        return Err("Import ID is required.".into());
    }

    if buyer.trim().is_empty()
        || product.trim().is_empty()
        || quantity.trim().is_empty()
    {
        return Err("Buyer, product and quantity are required.".into());
    }

    if !unit_price.is_finite() || unit_price < 0.0 {
        return Err("Unit price must be a valid non-negative amount.".into());
    }

    if fabric_gsm.is_some_and(|gsm| gsm <= 0) {
        return Err("Fabric GSM must be greater than zero.".into());
    }

    validate_order_size_breakdown(&quantity, &size_breakdown)?;

    let mut connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let id = format!("ORD-{timestamp}");

    let order = Order {
        id,
        buyer: buyer.trim().to_string(),
        product: product.trim().to_string(),
        quantity: quantity.trim().to_string(),
        unit_price,
        due: due.trim().to_string(),
        progress: 0,
        status: "On Track".to_string(),
        product_category: product_category.trim().to_string(),
        fabric_type: fabric_type.trim().to_string(),
        fabric_composition: fabric_composition.trim().to_string(),
        fabric_gsm,
        size_range: size_range.trim().to_string(),
        size_breakdown,
    };

    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    let import_exists: bool = transaction
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM order_imports
                WHERE id = ?1 AND status = 'Pending'
            )",
            params![import_id.trim()],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if !import_exists {
        return Err("Pending import not found or already processed.".into());
    }

    let buyer_exists: bool = transaction
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM buyers
                WHERE name = ?1 COLLATE NOCASE
            )",
            params![order.buyer],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if !buyer_exists {
        return Err("Buyer does not exist. Select an existing buyer before accepting.".into());
    }

    transaction
        .execute(
            "INSERT INTO orders
             (id, buyer, product, quantity, unit_price, due, progress, status,
              product_category, fabric_type, fabric_composition,
              fabric_gsm, size_range, size_breakdown)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                order.id,
                order.buyer,
                order.product,
                order.quantity,
                order.unit_price,
                order.due,
                order.progress,
                order.status,
                order.product_category,
                order.fabric_type,
                order.fabric_composition,
                order.fabric_gsm,
                order.size_range,
                order.size_breakdown
            ],
        )
        .map_err(|e| e.to_string())?;

    let changed = transaction
        .execute(
            "UPDATE order_imports
             SET status = 'Accepted',
                 order_id = ?1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?2 AND status = 'Pending'",
            params![order.id, import_id.trim()],
        )
        .map_err(|e| e.to_string())?;

    if changed != 1 {
        return Err("Import could not be marked as accepted.".into());
    }

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(order)
}
#[tauri::command]
fn update_order(
    app: AppHandle,
    id: String,
    buyer: String,
    product: String,
    quantity: String,
    unit_price: f64,
    due: String,
    progress: i32,
    status: String,
    product_category: String,
    fabric_type: String,
    fabric_composition: String,
    fabric_gsm: Option<i32>,
    size_range: String,
    size_breakdown: String,
) -> Result<(), String> {
    if buyer.trim().is_empty() || product.trim().is_empty() || quantity.trim().is_empty() {
        return Err("Buyer, product and quantity are required.".into());
    }
    if !unit_price.is_finite() || unit_price < 0.0 {
    return Err("Unit price must be a valid non-negative amount.".into());
}

    if !(0..=100).contains(&progress) {
        return Err("Progress must be between 0 and 100.".into());
    }

    if !["On Track", "At Risk", "Completed"].contains(&status.as_str()) {
        return Err("Invalid order status.".into());
    }

    if fabric_gsm.is_some_and(|gsm| gsm <= 0) {
        return Err("Fabric GSM must be greater than zero.".into());
    }

    validate_order_size_breakdown(&quantity, &size_breakdown)?;

    let mut connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let buyer_id = format!("BUY-{timestamp}");

    let transaction = connection.transaction().map_err(|e| e.to_string())?;

    transaction
        .execute(
            "INSERT OR IGNORE INTO buyers (id, name)
             VALUES (?1, ?2)",
            params![buyer_id, buyer.trim()],
        )
        .map_err(|e| e.to_string())?;

    let changed = transaction
        .execute(
            "UPDATE orders
 SET buyer = ?1, product = ?2, quantity = ?3, unit_price = ?4,
     due = ?5, progress = ?6, status = ?7,
     product_category = ?8, fabric_type = ?9,
     fabric_composition = ?10, fabric_gsm = ?11,
     size_range = ?12, size_breakdown = ?13
 WHERE id = ?14",
            params![
    buyer.trim(),
    product.trim(),
    quantity.trim(),
    unit_price,
    due.trim(),
    progress,
    status,
    product_category.trim(),
    fabric_type.trim(),
    fabric_composition.trim(),
    fabric_gsm,
    size_range.trim(),
    size_breakdown,
    id
],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Order not found.".into());
    }

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}
#[tauri::command]
fn delete_order(app: AppHandle, id: String) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let changed = connection
        .execute("DELETE FROM orders WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Order not found.".into());
    }

    Ok(())
}

// List product BOMs with live inventory stock.
#[tauri::command]
fn list_product_boms(app: AppHandle) -> Result<Vec<ProductBom>, String> {
    let connection = database_connection(&app)?;

    let headers = {
        let mut statement = connection
            .prepare(
                "SELECT id, product_name, created_at
                 FROM product_boms
                 ORDER BY product_name COLLATE NOCASE ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?
    };

    let mut result = Vec::new();

    for (bom_id, product_name, created_at) in headers {
        let mut statement = connection
            .prepare(
                "SELECT
                    bi.id,
                    bi.material_id,
                    m.name,
                    m.sku,
                    m.unit,
                    bi.quantity_per_unit,
                    COALESCE((
                        SELECT SUM(t.quantity_change)
                        FROM inventory_transactions t
                        WHERE t.material_id = m.id
                    ), 0)
                 FROM product_bom_items bi
                 INNER JOIN materials m ON m.id = bi.material_id
                 WHERE bi.bom_id = ?1
                 ORDER BY m.name COLLATE NOCASE ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map(params![bom_id], |row| {
                Ok(ProductBomItem {
                    id: row.get(0)?,
                    material_id: row.get(1)?,
                    material_name: row.get(2)?,
                    sku: row.get(3)?,
                    unit: row.get(4)?,
                    quantity_per_unit: row.get(5)?,
                    current_stock: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let items = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        result.push(ProductBom {
            id: bom_id,
            product_name,
            created_at,
            items,
        });
    }

    Ok(result)
}

// Create or update a product BOM.
#[tauri::command]
fn save_product_bom(
    app: AppHandle,
    id: Option<String>,
    product_name: String,
    items: Vec<ProductBomItemInput>,
) -> Result<(), String> {
    let product_name = product_name.trim();

    if product_name.is_empty() {
        return Err("Product name is required.".into());
    }

    if items.is_empty() {
        return Err("Add at least one material to the BOM.".into());
    }

    let mut seen_materials: Vec<String> = Vec::new();

    for item in &items {
        let material_id = item.material_id.trim();

        if material_id.is_empty() {
            return Err("Every BOM item must have a material.".into());
        }

        if !item.quantity_per_unit.is_finite()
            || item.quantity_per_unit <= 0.0
        {
            return Err("Per-piece consumption must be greater than zero.".into());
        }

        if seen_materials.iter().any(|existing| existing == material_id) {
            return Err("A material can only appear once in a BOM.".into());
        }

        seen_materials.push(material_id.to_string());
    }

    let mut connection = database_connection(&app)?;
    let tx = connection.transaction().map_err(|e| e.to_string())?;

    let bom_id = match id {
        Some(existing_id) if !existing_id.trim().is_empty() => {
            let existing_id = existing_id.trim().to_string();

            let changed = tx
                .execute(
                    "UPDATE product_boms
                     SET product_name = ?1
                     WHERE id = ?2",
                    params![product_name, existing_id],
                )
                .map_err(|e| e.to_string())?;

            if changed == 0 {
                return Err("Product BOM not found.".into());
            }

            tx.execute(
                "DELETE FROM product_bom_items WHERE bom_id = ?1",
                params![existing_id],
            )
            .map_err(|e| e.to_string())?;

            existing_id
        }
        _ => {
            let timestamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|e| e.to_string())?
                .as_millis();

            let new_id = format!("BOM-{timestamp}");

            tx.execute(
                "INSERT INTO product_boms (id, product_name)
                 VALUES (?1, ?2)",
                params![new_id, product_name],
            )
            .map_err(|e| e.to_string())?;

            new_id
        }
    };

    for (index, item) in items.iter().enumerate() {
        let material_id = item.material_id.trim();

        let material_exists: bool = tx
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM materials WHERE id = ?1
                 )",
                params![material_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        if !material_exists {
            return Err(format!("Material not found: {material_id}"));
        }

        tx.execute(
            "INSERT INTO product_bom_items
                (id, bom_id, material_id, quantity_per_unit)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                format!("{bom_id}-ITEM-{index}"),
                bom_id,
                material_id,
                item.quantity_per_unit,
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;

    Ok(())
}

// Import multiple product BOMs atomically. Inventory is never modified.
#[tauri::command]
fn import_product_boms(
    app: AppHandle,
    boms: Vec<ProductBomImportInput>,
    overwrite_existing: bool,
) -> Result<usize, String> {
    if boms.is_empty() {
        return Err("The import file contains no product BOMs.".into());
    }

    let mut seen_products = HashSet::new();

    for bom in &boms {
        let product_name = bom.product_name.trim();

        if product_name.is_empty() {
            return Err("Every imported BOM must have a product name.".into());
        }

        if bom.items.is_empty() {
            return Err(format!("No materials found for product: {product_name}"));
        }

        let product_key = product_name.to_lowercase();
        if !seen_products.insert(product_key) {
            return Err(format!("Duplicate product in import: {product_name}"));
        }

        let mut seen_materials = HashSet::new();

        for item in &bom.items {
            let material_id = item.material_id.trim();

            if material_id.is_empty() {
                return Err(format!("A material is missing in product: {product_name}"));
            }

            if !item.quantity_per_unit.is_finite()
                || item.quantity_per_unit <= 0.0
            {
                return Err(format!(
                    "Invalid per-piece consumption in product: {product_name}"
                ));
            }

            if !seen_materials.insert(material_id.to_string()) {
                return Err(format!(
                    "Duplicate material in product BOM: {product_name}"
                ));
            }
        }
    }

    let mut connection = database_connection(&app)?;
    let tx = connection.transaction().map_err(|e| e.to_string())?;

    for (bom_index, bom) in boms.iter().enumerate() {
        let product_name = bom.product_name.trim();

        let existing_id: String = tx
            .query_row(
                "SELECT COALESCE(
                    (SELECT id FROM product_boms
                     WHERE product_name = ?1 COLLATE NOCASE
                     LIMIT 1),
                    ''
                 )",
                params![product_name],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        let bom_id = if existing_id.is_empty() {
            let timestamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|e| e.to_string())?
                .as_millis();

            let new_id = format!("BOM-IMPORT-{timestamp}-{bom_index}");

            tx.execute(
                "INSERT INTO product_boms (id, product_name)
                 VALUES (?1, ?2)",
                params![new_id, product_name],
            )
            .map_err(|e| format!("Could not create BOM for {product_name}: {e}"))?;

            new_id
        } else {
            if !overwrite_existing {
                return Err(format!(
                    "A BOM already exists for {product_name}. Confirm overwrite to continue."
                ));
            }

            tx.execute(
                "UPDATE product_boms
                 SET product_name = ?1
                 WHERE id = ?2",
                params![product_name, existing_id],
            )
            .map_err(|e| e.to_string())?;

            tx.execute(
                "DELETE FROM product_bom_items WHERE bom_id = ?1",
                params![existing_id],
            )
            .map_err(|e| e.to_string())?;

            existing_id
        };

        for (item_index, item) in bom.items.iter().enumerate() {
            let material_id = item.material_id.trim();

            let material_exists: bool = tx
                .query_row(
                    "SELECT EXISTS(
                        SELECT 1 FROM materials WHERE id = ?1
                    )",
                    params![material_id],
                    |row| row.get(0),
                )
                .map_err(|e| e.to_string())?;

            if !material_exists {
                return Err(format!(
                    "Material not found for {product_name}: {material_id}"
                ));
            }

            tx.execute(
                "INSERT INTO product_bom_items
                    (id, bom_id, material_id, quantity_per_unit)
                 VALUES (?1, ?2, ?3, ?4)",
                params![
                    format!("{bom_id}-ITEM-{item_index}"),
                    bom_id,
                    material_id,
                    item.quantity_per_unit,
                ],
            )
            .map_err(|e| format!("Could not import BOM for {product_name}: {e}"))?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;

    Ok(boms.len())
}
// Delete a product BOM without affecting inventory transactions.
#[tauri::command]
fn delete_product_bom(app: AppHandle, id: String) -> Result<(), String> {
    if id.trim().is_empty() {
        return Err("BOM ID is required.".into());
    }

    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "DELETE FROM product_boms WHERE id = ?1",
            params![id.trim()],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Product BOM not found.".into());
    }

    Ok(())
}
// List all materials with calculated current stock.
#[tauri::command]
fn list_materials(app: AppHandle) -> Result<Vec<Material>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT
                m.id,
                m.sku,
                m.name,
                m.category,
                m.unit,
                m.minimum_stock,
                COALESCE(SUM(t.quantity_change), 0) AS current_stock,
                m.notes,
                m.created_at
             FROM materials m
             LEFT JOIN inventory_transactions t
                ON t.material_id = m.id
             GROUP BY m.id
             ORDER BY m.name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(Material {
                id: row.get(0)?,
                sku: row.get(1)?,
                name: row.get(2)?,
                category: row.get(3)?,
                unit: row.get(4)?,
                minimum_stock: row.get(5)?,
                current_stock: row.get(6)?,
                notes: row.get(7)?,
                created_at: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut materials = Vec::new();

    for material in rows {
        materials.push(material.map_err(|e| e.to_string())?);
    }

    Ok(materials)
}

// Create a new material.
// List all suppliers.
#[tauri::command]
fn list_purchase_orders(app: AppHandle) -> Result<Vec<PurchaseOrder>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT
                p.id,
                p.po_number,
                p.supplier_id,
                s.name,
                p.order_date,
                p.expected_delivery_date,
                p.status,
                p.notes,
                COALESCE(SUM(i.ordered_quantity * i.unit_price), 0),
                p.created_at
             FROM purchase_orders p
             INNER JOIN suppliers s ON s.id = p.supplier_id
             LEFT JOIN purchase_order_items i
                ON i.purchase_order_id = p.id
             GROUP BY p.id
             ORDER BY p.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(PurchaseOrder {
                id: row.get(0)?,
                po_number: row.get(1)?,
                supplier_id: row.get(2)?,
                supplier_name: row.get(3)?,
                order_date: row.get(4)?,
                expected_delivery_date: row.get(5)?,
                status: row.get(6)?,
                notes: row.get(7)?,
                total_amount: row.get(8)?,
                created_at: row.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut purchase_orders = Vec::new();

    for order in rows {
        purchase_orders.push(order.map_err(|e| e.to_string())?);
    }

    Ok(purchase_orders)
}

#[tauri::command]
fn create_purchase_order(
    app: AppHandle,
    po_number: String,
    supplier_id: String,
    order_date: String,
    expected_delivery_date: String,
    notes: String,
    items: Vec<PurchaseOrderItemInput>,
) -> Result<String, String> {
    if po_number.trim().is_empty() {
        return Err("PO number is required.".into());
    }

    if supplier_id.trim().is_empty() {
        return Err("Supplier is required.".into());
    }

    if order_date.trim().is_empty() {
        return Err("Order date is required.".into());
    }

    if items.is_empty() {
        return Err("At least one material item is required.".into());
    }

    let mut seen_materials = std::collections::HashSet::new();

    for item in &items {
        if item.material_id.trim().is_empty() {
            return Err("Every line item must have a material.".into());
        }

        if !item.ordered_quantity.is_finite() || item.ordered_quantity <= 0.0 {
            return Err("Ordered quantity must be greater than zero.".into());
        }

        if !item.unit_price.is_finite() || item.unit_price < 0.0 {
            return Err("Unit price must be a valid non-negative number.".into());
        }

        if !seen_materials.insert(item.material_id.trim().to_string()) {
            return Err("A material can only appear once in a purchase order.".into());
        }
    }

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    let supplier_exists: bool = transaction
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM suppliers WHERE id = ?1)",
            params![supplier_id.trim()],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if !supplier_exists {
        return Err("Selected supplier was not found.".into());
    }

    for item in &items {
        let material_exists: bool = transaction
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM materials WHERE id = ?1)",
                params![item.material_id.trim()],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        if !material_exists {
            return Err(format!("Material not found: {}", item.material_id));
        }
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let id = format!("PO-{timestamp}");

    transaction
        .execute(
            "INSERT INTO purchase_orders (
                id,
                po_number,
                supplier_id,
                order_date,
                expected_delivery_date,
                status,
                notes
             )
             VALUES (?1, ?2, ?3, ?4, ?5, 'Draft', ?6)",
            params![
                id,
                po_number.trim(),
                supplier_id.trim(),
                order_date.trim(),
                expected_delivery_date.trim(),
                notes.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE") {
                "This PO number already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    for (index, item) in items.iter().enumerate() {
        let item_id = format!("POI-{timestamp}-{index}");

        transaction
            .execute(
                "INSERT INTO purchase_order_items (
                    id,
                    purchase_order_id,
                    material_id,
                    ordered_quantity,
                    received_quantity,
                    unit_price
                 )
                 VALUES (?1, ?2, ?3, ?4, 0, ?5)",
                params![
                    item_id,
                    id,
                    item.material_id.trim(),
                    item.ordered_quantity,
                    item.unit_price
                ],
            )
            .map_err(|e| e.to_string())?;
    }

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(id)
}
#[tauri::command]
fn list_purchase_order_items(
    app: AppHandle,
    purchase_order_id: String,
) -> Result<Vec<PurchaseOrderItem>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT
                i.id,
                i.purchase_order_id,
                i.material_id,
                m.name,
                m.sku,
                m.unit,
                i.ordered_quantity,
                i.received_quantity,
                i.unit_price,
                i.ordered_quantity * i.unit_price
             FROM purchase_order_items i
             INNER JOIN materials m ON m.id = i.material_id
             WHERE i.purchase_order_id = ?1
             ORDER BY i.created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map(params![purchase_order_id.trim()], |row| {
            Ok(PurchaseOrderItem {
                id: row.get(0)?,
                purchase_order_id: row.get(1)?,
                material_id: row.get(2)?,
                material_name: row.get(3)?,
                sku: row.get(4)?,
                unit: row.get(5)?,
                ordered_quantity: row.get(6)?,
                received_quantity: row.get(7)?,
                unit_price: row.get(8)?,
                subtotal: row.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut items = Vec::new();

    for item in rows {
        items.push(item.map_err(|e| e.to_string())?);
    }

    Ok(items)
}

#[tauri::command]
fn list_purchase_order_receipts(
    app: AppHandle,
    purchase_order_id: String,
) -> Result<Vec<PurchaseOrderReceipt>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT
                r.id,
                r.purchase_order_item_id,
                i.material_id,
                m.name,
                r.quantity_received,
                r.receipt_date,
                r.inventory_transaction_id,
                r.notes,
                r.created_at
             FROM purchase_order_receipts r
             INNER JOIN purchase_order_items i
                ON i.id = r.purchase_order_item_id
             INNER JOIN materials m ON m.id = i.material_id
             WHERE i.purchase_order_id = ?1
             ORDER BY r.receipt_date DESC, r.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map(params![purchase_order_id.trim()], |row| {
            Ok(PurchaseOrderReceipt {
                id: row.get(0)?,
                purchase_order_item_id: row.get(1)?,
                material_id: row.get(2)?,
                material_name: row.get(3)?,
                quantity_received: row.get(4)?,
                receipt_date: row.get(5)?,
                inventory_transaction_id: row.get(6)?,
                notes: row.get(7)?,
                created_at: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut receipts = Vec::new();

    for receipt in rows {
        receipts.push(receipt.map_err(|e| e.to_string())?);
    }

    Ok(receipts)
}

#[tauri::command]
fn update_purchase_order_status(
    app: AppHandle,
    purchase_order_id: String,
    status: String,
) -> Result<(), String> {
    let allowed_statuses = ["Draft", "Pending", "Ordered", "Cancelled"];

    if !allowed_statuses.contains(&status.as_str()) {
        return Err("Invalid status. Select Draft, Pending, Ordered or Cancelled.".into());
    }

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    let current_status: String = transaction
        .query_row(
            "SELECT status FROM purchase_orders WHERE id = ?1",
            params![purchase_order_id.trim()],
            |row| row.get(0),
        )
        .map_err(|_| "Purchase order was not found.".to_string())?;

    let received_quantity: f64 = transaction
        .query_row(
            "SELECT COALESCE(SUM(received_quantity), 0)
             FROM purchase_order_items
             WHERE purchase_order_id = ?1",
            params![purchase_order_id.trim()],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if status == "Draft" && current_status != "Draft" {
        return Err("An existing purchase order cannot be moved back to Draft.".into());
    }

    if status == "Pending" && current_status != "Draft" && current_status != "Pending" {
        return Err("Only Draft purchase orders can be moved to Pending.".into());
    }

    if status == "Ordered"
        && current_status != "Draft"
        && current_status != "Pending"
        && current_status != "Ordered"
    {
        return Err("This purchase order cannot be marked as Ordered.".into());
    }

    if status == "Cancelled" && received_quantity > 0.0000001 {
        return Err("A purchase order with received materials cannot be cancelled.".into());
    }

    if current_status == "Received" || current_status == "Cancelled" {
        if current_status != status {
            return Err("This purchase order is already closed.".into());
        }
    }

    transaction
        .execute(
            "UPDATE purchase_orders SET status = ?1 WHERE id = ?2",
            params![status, purchase_order_id.trim()],
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
fn receive_purchase_order_item(
    app: AppHandle,
    receipt_id: String,
    purchase_order_item_id: String,
    quantity_received: f64,
    receipt_date: String,
    notes: String,
) -> Result<PurchaseOrderReceipt, String> {
    if receipt_id.trim().is_empty() {
        return Err("Receipt ID is required.".into());
    }

    if purchase_order_item_id.trim().is_empty() {
        return Err("Purchase order item is required.".into());
    }

    if !quantity_received.is_finite() || quantity_received <= 0.0 {
        return Err("Received quantity must be greater than zero.".into());
    }

    if receipt_date.trim().is_empty() {
        return Err("Receipt date is required.".into());
    }

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    // Load the purchase order line and its current status.
    let item = transaction
        .query_row(
            "SELECT
                i.purchase_order_id,
                i.material_id,
                m.name,
                i.ordered_quantity,
                i.received_quantity,
                p.status,
                p.po_number
             FROM purchase_order_items i
             INNER JOIN materials m ON m.id = i.material_id
             INNER JOIN purchase_orders p
                ON p.id = i.purchase_order_id
             WHERE i.id = ?1",
            params![purchase_order_item_id.trim()],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, f64>(3)?,
                    row.get::<_, f64>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                ))
            },
        )
        .map_err(|_| "Purchase order item was not found.".to_string())?;

    let (
        purchase_order_id,
        material_id,
        material_name,
        ordered_quantity,
        already_received,
        current_status,
        po_number,
    ) = item;

    if current_status != "Pending"
        && current_status != "Ordered"
        && current_status != "Partially Received"
    {
        return Err(
            "Only Pending, Ordered or Partially Received orders can receive materials.".into(),
        );
    }

    let remaining = ordered_quantity - already_received;

    if quantity_received > remaining + 0.0000001 {
        return Err(format!(
            "Received quantity exceeds the remaining quantity. Remaining: {remaining}"
        ));
    }

    // Use a caller-generated unique ID. Reusing it is rejected by the
    // primary key / unique constraints, preventing duplicate retries.
    let receipt_id = receipt_id.trim().to_string();
    let inventory_transaction_id = format!("INV-{receipt_id}");

    let reference = format!("PO: {po_number}");
    let inventory_notes = if notes.trim().is_empty() {
        format!("Material received against purchase order {po_number}")
    } else {
        format!("PO receipt: {}", notes.trim())
    };

    // Update the ordered line only if the new total stays within its limit.
    let updated = transaction
        .execute(
            "UPDATE purchase_order_items
             SET received_quantity = received_quantity + ?1
             WHERE id = ?2
               AND received_quantity + ?1 <= ordered_quantity + 0.0000001",
            params![quantity_received, purchase_order_item_id.trim()],
        )
        .map_err(|e| e.to_string())?;

    if updated != 1 {
        return Err("Could not update received quantity. Please refresh and try again.".into());
    }

    // Insert the inventory Stock In transaction in the same SQLite transaction.
    transaction
        .execute(
            "INSERT INTO inventory_transactions (
                id,
                material_id,
                transaction_type,
                quantity_change,
                transaction_date,
                reference,
                notes
             )
             VALUES (?1, ?2, 'Stock In', ?3, ?4, ?5, ?6)",
            params![
                inventory_transaction_id,
                material_id,
                quantity_received,
                receipt_date.trim(),
                reference,
                inventory_notes
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE") {
                "This receipt has already been processed.".to_string()
            } else {
                e.to_string()
            }
        })?;

    // Record the receipt linked to its inventory transaction.
    transaction
        .execute(
            "INSERT INTO purchase_order_receipts (
                id,
                purchase_order_item_id,
                quantity_received,
                receipt_date,
                inventory_transaction_id,
                notes
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                receipt_id,
                purchase_order_item_id.trim(),
                quantity_received,
                receipt_date.trim(),
                inventory_transaction_id,
                notes.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE") {
                "This receipt has already been processed.".to_string()
            } else {
                e.to_string()
            }
        })?;

    // Recalculate the PO status from all its line items.
    let has_remaining_items: bool = transaction
        .query_row(
            "SELECT EXISTS(
                SELECT 1
                FROM purchase_order_items
                WHERE purchase_order_id = ?1
                  AND received_quantity < ordered_quantity - 0.0000001
             )",
            params![purchase_order_id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let new_status = if has_remaining_items {
        "Partially Received"
    } else {
        "Received"
    };

    transaction
        .execute(
            "UPDATE purchase_orders SET status = ?1 WHERE id = ?2",
            params![new_status, purchase_order_id],
        )
        .map_err(|e| e.to_string())?;

    let saved = transaction
        .query_row(
            "SELECT
                r.id,
                r.purchase_order_item_id,
                i.material_id,
                m.name,
                r.quantity_received,
                r.receipt_date,
                r.inventory_transaction_id,
                r.notes,
                r.created_at
             FROM purchase_order_receipts r
             INNER JOIN purchase_order_items i
                ON i.id = r.purchase_order_item_id
             INNER JOIN materials m ON m.id = i.material_id
             WHERE r.id = ?1",
            params![receipt_id],
            |row| {
                Ok(PurchaseOrderReceipt {
                    id: row.get(0)?,
                    purchase_order_item_id: row.get(1)?,
                    material_id: row.get(2)?,
                    material_name: row.get(3)?,
                    quantity_received: row.get(4)?,
                    receipt_date: row.get(5)?,
                    inventory_transaction_id: row.get(6)?,
                    notes: row.get(7)?,
                    created_at: row.get(8)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    let _ = material_name;

    Ok(saved)
}
#[tauri::command]
fn list_suppliers(app: AppHandle) -> Result<Vec<Supplier>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT id, name, contact_person, phone, email, address, notes, created_at
             FROM suppliers
             ORDER BY name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(Supplier {
                id: row.get(0)?,
                name: row.get(1)?,
                contact_person: row.get(2)?,
                phone: row.get(3)?,
                email: row.get(4)?,
                address: row.get(5)?,
                notes: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut suppliers = Vec::new();

    for supplier in rows {
        suppliers.push(supplier.map_err(|e| e.to_string())?);
    }

    Ok(suppliers)
}


#[tauri::command]
fn list_material_supplier_preferences(app: AppHandle) -> Result<Vec<MaterialSupplierPreference>, String> {
    let connection = database_connection(&app)?;
    let mut statement = connection
        .prepare(
            "SELECT p.material_id, m.name, m.sku, p.supplier_id, s.name
             FROM material_supplier_preferences p
             INNER JOIN materials m ON m.id = p.material_id
             INNER JOIN suppliers s ON s.id = p.supplier_id
             ORDER BY m.name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(MaterialSupplierPreference {
                material_id: row.get(0)?,
                material_name: row.get(1)?,
                material_sku: row.get(2)?,
                supplier_id: row.get(3)?,
                supplier_name: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut preferences = Vec::new();
    for preference in rows {
        preferences.push(preference.map_err(|e| e.to_string())?);
    }
    Ok(preferences)
}

#[tauri::command]
fn set_material_preferred_supplier(
    app: AppHandle,
    material_id: String,
    supplier_id: String,
) -> Result<(), String> {
    let material_id = material_id.trim();
    let supplier_id = supplier_id.trim();

    if material_id.is_empty() || supplier_id.is_empty() {
        return Err("Material and supplier are required.".into());
    }

    let connection = database_connection(&app)?;
    connection
        .execute(
            "INSERT INTO material_supplier_preferences (material_id, supplier_id)
             VALUES (?1, ?2)
             ON CONFLICT(material_id)
             DO UPDATE SET supplier_id = excluded.supplier_id,
                           created_at = CURRENT_TIMESTAMP",
            rusqlite::params![material_id, supplier_id],
        )
        .map_err(|e| format!("Unable to save preferred supplier: {e}"))?;

    Ok(())
}

#[tauri::command]
fn remove_material_preferred_supplier(
    app: AppHandle,
    material_id: String,
) -> Result<(), String> {
    let material_id = material_id.trim();
    if material_id.is_empty() {
        return Err("Material is required.".into());
    }

    let connection = database_connection(&app)?;
    connection
        .execute(
            "DELETE FROM material_supplier_preferences WHERE material_id = ?1",
            [material_id],
        )
        .map_err(|e| format!("Unable to remove preferred supplier: {e}"))?;

    Ok(())
}
// Register a new OrderFit user.
#[tauri::command]
fn register_user(
    app: AppHandle,
    name: String,
    email: String,
    password: String,
) -> Result<AuthUser, String> {
    let name = name.trim().to_string();
    let email = email.trim().to_lowercase();

    if name.is_empty() {
        return Err("Name is required.".into());
    }

    if email.is_empty() || !email.contains('@') {
        return Err("Please enter a valid email address.".into());
    }

    if password.chars().count() < 8 {
        return Err("Password must contain at least 8 characters.".into());
    }

    // Hash the password before storing anything.
    let password_hash = hash_password(&password)?;
    let user_id = generate_secure_id("USR")?;

    let mut connection = database_connection(&app)?;

    // Determine the role and insert the user atomically.
    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    let user_count: i64 = transaction
        .query_row(
            "SELECT COUNT(*) FROM users",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let role = if user_count == 0 {
        "Administrator"
    } else {
        "Factory Manager"
    };

    transaction
        .execute(
            "INSERT INTO users (id, name, email, password_hash, role)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                user_id,
                name,
                email,
                password_hash,
                role
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "An account with this email already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(AuthUser {
        id: user_id,
        name,
        email,
        role: role.to_string(),
    })
}

// Log in an existing OrderFit user and create a persistent session.
#[tauri::command]
fn login_user(
    app: AppHandle,
    email: String,
    password: String,
) -> Result<AuthUser, String> {
    let email = email.trim().to_lowercase();

    if email.is_empty() || password.is_empty() {
        return Err("Email and password are required.".into());
    }

    let connection = database_connection(&app)?;

    let user_record: Option<(String, String, String, String, String)> = connection
        .query_row(
            "SELECT id, name, email, role, password_hash
             FROM users
             WHERE email = ?1",
            params![email],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let Some((id, name, email, role, password_hash)) = user_record else {
        return Err("Invalid email or password.".into());
    };

    if !verify_password(&password, &password_hash)? {
        return Err("Invalid email or password.".into());
    }

    // Generate a secure session token with a 30-day expiry.
    let token = generate_session_token()?;
    let token_hash = hash_session_token(&token);
    let session_id = generate_secure_id("SES")?;

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs() as i64;

    let expires_at = now + (30 * 24 * 60 * 60);
    let expires_at_text = expires_at.to_string();

    // Save the session hash in SQLite.
    connection
        .execute(
            "INSERT INTO auth_sessions
                (id, user_id, token_hash, expires_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![session_id, id, token_hash, expires_at_text],
        )
        .map_err(|e| e.to_string())?;

    // Save the actual token in Windows Credential Manager.
    if let Err(error) = save_session_token(&token) {
        let _ = connection.execute(
            "DELETE FROM auth_sessions WHERE token_hash = ?1",
            params![token_hash],
        );

        return Err(error);
    }

    Ok(AuthUser {
        id,
        name,
        email,
        role,
    })
}
// Log out the current user and remove the persistent session.
#[tauri::command]
fn logout_user(app: AppHandle) -> Result<(), String> {
    let token = load_session_token()?;
    let connection = database_connection(&app)?;

    // Remove the current session from SQLite.
    if let Some(token) = token {
        let token_hash = hash_session_token(&token);

        connection
            .execute(
                "DELETE FROM auth_sessions WHERE token_hash = ?1",
                params![token_hash],
            )
            .map_err(|e| e.to_string())?;
    }

    // Remove the saved token from Windows Credential Manager.
    let entry = keyring::Entry::new("OrderFit", "session")
        .map_err(|e| format!("Could not access secure storage: {e}"))?;

    match entry.delete_credential() {
        Ok(()) => {}
        Err(keyring::Error::NoEntry) => {}
        Err(e) => {
            return Err(format!("Could not remove saved session: {e}"));
        }
    }

    Ok(())
}
// Create a new supplier.
#[tauri::command]
fn create_supplier(
    app: AppHandle,
    name: String,
    contact_person: String,
    phone: String,
    email: String,
    address: String,
    notes: String,
    material_ids: Vec<String>,
) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("Supplier name is required.".into());
    }

    let mut connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let supplier_id = format!("SUP-{timestamp}");
    let transaction = connection.transaction().map_err(|e| e.to_string())?;

    transaction
        .execute(
            "INSERT INTO suppliers
            (id, name, contact_person, phone, email, address, notes)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                supplier_id,
                name.trim(),
                contact_person.trim(),
                phone.trim(),
                email.trim(),
                address.trim(),
                notes.trim()
            ],
        )
        .map_err(|e| e.to_string())?;

    for material_id in material_ids {
        let material_id = material_id.trim();
        if material_id.is_empty() {
            continue;
        }

        transaction
            .execute(
                "INSERT INTO material_supplier_preferences (material_id, supplier_id)
                 VALUES (?1, ?2)
                 ON CONFLICT(material_id)
                 DO UPDATE SET supplier_id = excluded.supplier_id,
                               created_at = CURRENT_TIMESTAMP",
                params![material_id, supplier_id],
            )
            .map_err(|e| format!("Unable to assign supplier material: {e}"))?;
    }

    transaction.commit().map_err(|e| e.to_string())?;
    Ok(())
}
// Update an existing supplier.
#[tauri::command]
fn update_supplier(
    app: AppHandle,
    id: String,
    name: String,
    contact_person: String,
    phone: String,
    email: String,
    address: String,
    notes: String,
    material_ids: Vec<String>,
) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("Supplier name is required.".into());
    }

    let mut connection = database_connection(&app)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;

    let changed = transaction
        .execute(
            "UPDATE suppliers
             SET name = ?1, contact_person = ?2, phone = ?3,
                 email = ?4, address = ?5, notes = ?6
             WHERE id = ?7",
            params![
                name.trim(),
                contact_person.trim(),
                phone.trim(),
                email.trim(),
                address.trim(),
                notes.trim(),
                id
            ],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Supplier not found.".into());
    }

    transaction
        .execute(
            "DELETE FROM material_supplier_preferences WHERE supplier_id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;

    for material_id in material_ids {
        let material_id = material_id.trim();
        if material_id.is_empty() {
            continue;
        }

        transaction
            .execute(
                "INSERT INTO material_supplier_preferences (material_id, supplier_id)
                 VALUES (?1, ?2)
                 ON CONFLICT(material_id)
                 DO UPDATE SET supplier_id = excluded.supplier_id,
                               created_at = CURRENT_TIMESTAMP",
                params![material_id, id],
            )
            .map_err(|e| format!("Unable to assign supplier material: {e}"))?;
    }

    transaction.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn get_current_user(app: AppHandle) -> Result<Option<AuthUser>, String> {
    let Some(token) = load_session_token()? else {
        return Ok(None);
    };

    let token_hash = hash_session_token(&token);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs() as i64;

    let connection = database_connection(&app)?;

    let user_record: Option<(String, String, String, String)> = connection
        .query_row(
            "SELECT u.id, u.name, u.email, u.role
             FROM auth_sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?1
               AND CAST(s.expires_at AS INTEGER) > ?2",
            params![token_hash, now],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let Some((id, name, email, role)) = user_record else {
        // Remove an invalid or expired session from SQLite.
        connection
            .execute(
                "DELETE FROM auth_sessions WHERE token_hash = ?1",
                params![token_hash],
            )
            .map_err(|e| e.to_string())?;

        return Ok(None);
    };

    Ok(Some(AuthUser {
        id,
        name,
        email,
        role,
    }))
}

// List registered accounts. Only an authenticated Administrator may access this.
#[tauri::command]
fn list_managed_users(app: AppHandle) -> Result<Vec<ManagedUser>, String> {
    let token = load_session_token()?
        .ok_or_else(|| "You must be logged in.".to_string())?;

    let token_hash = hash_session_token(&token);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs() as i64;

    let connection = database_connection(&app)?;

    let current_role: Option<String> = connection
        .query_row(
            "SELECT u.role
             FROM auth_sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?1
               AND CAST(s.expires_at AS INTEGER) > ?2",
            params![token_hash, now],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if current_role.as_deref() != Some("Administrator") {
        return Err("Only an Administrator can view user accounts.".into());
    }

    let mut statement = connection
        .prepare(
            "SELECT id, name, email, role, created_at
             FROM users
             ORDER BY created_at ASC, name COLLATE NOCASE ASC"
        )
        .map_err(|e| e.to_string())?;

    let users = statement
        .query_map([], |row| {
            Ok(ManagedUser {
                id: row.get(0)?,
                name: row.get(1)?,
                email: row.get(2)?,
                role: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(users)
}

// Change another registered account's role.
// Authorization and last-Administrator protection are enforced in SQLite.
#[tauri::command]
fn update_managed_user_role(
    app: AppHandle,
    user_id: String,
    role: String,
) -> Result<ManagedUser, String> {
    let user_id = user_id.trim().to_string();
    let role = role.trim().to_string();

    if user_id.is_empty() {
        return Err("A valid user account is required.".into());
    }

    if role != "Factory Manager" && role != "Production Manager" {
        return Err("Only Factory Manager and Production Manager roles can be assigned.".into());
    }

    let token = load_session_token()?
        .ok_or_else(|| "You must be logged in.".to_string())?;

    let token_hash = hash_session_token(&token);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs() as i64;

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    let current_role: Option<String> = transaction
        .query_row(
            "SELECT u.role
             FROM auth_sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?1
               AND CAST(s.expires_at AS INTEGER) > ?2",
            params![token_hash, now],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if current_role.as_deref() != Some("Administrator") {
        return Err("Only an Administrator can change account roles.".into());
    }

    let existing_role: Option<String> = transaction
        .query_row(
            "SELECT role FROM users WHERE id = ?1",
            params![user_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let existing_role = existing_role
        .ok_or_else(|| "The selected user account was not found.".to_string())?;

    if existing_role == "Administrator" {
        return Err("The Administrator account is fixed and cannot be changed.".into());
    }

    transaction
        .execute(
            "UPDATE users SET role = ?1 WHERE id = ?2",
            params![role, user_id],
        )
        .map_err(|e| e.to_string())?;

    let updated_user = transaction
        .query_row(
            "SELECT id, name, email, role, created_at
             FROM users
             WHERE id = ?1",
            params![user_id],
            |row| {
                Ok(ManagedUser {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    email: row.get(2)?,
                    role: row.get(3)?,
                    created_at: row.get(4)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(updated_user)
}
// Update the currently authenticated user's profile.
#[tauri::command]
fn update_current_user_profile(
    app: AppHandle,
    name: String,
    email: String,
) -> Result<AuthUser, String> {
    let name = name.trim().to_string();
    let email = email.trim().to_lowercase();

    if name.len() < 2 {
        return Err("Name must contain at least 2 characters.".into());
    }

    if email.is_empty() || !email.contains('@') {
        return Err("Please enter a valid email address.".into());
    }


    let token = load_session_token()?
        .ok_or_else(|| "You must be logged in.".to_string())?;

    let token_hash = hash_session_token(&token);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs() as i64;

    let connection = database_connection(&app)?;

    let current_user: Option<String> = connection
        .query_row(
            "SELECT u.id, u.role
             FROM auth_sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?1
               AND CAST(s.expires_at AS INTEGER) > ?2",
            params![token_hash, now],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let user_id = current_user
        .ok_or_else(|| "Your session is invalid or expired.".to_string())?;

    connection
        .execute(
            "UPDATE users
             SET name = ?1, email = ?2
             WHERE id = ?3",
            params![name, email, user_id],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "This email address is already registered.".to_string()
            } else {
                e.to_string()
            }
        })?;

    let updated_user = connection
        .query_row(
            "SELECT id, name, email, role FROM users WHERE id = ?1",
            params![user_id],
            |row| {
                Ok(AuthUser {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    email: row.get(2)?,
                    role: row.get(3)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    Ok(updated_user)
}




// Change the authenticated user's password and revoke other active sessions.
#[tauri::command]
fn change_current_user_password(
    app: AppHandle,
    current_password: String,
    new_password: String,
) -> Result<(), String> {
    if current_password.is_empty() {
        return Err("Current password is required.".into());
    }

    if new_password.chars().count() < 8 {
        return Err("New password must contain at least 8 characters.".into());
    }

    if current_password == new_password {
        return Err("New password must be different from the current password.".into());
    }

    let token = load_session_token()?
        .ok_or_else(|| "You must be logged in.".to_string())?;

    let token_hash = hash_session_token(&token);

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs() as i64;

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    let user_record: Option<(String, String)> = transaction
        .query_row(
            "SELECT u.id, u.password_hash
             FROM auth_sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?1
               AND CAST(s.expires_at AS INTEGER) > ?2",
            params![token_hash, now],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (user_id, stored_hash) = user_record
        .ok_or_else(|| "Your session is invalid or expired. Please log in again.".to_string())?;

    if !verify_password(&current_password, &stored_hash)? {
        return Err("Current password is incorrect.".into());
    }

    let new_password_hash = hash_password(&new_password)?;

    let changed = transaction
        .execute(
            "UPDATE users
             SET password_hash = ?1
             WHERE id = ?2",
            params![new_password_hash, user_id],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("User account was not found.".into());
    }

    transaction
        .execute(
            "DELETE FROM auth_sessions
             WHERE user_id = ?1
               AND token_hash <> ?2",
            params![user_id, token_hash],
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}
// Delete a supplier.
#[tauri::command]
fn delete_supplier(app: AppHandle, id: String) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let changed = connection
        .execute("DELETE FROM suppliers WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Supplier not found.".into());
    }

    Ok(())
}
#[tauri::command]
fn list_buyers(app: AppHandle) -> Result<Vec<Buyer>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT id, name, contact_person, email, phone,
                    country, address, notes, created_at
             FROM buyers
             ORDER BY name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(Buyer {
                id: row.get(0)?,
                name: row.get(1)?,
                contact_person: row.get(2)?,
                email: row.get(3)?,
                phone: row.get(4)?,
                country: row.get(5)?,
                address: row.get(6)?,
                notes: row.get(7)?,
                created_at: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut buyers = Vec::new();

    for buyer in rows {
        buyers.push(buyer.map_err(|e| e.to_string())?);
    }

    Ok(buyers)
}

#[tauri::command]
fn create_buyer(
    app: AppHandle,
    name: String,
    contact_person: String,
    email: String,
    phone: String,
    country: String,
    address: String,
    notes: String,
) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("Buyer name is required.".into());
    }

    let connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    connection
        .execute(
            "INSERT INTO buyers (
                id, name, contact_person, email, phone,
                country, address, notes
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                format!("BUY-{timestamp}"),
                name.trim(),
                contact_person.trim(),
                email.trim(),
                phone.trim(),
                country.trim(),
                address.trim(),
                notes.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "A buyer with this name already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    Ok(())
}

#[tauri::command]
fn update_buyer(
    app: AppHandle,
    id: String,
    name: String,
    contact_person: String,
    email: String,
    phone: String,
    country: String,
    address: String,
    notes: String,
) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err("Buyer name is required.".into());
    }

    let mut connection = database_connection(&app)?;
    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    let old_name: String = transaction
        .query_row(
            "SELECT name FROM buyers WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|_| "Buyer not found.".to_string())?;

    transaction
        .execute(
            "UPDATE buyers
             SET name = ?1, contact_person = ?2, email = ?3,
                 phone = ?4, country = ?5, address = ?6, notes = ?7
             WHERE id = ?8",
            params![
                name.trim(),
                contact_person.trim(),
                email.trim(),
                phone.trim(),
                country.trim(),
                address.trim(),
                notes.trim(),
                id
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "A buyer with this name already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    transaction
        .execute(
            "UPDATE orders
             SET buyer = ?1
             WHERE buyer = ?2 COLLATE NOCASE",
            params![name.trim(), old_name],
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
fn delete_buyer(app: AppHandle, id: String) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let buyer_name: String = connection
        .query_row(
            "SELECT name FROM buyers WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .map_err(|e| {
            if e.to_string().contains("Query returned no rows") {
                "Buyer not found.".to_string()
            } else {
                e.to_string()
            }
        })?;

    let linked_orders: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM orders
             WHERE buyer = ?1 COLLATE NOCASE",
            params![buyer_name],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if linked_orders > 0 {
        return Err(format!(
            "This buyer has {} existing order(s). Delete is blocked to preserve order history.",
            linked_orders
        ));
    }

    let changed = connection
        .execute("DELETE FROM buyers WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Buyer not found.".into());
    }

    Ok(())
}
type DatasetImportRow = HashMap<String, String>;


fn import_value_as_f64(value: &rusqlite::types::Value) -> f64 {
    match value {
        rusqlite::types::Value::Integer(number) => *number as f64,
        rusqlite::types::Value::Real(number) => *number,
        _ => 0.0,
    }
}
fn dataset_text(row: &DatasetImportRow, key: &str) -> String {
    row.get(key).map(|value| value.trim().to_string()).unwrap_or_default()
}

fn dataset_number(row: &DatasetImportRow, key: &str, row_number: usize) -> Result<f64, String> {
    let value = dataset_text(row, key);
    if value.is_empty() { return Ok(0.0); }

    let parsed = value.parse::<f64>()
        .map_err(|_| format!("Row {row_number}: invalid numeric value for {key}."))?;

    if !parsed.is_finite() {
        return Err(format!("Row {row_number}: {key} must be finite."));
    }
    Ok(parsed)
}

fn dataset_integer(row: &DatasetImportRow, key: &str, row_number: usize) -> Result<i64, String> {
    let value = dataset_text(row, key);
    if value.is_empty() { return Ok(0); }

    value.parse::<i64>()
        .map_err(|_| format!("Row {row_number}: invalid integer value for {key}."))
}

fn dataset_quantity(value: &str, row_number: usize) -> Result<i64, String> {
    let numeric: String = value.trim()
        .chars()
        .take_while(|character| character.is_ascii_digit())
        .collect();

    numeric.parse::<i64>()
        .map_err(|_| format!("Row {row_number}: invalid order quantity '{value}'.")) 
}

fn import_dataset_record(
    transaction: &rusqlite::Transaction<'_>,
    table: &str,
    key_column: &str,
    key_value: &str,
    generated_id: Option<String>,
    fields: Vec<(&str, rusqlite::types::Value)>,
) -> Result<bool, String> {
    use rusqlite::types::Value;
    use rusqlite::params_from_iter;

    let columns: Vec<&str> = fields.iter().map(|(column, _)| *column).collect();
    let select_sql = format!(
        "SELECT {} FROM {table} WHERE {key_column} = ?1",
        columns.join(", ")
    );

    let existing: Option<Vec<Value>> = transaction.query_row(
        &select_sql,
        [key_value],
        |row| (0..columns.len())
            .map(|index| row.get::<_, Value>(index))
            .collect(),
    ).optional().map_err(|error| error.to_string())?;

    let incoming: Vec<Value> = fields.into_iter().map(|(_, value)| value).collect();

    if let Some(existing_values) = existing {
        if existing_values == incoming {
            return Ok(false);
        }

        return Err(format!(
            "Import conflict: {table} record '{key_value}' already exists with different data."
        ));
    }

    let id = generated_id.unwrap_or_else(|| key_value.to_string());
    let mut insert_columns = vec!["id"];
    insert_columns.extend(columns.iter().copied());

    let placeholders: Vec<String> = (1..=insert_columns.len())
        .map(|index| format!("?{index}"))
        .collect();

    let insert_sql = format!(
        "INSERT INTO {table} ({}) VALUES ({})",
        insert_columns.join(", "),
        placeholders.join(", ")
    );

    let mut values = vec![Value::Text(id)];
    values.extend(incoming);

    transaction.execute(&insert_sql, params_from_iter(values.iter()))
        .map_err(|error| format!("Could not import {table} record '{key_value}': {error}"))?;

    Ok(true)
}

#[derive(Debug, Serialize)]
struct DatasetImportSummary {
    buyers_added: usize,
    buyers_skipped: usize,
    workers_added: usize,
    workers_skipped: usize,
    machines_added: usize,
    machines_skipped: usize,
    materials_added: usize,
    materials_skipped: usize,
    suppliers_added: usize,
    suppliers_skipped: usize,
    purchase_orders_added: usize,
    purchase_orders_skipped: usize,
    purchase_order_items_added: usize,
    purchase_order_items_skipped: usize,
    purchase_order_receipts_added: usize,
    purchase_order_receipts_skipped: usize,    orders_added: usize,
    orders_skipped: usize,
    production_entries_added: usize,
    production_entries_skipped: usize,
    inventory_transactions_added: usize,
    inventory_transactions_skipped: usize,
    production_schedules_added: usize,
    production_schedules_skipped: usize,
    backup_file: String,
}

#[tauri::command]
fn import_factory_dataset(
    app: AppHandle,
    buyers: Vec<DatasetImportRow>,
    workers: Vec<DatasetImportRow>,
    machines: Vec<DatasetImportRow>,
    materials: Vec<DatasetImportRow>,
    suppliers: Vec<DatasetImportRow>,
    purchase_orders: Vec<DatasetImportRow>,
    purchase_order_items: Vec<DatasetImportRow>,
    purchase_order_receipts: Vec<DatasetImportRow>,    orders: Vec<DatasetImportRow>,
    production_entries: Vec<DatasetImportRow>,
    inventory_transactions: Vec<DatasetImportRow>,
    production_schedules: Vec<DatasetImportRow>,
) -> Result<DatasetImportSummary, String> {
    use rusqlite::types::Value;

    let total = buyers.len()
        + workers.len()
        + machines.len()
        + materials.len()
        + suppliers.len()
        + purchase_orders.len()
        + purchase_order_items.len()
        + purchase_order_receipts.len()        + orders.len()
        + production_entries.len()
        + inventory_transactions.len()
        + production_schedules.len();

    if total == 0 {
        return Err("No factory dataset records were provided.".into());
    }

    let text = |row: &DatasetImportRow, key: &str| {
        Value::Text(dataset_text(row, key))
    };

    let number = |row: &DatasetImportRow, key: &str, index: usize| {
        dataset_number(row, key, index)
            .map(Value::Real)
    };

    let integer = |row: &DatasetImportRow, key: &str, index: usize| {
        dataset_integer(row, key, index)
            .map(Value::Integer)
    };

    let mut connection = database_connection(&app)?;

    let app_directory = app.path().app_data_dir()
        .map_err(|error| error.to_string())?;

    let backup_directory = app_directory.join("backups");
    std::fs::create_dir_all(&backup_directory)
        .map_err(|error| format!("Could not create backup directory: {error}"))?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| error.to_string())?
        .as_millis();

    let backup_path = backup_directory.join(
        format!("orderfit-before-import-{timestamp}.db")
    );

    connection.execute_batch("PRAGMA wal_checkpoint(FULL);")
        .map_err(|error| format!("Could not checkpoint database: {error}"))?;

    let backup_sql_path = backup_path.to_string_lossy().replace('\'', "''");

    connection.execute_batch(&format!(
        "VACUUM INTO '{backup_sql_path}';"
    )).map_err(|error| format!("Could not create database backup: {error}"))?;

    let transaction = connection.transaction_with_behavior(
        rusqlite::TransactionBehavior::Immediate
    ).map_err(|error| error.to_string())?;

    let mut summary = DatasetImportSummary {
        buyers_added: 0, buyers_skipped: 0,
        workers_added: 0, workers_skipped: 0,
        machines_added: 0, machines_skipped: 0,
        materials_added: 0, materials_skipped: 0,
        suppliers_added: 0, suppliers_skipped: 0,
        purchase_orders_added: 0, purchase_orders_skipped: 0,
        purchase_order_items_added: 0, purchase_order_items_skipped: 0,
        purchase_order_receipts_added: 0, purchase_order_receipts_skipped: 0,        orders_added: 0, orders_skipped: 0,
        production_entries_added: 0, production_entries_skipped: 0,
        inventory_transactions_added: 0, inventory_transactions_skipped: 0,
        production_schedules_added: 0, production_schedules_skipped: 0,
        backup_file: backup_path.to_string_lossy().to_string(),
    };

    // 1. Buyers
    for (i, row) in buyers.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "buyer_id");
        let name = dataset_text(row, "name");

        if id.is_empty() || name.is_empty() {
            return Err(format!("Buyer row {line}: buyer_id and name are required."));
        }

        let added = import_dataset_record(
            &transaction, "buyers", "id", &id, None,
            vec![
                ("name", Value::Text(name)),
                ("contact_person", text(row, "contact_person")),
                ("email", text(row, "email")),
                ("phone", text(row, "phone")),
                ("country", text(row, "country")),
                ("address", text(row, "address")),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.buyers_added += 1; }
        else { summary.buyers_skipped += 1; }
    }

    // 2. Workers
    for (i, row) in workers.iter().enumerate() {
        let line = i + 2;
        let code = dataset_text(row, "employee_code");
        let name = dataset_text(row, "name");

        if code.is_empty() || name.is_empty() {
            return Err(format!("Worker row {line}: employee_code and name are required."));
        }

        let status = match dataset_text(row, "status").to_lowercase().as_str() {
            "" | "active" => "Active",
            "inactive" => "Inactive",
            "on leave" => "On Leave",
            _ => return Err(format!("Worker row {line}: invalid status.")),
        };

        let daily_capacity = number(row, "daily_capacity", line)?;
        let salary = number(row, "salary", line)?;

        if import_value_as_f64(&daily_capacity) < 0.0
            || import_value_as_f64(&salary) < 0.0 {
            return Err(format!("Worker row {line}: capacity and salary cannot be negative."));
        }

        let added = import_dataset_record(
            &transaction, "workers", "employee_code", &code,
            Some(generate_secure_id("worker")?),
            vec![
                ("employee_code", Value::Text(code.clone())),
                ("name", Value::Text(name)),
                ("phone", text(row, "phone")),
                ("address", text(row, "address")),
                ("designation", text(row, "designation")),
                ("department", text(row, "department")),
                ("skills", text(row, "skills")),
                ("joining_date", text(row, "joining_date")),
                ("status", Value::Text(status.to_string())),
                ("notes", text(row, "notes")),
                ("daily_capacity", daily_capacity),
                ("salary", salary),
                ("shift", text(row, "shift")),
            ],
        )?;

        if added { summary.workers_added += 1; }
        else { summary.workers_skipped += 1; }
    }

    // 3. Machines
    for (i, row) in machines.iter().enumerate() {
        let line = i + 2;
        let code = dataset_text(row, "machine_code");
        let name = dataset_text(row, "name");
        let machine_type = dataset_text(row, "machine_type");

        if code.is_empty() || name.is_empty() || machine_type.is_empty() {
            return Err(format!("Machine row {line}: code, name and type are required."));
        }

        let status = match dataset_text(row, "status").to_lowercase().as_str() {
            "" | "active" => "Active",
            "running" => "Active",
            "idle" => "Idle",
            "maintenance" => "Maintenance",
            "inactive" => "Inactive",
            _ => return Err(format!("Machine row {line}: invalid status.")),
        };

        let hourly = number(row, "capacity_per_hour", line)?;
        let daily = number(row, "capacity_per_day", line)?;

        if import_value_as_f64(&hourly) < 0.0
            || import_value_as_f64(&daily) < 0.0 {
            return Err(format!("Machine row {line}: capacities cannot be negative."));
        }

        let unit = dataset_text(row, "capacity_unit");
        let unit = if unit.is_empty() { "pcs".to_string() } else { unit };

        let added = import_dataset_record(
            &transaction, "machines", "machine_code", &code,
            Some(generate_secure_id("machine")?),
            vec![
                ("machine_code", Value::Text(code.clone())),
                ("name", Value::Text(name)),
                ("machine_type", Value::Text(machine_type)),
                ("brand", text(row, "brand")),
                ("model", text(row, "model")),
                ("department", text(row, "department")),
                ("location", text(row, "location")),
                ("capacity_per_hour", hourly),
                ("capacity_per_day", daily),
                ("capacity_unit", Value::Text(unit)),
                ("status", Value::Text(status.to_string())),
                ("purchase_date", text(row, "purchase_date")),
                ("last_maintenance_date", text(row, "last_maintenance_date")),
                ("next_maintenance_date", text(row, "next_maintenance_date")),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.machines_added += 1; }
        else { summary.machines_skipped += 1; }
    }

    // 4. Materials. Current stock is derived from the inventory ledger.
    for (i, row) in materials.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "material_id");
        let sku = dataset_text(row, "sku");

        if id.is_empty() || sku.is_empty()
            || dataset_text(row, "name").is_empty()
            || dataset_text(row, "category").is_empty()
            || dataset_text(row, "unit").is_empty() {
            return Err(format!("Material row {line}: required fields are missing."));
        }

        let minimum = number(row, "minimum_stock", line)?;
        if import_value_as_f64(&minimum) < 0.0 {
            return Err(format!("Material row {line}: minimum_stock cannot be negative."));
        }

        let added = import_dataset_record(
            &transaction, "materials", "id", &id, None,
            vec![
                ("sku", Value::Text(sku)),
                ("name", text(row, "name")),
                ("category", text(row, "category")),
                ("unit", text(row, "unit")),
                ("minimum_stock", minimum),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.materials_added += 1; }
        else { summary.materials_skipped += 1; }
    }

// 5. Suppliers
    for (i, row) in suppliers.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "supplier_id");
        let name = dataset_text(row, "name");

        if id.is_empty() || name.is_empty() {
            return Err(format!("Supplier row {line}: supplier_id and name are required."));
        }

        let added = import_dataset_record(
            &transaction, "suppliers", "id", &id, None,
            vec![
                ("name", Value::Text(name)),
                ("contact_person", text(row, "contact_person")),
                ("phone", text(row, "phone")),
                ("email", text(row, "email")),
                ("address", text(row, "address")),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.suppliers_added += 1; }
        else { summary.suppliers_skipped += 1; }
    }

    // 6. Purchase orders
    for (i, row) in purchase_orders.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "id");
        let po_number = dataset_text(row, "po_number");
        let supplier_id = dataset_text(row, "supplier_id");
        let order_date = dataset_text(row, "order_date");

        let status = match dataset_text(row, "status").to_lowercase().as_str() {
            "" | "draft" => "Draft",
            "pending" => "Pending",
            "ordered" => "Ordered",
            "partially received" => "Partially Received",
            "received" => "Received",
            "cancelled" => "Cancelled",
            _ => return Err(format!("Purchase order row {line}: invalid status.")),
        };

        if id.is_empty() || po_number.is_empty()
            || supplier_id.is_empty() || order_date.is_empty() {
            return Err(format!("Purchase order row {line}: required fields are missing."));
        }

        let added = import_dataset_record(
            &transaction, "purchase_orders", "id", &id, None,
            vec![
                ("po_number", Value::Text(po_number)),
                ("supplier_id", Value::Text(supplier_id)),
                ("order_date", Value::Text(order_date)),
                ("expected_delivery_date", text(row, "expected_delivery_date")),
                ("status", Value::Text(status.to_string())),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.purchase_orders_added += 1; }
        else { summary.purchase_orders_skipped += 1; }
    }

    // 7. Purchase order items
    for (i, row) in purchase_order_items.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "id");
        let po_id = dataset_text(row, "purchase_order_id");
        let material_id = dataset_text(row, "material_id");
        let ordered = number(row, "ordered_quantity", line)?;
        let received = number(row, "received_quantity", line)?;
        let price = number(row, "unit_price", line)?;

        let ordered_value = import_value_as_f64(&ordered);
        let received_value = import_value_as_f64(&received);
        let price_value = import_value_as_f64(&price);

        if id.is_empty() || po_id.is_empty() || material_id.is_empty()
            || ordered_value <= 0.0 || received_value < 0.0
            || received_value > ordered_value || price_value < 0.0 {
            return Err(format!("Purchase order item row {line}: invalid required fields or quantities."));
        }

        let added = import_dataset_record(
            &transaction, "purchase_order_items", "id", &id, None,
            vec![
                ("purchase_order_id", Value::Text(po_id)),
                ("material_id", Value::Text(material_id)),
                ("ordered_quantity", ordered),
                ("received_quantity", received),
                ("unit_price", price),
            ],
        )?;

        if added { summary.purchase_order_items_added += 1; }
        else { summary.purchase_order_items_skipped += 1; }
    }

    // 8. Orders
    for (i, row) in orders.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "order_id");
        let buyer_id = dataset_text(row, "buyer_id");
        let quantity = dataset_text(row, "quantity");
        let due = dataset_text(row, "due");
        let progress = dataset_integer(row, "progress", line)?;

        if id.is_empty() || dataset_text(row, "product").is_empty()
            || quantity.is_empty() || due.is_empty() {
            return Err(format!("Order row {line}: required fields are missing."));
        }

        if !(0..=100).contains(&progress) {
            return Err(format!("Order row {line}: progress must be between 0 and 100."));
        }

        let status = match dataset_text(row, "status").to_lowercase().as_str() {
            "" | "on track" => "On Track",
            "at risk" => "At Risk",
            "completed" => "Completed",
            _ => return Err(format!("Order row {line}: invalid status.")),
        };

        let buyer_name = dataset_text(row, "buyer");
        let buyer_id_value = if buyer_id.is_empty() {
            Value::Null
        } else {
            Value::Text(buyer_id)
        };

        let added = import_dataset_record(
            &transaction, "orders", "id", &id, None,
            vec![
                ("buyer", Value::Text(buyer_name)),
                ("product", text(row, "product")),
                ("quantity", Value::Text(quantity)),
                ("due", Value::Text(due)),
                ("progress", Value::Integer(progress)),
                ("status", Value::Text(status.to_string())),
                ("buyer_id", buyer_id_value),
                ("order_date", text(row, "order_date")),
                ("unit_price", number(row, "unit_price", line)?),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.orders_added += 1; }
        else { summary.orders_skipped += 1; }
    }

    // 6. Production entries. Historical quantities are preserved as events.
    for (i, row) in production_entries.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "production_id");
        let order_id = dataset_text(row, "order_id");
        let stage = dataset_text(row, "stage");
        let quantity = dataset_integer(row, "completed_quantity", line)?;

        if id.is_empty() || order_id.is_empty() || quantity <= 0 {
            return Err(format!("Production entry row {line}: invalid required fields."));
        }

        if !["Cutting", "Sewing", "Finishing", "QC"].contains(&stage.as_str()) {
            return Err(format!("Production entry row {line}: invalid stage."));
        }

        let added = import_dataset_record(
            &transaction, "production_entries", "id", &id, None,
            vec![
                ("order_id", Value::Text(order_id)),
                ("stage", Value::Text(stage)),
                ("completed_quantity", Value::Integer(quantity)),
                ("production_date", text(row, "production_date")),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.production_entries_added += 1; }
        else { summary.production_entries_skipped += 1; }
    }

    // 7. Inventory transactions. Stock Out is negative in the ledger.
    for (i, row) in inventory_transactions.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "transaction_id");
        let material_id = dataset_text(row, "material_id");
        let transaction_type = dataset_text(row, "transaction_type");
        let quantity = number(row, "quantity", line)?;

        if id.is_empty() || material_id.is_empty() || import_value_as_f64(&quantity) <= 0.0 {
            return Err(format!("Inventory transaction row {line}: invalid required fields."));
        }

        let signed_quantity = match transaction_type.as_str() {
            "Stock In" | "Adjustment" => import_value_as_f64(&quantity),
            "Stock Out" => -import_value_as_f64(&quantity),
            _ => return Err(format!("Inventory transaction row {line}: invalid transaction type.")),
        };

        let added = import_dataset_record(
            &transaction, "inventory_transactions", "id", &id, None,
            vec![
                ("material_id", Value::Text(material_id)),
                ("transaction_type", Value::Text(transaction_type)),
                ("quantity_change", Value::Real(signed_quantity)),
                ("transaction_date", text(row, "transaction_date")),
                ("reference", text(row, "reference")),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.inventory_transactions_added += 1; }
        else { summary.inventory_transactions_skipped += 1; }
    }

    // 10. Purchase order receipts. Stock is already recorded in the inventory ledger.
    for (i, row) in purchase_order_receipts.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "id");
        let item_id = dataset_text(row, "purchase_order_item_id");
        let inventory_id = dataset_text(row, "inventory_transaction_id");
        let quantity = number(row, "quantity_received", line)?;
        let quantity_value = import_value_as_f64(&quantity);
        let receipt_date = dataset_text(row, "receipt_date");

        if id.is_empty() || item_id.is_empty() || inventory_id.is_empty()
            || receipt_date.is_empty() || quantity_value <= 0.0 {
            return Err(format!("Purchase order receipt row {line}: required fields are missing or invalid."));
        }

        let item_material: String = transaction.query_row(
            "SELECT material_id FROM purchase_order_items WHERE id = ?1",
            [&item_id],
            |record| record.get(0),
        ).map_err(|_| format!("Purchase order receipt row {line}: item '{item_id}' was not found."))?;

        let (transaction_material, transaction_type, transaction_quantity): (String, String, f64) =
            transaction.query_row(
                "SELECT material_id, transaction_type, quantity_change
                 FROM inventory_transactions WHERE id = ?1",
                [&inventory_id],
                |record| Ok((record.get(0)?, record.get(1)?, record.get(2)?)),
            ).map_err(|_| format!("Purchase order receipt row {line}: inventory transaction '{inventory_id}' was not found."))?;

        if transaction_type != "Stock In"
            || transaction_material != item_material
            || (transaction_quantity - quantity_value).abs() > 0.000001 {
            return Err(format!("Purchase order receipt row {line}: linked transaction must be a matching Stock In for the same material and quantity."));
        }

        let added = import_dataset_record(
            &transaction, "purchase_order_receipts", "id", &id, None,
            vec![
                ("purchase_order_item_id", Value::Text(item_id)),
                ("quantity_received", quantity),
                ("receipt_date", Value::Text(receipt_date)),
                ("inventory_transaction_id", Value::Text(inventory_id)),
                ("notes", text(row, "notes")),
            ],
        )?;

        if added { summary.purchase_order_receipts_added += 1; }
        else { summary.purchase_order_receipts_skipped += 1; }
    }

    // 11. Production schedules. Planned quantity comes from the linked order.
    for (i, row) in production_schedules.iter().enumerate() {
        let line = i + 2;
        let id = dataset_text(row, "schedule_id");
        let order_id = dataset_text(row, "order_id");
        let stage = dataset_text(row, "stage");

        if id.is_empty() || order_id.is_empty() {
            return Err(format!("Schedule row {line}: schedule_id and order_id are required."));
        }

        if !["Cutting", "Sewing", "Finishing", "QC"].contains(&stage.as_str()) {
            return Err(format!("Schedule row {line}: invalid stage."));
        }

        let order_quantity: String = transaction.query_row(
            "SELECT quantity FROM orders WHERE id = ?1",
            [&order_id],
            |record| record.get(0),
        ).map_err(|_| format!("Schedule row {line}: linked order '{order_id}' was not found."))?;

        let planned_quantity = dataset_quantity(&order_quantity, line)?;
        if planned_quantity <= 0 {
            return Err(format!("Schedule row {line}: linked order quantity is invalid."));
        }

        let workers_count = dataset_integer(row, "assigned_workers", line)?;
        let machines_count = dataset_integer(row, "assigned_machines", line)?;

        if workers_count < 0 || machines_count < 0 {
            return Err(format!("Schedule row {line}: assigned counts cannot be negative."));
        }

        let added = import_dataset_record(
            &transaction, "production_schedules", "id", &id, None,
            vec![
                ("order_id", Value::Text(order_id)),
                ("stage", Value::Text(stage)),
                ("planned_quantity", Value::Integer(planned_quantity)),
                ("start_date", text(row, "start_date")),
                ("target_date", text(row, "target_date")),
                ("status", Value::Text("Planned".to_string())),
                ("notes", text(row, "notes")),
                ("assigned_workers_count", Value::Integer(workers_count)),
                ("assigned_machines_count", Value::Integer(machines_count)),
            ],
        )?;

        if added { summary.production_schedules_added += 1; }
        else { summary.production_schedules_skipped += 1; }
    }

    transaction.commit()
        .map_err(|error| format!("Could not complete dataset import: {error}"))?;

    Ok(summary)
}
#[tauri::command]
fn list_workers(app: AppHandle) -> Result<Vec<Worker>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT id, employee_code, name, phone, address,
                    designation, department, skills, joining_date,
                    status, notes, created_at
             FROM workers
             ORDER BY name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(Worker {
                id: row.get(0)?,
                employee_code: row.get(1)?,
                name: row.get(2)?,
                phone: row.get(3)?,
                address: row.get(4)?,
                designation: row.get(5)?,
                department: row.get(6)?,
                skills: row.get(7)?,
                joining_date: row.get(8)?,
                status: row.get(9)?,
                notes: row.get(10)?,
                created_at: row.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut workers = Vec::new();

    for worker in rows {
        workers.push(worker.map_err(|e| e.to_string())?);
    }

    Ok(workers)
}

#[tauri::command]
fn create_worker(
    app: AppHandle,
    employee_code: String,
    name: String,
    phone: String,
    address: String,
    designation: String,
    department: String,
    skills: String,
    joining_date: String,
    status: String,
    notes: String,
) -> Result<(), String> {
    if employee_code.trim().is_empty() {
        return Err("Employee ID is required.".into());
    }

    if name.trim().is_empty() {
        return Err("Worker name is required.".into());
    }

    if !["Active", "Inactive", "On Leave"].contains(&status.as_str()) {
        return Err("Invalid worker status.".into());
    }

    let connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    connection
        .execute(
            "INSERT INTO workers (
                id, employee_code, name, phone, address,
                designation, department, skills, joining_date,
                status, notes
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                format!("WRK-{timestamp}"),
                employee_code.trim(),
                name.trim(),
                phone.trim(),
                address.trim(),
                designation.trim(),
                department.trim(),
                skills.trim(),
                joining_date.trim(),
                status,
                notes.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "This Employee ID already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    Ok(())
}

#[tauri::command]
fn update_worker(
    app: AppHandle,
    id: String,
    employee_code: String,
    name: String,
    phone: String,
    address: String,
    designation: String,
    department: String,
    skills: String,
    joining_date: String,
    status: String,
    notes: String,
) -> Result<(), String> {
    if employee_code.trim().is_empty() {
        return Err("Employee ID is required.".into());
    }

    if name.trim().is_empty() {
        return Err("Worker name is required.".into());
    }

    if !["Active", "Inactive", "On Leave"].contains(&status.as_str()) {
        return Err("Invalid worker status.".into());
    }

    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "UPDATE workers
             SET employee_code = ?1,
                 name = ?2,
                 phone = ?3,
                 address = ?4,
                 designation = ?5,
                 department = ?6,
                 skills = ?7,
                 joining_date = ?8,
                 status = ?9,
                 notes = ?10
             WHERE id = ?11",
            params![
                employee_code.trim(),
                name.trim(),
                phone.trim(),
                address.trim(),
                designation.trim(),
                department.trim(),
                skills.trim(),
                joining_date.trim(),
                status,
                notes.trim(),
                id
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "This Employee ID already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    if changed == 0 {
        return Err("Worker not found.".into());
    }

    Ok(())
}

#[tauri::command]
fn delete_worker(app: AppHandle, id: String) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let changed = connection
        .execute("DELETE FROM workers WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Worker not found.".into());
    }

    Ok(())
}

// Machine management commands.
#[tauri::command]
fn list_machines(app: AppHandle) -> Result<Vec<Machine>, String> {
    let connection = database_connection(&app)?;
    let mut statement = connection
        .prepare(
            "SELECT id, machine_code, name, machine_type, brand, model,
                    department, location, capacity_per_hour, capacity_unit,
                    status, purchase_date, last_maintenance_date,
                    next_maintenance_date, notes, created_at
             FROM machines
             ORDER BY name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(Machine {
                id: row.get(0)?,
                machine_code: row.get(1)?,
                name: row.get(2)?,
                machine_type: row.get(3)?,
                brand: row.get(4)?,
                model: row.get(5)?,
                department: row.get(6)?,
                location: row.get(7)?,
                capacity_per_hour: row.get(8)?,
                capacity_unit: row.get(9)?,
                status: row.get(10)?,
                purchase_date: row.get(11)?,
                last_maintenance_date: row.get(12)?,
                next_maintenance_date: row.get(13)?,
                notes: row.get(14)?,
                created_at: row.get(15)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut machines = Vec::new();
    for row in rows {
        machines.push(row.map_err(|e| e.to_string())?);
    }
    Ok(machines)
}

#[tauri::command]
fn create_machine(
    app: AppHandle,
    machine_code: String,
    name: String,
    machine_type: String,
    brand: String,
    model: String,
    department: String,
    location: String,
    capacity_per_hour: f64,
    capacity_unit: String,
    status: String,
    purchase_date: String,
    last_maintenance_date: String,
    next_maintenance_date: String,
    notes: String,
) -> Result<(), String> {
    if machine_code.trim().is_empty() || name.trim().is_empty() || machine_type.trim().is_empty() {
        return Err("Machine ID, name and machine type are required.".into());
    }

    if !capacity_per_hour.is_finite() || capacity_per_hour < 0.0 {
        return Err("Capacity must be a valid non-negative number.".into());
    }

    if capacity_unit.trim().is_empty() {
        return Err("Capacity unit is required.".into());
    }

    if !["Active", "Idle", "Maintenance", "Inactive"].contains(&status.as_str()) {
        return Err("Invalid machine status.".into());
    }

    let connection = database_connection(&app)?;
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    connection
        .execute(
            "INSERT INTO machines (
                id, machine_code, name, machine_type, brand, model,
                department, location, capacity_per_hour, capacity_unit,
                status, purchase_date, last_maintenance_date,
                next_maintenance_date, notes
             ) VALUES (
                ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10,
                ?11, ?12, ?13, ?14, ?15
             )",
            params![
                format!("MCH-{timestamp}"),
                machine_code.trim(),
                name.trim(),
                machine_type.trim(),
                brand.trim(),
                model.trim(),
                department.trim(),
                location.trim(),
                capacity_per_hour,
                capacity_unit.trim(),
                status,
                purchase_date.trim(),
                last_maintenance_date.trim(),
                next_maintenance_date.trim(),
                notes.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "This Machine ID already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    Ok(())
}

#[tauri::command]
fn update_machine(
    app: AppHandle,
    id: String,
    machine_code: String,
    name: String,
    machine_type: String,
    brand: String,
    model: String,
    department: String,
    location: String,
    capacity_per_hour: f64,
    capacity_unit: String,
    status: String,
    purchase_date: String,
    last_maintenance_date: String,
    next_maintenance_date: String,
    notes: String,
) -> Result<(), String> {
    if id.trim().is_empty()
        || machine_code.trim().is_empty()
        || name.trim().is_empty()
        || machine_type.trim().is_empty()
    {
        return Err("Machine ID, name and machine type are required.".into());
    }

    if !capacity_per_hour.is_finite() || capacity_per_hour < 0.0 {
        return Err("Capacity must be a valid non-negative number.".into());
    }

    if capacity_unit.trim().is_empty() {
        return Err("Capacity unit is required.".into());
    }

    if !["Active", "Idle", "Maintenance", "Inactive"].contains(&status.as_str()) {
        return Err("Invalid machine status.".into());
    }

    let connection = database_connection(&app)?;
    let changed = connection
        .execute(
            "UPDATE machines SET
                machine_code = ?1,
                name = ?2,
                machine_type = ?3,
                brand = ?4,
                model = ?5,
                department = ?6,
                location = ?7,
                capacity_per_hour = ?8,
                capacity_unit = ?9,
                status = ?10,
                purchase_date = ?11,
                notes = ?12
                WHERE id = ?13",
            params![
                machine_code.trim(),
                name.trim(),
                machine_type.trim(),
                brand.trim(),
                model.trim(),
                department.trim(),
                location.trim(),
                capacity_per_hour,
                capacity_unit.trim(),
                status,
               purchase_date.trim(),
                notes.trim(),
                id.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "This Machine ID already exists.".to_string()
            } else {
                e.to_string()
            }
        })?;

    if changed == 0 {
        return Err("Machine not found.".into());
    }

    Ok(())
}

#[tauri::command]
fn delete_machine(app: AppHandle, id: String) -> Result<(), String> {
    let connection = database_connection(&app)?;
    let changed = connection
        .execute("DELETE FROM machines WHERE id = ?1", params![id.trim()])
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Machine not found.".into());
    }
    
    Ok(())
}

#[tauri::command]
fn list_machine_maintenance(
    app: AppHandle,
    machine_id: String,
) -> Result<Vec<MachineMaintenance>, String> {
    let connection = database_connection(&app)?;
    let mut statement = connection
        .prepare(
            "SELECT mm.id, mm.machine_id, m.machine_code, m.name,
                    mm.service_date, mm.maintenance_type, mm.description,
                    mm.cost, mm.next_service_date, mm.performed_by,
                    mm.notes, mm.created_at
             FROM machine_maintenance mm
             JOIN machines m ON m.id = mm.machine_id
             WHERE mm.machine_id = ?1
             ORDER BY mm.service_date DESC, mm.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map(params![machine_id.trim()], |row| {
            Ok(MachineMaintenance {
                id: row.get(0)?,
                machine_id: row.get(1)?,
                machine_code: row.get(2)?,
                machine_name: row.get(3)?,
                service_date: row.get(4)?,
                maintenance_type: row.get(5)?,
                description: row.get(6)?,
                cost: row.get(7)?,
                next_service_date: row.get(8)?,
                performed_by: row.get(9)?,
                notes: row.get(10)?,
                created_at: row.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut records = Vec::new();
    for row in rows {
        records.push(row.map_err(|e| e.to_string())?);
    }
    Ok(records)
}

#[tauri::command]
fn create_machine_maintenance(
    app: AppHandle,
    machine_id: String,
    service_date: String,
    maintenance_type: String,
    description: String,
    cost: f64,
    next_service_date: String,
    performed_by: String,
    notes: String,
) -> Result<(), String> {
    if machine_id.trim().is_empty()
        || service_date.trim().is_empty()
        || maintenance_type.trim().is_empty()
    {
        return Err("Machine, service date and maintenance type are required.".into());
    }

    if !next_service_date.trim().is_empty()
        && next_service_date.trim() < service_date.trim()
    {
        return Err("Next service date cannot be earlier than the service date.".into());
    }

    if !cost.is_finite() || cost < 0.0 {
        return Err("Maintenance cost must be a valid non-negative number.".into());
    }

    let mut connection = database_connection(&app)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let record_id = format!("MNT-{timestamp}");

    transaction
        .execute(
            "INSERT INTO machine_maintenance (
                id, machine_id, service_date, maintenance_type,
                description, cost, next_service_date, performed_by, notes
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                record_id,
                machine_id.trim(),
                service_date.trim(),
                maintenance_type.trim(),
                description.trim(),
                cost,
                next_service_date.trim(),
                performed_by.trim(),
                notes.trim()
            ],
        )
        .map_err(|e| e.to_string())?;

    sync_machine_maintenance_summary(&transaction, machine_id.trim())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}

fn sync_machine_maintenance_summary(
    connection: &Connection,
    machine_id: &str,
) -> Result<(), String> {
    connection
        .execute(
            "UPDATE machines
             SET last_maintenance_date = COALESCE(
                    (
                        SELECT service_date
                        FROM machine_maintenance
                        WHERE machine_id = ?1
                        ORDER BY service_date DESC, created_at DESC, id DESC
                        LIMIT 1
                    ), ''
                 ),
                 next_maintenance_date = COALESCE(
                    (
                        SELECT next_service_date
                        FROM machine_maintenance
                        WHERE machine_id = ?1
                        ORDER BY service_date DESC, created_at DESC, id DESC
                        LIMIT 1
                    ), ''
                 )
             WHERE id = ?1",
            params![machine_id],
        )
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
fn delete_machine_maintenance(app: AppHandle, id: String) -> Result<(), String> {
    if id.trim().is_empty() {
        return Err("Maintenance record ID is required.".into());
    }

    let mut connection = database_connection(&app)?;
    let transaction = connection.transaction().map_err(|e| e.to_string())?;

    let machine_id: Option<String> = transaction
        .query_row(
            "SELECT machine_id FROM machine_maintenance WHERE id = ?1",
            params![id.trim()],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let machine_id =
        machine_id.ok_or_else(|| "Maintenance record not found.".to_string())?;

    transaction
        .execute(
            "DELETE FROM machine_maintenance WHERE id = ?1",
            params![id.trim()],
        )
        .map_err(|e| e.to_string())?;

    sync_machine_maintenance_summary(&transaction, &machine_id)?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}
#[tauri::command]
fn create_material(
    app: AppHandle,
    sku: String,
    name: String,
    category: String,
    unit: String,
    minimum_stock: f64,
    notes: String,
) -> Result<Material, String> {
    if sku.trim().is_empty()
        || name.trim().is_empty()
        || category.trim().is_empty()
        || unit.trim().is_empty()
    {
        return Err("SKU, name, category and unit are required.".into());
    }

    if !minimum_stock.is_finite() || minimum_stock < 0.0 {
        return Err("Minimum stock must be a valid non-negative number.".into());
    }

    let connection = database_connection(&app)?;

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let material = Material {
        id: format!("MAT-{timestamp}"),
        sku: sku.trim().to_string(),
        name: name.trim().to_string(),
        category: category.trim().to_string(),
        unit: unit.trim().to_string(),
        minimum_stock,
        current_stock: 0.0,
        notes: notes.trim().to_string(),
        created_at: String::new(),
    };

    connection
        .execute(
            "INSERT INTO materials
                (id, sku, name, category, unit, minimum_stock, notes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                material.id,
                material.sku,
                material.name,
                material.category,
                material.unit,
                material.minimum_stock,
                material.notes,
            ],
        )
        .map_err(|e| e.to_string())?;

    let mut saved = material;

    saved.created_at = connection
        .query_row(
            "SELECT created_at FROM materials WHERE id = ?1",
            params![saved.id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    Ok(saved)
}

// Update an existing material.
#[tauri::command]
fn update_material(
    app: AppHandle,
    id: String,
    sku: String,
    name: String,
    category: String,
    unit: String,
    minimum_stock: f64,
    notes: String,
) -> Result<Material, String> {
    if id.trim().is_empty()
        || sku.trim().is_empty()
        || name.trim().is_empty()
        || category.trim().is_empty()
        || unit.trim().is_empty()
    {
        return Err("ID, SKU, name, category and unit are required.".into());
    }

    if !minimum_stock.is_finite() || minimum_stock < 0.0 {
        return Err("Minimum stock must be a valid non-negative number.".into());
    }

    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "UPDATE materials
             SET sku = ?1,
                 name = ?2,
                 category = ?3,
                 unit = ?4,
                 minimum_stock = ?5,
                 notes = ?6
             WHERE id = ?7",
            params![
                sku.trim(),
                name.trim(),
                category.trim(),
                unit.trim(),
                minimum_stock,
                notes.trim(),
                id.trim(),
            ],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Material not found.".into());
    }

    let material = connection
        .query_row(
            "SELECT
                m.id,
                m.sku,
                m.name,
                m.category,
                m.unit,
                m.minimum_stock,
                COALESCE(
                    (SELECT SUM(t.quantity_change)
                     FROM inventory_transactions t
                     WHERE t.material_id = m.id),
                    0
                ),
                m.notes,
                m.created_at
             FROM materials m
             WHERE m.id = ?1",
            params![id.trim()],
            |row| {
                Ok(Material {
                    id: row.get(0)?,
                    sku: row.get(1)?,
                    name: row.get(2)?,
                    category: row.get(3)?,
                    unit: row.get(4)?,
                    minimum_stock: row.get(5)?,
                    current_stock: row.get(6)?,
                    notes: row.get(7)?,
                    created_at: row.get(8)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    Ok(material)
}

// Delete a material. Existing inventory history prevents deletion.
#[tauri::command]
fn delete_material(app: AppHandle, id: String) -> Result<(), String> {
    if id.trim().is_empty() {
        return Err("Material ID is required.".into());
    }

    let connection = database_connection(&app)?;

    let changed = connection
        .execute("DELETE FROM materials WHERE id = ?1", params![id.trim()])
        .map_err(|e| {
            format!("Could not delete material. It may have inventory history. Details: {e}")
        })?;

    if changed == 0 {
        return Err("Material not found.".into());
    }

    Ok(())
}

// List inventory transaction history.
#[tauri::command]
fn list_inventory_transactions(app: AppHandle) -> Result<Vec<InventoryTransaction>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT
                t.id,
                t.material_id,
                m.name,
                m.sku,
                t.transaction_type,
                t.quantity_change,
                t.transaction_date,
                t.reference,
                t.notes,
                t.created_at
             FROM inventory_transactions t
             INNER JOIN materials m ON m.id = t.material_id
             ORDER BY t.transaction_date DESC, t.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(InventoryTransaction {
                id: row.get(0)?,
                material_id: row.get(1)?,
                material_name: row.get(2)?,
                sku: row.get(3)?,
                transaction_type: row.get(4)?,
                quantity_change: row.get(5)?,
                transaction_date: row.get(6)?,
                reference: row.get(7)?,
                notes: row.get(8)?,
                created_at: row.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut transactions = Vec::new();

    for transaction in rows {
        transactions.push(transaction.map_err(|e| e.to_string())?);
    }

    Ok(transactions)
}

// Create a stock transaction with atomic balance validation.
#[tauri::command]
fn create_inventory_transaction(
    app: AppHandle,
    material_id: String,
    transaction_type: String,
    quantity: f64,
    transaction_date: String,
    reference: String,
    notes: String,
) -> Result<InventoryTransaction, String> {
    if material_id.trim().is_empty() {
        return Err("Material is required.".into());
    }

    if !quantity.is_finite() || quantity == 0.0 {
        return Err("Quantity must be a valid non-zero number.".into());
    }

    if transaction_date.trim().is_empty() {
        return Err("Transaction date is required.".into());
    }

    let quantity_change = match transaction_type.as_str() {
        "Stock In" => {
            if quantity <= 0.0 {
                return Err("Stock In quantity must be positive.".into());
            }
            quantity
        }
        "Stock Out" => {
            if quantity <= 0.0 {
                return Err("Stock Out quantity must be positive.".into());
            }
            -quantity
        }
        "Adjustment" => quantity,
        _ => {
            return Err("Invalid transaction type.".into());
        }
    };

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    let material_exists: bool = transaction
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM materials WHERE id = ?1
             )",
            params![material_id.trim()],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if !material_exists {
        return Err("Material not found.".into());
    }

    let current_stock: f64 = transaction
        .query_row(
            "SELECT COALESCE(SUM(quantity_change), 0)
             FROM inventory_transactions
             WHERE material_id = ?1",
            params![material_id.trim()],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let new_stock = current_stock + quantity_change;

    if new_stock < -0.0000001 {
        return Err(format!("Insufficient stock. Available: {current_stock}"));
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();

    let id = format!("INV-{timestamp}");

    transaction
        .execute(
            "INSERT INTO inventory_transactions (
                id,
                material_id,
                transaction_type,
                quantity_change,
                transaction_date,
                reference,
                notes
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id,
                material_id.trim(),
                transaction_type,
                quantity_change,
                transaction_date.trim(),
                reference.trim(),
                notes.trim(),
            ],
        )
        .map_err(|e| e.to_string())?;

    let saved = transaction
        .query_row(
            "SELECT
                t.id,
                t.material_id,
                m.name,
                m.sku,
                t.transaction_type,
                t.quantity_change,
                t.transaction_date,
                t.reference,
                t.notes,
                t.created_at
             FROM inventory_transactions t
             INNER JOIN materials m ON m.id = t.material_id
             WHERE t.id = ?1",
            params![id],
            |row| {
                Ok(InventoryTransaction {
                    id: row.get(0)?,
                    material_id: row.get(1)?,
                    material_name: row.get(2)?,
                    sku: row.get(3)?,
                    transaction_type: row.get(4)?,
                    quantity_change: row.get(5)?,
                    transaction_date: row.get(6)?,
                    reference: row.get(7)?,
                    notes: row.get(8)?,
                    created_at: row.get(9)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(saved)
}
// List all production history entries.
#[tauri::command]
fn list_production_entries(app: AppHandle) -> Result<Vec<ProductionEntry>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT id, order_id, stage, completed_quantity,
                    production_date, notes, created_at
             FROM production_entries
             ORDER BY production_date DESC, rowid DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(ProductionEntry {
                id: row.get(0)?,
                order_id: row.get(1)?,
                stage: row.get(2)?,
                completed_quantity: row.get(3)?,
                production_date: row.get(4)?,
                notes: row.get(5)?,
                created_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut entries = Vec::new();

    for entry in rows {
        entries.push(entry.map_err(|e| e.to_string())?);
    }

    Ok(entries)
}

// List saved Start/Stop states for production orders.
#[tauri::command]
fn list_production_control_statuses(
    app: AppHandle,
) -> Result<Vec<ProductionControlStatus>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT order_id, status
             FROM production_control_status
             ORDER BY order_id",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(ProductionControlStatus {
                order_id: row.get(0)?,
                status: row.get(1)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut statuses = Vec::new();

    for status in rows {
        statuses.push(status.map_err(|e| e.to_string())?);
    }

    Ok(statuses)
}

// Save or update an order's production Start/Stop state.
#[tauri::command]
fn set_production_control_status(
    app: AppHandle,
    order_id: String,
    status: String,
) -> Result<(), String> {
    if !["Started", "Stopped"].contains(&status.as_str()) {
        return Err("Invalid production control status.".into());
    }

    let connection = database_connection(&app)?;

    let order_exists: Option<String> = connection
        .query_row(
            "SELECT id FROM orders WHERE id = ?1",
            params![order_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if order_exists.is_none() {
        return Err("Order not found.".into());
    }

    connection
        .execute(
            "INSERT INTO production_control_status (order_id, status)
             VALUES (?1, ?2)
             ON CONFLICT(order_id) DO UPDATE SET
                status = excluded.status,
                updated_at = CURRENT_TIMESTAMP",
            params![order_id, status],
        )
        .map_err(|e| e.to_string())?;

    Ok(())
}

// Create a production history entry.
// Synchronize BOM-based inventory issues for a Cutting production entry.
fn sync_cutting_material_issues(
    transaction: &rusqlite::Transaction<'_>,
    production_entry_id: &str,
    order_id: &str,
    stage: &str,
    completed_quantity: i64,
    production_date: &str,
) -> Result<(), String> {
    let existing_issues = {
        let mut statement = transaction
            .prepare(
                "SELECT id, material_id, quantity_change
                 FROM inventory_transactions
                 WHERE production_entry_id = ?1",
            )
            .map_err(|e| e.to_string())?;

        let rows = statement
            .query_map(params![production_entry_id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, f64>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?
    };

    let mut existing_by_material: HashMap<String, (String, f64)> =
        existing_issues
            .into_iter()
            .map(|(id, material_id, quantity_change)| {
                (material_id, (id, quantity_change))
            })
            .collect();

    let new_issues = if stage == "Cutting" && completed_quantity > 0 {
        let product: String = transaction
            .query_row(
                "SELECT product FROM orders WHERE id = ?1",
                params![order_id],
                |row| row.get(0),
            )
            .map_err(|_| "Order not found for production material issue.".to_string())?;

        let bom_items = {
            let mut statement = transaction
                .prepare(
                    "SELECT bi.material_id, m.name, bi.quantity_per_unit
                     FROM product_bom_items bi
                     INNER JOIN product_boms b ON b.id = bi.bom_id
                     INNER JOIN materials m ON m.id = bi.material_id
                     WHERE b.product_name = ?1 COLLATE NOCASE
                     ORDER BY m.name COLLATE NOCASE",
                )
                .map_err(|e| e.to_string())?;

            let rows = statement
                .query_map(params![product], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, f64>(2)?,
                    ))
                })
                .map_err(|e| e.to_string())?;

            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?
        };

        bom_items
            .into_iter()
            .map(|(material_id, material_name, quantity_per_unit)| {
                let required = completed_quantity as f64 * quantity_per_unit;

                if !required.is_finite() || required <= 0.0 {
                    return Err(format!(
                        "Invalid BOM consumption for material {material_name}."
                    ));
                }

                Ok((material_id, material_name, required))
            })
            .collect::<Result<Vec<_>, String>>()?
    } else {
        Vec::new()
    };

    let new_material_ids: HashSet<String> = new_issues
        .iter()
        .map(|(material_id, _, _)| material_id.clone())
        .collect();

    // Remove issues for materials no longer required by this entry.
    for (material_id, (issue_id, _)) in &existing_by_material {
        if !new_material_ids.contains(material_id) {
            transaction
                .execute(
                    "DELETE FROM inventory_transactions
                     WHERE id = ?1 AND production_entry_id = ?2",
                    params![issue_id, production_entry_id],
                )
                .map_err(|e| e.to_string())?;
        }
    }

    for (material_id, material_name, required_quantity) in new_issues {
        let existing = existing_by_material.remove(&material_id);
        let old_change = existing
            .as_ref()
            .map(|(_, quantity_change)| *quantity_change)
            .unwrap_or(0.0);

        let current_stock: f64 = transaction
            .query_row(
                "SELECT COALESCE(SUM(quantity_change), 0)
                 FROM inventory_transactions
                 WHERE material_id = ?1",
                params![material_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        // Exclude this entry's previous issue before validating the revised issue.
        let stock_before_this_issue = current_stock - old_change;
        let revised_stock = stock_before_this_issue - required_quantity;

        if revised_stock < -0.0000001 {
            return Err(format!(
                "Insufficient stock for {}. Available before this production entry: {}. Required: {}.",
                material_name,
                stock_before_this_issue.max(0.0),
                required_quantity
            ));
        }

        let notes = format!(
            "Automatic BOM material issue for Cutting entry {production_entry_id}."
        );
        let reference = format!("Production: {order_id}");

        if let Some((issue_id, _)) = existing {
            transaction
                .execute(
                    "UPDATE inventory_transactions
                     SET quantity_change = ?1,
                         transaction_date = ?2,
                         reference = ?3,
                         notes = ?4,
                         order_id = ?5,
                         transaction_type = 'Stock Out'
                     WHERE id = ?6",
                    params![
                        -required_quantity,
                        production_date,
                        reference,
                        notes,
                        order_id,
                        issue_id
                    ],
                )
                .map_err(|e| e.to_string())?;
        } else {
            let issue_id = generate_secure_id("INV")?;

            transaction
                .execute(
                    "INSERT INTO inventory_transactions (
                        id, material_id, transaction_type, quantity_change,
                        transaction_date, reference, notes, order_id,
                        production_entry_id
                     )
                     VALUES (?1, ?2, 'Stock Out', ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        issue_id,
                        material_id,
                        -required_quantity,
                        production_date,
                        reference,
                        notes,
                        order_id,
                        production_entry_id
                    ],
                )
                .map_err(|e| e.to_string())?;
        }
    }

    Ok(())
}

#[tauri::command]
fn create_production_entry(
    app: AppHandle,
    order_id: String,
    stage: String,
    completed_quantity: i64,
    production_date: String,
    notes: String,
) -> Result<ProductionEntry, String> {
    validate_production_stage(&stage)?;

    if production_date.trim().is_empty() {
        return Err("Production date is required.".into());
    }

    if !is_valid_schedule_date(production_date.trim()) {
        return Err("Invalid production date. Use a valid YYYY-MM-DD date.".into());
    }

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    validate_production_quantity(
        &transaction,
        &order_id,
        &stage,
        completed_quantity,
        None,
    )?;

    let id = generate_secure_id("PROD")?;

    transaction
        .execute(
            "INSERT INTO production_entries
             (id, order_id, stage, completed_quantity,
              production_date, notes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                id,
                order_id,
                stage,
                completed_quantity,
                production_date.trim(),
                notes.trim()
            ],
        )
        .map_err(|e| e.to_string())?;

    sync_cutting_material_issues(
        &transaction,
        &id,
        &order_id,
        &stage,
        completed_quantity,
        production_date.trim(),
    )?;

    let entry = transaction
        .query_row(
            "SELECT id, order_id, stage, completed_quantity,
                    production_date, notes, created_at
             FROM production_entries WHERE id = ?1",
            params![id],
            |row| {
                Ok(ProductionEntry {
                    id: row.get(0)?,
                    order_id: row.get(1)?,
                    stage: row.get(2)?,
                    completed_quantity: row.get(3)?,
                    production_date: row.get(4)?,
                    notes: row.get(5)?,
                    created_at: row.get(6)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(entry)
}
// Update an existing production history entry.
#[tauri::command]
fn update_production_entry(
    app: AppHandle,
    id: String,
    order_id: String,
    stage: String,
    completed_quantity: i64,
    production_date: String,
    notes: String,
) -> Result<(), String> {
    validate_production_stage(&stage)?;

    if production_date.trim().is_empty() {
        return Err("Production date is required.".into());
    }

    if !is_valid_schedule_date(production_date.trim()) {
        return Err("Invalid production date. Use a valid YYYY-MM-DD date.".into());
    }

    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    validate_production_quantity(
        &transaction,
        &order_id,
        &stage,
        completed_quantity,
        Some(&id),
    )?;

    let changed = transaction
        .execute(
            "UPDATE production_entries
             SET order_id = ?1, stage = ?2, completed_quantity = ?3,
                 production_date = ?4, notes = ?5
             WHERE id = ?6",
            params![
                order_id,
                stage,
                completed_quantity,
                production_date.trim(),
                notes.trim(),
                id
            ],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Production entry not found.".into());
    }

    sync_cutting_material_issues(
        &transaction,
        &id,
        &order_id,
        &stage,
        completed_quantity,
        production_date.trim(),
    )?;

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}
// Delete a production history entry.
#[tauri::command]
fn delete_production_entry(app: AppHandle, id: String) -> Result<(), String> {
    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;

    // Removing the linked Stock Out rows restores the stock issued by this entry.
    sync_cutting_material_issues(
        &transaction,
        &id,
        "",
        "Deleted",
        0,
        "",
    )?;

    let changed = transaction
        .execute(
            "DELETE FROM production_entries WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Production entry not found.".into());
    }

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}
fn is_valid_schedule_date(value: &str) -> bool {
    let parts: Vec<&str> = value.split('-').collect();

    if parts.len() != 3 || parts[0].len() != 4 || parts[1].len() != 2 || parts[2].len() != 2 {
        return false;
    }

    let year = match parts[0].parse::<i32>() {
        Ok(value) => value,
        Err(_) => return false,
    };

    let month = match parts[1].parse::<u32>() {
        Ok(value) => value,
        Err(_) => return false,
    };

    let day = match parts[2].parse::<u32>() {
        Ok(value) => value,
        Err(_) => return false,
    };

    let leap_year = year % 400 == 0 || (year % 4 == 0 && year % 100 != 0);

    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap_year => 29,
        2 => 28,
        _ => return false,
    };

    day >= 1 && day <= days_in_month
}

fn validate_schedule(
    stage: &str,
    planned_quantity: i64,
    start_date: &str,
    target_date: &str,
    status: &str,
) -> Result<(), String> {
    validate_production_stage(stage)?;

    if planned_quantity <= 0 {
        return Err("Planned quantity must be greater than zero.".into());
    }

    let start = start_date.trim();
    let target = target_date.trim();

    if !is_valid_schedule_date(start) {
        return Err("Invalid start date. Use a valid YYYY-MM-DD date.".into());
    }

    if !is_valid_schedule_date(target) {
        return Err("Invalid target date. Use a valid YYYY-MM-DD date.".into());
    }

    if target < start {
        return Err("Target date cannot be earlier than start date.".into());
    }

    if !["Planned", "In Progress", "Completed", "Delayed"].contains(&status) {
        return Err("Invalid schedule status.".into());
    }

    Ok(())
}
#[tauri::command]
fn list_production_schedules(app: AppHandle) -> Result<Vec<ProductionSchedule>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT s.id, s.order_id, o.buyer, o.product, o.quantity,
                s.stage, s.planned_quantity,
                COALESCE((
                    SELECT SUM(p.completed_quantity)
                    FROM production_entries p
                    WHERE p.order_id = s.order_id AND p.stage = s.stage
                ), 0),
                s.start_date, s.target_date, s.status, s.notes, s.created_at
         FROM production_schedules s
         JOIN orders o ON o.id = s.order_id
         ORDER BY s.start_date ASC, s.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([], |row| {
            Ok(ProductionSchedule {
                id: row.get(0)?,
                order_id: row.get(1)?,
                buyer: row.get(2)?,
                product: row.get(3)?,
                order_quantity: row.get(4)?,
                stage: row.get(5)?,
                planned_quantity: row.get(6)?,
                actual_quantity: row.get(7)?,
                start_date: row.get(8)?,
                target_date: row.get(9)?,
                status: row.get(10)?,
                notes: row.get(11)?,
                created_at: row.get(12)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut schedules = Vec::new();

    for row in rows {
        schedules.push(row.map_err(|e| e.to_string())?);
    }

    Ok(schedules)
}

#[tauri::command]
fn list_schedule_workers(
    app: AppHandle,
    schedule_id: String,
) -> Result<Vec<ScheduleWorkerAllocation>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT a.schedule_id, w.id, w.employee_code, w.name,
                    w.designation, w.department, w.status
             FROM production_schedule_workers a
             JOIN workers w ON w.id = a.worker_id
             WHERE a.schedule_id = ?
             ORDER BY w.name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([schedule_id.as_str()], |row| {
            Ok(ScheduleWorkerAllocation {
                schedule_id: row.get(0)?,
                worker_id: row.get(1)?,
                employee_code: row.get(2)?,
                worker_name: row.get(3)?,
                designation: row.get(4)?,
                department: row.get(5)?,
                status: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut allocations = Vec::new();
    for row in rows {
        allocations.push(row.map_err(|e| e.to_string())?);
    }

    Ok(allocations)
}

#[tauri::command]
fn list_schedule_machines(
    app: AppHandle,
    schedule_id: String,
) -> Result<Vec<ScheduleMachineAllocation>, String> {
    let connection = database_connection(&app)?;

    let mut statement = connection
        .prepare(
            "SELECT a.schedule_id, m.id, m.machine_code, m.name,
                    m.machine_type, m.department, m.capacity_per_hour,
                    m.capacity_unit, m.status
             FROM production_schedule_machines a
             JOIN machines m ON m.id = a.machine_id
             WHERE a.schedule_id = ?
             ORDER BY m.name COLLATE NOCASE ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = statement
        .query_map([schedule_id.as_str()], |row| {
            Ok(ScheduleMachineAllocation {
                schedule_id: row.get(0)?,
                machine_id: row.get(1)?,
                machine_code: row.get(2)?,
                machine_name: row.get(3)?,
                machine_type: row.get(4)?,
                department: row.get(5)?,
                capacity_per_hour: row.get(6)?,
                capacity_unit: row.get(7)?,
                status: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut allocations = Vec::new();
    for row in rows {
        allocations.push(row.map_err(|e| e.to_string())?);
    }

    Ok(allocations)
}
#[tauri::command]
fn assign_schedule_worker(
    app: AppHandle,
    schedule_id: String,
    worker_id: String,
) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let status: Option<String> = connection
        .query_row(
            "SELECT status FROM workers WHERE id = ?1",
            [&worker_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    match status.as_deref() {
        None => return Err("Worker not found.".into()),
        Some("Active") => {}
        Some(_) => return Err("Only active workers can be assigned.".into()),
    }

    let conflict: Option<(String, String, String)> = connection
        .query_row(
            "SELECT other.id, other.start_date, other.target_date
             FROM production_schedule_workers allocation
             JOIN production_schedules other ON other.id = allocation.schedule_id
             JOIN production_schedules current ON current.id = ?2
             WHERE allocation.worker_id = ?1
               AND other.id != current.id
               AND other.status != 'Completed'
               AND other.start_date <= current.target_date
               AND other.target_date >= current.start_date
             LIMIT 1",
            params![worker_id, schedule_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((conflict_id, start, target)) = conflict {
        return Err(format!(
            "Worker has a scheduling conflict with schedule {conflict_id} ({start} to {target})."
        ));
    }

    let changed = connection
        .execute(
            "INSERT OR IGNORE INTO production_schedule_workers
                (schedule_id, worker_id)
             VALUES (?1, ?2)",
            params![schedule_id, worker_id],
        )
        .map_err(|e| format!("Could not assign worker: {e}"))?;

    if changed == 0 {
        return Err("This worker is already assigned to the schedule.".into());
    }

    Ok(())
}

#[tauri::command]
fn remove_schedule_worker(
    app: AppHandle,
    schedule_id: String,
    worker_id: String,
) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "DELETE FROM production_schedule_workers
             WHERE schedule_id = ?1 AND worker_id = ?2",
            params![schedule_id, worker_id],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Worker assignment was not found.".into());
    }

    Ok(())
}

#[tauri::command]
fn assign_schedule_machine(
    app: AppHandle,
    schedule_id: String,
    machine_id: String,
) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let status: Option<String> = connection
        .query_row(
            "SELECT status FROM machines WHERE id = ?1",
            [&machine_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    match status.as_deref() {
        None => return Err("Machine not found.".into()),
        Some("Active") | Some("Idle") => {}
        Some(_) => return Err("Only active or idle machines can be assigned.".into()),
    }

    let conflict: Option<(String, String, String)> = connection
        .query_row(
            "SELECT other.id, other.start_date, other.target_date
             FROM production_schedule_machines allocation
             JOIN production_schedules other ON other.id = allocation.schedule_id
             JOIN production_schedules current ON current.id = ?2
             WHERE allocation.machine_id = ?1
               AND other.id != current.id
               AND other.status != 'Completed'
               AND other.start_date <= current.target_date
               AND other.target_date >= current.start_date
             LIMIT 1",
            params![machine_id, schedule_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((conflict_id, start, target)) = conflict {
        return Err(format!(
            "Machine has a scheduling conflict with schedule {conflict_id} ({start} to {target})."
        ));
    }

    let changed = connection
        .execute(
            "INSERT OR IGNORE INTO production_schedule_machines
                (schedule_id, machine_id)
             VALUES (?1, ?2)",
            params![schedule_id, machine_id],
        )
        .map_err(|e| format!("Could not assign machine: {e}"))?;

    if changed == 0 {
        return Err("This machine is already assigned to the schedule.".into());
    }

    Ok(())
}

#[tauri::command]
fn remove_schedule_machine(
    app: AppHandle,
    schedule_id: String,
    machine_id: String,
) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "DELETE FROM production_schedule_machines
             WHERE schedule_id = ?1 AND machine_id = ?2",
            params![schedule_id, machine_id],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Machine assignment was not found.".into());
    }

    Ok(())
}
#[tauri::command]
fn create_production_schedule(
    app: AppHandle,
    order_id: String,
    stage: String,
    planned_quantity: i64,
    start_date: String,
    target_date: String,
    status: String,
    notes: String,
) -> Result<(), String> {
    validate_schedule(&stage, planned_quantity, &start_date, &target_date, &status)?;

    let connection = database_connection(&app)?;

    let exists: bool = connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM orders WHERE id = ?1)",
            params![order_id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    if !exists {
        return Err("Selected order was not found.".into());
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();

    let id = format!("SCHED-{timestamp}");

    connection
        .execute(
            "INSERT INTO production_schedules
         (id, order_id, stage, planned_quantity, start_date, target_date, status, notes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                order_id,
                stage,
                planned_quantity,
                start_date.trim(),
                target_date.trim(),
                status,
                notes.trim()
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "A schedule already exists for this order and stage.".to_string()
            } else {
                e.to_string()
            }
        })?;

    Ok(())
}

#[tauri::command]
fn update_production_schedule(
    app: AppHandle,
    id: String,
    order_id: String,
    stage: String,
    planned_quantity: i64,
    start_date: String,
    target_date: String,
    status: String,
    notes: String,
) -> Result<(), String> {
    validate_schedule(&stage, planned_quantity, &start_date, &target_date, &status)?;

    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "UPDATE production_schedules
         SET order_id = ?1, stage = ?2, planned_quantity = ?3,
             start_date = ?4, target_date = ?5, status = ?6, notes = ?7
         WHERE id = ?8",
            params![
                order_id,
                stage,
                planned_quantity,
                start_date.trim(),
                target_date.trim(),
                status,
                notes.trim(),
                id
            ],
        )
        .map_err(|e| {
            if e.to_string().contains("UNIQUE constraint failed") {
                "A schedule already exists for this order and stage.".to_string()
            } else {
                e.to_string()
            }
        })?;

    if changed == 0 {
        return Err("Production schedule not found.".into());
    }

    Ok(())
}

#[tauri::command]
fn delete_production_schedule(app: AppHandle, id: String) -> Result<(), String> {
    let connection = database_connection(&app)?;

    let changed = connection
        .execute(
            "DELETE FROM production_schedules WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;

    if changed == 0 {
        return Err("Production schedule not found.".into());
    }

    Ok(())
}
#[tauri::command]
fn delete_all_operational_data(app: AppHandle) -> Result<(), String> {
    let mut connection = database_connection(&app)?;

    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    // Explicit whitelist: authentication and application settings are excluded.
    let tables = [
        // Purchase order dependencies
        "purchase_order_receipts",
        "purchase_order_items",
        "purchase_orders",

        // Product BOM and consumption rule dependencies
        "product_bom_items",
        "product_boms",
        "consumption_rule_items",
        "consumption_rules",

        // Inventory dependencies
        "inventory_transactions",

        // Production planning dependencies
        "production_schedule_workers",
        "production_schedule_machines",
        "production_schedules",
        "production_entries",
        "production_control_status",
        "machine_maintenance",

        // Import history and parent operational records
        "order_imports",
        "orders",
        "workers",
        "machines",
        "materials",
        "suppliers",
        "buyers",
    ];

    for table in tables {
        transaction
            .execute(&format!("DELETE FROM {table}"), [])
            .map_err(|e| format!("Failed to clear {table}: {e}"))?;
    }

    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}
#[tauri::command]
fn save_dataset_file(path: String, file_data: Vec<u8>) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("A valid dataset save path is required.".into());
    }

    let lower_path = path.to_lowercase();

    if !lower_path.ends_with(".csv") && !lower_path.ends_with(".xlsx") {
        return Err("Only CSV and XLSX files are supported.".into());
    }

    if file_data.is_empty() {
        return Err("The exported dataset is empty.".into());
    }

    std::fs::write(&path, &file_data)
        .map_err(|error| format!("Could not save dataset: {}", error))?;

    Ok(())
}
#[tauri::command]
fn save_pdf_file(path: String, pdf_data: Vec<u8>) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("A valid PDF save path is required.".into());
    }

    if !path.to_lowercase().ends_with(".pdf") {
        return Err("The selected file must have a .pdf extension.".into());
    }

    if pdf_data.is_empty() {
        return Err("The generated PDF is empty.".into());
    }

    std::fs::write(&path, &pdf_data)
        .map_err(|error| format!("Could not save PDF: {}", error))?;

    Ok(())
}
fn ensure_database_column(
    connection: &Connection,
    table: &str,
    column: &str,
    definition: &str,
) -> Result<(), String> {
    let mut statement = connection
        .prepare(&format!("PRAGMA table_info(\"{table}\")"))
        .map_err(|e| e.to_string())?;

    let columns = statement
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<String>, _>>()
        .map_err(|e| e.to_string())?;

    if !columns.iter().any(|existing| existing == column) {
        connection
            .execute_batch(&format!(
                "ALTER TABLE \"{table}\" ADD COLUMN {column} {definition};"
            ))
            .map_err(|e| {
                format!("Could not add {table}.{column}: {e}")
            })?;
    }

    Ok(())
}

fn migrate_database(connection: &mut Connection) -> Result<(), String> {
    let current_version: i64 = connection
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;

    const TARGET_VERSION: i64 = 8;

    if current_version > TARGET_VERSION {
        return Err(format!(
            "Database version {current_version} is newer than supported version {TARGET_VERSION}."
        ));
    }

    if current_version == TARGET_VERSION {
        return Ok(());
    }

    let transaction = connection
        .transaction()
        .map_err(|e| e.to_string())?;

    // Workers
    ensure_database_column(
        &transaction,
        "workers",
        "daily_capacity",
        "REAL NOT NULL DEFAULT 0",
    )?;

    ensure_database_column(
        &transaction,
        "workers",
        "salary",
        "REAL NOT NULL DEFAULT 0",
    )?;

    ensure_database_column(
        &transaction,
        "workers",
        "shift",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    // Machines
    ensure_database_column(
        &transaction,
        "machines",
        "capacity_per_day",
        "REAL NOT NULL DEFAULT 0",
    )?;

    // Orders
    ensure_database_column(
        &transaction,
        "orders",
        "buyer_id",
        "TEXT REFERENCES buyers(id) ON DELETE SET NULL",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "order_date",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "unit_price",
        "REAL NOT NULL DEFAULT 0",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "notes",
        "TEXT NOT NULL DEFAULT ''",
    )?;
    ensure_database_column(
        &transaction,
        "orders",
        "product_category",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "fabric_type",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "fabric_composition",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "fabric_gsm",
        "INTEGER",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "size_range",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "orders",
        "size_breakdown",
        "TEXT NOT NULL DEFAULT '[]'",
    )?;

    transaction
        .execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_orders_buyer_id
                ON orders(buyer_id);",
        )
        .map_err(|e| e.to_string())?;

    // Production schedules
    ensure_database_column(
        &transaction,
        "production_schedules",
        "assigned_workers_count",
        "INTEGER NOT NULL DEFAULT 0",
    )?;

    ensure_database_column(
        &transaction,
        "production_schedules",
        "assigned_machines_count",
        "INTEGER NOT NULL DEFAULT 0",
    )?;

    // Consumption rules for specification-based BOM suggestions.
    transaction
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS consumption_rules (
                id TEXT PRIMARY KEY,
                rule_name TEXT NOT NULL,
                product_category TEXT NOT NULL DEFAULT '',
                fabric_type TEXT NOT NULL DEFAULT '',
                fabric_composition TEXT NOT NULL DEFAULT '',
                gsm_min INTEGER,
                gsm_max INTEGER,
                is_active INTEGER NOT NULL DEFAULT 1
                    CHECK(is_active IN (0, 1)),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                CHECK(gsm_min IS NULL OR gsm_max IS NULL OR gsm_min <= gsm_max)
            );

            CREATE TABLE IF NOT EXISTS consumption_rule_items (
                id TEXT PRIMARY KEY,
                rule_id TEXT NOT NULL,
                material_id TEXT NOT NULL,
                quantity_per_unit REAL NOT NULL CHECK(quantity_per_unit > 0),
                wastage_percent REAL NOT NULL DEFAULT 0
                    CHECK(wastage_percent >= 0 AND wastage_percent <= 100),
                UNIQUE(rule_id, material_id),
                FOREIGN KEY(rule_id) REFERENCES consumption_rules(id)
                    ON DELETE CASCADE,
                FOREIGN KEY(material_id) REFERENCES materials(id)
                    ON DELETE RESTRICT
            );

            CREATE INDEX IF NOT EXISTS idx_consumption_rules_match
            ON consumption_rules(
                product_category,
                fabric_type,
                fabric_composition,
                is_active
            );

            CREATE INDEX IF NOT EXISTS idx_consumption_rule_items_rule
            ON consumption_rule_items(rule_id);

            CREATE INDEX IF NOT EXISTS idx_consumption_rule_items_material
            ON consumption_rule_items(material_id);",
        )
        .map_err(|e| e.to_string())?;
    if current_version < 4 {
    // Version 4: expand account roles while preserving all accounts and sessions.
    transaction
        .execute_batch(
            "CREATE TEMP TABLE role_migration_sessions AS
                SELECT id, user_id, token_hash, expires_at, created_at
                FROM auth_sessions;

            DROP TABLE auth_sessions;

            CREATE TABLE users_new (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'Factory Manager'
                    CHECK(role IN (
                        'Administrator',
                        'Factory Manager',
                        'Production Manager'
                    )),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            INSERT INTO users_new (id, name, email, password_hash, role, created_at)
            SELECT
                id,
                name,
                email,
                password_hash,
                CASE
                    WHEN role = 'User' THEN 'Factory Manager'
                    ELSE role
                END,
                created_at
            FROM users;

            DROP TABLE users;
            ALTER TABLE users_new RENAME TO users;

            CREATE TABLE auth_sessions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_hash TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at)
            SELECT id, user_id, token_hash, expires_at, created_at
            FROM role_migration_sessions;

            DROP TABLE role_migration_sessions;

            CREATE INDEX idx_auth_sessions_user
                ON auth_sessions(user_id);

            CREATE INDEX idx_auth_sessions_expiry
                ON auth_sessions(expires_at);"
        )
        .map_err(|e| e.to_string())?;

    }

    // Version 5: preferred supplier mapping for materials.
    transaction
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS material_supplier_preferences (
                material_id TEXT PRIMARY KEY,
                supplier_id TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(material_id) REFERENCES materials(id) ON DELETE CASCADE,
                FOREIGN KEY(supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_material_supplier_preferences_supplier
            ON material_supplier_preferences(supplier_id);",
        )
        .map_err(|e| e.to_string())?;
    // Version 6: production-linked inventory issues and automated PO approval tracking.
    ensure_database_column(
        &transaction,
        "inventory_transactions",
        "order_id",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "inventory_transactions",
        "production_entry_id",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "purchase_orders",
        "approved_by",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "purchase_orders",
        "approved_at",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    ensure_database_column(
        &transaction,
        "purchase_orders",
        "supplier_email_sent_at",
        "TEXT NOT NULL DEFAULT ''",
    )?;

    transaction
        .execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_inventory_transactions_order
             ON inventory_transactions(order_id);

             CREATE INDEX IF NOT EXISTS idx_inventory_transactions_production_entry
             ON inventory_transactions(production_entry_id);

             CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_production_issue_unique
             ON inventory_transactions(production_entry_id, material_id)
             WHERE production_entry_id <> '';

",
        )
        .map_err(|e| e.to_string())?;
    // Mark the migration complete only after all schema changes succeed.
    transaction
        .execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_purchase_orders_automated_status
                ON purchase_orders(is_automated, status);"
        )
        .map_err(|e| e.to_string())?;

    // Version 7: configurable material replenishment and automated PO tracking.
    ensure_database_column(
        &transaction,
        "materials",
        "reorder_quantity",
        "REAL NOT NULL DEFAULT 0 CHECK(reorder_quantity >= 0)",
    )?;

    ensure_database_column(
        &transaction,
        "purchase_orders",
        "is_automated",
        "INTEGER NOT NULL DEFAULT 0 CHECK(is_automated IN (0, 1))",
    )?;

    // Version 8: Universal Order Import history.
    transaction
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS order_imports (
                id TEXT PRIMARY KEY,
                raw_message TEXT NOT NULL UNIQUE,
                extracted_data TEXT NOT NULL DEFAULT '{}',
                status TEXT NOT NULL DEFAULT 'Pending'
                    CHECK(status IN ('Pending', 'Accepted', 'Rejected')),
                order_id TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(order_id) REFERENCES orders(id)
                    ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_order_imports_status
            ON order_imports(status);

            CREATE INDEX IF NOT EXISTS idx_order_imports_order
            ON order_imports(order_id);"
        )
        .map_err(|e| e.to_string())?;

    transaction
        .execute_batch("PRAGMA user_version = 8;")
        .map_err(|e| e.to_string())?;


    transaction.commit().map_err(|e| e.to_string())?;

    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            initialize_database(&app.handle()).map_err(std::io::Error::other)?;
            Ok(())
        })
                .invoke_handler(tauri::generate_handler![
            register_user,
            login_user,
            get_current_user,
            list_managed_users,
            update_managed_user_role,
            update_current_user_profile,
            change_current_user_password,
            logout_user,
            save_pdf_file,
            save_dataset_file,
            delete_all_operational_data,
            import_factory_dataset,
            get_factory_health_report,
            get_reports_summary,
            list_orders,
            create_order_import,
            list_order_imports,
            update_order_import,
            reject_order_import,
            accept_order_import,            create_order,
            update_order,
            delete_order,
            list_product_boms,
            save_product_bom,
            import_product_boms,
            delete_product_bom,
            list_materials,
            list_material_supplier_preferences,
            set_material_preferred_supplier,
            remove_material_preferred_supplier,
            list_purchase_order_items,
            list_purchase_order_receipts,
            update_purchase_order_status,
            receive_purchase_order_item,
            list_purchase_orders,
            create_purchase_order,
            list_suppliers,
            create_supplier,
            update_supplier,
            delete_supplier,
            list_buyers,
            create_buyer,
            update_buyer,
            delete_buyer,
            list_workers,
            create_worker,
            update_worker,
            list_machines,
            create_machine,
            update_machine,
            delete_machine,
            list_machine_maintenance,
            create_machine_maintenance,
            delete_machine_maintenance,
            delete_worker,
            create_material,
            update_material,
            delete_material,
            list_inventory_transactions,
            create_inventory_transaction,
            list_production_entries,
            list_production_control_statuses,
            set_production_control_status,
            create_production_entry,
            update_production_entry,
            delete_production_entry,
            list_production_schedules,
            list_schedule_workers,
            list_schedule_machines,
            assign_schedule_worker,
            remove_schedule_worker,
            assign_schedule_machine,
            remove_schedule_machine,
            create_production_schedule,
            update_production_schedule,
            delete_production_schedule
        ])
        .run(tauri::generate_context!())
        .expect("error while running OrderFit");
}


































