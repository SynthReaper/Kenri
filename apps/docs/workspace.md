# Cloud contributor workspace

Kenri uses **Supabase Postgres and Auth** for the contributor workspace. GitHub sign-in creates a member profile in Postgres. The public eligibility checker evaluates in the browser and has no connection to editorial account records.

| Role | Work |
| --- | --- |
| Member | Save programs privately, edit a display name, and opt in to contribute. New accounts start here. |
| Contributor | Manage a display name and private saved programs. Claim an imported source or create a draft (single form, bulk CSV/JSON, URL extractor, or browser-memory BYOK AI), attach interactive eligibility rules, and submit official evidence. |
| Moderator | Triage submitted listings, approve or request changes, and withdraw outdated listings. |
| Reviewer | Inspect submitted records, add an evidence note, request changes or approve another person's submission. |
| Admin | Assign moderator, reviewer, and contributor roles, publish independently approved listings, withdraw published listings and inspect review history. |
| Master admin | Manage administrator access, see the role-change audit, and perform all editorial admin actions. |

Choose **Save for later** in the directory or on a program page. After signing in, confirm the selected program under **Saved programs**. Postgres limits each saved list to its owner. Workspace requests use HTTPS. The server reads the saved program identifiers needed for account sync and the editorial material needed for review. Eligibility answers stay in the browser.

A publication transaction writes the public listing and its audit event together. The static website loads reviewed listings from an anonymous read-only endpoint (`workspace_live_programs`), so catalog publication does not require rebuilding the site. Entries published from the workspace link to official guidance, and interactive `rulepack_spec` rules authored in `/workspace` evaluate locally in `kenri.wasm` on `/programs/detail`. Repo-checked-in YAML rulepacks continue through the [rulepack review process](../../docs/rulepack-authoring.md).

If publication fails because another listing already uses the source, an independent reviewer can request changes on the approved proposal. The author can correct the draft and submit it for fresh review. The existing public listing remains available.

Deleting a Supabase Auth account removes the profile and saved programs. Proposal and audit records remain, with references to the deleted member cleared. Master admins can read role-change history.

## Connect production once

Use a **Free** Supabase project and the existing Kenri Vercel project. Supabase Free can pause inactive projects and its limits can change. [Supabase pricing](https://supabase.com/pricing)

1. [Configure GitHub sign-in in Supabase](https://supabase.com/docs/guides/auth/social-login/auth-github). Set the GitHub OAuth application's callback to the Supabase callback shown by the dashboard. Set the Supabase Site URL to the real Kenri domain and add its exact `https://<domain>/workspace/` redirect URL.
2. Add the following variables and secrets to the Kenri repository. Restrict the GitHub **production** environment to `main`.

| Name | Storage | Value |
| --- | --- | --- |
| `WORKSPACE_ENABLED` | Repository variable | `true`, after the provider is configured |
| `SUPABASE_URL` | Repository variable | `https://<project-ref>.supabase.co` |
| `KENRI_PRODUCTION_URL` | Repository variable | The public site’s HTTPS origin. Use the same origin as the Supabase Site URL. |
| `SUPABASE_PUBLISHABLE_KEY` | Production environment secret | The project's `sb_publishable_…` key. The deployment bundles this public client credential. |
| `SUPABASE_DB_URL` | Production environment secret | Copy the same project's **Session pooler** connection string from Supabase **Connect** and add `sslmode=verify-full`. This connection works on hosted runners with IPv4. |
| `VERCEL_ENABLED` | Repository variable | `true` to enable the production deploy workflow |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | GitHub secrets | Credentials and identifiers for the existing Kenri deployment |

Keep the GitHub OAuth client secret in Supabase. The site receives only the publishable key. No service-role credential is required in the browser.

The workflows verify the pooler's hostname and certificate with the public [Supabase Root 2021 CA](../../supabase/supabase-prod-ca-2021.crt). Refresh it from Supabase when the provider rotates the root. [Supabase SSL configuration](https://supabase.com/docs/guides/platform/ssl-enforcement)

3. Run **deploy-vercel** on `main` from GitHub Actions. It runs database policy tests against an isolated PostgreSQL service. Before building, it verifies that the migration URL targets the same Supabase project and that GitHub sign-in is enabled. It then builds the site, applies pending migrations, and deploys the export with a same-origin gateway for the workspace. The final step verifies the deployed workspace and public catalog and checks that signed-out requests to proposals and saved programs are denied.
4. Open `/workspace/` on the deployed site and sign in. Use the Supabase SQL editor to bootstrap the first master admin, after verifying the intended user in **Authentication → Users**. Replace the UUID with that authenticated user's ID.

```sql
update public.workspace_members
set role = 'master_admin'
where id = '00000000-0000-0000-0000-000000000000';
```

If zero rows change, sign in to the workspace first and confirm the project and user. Refresh the workspace after assigning the first role. Further role changes can be made in **Members and roles**. Existing admins retain editorial publishing access. A master admin must assign additional administrator access. Administrators cannot change their own role.

## Import and review in the cloud

**Stage official benefits** runs weekly on GitHub Actions when the workspace is enabled. It can also be run on demand. It fetches GOV.UK catalog metadata, deduplicates by canonical source, and stages guides in **Source import queue**. A repeated import updates changed metadata without creating duplicate claims. A failed source request leaves existing entries in place. The importer creates no public listings or GitHub issues and does not send mentions.

Verify the workflow with four test accounts:

1. A new member opens an official program from the homepage, uses **Save for later**, signs in, and confirms the save. They then select **Start contributing**, claim an import, save a draft, and submit source evidence.
2. A reviewer requests changes or approves the submitted revision. Confirm the author cannot approve their own work.
3. An admin publishes the approved listing. Check that it appears in a fresh signed-out directory session. Withdraw the test listing and check that it disappears.
4. Confirm signed-out users cannot list submissions, review notes or account profiles.
5. A master admin grants an administrator role and checks **Access audit**. Confirm an ordinary admin cannot grant that role. Save a program in one account, then verify it stays private when you sign in with another account.

## Recovery and scope

A Vercel rollback restores the prior UI. Published listings are database records, so an incorrect listing needs the **Withdraw listing** action to remove it from public reads. The audit trail and submission remain in Postgres. For a schema incident, roll forward with a correcting migration instead of replaying a destructive migration.

Repo-checked-in YAML rulepacks go through repository review, while `/workspace` supports global URL metadata extraction, bulk CSV/JSON import (up to 200 items per transaction), and browser-memory BYOK AI drafting alongside the optional GOV.UK staging feed. Planned source adapters, automated freshness monitoring, and authenticated hosted acceptance runs are tracked in [ROADMAP.md](../../ROADMAP.md) and [GitHub Issues](https://github.com/SynthReaper/Kenri/issues).
