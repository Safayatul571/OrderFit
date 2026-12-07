import { invoke } from "@tauri-apps/api/core";
import * as XLSX from "xlsx";
import { Fragment, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Plus,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  X,
  Factory,
  AlertCircle,
  ClipboardList,
  Upload,
} from "lucide-react";

type PlanningOrder = {
  id: string;
  buyer: string;
  product: string;
  quantity: string;
  due: string;
  progress: number;
  status: string;
};

type ProductionSchedule = {
  id: string;
  order_id: string;
  buyer: string;
  product: string;
  order_quantity: string;
  stage: string;
  planned_quantity: number;
  actual_quantity: number;
  start_date: string;
  target_date: string;
  status: string;
  notes: string;
  created_at: string;
};

type ScheduleForm = {
  orderId: string;
  stage: string;
  plannedQuantity: string;
  startDate: string;
  targetDate: string;
  status: string;
  notes: string;
};

type Props = {
  orders: PlanningOrder[];
};
type PlanningWorker = {
  id: string;
  employee_code: string;
  name: string;
  designation: string;
  department: string;
  status: string;
};

type PlanningMachine = {
  id: string;
  machine_code: string;
  name: string;
  machine_type: string;
  department: string;
  capacity_per_hour: number;
  capacity_unit: string;
  status: string;
};

type PlanningMaterial = {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  minimum_stock: number;
  current_stock: number;
  notes: string;
  created_at: string;
};

type ProductBomItem = {
  id: string;
  material_id: string;
  material_name: string;
  sku: string;
  unit: string;
  quantity_per_unit: number;
  current_stock: number;
};

type BomDraftItem = {
  materialId: string;
  quantityPerUnit: string;
};
type ProductBom = {
  id: string;
  product_name: string;
  created_at: string;
  items: ProductBomItem[];
};

type BomImportItem = {
  materialId: string;
  sku: string;
  materialName: string;
  quantityPerUnit: number;
};

type BomImportGroup = {
  productName: string;
  items: BomImportItem[];
  existingBom: boolean;
};
type ScheduleWorkerAllocation = {
  schedule_id: string;
  worker_id: string;
  employee_code: string;
  worker_name: string;
  designation: string;
  department: string;
  status: string;
};

type ScheduleMachineAllocation = {
  schedule_id: string;
  machine_id: string;
  machine_code: string;
  machine_name: string;
  machine_type: string;
  department: string;
  capacity_per_hour: number;
  capacity_unit: string;
  status: string;
};

const STAGES = ["Cutting", "Sewing", "Finishing", "QC"];
const STATUSES = ["Planned", "In Progress", "Completed", "Delayed"];

const emptyForm: ScheduleForm = {
  orderId: "",
  stage: "Cutting",
  plannedQuantity: "",
  startDate: new Date().toISOString().slice(0, 10),
  targetDate: "",
  status: "Planned",
  notes: "",
};

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value || 0);
}

