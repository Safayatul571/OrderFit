import {
  UserCircle,
  Globe,
} from "lucide-react";

type AccountSettingsProps = {
  user: {
    name: string;
    email: string;
    role: string;
  };
};

function AccountSettings({ user }: AccountSettingsProps) {
  return (
    <div className="account-settings-module">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACCOUNT MANAGEMENT</div>
          <h1>Account Settings</h1>
          <p>Manage your account information and regional preferences.</p>
        </div>
      </div>

      <section className="panel">
        <div className="profile-detail-item">
          <div className="profile-detail-icon">
            <UserCircle size={19} />
          </div>
          <div>
            <strong>Account Information</strong>
            <span>{user.name}</span>
            <span>{user.email}</span>
            <span>{user.role}</span>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="profile-detail-item">
          <div className="profile-detail-icon">
            <Globe size={19} />
          </div>
          <div>
            <strong>Regional Settings</strong>
            <span>Language and date format preferences.</span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default AccountSettings;