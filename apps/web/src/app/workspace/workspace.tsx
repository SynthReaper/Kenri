"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent } from "react";
import { workspaceKey } from "../../lib/cloud-programs";
import { Icon } from "../ui-icon";
import { WorkspaceAccount } from "./workspace-account";

type Role = "user" | "contributor" | "reviewer" | "admin" | "master_admin";
type Status = "draft" | "submitted" | "changes_requested" | "approved" | "published" | "withdrawn";
type Action = "submit" | "approve" | "request_changes" | "publish" | "withdraw";
interface Member { id: string; display_name: string; role: Role }
interface Proposal {
  id: string;
  author_id: string;
  title: string;
  region: string;
  category: string;
  authority: string;
  description: string;
  source: string;
  evidence: string;
  status: Status;
  version: number;
}
interface Event { id: number; action: string; note: string; happened_at: string }
interface RoleEvent extends Event { actor_id: string; subject_id: string }
interface Candidate { source: string; title: string; category: string; refreshed_at: string }

const roles: Record<Role, { label: string; heading: string; description: string }> = {
  user: { label: "Member", heading: "My dashboard", description: "Manage your profile and keep a private shortlist of programs." },
  contributor: { label: "Contributor", heading: "My workspace", description: "Track your submissions and keep a private shortlist of programs." },
  reviewer: { label: "Reviewer", heading: "Review dashboard", description: "Check official sources and record a decision on submissions from other contributors." },
  admin: { label: "Admin", heading: "Admin dashboard", description: "Publish reviewed listings, withdraw outdated guidance and assign reviewers." },
  master_admin: { label: "Master admin", heading: "Master admin dashboard", description: "Manage administrator access and review the history of role changes." },
};
const statuses: Record<Status, string> = {
  draft: "Draft", submitted: "Awaiting review", changes_requested: "Changes requested",
  approved: "Approved", published: "Published", withdrawn: "Withdrawn",
};
const actionLabels: Record<Action, string> = {
  submit: "Submit for review", approve: "Approve evidence", request_changes: "Request changes",
  publish: "Publish to directory", withdraw: "Withdraw listing",
};
const roleOptions = Object.keys(roles) as Role[];
const queueStatuses = Object.keys(statuses) as Status[];
const queuePageSize = 20;
const isAdmin = (role: Role | undefined) => role === "admin" || role === "master_admin";
type TextField = Exclude<keyof Proposal, "id" | "author_id" | "status" | "version">;
let workspaceClient: SupabaseClient | undefined;
const fields: Array<{ key: TextField; label: string; min: number; max: number }> = [
  { key: "title", label: "Program title", min: 3, max: 150 },
  { key: "region", label: "Country or region", min: 2, max: 60 },
  { key: "category", label: "Type of support", min: 2, max: 60 },
  { key: "authority", label: "Issuing authority", min: 2, max: 100 },
  { key: "source", label: "Official HTTPS source", min: 10, max: 800 },
  { key: "description", label: "Public description", min: 15, max: 700 },
  { key: "evidence", label: "Review evidence and coverage limits", min: 15, max: 3000 },
];

export function Workspace() {
  const [client, setClient] = useState<SupabaseClient>();
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!workspaceKey) return;
    const instance = workspaceClient ??= createClient(window.location.origin + "/workspace-api", workspaceKey, {
      auth: { flowType: "pkce", storageKey: "kenri-workspace-auth" },
    });
    setClient(instance);
    setError(new URLSearchParams(location.search).get("error") ? "GitHub sign-in did not finish. Try again." : "");
    const { data: { subscription } } = instance.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  if (!workspaceKey) return <section className="panel"><h2>Workspace is unavailable</h2><p>This deployment has not connected a Supabase project.</p></section>;
  if (session === undefined || !client) return <p role="status">Checking your session…</p>;

  if (!session) {
    return (
      <section className="panel workspace-login">
        <h2>Sign in to contribute</h2>
        <p>Save programs with a free account. You can start contributing from your dashboard.</p>
        {error && <p role="alert">{error}</p>}
        <button className="primary" type="button" onClick={async () => {
          setError("");
          const { error: loginError } = await client.auth.signInWithOAuth({
            provider: "github",
            options: { redirectTo: window.location.origin + "/workspace/" },
          });
          if (loginError) setError(loginError.message);
        }}>Continue with GitHub <Icon name="arrow" /></button>
      </section>
    );
  }

  return <Dashboard key={session.user.id} client={client} />;
}

