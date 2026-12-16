# trading.log

**Journal. Reflect. Grow.**

A minimalist personal trading journal. Record your daily profit/loss (in Rupiah), write a short reflection, and see your month at a glance.

Built with Next.js (App Router), TypeScript, Tailwind CSS, Supabase (database + auth) and Lucide icons. Deploys to Vercel.

---

## What's inside

```text
trading-log/
├── app/
│   ├── layout.tsx            Root layout, font, theme (no flash on load)
│   ├── globals.css           Colors (light/dark), animations
│   ├── page.tsx              Welcome screen
│   ├── login/page.tsx        Sign in
│   ├── register/page.tsx     Create account
│   ├── pin/page.tsx          Set PIN / unlock / forgot PIN
│   └── dashboard/page.tsx    Calendar, summary, entry modal, celebration screens
├── components/ui.tsx         Logo, background scenery, shared login/register form
├── lib/supabase.ts           Supabase client + small auth helpers
├── supabase/schema.sql       Database tables, security rules and PIN functions
├── .env.example              Template for your Supabase keys
└── package.json
```

---

## STEP 1 — Install the tools you need

| Tool | What it's for | Download |
|---|---|---|
| **Node.js (LTS, version 20.9 or newer)** | Runs the project | https://nodejs.org/en/download |
| **VS Code** | Code editor | https://code.visualstudio.com/ |
| **Git** | Uploading code to GitHub | https://git-scm.com/downloads |
| **Supabase account** (free) | Database + login | https://supabase.com/dashboard/sign-up |
| **Vercel account** (free) | Hosting the website | https://vercel.com/signup |
| **GitHub account** (free) | Vercel deploys from GitHub | https://github.com/signup |

After installing Node.js, open a terminal and check it works:

```bash
node -v
npm -v
```

Both should print a version number (Node should be `v20.9` or higher).

---

## STEP 2 — Extract the project

1. Download `trading-log.zip`.
2. Right-click it → **Extract All…** (Windows) or double-click it (Mac).
3. Open **VS Code** → **File → Open Folder…** → choose the extracted `trading-log` folder.
4. Open a terminal inside VS Code: **Terminal → New Terminal**. It opens already inside the project folder.

---

## STEP 3 — Install dependencies

In the VS Code terminal:

```bash
npm install
```

This takes a minute and creates a `node_modules` folder. Warnings are normal; only red `ERR!` lines are problems (see Troubleshooting).

---

## STEP 4 — Create and set up your Supabase project

### 4.1 Create the project

1. Go to https://supabase.com/dashboard and click **New project**.
2. Pick a name (e.g. `trading-log`), set a database password (save it somewhere), choose a region close to you (e.g. **Southeast Asia (Singapore)**), and click **Create new project**.
3. Wait about a minute until the project is ready.

### 4.2 Find your Project URL and key

Click the **Connect** button at the top of the project dashboard, or go to **Project Settings** (gear icon, bottom-left):

- **Project URL** → under **Project Settings → Data API** (looks like `https://abcdefgh.supabase.co`).
- **Key** → under **Project Settings → API Keys**. Use the **Publishable key** (`sb_publishable_…`) *or* the legacy **anon public** key. Either works.

> ⚠️ Never use the **secret** / **service_role** key in this app. It is not needed anywhere.

### 4.3 Create the database tables

1. In the left sidebar open **SQL Editor**.
2. Click **New query**.
3. Open `supabase/schema.sql` from this project in VS Code, select everything (Ctrl/Cmd + A), copy, and paste it into the SQL Editor.
4. Click **Run** (or Ctrl/Cmd + Enter). You should see **"Success. No rows returned."**

### 4.4 Turn OFF email confirmation (important)

trading.log uses **username + password** only. Supabase Auth normally needs an email address, so the app quietly creates an internal address for each user (`yourname@users.tradinglog.invalid`). These addresses can't receive mail, so email confirmation **must be turned off**, or nobody can sign up.

