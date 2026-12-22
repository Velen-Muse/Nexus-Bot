
#!/usr/bin/env bash
set -euo pipefail

ROOT="$PWD"

if [[ ! -f "$ROOT/bot.js" || ! -f "$ROOT/package.json" ]]; then
  echo "ERROR: Run this from the NexusBot project root."
  exit 1
fi

if [[ -d "$ROOT/dashboard" ]]; then
  echo "Dashboard directory already exists."
  read -r -p "Replace it? [y/N] " answer
  case "$answer" in
    y|Y|yes|YES) rm -rf "$ROOT/dashboard" ;;
    *) echo "Cancelled."; exit 0 ;;
  esac
fi

mkdir -p "$ROOT/dashboard/public" "$ROOT/dashboard/data"

cat > "$ROOT/dashboard/package.json" <<'EOF'
{
  "name": "nexusbot-dashboard",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js",
    "generate-key": "node server.js --generate-setup-key"
  },
  "dependencies": {
    "cookie-session": "^2.1.0",
    "express": "^5.1.0"
  }
}
EOF

cat > "$ROOT/dashboard/server.js" <<'EOF'
import express from "express";
import cookieSession from "cookie-session";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.DASHBOARD_PORT || 8787);
const HOST = process.env.DASHBOARD_HOST || "0.0.0.0";
const CONFIG_DIR = path.join(__dirname, "data");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

if (process.argv.includes("--generate-setup-key")) {
  console.log("\nNEXUSBOT DASHBOARD SETUP KEY\n");
  console.log(crypto.randomBytes(32).toString("base64url"));
  console.log("\nKeep this key private.\n");
  process.exit(0);
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch {
    return null;
  }
}

function writeConfig(config) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const temporary = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, CONFIG_FILE);
}

app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(express.json({ limit: "20kb" }));

const cookieKey = process.env.NEXUS_DASHBOARD_COOKIE_KEY;

if (!cookieKey && process.env.NODE_ENV === "production") {
  console.error("Missing NEXUS_DASHBOARD_COOKIE_KEY.");
  process.exit(1);
}

app.use(cookieSession({
  name: "nexus_dashboard",
  keys: [cookieKey || "local-development-only-change-this-key"],
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.DASHBOARD_COOKIE_SECURE !== "false",
  maxAge: 7 * 24 * 60 * 60 * 1000
}));

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function page(title, content) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · NexusBot</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<main class="shell">
<header>
<div class="brand">
<span class="brand-icon">N</span>
<span>NEXUS<span class="muted">BOT</span></span>
</div>
</header>
${content}
<footer>NexusBot Dashboard · Independent service</footer>
</main>
</body>
</html>`;
}

function setupPage(error = "") {
  return page("First-time setup", `
<section class="panel">
<p class="eyebrow">FIRST-TIME CONFIGURATION</p>
<h1>Set up your dashboard</h1>
<p class="muted">One-time configuration for the deploying administrator.</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
<form method="post" action="/setup">
<label>One-time setup key
<input name="setupKey" type="password" required autocomplete="off">
</label>
<label>Fluxer OAuth Application ID
<input name="clientId" required autocomplete="off">
</label>
<label>Fluxer OAuth Client Secret
<input name="clientSecret" type="password" required autocomplete="off">
</label>
<label>Dashboard public HTTPS URL
<input name="publicUrl" type="url" placeholder="https://panel.example.com" required>
</label>
<label>Owner's official Fluxer User ID
<input name="ownerId" required autocomplete="off">
</label>
<button type="submit">Save configuration</button>
</form>
<p class="hint">OAuth callback: <code>/auth/callback</code> on your dashboard domain.</p>
</section>`);
}

function loginPage(error = "") {
  return page("Login", `
<section class="panel">
<p class="eyebrow">NEXUSBOT CONTROL PANEL</p>
<h1>Welcome back.</h1>
<p class="muted">Sign in with your Fluxer account to continue.</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
<a class="button" href="/auth/login">Continue with Fluxer</a>
</section>`);
}

function dashboardPage(user) {
  const isOwner = user.id === readConfig()?.ownerId;

  return page("Dashboard", `
