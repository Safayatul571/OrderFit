import { useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Upload,
  Users,
  Wrench,
  X,
} from "lucide-react";

type DatasetRow = Record<string, string>;

type DatasetSheet = {
  name: string;
  rows: DatasetRow[];
  errors: string[];
};

type DatasetImportSummary = {
  workers_added: number;
  workers_updated: number;
  machines_added: number;
  machines_updated: number;
  backup_file: string;
};

const employeeAliases: Record<string, string[]> = {
  employee_code: ["employee code", "employee id", "employee_code", "employee_id", "staff id", "id"],
  name: ["name", "employee name", "worker name", "full name"],
  phone: ["phone", "phone number", "mobile", "contact"],
  address: ["address", "present address"],
  designation: ["designation", "position", "job title"],
  department: ["department", "section"],
  skills: ["skills", "skill", "expertise"],
  joining_date: ["joining date", "join date", "joining_date"],
  status: ["status", "employment status"],
  notes: ["notes", "remarks"],
};

const machineAliases: Record<string, string[]> = {
  machine_code: ["machine code", "machine id", "machine_code", "machine_id", "code", "id"],
  name: ["name", "machine name"],
  machine_type: ["machine type", "type", "machine_type"],
  brand: ["brand", "manufacturer"],
  model: ["model", "model number"],
  department: ["department", "section"],
  location: ["location", "floor", "position"],
  capacity_per_hour: ["capacity per hour", "capacity_per_hour", "hourly capacity"],
  capacity_unit: ["capacity unit", "capacity_unit", "unit"],
  status: ["status", "machine status"],
  purchase_date: ["purchase date", "purchase_date"],
  last_maintenance_date: ["last maintenance date", "last_maintenance_date"],
  next_maintenance_date: ["next maintenance date", "next_maintenance_date"],
  notes: ["notes", "remarks"],
};

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function mapRows(
  source: Record<string, unknown>[],
  aliases: Record<string, string[]>,
): DatasetRow[] {
  return source.map((sourceRow) => {
    const normalized = new Map(
      Object.entries(sourceRow).map(([key, value]) => [
        normalizeHeader(key),
        String(value ?? "").trim(),
      ]),
    );

    const result: DatasetRow = {};

    for (const [field, names] of Object.entries(aliases)) {
      const matched = names.find((name) => normalized.has(normalizeHeader(name)));
      result[field] = matched
        ? normalized.get(normalizeHeader(matched)) ?? ""
        : "";
    }

    return result;
  });
}

function validateRows(
  rows: DatasetRow[],
  type: "employees" | "machines",
): string[] {
  const errors: string[] = [];
  const identifier = type === "employees" ? "employee_code" : "machine_code";
  const required =
    type === "employees"
      ? ["employee_code", "name"]
      : ["machine_code", "name", "machine_type"];

  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const rowNumber = index + 2;

    for (const field of required) {
      if (!row[field]?.trim()) {
        errors.push(`Row ${rowNumber}: ${field.replace(/_/g, " ")} is required.`);
      }
    }

    const key = row[identifier]?.trim().toLowerCase();

    if (key && seen.has(key)) {
      errors.push(`Row ${rowNumber}: duplicate ${identifier.replace(/_/g, " ")} "${key}".`);
    }

    if (key) seen.add(key);

    if (type === "employees" && row.status &&
      !["active", "inactive", "on leave"].includes(row.status.toLowerCase())) {
      errors.push(`Row ${rowNumber}: invalid employee status "${row.status}".`);
    }

    if (type === "machines" && row.status &&
      !["active", "idle", "maintenance", "inactive"].includes(row.status.toLowerCase())) {
      errors.push(`Row ${rowNumber}: invalid machine status "${row.status}".`);
    }

    if (type === "machines" && row.capacity_per_hour) {
      const capacity = Number(row.capacity_per_hour);
      if (!Number.isFinite(capacity) || capacity < 0) {
        errors.push(`Row ${rowNumber}: capacity per hour must be a non-negative number.`);
      }
    }
  });

  return errors;
}

