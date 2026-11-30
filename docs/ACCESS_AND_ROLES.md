# Companies, roles and access: how it works

## The building blocks
- **Workspace** = one company. Everything a company owns (people, projects, documents, settings, Jira connection, activity log) belongs to its workspace. Every database query is filtered by workspace, so one company can never see another's data. A test checks this directly.
- **Login user** = someone who can sign in. They belong to one or more workspaces and have one **access role** in each.
- **Person** (on the People page) = someone work can be *assigned to*. A person may or may not have a login. If their work email matches a login, the two are connected, and that user sees "My tasks".
- **Project** = a group of requirements documents with its own **project team**: the specific people (and the share of their time) that tasks may go to.

## Access roles (inside a workspace)

| Can they… | Viewer | Member | Lead | Admin |
|---|:--:|:--:|:--:|:--:|
| See projects, boards, plans | ✔ | ✔ | ✔ | ✔ |
| See their own tasks and update their progress | – | ✔ (own tasks) | ✔ (any) | ✔ (any) |
| Create projects, add documents, extract tasks | – | – | ✔ | ✔ |
| Choose the project team, assign and move tasks, auto-assign | – | – | ✔ | ✔ |
| Send tasks to Jira | – | – | ✔ | ✔ |
| Add and edit people | – | – | ✔ | ✔ |
| Remove people, delete projects | – | – | – | ✔ |
| Settings: roles, Jira, AI model, work-day units | – | – | – | ✔ |
| Invite users, change or remove access, read the activity log | – | – | – | ✔ |

The rules live in one place (`backend/app/deps.py`, the `need("lead")` style checks on each endpoint) and are enforced on the server, so hiding a button in the screen is never the only protection. Tests: `backend/tests/test_auth_access.py`.

## Platform administrator (the vendor, not a customer)
A separate **super admin** account created from the `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` settings. They can list workspaces, create one for a customer, and suspend or reactivate it. They see **counts only** (users, people, projects, PRDs), never a customer's documents or tasks. A suspended company's people cannot use the app until it is reactivated.

## Safety rules built in
- Passwords are stored only as salted scrypt hashes. Login tokens are signed and expire after 7 days.
- The Jira access key is encrypted before it is saved (key derived from `APP_SECRET`) and is **never sent back** to the browser.
- A workspace must always keep at least one admin.
- Pressing "Send to Jira" again never duplicates tickets. Re-reading a document that already has tickets is blocked.
- Every important action (sign-up, invites, role changes, settings, extraction, assignments, Jira sync) is written to an activity log that admins can read.

## What is intentionally simple (and what a real product would add)
Email/password only (no company single sign-on), invitations are shared as links rather than emailed, no password-reset email, no rate limiting on sign-in attempts, tokens kept in the browser's storage. These are the first things to add before a public launch and are listed as future work.
