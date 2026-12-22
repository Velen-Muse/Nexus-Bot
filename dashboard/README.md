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
