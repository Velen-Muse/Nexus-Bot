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