function Dashboard({ client }: { client: SupabaseClient }) {
  const [member, setMember] = useState<Member>();
  const [members, setMembers] = useState<Member[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [roleEvents, setRoleEvents] = useState<RoleEvent[]>([]);
  const [counts, setCounts] = useState<Partial<Record<Status, number>>>({});
  const [filter, setFilter] = useState<Status | "">("");
  const [page, setPage] = useState(0);
  const [inbox, setInbox] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const profile = await client.rpc("workspace_join");
      if (!active) return;
      if (profile.error) { setError(profile.error.message); return; }
      const current = profile.data as Member;
      setMember(current);
      if (current.role === "user") return;
      const query = client.from("workspace_proposals").select("*")
        .order("updated_at", { ascending: false }).order("id").range(page * queuePageSize, (page + 1) * queuePageSize - 1);
      const [list, totals] = await Promise.all([
        filter ? query.eq("status", filter) : query,
        client.rpc("workspace_queue_counts"),
      ]);
      if (!active) return;
      if (list.error) { setError(list.error.message); return; }
      setProposals(list.data as Proposal[]);
      if (totals.error) setError(totals.error.message);
      else setCounts(Object.fromEntries((totals.data as Array<{ status: Status; total: number }>).map(({ status, total }) => [status, total])));
      const staged = await client.from("workspace_imports").select("source,title,category,refreshed_at")
        .order("refreshed_at", { ascending: false }).order("title").limit(100);
      if (!active) return;
      if (staged.error) setError(staged.error.message);
      else setInbox(staged.data as Candidate[]);
      if (isAdmin(current.role)) {
        const people = await client.from("workspace_members").select("id,display_name,role").order("display_name").limit(100);
        if (!active) return;
        if (people.error) setError(people.error.message);
        else setMembers(people.data as Member[]);
      }
      if (current.role === "master_admin") {
        const audit = await client.from("workspace_events").select("id,action,actor_id,subject_id,note,happened_at")
          .eq("action", "role_change").order("id", { ascending: false }).limit(25);
        if (!active) return;
        if (audit.error) setError(audit.error.message);
        else setRoleEvents(audit.data as RoleEvent[]);
      }
    }
    void load();
    return () => { active = false; };
  }, [client, filter, page, refresh]);

  useEffect(() => {
    let active = true;
    if (!selected) return;
    void client.from("workspace_events").select("id,action,note,happened_at")
      .eq("proposal_id", selected).order("id", { ascending: false }).limit(50)
      .then(({ data, error: historyError }) => {
        if (!active) return;
        if (historyError) setError(historyError.message);
        else setEvents(data as Event[]);
      });
    return () => { active = false; };
  }, [client, selected, refresh]);

  const item = proposals.find((proposal) => proposal.id === selected);
  const view = member ? roles[member.role] : undefined;
  const showEditorial = member && member.role !== "user";
  const total = filter ? counts[filter] ?? 0 : Object.values(counts).reduce((sum, count) => sum + count, 0);
  const visibleStatuses = member?.role === "contributor" ? queueStatuses : queueStatuses.filter((status) => status !== "draft" || counts.draft);
  const actions: Action[] = [];
  const own = item && item.author_id === member?.id;
  const editable = own && (item.status === "draft" || item.status === "changes_requested");
  if (item && member) {
    if (editable) actions.push("submit");
    if (item.status === "submitted" && !own && member.role !== "contributor") actions.push("approve", "request_changes");
    if (item.status === "approved" && isAdmin(member.role)) actions.push("publish");
    if (item.status === "published" && isAdmin(member.role)) actions.push("withdraw");
  }

  function changeQueue(nextFilter: Status | "", nextPage = 0) {
    setSelected(undefined);
    setCreating(false);
    setEvents([]);
    setFilter(nextFilter);
    setPage(nextPage);
  }

  async function run(operation: () => PromiseLike<{ error: { message: string } | null }>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error: failure } = await operation();
      if (failure) throw new Error(failure.message);
      setMessage(success);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Request failed. Try again.");
    } finally {
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields.map(({ key }) => [`${key}_input`, String(data.get(key) ?? "")]));
    const previous = creating ? undefined : item;
    void run(async () => {
      const response = await client.rpc("workspace_save", {
        ...values, proposal: previous?.id ?? null, expected_version: previous?.version ?? null,
      });
      if (!response.error) {
        setFilter("");
        setPage(0);
        setEvents([]);
        setSelected((response.data as Proposal).id);
        setCreating(false);
      }
      return response;
    }, "Draft saved.");
  }

  return (
    <>
      <div className="panel workspace-toolbar">
        <div>{view && member ? <>
          <p className="eyebrow">{member.display_name} · {view.label}</p>
          <h2>{view.heading}</h2><p>{view.description}</p>
        </> : <p role="status">Loading workspace…</p>}</div>
        <div className="actions">
          <button className="secondary" type="button" onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Refresh</button>
          <button className="secondary" type="button" onClick={() => void run(() => client.auth.signOut({ scope: "local" }), "Signed out.")}>Sign out</button>
        </div>
      </div>
      {error && <p className="checker-message" role="alert">{error}</p>}
      {message && <p className="checker-message" role="status">{message}</p>}
      {showEditorial && (
        <nav className="workspace-nav" aria-label="Dashboard sections">
          <a href="#workspace-queue">{member.role === "contributor" ? "My submissions" : "Editorial queue"}</a>
          <a href="#workspace-imports">Source imports</a>
          {isAdmin(member.role) && <a href="#workspace-team">Members and roles</a>}
          {member.role === "master_admin" && <a href="#workspace-audit">Access audit</a>}
          <a href="#workspace-account">My account</a>
        </nav>
      )}
      {member?.role === "user" && (
        <section className="panel workspace-members">
          <h2>Help maintain the directory</h2>
          <p>Submit official sources and get feedback from an independent reviewer.</p>
          <button className="secondary" type="button" disabled={busy} onClick={() => void run(
            () => client.rpc("workspace_start_contributing"), "Contributor tools are ready.",
          )}>Start contributing</button>
        </section>
      )}
      {showEditorial && (
        <div className="workspace-grid">
          <section className="panel workspace-list" id="workspace-queue">
            <h2>{member.role === "contributor" ? "My submissions" : "Editorial queue"}</h2>
            <label>Filter by status<select value={filter} onChange={(event) => changeQueue(event.target.value as Status | "")}>
              <option value="">All statuses ({Object.values(counts).reduce((sum, count) => sum + count, 0)})</option>
              {visibleStatuses.map((status) => <option key={status} value={status}>{statuses[status]} ({counts[status] ?? 0})</option>)}
            </select></label>
            <button className="primary" type="button" onClick={() => { setSelected(undefined); setCreating(true); }}>New listing <Icon name="arrow" /></button>
            {proposals.length ? <ul>
              {proposals.map((proposal) => (
                <li key={proposal.id}><button type="button" aria-pressed={item?.id === proposal.id}
                  onClick={() => {
                    if (proposal.id !== selected) setEvents([]);
                    setCreating(false);
                    setSelected(proposal.id);
                  }}>
                  <span>{proposal.title}</span><small>{statuses[proposal.status]}</small>
                </button></li>
              ))}
            </ul> : <p>There are no submissions in this queue yet.</p>}
            {(page > 0 || total > queuePageSize) && <div className="actions workspace-pagination" aria-label="Queue pagination">
              <button className="secondary" type="button" disabled={page === 0} onClick={() => changeQueue(filter, page - 1)}>Previous</button>
              <button className="secondary" type="button" disabled={(page + 1) * queuePageSize >= total} onClick={() => changeQueue(filter, page + 1)}>Next</button>
            </div>}
          </section>

          <section className="panel workspace-entry">
            {creating || editable ? (
              <form key={creating ? "new" : `${item?.id}-${item?.version}`} onSubmit={save}>
                <h2>{creating ? "New listing" : "Edit listing"}</h2>
                <p>Use official public sources. Leave out personal records and eligibility answers.</p>
                {fields.map(({ key, label, min, max }) => (
                  <label key={key}>{label}
                    {key === "description" || key === "evidence" ?
                      <textarea name={key} required minLength={min} maxLength={max} rows={3} defaultValue={creating ? "" : item?.[key]} /> :
                      <input name={key} type={key === "source" ? "url" : "text"} required minLength={min} maxLength={max} defaultValue={creating ? "" : item?.[key]} />}
                  </label>
                ))}
                <button className="primary" disabled={busy} type="submit">Save draft</button>
              </form>
            ) : item ? (
              <>
                <span className="tag">{statuses[item.status]}</span>
                <h2>{item.title}</h2>
                <p>{item.region} · {item.category} · {item.authority}</p>
                <p>{item.description}</p>
                <a href={/^https:\/\//.test(item.source) ? item.source : undefined} rel="noreferrer">Read official source <Icon name="external" /></a>
                <h3>Review evidence</h3>
                <p className="workspace-evidence">{item.evidence}</p>
              </>
            ) : <p>Select a listing to see its source, review history and next actions.</p>}

            {!creating && item && actions.length > 0 && (
              <form key={`${item.id}-${item.version}-actions`} className="workspace-actions" onSubmit={(event) => {
                event.preventDefault();
                const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                const action = submitter?.value as Action | undefined;
                if (!action || !actions.includes(action)) return;
                const form = new FormData(event.currentTarget);
                void run(() => client.rpc("workspace_transition", {
                  proposal: item.id, expected_version: item.version, action_input: action, note_input: form.get("note") || "",
                }), "Listing updated.");
              }}>
                {!editable && <label>Decision notes<textarea name="note" maxLength={1000} rows={3} /></label>}
                {editable && <p>Only saved changes are submitted for review.</p>}
                <div className="actions">{actions.map((action) => (
                  <button key={action} value={action} type="submit" disabled={busy}
                    className={action === "request_changes" || action === "withdraw" ? "secondary" : "primary"}>{actionLabels[action]}</button>
                ))}</div>
              </form>
            )}
            {!creating && item && events.length > 0 && (
              <section className="workspace-actions">
                <h3>Review history</h3>
                <ul>{events.map((event) => <li key={event.id}><strong>{event.action.replaceAll("_", " ")}</strong>
                  <time dateTime={event.happened_at}> {new Date(event.happened_at).toLocaleDateString()}</time>
                  {event.note && <p>{event.note}</p>}</li>)}</ul>
              </section>
            )}
          </section>
        </div>
      )}
      {showEditorial && (
        <section className="panel workspace-members" id="workspace-imports">
          <h2>Source import queue</h2>
          <p>Claim a GOV.UK guide to create a private draft. Check the official source before submitting it.</p>
          {inbox.length ? <ul className="workspace-imports">
            {inbox.map((candidate) => <li key={candidate.source}>
              <span><a href={candidate.source} rel="noreferrer">{candidate.title}</a><small> · {candidate.category}</small></span>
              <button type="button" className="secondary" disabled={busy} onClick={() => void run(async () => {
                const response = await client.rpc("workspace_claim_import", { source_input: candidate.source });
                if (!response.error) {
                  setFilter("");
                  setPage(0);
                  setEvents([]);
                  setSelected((response.data as Proposal).id);
                  setCreating(false);
                }
                return response;
              }, "Source claimed as a draft.")}>Claim draft</button>
            </li>)}
          </ul> : <p>No unclaimed guides are available.</p>}
        </section>
      )}
      {member && isAdmin(member.role) && (
        <section className="panel workspace-members" id="workspace-team">
          <h2>Members and roles</h2>
          <p>Admins can manage member and reviewer roles. Master admins can also grant or remove administrator access.</p>
          {members.map((person) => (
            <form key={`${person.id}-${person.role}`} onSubmit={(event) => {
              event.preventDefault();
              const role = new FormData(event.currentTarget).get("role");
              void run(() => client.rpc("workspace_set_role", { member_id: person.id, next_role: role }), "Role updated.");
            }}>
              <p>{person.display_name}</p>
              {person.id === member.id || (member.role === "admin" && isAdmin(person.role)) ?
                <span className="tag">{roles[person.role].label}{person.id === member.id ? " · You" : ""}</span> : <>
                <label>Role<select name="role" defaultValue={person.role}>
                  {roleOptions.filter((role) => member.role === "master_admin" || !isAdmin(role)).map((role) =>
                    <option key={role} value={role}>{roles[role].label}</option>)}
                </select></label>
                <button className="secondary" type="submit" disabled={busy}>Update role</button>
              </>}
            </form>
          ))}
        </section>
      )}
      {member?.role === "master_admin" && (
        <section className="panel workspace-members" id="workspace-audit">
          <h2>Access audit</h2>
          <p>The latest role changes, including the member and administrator involved.</p>
          {roleEvents.length ? <ul className="workspace-imports">{roleEvents.map((event) => (
            <li key={event.id}>
              <div><strong>{members.find(({ id }) => id === event.subject_id)?.display_name ?? event.subject_id}</strong>
                <p>{event.note.replaceAll("master_admin", "master admin")} · Changed by {members.find(({ id }) => id === event.actor_id)?.display_name ?? event.actor_id}</p></div>
              <time dateTime={event.happened_at}>{new Date(event.happened_at).toLocaleDateString()}</time>
            </li>
          ))}</ul> : <p>No role changes have been recorded yet.</p>}
        </section>
      )}
      {member && <WorkspaceAccount client={client} displayName={member.display_name}
        onProfileSaved={(name) => setMember((current) => current && { ...current, display_name: name })} />}
    </>
  );
}
