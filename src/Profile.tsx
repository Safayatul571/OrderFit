
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  UserCircle,
  Mail,
  ShieldCheck,
  Pencil,
  Save,
  X,
} from "lucide-react";

type ProfileUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type ProfileProps = {
  user: ProfileUser;
  onUserUpdated: (user: ProfileUser) => void;
};

function Profile({ user, onUserUpdated }: ProfileProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState(user.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const initials = user.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  const handleCancel = () => {
    setName(user.name);
    setEmail(user.email);
    setRole(user.role);
    setError("");
    setSuccess("");
    setEditing(false);
  };

  const handleSave = async () => {
    if (name.trim().length < 2) {
      setError("Name must contain at least 2 characters.");
      return;
    }

    if (!email.trim().includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const updatedUser = await invoke<ProfileUser>(
        "update_current_user_profile",
        {
          name: name.trim(),
          email: email.trim(),
          role,
        }
      );

      onUserUpdated(updatedUser);
      setSuccess("Profile updated successfully.");
      setEditing(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="profile-module">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACCOUNT MANAGEMENT</div>
          <h1>My Profile</h1>
          <p>Manage your OrderFit account information.</p>
        </div>

        {!editing && (
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setSuccess("");
              setEditing(true);
            }}
          >
            <Pencil size={16} />
            Edit Profile
          </button>
        )}
      </div>

      <section className="panel profile-details-panel">
        <div className="profile-details-header">
          <div className="profile-details-avatar">{initials}</div>
          <div>
            <h2>{user.name}</h2>
            <span>{user.role}</span>
          </div>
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

        <div className="profile-details-list">
          <div className="profile-detail-item">
            <div className="profile-detail-icon">
              <UserCircle size={19} />
            </div>
            <div>
              <span>Full name</span>
              {editing ? (
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                />
              ) : (
                <strong>{user.name}</strong>
              )}
            </div>
          </div>

          <div className="profile-detail-item">
            <div className="profile-detail-icon">
              <Mail size={19} />
            </div>
            <div>
              <span>Email address</span>
              {editing ? (
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                />
              ) : (
                <strong>{user.email}</strong>
              )}
            </div>
          </div>

          <div className="profile-detail-item">
            <div className="profile-detail-icon">
              <ShieldCheck size={19} />
            </div>
            <div>
              <span>Account role</span>
              {editing && user.role === "Administrator" ? (
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  <option value="Administrator">Administrator</option>
                  <option value="User">User</option>
                </select>
              ) : (
                <strong>{user.role}</strong>
              )}
            </div>
          </div>
        </div>

        {editing && (
          <div className="profile-edit-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={handleCancel}
              disabled={saving}
            >
              <X size={16} />
              Cancel
            </button>

            <button
              type="button"
              className="primary-button"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              <Save size={16} />
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default Profile;
