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
- seed data for a working operational overview

## Next Planned Features

- ticket creation flow
- asset and device inventory
- SLA automation
- reporting and executive dashboards