<section class="panel">
<p class="eyebrow">NEXUSBOT CONTROL PANEL</p>
<h1>Welcome, ${escapeHtml(user.global_name || user.username || "Fluxer user")}.</h1>
<p class="muted">You are signed in with Fluxer.</p>
<div class="account">
<div>
<span class="muted">Username</span>
<strong>${escapeHtml(user.username || "Unknown")}</strong>
</div>
<div>
<span class="muted">Fluxer User ID</span>
<strong>${escapeHtml(user.id)}</strong>
</div>
<div>
<span class="muted">Account access</span>
<strong>${isOwner ? "Dashboard owner" : "Signed-in user"}</strong>
</div>
</div>
<div class="notice">
<strong>Dashboard foundation installed</strong>
<p>Server selection, permission checks and bot configuration controls still need implementing.</p>
</div>
<a class="button secondary" href="/auth/logout">Sign out</a>
</section>`);
}

app.get("/style.css", (req, res) => {
  res.type("text/css").send(
    fs.readFileSync(path.join(__dirname, "public", "style.css"), "utf8")
  );
});

app.get("/", (req, res) => {
  const config = readConfig();

  if (!config) return res.send(setupPage());
  if (!req.session.user) return res.send(loginPage());

  return res.send(dashboardPage(req.session.user));
});

app.post("/setup", (req, res) => {
  if (readConfig()) return res.redirect("/");

  const expectedKey = process.env.NEXUS_DASHBOARD_SETUP_KEY || "";
  const suppliedKey = String(req.body.setupKey || "");
  const expectedBuffer = Buffer.from(expectedKey);
  const suppliedBuffer = Buffer.from(suppliedKey);

  if (!expectedKey) {
    return res.status(503).send(
      setupPage("The host administrator has not configured the setup key.")
    );
  }

  if (
    expectedBuffer.length !== suppliedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)
  ) {
    return res.status(403).send(setupPage("The setup key is incorrect."));
  }

  const clientId = String(req.body.clientId || "").trim();
  const clientSecret = String(req.body.clientSecret || "").trim();
  const ownerId = String(req.body.ownerId || "").trim();

  let publicUrl;

  try {
    publicUrl = new URL(String(req.body.publicUrl || "").trim());
  } catch {
    return res.status(400).send(setupPage("Enter a valid dashboard URL."));
  }

  if (
    publicUrl.protocol !== "https:" ||
    publicUrl.username ||
    publicUrl.password ||
    publicUrl.search ||
    publicUrl.hash
  ) {
    return res.status(400).send(
      setupPage("The dashboard URL must use HTTPS.")
    );
  }

  if (!clientId || !clientSecret || !ownerId) {
    return res.status(400).send(setupPage("All fields are required."));
  }

  writeConfig({
    clientId,
    clientSecret,
    ownerId,
    publicUrl: publicUrl.origin,
    createdAt: new Date().toISOString()
  });

  res.redirect("/");
});

app.get("/auth/login", (req, res) => {
  const config = readConfig();
  if (!config) return res.redirect("/");

  const state = crypto.randomBytes(24).toString("hex");
  req.session.oauthState = state;

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: `${config.publicUrl}/auth/callback`,
    response_type: "code",
    scope: "identify",
    state
  });

  res.redirect(
    `https://api.fluxer.app/v1/oauth2/authorize?${params}`
  );
});