function Settings() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [employeeSheet, setEmployeeSheet] = useState<DatasetSheet | null>(null);
  const [machineSheet, setMachineSheet] = useState<DatasetSheet | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [importResult, setImportResult] = useState<DatasetImportSummary | null>(null);

  const totalRows =
    (employeeSheet?.rows.length ?? 0) + (machineSheet?.rows.length ?? 0);

  const totalErrors =
    (employeeSheet?.errors.length ?? 0) + (machineSheet?.errors.length ?? 0);

  const canImport = useMemo(
    () =>
      totalRows > 0 &&
      totalErrors === 0 &&
      Boolean(employeeSheet || machineSheet),
    [totalRows, totalErrors, employeeSheet, machineSheet],
  );

  const readFile = async (file?: File) => {
    if (!file) return;

    setLoading(true);
    setError("");
    setImportResult(null);
    setEmployeeSheet(null);
    setMachineSheet(null);
    setFileName(file.name);

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array", cellDates: false });

      let employees: DatasetSheet | null = null;
      let machines: DatasetSheet | null = null;

      for (const sheetName of workbook.SheetNames) {
        const worksheet = workbook.Sheets[sheetName];
        const source = XLSX.utils.sheet_to_json<Record<string, unknown>>(
          worksheet,
          { defval: "", raw: false },
        );

        if (!source.length) continue;

        const headers = Object.keys(source[0]).map(normalizeHeader);
        const sheetKey = sheetName.toLowerCase();

        const isEmployee =
          headers.some((header) =>
            employeeAliases.employee_code.some(
              (alias) => normalizeHeader(alias) === header,
            ),
          ) ||
          sheetKey.includes("employee") ||
          sheetKey.includes("worker");

        const isMachine =
          headers.some((header) =>
            machineAliases.machine_code.some(
              (alias) => normalizeHeader(alias) === header,
            ),
          ) || sheetKey.includes("machine");

        if (isEmployee && !employees) {
          const rows = mapRows(source, employeeAliases);
          employees = {
            name: sheetName,
            rows,
            errors: validateRows(rows, "employees"),
          };
        }

        if (isMachine && !machines) {
          const rows = mapRows(source, machineAliases);
          machines = {
            name: sheetName,
            rows,
            errors: validateRows(rows, "machines"),
          };
        }
      }

      if (!employees && !machines) {
        throw new Error(
          "No Employees or Machines sheet was detected. Check your column headers and sheet names.",
        );
      }

      setEmployeeSheet(employees);
      setMachineSheet(machines);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setFileName("");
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
        workers: employeeSheet?.rows ?? [],
        machines: machineSheet?.rows ?? [],
      });

      setImportResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setFileName("");
    setEmployeeSheet(null);
    setMachineSheet(null);
    setError("");
    setImportResult(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const renderPreview = (
    title: string,
    sheet: DatasetSheet | null,
    type: "employees" | "machines",
  ) => {
    if (!sheet) return null;

    const fields =
      type === "employees"
        ? ["employee_code", "name", "phone", "designation", "department", "status"]
        : ["machine_code", "name", "machine_type", "brand", "department", "status"];

    return (
      <section className="dataset-preview panel">
        <div className="dataset-preview-heading">
          <div>
            <h3>{title}</h3>
            <p>{sheet.name} · {sheet.rows.length} records detected</p>
          </div>
          <span className={sheet.errors.length ? "dataset-invalid" : "dataset-valid"}>
            {sheet.errors.length ? `${sheet.errors.length} issues` : "Valid"}
          </span>
        </div>

        <div className="dataset-table-wrap">
          <table>
            <thead>
              <tr>
                {fields.map((field) => (
                  <th key={field}>{field.replace(/_/g, " ")}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.slice(0, 5).map((row, index) => (
                <tr key={`${type}-${index}`}>
                  {fields.map((field) => (
                    <td key={field}>{row[field] || "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {sheet.rows.length > 5 && (
          <p className="dataset-muted">Showing first 5 of {sheet.rows.length} records.</p>
        )}

        {sheet.errors.length > 0 && (
          <div className="dataset-errors">
            {sheet.errors.slice(0, 8).map((item, index) => (
              <p key={index}><AlertCircle size={13} /> {item}</p>
            ))}
            {sheet.errors.length > 8 && (
              <small>And {sheet.errors.length - 8} more issues.</small>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="settings-module">
      <div className="page-heading">
        <div>
          <div className="eyebrow">WORKSPACE CONFIGURATION</div>
          <h1>Settings</h1>
          <p>Manage your factory workspace and import existing factory data.</p>
        </div>
      </div>

      <section className="panel dataset-upload-panel">
        <div className="panel-heading">
          <div>
            <h2>Factory Dataset</h2>
            <p>Import your existing employees and machines in one step.</p>
          </div>
          <div className="dataset-file-icon"><FileSpreadsheet size={20} /></div>
        </div>

        <div className="dataset-upload-area">
          <div className="dataset-upload-icon"><Upload size={22} /></div>
          <strong>Upload your factory dataset</strong>
          <p>Choose an Excel workbook (.xlsx) or CSV file.</p>
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            onChange={(event) => readFile(event.target.files?.[0])}
          />
          <button
            className="button button-primary"
            onClick={() => fileInput.current?.click()}
            disabled={loading}
          >
            <Upload size={15} /> {loading ? "Reading dataset..." : "Choose dataset"}
          </button>
          <small>Excel workbook can contain separate Employees and Machines sheets.</small>
        </div>

        {fileName && (
          <div className="dataset-selected-file">
            <FileSpreadsheet size={17} />
            <span>{fileName}</span>
            <button className="icon-button" onClick={reset} aria-label="Remove dataset">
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

      {(employeeSheet || machineSheet) && (
        <>
          <div className="dataset-section-heading">
            <div>
              <h2>Dataset preview</h2>
              <p>Review detected records and validation results before importing.</p>
            </div>
          </div>

          <div className="dataset-summary-grid">
            <div className="panel dataset-summary-card">
              <Users size={19} />
              <span>Employees</span>
              <strong>{employeeSheet?.rows.length ?? 0}</strong>
            </div>
            <div className="panel dataset-summary-card">
              <Wrench size={19} />
              <span>Machines</span>
              <strong>{machineSheet?.rows.length ?? 0}</strong>
            </div>
            <div className="panel dataset-summary-card">
              {totalErrors ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}
              <span>Validation issues</span>
              <strong>{totalErrors}</strong>
            </div>
          </div>

          {renderPreview("Employees", employeeSheet, "employees")}
          {renderPreview("Machines", machineSheet, "machines")}

          <div className="dataset-import-footer panel">
            <div>
              <strong>{canImport ? "Dataset ready for import" : "Fix validation issues first"}</strong>
              <p>
                Import will add new records or update matching employee and machine codes.
                Existing records will not be automatically deleted.
              </p>
            </div>
            <button
              className="button button-primary"
              onClick={handleImport}
              disabled={!canImport || loading}
            >
              {loading ? "Importing..." : "Import dataset"}
            </button>
          </div>
          {importResult && (
            <div className="dataset-alert dataset-alert-success">
              <CheckCircle2 size={16} />
              <div>
                <strong>Dataset imported successfully.</strong>
                <p>
                  Employees: {importResult.workers_added} added, {importResult.workers_updated} updated.
                  Machines: {importResult.machines_added} added, {importResult.machines_updated} updated.
                </p>
                <p>Database backup: {importResult.backup_file}</p>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Settings;

