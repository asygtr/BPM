## IT Ticket Platform

This project is being rebuilt as a Docker-based IT service management foundation.

Current stack:

- Next.js 16
- PostgreSQL
- Prisma
- Docker Compose

## Quick Start With Docker

Run this from the repository root:

```bash
docker compose up --build
```

Services:

- app: `http://localhost:2000`
- postgres: `localhost:5432`

For local network access, open the app from:

- `http://<server-ip>:2000`

The Docker setup runs the production server on `0.0.0.0`, and auth uses the incoming host instead of a
hardcoded LAN IP. This means the app can continue working even if the machine's LAN IP changes, as long as
clients use the current IP address.

The application container automatically runs:

1. `npm run db:generate`
2. `npm run db:push`
3. `npm run db:seed`
4. `npm run build`
5. `npm run start -- --hostname 0.0.0.0 --port 3000`

## Local Commands

Inside `iticket-app`:

```bash
npm install
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

## Environment Files

- `.env.local`: local host development
- `.env.docker`: Docker development

### Email Notifications

Ticket creation can send a simple notification email to the currently assigned user.

Set these variables in `.env.local` or `.env.docker`:

```env
SMTP_HOST="smtp.company.local"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="noreply@company.local"
SMTP_PASS="your-password"
MAIL_FROM="IT Ticket <noreply@company.local>"
```

If these values are empty, the app skips email sending and continues normally.

### Authentication

The current app uses the built-in NextAuth credentials flow.

Notes for Docker network access:

- Do not hardcode `NEXTAUTH_URL` to a specific LAN IP in `.env.docker`
- The container should infer the active host from the incoming request
- If another device on the network still cannot connect, check the host machine firewall for port `2000`

## Current Product Direction

- Docker-first development
- PostgreSQL-backed dashboard
- Prisma data model for departments, users, tickets, priorities and statuses
- bootstrap setup for required system definitions and the initial admin account

## Release Tracking

- Application version: `package.json`
- User-facing release label: generated from app version or `NEXT_PUBLIC_RELEASE_LABEL`
- Change history: [CHANGELOG.md](./CHANGELOG.md)

## Versioning Policy

This project must follow a release rule that is visible to every contributor.

- Until the product is considered stable, the application stays in `beta` and uses `0.x.y` versions.
- `PATCH` (`0.1.1`) is increased for bug fixes, text corrections, small UI updates, and low-risk maintenance work.
- `MINOR` (`0.2.0`) is increased for new features, meaningful workflow changes, new screens, and notable behavior changes.
- `MAJOR` (`1.0.0`) is used only when the product is considered stable, the main workflows are settled, and no frequent breaking behavior changes are expected.
- Every user-visible change should be added to `CHANGELOG.md` under `Unreleased` before release.
- When a release is made, `Unreleased` entries should be moved under the new version heading and `package.json` version must be updated in the same change.

## When To Bump The Version

Anyone reading this repository should assume the version must be increased when at least one of these happens:

- A user-facing feature is added, removed, or meaningfully changed
- A workflow, approval step, routing rule, or operational behavior changes
- A bug is fixed in a way users, operators, or admins will notice
- Security-sensitive behavior is updated
- UI text, layout, interaction, or accessibility changes in a release-worthy way

Do not leave important code changes under the same version for long periods. If the product changed in a way that matters to users or operations, increase the version and record it in `CHANGELOG.md`.

## Next Planned Features

- ticket creation flow
- asset and device inventory
- SLA automation
- reporting and executive dashboards
