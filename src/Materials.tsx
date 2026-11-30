import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Search, Boxes, AlertTriangle,
  Package, RefreshCw, X,
} from "lucide-react";

type Material = {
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

export default function Materials() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
    const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);

  const loadMaterials = async () => {
    try {
      setLoading(true);
      setError("");
      const result = await invoke<Material[]>("list_materials");
      setMaterials(result);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const loadTransactions = async () => {
    try {
      const result = await invoke<InventoryTransaction[]>("list_inventory_transactions");
      setTransactions(result);
    } catch (err) {
      setError(String(err));
    }
  };
  useEffect(() => {
    void loadMaterials();
    void loadTransactions();
  }, []);

  const getStatus = (material: Material) => {
    if (material.current_stock <= 0) return "Out of Stock";
    if (material.current_stock <= material.minimum_stock) return "Low Stock";
    return "In Stock";
  };

  const filteredMaterials = useMemo(() => {
    return materials.filter((material) => {
      const search = query.toLowerCase();
      const matchesQuery =
        material.name.toLowerCase().includes(search) ||
        material.sku.toLowerCase().includes(search) ||
        material.category.toLowerCase().includes(search);

      const matchesFilter =
        filter === "All" || getStatus(material) === filter;

      return matchesQuery && matchesFilter;
    });
  }, [materials, query, filter]);

  const lowStockCount = materials.filter(
    (material) => getStatus(material) === "Low Stock"
  ).length;

  const outOfStockCount = materials.filter(
    (material) => getStatus(material) === "Out of Stock"
  ).length;

  return (
    <div className="materials-module">
      <div className="materials-header">
        <div>
          <h2>Inventory overview</h2>
          <p>Manage raw materials and monitor available stock levels.</p>
        </div>

        <div className="materials-header-actions">
          <button
            className="button button-secondary"
            onClick={() => void loadMaterials()}
            disabled={loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </div>

      <div className="materials-metrics">
        <div className="materials-metric">
          <div className="materials-metric-icon violet"><Boxes size={18} /></div>
          <span>Total materials</span>
          <strong>{materials.length}</strong>
          <small>Registered materials</small>
        </div>

        <div className="materials-metric">
          <div className="materials-metric-icon green"><Package size={18} /></div>
          <span>Available items</span>
          <strong>{materials.filter((m) => m.current_stock > 0).length}</strong>
          <small>Currently in stock</small>
        </div>

        <div className="materials-metric">
          <div className="materials-metric-icon orange"><AlertTriangle size={18} /></div>
          <span>Low stock</span>
          <strong>{lowStockCount}</strong>
          <small>Below minimum level</small>
        </div>

        <div className="materials-metric">
          <div className="materials-metric-icon red"><X size={18} /></div>
          <span>Out of stock</span>
          <strong>{outOfStockCount}</strong>
          <small>Require replenishment</small>
        </div>
      </div>

      {error && (
        <div className="materials-message error">
          <AlertTriangle size={15} />
          <span>{error}</span>
          <button onClick={() => setError("")}><X size={14} /></button>
        </div>
      )}

      <section className="panel materials-list-panel">
        <div className="materials-list-heading">
          <div>
            <h2>Material inventory</h2>
            <p>Current stock is calculated from inventory transactions.</p>
          </div>
          <span className="materials-record-count">
            {filteredMaterials.length} records
          </span>
        </div>

        <div className="materials-toolbar">
          <div className="materials-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by material, SKU or category..."
            />
          </div>

          <div className="filter-tabs">
            {["All", "In Stock", "Low Stock", "Out of Stock"].map((item) => (
              <button
                key={item}
                className={filter === item ? "selected" : ""}
                onClick={() => setFilter(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="materials-loading">
            <RefreshCw size={18} className="production-spinning" />
            Loading materials...
          </div>
        ) : (
          <div className="table-wrap materials-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>MATERIAL</th>
                  <th>SKU</th>
                  <th>CATEGORY</th>
                  <th>CURRENT STOCK</th>
                  <th>MIN. STOCK</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {filteredMaterials.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty-row">
                      {materials.length === 0
                        ? "No materials added yet. Add your first material to get started."
                        : "No materials match your search or selected filter."}
                    </td>
                  </tr>
                ) : (
                  filteredMaterials.map((material) => {
                    const status = getStatus(material);

                    return (
                      <tr key={material.id}>
                        <td>
                          <div className="materials-name-cell">
                            <span className="materials-row-icon"><Boxes size={15} /></span>
                            <strong>{material.name}</strong>
                          </div>
                        </td>
                        <td><span className="materials-sku">{material.sku}</span></td>
                        <td>{material.category}</td>
                        <td>
                          <strong className="materials-stock-value">
                            {material.current_stock.toLocaleString()}
                          </strong>
                          <span className="materials-unit"> {material.unit}</span>
                        </td>
                        <td>
                          {material.minimum_stock.toLocaleString()} {material.unit}
                        </td>
                        <td>
                          <span className={`materials-status ${status.toLowerCase().replace(" ", "-")}`}>
                            <i />
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel materials-list-panel">
        <div className="materials-list-heading">
          <div>
            <h2>Recent Stock Transactions</h2>
            <p>Track incoming and outgoing material stock.</p>
          </div>
          <span className="materials-record-count">
            {transactions.length} records
          </span>
        </div>

        <div className="table-wrap materials-table-wrap">
          <table>
            <thead>
              <tr>
                <th>DATE</th>
                <th>MATERIAL</th>
                <th>SKU</th>
                <th>TYPE</th>
                <th>QUANTITY</th>
                <th>REFERENCE</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="materials-empty">
                    No stock transactions recorded yet.
                  </td>
                </tr>
              ) : (
                transactions.map((transaction) => {
                  const material = materials.find(
                    (item) => item.id === transaction.material_id
                  );
                  const isStockIn = transaction.transaction_type === "Stock In";

                  return (
                    <tr key={transaction.id}>
                      <td>{transaction.transaction_date}</td>
                      <td>{transaction.material_name}</td>
                      <td>{transaction.sku}</td>
                      <td>
                        <span className={`materials-status ${isStockIn ? "in-stock" : "low-stock"}`}>
                          {transaction.transaction_type}
                        </span>
                      </td>
                      <td>
                        {isStockIn ? "+" : ""}
                        {transaction.quantity_change}
                        {material ? ` ${material.unit}` : ""}
                      </td>
                      <td>{transaction.reference || "ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â"}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

    </div>
  );
}