function getOrderQuantity(quantity: string) {
  const parsed = Number.parseInt(String(quantity).replace(/,/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getProgress(actual: number, planned: number) {
  if (planned <= 0) return 0;
  return Math.min(100, Math.round((actual / planned) * 100));
}

function statusClass(status: string) {
  return status.toLowerCase().replace(/\s+/g, "-");
}

export default function Planning({ orders }: Props) {
  const [schedules, setSchedules] = useState<ProductionSchedule[]>([]);
  const [materials, setMaterials] = useState<PlanningMaterial[]>([]);
  const [productBoms, setProductBoms] = useState<ProductBom[]>([]);
  const [bomLoading, setBomLoading] = useState(true);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [bomError, setBomError] = useState("");
  const [showBomModal, setShowBomModal] = useState(false);
  const [editingBom, setEditingBom] = useState<ProductBom | null>(null);
  const [deleteBomTarget, setDeleteBomTarget] = useState<ProductBom | null>(null);
  const [bomProductName, setBomProductName] = useState("");
  const [bomFormItems, setBomFormItems] = useState<BomDraftItem[]>([
    { materialId: "", quantityPerUnit: "" },
  ]);
  const [bomSaving, setBomSaving] = useState(false);
  const [bomDeleting, setBomDeleting] = useState(false);
  const [showBomImportModal, setShowBomImportModal] = useState(false);
  const [bomImportFileName, setBomImportFileName] = useState("");
  const [bomImportGroups, setBomImportGroups] = useState<BomImportGroup[]>([]);
  const [bomImportErrors, setBomImportErrors] = useState<string[]>([]);
  const [bomImportOverwriteConfirmed, setBomImportOverwriteConfirmed] = useState(false);
  const [bomImporting, setBomImporting] = useState(false);
  const [bomImportSuccess, setBomImportSuccess] = useState("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ProductionSchedule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductionSchedule | null>(null);
  const [form, setForm] = useState<ScheduleForm>(emptyForm);
  const [workers, setWorkers] = useState<PlanningWorker[]>([]);
  const [machines, setMachines] = useState<PlanningMachine[]>([]);
  const [workerAllocations, setWorkerAllocations] = useState<Record<string, ScheduleWorkerAllocation[]>>({});
  const [machineAllocations, setMachineAllocations] = useState<Record<string, ScheduleMachineAllocation[]>>({});
  const [expandedScheduleId, setExpandedScheduleId] = useState("");
  const [selectedWorkers, setSelectedWorkers] = useState<Record<string, string[]>>({});
  const [selectedMachines, setSelectedMachines] = useState<Record<string, string[]>>({});
  const [assigningResource, setAssigningResource] = useState("");

  const loadBomData = async () => {
    try {
      setBomError("");

      const [bomResult, materialResult] = await Promise.all([
        invoke<ProductBom[]>("list_product_boms"),
        invoke<PlanningMaterial[]>("list_materials"),
      ]);

      setProductBoms(bomResult);
      setMaterials(materialResult);
    } catch (err) {
      setBomError(String(err));
    } finally {
      setBomLoading(false);
    }
  };

  const openBomImport = () => {
    setBomImportFileName("");
    setBomImportGroups([]);
    setBomImportErrors([]);
    setBomImportOverwriteConfirmed(false);
    setBomImportSuccess("");
    setBomError("");
    setShowBomImportModal(true);
  };

  const handleBomImportFile = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setBomImportFileName(file.name);
    setBomImportGroups([]);
    setBomImportErrors([]);
    setBomImportOverwriteConfirmed(false);
    setBomImportSuccess("");

    try {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (extension !== "xlsx" && extension !== "csv") {
        throw new Error("Select an Excel (.xlsx) or CSV (.csv) file.");
      }

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

      if (!firstSheet) {
        throw new Error("The selected file contains no worksheet.");
      }

      const rows = XLSX.utils.sheet_to_json(firstSheet, {
        header: 1,
        defval: "",
        raw: false,
      }) as unknown[][];

      if (rows.length < 2) {
        throw new Error("The file must contain a header and at least one data row.");
      }

      const normalizeHeader = (value: unknown) =>
        String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

      const headers = rows[0].map(normalizeHeader);
      const productIndex = headers.indexOf("product");
      const skuIndex = headers.indexOf("materialsku");
      const consumptionIndex = headers.indexOf("consumptionpc");

      if (
        productIndex < 0 ||
        skuIndex < 0 ||
        consumptionIndex < 0
      ) {
        throw new Error(
          "Required columns: Product, Material SKU, Consumption/pc."
        );
      }

      const grouped = new Map<string, BomImportGroup>();
      const seenRows = new Set<string>();
      const errors: string[] = [];

      const getCell = (row: unknown[], index: number) =>
        String(row[index] ?? "").trim();

      for (let index = 1; index < rows.length; index++) {
        const row = rows[index];

        if (row.every((value) => String(value ?? "").trim() === "")) {
          continue;
        }

        const rowNumber = index + 1;
        const productName = getCell(row, productIndex);
        const sku = getCell(row, skuIndex);
        const quantityText = getCell(row, consumptionIndex);
        const quantity = Number(quantityText);

        if (!productName || !sku || !quantityText) {
          errors.push(`Row ${rowNumber}: Product, Material SKU and Consumption/pc are required.`);
          continue;
        }

        if (!Number.isFinite(quantity) || quantity <= 0) {
          errors.push(`Row ${rowNumber}: Consumption/pc must be a valid number greater than zero.`);
          continue;
        }

        const material = materials.find(
          (item) => item.sku.trim().toLowerCase() === sku.toLowerCase()
        );

        if (!material) {
          errors.push(`Row ${rowNumber}: Material SKU "${sku}" was not found.`);
          continue;
        }

        const productKey = productName.toLowerCase();
        const skuKey = sku.toLowerCase();
        const duplicateKey = `${productKey}::${skuKey}`;

        if (seenRows.has(duplicateKey)) {
          errors.push(`Row ${rowNumber}: Duplicate material SKU "${sku}" for product "${productName}".`);
          continue;
        }

        seenRows.add(duplicateKey);

        if (!grouped.has(productKey)) {
          grouped.set(productKey, {
            productName,
            items: [],
            existingBom: productBoms.some(
              (bom) => bom.product_name.trim().toLowerCase() === productKey
            ),
          });
        }

        grouped.get(productKey)!.items.push({
          materialId: material.id,
          sku: material.sku,
          materialName: material.name,
          quantityPerUnit: quantity,
        });
      }

      const groups = Array.from(grouped.values());

      if (groups.length === 0 && errors.length === 0) {
        errors.push("No valid BOM rows were found in the selected file.");
      }

      setBomImportGroups(groups);
      setBomImportErrors(errors);
    } catch (error) {
      setBomImportGroups([]);
      setBomImportErrors([String(error)]);
    } finally {
      event.target.value = "";
    }
  };

  const confirmBomImport = async () => {
    if (bomImportGroups.length === 0 || bomImportErrors.length > 0) {
      return;
    }

    const hasExistingBoms = bomImportGroups.some((group) => group.existingBom);

    if (hasExistingBoms && !bomImportOverwriteConfirmed) {
      return;
    }

    setBomImporting(true);
    setBomImportErrors([]);

    try {
      const importedCount = await invoke<number>("import_product_boms", {
        boms: bomImportGroups.map((group) => ({
          product_name: group.productName,
          items: group.items.map((item) => ({
            material_id: item.materialId,
            quantity_per_unit: item.quantityPerUnit,
          })),
        })),
        overwriteExisting: hasExistingBoms,
      });

      setBomImportSuccess(
        `Successfully imported ${importedCount} product BOM(s). Inventory was not changed.`
      );
      setShowBomImportModal(false);
      await loadBomData();
    } catch (error) {
      setBomImportErrors([String(error)]);
    } finally {
      setBomImporting(false);
    }
  };
  const openBomCreate = () => {
    setEditingBom(null);
    setBomProductName("");
    setBomFormItems([{ materialId: "", quantityPerUnit: "" }]);
    setBomError("");
    setShowBomModal(true);
  };

  const openBomEdit = (bom: ProductBom) => {
    setEditingBom(bom);
    setBomProductName(bom.product_name);
    setBomFormItems(
      bom.items.map((item) => ({
        materialId: item.material_id,
        quantityPerUnit: String(item.quantity_per_unit),
      }))
    );
    setBomError("");
    setShowBomModal(true);
  };

  const addBomItem = () => {
    setBomFormItems((current) => [
      ...current,
      { materialId: "", quantityPerUnit: "" },
    ]);
  };

  const updateBomItem = (
    index: number,
    field: keyof BomDraftItem,
    value: string
  ) => {
    setBomFormItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item
      )
    );
  };

  const removeBomItem = (index: number) => {
    setBomFormItems((current) =>
      current.filter((_, itemIndex) => itemIndex !== index)
    );
  };

  const saveBom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBomError("");

    const productName = bomProductName.trim();

    if (!productName) {
      setBomError("Product name is required.");
      return;
    }

    if (bomFormItems.length === 0) {
      setBomError("Add at least one material to this BOM.");
      return;
    }

    const materialIds = bomFormItems.map((item) => item.materialId);
    if (materialIds.some((id) => !id) || new Set(materialIds).size !== materialIds.length) {
      setBomError("Select a different material for each BOM row.");
      return;
    }

    const items = bomFormItems.map((item) => ({
      material_id: item.materialId,
      quantity_per_unit: Number(item.quantityPerUnit),
    }));

    if (items.some((item) =>
      !Number.isFinite(item.quantity_per_unit) || item.quantity_per_unit <= 0
    )) {
      setBomError("Each material quantity must be greater than zero.");
      return;
    }

    setBomSaving(true);

    try {
      await invoke("save_product_bom", {
        id: editingBom?.id ?? null,
        productName,
        items,
      });

      setShowBomModal(false);
      setEditingBom(null);
      await loadBomData();
    } catch (err) {
      setBomError(String(err));
    } finally {
      setBomSaving(false);
    }
  };

  const removeBom = async () => {
    if (!deleteBomTarget) return;

    setBomDeleting(true);
    setBomError("");

    try {
      await invoke("delete_product_bom", {
        id: deleteBomTarget.id,
      });

      setDeleteBomTarget(null);
      await loadBomData();
    } catch (err) {
      setBomError(String(err));
    } finally {
      setBomDeleting(false);
    }
  };
  const loadResources = async () => {
    const [workerResult, machineResult] = await Promise.all([
      invoke<PlanningWorker[]>("list_workers"),
      invoke<PlanningMachine[]>("list_machines"),
    ]);
    setWorkers(workerResult);
    setMachines(machineResult);
  };

  const loadAllocations = async (items: ProductionSchedule[]) => {
    const results = await Promise.all(
      items.map(async (item) => {
        const [assignedWorkers, assignedMachines] = await Promise.all([
          invoke<ScheduleWorkerAllocation[]>("list_schedule_workers", {
            scheduleId: item.id,
          }),
          invoke<ScheduleMachineAllocation[]>("list_schedule_machines", {
            scheduleId: item.id,
          }),
        ]);

        return {
          id: item.id,
          workers: assignedWorkers,
          machines: assignedMachines,
        };
      })
    );

    const nextWorkers: Record<string, ScheduleWorkerAllocation[]> = {};
    const nextMachines: Record<string, ScheduleMachineAllocation[]> = {};

    results.forEach((item) => {
      nextWorkers[item.id] = item.workers;
      nextMachines[item.id] = item.machines;
    });

    setWorkerAllocations(nextWorkers);
    setMachineAllocations(nextMachines);
  };
  const loadSchedules = async (quiet = false) => {
    try {
      if (quiet) setRefreshing(true);
      else setLoading(true);
      setError("");

      const result = await invoke<ProductionSchedule[]>(
        "list_production_schedules"
      );
      setSchedules(result);
      await Promise.all([
        loadResources(),
        loadAllocations(result),
      ]);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadSchedules();
    void loadBomData();
  }, []);

  const filteredSchedules = useMemo(() => {
    const query = search.trim().toLowerCase();

    return schedules.filter((item) => {
      const matchesFilter = filter === "All" || item.status === filter;
      const matchesSearch =
        !query ||
        `${item.order_id} ${item.buyer} ${item.product} ${item.stage}`
          .toLowerCase()
          .includes(query);

      return matchesFilter && matchesSearch;
    });
  }, [schedules, filter, search]);

  const totals = useMemo(() => ({
    total: schedules.length,
    planned: schedules.filter((item) => item.status === "Planned").length,
    inProgress: schedules.filter((item) => item.status === "In Progress").length,
    completed: schedules.filter((item) => item.status === "Completed").length,
    delayed: schedules.filter((item) => item.status === "Delayed").length,
    plannedQuantity: schedules.reduce((sum, item) => sum + item.planned_quantity, 0),
    actualQuantity: schedules.reduce((sum, item) => sum + item.actual_quantity, 0),
  }), [schedules]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...emptyForm,
      orderId: orders[0]?.id ?? "",
      plannedQuantity: orders[0]
        ? String(getOrderQuantity(orders[0].quantity))
        : "",
    });
    setError("");
    setShowModal(true);
  };

  const openEdit = (item: ProductionSchedule) => {
    setEditing(item);
    setForm({
      orderId: item.order_id,
      stage: item.stage,
      plannedQuantity: String(item.planned_quantity),
      startDate: item.start_date,
      targetDate: item.target_date,
      status: item.status,
      notes: item.notes,
    });
    setError("");
    setShowModal(true);
  };

  const updateForm = (key: keyof ScheduleForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const saveSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const quantity = Number(form.plannedQuantity);

    if (!form.orderId) {
      setError("Please select an order.");
      return;
    }

    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError("Planned quantity must be a positive whole number.");
      return;
    }

    if (!form.startDate || !form.targetDate) {
      setError("Please provide both start date and target date.");
      return;
    }

    if (form.targetDate < form.startDate) {
      setError("Target date cannot be earlier than the start date.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        orderId: form.orderId,
        stage: form.stage,
        plannedQuantity: quantity,
        startDate: form.startDate,
        targetDate: form.targetDate,
        status: form.status,
        notes: form.notes.trim(),
      };

      if (editing) {
        await invoke("update_production_schedule", {
          id: editing.id,
          ...payload,
        });
      } else {
        await invoke("create_production_schedule", payload);
      }

      setShowModal(false);
      setEditing(null);
      await loadSchedules(true);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const removeSchedule = async () => {
    if (!deleteTarget) return;

    setDeleting(true);
    setError("");

    try {
      await invoke("delete_production_schedule", {
        id: deleteTarget.id,
      });
      setDeleteTarget(null);
      await loadSchedules(true);
    } catch (err) {
      setError(String(err));
    } finally {
      setDeleting(false);
    }
  };

  const assignWorker = async (scheduleId: string) => {
    const workerIds = selectedWorkers[scheduleId] || [];
    if (workerIds.length === 0) {
      setError("Please select at least one worker.");
      return;
    }

    setAssigningResource(`${scheduleId}-worker`);
    setError("");

    try {
      for (const workerId of workerIds) {
        await invoke("assign_schedule_worker", { scheduleId, workerId });
      }
      await loadAllocations(schedules);
      setSelectedWorkers((current) => ({ ...current, [scheduleId]: [] }));
    } catch (err) {
      setError(String(err));
      await loadAllocations(schedules);
    } finally {
      setAssigningResource("");
    }
  };

  const removeWorker = async (scheduleId: string, workerId: string) => {
    setAssigningResource(`${scheduleId}-worker`);
    setError("");

    try {
      await invoke("remove_schedule_worker", { scheduleId, workerId });
      await loadAllocations(schedules);
    } catch (err) {
      setError(String(err));
    } finally {
      setAssigningResource("");
    }
  };

  const assignMachine = async (scheduleId: string) => {
    const machineIds = selectedMachines[scheduleId] || [];
    if (machineIds.length === 0) {
      setError("Please select at least one machine.");
      return;
    }

    setAssigningResource(`${scheduleId}-machine`);
    setError("");

    try {
      for (const machineId of machineIds) {
        await invoke("assign_schedule_machine", { scheduleId, machineId });
      }
      await loadAllocations(schedules);
      setSelectedMachines((current) => ({ ...current, [scheduleId]: [] }));
    } catch (err) {
      setError(String(err));
      await loadAllocations(schedules);
    } finally {
      setAssigningResource("");
    }
  };

  const removeMachine = async (scheduleId: string, machineId: string) => {
    setAssigningResource(`${scheduleId}-machine`);
    setError("");

    try {
      await invoke("remove_schedule_machine", { scheduleId, machineId });
      await loadAllocations(schedules);
    } catch (err) {
      setError(String(err));
    } finally {
      setAssigningResource("");
    }
  };
  const selectedOrder = orders.find((order) => order.id === form.orderId);

  if (loading) {
    return (
      <div className="production-loading">
        <RefreshCw className="production-spinning" size={23} />
        <span>Loading production schedules...</span>
      </div>
    );
  }

  return (
    <section className="production-control-center planning-module">
      <div className="production-header">
        <div>
          <div className="production-eyebrow">
            <span className="production-live-dot" />
            PRODUCTION SCHEDULING
          </div>
          <h2>Production Planning</h2>
          <p>Plan stage-wise production targets and track actual output.</p>
        </div>

        <div className="production-header-add">
          <div className="planning-add-menu-wrap">
            <button
              className="button button-primary"
              type="button"
              onClick={() => setShowAddMenu((current) => !current)}
              aria-expanded={showAddMenu}
            >
              <Plus size={15} />
              Add
            </button>

            {showAddMenu && (
              <div className="planning-add-menu">
                <button
                  type="button"
                  disabled={orders.length === 0}
                  onClick={() => {
                    setShowAddMenu(false);
                    openCreate();
                  }}
                >
                  Production Schedule
                </button>
                <button
                  type="button"
                  disabled={materials.length === 0}
                  onClick={() => {
                    setShowAddMenu(false);
                    openBomCreate();
                  }}
                >
                  Product BOM
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
        <div className="production-header-tools">
          <button
            className="button button-secondary"
            onClick={() => void loadSchedules(true)}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? "production-spinning" : ""} />
            Refresh
          </button>
        </div>

      {error && !showModal && (
        <div className="planning-error">
          <AlertCircle size={15} />
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="production-kpi-grid planning-kpis">
        <div className="production-kpi-card">
          <div className="production-kpi-icon violet"><CalendarDays size={16} /></div>
          <span>Total schedules</span>
          <strong>{totals.total}</strong>
          <small>Across all orders</small>
        </div>
        <div className="production-kpi-card">
          <div className="production-kpi-icon blue"><Clock3 size={16} /></div>
          <span>In progress</span>
          <strong>{totals.inProgress}</strong>
          <small>{totals.planned} planned</small>
        </div>
        <div className="production-kpi-card">
          <div className="production-kpi-icon green"><CheckCircle2 size={16} /></div>
          <span>Completed</span>
          <strong>{totals.completed}</strong>
          <small>Finished schedules</small>
        </div>
        <div className="production-kpi-card">
          <div className="production-kpi-icon orange"><AlertCircle size={16} /></div>
          <span>Delayed</span>
          <strong>{totals.delayed}</strong>
          <small>Needs attention</small>
        </div>
      </div>

      <div className="planning-overview production-content-card">
        <div className="production-card-heading">
          <div>
            <span className="production-section-kicker">OUTPUT OVERVIEW</span>
            <h3>Planned vs actual production</h3>
            <p>Actual output is calculated from saved production records.</p>
          </div>
          <Factory size={19} />
        </div>
        <div className="planning-overview-values">
          <div>
            <span>Planned quantity</span>
            <strong>{formatNumber(totals.plannedQuantity)} <small>pcs</small></strong>
          </div>
          <div>
            <span>Actual quantity</span>
            <strong>{formatNumber(totals.actualQuantity)} <small>pcs</small></strong>
          </div>
          <div>
            <span>Overall achievement</span>
            <strong>
              {getProgress(totals.actualQuantity, totals.plannedQuantity)}%
            </strong>
          </div>
        </div>
        <div className="production-health-track planning-overview-track">
          <div
            style={{
              width: `${getProgress(totals.actualQuantity, totals.plannedQuantity)}%`,
            }}
          />
        </div>
      </div>

      <div className="planning-bom-section production-section-block">
        <div className="production-section-title">
          <div>
            <span className="production-section-kicker">PRODUCT MATERIAL SETUP</span>
            <h3>Product BOM Management</h3>
            <p>Define material consumption per finished piece and review available stock.</p>
          </div>
          <div className="planning-bom-actions">
            <button
              className="button button-secondary"
              onClick={openBomImport}
              disabled={bomLoading || materials.length === 0}
            >
              <Upload size={15} />
              Import BOM
            </button>

          </div>
        </div>

        {bomImportSuccess && (
          <div className="planning-bom-note">
            <CheckCircle2 size={14} />
            <span>{bomImportSuccess}</span>
            <button onClick={() => setBomImportSuccess("")} aria-label="Dismiss import success">
              <X size={14} />
            </button>
          </div>
        )}
        {bomError && !showBomModal && (
          <div className="planning-error">
            <AlertCircle size={15} />
            <span>{bomError}</span>
            <button onClick={() => setBomError("")} aria-label="Dismiss BOM error">
              <X size={14} />
            </button>
          </div>
        )}

        {bomLoading ? (
          <div className="production-empty">
            <RefreshCw size={20} className="production-spinning" />
            <span>Loading product BOMs and material inventory...</span>
          </div>
        ) : materials.length === 0 ? (
          <div className="production-empty">
            <ClipboardList size={22} />
            <strong>No materials available</strong>
            <span>Add materials in Materials before configuring a product BOM.</span>
          </div>
        ) : productBoms.length === 0 ? (
          <div className="production-empty">
            <ClipboardList size={22} />
            <strong>No product BOM configured</strong>
            <span>Create a BOM to define the materials required for each product.</span>
          </div>
        ) : (
          <div className="planning-bom-grid">
            {productBoms.map((bom) => (
              <article className="planning-bom-card" key={bom.id}>
                <div className="planning-bom-card-heading">
                  <div>
                    <span className="planning-bom-label">PRODUCT</span>
                    <h4>{bom.product_name}</h4>
                    <span className="planning-bom-count">
                      {bom.items.length} material{bom.items.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="production-row-actions">
                    <button
                      className="production-icon-button"
                      onClick={() => openBomEdit(bom)}
                      title="Edit product BOM"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      className="production-icon-button danger"
                      onClick={() => setDeleteBomTarget(bom)}
                      title="Delete product BOM"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="planning-bom-items">
                  {bom.items.map((item) => (
                    <div className="planning-bom-item" key={item.id}>
                      <div className="planning-bom-material">
                        <strong>{item.material_name}</strong>
                        <span>{item.sku}</span>
                      </div>
                      <div className="planning-bom-quantity">
                        <strong>
                          {formatNumber(item.quantity_per_unit)} {item.unit}
                        </strong>
                        <span>Per piece</span>
                      </div>
                      <div className="planning-bom-stock">
                        <strong>{formatNumber(item.current_stock)} {item.unit}</strong>
                        <span>Available stock</span>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <div className="production-section-block planning-schedule-section">
        <div className="production-section-title">
          <div>
            <span className="production-section-kicker">SCHEDULE REGISTER</span>
            <h3>Production schedules</h3>
            <p>Manage planned dates, stage targets and progress.</p>
          </div>
          <span className="production-section-meta">
            {filteredSchedules.length} records
          </span>
        </div>

        <div className="planning-toolbar">
          <div className="production-search">
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search order, buyer, product or stage..."
            />
          </div>

          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="Filter schedules by status"
          >
            <option value="All">All statuses</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </div>

        {orders.length === 0 ? (
          <div className="production-empty">
            <ClipboardList size={22} />
            <strong>No orders available</strong>
            <span>Create an order before adding a production schedule.</span>
          </div>
        ) : filteredSchedules.length === 0 ? (
          <div className="production-empty">
            <CalendarDays size={22} />
            <strong>No schedules found</strong>
            <span>
              {schedules.length === 0
                ? "Add a schedule to start planning production."
                : "Try changing your search or status filter."}
            </span>
          </div>
        ) : (
          <div className="production-table-wrap planning-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order / Product</th>
                  <th>Stage</th>
                  <th>Planned</th>
                  <th>Actual progress</th>
                  <th>Schedule</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSchedules.map((item) => {
                  const progress = getProgress(
                    item.actual_quantity,
                    item.planned_quantity
                  );

                  return (
                    <Fragment key={item.id}>
                    <tr>
                      <td>
                        <div className="planning-order-cell">
                          <strong>{item.product}</strong>
                          <span>{item.order_id} Ã‚Â· {item.buyer}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`production-stage-badge ${item.stage.toLowerCase()}`}>
                          {item.stage}
                        </span>
                      </td>
                      <td>
                        <strong className="planning-quantity">
                          {formatNumber(item.planned_quantity)}
                        </strong>
                        <small className="planning-muted">pcs</small>
                      </td>
                      <td>
                        <div className="planning-progress-cell">
                          <div className="planning-progress-copy">
                            <strong>{progress}%</strong>
                            <span>
                              {formatNumber(item.actual_quantity)} / {formatNumber(item.planned_quantity)}
                            </span>
                          </div>
                          <div className="production-mini-track">
                            <div style={{ width: `${progress}%` }} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="planning-date-cell">
                          <strong>{item.start_date}</strong>
                          <span>to {item.target_date}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`planning-status ${statusClass(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                      <td>
                        <div className="production-row-actions">
                          <button
                            className="production-icon-button"
                            onClick={() => setExpandedScheduleId(
                              expandedScheduleId === item.id ? "" : item.id
                            )}
                            title="Manage worker and machine allocation"
                          >
                            <Factory size={13} />
                          </button>
                          <button
                            className="production-icon-button"
                            onClick={() => openEdit(item)}
                            title="Edit schedule"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            className="production-icon-button danger"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete schedule"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expandedScheduleId === item.id && (
                      <tr className="planning-allocation-row">
                        <td colSpan={7}>
                          <div className="planning-allocation-panel">
                            <div className="planning-allocation-section">
                              <div className="planning-allocation-heading">
                                <strong>Worker allocation</strong>
                                <span>{(workerAllocations[item.id] || []).length} assigned</span>
                              </div>

                              <div className="planning-allocation-controls">
                                <select
                                  multiple
                                  value={selectedWorkers[item.id] || []}
                                  onChange={(event) =>
                                    setSelectedWorkers((current) => ({
                                      ...current,
                                      [item.id]: Array.from(
                                        event.target.selectedOptions,
                                        (option) => option.value
                                      ),
                                    }))
                                  }
                                  aria-label="Select workers"
                                >
                                  {workers
                                    .filter(
                                      (worker) =>
                                        worker.status === "Active" &&
                                        !(workerAllocations[item.id] || []).some(
                                          (assigned) => assigned.worker_id === worker.id
                                        )
                                    )
                                    .map((worker) => (
                                      <option key={worker.id} value={worker.id}>
                                        {worker.employee_code} Ã¢â‚¬â€ {worker.name} ({worker.designation})
                                      </option>
                                    ))}
                                </select>
                                <button
                                  className="button button-secondary"
                                  onClick={() => void assignWorker(item.id)}
                                  disabled={!(selectedWorkers[item.id] || []).length || assigningResource === `${item.id}-worker`}
                                >
                                  {assigningResource === `${item.id}-worker` ? "Please wait..." : "Assign worker"}
                                </button>
                              </div>

                              {(workerAllocations[item.id] || []).length === 0 ? (
                                <p className="planning-allocation-empty">No workers assigned to this schedule.</p>
                              ) : (
                                <div className="planning-allocation-list">
                                  {(workerAllocations[item.id] || []).map((worker) => (
                                    <div className="planning-allocation-item" key={worker.worker_id}>
                                      <div>
                                        <strong>{worker.worker_name}</strong>
                                        <span>{worker.employee_code} Ã‚Â· {worker.designation} Ã‚Â· {worker.department}</span>
                                      </div>
                                      <button
                                        className="production-icon-button danger"
                                        onClick={() => void removeWorker(item.id, worker.worker_id)}
                                        disabled={assigningResource === `${item.id}-worker`}
                                        title="Remove worker"
                                      >
                                        <X size={13} />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="planning-allocation-section">
                              <div className="planning-allocation-heading">
                                <strong>Machine allocation</strong>
                                <span>{(machineAllocations[item.id] || []).length} assigned</span>
                              </div>

                              <div className="planning-allocation-controls">
                                <select
                                  multiple
                                  value={selectedMachines[item.id] || []}
                                  onChange={(event) =>
                                    setSelectedMachines((current) => ({
                                      ...current,
                                      [item.id]: Array.from(
                                        event.target.selectedOptions,
                                        (option) => option.value
                                      ),
                                    }))
                                  }
                                  aria-label="Select machines"
                                >
                                  {machines
                                    .filter(
                                      (machine) =>
                                        (machine.status === "Active" || machine.status === "Idle") &&
                                        !(machineAllocations[item.id] || []).some(
                                          (assigned) => assigned.machine_id === machine.id
                                        )
                                    )
                                    .map((machine) => (
                                      <option key={machine.id} value={machine.id}>
                                        {machine.machine_code} Ã¢â‚¬â€ {machine.name} ({machine.machine_type})
                                      </option>
                                    ))}
                                </select>
                                <button
                                  className="button button-secondary"
                                  onClick={() => void assignMachine(item.id)}
                                  disabled={!(selectedMachines[item.id] || []).length || assigningResource === `${item.id}-machine`}
                                >
                                  {assigningResource === `${item.id}-machine` ? "Please wait..." : "Assign machine"}
                                </button>
                              </div>

                              {(machineAllocations[item.id] || []).length === 0 ? (
                                <p className="planning-allocation-empty">No machines assigned to this schedule.</p>
                              ) : (
                                <div className="planning-allocation-list">
                                  {(machineAllocations[item.id] || []).map((machine) => (
                                    <div className="planning-allocation-item" key={machine.machine_id}>
                                      <div>
                                        <strong>{machine.machine_name}</strong>
                                        <span>
                                          {machine.machine_code} Ã‚Â· {machine.machine_type} Ã‚Â· {machine.department}
                                        </span>
                                        <span>
                                          Capacity: {formatNumber(machine.capacity_per_hour)} {machine.capacity_unit}/hour Ã‚Â· {machine.status}
                                        </span>
                                      </div>
                                      <button
                                        className="production-icon-button danger"
                                        onClick={() => void removeMachine(item.id, machine.machine_id)}
                                        disabled={assigningResource === `${item.id}-machine`}
                                        title="Remove machine"
                                      >
                                        <X size={13} />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) {
            setShowModal(false);
          }
        }}>
          <div className="production-modal planning-modal">
            <div className="modal-heading">
              <div>
                <h2>{editing ? "Edit production schedule" : "Create production schedule"}</h2>
                <p>Set the target and timeline for a production stage.</p>
              </div>
              <button
                className="production-icon-button"
                onClick={() => setShowModal(false)}
                disabled={saving}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <form className="production-form" onSubmit={saveSchedule}>
              <label>
                Production order
                <select
                  value={form.orderId}
                  onChange={(event) => {
                    const nextOrder = orders.find((order) => order.id === event.target.value);
                    updateForm("orderId", event.target.value);
                    if (nextOrder && !editing) {
                      updateForm("plannedQuantity", String(getOrderQuantity(nextOrder.quantity)));
                    }
                  }}
                  required
                >
                  {orders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {order.id} Ã¢â‚¬â€ {order.product} ({order.buyer})
                    </option>
                  ))}
                </select>
              </label>

              {selectedOrder && (
                <div className="planning-order-info">
                  <span>Order quantity</span>
                  <strong>{formatNumber(getOrderQuantity(selectedOrder.quantity))} pcs</strong>
                </div>
              )}

              <div className="planning-form-grid">
                <label>
                  Production stage
                  <select
                    value={form.stage}
                    onChange={(event) => updateForm("stage", event.target.value)}
                  >
                    {STAGES.map((stage) => (
                      <option key={stage} value={stage}>{stage}</option>
                    ))}
                  </select>
                </label>

                <label>
                  Planned quantity (pcs)
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.plannedQuantity}
                    onChange={(event) => updateForm("plannedQuantity", event.target.value)}
                    required
                  />
                </label>

                <label>
                  Start date
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(event) => updateForm("startDate", event.target.value)}
                    required
                  />
                </label>

                <label>
                  Target date
                  <input
                    type="date"
                    min={form.startDate}
                    value={form.targetDate}
                    onChange={(event) => updateForm("targetDate", event.target.value)}
                    required
                  />
                </label>
              </div>

              <label>
                Schedule status
                <select
                  value={form.status}
                  onChange={(event) => updateForm("status", event.target.value)}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </label>

              <label>
                Notes
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(event) => updateForm("notes", event.target.value)}
                  placeholder="Optional production planning notes..."
                />
              </label>

              {error && (
                <div className="planning-error">
                  <AlertCircle size={15} />
                  <span>{error}</span>
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowModal(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={saving}
                >
                  {saving ? "Saving..." : editing ? "Save changes" : "Create schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBomModal && (
        <div className="modal-overlay">
          <div className="production-modal planning-bom-modal">
            <div className="modal-heading">
              <div>
                <h2>{editingBom ? "Edit Product BOM" : "Create Product BOM"}</h2>
                <p>Set the material quantities needed to produce one piece.</p>
              </div>
              <button
                className="production-icon-button"
                onClick={() => setShowBomModal(false)}
                disabled={bomSaving}
                aria-label="Close BOM modal"
              >
                <X size={16} />
              </button>
            </div>

            <form className="production-form" onSubmit={saveBom}>
              <label>
                Product name
                <input
                  type="text"
                  value={bomProductName}
                  onChange={(event) => setBomProductName(event.target.value)}
                  placeholder="Enter product name"
                  required
                />
              </label>

              <div className="planning-bom-form-heading">
                <div>
                  <strong>Required materials</strong>
                  <span>Consumption for one finished piece</span>
                </div>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={addBomItem}
                  disabled={bomSaving || materials.length <= bomFormItems.length}
                >
                  <Plus size={14} />
                  Add material
                </button>
              </div>

              {bomFormItems.map((item, index) => {
                const selectedMaterial = materials.find(
                  (material) => material.id === item.materialId
                );

                return (
                  <div className="planning-bom-form-row" key={index}>
                    <label>
                      Material
                      <select
                        value={item.materialId}
                        onChange={(event) =>
                          updateBomItem(index, "materialId", event.target.value)
                        }
                        required
                      >
                        <option value="">Select material</option>
                        {materials.map((material) => (
                          <option key={material.id} value={material.id}>
                            {material.sku} â€” {material.name}
                          </option>
                        ))}
                      </select>
                      {selectedMaterial && (
                        <small>
                          Available: {formatNumber(selectedMaterial.current_stock)} {selectedMaterial.unit}
                        </small>
                      )}
                    </label>

                    <label>
                      Qty per piece
                      <input
                        type="number"
                        min="0.000001"
                        step="any"
                        value={item.quantityPerUnit}
                        onChange={(event) =>
                          updateBomItem(index, "quantityPerUnit", event.target.value)
                        }
                        placeholder="e.g. 1.5"
                        required
                      />
                      {selectedMaterial && (
                        <small>Unit: {selectedMaterial.unit}</small>
                      )}
                    </label>

                    <button
                      type="button"
                      className="production-icon-button danger planning-bom-remove"
                      onClick={() => removeBomItem(index)}
                      disabled={bomSaving || bomFormItems.length <= 1}
                      title="Remove material"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}

              {bomError && (
                <div className="planning-error">
                  <AlertCircle size={15} />
                  <span>{bomError}</span>
                </div>
              )}

              <div className="planning-bom-note">
                <AlertCircle size={14} />
                <span>BOM setup does not deduct inventory. Stock changes are recorded through Inventory transactions.</span>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowBomModal(false)}
                  disabled={bomSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={bomSaving || materials.length === 0}
                >
                  {bomSaving ? "Saving..." : editingBom ? "Save changes" : "Create BOM"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBomImportModal && (
        <div className="modal-overlay">
          <div className="production-modal planning-bom-modal planning-bom-import-modal">
            <div className="modal-heading">
              <div>
                <h2>Import Product BOMs</h2>
                <p>Import multiple product recipes from an Excel or CSV file.</p>
              </div>
              <button
                className="production-icon-button"
                onClick={() => setShowBomImportModal(false)}
                disabled={bomImporting}
                aria-label="Close BOM import"
              >
                <X size={16} />
              </button>
            </div>

            <div className="production-form">
              <label className="production-form-field">
                <span>Select Excel or CSV file</span>
                <input
                  type="file"
                  className="bom-import-file-input"
                  accept=".xlsx,.csv"
                  onChange={(event) => void handleBomImportFile(event)}
                  disabled={bomImporting}
                />
              </label>

              <div className="planning-bom-note">
                <AlertCircle size={14} />
                <span>
                  Required columns: Product, Material SKU, Consumption/pc.
                  Each row represents one material used by a product.
                </span>
              </div>

              {bomImportFileName && (
                <div className="planning-delete-summary">
                  <strong>{bomImportFileName}</strong>
                  <span>{bomImportGroups.length} product BOM(s) detected</span>
                </div>
              )}

              {bomImportGroups.length > 0 && (
                <div className="planning-bom-import-preview">
                  <strong>Import preview</strong>
                  {bomImportGroups.map((group) => (
                    <div className="planning-delete-summary" key={group.productName.toLowerCase()}>
                      <strong>{group.productName}</strong>
                      <span>
                        {group.items.length} material(s)
                        {group.existingBom ? " Â· Existing BOM will be overwritten" : " Â· New BOM"}
                      </span>
                      {group.items.map((item) => (
                        <span key={item.materialId}>
                          {item.sku} Â· {item.materialName} Â· {item.quantityPerUnit} / pc
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {bomImportErrors.length > 0 && (
                <div className="planning-error">
                  <AlertCircle size={15} />
                  <div>
                    <strong>Import validation failed</strong>
                    {bomImportErrors.map((message, index) => (
                      <p key={`${index}-${message}`}>{message}</p>
                    ))}
                  </div>
                </div>
              )}

              {bomImportGroups.some((group) => group.existingBom) &&
                bomImportErrors.length === 0 && (
                  <label className="planning-bom-note">
                    <input
                      type="checkbox"
                      checked={bomImportOverwriteConfirmed}
                      onChange={(event) =>
                        setBomImportOverwriteConfirmed(event.target.checked)
                      }
                      disabled={bomImporting}
                    />
                    <span>
                      I confirm replacing the existing BOMs for matching products.
                    </span>
                  </label>
                )}

              <div className="planning-bom-note">
                <AlertCircle size={14} />
                <span>Importing BOMs does not deduct, reserve or adjust inventory stock.</span>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setShowBomImportModal(false)}
                  disabled={bomImporting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void confirmBomImport()}
                  disabled={
                    bomImporting ||
                    bomImportGroups.length === 0 ||
                    bomImportErrors.length > 0 ||
                    (bomImportGroups.some((group) => group.existingBom) &&
                      !bomImportOverwriteConfirmed)
                  }
                >
                  {bomImporting ? "Importing..." : "Import BOMs"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {deleteBomTarget && (
        <div className="modal-overlay">
          <div className="production-modal production-delete-modal">
            <div className="modal-heading">
              <div>
                <h2>Delete product BOM?</h2>
                <p>This removes the product's material recipe. Inventory quantities will not change.</p>
              </div>
              <button
                className="production-icon-button"
                onClick={() => setDeleteBomTarget(null)}
                disabled={bomDeleting}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="planning-delete-summary">
              <strong>{deleteBomTarget.product_name}</strong>
              <span>{deleteBomTarget.items.length} configured materials</span>
            </div>

            <div className="modal-actions">
              <button
                className="button button-secondary"
                onClick={() => setDeleteBomTarget(null)}
                disabled={bomDeleting}
              >
                Cancel
              </button>
              <button
                className="button production-delete-button"
                onClick={() => void removeBom()}
                disabled={bomDeleting}
              >
                {bomDeleting ? "Deleting..." : "Delete BOM"}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteTarget && (
        <div className="modal-overlay">
          <div className="production-modal production-delete-modal">
            <div className="modal-heading">
              <div>
                <h2>Delete schedule?</h2>
                <p>This action cannot be undone.</p>
              </div>
              <button
                className="production-icon-button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="planning-delete-summary">
              <strong>{deleteTarget.product} Ã‚Â· {deleteTarget.stage}</strong>
              <span>{deleteTarget.order_id} Ã‚Â· {deleteTarget.start_date} to {deleteTarget.target_date}</span>
            </div>
            <div className="modal-actions">
              <button
                className="button button-secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                className="button production-delete-button"
                onClick={() => void removeSchedule()}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete schedule"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}




