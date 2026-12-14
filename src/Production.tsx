
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  RefreshCw, X,
  TrendingUp, Package, AlertCircle,
  CheckCircle2, Clock3, Pencil, Trash2,
} from "lucide-react";

type ProductionOrder = {
  id: string;
  buyer: string;
  product: string;
  quantity: string;
  due: string;
  progress: number;
  status: string;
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

type ProductionForm = {
  orderId: string;
  stage: string;
  completedQuantity: string;
  productionDate: string;
  notes: string;
};

type Props = { orders: ProductionOrder[] };

const STAGES = ["Cutting", "Sewing", "Finishing", "QC"];

function todayLocal() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getOrderQuantity(quantity: string) {
  const match = quantity.trim().match(/^(\d+)/);
  return match ? Number(match[1]) : 0;
}

function formatNumber(value: number) {
  return value.toLocaleString();
}

function formatDate(value: string) {
  if (!value) return "ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function emptyForm(orderId = ""): ProductionForm {
  return {
    orderId,
    stage: "Cutting",
    completedQuantity: "",
    productionDate: todayLocal(),
    notes: "",
  };
}

export default function Production({ orders }: Props) {
  const [entries, setEntries] = useState<ProductionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [monitorOrderId, setMonitorOrderId] = useState("");
  const [productionStatuses, setProductionStatuses] = useState<
    Record<string, "Started" | "Stopped">
  >({});
  const [controlSaving, setControlSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ProductionEntry | null>(null);
  const [form, setForm] = useState<ProductionForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleteEntry, setDeleteEntry] = useState<ProductionEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadEntries() {
    setLoading(true);
    setError("");

    try {
      const result = await invoke<ProductionEntry[]>(
        "list_production_entries"
      );
      setEntries(result);
    } catch (err) {
      setError(String(err));
    }

    try {
      const statuses = await invoke<
        Array<{ order_id: string; status: "Started" | "Stopped" }>
      >("list_production_control_statuses");

      setProductionStatuses(
        Object.fromEntries(statuses.map((item) => [item.order_id, item.status]))
      );
    } catch (err) {
      console.error("Failed to load production control statuses:", err);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void loadEntries();
  }, []);
async function handleProductionControl() {
    if (!monitoredOrder || controlSaving || monitoredOrder.percent >= 100) return;

    const orderId = monitoredOrder.order.id;
    const currentStatus = productionStatuses[orderId];
    const nextStatus = currentStatus === "Started" ? "Stopped" : "Started";

    setControlSaving(true);
    setError("");

    try {
      await invoke("set_production_control_status", {
        orderId,
        status: nextStatus,
      });

      setProductionStatuses((current) => ({
        ...current,
        [orderId]: nextStatus,
      }));
    } catch (err) {
      setError(String(err));
    } finally {
      setControlSaving(false);
    }
  }


  const totalTarget = useMemo(
    () => orders.reduce((sum, order) => sum + getOrderQuantity(order.quantity), 0),
    [orders]
  );

  const todayProduced = useMemo(
    () => entries
      .filter((entry) => entry.production_date === todayLocal())
      .reduce((sum, entry) => sum + entry.completed_quantity, 0),
    [entries]
  );

  const stageTotals = useMemo(() => {
    return Object.fromEntries(
      STAGES.map((stage) => [
        stage,
        entries
          .filter((entry) => entry.stage === stage)
          .reduce((sum, entry) => sum + entry.completed_quantity, 0),
      ])
    ) as Record<string, number>;
  }, [entries]);

  const qcOutput = stageTotals.QC ?? 0;
  const remainingQuantity = Math.max(0, totalTarget - qcOutput);
  function getStageTotal(orderId: string, stage: string) {
    return entries
      .filter((entry) => entry.order_id === orderId && entry.stage === stage)
      .reduce((sum, entry) => sum + entry.completed_quantity, 0);
  }

  const orderProgress = useMemo(() => {
    return orders.map((order) => {
      const target = getOrderQuantity(order.quantity);
      const stages = Object.fromEntries(
        STAGES.map((stage) => [stage, getStageTotal(order.id, stage)])
      ) as Record<string, number>;

      const qc = stages.QC;
      const percent = target > 0 ? Math.min(100, (qc / target) * 100) : 0;

      return {
        order,
        target,
        stages,
        qc,
        remaining: Math.max(0, target - qc),
        percent,
        hasRecords: entries.some((entry) => entry.order_id === order.id),
      };
    });
  }, [orders, entries]);
  const monitoredOrder =
    orderProgress.find((item) => item.order.id === monitorOrderId) ?? orderProgress[0];
  function openAddModal() {
    setEditingEntry(null);
    setForm(emptyForm(orders[0]?.id ?? ""));
    setError("");
    setModalOpen(true);
  }

  function openEditModal(entry: ProductionEntry) {
    setEditingEntry(entry);
    setForm({
      orderId: entry.order_id,
      stage: entry.stage,
      completedQuantity: String(entry.completed_quantity),
      productionDate: entry.production_date,
      notes: entry.notes ?? "",
    });
    setError("");
    setModalOpen(true);
  }
function closeModal() {
    if (saving) return;
    setModalOpen(false);
    setEditingEntry(null);
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const quantity = Number(form.completedQuantity);

    if (!form.orderId) {
      setError("Please select an order.");
      return;
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError("Completed quantity must be a positive whole number.");
      return;
    }
    if (!form.productionDate) {
      setError("Production date is required.");
      return;
    }

    const previousStageForSubmit: Record<string, string | null> = {
      Cutting: null,
      Sewing: "Cutting",
      Finishing: "Sewing",
      QC: "Finishing",
    };

    const requiredStage = previousStageForSubmit[form.stage] ?? null;
    const requiredStageQuantity = selectedOrderData && requiredStage
      ? getStageTotal(selectedOrderData.id, requiredStage)
      : targetQuantity;

    const isLegacyCorrection = Boolean(
      editingEntry &&
      editingEntry.order_id === form.orderId &&
      editingEntry.stage === form.stage &&
      quantity <= editingEntry.completed_quantity
    );

    if (requiredStage && requiredStageQuantity < targetQuantity && !isLegacyCorrection) {
      setError(
        `${form.stage} is locked. Complete ${requiredStage} first (${formatNumber(requiredStageQuantity)} / ${formatNumber(targetQuantity)} pcs).`
      );
      return;
    }

    setSaving(true);
    try {
      if (editingEntry) {
        await invoke("update_production_entry", {
          id: editingEntry.id,
          orderId: form.orderId,
          stage: form.stage,
          completedQuantity: quantity,
          productionDate: form.productionDate,
          notes: form.notes,
        });
      } else {
        const createdEntry = await invoke<ProductionEntry>("create_production_entry", {
          orderId: form.orderId,
          stage: form.stage,
          completedQuantity: quantity,
          productionDate: form.productionDate,
          notes: form.notes,
        });
        setEntries((current) =>
  [createdEntry, ...current.filter((entry) => entry.id !== createdEntry.id)]
    .sort((a, b) =>
      b.production_date.localeCompare(a.production_date) ||
      b.created_at.localeCompare(a.created_at)
    )
);
      }

      setModalOpen(false);
      setEditingEntry(null);
      await loadEntries();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteEntry || deleting) return;
    setDeleting(true);
    setError("");

    try {
      await invoke("delete_production_entry", { id: deleteEntry.id });
      setDeleteEntry(null);
      await loadEntries();
    } catch (err) {
      setError(String(err));
    } finally {
      setDeleting(false);
    }
  }

  const selectedOrderData = orders.find((order) => order.id === form.orderId) ?? null;
  const targetQuantity = selectedOrderData
    ? getOrderQuantity(selectedOrderData.quantity)
    : 0;
  const existingStageQuantity = selectedOrderData
    ? getStageTotal(selectedOrderData.id, form.stage)
    : 0;
  const editingStageQuantity = editingEntry?.completed_quantity ?? 0;
  const remainingForStage = Math.max(
    0,
    targetQuantity - existingStageQuantity + editingStageQuantity
  );

  const previousStageByStage: Record<string, string | null> = {
    Cutting: null,
    Sewing: "Cutting",
    Finishing: "Sewing",
    QC: "Finishing",
  };

  const requiredPreviousStage = previousStageByStage[form.stage] ?? null;
  const previousStageQuantity = selectedOrderData && requiredPreviousStage
    ? getStageTotal(selectedOrderData.id, requiredPreviousStage)
    : targetQuantity;

  const isExistingStageCorrection = Boolean(
    editingEntry &&
    editingEntry.order_id === form.orderId &&
    editingEntry.stage === form.stage
  );

  const stageIsLocked = Boolean(
    requiredPreviousStage &&
    previousStageQuantity < targetQuantity &&
    !isExistingStageCorrection
  );

  return (
    <section className="module-panel production-module production-control-center">
      <div className="production-header">
        <div>
          <h2>Production Control Center</h2>
          <p>Monitor output, track order progress and understand your production pipeline.</p>
        </div>
        <div className="production-header-tools">
          <button className="button button-secondary" type="button" onClick={() => void loadEntries()} disabled={loading}>
            <RefreshCw size={15} className={loading ? "production-spinning" : ""} />
            Refresh
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={openAddModal}
            disabled={orders.length === 0}
          >
            <Package size={15} />
            Add Production
          </button>
        </div>
      </div>

      {error && !modalOpen && <div className="production-error"><AlertCircle size={16} />{error}</div>}

      {loading && entries.length === 0 ? (
        <div className="production-loading">
          <RefreshCw size={20} className="production-spinning" />
          <span>Loading production intelligence...</span>
        </div>
      ) : (
        <>
          <div className="production-kpi-grid">
            <div className="production-kpi-card">
              <div className="production-kpi-icon violet"><Package size={18} /></div>
              <span>Total Orders</span>
              <strong>{orders.length}</strong>
              <small>Orders in the system</small>
            </div>
            <div className="production-kpi-card">
              <div className="production-kpi-icon blue"><TrendingUp size={18} /></div>
              <span>Today's Output</span>
              <strong>{formatNumber(todayProduced)}</strong>
              <small>Pieces recorded today</small>
            </div>
            <div className="production-kpi-card">
              <div className="production-kpi-icon green"><CheckCircle2 size={18} /></div>
              <span>QC Output</span>
              <strong>{formatNumber(qcOutput)}</strong>
              <small>Pieces recorded at QC</small>
            </div>
            <div className="production-kpi-card">
              <div className="production-kpi-icon orange"><Clock3 size={18} /></div>
              <span>Pending QC Quantity</span>
              <strong>{formatNumber(remainingQuantity)}</strong>
              <small>Based on total order quantity</small>
            </div>
          </div>

          <div className="production-insight-grid">
            

            <div className="production-content-card production-attention-card">

            <div className="production-section-title">
              <div>
                <h3>Order Monitor</h3>
                <p>Select an order to monitor its production progress.</p>
              </div>

              
            </div>

            {!monitoredOrder ? (
              <div className="production-empty">
                No orders available. Create an order first.
              </div>
            ) : (
              <div
                className="production-order-grid"
                
              >
                <div className="production-order-card" key={monitoredOrder.order.id}>
                  <div className="production-order-card-head">
                    <div>
                      <div className="production-order-number">
  
  <select
    className="production-order-select"
    aria-label="Select order to monitor"
    value={monitoredOrder?.order.id ?? ""}
    onChange={(event) => setMonitorOrderId(event.target.value)}
    disabled={orders.length === 0}
  >
    {orders.length === 0 ? (
      <option value="">No orders available</option>
    ) : (
      orders.map((order) => (
        <option key={order.id} value={order.id}>
          {order.id} - {order.product}
        </option>
      ))
    )}
  </select>
</div>
                      <h4>{monitoredOrder.order.product}</h4>
                      <p>{monitoredOrder.order.buyer}</p>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <span className={`production-order-status ${
                        monitoredOrder.percent >= 100
                          ? "complete"
                          : productionStatuses[monitoredOrder.order.id] === "Started"
                            ? "progress"
                            : "waiting"
                      }`}>
                        {monitoredOrder.percent >= 100
                          ? "QC Complete"
                          : productionStatuses[monitoredOrder.order.id] ?? "Not Started"}
                      </span>

                      <button
                        type="button"
                        className={`button ${
                          productionStatuses[monitoredOrder.order.id] === "Started"
                            ? "button-secondary"
                            : "button-primary"
                        }`}
                        onClick={() => void handleProductionControl()}
                        disabled={controlSaving || monitoredOrder.percent >= 100}
                      >
                        {controlSaving
                          ? "Saving..."
                          : monitoredOrder.percent >= 100
                            ? "Production Complete"
                            : productionStatuses[monitoredOrder.order.id] === "Started"
                              ? "Stop Production"
                              : "Start Production"}
                      </button>
                    </div>
                  </div>

                  <div className="production-order-total">
                    <strong>
                      {formatNumber(monitoredOrder.qc)}
                      <small>
                        {" "}/ {formatNumber(monitoredOrder.target)} pcs completed
                      </small>
                    </strong>
                    <span>{monitoredOrder.percent.toFixed(0)}%</span>
                  </div>

                  <div className="production-order-main-track">
                    <div style={{ width: `${monitoredOrder.percent}%` }} />
                  </div>

                  <div className="production-order-stage-list">
                    {STAGES.map((stage) => {
                      const amount = monitoredOrder.stages[stage] ?? 0;
                      const percent = monitoredOrder.target > 0
                        ? Math.min(100, (amount / monitoredOrder.target) * 100)
                        : 0;

                      return (
                        <div className="production-order-stage" key={stage}>
                          <div>
                            <span>{stage}</span>
                            <strong>{formatNumber(amount)} pcs</strong>
                          </div>
                          <div className="production-order-stage-track">
                            <div style={{ width: `${percent}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="production-order-card-foot">
                    <span>Remaining product quantity (QC pending)</span>
                    <strong>{formatNumber(monitoredOrder.remaining)} pcs</strong>
                  </div></div>
              </div>
            )}
          
</div>
          
            
      <div className="production-section-block">
        <div className="production-section-title">
          <div>
            <span className="production-section-kicker">RECORD MANAGEMENT</span>
            <h3>Production Entry History</h3>
            <p>Review, edit or delete individual production records.</p>
          </div>
          <span className="production-section-meta">
            {entries.length} records
          </span>
        </div>

        <div className="production-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Product</th>
                <th>Stage</th>
                <th>Completed Quantity</th>
                <th>Production Date</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="production-empty">
                      No production entries recorded yet.
                    </div>
                  </td>
                </tr>
              ) : (
                [...entries].sort((a, b) =>
                  b.production_date.localeCompare(a.production_date) ||
                  b.id.localeCompare(a.id)
                ).map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <strong className="production-table-order">
                        {entry.order_id}
                      </strong>
                    </td>
                    <td>
                      {orders.find((order) => order.id === entry.order_id)?.product
                        ?? "Unknown product"}
                    </td>
                    <td>
                      <span className="production-stage-badge">
                        {entry.stage}
                      </span>
                    </td>
                    <td>
                      <strong>{formatNumber(entry.completed_quantity)} pcs</strong>
                    </td>
                    <td>{formatDate(entry.production_date)}</td>
                    <td>{entry.notes || "—"}</td>
                    <td>
                      <div style={{ display: "flex", gap: "7px" }}>
                        <button
                          type="button"
                          className="production-icon-button"
                          title="Edit production entry"
                          aria-label="Edit production entry"
                          onClick={() => openEditModal(entry)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="production-icon-button danger"
                          title="Delete production entry"
                          aria-label="Delete production entry"
                          onClick={() => setDeleteEntry(entry)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
                    </div>

          

          
        </>
      )}


      {modalOpen && (
        <div className="modal-backdrop">
          <div className="create-modal production-modal">
            <div className="modal-heading">
              <div>
                <span className="modal-kicker">PRODUCTION RECORD</span>
                <h2>{editingEntry ? "Edit Production Entry" : "Add Production Entry"}</h2>
                <p>Enter the completed quantity for an order stage.</p>
              </div>
              <button className="production-icon-button" type="button" onClick={closeModal} disabled={saving}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit} className="production-form">
              <label>Order
                <select required value={form.orderId} onChange={(event) => setForm({ ...form, orderId: event.target.value, stage: "Cutting" })}>
                  <option value="">Select order</option>
                  {orders.map((order) => <option value={order.id} key={order.id}>{order.id} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â {order.product} ({order.quantity})</option>)}
                </select>
              </label>
              <label>Production Stage
                <select required value={form.stage} onChange={(event) => setForm({ ...form, stage: event.target.value })}>
                  {STAGES.map((stage) => <option
                    value={stage}
                    key={stage}
                    disabled={Boolean(
                      !isExistingStageCorrection &&
                      previousStageByStage[stage] &&
                      selectedOrderData &&
                      getStageTotal(
                        selectedOrderData.id,
                        previousStageByStage[stage]!
                      ) < targetQuantity
                    )}
                  >
                    {stage}
                    {previousStageByStage[stage] &&
                    selectedOrderData &&
                    getStageTotal(
                      selectedOrderData.id,
                      previousStageByStage[stage]!
                    ) < targetQuantity
                      ? " (Locked)"
                      : ""}
                  </option>)}
                </select>
              </label>
              {stageIsLocked && requiredPreviousStage && (
                <div className="production-error">
                  <AlertCircle size={15} />
                  {form.stage} is locked until {requiredPreviousStage} is complete
                  ({formatNumber(previousStageQuantity)} / {formatNumber(targetQuantity)} pcs).
                </div>
              )}
              <div className="production-remaining-info">
                <span>Remaining capacity for this stage</span>
                <strong>{formatNumber(remainingForStage)} pcs</strong>
              </div>
              <label>Completed Quantity (pcs)
                <input type="number" min="1" max={remainingForStage} step="1" required value={form.completedQuantity} onChange={(event) => setForm({ ...form, completedQuantity: event.target.value })} placeholder="Enter completed quantity" />
              </label>
              <label>Production Date
                <input type="date" required value={form.productionDate} onChange={(event) => setForm({ ...form, productionDate: event.target.value })} />
              </label>
              <label>Notes (optional)
                <textarea rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Add production notes..." />
              </label>
              {error && <div className="production-error"><AlertCircle size={15} />{error}</div>}
              <div className="modal-actions">
                <button className="button button-secondary" type="button" onClick={closeModal} disabled={saving}>Cancel</button>
                <button className="button button-primary" type="submit" disabled={saving || orders.length === 0}>{saving ? "Saving..." : editingEntry ? "Update Entry" : "Save Production"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteEntry && (
        <div className="modal-backdrop">
          <div className="create-modal production-delete-modal">
            <div className="modal-heading">
              <div>
                <span className="modal-kicker">CONFIRM DELETE</span>
                <h2>Delete Production Entry?</h2>
                <p>This action permanently removes the selected record.</p>
              </div>
            </div>
            <div className="production-delete-summary">
              <strong>{deleteEntry.order_id}</strong>
              <span>{deleteEntry.stage} ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {formatNumber(deleteEntry.completed_quantity)} pcs ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â· {formatDate(deleteEntry.production_date)}</span>
            </div>
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={() => setDeleteEntry(null)} disabled={deleting}>Cancel</button>
              <button className="button button-primary production-delete-button" type="button" onClick={() => void handleDelete()} disabled={deleting}>{deleting ? "Deleting..." : "Delete Entry"}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}









