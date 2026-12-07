import { useEffect, useMemo, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Search,
  SlidersHorizontal,
  Plus,
} from "lucide-react";

type Material = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  minimum_stock: number;
  current_stock: number;
};

type InventoryTransaction = {
  id: string;
  material_id: string;
  material_name: string;
  sku: string;
  transaction_type: string;
  quantity_change: number;
  transaction_date: string;
  reference: string;
  notes: string;
  created_at: string;
};

const getLocalDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const formatQuantity = (value: number) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function InventoryTransactions({
  onChanged,
}: {
  onChanged?: () => void;
}) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [materialId, setMaterialId] = useState("");
  const [transactionType, setTransactionType] = useState("Stock In");
  const [quantity, setQuantity] = useState("");
  const [transactionDate, setTransactionDate] = useState(getLocalDate());
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showTransactionForm, setShowTransactionForm] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = async () => {
    try {
      setLoading(true);
      setError("");
      const [materialResult, transactionResult] = await Promise.all([
        invoke<Material[]>("list_materials"),
        invoke<InventoryTransaction[]>("list_inventory_transactions"),
      ]);
      setMaterials(materialResult);
      setTransactions(transactionResult);
      setMaterialId((current) =>
        current && materialResult.some((item) => item.id === current)
          ? current
          : materialResult[0]?.id ?? ""
      );
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const selectedMaterial = materials.find((item) => item.id === materialId);

  const filteredTransactions = useMemo(() => {
    const term = search.trim().toLowerCase();
    return transactions.filter((item) => {
      const matchesType = typeFilter === "All" || item.transaction_type === typeFilter;
      const matchesSearch =
        !term ||
        item.material_name.toLowerCase().includes(term) ||
        item.sku.toLowerCase().includes(term) ||
        item.reference.toLowerCase().includes(term) ||
        item.transaction_date.toLowerCase().includes(term);
      return matchesType && matchesSearch;
    });
  }, [transactions, search, typeFilter]);

  const saveTransaction = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(quantity);

    if (!materialId) {
      setError("Please select a material.");
      return;
    }
    if (!Number.isFinite(amount) || amount === 0) {
      setError("Enter a valid non-zero quantity.");
      return;
    }
    if (transactionType !== "Adjustment" && amount < 0) {
      setError("For Stock In and Stock Out, enter a positive quantity.");
      return;
    }
    if (!transactionDate) {
      setError("Transaction date is required.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");
      await invoke("create_inventory_transaction", {
        materialId,
        transactionType,
        quantity: amount,
        transactionDate,
        reference: reference.trim(),
        notes: notes.trim(),
      });
      setSuccess(`${transactionType} transaction saved successfully.`);
      setQuantity("");
      setReference("");
      setNotes("");
      await loadData();
      onChanged?.();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="inventory-module">
      <div className="inventory-header">
        <div>
          <h2>Inventory Control Center</h2>
          <p>Monitor material availability and manage stock movements.</p>
        </div>
        <div className="heading-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "production-spinning" : ""} />
            Refresh data
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={() => setShowTransactionForm((current) => !current)}
            disabled={loading || materials.length === 0}
          >
            <Plus size={15} />
            Add
          </button>
        </div>
      </div>

      {error && (
        <div className="materials-message error">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="materials-message success">
          <CheckCircle2 size={16} />
          <span>{success}</span>
        </div>
      )}

      

      <section className="panel inventory-stock-overview">
        <div className="materials-list-heading">
          <div>
            <h2>Current Material Stock</h2>
            <p>Available quantity of every registered material.</p>
          </div>
          <span className="materials-record-count">
            {materials.length} materials
          </span>
        </div>

        {loading ? (
          <div className="materials-loading">Loading material balances...</div>
        ) : materials.length === 0 ? (
          <div className="inventory-empty-state">
            No materials registered yet.
          </div>
        ) : (
          <div className="inventory-stock-grid">
            {materials.map((material) => (
              <article className="inventory-stock-item" key={material.id}>
                <div className="inventory-stock-material">
                  <strong>{material.name}</strong>
                  <small>{material.sku}</small>
                </div>
                <div className="inventory-stock-quantity">
                  <strong>
                    {formatQuantity(material.current_stock)} <span>{material.unit}</span>
                  </strong>
                  <small>Available stock</small>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {showTransactionForm && (
      <section className="panel inventory-transaction-panel">
        <div className="materials-list-heading">
          <div>
            <h2>Stock movement</h2>
            <p>Record incoming, outgoing or adjusted material quantities.</p>
          </div>
          <span className="inventory-section-icon"><SlidersHorizontal size={17} /></span>
        </div>

        <form className="inventory-transaction-form" onSubmit={saveTransaction}>
          <label>
            Transaction type
            <select
              value={transactionType}
              onChange={(event) => setTransactionType(event.target.value)}
            >
              <option>Stock In</option>
              <option>Stock Out</option>
              <option>Adjustment</option>
            </select>
          </label>

          <label>
            Material
            <select
              value={materialId}
              onChange={(event) => setMaterialId(event.target.value)}
              required
              disabled={loading || materials.length === 0}
            >
              {materials.length === 0 ? (
                <option value="">No materials available</option>
              ) : (
                materials.map((material) => (
                  <option key={material.id} value={material.id}>
                    {material.name} ({material.sku})
                  </option>
                ))
              )}
            </select>
          </label>

          <label>
            {transactionType === "Adjustment" ? "Quantity change" : "Quantity"}
            <input
              type="number"
              min={transactionType === "Adjustment" ? undefined : "0.0001"}
              step="any"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder={transactionType === "Adjustment" ? "e.g. 10 or -5" : "Enter quantity"}
              required
            />
            {transactionType === "Adjustment" && (
              <small className="inventory-field-hint">
                Positive values increase stock; negative values decrease stock.
              </small>
            )}
          </label>

          <label>
            Transaction date
            <input
              type="date"
              value={transactionDate}
              onChange={(event) => setTransactionDate(event.target.value)}
              required
            />
          </label>

          <label>
            Reference
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Invoice / issue reference"
            />
          </label>

          <label>
            Notes
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Optional notes"
            />
          </label>

          {selectedMaterial && (
            <div className="inventory-current-stock">
              <div>
                <span>Current stock balance</span>
                <strong>
                  {formatQuantity(selectedMaterial.current_stock)} {selectedMaterial.unit}
                </strong>
              </div>
              <div>
                <span>Minimum stock level</span>
                <strong>
                  {formatQuantity(selectedMaterial.minimum_stock)} {selectedMaterial.unit}
                </strong>
              </div>
            </div>
          )}

          <button
            className="button button-primary inventory-submit"
            type="submit"
            disabled={saving || loading || materials.length === 0}
          >
            {transactionType === "Stock Out" ? (
              <ArrowUpFromLine size={16} />
            ) : (
              <ArrowDownToLine size={16} />
            )}
            {saving ? "Saving..." : `Record ${transactionType}`}
          </button>
        </form>
      </section>
      )}

      

      <section className="panel inventory-history-panel">
        <div className="materials-list-heading">
          <div>
            <h2>Transaction history</h2>
            <p>Review and search stock movements across all materials.</p>
          </div>
          <span className="materials-record-count">
            {filteredTransactions.length} of {transactions.length} records
          </span>
        </div>

        <div className="inventory-history-toolbar">
          <div className="inventory-search">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search material, SKU, reference or date..."
            />
          </div>
          <select
            className="inventory-type-filter"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Filter transaction type"
          >
            <option value="All">All transactions</option>
            <option value="Stock In">Stock In</option>
            <option value="Stock Out">Stock Out</option>
            <option value="Adjustment">Adjustment</option>
          </select>
        </div>

        {loading ? (
          <div className="materials-loading">
            <RefreshCw size={18} className="production-spinning" />
            Loading transactions...
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="materials-loading">
            {transactions.length === 0
              ? "No inventory transactions recorded yet."
              : "No transactions match your search or filter."}
          </div>
        ) : (
          <div className="table-wrap materials-table-wrap inventory-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>DATE</th>
                  <th>MATERIAL</th>
                  <th>TYPE</th>
                  <th>QUANTITY CHANGE</th>
                  <th>REFERENCE</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((transaction) => (
                  <tr key={transaction.id}>
                    <td>{transaction.transaction_date}</td>
                    <td>
                      <div className="materials-name-cell">
                        <strong>{transaction.material_name}</strong>
                      </div>
                      <span className="materials-sku">{transaction.sku}</span>
                    </td>
                    <td>
                      <span
                        className={`inventory-transaction-type ${
                          transaction.transaction_type === "Stock In"
                            ? "stock-in"
                            : transaction.transaction_type === "Stock Out"
                              ? "stock-out"
                              : "adjustment"
                        }`}
                      >
                        {transaction.transaction_type}
                      </span>
                    </td>
                    <td>
                      <strong
                        className={
                          transaction.quantity_change < 0
                            ? "inventory-quantity-negative"
                            : "inventory-quantity-positive"
                        }
                      >
                        {transaction.quantity_change > 0 ? "+" : ""}
                        {formatQuantity(transaction.quantity_change)}
                      </strong>
                    </td>
                    <td>{transaction.reference || "Ã¢â‚¬â€"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

    </div>
  );
}