app.get("/auth/callback", async (req, res) => {
  const config = readConfig();
  if (!config) return res.redirect("/");

  const { code, state, error } = req.query;

  if (error) {
    return res.status(400).send(
      loginPage("Fluxer authorization was cancelled or denied.")
    );
  }

  if (
    !code ||
    !state ||
    !req.session.oauthState ||
    state !== req.session.oauthState
  ) {
    return res.status(400).send(
      loginPage("Invalid OAuth state. Please try again.")
    );
  }

  delete req.session.oauthState;

  try {
    const tokenResponse = await fetch(
      "https://api.fluxer.app/v1/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: "authorization_code",
          code: String(code),
          redirect_uri: `${config.publicUrl}/auth/callback`
        })
      }
    );

    if (!tokenResponse.ok) throw new Error("Token exchange failed");

    const tokenData = await tokenResponse.json();

    const userResponse = await fetch(
      "https://api.fluxer.app/v1/oauth2/userinfo",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`
        }
      }
    );

    if (!userResponse.ok) throw new Error("User lookup failed");

    const user = await userResponse.json();

    if (!user.id) throw new Error("Missing Fluxer user ID");

    req.session.user = {
      id: String(user.id),
      username: user.username || "",
      global_name: user.global_name || ""
    };

    res.redirect("/");
  } catch (error) {
    console.error("Fluxer OAuth error:", error.message);

    res.status(502).send(
      loginPage("Fluxer sign-in failed. Check the OAuth configuration.")
    );
  }
});

app.get("/auth/logout", (req, res) => {
  req.session = null;
  res.redirect("/");
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    configured: Boolean(readConfig())
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: "Not signed in" });
  }

  const config = readConfig();

  res.json({
    user: req.session.user,
    isOwner: req.session.user.id === config?.ownerId
  });
});

app.use((req, res) => {
  res.status(404).send(
    page("Not found", "<section class='panel'><h1>Page not found</h1><a href='/'>Return home</a></section>")
  );
});

app.listen(PORT, HOST, () => {
  console.log(`NexusBot Dashboard listening on ${HOST}:${PORT}`);
  console.log(
    `Configuration: ${readConfig() ? "complete" : "awaiting first-time setup"}`
  );
});
EOF

cat > "$ROOT/dashboard/public/style.css" <<'EOF'
:root {
  color-scheme: dark;
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
  background: #0b1012;
  color: #e8f2ef;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: radial-gradient(ellipse at 50% 0%, #12312d 0, #0b1012 55%);
}
.shell { width: min(680px, calc(100% - 32px)); margin: 0 auto; padding: 36px 0; }
header { margin-bottom: 64px; }
.brand { display: flex; align-items: center; gap: 12px; font-weight: 800; letter-spacing: 3px; }
.brand-icon {
  display: grid; place-items: center; width: 36px; height: 36px;
  border-radius: 11px; background: #54d6b0; color: #092019; font-size: 20px;
}
.muted, .hint { color: #91a49e; }
.panel {
  padding: 36px; border: 1px solid #263b36; border-radius: 20px;
  background: #101a19; box-shadow: 0 24px 80px #0005;
}
.eyebrow { color: #54d6b0; font-size: 11px; font-weight: 800; letter-spacing: 2px; }
h1 { margin: 12px 0; font-size: clamp(28px, 6vw, 40px); letter-spacing: -1.5px; }
p { line-height: 1.65; }
form { display: grid; gap: 18px; margin-top: 28px; }
label { display: grid; gap: 8px; color: #c5d5cf; font-size: 13px; font-weight: 650; }
input {
  width: 100%; padding: 13px 14px; border: 1px solid #304740;
  border-radius: 10px; background: #0a1210; color: #fff; font: inherit;
}
input:focus { outline: 2px solid #54d6b0; border-color: transparent; }
button, .button {
  display: inline-flex; justify-content: center; align-items: center;
  padding: 14px 18px; border: 0; border-radius: 10px;
  background: #54d6b0; color: #082019; font-weight: 800;
  text-decoration: none; cursor: pointer; font-size: 14px;
}
button:hover, .button:hover { filter: brightness(1.08); }
.secondary { margin-top: 22px; background: #263a34; color: #e8f2ef; }
.hint { margin-top: 22px; font-size: 12px; }
code { color: #7be2c1; overflow-wrap: anywhere; }
.error { padding: 12px; border-radius: 9px; background: #512626; color: #ffd5d5; }
.account { display: grid; gap: 16px; margin: 28px 0; }
.account div { display: grid; gap: 5px; padding-bottom: 13px; border-bottom: 1px solid #263b36; }
.account strong { overflow-wrap: anywhere; }
.notice { padding: 17px; border: 1px solid #31584c; border-radius: 12px; background: #142b25; }
.notice p { margin-bottom: 0; color: #a9c4b9; font-size: 13px; }
footer { margin-top: 48px; color: #657a72; text-align: center; font-size: 12px; }
@media (max-width: 520px) {
  .panel { padding: 24px; }
  header { margin-bottom: 40px; }
}
EOF

cat > "$ROOT/dashboard/README.md" <<'EOF'
# NexusBot Dashboard

This is a separate web application. It is not imported by `bot.js` and is not
started by the root project's `pnpm start` command.

## Install and run

```bash
cd dashboard
pnpm install
pnpm run generate-key
```

Set the generated value as `NEXUS_DASHBOARD_SETUP_KEY` in the dashboard host's
environment. Set `NEXUS_DASHBOARD_COOKIE_KEY` to a separate long random secret.

Then start the dashboard:

```bash
pnpm start
```

The default listening address is `0.0.0.0:8787`. Set `DASHBOARD_PORT` to change
the port. The public deployment must provide HTTPS.

## First-time administrator setup

On first access, the deploying administrator enters:

- One-time setup key
- Fluxer OAuth Application ID
- Fluxer OAuth Client Secret
- Public HTTPS dashboard URL
- Official Fluxer User ID of the dashboard owner

The OAuth callback URL is:

`https://YOUR-DASHBOARD-HOST/auth/callback`

Register that exact callback URL in the Fluxer OAuth application.

Ordinary users do not need the setup key or OAuth credentials. They sign in
using Fluxer after the administrator has completed initial setup.

## Persistent data and secrets

`data/config.json` is created after setup and contains OAuth credentials and
dashboard configuration. Persist the `dashboard/data` directory using a host
volume. Do not commit it or include it in a public image.

Keep `NEXUS_DASHBOARD_SETUP_KEY` private. It is used only for initial setup.
Keep `NEXUS_DASHBOARD_COOKIE_KEY` private and stable between restarts.

Set `DASHBOARD_COOKIE_SECURE=false` only for local HTTP testing. Keep secure
cookies enabled behind HTTPS.

## Current implementation status

Implemented:
- Independent Express application and package
- First-visit administrator configuration page
- Setup-key protection
- Local persistent OAuth configuration
- Fluxer OAuth authorization-code login
- Signed session cookie
- Basic account page and health endpoint

Not yet implemented:
- Listing a user's Fluxer servers
- Checking server permissions
- Selecting and configuring servers
- Communication with the NexusBot process
- Dashboard actions for moderation, AutoMod, roles, tickets and other bot features

Those features require a defined private, authenticated API between this
dashboard and the bot. The dashboard must not directly edit bot data files
while the bot is running.
EOF

if ! grep -q '^dashboard/data/$' "$ROOT/.gitignore" 2>/dev/null; then
  cat >> "$ROOT/.gitignore" <<'EOF'

# NexusBot dashboard runtime secrets
dashboard/data/
dashboard/node_modules/
EOF
fi

echo
echo "Dashboard files created successfully."
echo "Bot source and existing bot data were not changed."
echo
echo "Next:"
echo "  cd dashboard"
echo "  pnpm install"
echo "  pnpm run generate-key"
echo
echo "The dashboard has NOT been started."
