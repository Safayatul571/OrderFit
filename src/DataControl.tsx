import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import * as XLSX from "xlsx";
import {
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Upload,
  Pencil,
  Trash2,
  AlertTriangle,
  X,
} from "lucide-react";
import FactoryDatasetImport from "./FactoryDatasetImport";

const exportDatasets = [
  { value: "workers", label: "Employees", command: "list_workers" },
  { value: "machines", label: "Machines", command: "list_machines" },
  { value: "materials", label: "Materials", command: "list_materials" },
  { value: "buyers", label: "Buyers", command: "list_buyers" },
  { value: "suppliers", label: "Suppliers", command: "list_suppliers" },
  { value: "purchase_orders", label: "Purchase Orders", command: "list_purchase_orders" },
  { value: "orders", label: "Orders", command: "list_orders" },
  { value: "inventory_transactions", label: "Inventory Transactions", command: "list_inventory_transactions" },
  { value: "production_entries", label: "Production Entries", command: "list_production_entries" },
  { value: "production_schedules", label: "Production Schedules", command: "list_production_schedules" },
] as const;

type ExportDataset = (typeof exportDatasets)[number];

export default function DataControl() {
  const [activeTab, setActiveTab] = useState<"import" | "export" | "edit">("import");
  const [selectedDataset, setSelectedDataset] = useState<ExportDataset["value"]>("workers");
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">("xlsx");
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const [exportError, setExportError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState("");
  const [deleteError, setDeleteError] = useState("");

  const handleDeleteAllData = async () => {
    if (deleteConfirmation !== "DELETE ALL DATA") return;

    setIsDeleting(true);
    setDeleteError("");
    setDeleteMessage("");

    try {
      await invoke("delete_all_operational_data");

      setShowDeleteConfirm(false);
      setDeleteConfirmation("");
      setActiveTab("import");
      setDeleteMessage(
        "All operational data has been deleted. Admin account and settings were preserved."
      );

      window.dispatchEvent(new Event("orderfit:data-reset"));
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExport = async () => {
    setIsExporting(true);
    setExportMessage("");
    setExportError("");

    try {
      const dataset = exportDatasets.find(
        (item) => item.value === selectedDataset
      );

      if (!dataset) {
        throw new Error("Please select a valid dataset.");
      }

      const rows = await invoke<Record<string, unknown>[]>(
        dataset.command
      );

      if (!rows || rows.length === 0) {
        throw new Error(
          `No ${dataset.label.toLowerCase()} records are available to export.`
        );
      }

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        dataset.label.slice(0, 31)
      );

      const dateStamp = new Date().toISOString().slice(0, 10);
      const extension = exportFormat;
      const defaultPath = `OrderFit-${selectedDataset}-${dateStamp}.${extension}`;

      const path = await save({
        title: `Export ${dataset.label}`,
        defaultPath,
        filters: [
          {
            name: exportFormat === "xlsx" ? "Excel Workbook" : "CSV File",
            extensions: [extension],
          },
        ],
      });

      if (!path) {
        setExportMessage("Export cancelled.");
        return;
      }

      let fileData: number[];

      if (exportFormat === "csv") {
        const csvContent = XLSX.utils.sheet_to_csv(worksheet);
        fileData = Array.from(new TextEncoder().encode(csvContent));
      } else {
        const workbookData = XLSX.write(workbook, {
          bookType: "xlsx",
          type: "array",
        });
        fileData = Array.from(new Uint8Array(workbookData));
      }

      await invoke("save_dataset_file", {
        path,
        fileData,
      });

      setExportMessage(
        `${rows.length} ${dataset.label.toLowerCase()} records exported successfully.`
      );
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <section className="data-control-page">
      <div className="page-heading">
        <div>
          <h1>Data Control</h1>
          <p>Import factory datasets and export your existing database records.</p>
        </div>


      </div>

      <div className="data-control-tabs" role="tablist" aria-label="Data control actions">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "import"}
          className={activeTab === "import" ? "active" : ""}
          onClick={() => setActiveTab("import")}
        >
          <Upload size={16} />
          Import Dataset
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "export"}
          className={activeTab === "export" ? "active" : ""}
          onClick={() => setActiveTab("export")}
        >
          <Download size={16} />
          Export Dataset
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "edit"}
          className={activeTab === "edit" ? "active" : ""}
          onClick={() => setActiveTab("edit")}
        >
          <Pencil size={16} />
          Edit Data
        </button>      </div>

      {deleteMessage && (
        <p className="data-reset-success" role="status">{deleteMessage}</p>
      )}

      {deleteError && (
        <p className="data-reset-error" role="alert">{deleteError}</p>
      )}

      {activeTab === "import" ? (
        <FactoryDatasetImport />
      ) : activeTab === "export" ? (
        <section className="panel data-export-panel">
          <div className="panel-heading">
            <div>
              <h2>Export Factory Dataset</h2>
              <p>Choose a dataset and download its records from the local database.</p>
            </div>
            <Database size={20} />
          </div>

          <div className="data-export-controls">
            <label>
              <span>Dataset</span>
              <select
                value={selectedDataset}
                onChange={(event) => {
                  setSelectedDataset(event.target.value as ExportDataset["value"]);
                  setExportMessage("");
                  setExportError("");
                }}
              >
                {exportDatasets.map((dataset) => (
                  <option key={dataset.value} value={dataset.value}>
                    {dataset.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>File format</span>
              <select
                value={exportFormat}
                onChange={(event) => {
                  setExportFormat(event.target.value as "xlsx" | "csv");
                  setExportMessage("");
                  setExportError("");
                }}
              >
                <option value="xlsx">Excel Workbook (.xlsx)</option>
                <option value="csv">CSV File (.csv)</option>
              </select>
            </label>
          </div>

          <div className="data-export-info">
            {exportFormat === "xlsx" ? (
              <FileSpreadsheet size={18} />
            ) : (
              <FileText size={18} />
            )}
            <span>
              The export will contain the current records stored in your OrderFit database.
            </span>
          </div>

          {exportMessage && (
            <p className="data-export-success" role="status">
              {exportMessage}
            </p>
          )}

          {exportError && (
            <p className="data-export-error" role="alert">
              {exportError}
            </p>
          )}

          <button
            type="button"
            className="button button-primary"
            onClick={handleExport}
            disabled={isExporting}
          >
            <Download size={15} />
            {isExporting ? "Exporting..." : "Export Dataset"}
          </button>
        </section>
) : (
        <section className="panel data-danger-panel">
          <div className="data-danger-icon">
            <AlertTriangle size={21} />
          </div>
          <div className="data-danger-copy">
            <h2>Delete All Operational Data</h2>
            <p>
              Permanently clear factory records, including orders, production,
              inventory, employees, machines, buyers, suppliers and related records.
              Your Admin account and application settings will be preserved.
            </p>
          </div>
          <button
            type="button"
            className="button button-danger"
            onClick={() => {
              setDeleteConfirmation("");
              setDeleteError("");
              setShowDeleteConfirm(true);
            }}
          >
            <Trash2 size={15} />
            Delete All Data
          </button>
        </section>
      )}
      {showDeleteConfirm && (
        <div className="modal-overlay">
          <section
            className="create-modal data-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-data-title"
          >
            <div className="modal-heading">
              <div>
                <h2 id="delete-data-title">Confirm Data Deletion</h2>
                <p>This action cannot be undone.</p>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label="Close"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                <X size={17} />
              </button>
            </div>

            <div className="data-delete-warning">
              <AlertTriangle size={19} />
              <p>
                All operational records will be permanently deleted.
                Your Admin account and application settings will remain.
                Export your data or create a database backup before proceeding.
              </p>
            </div>

            <label htmlFor="delete-data-confirmation">
              Type <strong>DELETE ALL DATA</strong> to confirm
            </label>
            <input
              id="delete-data-confirmation"
              type="text"
              value={deleteConfirmation}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              placeholder="DELETE ALL DATA"
              autoComplete="off"
            />

            {deleteError && (
              <p className="data-reset-error" role="alert">{deleteError}</p>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button button-danger"
                onClick={handleDeleteAllData}
                disabled={isDeleting || deleteConfirmation !== "DELETE ALL DATA"}
              >
                <Trash2 size={15} />
                {isDeleting ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}




