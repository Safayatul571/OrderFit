import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Users,
  ShieldCheck,
  RefreshCw,
  Save,
  UserCircle,
} from "lucide-react";

type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: string;
};

type UserManagementProps = {
  currentUserId: string;
};

const availableRoles = [
  "Factory Manager",
  "Production Manager",
];

function UserManagement({ currentUserId }: UserManagementProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [draftRoles, setDraftRoles] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const result = await invoke<ManagedUser[]>("list_managed_users");

      setUsers(result);
      setDraftRoles(
        Object.fromEntries(result.map((user) => [user.id, user.role]))
      );
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleRoleChange = (userId: string, role: string) => {
    setDraftRoles((previous) => ({
      ...previous,
      [userId]: role,
    }));
    setSuccess("");
    setError("");
  };

  const handleSaveRole = async (user: ManagedUser) => {
    const role = draftRoles[user.id];

    if (user.role === "Administrator" || !role || role === user.role) return;

    try {
      setSavingUserId(user.id);
      setError("");
      setSuccess("");

      const updatedUser = await invoke<ManagedUser>(
        "update_managed_user_role",
        {
          userId: user.id,
          role,
        }
      );

      setUsers((previous) =>
        previous.map((item) =>
          item.id === updatedUser.id ? updatedUser : item
        )
      );

      setDraftRoles((previous) => ({
        ...previous,
        [updatedUser.id]: updatedUser.role,
      }));

      setSuccess(`Role updated for ${updatedUser.name}.`);
    } catch (err) {
      setError(String(err));
    } finally {
      setSavingUserId("");
    }
  };

  const administratorCount = users.filter(
    (user) => user.role === "Administrator"
  ).length;

  return (
    <div className="user-management-module">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ADMINISTRATION</div>
          <h1>User Management</h1>
          <p>Manage registered accounts and assign system roles.</p>
        </div>

        <button
          type="button"
          className="button button-secondary"
          onClick={() => void loadUsers()}
          disabled={loading || Boolean(savingUserId)}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      <div className="um-summary-grid">
        <section className="um-summary-card">
          <div className="um-summary-icon">
            <Users size={20} />
          </div>
          <div>
            <span>Registered Accounts</span>
            <strong>{users.length}</strong>
          </div>
        </section>

        <section className="um-summary-card">
          <div className="um-summary-icon">
            <ShieldCheck size={20} />
          </div>
          <div>
            <span>Administrators</span>
            <strong>{administratorCount}</strong>
          </div>
        </section>
      </div>

      <section className="panel um-accounts-panel">
        <div className="um-panel-heading">
          <div>
            <h2>Registered Accounts</h2>
            <p>Review account information and manage assigned roles.</p>
          </div>
          <span className="um-account-count">
            {users.length} accounts
          </span>
        </div>

        {error && (
          <div className="profile-message profile-error">
            {error}
          </div>
        )}

        {success && (
          <div className="profile-message profile-success">
            {success}
          </div>
        )}

        {loading ? (
          <div className="um-state">
            <RefreshCw size={20} className="um-loading-icon" />
            <span>Loading registered accounts...</span>
          </div>
        ) : error && users.length === 0 ? (
          <div className="um-state">
            <span>Unable to load accounts. Check your access and try refreshing.</span>
          </div>
        ) : users.length === 0 ? (
          <div className="um-state">
            <UserCircle size={24} />
            <span>No registered accounts found.</span>
          </div>
        ) : (
          <div className="um-table-wrap">
            <table className="um-table">
              <thead>
                <tr>
                  <th>ACCOUNT</th>
                  <th>EMAIL ADDRESS</th>
                  <th>ASSIGNED ROLE</th>
                  <th>REGISTERED</th>
                  <th>ACTION</th>
                </tr>
              </thead>

              <tbody>
                {users.map((user) => {
                  const isCurrentUser = user.id === currentUserId;
                  const hasChanges = draftRoles[user.id] !== user.role;
                  const isSaving = savingUserId === user.id;

                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="um-account-cell">
                          <div className="um-account-avatar">
                            {user.name
                              .split(" ")
                              .filter(Boolean)
                              .slice(0, 2)
                              .map((part) => part[0]?.toUpperCase())
                              .join("")}
                          </div>
                          <div className="um-account-info">
                            <strong>{user.name}</strong>
                            {isCurrentUser && (
                              <span className="um-you-label">You</span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td>{user.email}</td>

                      <td>
                        <select
                          className="um-role-select"
                          value={draftRoles[user.id] ?? user.role}
                          disabled={user.role === "Administrator" || isCurrentUser || Boolean(savingUserId)}
                          onChange={(event) =>
                            handleRoleChange(user.id, event.target.value)
                          }
                          aria-label={`Role for ${user.name}`}
                        >
                          {user.role === "Administrator" && (
                            <option value="Administrator">Administrator</option>
                          )}
                          {availableRoles.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                        {isCurrentUser && (
                          <span className="um-self-note">Your account</span>
                        )}
                      </td>

                      <td>{user.created_at || "—"}</td>

                      <td>
                        <button
                          type="button"
                          className="button button-primary um-save-button"
                          disabled={!hasChanges || Boolean(savingUserId) || isCurrentUser || user.role === "Administrator"}
                          onClick={() => void handleSaveRole(user)}
                        >
                          <Save size={14} />
                          {isSaving ? "Saving..." : "Save"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="um-panel-footer">
          <ShieldCheck size={16} />
          <span>
            The Administrator account is fixed and cannot be changed.
            Other accounts can only be assigned Factory Manager or Production Manager.
          </span>
        </div>
      </section>
    </div>
  );
}

export default UserManagement;
