# Tungsten Fitness — Gym Client Management Portal

A production-ready, private floor-management web application for gym managers, replacing pen-and-paper client registration forms. Built with Next.js App Router, TypeScript, and Tailwind CSS, backed by JSON storage in a separate **private GitHub repository** via the GitHub Contents API (`@octokit/rest`).

## Key Features

- **Floor-manager authentication**: Single-manager login (`MANAGER_USERNAME` + `MANAGER_PASSWORD` or `MANAGER_PASSWORD_HASH`), brute-force login rate limiting, signed HTTP-only `Secure` `SameSite=Strict` session cookies (no `Max-Age`/`Expires`), per-tab `sessionStorage` verification, automatic 15-minute inactivity sign-out enforced on the server, strict `no-store` headers, and logout.
- **Database-free GitHub JSON storage**: Reads and writes `data/clients.json` in a separate private GitHub repository using a fine-grained PAT (`GITHUB_TOKEN`) that never leaves the server. Uses file blob SHA optimistic concurrency with automatic refetch and retry on conflicts.
- **IST-accurate date & renewal engine**: Every date calculation (`joinDate`, `startDate`, `endDate`, `daysRemaining`, renewal extension) runs in `Asia/Kolkata` (`IST`). Active renewals extend from the day after the current end date; expired renewals start from today.
- **6 dedicated screens**:
  1. **Dashboard (`/`)**: Total, active, expiring in 60 days, and expired counts; recent registrations; quick `+ Add client` button; live client directory.
  2. **All clients (`/clients`)**: Search by name, `+91` phone, or member ID (`GM-001`); filter by status and plan; sort columns; pagination.
  3. **New registration (`/clients/new`)**: Sectioned glass form with Zod inline validation, live duplicate phone warning, auto-calculated editable end date, balance calculation, and consent checkbox.
  4. **Client profile (`/clients/[id]`)**: Full personal/membership/payment details, remaining days, renewal timeline, payment ledger, inline **Edit**, **Renew**, WhatsApp/Email reminders, and **Delete** with confirmation dialog.
  5. **Renew membership**: Live period preview extending active memberships or restarting expired ones, recording both renewal history and payment ledger.
  6. **Expiring soon (`/expiring`)**: Filter by `7`, `15`, `30`, `60` days or `Already expired`, sorted by urgency, with one-click WhatsApp, Email, Quick Renew, and **Export to Excel** (`.xlsx` via ExcelJS with spreadsheet formula-injection escaping).

---

## Folder Structure

```text
gym-management/
├── .env.example
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── vitest.config.mjs
├── sample-data/
│   └── clients.json              # Sample Indian gym client records to seed your data repo
├── scripts/
│   └── hash-password.mjs         # Generates MANAGER_PASSWORD_HASH and AUTH_SESSION_SECRET
├── src/
│   ├── proxy.ts                  # Route-level session enforcement (Next.js 16)
│   ├── app/
│   │   ├── globals.css           # Dark ambient backdrop + frosted glassmorphism tokens
│   │   ├── layout.tsx
│   │   ├── not-found.tsx
│   │   ├── login/page.tsx        # Floor manager sign-in screen
│   │   ├── (protected)/          # Server-verified authenticated shell + floating navbar
│   │   │   ├── layout.tsx
│   │   │   ├── loading.tsx
│   │   │   ├── page.tsx          # Dashboard
│   │   │   ├── clients/page.tsx  # All clients
│   │   │   ├── clients/new/page.tsx
│   │   │   ├── clients/[id]/page.tsx
│   │   │   └── expiring/page.tsx # Expiring soon + Already expired + Excel export
│   │   └── api/
│   │       ├── auth/             # login, logout, session
│   │       ├── clients/          # GET/POST clients, GET/PATCH/DELETE [id], renew, remind
│   │       └── export/           # GET sanitized .xlsx workbook
│   ├── components/
│   │   ├── layout/               # Navbar, ToastProvider
│   │   ├── ui/                   # ConfirmDialog, StatusBadge, GlassStates
│   │   ├── dashboard/            # DashboardView
│   │   ├── clients/              # ClientsTable, ClientForm, ClientProfileView, RenewFormCard
│   │   └── expiring/             # ExpiringView
│   └── lib/
│       ├── auth/                 # config, password (bcrypt), rate-limit, session, server-guard
│       ├── dates/                # ist.ts (Asia/Kolkata date & renewal math)
│       ├── domain/               # types, constants, phone, schemas, clients-service, reminders, excel
│       ├── email/                # mailer.ts (Nodemailer SMTP)
│       └── storage/              # github-repo.ts (Octokit single data-access module w/ SHA retry)
└── tests/
    ├── auth-and-reminders.test.ts
    ├── dates-ist.test.ts
    ├── excel-escape.test.ts
    └── renewal-and-domain.test.ts
```

