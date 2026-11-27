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
  const [activeTab, setActiveTab] = useState<"import" | "export">("import");
  const [selectedDataset, setSelectedDataset] = useState<ExportDataset["value"]>("workers");
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">("xlsx");
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const [exportError, setExportError] = useState("");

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
      </div>

      {activeTab === "import" ? (
        <FactoryDatasetImport />
      ) : (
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
      )}
    </section>
  );
}
