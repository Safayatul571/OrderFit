import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ShieldCheck, LockKeyhole, KeyRound } from "lucide-react";

function PasswordSecurity() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleChangePassword = async () => {
    setError("");
    setSuccess("");

    if (!currentPassword) {
      setError("Please enter your current password.");
      return;
    }

    if (newPassword.length < 8) {
      setError("New password must contain at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    if (currentPassword === newPassword) {
      setError("New password must be different from the current password.");
      return;
    }

    try {
      setSaving(true);

      await invoke("change_current_user_password", {
        currentPassword,
        newPassword,
      });

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(
        "Password changed successfully. Other active sessions have been signed out."
      );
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
          <div className="eyebrow">ACCOUNT SECURITY</div>
          <h1>Password & Security</h1>
          <p>Update your password and protect your OrderFit account.</p>
        </div>
      </div>

      <section className="panel profile-details-panel">
        <div className="profile-details-header">
          <div className="profile-detail-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h2>Change Password</h2>
            <span>Choose a strong password with at least 8 characters.</span>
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

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleChangePassword();
          }}
        >
          <div className="profile-details-list">
            <div className="profile-detail-item">
              <div className="profile-detail-icon">
                <LockKeyhole size={19} />
              </div>
              <div>
                <span>Current Password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder="Enter current password"
                  disabled={saving}
                  required
                />
              </div>
            </div>

            <div className="profile-detail-item">
              <div className="profile-detail-icon">
                <KeyRound size={19} />
              </div>
              <div>
                <span>New Password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="Enter new password (minimum 8 characters)"
                  minLength={8}
                  disabled={saving}
                  required
                />
              </div>
            </div>

            <div className="profile-detail-item">
              <div className="profile-detail-icon">
                <ShieldCheck size={19} />
              </div>
              <div>
                <span>Confirm New Password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter new password"
                  minLength={8}
                  disabled={saving}
                  required
                />
              </div>
            </div>
          </div>

          <div className="profile-edit-actions">
            <button
              type="submit"
              className="primary-button"
              disabled={saving}
            >
              <ShieldCheck size={16} />
              {saving ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default PasswordSecurity;
