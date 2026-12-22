# NexusBot

**A feature-rich, self-hostable community bot for Fluxer.**

NexusBot is a community management and moderation bot designed to provide server owners with tools for moderation, automation, engagement and community management.

The project is built with Node.js and `@fluxerjs/core`, with a modular architecture and persistent JSON-based storage.

It is intended to support both **official Fluxer** and **self-hosted Fluxer instances**.

---

## Features

NexusBot currently includes a range of community management features.

| Category | Features |
|---|---|
| Moderation | Warnings, moderation tools and moderation management |
| AutoMod | Automated moderation and configurable protections |
| Community | XP, levels, profiles and achievements |
| Economy | Virtual currency, balances and banking |
| Engagement | Polls, suggestions and reports |
| Reaction Roles | Configurable reaction-based role assignment |
| Temporary Voice | Temporary voice channel creation |
| Starboard | Community message highlighting |
| Configuration | Per-server settings and custom command prefixes |
| Storage | Persistent JSON data and migration support |

Features and configuration are managed independently for each server.

## Project Structure

```text
NexusBot/
├── bot.js
├── bot-v1-backup.js
├── package.json
├── pnpm-lock.yaml
├── .gitignore
│
├── data/
│   ├── nexus-data.json
│   └── nexus-v3.json
│
├── src/
│   ├── automod.js
│   ├── commands.js
│   ├── community.js
│   ├── moderation.js
│   ├── reactionRoles.js
│   ├── store.js
│   ├── tempVoice.js
│   └── v4.js
│
└── dashboard/
    ├── server.js
    ├── package.json
    ├── README.md
    ├── public/
    └── data/
```

The dashboard is a separate application and is deliberately isolated from the main bot process.

## Requirements

- Node.js
- pnpm
- A Fluxer bot application and bot token
- Access to a Fluxer instance
- Persistent storage for bot data

Both official and self-hosted Fluxer deployments are intended to be supported.

---

## Installation

Clone the repository:

```bash
git clone https://github.com/Velen-Muse/Nexus-Bot.git
cd Nexus-Bot
```

Install the bot dependencies:

```bash
pnpm install
```

Configure the required environment variables using the project's bot configuration.

Start NexusBot:

```bash
pnpm start
```

For development:

```bash
pnpm dev
```

**Important:** Running `pnpm start` starts the bot only. It does not start, import or require the web dashboard.

---

# Web Dashboard

NexusBot includes a separate web dashboard project intended to allow server owners to configure and manage their own NexusBot installations through a browser.

The dashboard is designed to support multiple users, with each user accessing the servers they are authorised to manage.

### Intended user experience

1. A user visits the public dashboard URL.
2. They select **Continue with Fluxer**.
3. They authorise their Fluxer account.
4. Their accessible servers are displayed.
5. They select a server and manage its NexusBot configuration.

Server access must be verified using the appropriate Fluxer permissions.

### Administrator deployment setup

The dashboard has a first-time configuration process.

The person deploying the dashboard is responsible for configuring:

- Fluxer OAuth Application ID.
- Fluxer OAuth Client Secret.
- Public dashboard HTTPS URL.
- Dashboard owner's official Fluxer User ID.
- One-time setup key.
- Session signing secret.
- Persistent dashboard storage.

These settings are configured once during initial deployment.

Ordinary dashboard users should never need access to these credentials.

### OAuth callback

The dashboard uses the following callback path:

```text
/auth/callback
```

The complete redirect URL must match the public dashboard URL registered in the Fluxer OAuth application.

### Separate dashboard process

The dashboard has its own dependencies and startup command:

```bash
cd dashboard
pnpm install
pnpm start
```

It uses port `8787` by default.

The dashboard should be deployed as a separate service from the bot.

**Current implementation status:** The dashboard currently provides its initial setup flow, Fluxer OAuth login foundation, account page and health endpoint. Server management, permission checks and bot configuration controls still need to be implemented.

---