---

## 1. Private GitHub Data Repo & Token Setup

Keep your client data in a **separate private GitHub repository** (e.g., `gym-desk-data`) rather than the application code repository.

### Step A: Create the private data repository
1. On GitHub, create a **new private repository** (for example, `gym-desk-data`).
2. Initialize it with a `README.md` or upload `sample-data/clients.json` as `data/clients.json` (if you want starting sample data; otherwise Gym Desk will automatically create `data/clients.json` on your first client registration).

### Step B: Create a fine-grained Personal Access Token (PAT)
1. Go to **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Click **Generate new token**.
3. Set **Token name** (e.g., `gym-desk-data-rw`) and choose an expiration.
4. Under **Repository access**, select **Only select repositories** and choose **only** your private data repository (`gym-desk-data`).
5. Under **Permissions → Repository permissions**, set:
   - **Contents**: **Read and write**
   - Leave all other permissions as **No access**.
6. Generate and copy the token (`github_pat_...`) for `GITHUB_TOKEN`.

---

## 2. Login Credentials Setup

Set a simple username and password in `.env.local`:

```env
MANAGER_USERNAME=admin
MANAGER_PASSWORD=admin123
```

*(Optional)* If you prefer storing a bcrypt hash instead of a plain password, run `npm run hash-password -- "YourPassword"` and set `MANAGER_PASSWORD_HASH='$2b$12$...'` instead of `MANAGER_PASSWORD`. Keep single quotes around `MANAGER_PASSWORD_HASH` in `.env.local` so `$` characters are not expanded; on Vercel UI, paste the raw hash without surrounding quotes.

### System Admin Panel (`/sys-admin-panel`) & Floor Manager Accounts
- Navigate directly to `/sys-admin-panel` (it is never linked anywhere inside the gym app).
- Configure `SYS_ADMIN_KEY` in `.env.local` / Vercel Environment Variables using a long random secret key (generated automatically by `npm run hash-password`). Never expose this key in frontend code (`NEXT_PUBLIC_*`).
- Admin authentication is rate-limited on the server and issues a short-lived (15-minute), signed `HttpOnly; SameSite=Strict; Secure` cookie (`sys_admin_session`).
- Floor manager credentials (`bcrypt`-hashed passwords) and audit logs (recording who was added, edited, enabled, disabled, password-reset, or deleted, and when) are stored in `data/floor-managers.json` inside your private GitHub data repo.
- Floor managers sign in on the normal `/login` page, must replace their temporary password on first login (`/change-password`), and have server-enforced access to view/add/edit clients, renew memberships, record payments, and send individual reminders—while deleting clients, Excel export, broadcasts, and login management remain restricted to the gym owner (`owner`) or System Admin Panel.

---

## 3. Email (SMTP) Setup for Reminders

Gym Desk uses **Nodemailer** on the server to send renewal reminder emails.

### Example with Gmail (App Password)
1. Enable **2-Step Verification** on the gym's Google account.
2. Go to **Google Account → Security → App passwords** and create an App Password for Mail.
3. Set in `.env.local`:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-gym-email@gmail.com
   SMTP_PASS=your-16-char-app-password
   SMTP_FROM="Tungsten Fitness <your-gym-email@gmail.com>"
   ```

*(You can also use Resend SMTP, Brevo, Zoho Mail, Postmark, or Amazon SES by adjusting `SMTP_HOST`, `SMTP_PORT`, and `SMTP_SECURE`.)*

---

## 4. Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in all values:
   ```bash
   cp .env.example .env.local
   ```
3. Run unit tests (date logic, renewals, formula injection escaping, session signing, rate limiting):
   ```bash
   npm test
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000) — you will be redirected to `/login`.

*(Optional)* To test with realistic dummy members immediately, upload `sample-data/clients.json` into your private data repo at path `data/clients.json`.

---

## 5. Deploying on Vercel

1. Push the application code repository to GitHub (or import via Vercel CLI).
2. In Vercel, click **Add New → Project** and select your code repository.
3. Under **Environment Variables**, add every key from `.env.example` (`MANAGER_USERNAME`, `MANAGER_PASSWORD_HASH` without outer single quotes, `AUTH_SESSION_SECRET`, `SYS_ADMIN_KEY`, `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_DATA_REPO`, `GITHUB_DATA_BRANCH`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `GYM_NAME`).
4. Deploy. All pages and API routes run dynamically on the server in UTC while calculating every client date and expiry in `Asia/Kolkata` (`IST`), and your `GITHUB_TOKEN` never reaches the browser.
