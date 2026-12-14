import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  parseOrderMessage,
  type ExtractedOrderData,
} from "./orderImportParser";

type OrderImportRecord = {
  id: string;
  raw_message: string;
  extracted_data: string;
  status: "Pending" | "Accepted" | "Rejected";
  order_id: string | null;
  created_at: string;
  updated_at: string;
};

type ImportOrderProps = {
  onImportChange: (
    data: ExtractedOrderData | null,
    importId: string,
    status: "Pending" | "Accepted" | "Rejected" | ""
  ) => void;
  showInput: boolean;
  historyOpen: boolean;
  onHistoryOpenChange: (open: boolean) => void;
};

const emptyData: ExtractedOrderData = {
  buyer: "",
  product: "",
  quantity: "",
  unit_price: null,
  due: "",
  product_category: "",
  fabric_type: "",
  fabric_composition: "",
  fabric_gsm: null,
  size_range: "",
  size_breakdown: "[]",
};

export default function ImportOrder({ onImportChange, showInput, historyOpen, onHistoryOpenChange }: ImportOrderProps) {
  const [rawMessage, setRawMessage] = useState("");
  const [history, setHistory] = useState<OrderImportRecord[]>([]);
  const [selectedHistoryRecord, setSelectedHistoryRecord] =
    useState<OrderImportRecord | null>(null);
  const [currentImportId, setCurrentImportId] = useState("");
  const [currentStatus, setCurrentStatus] = useState<
    "Pending" | "Accepted" | "Rejected" | ""
  >("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadHistory = async () => {
    const result = await invoke<OrderImportRecord[]>("list_order_imports");
    setHistory(result);
  };

  useEffect(() => {
    void loadHistory().catch((err) => setError(String(err)));
  }, []);

  const selectImport = (record: OrderImportRecord) => {
    setSelectedHistoryRecord(record);
    setError("");
    setSuccess("");
    setRawMessage(record.raw_message);
    setCurrentImportId(record.id);
    setCurrentStatus(record.status);

    try {
      const extracted = JSON.parse(
        record.extracted_data
      ) as Partial<ExtractedOrderData>;

      const data: ExtractedOrderData = {
        ...emptyData,
        ...extracted,
        size_breakdown: extracted.size_breakdown || "[]",
      };

      onImportChange(data, record.id, record.status);
    } catch {
      onImportChange(null, record.id, record.status);
      setError("Could not read the saved extracted data.");
    }
  };

  const analyzeMessage = async () => {
    if (!rawMessage.trim()) {
      setError("Paste the original customer message first.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const parsed = parseOrderMessage(rawMessage);

      const record = await invoke<OrderImportRecord>(
        "create_order_import",
        {
          rawMessage,
          extractedData: JSON.stringify(parsed.data),
        }
      );

      const data: ExtractedOrderData = {
        ...emptyData,
        ...parsed.data,
        size_breakdown: parsed.data.size_breakdown || "[]",
      };

      setCurrentImportId(record.id);
      setCurrentStatus("Pending");
      onImportChange(data, record.id, "Pending");

      await loadHistory();
      setSuccess("Message analyzed. Review the populated order fields below.");
    } catch (err) {
      const message = String(err);

      if (
        message.toLowerCase().includes("unique") ||
        message.toLowerCase().includes("constraint")
      ) {
        try {
          const records = await invoke<OrderImportRecord[]>(
            "list_order_imports"
          );
          setHistory(records);

          const existing = records.find(
            (item) => item.raw_message === rawMessage
          );

          if (existing) {
            selectImport(existing);
            setError(
              `This exact message was already imported. Existing status: ${existing.status}.`
            );
          } else {
            setError(message);
          }
        } catch {
          setError(message);
        }
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  const clearMessage = () => {
    setRawMessage("");
    setCurrentImportId("");
    setCurrentStatus("");
    setError("");
    setSuccess("");
    onImportChange(null, "", "");
  };

  const rejectImport = async () => {
    if (!currentImportId || currentStatus !== "Pending") {
      setError("Select a pending import before rejecting it.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      await invoke("reject_order_import", {
        id: currentImportId,
      });

      setCurrentStatus("Rejected");
      onImportChange(null, currentImportId, "Rejected");

      await loadHistory();
      setSuccess("Import rejected. No order was created.");
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="order-import-page">
      {showInput && (
      <>
      <div className="order-import-section-heading">
        <h3>Paste Customer Message</h3>
        {currentStatus && (
          <span className={`order-import-status ${currentStatus.toLowerCase()}`}>
            {currentStatus}
          </span>
        )}
      </div>

      <p className="order-import-review-note">
        Paste the original message from WhatsApp, Messenger, email, or another
        source. OrderFit will extract available details into the order form.
        Missing information will remain blank.
      </p>

      {error && (
        <div className="order-import-alert order-import-error">
          {error}
        </div>
      )}

      {success && (
        <div className="order-import-alert order-import-success">
          {success}
        </div>
      )}

      <div className="order-import-input-section">
        <label htmlFor="order-import-message">
          Original customer message
        </label>

        <textarea
          id="order-import-message"
          className="order-import-message"
          value={rawMessage}
          onChange={(event) => setRawMessage(event.target.value)}
          placeholder="Paste the complete original customer message here..."
          rows={7}
          disabled={loading || saving}
        />

        <div className="order-import-input-footer">
          <span>{rawMessage.length} characters</span>

          <div className="order-import-actions">
            <button
              type="button"
              className="button"
              onClick={clearMessage}
              disabled={!rawMessage || loading || saving}
            >
              Clear
            </button>

            <button
              type="button"
              className="button button-primary"
              onClick={analyzeMessage}
              disabled={!rawMessage.trim() || loading || saving}
            >
              {loading ? "Analyzing..." : "Analyze Message"}
            </button>
          </div>
        </div>
      </div>

      {currentImportId && (
        <div className="order-import-review-actions">
          {currentStatus === "Pending" && (
            <button
              type="button"
              className="button"
              onClick={rejectImport}
              disabled={saving || loading}
            >
              {saving ? "Processing..." : "Reject Import"}
            </button>
          )}

          {currentStatus === "Accepted" && (
            <p className="order-import-review-note">
              This message has already been accepted.
            </p>
          )}

          {currentStatus === "Rejected" && (
            <p className="order-import-review-note">
              This message was rejected. No order was created.
            </p>
          )}
        </div>
      )}

      </>
      )}

      {historyOpen && (
        <div
          className="modal-backdrop order-import-history-backdrop"
          onClick={() => onHistoryOpenChange(false)}
        >
          <div
            className="order-import-history-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Import History"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="order-import-history-header">
              <div>
                <h3>Import History</h3>
                <p>Review previously imported customer messages.</p>
              </div>

              <div className="order-import-history-header-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    void loadHistory().catch((err) => setError(String(err)));
                  }}
                  disabled={loading || saving}
                >
                  Refresh
                </button>

                <button
                  type="button"
                  className="button"
                  onClick={() => onHistoryOpenChange(false)}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="order-import-history-content">
              <div className="order-import-history-list">
                {history.length === 0 ? (
                  <p className="order-import-review-note">
                    No imported messages yet.
                  </p>
                ) : (
                  history.map((record) => (
                    <button
                      type="button"
                      className={`order-import-history-item ${
                        selectedHistoryRecord?.id === record.id ? "selected" : ""
                      }`}
                      key={record.id}
                      onClick={() => selectImport(record)}
                      disabled={loading || saving}
                    >
                      <span className="order-import-history-message">
                        {record.raw_message.slice(0, 110)}
                        {record.raw_message.length > 110 ? "..." : ""}
                      </span>

                      <span className={`order-import-status ${record.status.toLowerCase()}`}>
                        {record.status}
                      </span>

                      <small>{record.created_at}</small>
                    </button>
                  ))
                )}
              </div>

              <div className="order-import-history-details">
                {selectedHistoryRecord ? (
                  <>
                    <h4>Import Details</h4>

                    <div className="order-import-history-detail-meta">
                      <span>
                        Status: <strong>{selectedHistoryRecord.status}</strong>
                      </span>
                      <span>Created: {selectedHistoryRecord.created_at}</span>
                      <span>Updated: {selectedHistoryRecord.updated_at}</span>
                      {selectedHistoryRecord.order_id && (
                        <span>Order ID: {selectedHistoryRecord.order_id}</span>
                      )}
                    </div>

                    <h4>Original Customer Message</h4>
                    <pre className="order-import-history-original-message">
                      {selectedHistoryRecord.raw_message}
                    </pre>

                    <h4>Extracted Order Data</h4>
                    <pre className="order-import-history-extracted-data">
                      {(() => {
                        try {
                          return JSON.stringify(
                            JSON.parse(selectedHistoryRecord.extracted_data),
                            null,
                            2
                          );
                        } catch {
                          return "Unable to read extracted order data.";
                        }
                      })()}
                    </pre>
                  </>
                ) : (
                  <p className="order-import-review-note">
                    Select an import from the list to view its details.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