# Hosting and Deployment

NexusBot is intended to be deployable through a container-based hosting environment.

The repository is being prepared for deployment with assistance from a hosting provider.

### Recommended deployment architecture

The bot and dashboard should operate as separate services.

```text
                 PUBLIC INTERNET
                       |
               Dashboard URL
                       |
                HTTPS / Proxy
                       |
              NEXUSBOT DASHBOARD
                  Port 8787
                       |
                Private API
                       |
                 NEXUSBOT
                   BOT
                       |
                FLUXER API
                       |
               Fluxer Instance
```

This separation is intentional.

The dashboard must not need to be running for the bot to operate, and restarting the dashboard should not require restarting the bot.

### Containerisation requirements

The person preparing the deployment should:

- Create a container configuration for the main bot.
- Create a separate container configuration for the dashboard.
- Keep the bot and dashboard independently startable and restartable.
- Configure environment variables through the hosting platform.
- Persist bot data across container restarts and updates.
- Persist dashboard configuration and secrets securely.
- Configure HTTPS and the public dashboard URL.
- Ensure the dashboard can communicate securely with the bot.
- Avoid exposing private bot APIs or credentials publicly.
- Provide appropriate logging and restart policies.

The dashboard must not directly modify bot JSON files while the bot is running. A private, authenticated API should be implemented for communication between the two services.

### Hosting flexibility

The project should not depend on one specific hosting provider.

The deployment should ideally remain portable across Docker-compatible hosting platforms, including FluxerHost if supported by its deployment environment.

---

# Data and Persistence

NexusBot currently uses JSON-based persistent storage.

Important data files include:

```text
data/
├── nexus-data.json
└── nexus-v3.json
```

The existing data should be preserved during deployment and upgrades.

**Do not overwrite, reset or delete existing bot data when containerising the project.**

The deployment should use persistent volumes rather than relying on container-local storage.

Dashboard secrets and configuration are stored separately under:

```text
dashboard/data/
```

This directory must remain private and must not be committed to GitHub.

---

# Development Status

NexusBot is actively being developed.

| Component | Status |
|---|---|
| Main bot | Existing implementation |
| Moderation | Implemented |
| AutoMod | Implemented |
| Community features | Implemented |
| Economy | Implemented |
| Reaction Roles | Implemented |
| Temporary Voice | Implemented |
| Starboard | Implemented |
| JSON persistence | Implemented |
| Dashboard foundation | In development |
| Fluxer OAuth login | Initial implementation |
| Dashboard server selection | Not implemented |
| Server permission checks | Not implemented |
| Dashboard-to-bot API | Not implemented |
| Full Docker deployment | Pending |

Features listed as in development or not implemented should not be treated as production-ready.

---

# Important Notes for Deployment Contributors

Before preparing a production deployment, please take note of the following:

1. Do not modify the existing bot startup process unnecessarily.
2. Keep the dashboard completely independent of `bot.js`.
3. Do not make dashboard dependencies mandatory for the bot.
4. Preserve existing JSON data and migration compatibility.
5. Do not expose OAuth secrets, bot tokens or private API credentials.
6. Implement authenticated communication between the dashboard and bot.
7. Ensure users can only manage servers for which they have sufficient permissions.
8. Make sure the bot and dashboard can be updated independently.
9. Keep the deployment portable rather than tying it to one hosting provider.

The intention is to make NexusBot straightforward to deploy, maintain and eventually expand.

---

# Technology

- **Runtime:** Node.js
- **Package Manager:** pnpm
- **Bot Framework:** `@fluxerjs/core`
- **Configuration:** Environment variables
- **Storage:** JSON
- **Dashboard:** Node.js / Express
- **Authentication:** Fluxer OAuth2
- **Deployment Target:** Docker-compatible hosting environments

---

# Repository

**GitHub:** https://github.com/Velen-Muse/Nexus-Bot

NexusBot is an ongoing project. Contributions, deployment assistance and suggestions are welcome.
