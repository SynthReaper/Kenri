# Cloud contributor workspace

Kenri uses **Supabase Postgres and Auth** for the contributor workspace. GitHub sign-in creates a contributor profile in Postgres. The public eligibility checker still evaluates in the browser and has no connection to editorial account records.

| Role | Work |
| --- | --- |
| Member | Save programs privately, edit a display name, and opt in to contribute. New accounts start here. |
| Contributor | Manage a display name and private saved programs. Claim an imported source or create a draft, submit official evidence, and revise returned work. |
| Reviewer | Inspect submitted records, add an evidence note, request changes or approve another person's submission. |
| Admin | Assign reviewer and contributor roles, publish independently approved listings, withdraw published listings and inspect review history. |
| Master admin | Manage administrator access, see the role-change audit, and perform all editorial admin actions. |

Every member can use **My account** for their display name and saved programs. Postgres limits each saved list to its owner. Editorial submissions and review evidence remain separate from eligibility answers, which stay in the browser.

A publication transaction writes the public listing and its audit event together. The static website loads reviewed listings from an anonymous read-only endpoint, so catalog publication does not require rebuilding the site. Entries published from the workspace link to official guidance. Executable eligibility rules continue through the rulepack review and build process.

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
| `SUPABASE_PUBLISHABLE_KEY` | Production environment secret | The project's `sb_publishable_…` key. The deployment bundles this public client credential. |
| `SUPABASE_DB_URL` | Production environment secret | Copy the same project's **Session pooler** connection string from Supabase **Connect** and add `sslmode=verify-full`. This connection works on hosted runners with IPv4. |
| `VERCEL_ENABLED` | Repository variable | `true` to enable the production deploy workflow |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | GitHub secrets | Credentials and identifiers for the existing Kenri deployment |

Keep the GitHub OAuth client secret in Supabase. The site receives only the publishable key. No service-role credential is required in the browser.

The workflows verify the pooler's hostname and certificate with the public [Supabase Root 2021 CA](../../supabase/supabase-prod-ca-2021.crt). Refresh it from Supabase when the provider rotates the root. [Supabase SSL configuration](https://supabase.com/docs/guides/platform/ssl-enforcement)

3. Run **deploy-vercel** on `main` from GitHub Actions. It runs database policy tests against an isolated PostgreSQL service. Before building, it verifies that the migration URL targets the same Supabase project and that GitHub sign-in is enabled. It then builds the site, applies pending migrations, and deploys the export with a same-origin gateway for the workspace.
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

1. A new member saves a program, selects **Start contributing**, claims an import, saves a draft and submits source evidence.
2. A reviewer requests changes or approves the submitted revision. Confirm the author cannot approve their own work.
3. An admin publishes the approved listing. Check that it appears in a fresh signed-out directory session. Withdraw the test listing and check that it disappears.
4. Confirm signed-out users cannot list submissions, review notes or account profiles.
5. A master admin grants an administrator role and checks **Access audit**. Confirm an ordinary admin cannot grant that role. Save a program in one account, then verify it stays private when you sign in with another account.

## Recovery and scope

A Vercel rollback restores the prior UI. Published listings are database records, so an incorrect listing needs the **Withdraw listing** action to remove it from public reads. The audit trail and submission remain in Postgres. For a schema incident, roll forward with a correcting migration instead of replaying a destructive migration.

Executable eligibility rules go through repository review. The workspace currently imports one GOV.UK source feed and requires initial master admin assignment in the Supabase console. Additional source adapters, automatic policy-change detection, and authenticated hosted acceptance runs are tracked in [the Kenri roadmap issue](https://github.com/SynthReaper/Kenri/issues/113).