1. Left sidebar → **Authentication**.
2. Open **Sign In / Providers** (on some dashboards this is **Providers → Email**).
3. Make sure **Allow new users to sign up** is **ON**.
4. Make sure the **Email** provider is **enabled**.
5. Turn **Confirm email** **OFF**.
6. Click **Save**.

You don't need to configure SMTP, email templates or redirect URLs. The app never sends emails.

---

## STEP 5 — Add your environment variables

1. In VS Code, duplicate `.env.example` and rename the copy to **`.env.local`**
   (or run `cp .env.example .env.local` on Mac/Linux, `copy .env.example .env.local` on Windows).
2. Fill in your values from Step 4.2:

```env
NEXT_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_xxxxxxxxxxxx
```

These are the **only** two variables the app needs. They are safe to expose in the browser because every table is protected by Row Level Security (users can only touch their own data). `.env.local` is git-ignored, so it won't be uploaded to GitHub.

---

## STEP 6 — Run it locally

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

Try it: **Get Started** → create a username and password → set a 4-digit PIN → click any date on the calendar → add your P&L.

Stop the server with **Ctrl + C** in the terminal. If you change `.env.local`, stop and start `npm run dev` again.

---

## STEP 7 — Deploy to Vercel

### 7.1 Put the code on GitHub

1. Go to https://github.com/new, name the repository `trading-log`, keep it **Private**, and click **Create repository**. Don't add a README.
2. In the VS Code terminal (inside the project), run, replacing `YOUR-USERNAME`:

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/trading-log.git
git push -u origin main
```

(The first time, Git may ask you to sign in to GitHub. Follow the browser prompt.)

### 7.2 Import into Vercel

1. Go to https://vercel.com/new.
2. Under **Import Git Repository**, connect GitHub if asked, then click **Import** next to `trading-log`.
3. Vercel detects **Next.js** automatically. Leave the build settings as they are.
4. Open **Environment Variables** and add both:
   - `NEXT_PUBLIC_SUPABASE_URL` → your Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` → your publishable/anon key
5. Click **Deploy** and wait 1–2 minutes.
6. Click **Visit** (or the domain shown, like `trading-log-xyz.vercel.app`). That's your production URL.

### 7.3 Redeploying after changes

Every push to GitHub deploys automatically:

```bash
git add .
git commit -m "Describe your change"
git push
```

If you change environment variables in Vercel (**Project → Settings → Environment Variables**), redeploy: **Deployments** → **⋯** on the latest deployment → **Redeploy**.

---

## STEP 8 — Troubleshooting

**`npm install` fails**
- Check `node -v` is 20.9 or newer. Install the current LTS from nodejs.org if not.
- Delete `node_modules` and `package-lock.json`, then run `npm install` again.
- On a company network, a proxy/firewall may block npm. Try another network.

**Welcome screen says "Supabase isn't configured yet"**
- `.env.local` is missing, misnamed (e.g. `.env.local.txt`), or not in the project root. Fix it, then restart `npm run dev`.

**"Failed to fetch" / can't connect to Supabase**
- Double-check the Project URL (must start with `https://` and end with `.supabase.co`, no trailing path).
- Make sure the key has no extra spaces or quotes.
- Free Supabase projects pause after a week of inactivity. Open the dashboard and click **Restore project**.

**Sign up says "Email confirmation is still on"** or **"email address is invalid"**
- Turn off **Confirm email** (Step 4.4) and try again with a *new* username.

**Sign up says "Couldn't create your account… schema.sql"**
- The SQL from Step 4.3 hasn't been run (or failed). Run the entire `schema.sql` again. It's safe to re-run.

**"That username is already taken"**
- Usernames are unique and not case-sensitive (`Alice` = `alice`). Pick another.

**PIN screen says "Couldn't load your profile"**
- The user was created before `schema.sql` was run. In Supabase → **Authentication → Users**, delete that user and register again.

