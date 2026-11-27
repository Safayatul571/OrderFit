import {
  Sun,
  Moon,
} from "lucide-react";

type SettingsProps = {
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
};

function Settings({ theme, onThemeChange }: SettingsProps) {
  return (
    <div className="settings-module">
      <div className="page-heading">
        <div>
          <div className="eyebrow">WORKSPACE CONFIGURATION</div>
          <h1>Settings</h1>
          <p>Manage your application appearance preferences.</p>
        </div>
      </div>

      <section className="panel">
        <div className="profile-detail-item">
          <div className="profile-detail-icon">
            <Sun size={19} />
          </div>
          <div>
            <strong>Appearance</strong>
            <span>Choose your preferred application theme.</span>
          </div>
        </div>

        <div className="account-theme-setting">
          <div>
            <strong>Application Theme</strong>
            <span>Switch between Light and Dark mode.</span>
          </div>

          <div className="account-theme-options">
            <button
              type="button"
              className={theme === "light" ? "active" : ""}
              onClick={() => onThemeChange("light")}
            >
              <Sun size={16} />
              Light
            </button>

            <button
              type="button"
              className={theme === "dark" ? "active" : ""}
              onClick={() => onThemeChange("dark")}
            >
              <Moon size={16} />
              Dark
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default Settings;
