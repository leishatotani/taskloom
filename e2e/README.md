# Browser tests (end to end)

These scripts drive a real Chrome like a person would: sign up, add people, create a project, upload a
document, extract, drag tasks, send to Jira, invite a colleague, and check what each role can and cannot do.

Needs the app running (`docker compose up --build`, then `docker compose exec backend python scripts/seed_demo.py`),
Google Chrome installed, and one small package:

    cd e2e && npm init -y && npm install puppeteer-core
    node full_flow.mjs        # 41 checks: landing, theme, sign-up, people, project, board, drag and drop, Jira, roles, platform
    node invite_flow.mjs      # 5 checks: invite link, joining, role, single use
    node deep_audit.mjs       # 41 checks: every error message, confirmations, editing, uploads, settings ripple effects,
                              #            role-restricted controls, expired login, switching company, suspension
    node screenshots.mjs <email> <password|-> <light|dark> <prefix> /app/projects   # saves pictures to ./shots

Last result on a fresh Docker + PostgreSQL install: 41/41, 41/41 and 5/5 passed (87 checks). The only console messages are the expected
HTTP errors from the audit's deliberate wrong-password / forbidden / not-found cases.