**Locked out: "Too many attempts"**
- After 5 wrong PINs the PIN pad locks for 5 minutes, and from the 10th wrong try, 1 hour per try. Wait it out, or tap **Forgot PIN?** and enter your password to set a new PIN.

**Forgot your password**
- There's no email, so there's no "reset password" email. As the project owner, open Supabase → **SQL Editor** and run this, replacing the username and new password:

```sql
update auth.users
set encrypted_password = extensions.crypt('your-new-password', extensions.gen_salt('bf'))
where email = 'yourusername@users.tradinglog.invalid';
```

Then sign in with the new password. Your entries are kept. (Deleting the user under **Authentication → Users** also works, but it permanently deletes their journal.)

**`npm run build` fails locally**
- Read the first error in red. It names the file and line. Type errors usually mean something was edited by hand. Run `npm install` again in case a dependency is missing.

**Vercel build fails**
- Open the failed deployment → **Build Logs** and read the first error.
- Missing env variables: add both in **Settings → Environment Variables**, then **Redeploy**.
- Works locally but not on Vercel: make sure you pushed all files (`git status` should be clean) and that the Node.js version in **Settings → General** is 20.x or newer.

**Logged in but the calendar is always empty after a long break**
- The PIN unlock lasts up to 12 hours per session. The app sends you back to the PIN screen when it expires. If something looks off, use **Settings → Lock journal** and unlock again.

---

## How it works (short version)

**Username-only accounts.** Supabase Auth needs an email, so the app turns `alice` into `alice@users.tradinglog.invalid` behind the scenes. This address is never shown. Passwords are handled entirely by Supabase Auth (securely hashed by Supabase, never stored by the app). Username uniqueness is enforced twice: by Supabase Auth (one account per internal email) and by a `unique` constraint on `profiles.username`. A database trigger creates your profile when you sign up and rejects mismatched or invalid usernames.

**Your data is private.** Row Level Security means each user can only read and write their own rows. Amounts, dates and note length are validated in the database itself, not only in the browser. One entry per day per user is enforced by a unique constraint.

**The PIN.** The PIN is an extra lock on top of your login, not a replacement for it.
- It's stored only as a **bcrypt hash** (bcrypt generates a random salt and stores it *inside* the hash, so no separate salt column is needed). The hash column can't be read from the browser at all.
- Checking the PIN happens **in the database** (`verify_pin` function), not in the browser.
- Wrong attempts are counted on the server: 5 tries, then a 5-minute lock; from the 10th failure, 1 hour per failure.
- Unlocking is tied to your **current login session**. Until that session enters the correct PIN, the database refuses to return or change any journal entries, even if someone calls the API directly.
- You're asked for the PIN when you open the app in a new tab/window, after **Lock journal**, or after 12 hours. Reloading the page or navigating doesn't ask again.
- **Forgot PIN?** requires your password, and the server only allows a PIN reset within 10 minutes of a fresh password sign-in.

**PIN limitations (please read):**
- A 4-digit PIN has only 10,000 combinations. Attempt limits slow guessing, but the PIN mainly protects against a casual person picking up your unlocked device. It is not strong encryption.
- Anyone who knows your **password** can reset the PIN. Use a strong, unique password.
- Someone with full access to your Supabase project (the dashboard or service_role key) could read the PIN hash and brute-force 4 digits offline. Keep your Supabase account secure.
- Your journal data is protected by Supabase's normal security (encrypted in transit, access-controlled), but it is **not end-to-end encrypted**. The project owner can read it in the Supabase dashboard.
- A wrong-PIN lockout can be triggered by anyone who has your logged-in device. It's temporary and can be bypassed with your password via **Forgot PIN?**.

**Calculations** (for the selected month):
- **Net P&L** = sum of all entries.
- **Win rate** = days with profit ÷ days with a non-zero entry × 100.
- **Avg. per day** = net P&L ÷ days with a non-zero entry.
- Rp0 entries (no-trade days) are neither wins nor losses, and empty dates are never counted.
