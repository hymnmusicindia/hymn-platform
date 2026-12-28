"use client";
import {OperationsPlaybook} from "../operations-playbook";
import {OperationsAttention} from "../operations-attention";
import { useSidebarVisibility } from "../use-sidebar-visibility";
import { SidebarHandle } from "../sidebar-handle";
import { LeadershipActivity } from "./leadership-activity";
import { TeamWorkbench } from "./workbench";
import { WorkStation } from "./work-station";
import {WorkspaceLoading} from "@/components/workspace-loading";
import dynamic from "next/dynamic";
import { workStationModule } from "@/lib/team/work-station-policy";
import { TeamCreatorApplications } from "./creator-applications";
import { TeamAssistance } from "./assistance";
import { TeamCoordinator } from "./coordinator";
import { TeamAvailability } from "./availability";
import { TeamLiveChat } from "./live-chat";
import { DailyGuide } from "./daily-guide";
import {TeamReferralLink} from "./referral-link";
import { WorkspacePanel } from "../workspace-panel";
import { TeamSectionNavigation } from "./section-navigation";
import { sectionItems, teamSectionFor } from "@/lib/navigation-sections";
import { TeamManagement } from "./management";
import { InternalWorkspaceSwitcher } from "../internal-workspace-switcher";
import { TeamPushControl } from "./push-control";
import { TeamAppLinks } from "./app-download-links";
import { TeamRichText } from "./rich-text";
const ModuleLoading = () => <WorkspaceLoading/>;
const OperationsPlanning = dynamic(() => import("./operations-planning").then(module => module.OperationsPlanning), { loading: ModuleLoading });
const TeamQueue = dynamic(() => import("./team-queue").then(module => module.TeamQueue), { loading: ModuleLoading });
const TeamContacts = dynamic(() => import("./contacts").then(module => module.TeamContacts), { loading: ModuleLoading });
const TeamEmailWorkspace = dynamic(() => import("./email-workspace").then(module => module.TeamEmailWorkspace), { loading: ModuleLoading });
const TeamCalendar = dynamic(() => import("./calendar").then(module => module.TeamCalendar), { loading: ModuleLoading });
const CrmPipeline = dynamic(() => import("./crm-pipeline").then(module => module.CrmPipeline), { loading: ModuleLoading });
const ResearchAcquisitionDashboard = dynamic(() => import("./research-acquisition-dashboard").then(module => module.ResearchAcquisitionDashboard), { loading: ModuleLoading });
const TeamConsultations = dynamic(() => import("./consultations").then(module => module.TeamConsultations), { loading: ModuleLoading });
const TeamGlobalSearch = dynamic(() => import("./global-search").then(module => module.TeamGlobalSearch), { loading: ModuleLoading });
import { useSearchParams } from "next/navigation";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell, BriefcaseBusiness, CalendarDays, CheckCheck, ClipboardList, FileBarChart, LayoutDashboard, Link2, Menu, Phone, MessageCircle, Plus, Search, ShieldCheck, Users, X } from "lucide-react";
import { categories, onboardingTemplates, permissions as permissionKeys, statuses, type Permission } from "@/lib/team/policy";
import styles from "./workspace.module.css";

type Member = { id: string; department: string; jobTitle: string; status: string; availability: string; user: { name: string; avatar?: string }; role: { name: string; owner: boolean } };
type Role = { id: string; name: string; owner: boolean; permissions: string[] };
type Task = { eventKey?: string; id: string; title: string; description: string; ownerId: string; owner: Member; project?: { title: string }; projectId?: string; status: string; priority: string; dueAt?: string; version: number; approvalRequired: boolean; evidence: string; blocker: string; recordType?: string; recordId?: number; dependencyIds: string[]; checklist: { text: string; done: boolean }[] };
type Project = { id: string; title: string; description: string; department: string; dueAt?: string; _count: { tasks: number } };
type Channel = { id: string; name: string; private: boolean };
type Message = { id: string; author: Member; body: string; createdAt: string };
type Notification = { id: string; title: string; href: string; readAt?: string; createdAt: string };
type Report = { id: string; weekStart: string; member: Member; metrics: Record<string, number>; summary: string; blockers: string; nextWeek: string };
type Overview = { active: number; overdue: number; blocked: number; reviews: number; completed: number; workload: { ownerId: string; _count: number }[] };
type Audit = { id: string; action: string; entityId: string; createdAt: string };
type Operations = { beats: { id: number; title: string; status: string; bpm: number; keySignature: string; mood: string; audioUploadId?: number; previewUploadId?: number; artworkUploadId?: number; sampleDeclaredAt?: string }[]; engineers: { id: number; professionalName: string; bio: string; genres: string[]; verificationState: string }[]; releases: { id: number; title: string; status: string }[]; orders: { id: number; projectTitle: string; status: string }[] };
type ActorProps = { id: string; name: string; workspaceId: string; workspaceName: string; jobTitle: string; owner: boolean; permissions: string[] };
type Modal = { type: "task" | "project" | "invite" | "channel" | "prospect" | "outreach" | "report" | "role"; recordType?: string; recordId?: number; title?: string; prospectId?: string };
const label = (s: string) => s.toLowerCase().replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
const dateLabel = (s?: string) => s ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(s)) : "No deadline";

export function TeamWorkspaceUI({ actor }: { actor: ActorProps }) {
  const [contactComposerKey, setContactComposerKey] = useState(0);
  const [contactId, setContactId] = useState<string | undefined>(undefined);
  const routeQuery = useSearchParams().toString();
  const allowed = useCallback((permission: Permission) => permission === "clients.view" || permission === "clients.manage" || actor.owner || actor.permissions.includes(permission), [actor]);
  const [module, setModule] = useState("my-day"); const [mobileOpen, setMobileOpen] = useState(false);
  const {collapsed,setCollapsed,desktop,toggle} = useSidebarVisibility({breakpoint:1001,onMobileToggle:()=>setMobileOpen(value=>!value)});
  const [tasks, setTasks] = useState<Task[]>([]); const [total, setTotal] = useState(0); const [offset, setOffset] = useState(0); const [members, setMembers] = useState<Member[]>([]); const [roles, setRoles] = useState<Role[]>([]); const [projects, setProjects] = useState<Project[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]); const [reports, setReports] = useState<Report[]>([]); const [audits, setAudits] = useState<Audit[]>([]);
  const [acquisitionRows, setAcquisitionRows] = useState<Record<string, any>[]>([]); const [commissionRows, setCommissionRows] = useState<Record<string, any>[]>([]); const [acquisitionDashboard, setAcquisitionDashboard] = useState<{leads:number; commissions:{status:string;amount:number;count:number}[]}>({leads:0,commissions:[]}); const [acquisitionSettings, setAcquisitionSettings] = useState<Record<string, any> | null>(null); const [acquisitionEvidence, setAcquisitionEvidence] = useState<Record<string, any>[]>([]);
  const [acquisitionPayouts, setAcquisitionPayouts] = useState<{payouts:Record<string, any>[]; minimumMinor:number; schedule:string; due:{employeeId:string;name:string;currency:string;amountMinor:number;commissionIds:string[];minimumMet:boolean}[]}>({payouts:[],minimumMinor:50000,schedule:"MONTHLY",due:[]});
  const [acquisitionEmailTemplates, setAcquisitionEmailTemplates] = useState<Record<string, any>[]>([]); const [acquisitionEmailEvents, setAcquisitionEmailEvents] = useState<Record<string, any>[]>([]);
  const [acquisitionAdminOpen, setAcquisitionAdminOpen] = useState(false);
  const [operations, setOperations] = useState<Operations>({ beats: [], engineers: [], releases: [], orders: [] }); const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState(""); const [view, setView] = useState("list"); const [filter, setFilter] = useState("all"); const [selected, setSelected] = useState<string | null>(null); const [comments, setComments] = useState<Message[]>([]);
  const [modal, setModal] = useState<Modal | null>(null); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [inviteLink, setInviteLink] = useState("");
  const dialog = useRef<HTMLDialogElement>(null); const taskDialog = useRef<HTMLDialogElement>(null);
  const acquisitionAdminOpenRef = useRef(false);
  useEffect(() => { acquisitionAdminOpenRef.current = acquisitionAdminOpen; }, [acquisitionAdminOpen]);
  const task = ["work-station", "customer-calls"].includes(module) ? undefined : tasks.find(t => t.id === selected);
  const api = useCallback(async <T,>(resource: string, body?: unknown, options?: { signal?: AbortSignal }): Promise<T> => {
    const separator = resource.includes("?") ? "&" : "?";
    const startedAt = performance.now();
    const response = await fetch(`/api/team/${resource}${separator}workspace=${actor.workspaceId}`, body === undefined ? { cache: "no-store", signal: options?.signal } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json();
    if (body === undefined) {
      const duration = performance.now() - startedAt;
      const resourceName = resource.split("?")[0];
      performance.measure(`team-os:${resourceName}`, { start: startedAt, duration });
      if (process.env.NODE_ENV !== "production") console.debug("TEAM_OS_READ", { resource: resourceName, durationMs: Math.round(duration), records: response.headers.get("X-Team-OS-Read-Count"), serverTiming: response.headers.get("Server-Timing") });
    }
    if (!response.ok) throw new Error(data.error || "Request failed."); return data as T;
  }, [actor.workspaceId]);
  const refresh = useCallback(async () => {
    try {
      if (["work-station", "customer-calls", "my-day"].includes(module)) { setError(""); return; }
      if (["leadership", "owner-operations"].includes(module)) { setError(""); return; }
      if (module === "referral") { setError(""); return; }
      if (["overview","availability"].includes(module)) {
        const [summary,inbox]=await Promise.all([api<Overview>("overview"),api<{items:Notification[]}>("notifications")]);setOverview(summary);setNotifications(inbox.items);setError("");return;
      }
      if (module === "chat") {
        if (allowed("chat.use")) setChannels((await api<{ items: Channel[] }>("channels")).items);
        setError("");
        return;
      }
      const urlFilters = new URLSearchParams(location.search);
      const failures: string[] = [];
      const load = async <T,>(key: string, request: Promise<T>, apply: (value: T) => void) => request.then(apply).catch(e => { console.error(`Team OS ${key} refresh failed`, e); failures.push(key); });
      const jobs: Promise<unknown>[] = [];
      if (["tasks", "work", "approvals"].includes(module)) jobs.push(load("tasks", api<{ items: Task[]; total: number }>(`tasks?offset=${offset}&q=${encodeURIComponent(urlFilters.get("q") || "")}&status=${urlFilters.get("status") || ""}&mine=${urlFilters.get("mine") || "0"}`), result => { setTasks(result.items); setTotal(result.total); }));
      if (module === "overview") jobs.push(load("overview", api<Overview>("overview"), setOverview));
      if (["overview", "inbox"].includes(module)) jobs.push(load("notifications", api<{items:Notification[]}>("notifications"), result => setNotifications(result.items)));
      if (module === "projects" || modal?.type === "task") jobs.push(load("projects", api<{items:Project[]}>("projects"), result => setProjects(result.items)));
      if (["directory", "settings"].includes(module) && allowed("team.members.view")) jobs.push(load("members", api<{items:Member[];roles:Role[]}>("members"), result => {setMembers(result.items);setRoles(result.roles);}));
      if (module === "chat" && allowed("chat.use")) jobs.push(load("channels", api<{items:Channel[]}>("channels"), result => setChannels(result.items)));
      if (["acquisition", "crm"].includes(module) && allowed("crm.prospects.view")) {
        jobs.push(load("leads", api<{items:Record<string,any>[]}>("acquisition-leads"), result => setAcquisitionRows(result.items)));
      }
      if (["acquisition", "crm"].includes(module) && acquisitionAdminOpenRef.current && allowed("crm.prospects.view")) {
        const [ledger,dashboard,templates,emailEvents] = await Promise.all([api<{items:Record<string,any>[]}>("acquisition-ledger"),api<typeof acquisitionDashboard>("acquisition-dashboard"),api<{items:Record<string,any>[]}>("acquisition-email-templates"),api<{items:Record<string,any>[]}>("acquisition-email-events")]);
        setCommissionRows(ledger.items);setAcquisitionDashboard(dashboard);setAcquisitionEmailTemplates(templates.items);setAcquisitionEmailEvents(emailEvents.items);
        if (actor.permissions.includes("acquisition.admin") || actor.owner) { const [settings,evidence,payouts]=await Promise.all([api<Record<string,any>|null>("acquisition-settings"),api<{items:Record<string,any>[]}>("acquisition-evidence"),api<typeof acquisitionPayouts>("acquisition-payouts")]);setAcquisitionSettings(settings);setAcquisitionEvidence(evidence.items);setAcquisitionPayouts(payouts); }
      }
      if (module === "reports") jobs.push(load("reports", api<{items:Report[]}>("reports"), result => setReports(result.items)));
      if (module === "audit" && allowed("audit.view")) jobs.push(load("audit", api<{items:Audit[]}>("audit"), result => setAudits(result.items)));
      if (module === "operations") jobs.push(load("operations", api<Operations>("operations"), setOperations));
      await Promise.all(jobs);
      setError(failures.length ? `Some ${failures.join(", ")} data could not refresh. Existing results are still available; retry when ready.` : "");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load workspace."); } finally { setLoading(false); }
  }, [api, allowed, module, offset, actor.owner, actor.permissions, modal]);
  useEffect(() => { const params = new URLSearchParams(location.search); setModule(workStationModule(params.get("module") || (params.has("task")?"work-station":"my-day"))); setSelected(params.get("task")); const stored = localStorage.getItem(`hymn-team-view:${actor.workspaceId}:${actor.id}`); if (stored&&["list","board"].includes(stored)) setView(stored); }, [actor.workspaceId,actor.id]);
  useEffect(() => { const params = new URLSearchParams(routeQuery); const nextModule = workStationModule(params.get("mine") === "1" ? "work" : params.get("module") || (params.has("task")?"work-station":"my-day")); setModule(nextModule); setSearch(params.get("q") || ""); setFilter(params.get("status") || "all"); setSelected(params.get("task")); setContactId(nextModule === "contacts" ? params.get("client") || undefined : undefined); }, [routeQuery]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    window.addEventListener("keydown", handler);
    return () => { window.removeEventListener("keydown", handler); };
  }, []);
  useEffect(() => { void refresh(); const timer = setInterval(() => { if (!document.hidden && ["overview", "inbox", "work", "tasks", "approvals", "acquisition", "crm"].includes(module)) void refresh(); }, ["acquisition", "crm"].includes(module) ? 60000 : 30000); return () => clearInterval(timer); }, [refresh, module]);
  useEffect(() => { if (["work-station", "customer-calls"].includes(module) || !selected || tasks.some(t => t.id === selected)) return; let live = true; api<Task>(`task?id=${selected}`).then(item => { if (live) setTasks(current => [...current.filter(t => t.id !== item.id), item]); }).catch(e => { if (live) { setSelected(null); setError(e instanceof Error ? e.message : "Task unavailable."); } }); return () => { live = false; }; }, [selected, tasks, api, module]);
  useEffect(() => { if (modal) dialog.current?.showModal(); else dialog.current?.close(); }, [modal]);
  useEffect(() => { if (!task) { taskDialog.current?.close(); return; } taskDialog.current?.showModal(); api<{ items: Message[] }>(`comments?id=${task.id}`).then(data => setComments(data.items)).catch(() => setComments([])); }, [task, api]);
  useEffect(()=>{if(modal?.type!=="task"||!["work-station","customer-calls"].includes(module))return;void api<{items:Project[]}>("projects").then(d=>setProjects(d.items)).catch(()=>{});if(allowed("team.members.view"))void api<{items:Member[];roles:Role[]}>("members").then(d=>{setMembers(d.items);setRoles(d.roles);}).catch(e=>setError(e.message));},[modal,module,api,allowed]);
  const dailySyncDay = useRef("");
  useEffect(() => {
    if (!allowed("crm.prospects.view") || !["work-station", "acquisition", "crm"].includes(module)) return;
    let active = true;
    const sync = async () => {
      const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
      const key = `${actor.workspaceId}:${day}`;
      if (dailySyncDay.current === key) return;
      dailySyncDay.current = key;
      try { await api("acquisition-daily-sync", {}); if (active && ["acquisition", "crm"].includes(module)) await refresh(); }
      catch (cause) { dailySyncDay.current = ""; if (active) setError(cause instanceof Error ? cause.message : "Daily assignments could not be refreshed."); }
    };
    void sync(); const timer = setInterval(() => void sync(), 60000);
    return () => { active = false; clearInterval(timer); };
  }, [api, allowed, actor.workspaceId, module, refresh]);
  const navigate = (destination: string) => {
    const next = workStationModule(destination);
    const params = new URLSearchParams({ workspace: actor.workspaceId, module: next });
    if (destination === "work") params.set("bucket", "assigned");
    setSelected(null); setModule(next); setMobileOpen(false);
    history.pushState(null, "", `/team?${params}`);
  };
  useEffect(() => { if (module !== "contacts") setContactComposerKey(0); }, [module]);
  const openContacts = (id?: string) => {
    setContactId(id);
    if (!id) setContactComposerKey(value => value + 1);
    setSelected(null); setModule("contacts"); setMobileOpen(false);
    const params = new URLSearchParams({ workspace: actor.workspaceId, module: "contacts" });
    if (id) params.set("client", id);
    history.pushState(null, "", `/team?${params}`);
  };
  const openContactRecord = (id: string, returnModule = module, returnId = selected || "", returnQuery = search) => {
    setContactId(id); setContactComposerKey(0); setSelected(null); setModule("contacts"); setMobileOpen(false);
    const params = new URLSearchParams({ workspace: actor.workspaceId, module: "contacts", client: id });
    if (returnModule && returnModule !== "contacts") {
      params.set("returnModule", returnModule);
      if (returnId) {
        params.set("returnId", returnId);
        params.set("returnParam", returnModule === "consultations" ? "consultation" : returnModule === "work" ? "task" : "prospect");
      }
      if (returnQuery) params.set("returnQuery", returnQuery);
    }
    history.pushState(null, "", `/team?${params}`);
  };
  const mutate = async (resource: string, body: unknown) => { setBusy(true); setError(""); try { const result = await api<Record<string, unknown>>(resource, body); await refresh(); window.dispatchEvent(new Event("hymn:station-refresh")); setNotice("Saved successfully."); return result; } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); return null; } finally { setBusy(false); } };
  const changeStatus = async (item: Task, status: string) => { await mutate("task-update", { id: item.id, version: item.version, status }); };
  const visibleTasks = tasks.filter(t => (module !== "work" || t.ownerId === actor.id) && (module !== "approvals" || t.status === "IN_REVIEW") && (filter === "all" || t.status === filter) && `${t.title} ${t.owner.user.name} ${t.description} ${t.project?.title || ""}`.toLowerCase().includes(search.toLowerCase()));
  const groups = [
    { title: "Workspace", items: [{ id: "my-day", title: "My day", icon: CheckCheck }, { id: "work-station", title: "Tasks & operations", icon: CheckCheck }, ...(allowed("crm.outreach.manage") ? [{ id: "customer-calls", title: "Calls", icon: Phone }] : []), { id: "contacts", title: "Customers", icon: Users }, { id: "team-queue", title: "Team queue", icon: Users }, ...(allowed("crm.prospects.view") ? [{ id: "consultations", title: "Consultations", icon: CalendarDays }] : []), ...(allowed("crm.prospects.view") ? [{ id: "acquisition", title: "Lead research", icon: Search }] : []), { id: "overview", title: "Work coordinator", icon: LayoutDashboard }, { id: "availability", title: "Weekly active hours", icon: CalendarDays }, { id: "inbox", title: "Inbox", icon: Bell }, { id: "projects", title: "Projects", icon: BriefcaseBusiness }, ...(allowed("chat.use") ? [{ id: "chat", title: "Team Chat", icon: MessageCircle }] : []), { id: "emails", title: "Team email", icon: MessageCircle },  ...(allowed("calendar.view") ? [{ id: "calendar", title: "Calendar", icon: CalendarDays }] : [])] },
    { title: "Management", items: [...(actor.owner ? [{ id: "owner-operations", title: "Operations centre", icon: ClipboardList }, { id: "leadership", title: "Leadership updates", icon: FileBarChart }] : []),...(allowed("operations.producers.approve") || allowed("operations.engineers.approve") ? [{ id: "creator-applications", title: "Creators", icon: ShieldCheck }] : []), ...(allowed("team.members.view") ? [{ id: "directory", title: "Team Directory", icon: Users }] : []), ...(allowed("tasks.approve") ? [{ id: "approvals", title: "Approvals", icon: ShieldCheck }] : []), ...(allowed("reports.team.view") ? [{ id: "reports", title: "Reports", icon: FileBarChart }] : []), ...(allowed("audit.view") ? [{ id: "audit", title: "Activity & Audit", icon: ClipboardList }] : []), ...(actor.owner ? [{ id: "settings", title: "Roles & Settings", icon: ShieldCheck }] : [])] },
  ];
  if (!actor.owner) groups[0].items.push({ id: "referral", title: "My referral link", icon: Link2 });

  const sections = sectionItems(groups.flatMap(group => group.items), item => teamSectionFor(item.id));
  const routeParams = new URLSearchParams(routeQuery);
  const initialBucket = routeParams.get("bucket") || (routeParams.get("module") === "work" || routeParams.get("mine") === "1" ? "assigned" : "today");
  const activeNavigationModule = module;
  const heading = groups.flatMap(g => g.items).find(i => i.id === (module === "crm" ? "acquisition" : module))?.title || "Overview";
  const contactRoute = new URLSearchParams(routeQuery);
  const returnModule = contactRoute.get("returnModule") || "contacts";
  const returnParam = contactRoute.get("returnParam");
  const returnId = contactRoute.get("returnId");
  const returnParams = new URLSearchParams({ workspace: actor.workspaceId, module: returnModule });
  if (returnParam && returnId) returnParams.set(returnParam, returnId);
  if (contactRoute.get("returnQuery")) returnParams.set("q", contactRoute.get("returnQuery")!);
  if (["work-station","customer-calls"].includes(returnModule) && contactRoute.get("returnBucket")) returnParams.set("bucket", contactRoute.get("returnBucket")!);
  const returnHref = `/team?${returnParams}`;
  const returnLabel = ({ "work-station": "Tasks & operations", work: "My Work", acquisition: "Lead research", consultations: "Consultations", "customer-calls": "Calls", contacts: "Contacts", search: "Search" } as Record<string, string>)[returnModule] || "your queue";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!modal) return; const form = new FormData(event.currentTarget); const s = (key: string) => String(form.get(key) || ""); const dueAt = s("dueAt") ? new Date(`${s("dueAt")}+05:30`).toISOString() : null;
    let resource = ""; let body: unknown;
    if (modal.type === "task") { resource = "tasks"; body = { title: s("title"), description: s("description"), ownerId: s("ownerId"), projectId: s("projectId") || null, priority: s("priority"), dueAt, approvalRequired: form.has("approvalRequired"), ...(modal.recordType ? { recordType: modal.recordType, recordId: modal.recordId } : {}), checklist: s("checklist").split("\n").map(t => t.trim()).filter(Boolean).map(text => ({ text, done: false })), dependencyIds: form.getAll("dependencyIds") }; }
    if (modal.type === "project") { resource = "projects"; body = { title: s("title"), description: s("description"), department: s("department"), memberIds: form.getAll("memberIds"), dueAt }; }
    if (modal.type === "invite") { resource = "invites"; body = { email: s("email"), roleId: s("roleId"), department: s("department"), jobTitle: s("jobTitle") }; }
    if (modal.type === "channel") { resource = "channels"; body = { name: s("title"), memberIds: form.getAll("memberIds"), private: !form.has("public") }; }
    if (modal.type === "prospect") { resource = "prospects"; body = { name: s("title"), contactName: s("contactName"), phone: s("phone"), country: s("country"), city: s("city"), leadCategory: s("leadCategory"), notes: s("notes"), discoveredAt: s("discoveredAt") ? new Date(`${s("discoveredAt")}+05:30`).toISOString() : undefined, followUpAt: s("followUpAt") ? new Date(`${s("followUpAt")}+05:30`).toISOString() : null, contactEligibility: s("contactEligibility"), email: s("email") || null, contactUrl: s("contactUrl") || null, instagramUrl: s("instagramUrl") || null, youtubeUrl: s("youtubeUrl") || null, websiteUrl: s("websiteUrl") || null, sourceUrl: s("sourceUrl"), evidence: s("evidence"), buyingSignal: s("buyingSignal"), ownerId: actor.id, categories: form.getAll("categories"), verified: form.has("verified"), score: { intent: Number(s("intent")), relevance: Number(s("relevance")), recency: Number(s("recency")), contactability: Number(s("contactability")), fit: Number(s("fit")) } }; }
    if (modal.type === "outreach") { resource = "outreach"; body = { prospectId: modal.prospectId, kind: s("kind"), body: s("description"), evidence: s("evidence"), occurredAt: new Date().toISOString() }; }
    if (modal.type === "report") { resource = "reports"; body = { summary: s("description"), blockers: s("blockers"), nextWeek: s("nextWeek") }; }
    if (modal.type === "role") { resource = "roles"; body = { name: s("title"), permissions: form.getAll("permissions") }; }
    const result = await mutate(resource, body); if (result) { if (modal.type === "invite") { setInviteLink(`${location.origin}/team/join#token=${result.token}`); if (form.has("sendEmail")) { try { const delivery = await api<{ message?: string; status: string }>("invitation-email", { id: result.id, token: result.token }); setNotice(delivery.message || `Invitation email: ${delivery.status}. Provider acceptance does not guarantee inbox delivery.`); } catch(e) { setError(e instanceof Error ? e.message : "Email failed. Share the invitation link instead."); } } } setModal(null); }
  }
  const memberOptions = members.filter(m => m.status === "ACTIVE");
  const field = (name: string, title: string, type = "text", required = true) => <label>{title}<input name={name} type={type} required={required} maxLength={type === "text" ? 1000 : undefined} /></label>;
  const notes = (name: string, title: string, required = false) => <label>{title}<textarea name={name} required={required} maxLength={10000} rows={3} /></label>;
  const people = (name: string, multiple = false) => <label>{multiple ? "Members (Ctrl/Cmd to select multiple)" : "Responsible owner"}<select name={name} multiple={multiple} defaultValue={multiple ? [actor.id] : actor.owner ? memberOptions.find(m => !m.role.owner)?.id : actor.id} required>{memberOptions.filter(m => (multiple || !m.role.owner) && (multiple || allowed("tasks.assign") || m.id === actor.id)).map(m => <option key={m.id} value={m.id}>{m.user.name}</option>)}{!members.length && !actor.owner ? <option value={actor.id}>{actor.name}</option> : null}</select></label>;
  function taskCard(t: Task) { return <button type="button" key={t.id} className={styles.taskCard} onClick={() => setSelected(t.id)} draggable={allowed("tasks.update")} onDragStart={e => e.dataTransfer.setData("text/plain", t.id)}><span className={styles.eyebrow}>{t.priority} · {t.approvalRequired ? "Review required" : "Standard"}</span><strong>{t.title}</strong><span>{t.project?.title || "Standalone task"}</span><footer><span>{t.owner.user.name}</span><time className={t.dueAt && new Date(t.dueAt) < new Date() && t.status !== "COMPLETED" ? styles.overdue : ""}>{dateLabel(t.dueAt)}</time></footer></button>; }
  const taskToolbar = <div className={styles.toolbar}><div className={styles.segmented}>{["list", "board"].map(v => <button key={v} aria-pressed={view === v} onClick={() => { setView(v); localStorage.setItem(`hymn-team-view:${actor.workspaceId}:${actor.id}`, v); }}>{label(v)}</button>)}</div><select aria-label="Filter task status" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select><span>{total} accessible tasks · page {offset / 50 + 1}</span><button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button><button disabled={offset + 50 >= total} onClick={() => setOffset(offset + 50)}>Next</button></div>;

  return <div data-sidebar-shell data-sidebar-kind="team" data-sidebar-hidden={collapsed} data-sidebar-desktop={desktop} data-dashboard-surface="team" className={`${styles.workspace} `}>
    <SidebarHandle collapsed={collapsed} onToggle={toggle} controls="team-side-menu"/>
    {mobileOpen ? <button className={styles.navigationBackdrop} aria-label="Close workspace navigation" onClick={() => setMobileOpen(false)}/> : null}
    <aside id="team-side-menu" data-sidebar-rail data-dashboard-sidebar className={`${styles.sidebar} ${mobileOpen ? styles.mobileOpen : ""}`}><button className={styles.railClose} aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={18} /></button><InternalWorkspaceSwitcher current={actor.workspaceId} name={actor.workspaceName} /><nav aria-label="Team workspace"><TeamSectionNavigation sections={sections} active={activeNavigationModule === "crm" ? "acquisition" : activeNavigationModule} unread={notifications.filter(item => !item.readAt).length} onSelect={navigate}/></nav><Link href={`/team/performance?workspace=${actor.workspaceId}`} className={styles.return}><FileBarChart size={16}/><span>My performance</span></Link><Link href="/" className={styles.return}><ArrowUpRight size={16} /><span>Back to HYMN</span></Link></aside>
    <main data-sidebar-main data-dashboard-main className={styles.main}><header className={styles.topbar}><button className={styles.mobileMenu} aria-label="Open workspace navigation" onClick={() => setMobileOpen(!mobileOpen)}><Menu size={20} /></button><div><span className={styles.eyebrow}>{actor.workspaceName}</span><p>{heading}</p></div><OperationsPlaybook kind="team" module={module} links={groups.flatMap(group=>group.items).map(item=>({key:item.id,label:item.title,href:`/team?workspace=${actor.workspaceId}&module=${item.id}`}))}/><TeamGlobalSearch key={actor.id} workspaceId={actor.workspaceId} api={api} commands={groups.flatMap(group => group.items).map(item => ({ id: item.id, kind: "command", title: item.title, detail: "Open workspace", href: `/team?workspace=${actor.workspaceId}&module=${item.id}` }))} onCreateTask={allowed("tasks.create") ? () => setModal({ type: "task" }) : undefined}/><TeamAppLinks compact /><TeamPushControl />{allowed("support.reply") || allowed("crm.outreach.manage") ? <Link href={`/team?workspace=${actor.workspaceId}&module=work-station&bucket=tickets`} className={styles.primary}>Customer tickets</Link> : null}{allowed("tasks.create") ? <button className={styles.primary} onClick={() => setModal({ type: "task" })}><Plus size={16} /><span>Create task</span></button> : null}</header>
      <div data-dashboard-content className={styles.content}>{error ? <div role="alert" className={styles.error}>{error}<button onClick={refresh}>Retry</button></div> : null}{notice ? <div role="status" className={styles.notice}>{notice}<button aria-label="Dismiss confirmation" onClick={() => setNotice("")}><X size={14} /></button></div> : null}
      {inviteLink ? <section className={styles.panel} data-ui="panel"><h2>Invitation ready</h2><p>Share this single-use link privately. It expires after 72 hours. Check delivery status above if email was requested.</p><input aria-label="Invitation link" readOnly value={inviteLink} onFocus={e => e.target.select()} /><button onClick={() => setInviteLink("")}>Dismiss</button></section> : null}
      {!["work-station","my-day"].includes(module)&&<div className={styles.pageHeading}><div><p className={styles.eyebrow}>{actor.owner ? "Founder workspace" : actor.jobTitle}</p><h1>{module === "overview" ? `Good to see you, ${actor.name.split(" ")[0]}.` : heading}</h1><p>{module === "overview" ? "See what needs attention. Keep the next action clear." : "Connected to your authorised HYMN workspace records."}</p></div>{module === "directory" && allowed("team.members.invite") ? <button className={styles.primary} onClick={() => setModal({ type: "invite" })}><Plus size={16} />Invite member</button> : null}{module === "projects" && allowed("projects.create") ? <button onClick={() => setModal({ type: "project" })}>New project</button> : null}{module === "crm" && allowed("crm.prospects.create") ? <button onClick={() => openContacts()}>Add prospect</button> : null}{module === "reports" && allowed("reports.team.view") ? <button onClick={() => setModal({ type: "report" })}>Submit this week’s report</button> : null}</div>}
      {loading ? <WorkspaceLoading label="Loading workspace records"/> : null}
      {["work", "acquisition", "crm"].includes(module) && allowed("crm.prospects.view") ? <DailyGuide api={api} revision={tasks} name={actor.name} navigate={navigate} onAdd={() => openContacts()} onTask={async id => { try { const current = await api<Task>(`task?id=${encodeURIComponent(id)}`); setTasks(rows => [...rows.filter(row => row.id !== id), current]); navigate("work"); history.replaceState(null, "", `/team?workspace=${encodeURIComponent(actor.workspaceId)}&module=work&task=${encodeURIComponent(id)}`); setSelected(id); } catch (cause) { setError(cause instanceof Error ? cause.message : "Task unavailable."); } }}/> : null}
      {module === "my-day" ? <OperationsAttention kind="team" workspace={actor.workspaceId}/> : null}
      {module === "overview" && actor.owner ? <section className={styles.panel}><header><div><h2>Team updates</h2><p>Review call reports, new contacts and work updates from every teammate.</p></div><button onClick={() => navigate("leadership")}>Open leadership updates <ArrowUpRight size={15}/></button></header></section> : null}
      {module === "owner-operations" ? actor.owner ? <OperationsPlanning api={api} workspaceId={actor.workspaceId}/> : <p role="alert">Operations planning is available to workspace owners only.</p> : null}
      {module === "leadership" ? actor.owner ? <LeadershipActivity api={api}/> : <p role="alert">Leadership updates are available to workspace owners only.</p> : null}
      {module === "overview" && allowed("tasks.create") ? <TeamCoordinator api={api} actor={actor} onNavigate={navigate} onTask={async id => { try { const current = await api<Task>(`task?id=${encodeURIComponent(id)}`); setTasks(rows => [...rows.filter(row => row.id !== id), current]); navigate("work"); setSelected(id); } catch (cause) { setError(cause instanceof Error ? cause.message : "Task unavailable."); } }}/> : null}
      {module === "referral" && !actor.owner ? <TeamReferralLink api={api}/> : null}
      {module === "availability" ? <div data-team-guide="availability"><TeamAvailability api={api} actor={actor}/></div> : null}
      {module === "creator-applications" && (allowed("operations.producers.approve") || allowed("operations.engineers.approve")) ? <TeamCreatorApplications api={api}/> : null}
      {["work-station", "customer-calls"].includes(module) ? <WorkStation key={module} workType={module === "customer-calls" ? "calls" : "tasks"} onCreateTask={() => setModal({type:"task"})} api={api} actor={actor} initialQuery={search} initialTask={routeParams.get("task") || selected || ""} initialClient={routeParams.get("client") || ""} initialBucket={initialBucket}/> : null}
      {module === "emails" ? <TeamEmailWorkspace api={api} initialClient={new URLSearchParams(routeQuery).get("client") || ""}/> : null}
      {["acquisition", "crm"].includes(module) && allowed("crm.prospects.view") ? <div className={styles.panel} data-ui="panel">{!actor.owner&&<TeamReferralLink api={api}/>}<CrmPipeline leads={acquisitionRows} api={api} refresh={refresh} admin={actor.owner || actor.permissions.includes("acquisition.admin")} canEdit={allowed("crm.outreach.manage")} canCreate={allowed("crm.prospects.create")} employeeId={actor.id} initialProspectId={new URLSearchParams(routeQuery).get("prospect") || ""} onAdd={() => openContacts()} onOpenContact={(clientId, prospectId, query) => openContactRecord(clientId, "acquisition", prospectId, query)}/><details onToggle={event => { const open = event.currentTarget.open; acquisitionAdminOpenRef.current = open; setAcquisitionAdminOpen(open); if (open) void refresh(); }}><summary>Growth administration · targets, outreach & rewards</summary>{acquisitionAdminOpen ? <ResearchAcquisitionDashboard employeeId={actor.id} canOutreach={allowed("crm.outreach.manage")} leads={acquisitionRows} ledger={commissionRows} dashboard={acquisitionDashboard} settings={acquisitionSettings} evidence={acquisitionEvidence} payouts={acquisitionPayouts} templates={acquisitionEmailTemplates} emailEvents={acquisitionEmailEvents} senderName={actor.name} employees={members.filter(member => member.status === "ACTIVE" && !member.role.owner)} admin={actor.owner || actor.permissions.includes("acquisition.admin")} api={api} refresh={refresh}/> : null}</details></div> : null}
      {module === "team-queue" ? <TeamQueue api={api} actor={actor}/> : null}
      {module === "consultations" && allowed("crm.prospects.view") ? <div className={styles.panel} data-ui="panel"><TeamConsultations actor={actor} initialId={new URLSearchParams(routeQuery).get("consultation") || ""} initialQuery={search}/></div> : null}
      {["search","files","knowledge","saved","preferences","tasktools","projecttools","chattools","decisions","imports","analytics","engineerqa","automations","invitations","roles"].includes(module) ? <TeamWorkbench module={module} api={api} actor={actor} members={members} tasks={tasks} projects={projects} refresh={refresh} initialQuery={search} /> : null}
      {["discover", "expenses", "people"].includes(module) ? <TeamManagement module={module} api={api} owner={actor.owner} refresh={refresh} /> : null}
      {module === "overview" && !allowed("tasks.create") ? <><div className={styles.metrics}>{[["Active work", overview?.active], ["Overdue", overview?.overdue], ["Blocked", overview?.blocked], ["Awaiting review", overview?.reviews]].map(([title, number]) => <article key={title} data-ui="metric"><span>{title}</span><strong>{number ?? "—"}</strong><div className={styles.meter}><i style={{ width: `${overview?.active ? Math.min(100, Number(number) / overview.active * 100) : 0}%` }} /></div></article>)}</div><div className={styles.twoColumns}><WorkspacePanel title="Next actions" actions={<button onClick={() => navigate("work")}>Open My Work <ArrowUpRight size={14} /></button>}>{tasks.filter(t => t.status !== "COMPLETED" && t.status !== "CANCELLED").slice(0, 6).map(taskCard)}{!tasks.length ? <p className={styles.empty}>No tasks yet. Create your first delegated task to get started.</p> : null}</WorkspacePanel><section className={styles.panel} data-ui="panel"><h2>Workload</h2><p>Active tasks by owner—not a measure of employee quality.</p>{overview?.workload.map(w => <div key={w.ownerId} className={styles.workload}><span>{members.find(m => m.id === w.ownerId)?.user.name || "Team member"}</span><strong>{w._count}</strong><div className={styles.meter}><i style={{ width: `${Math.min(100, w._count / Math.max(1, overview.active) * 100)}%` }} /></div></div>)}{!overview?.workload.length ? <p className={styles.empty}>No active assignments.</p> : null}<hr /><h2>Business boundaries</h2><p>Task completion never publishes a beat, submits a release, approves a refund, or triggers a payout.</p></section></div></> : null}
      {["tasks", "work", "approvals"].includes(module) ? <>{taskToolbar}{view === "board" ? <div className={styles.board}>{statuses.map(status => <section key={status} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const t = tasks.find(t => t.id === e.dataTransfer.getData("text/plain")); if (t && !busy) changeStatus(t, status); }}><h2>{label(status)} <span>{visibleTasks.filter(t => t.status === status).length}</span></h2>{visibleTasks.filter(t => t.status === status).map(taskCard)}</section>)}</div> : <section className={styles.panel} data-ui="panel">{visibleTasks.map(taskCard)}{!visibleTasks.length ? <p className={styles.empty}>No tasks match this view.</p> : null}</section>}</> : null}
      {module === "contacts" ? <TeamContacts api={api} actor={actor} workspaceId={actor.workspaceId} composerKey={contactComposerKey} requestedId={contactId} onNavigate={navigate} onOpenRecord={id => openContactRecord(id)} returnHref={returnHref} returnLabel={returnLabel}/> : null}

      {module === "calendar" ? allowed("calendar.view") ? <TeamCalendar api={api} actor={actor} members={members} onContacts={openContacts}/>:<p className={styles.empty}>Calendar permission is required. Ask the workspace owner.</p> : null}
      {module === "projects" ? <div className={styles.cards}>{projects.filter(p => p.title.toLowerCase().includes(search.toLowerCase())).map(p => <article className={styles.panel} data-ui="panel" key={p.id}><p className={styles.eyebrow}>{p.department}</p><h2>{p.title}</h2><p>{p.description}</p><p>{p._count.tasks} linked tasks · {dateLabel(p.dueAt)}</p><button onClick={() => { navigate("tasks"); setSearch(p.title); }}>Find project tasks</button></article>)}{!projects.length ? <p className={styles.empty}>No accessible projects yet.</p> : null}</div> : null}
      {module === "directory" ? <><div className={styles.cards}>{members.filter(m => m.user.name.toLowerCase().includes(search.toLowerCase())).map(m => <article className={styles.panel} data-ui="panel" key={m.id}><div className={styles.avatar}>{m.user.name[0]}</div><h2>{m.user.name}</h2><p>{m.jobTitle}</p><p>{m.department} · {m.role.name}</p><span className={styles.pill}>{m.status}</span>{actor.owner && m.role.name !== "Owner" ? <div className={styles.toolbar}><select aria-label={`Role for ${m.user.name}`} defaultValue={roles.find(r => r.name === m.role.name)?.id} onChange={e => { if (confirm(`Change ${m.user.name}’s role?`)) mutate("members", { id: m.id, roleId: e.target.value }); }}>{roles.filter(r => !r.owner).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select><button disabled={busy} onClick={() => { const status = m.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"; if (confirm(`${label(status)} access for ${m.user.name}?`)) mutate("members", { id: m.id, status }); }}>{m.status === "ACTIVE" ? "Suspend" : "Restore"}</button></div> : null}</article>)}</div>{actor.owner ? <section className={styles.panel} data-ui="panel"><h2>Prepared onboarding profiles</h2><p>No access is granted by name. Invite the correct verified email explicitly.</p>{onboardingTemplates.map(t => <article key={t.name}><h3>{t.name} · {t.jobTitle}</h3><p>{t.target}</p></article>)}</section> : null}</> : null}
      {module === "chat" && allowed("chat.use") ? <TeamLiveChat actor={actor} channels={channels} canCreate={allowed("chat.channel.manage")} onCreate={() => setModal({ type: "channel" })} /> : null}
      {module === "inbox" ? <section className={styles.panel} data-ui="panel"><header><h2>Notifications</h2><button onClick={() => mutate("notifications", {})}>Mark all read</button></header>{notifications.map(n => <article key={n.id} className={styles.notification}><Link href={n.href}>{n.title}<small>{dateLabel(n.createdAt)}</small></Link>{!n.readAt ? <button onClick={() => mutate("notifications", { id: n.id })}>Mark read</button> : <span>Read</span>}</article>)}{!notifications.length ? <p className={styles.empty}>You’re all caught up.</p> : null}</section> : null}

      {module === "operations" ? <section className={styles.panel} data-ui="panel"><h2>Live operational review queue</h2><p>Read-only business records. Create coordination tasks; final publication, ownership, pricing and release decisions stay in existing authorised workflows.</p>{operations.beats.map(b => { const missing = [!b.audioUploadId && "Audio", !b.previewUploadId && "Preview", !b.artworkUploadId && "Artwork", !b.sampleDeclaredAt && "Rights declaration"].filter(Boolean); return <article className={styles.prospect} key={`beat-${b.id}`}><h3>{b.title} · Beat #{b.id}</h3><p>{b.status} · {b.bpm} BPM · {b.keySignature} · {b.mood}</p><p>{missing.length ? `Missing: ${missing.join(", ")}` : "Core listing metadata present; manual licence and format review still required."}</p>{allowed("tasks.create") ? <button onClick={() => setModal({ type: "task", title: `Audit beat: ${b.title}`, recordType: "beat", recordId: b.id })}>Create review task</button> : null}</article>; })}{operations.engineers.map(e => <article className={styles.prospect} key={`engineer-${e.id}`}><h3>{e.professionalName} · Engineer #{e.id}</h3><p>{e.verificationState} · {!e.bio ? "Bio missing" : "Bio present"} · {e.genres.length ? e.genres.join(", ") : "Genres missing"}</p>{allowed("tasks.create") ? <button onClick={() => setModal({ type: "task", title: `Review profile: ${e.professionalName}`, recordType: "engineer", recordId: e.id })}>Create profile task</button> : null}</article>)}{operations.releases.map(r => <article key={`release-${r.id}`}><h3>{r.title}</h3><p>Release #{r.id} · {r.status}</p></article>)}{operations.orders.map(o => <article key={`studio-${o.id}`}><h3>{o.projectTitle}</h3><p>Studio order #{o.id} · {o.status}</p></article>)}</section> : null}
      {module === "reports" ? <section className={styles.panel} data-ui="panel"><h2>Performance reports</h2><p>Weekly email on Monday at 9 AM IST. Daily reports are available here without email. Review recorded leads, contacts, targets, commission and your next actions.</p><Link href={`/team/performance?workspace=${actor.workspaceId}`}>Open detailed performance reports →</Link></section> : null}
      {module === "reports" && allowed("reports.team.view") ? <div className={styles.cards}>{reports.map(r => <article key={r.id} className={styles.panel} data-ui="panel"><h2>{r.member.user.name}</h2><p>Week of {dateLabel(r.weekStart)}</p>{Object.entries(r.metrics).map(([key, value]) => <p key={key}><strong>{value}</strong> {key.replace(/([A-Z])/g, " $1").toLowerCase()}</p>)}<h3>Summary</h3><p>{r.summary}</p><h3>Blockers</h3><p>{r.blockers || "None recorded"}</p><h3>Next week</h3><p>{r.nextWeek}</p></article>)}{!reports.length ? <p className={styles.empty}>No submitted reports. Metrics are calculated on the server when you submit.</p> : null}</div> : null}
      {module === "audit" && allowed("audit.view") ? <section className={styles.panel} data-ui="panel"><h2>Immutable activity history</h2>{audits.map(a => <article className={styles.notification} key={a.id}><div><strong>{a.action}</strong><small>{a.entityId}</small></div><time>{dateLabel(a.createdAt)}</time></article>)}</section> : null}
      {module === "settings" && actor.owner ? <section className={styles.panel} data-ui="panel"><header><h2>Team & platform roles</h2><Link href="/admin?tab=team">Open unified staff access</Link><button onClick={() => setModal({ type: "role" })}>Create custom role</button></header><p>Manage team responsibilities and platform permissions together in Staff access. QC decisions require an explicit QC permission and release assignment. Financial permissions remain explicitly granted.</p>{roles.map(r => <details key={r.id}><summary>{r.name} · {r.permissions.length} permissions</summary><p>{r.permissions.join(" · ")}</p></details>)}</section> : null}
      </div>
    </main>
    <TeamAssistance navigate={navigate} owner={actor.owner} permissions={actor.permissions}/>
    <dialog ref={dialog} className={styles.dialog} onCancel={() => setModal(null)}><header><h2>{modal ? `New ${modal.type}` : "Create"}</h2><button aria-label="Close form" onClick={() => setModal(null)}><X size={20} /></button></header>{modal ? <form key={modal.type} onSubmit={submit}>
      {["task", "project", "channel", "prospect", "role"].includes(modal.type) ? <label>{modal.type === "prospect" ? "Prospect name" : "Title"}<input name="title" required minLength={3} maxLength={200} defaultValue={modal.title} /></label> : null}
      {["task", "project", "outreach", "report"].includes(modal.type) ? notes("description", modal.type === "report" ? "Weekly summary" : modal.type === "outreach" ? "Message or response text" : "Description", ["report", "outreach"].includes(modal.type)) : null}
      {modal.type === "task" ? <>{people("ownerId")}<label>Project<select name="projectId"><option value="">Standalone</option>{projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label><label>Priority<select name="priority" defaultValue="NORMAL">{["LOW", "NORMAL", "HIGH", "URGENT"].map(p => <option key={p}>{p}</option>)}</select></label>{field("dueAt", "Deadline (India time)", "datetime-local", false)}{notes("checklist", "Checklist (one item per line)")}<label>Dependencies<select name="dependencyIds" multiple>{tasks.filter(t => t.status !== "CANCELLED").map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label><label className={styles.checkbox}><input type="checkbox" name="approvalRequired" defaultChecked={!!modal.recordType} />Independent review required</label></> : null}
      {modal.type === "project" ? <>{field("department", "Department")}{people("memberIds", true)}{field("dueAt", "Deadline (India time)", "datetime-local", false)}</> : null}
      {modal.type === "invite" ? <>{field("email", "Exact account email", "email")}<label>Role<select name="roleId" required>{roles.filter(r => !r.owner).map(r => <option value={r.id} key={r.id}>{r.name}</option>)}</select></label>{field("department", "Department")}{field("jobTitle", "Job title")}<label className={styles.checkbox}><input type="checkbox" name="sendEmail" defaultChecked />Send invitation using configured HYMN email provider</label><p>The recipient must accept while logged into this exact email. No shared password is created.</p></> : null}
      {modal.type === "channel" ? <>{people("memberIds", true)}<label className={styles.checkbox}><input type="checkbox" name="public" />Visible to the whole workspace</label></> : null}
      {modal.type === "prospect" ? <>{field("contactName", "Contact person", "text", false)}<label>Lead category<select name="leadCategory">{["Artist", "Producer", "Studio", "Label", "Other"].map(value => <option key={value}>{value}</option>)}</select></label>{field("email", "Business email", "email", false)}{field("phone", "Phone with country code (e.g. +919876543210)", "tel", false)}<details><summary>Profiles & location (optional)</summary>{field("instagramUrl", "Instagram profile", "url", false)}{field("youtubeUrl", "YouTube or public profile", "url", false)}{field("websiteUrl", "Website", "url", false)}{field("contactUrl", "Other public contact URL", "url", false)}{field("country", "Country", "text", false)}{field("city", "City", "text", false)}</details>{field("sourceUrl", "Source evidence URL", "url")}{notes("evidence", "Discovery evidence (minimum 10 characters)", true)}{notes("buyingSignal", "Buying signal")}{notes("notes", "Research notes")}{field("discoveredAt", "Date discovered (India time)", "datetime-local", false)}{field("followUpAt", "Next follow-up (India time)", "datetime-local", false)}<p>Researcher: {actor.name} ? Employee ID {actor.id}. New leads enter Research and are assigned automatically to the next available caller in the configured rotation.</p><label>Contact eligibility<select name="contactEligibility"><option value="UNVERIFIED">Unverified</option><option value="CONSENTED">Consent recorded</option><option value="LEGITIMATE_INTEREST">Relevant business outreach</option><option value="DO_NOT_CONTACT">Do not contact</option></select></label><label>Relevant services<select name="categories" multiple required>{categories.map(c => <option key={c}>{c}</option>)}</select></label><details><summary>Research scoring (optional)</summary><div className={styles.scoreFields}>{[["intent", 30], ["relevance", 25], ["recency", 15], ["contactability", 15], ["fit", 15]].map(([name, max]) => <label key={name}>{label(String(name))} / {max}<input name={String(name)} type="number" min={0} max={Number(max)} defaultValue={0} required /></label>)}</div></details><label className={styles.checkbox}><input name="verified" type="checkbox" />I verified this public professional contact route</label></> : null}
      {modal.type === "outreach" ? <><label>Event type<select name="kind">{["DRAFT", "CONTACT", "REPLY", "OBJECTION"].map(k => <option key={k}>{k}</option>)}</select></label>{notes("evidence", "Contact evidence or reference (no secrets)", true)}<p>Records what you actually did. This form does not send emails or messages.</p></> : null}
      {modal.type === "report" ? <>{notes("blockers", "Blockers / management decisions")}{notes("nextWeek", "Next week’s priorities", true)}<p>Server-calculated metrics cannot be overridden by this narrative. One immutable submission per India-local week.</p></> : null}
      {modal.type === "role" ? <fieldset><legend>Granular workspace permissions</legend>{permissionKeys.map(p => <label className={styles.checkbox} key={p}><input type="checkbox" name="permissions" value={p} />{p}</label>)}</fieldset> : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}<button className={styles.primary} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
    </form> : null}</dialog>
    <dialog ref={taskDialog} className={styles.dialog} onCancel={() => setSelected(null)}><header><h2>{task?.title || "Task"}</h2><button aria-label="Close task" onClick={() => setSelected(null)}><X size={20} /></button></header>{task ? <><TeamRichText value={task.description} />{task.eventKey?.startsWith('auto-source:')?<p><Link className={styles.primary} href={`/team?workspace=${actor.workspaceId}&module=${task.eventKey.startsWith('auto-source:lead:')?'crm':'creator-applications'}`}>{task.eventKey.startsWith('auto-source:lead:')?'Check contact details':'Review application'}</Link><small> Save the real decision there. This task will close automatically.</small></p>:null}<p>{task.owner.user.name} · {task.priority} · {dateLabel(task.dueAt)}</p>{task.recordType === "release" && allowed("operations.distribution.qc") ? <Link href={`/team?workspace=${actor.workspaceId}&module=release-qc&task=${task.id}`}>Open assigned QC review</Link> : null}{task.recordType ? <p>Linked {task.recordType} #{task.recordId} · coordination only</p> : null}<form key={`${task.id}:${task.version}`} onSubmit={async e => { e.preventDefault(); const form = new FormData(e.currentTarget); await mutate("task-update", { id: task.id, version: task.version, status: form.get("status"), evidence: form.get("evidence"), blocker: form.get("blocker"), checklist: task.checklist.map((c, i) => ({ ...c, done: form.has(`check-${i}`) })) }); }}><label>Status<select name="status" defaultValue={task.status}>{statuses.filter(s=>!task.eventKey?.startsWith('auto-source:')||!['COMPLETED','IN_REVIEW'].includes(s)||s===task.status).map(s => <option key={s}>{s}</option>)}</select></label>{task.checklist.map((c, i) => <label key={i} className={styles.checkbox}><input name={`check-${i}`} type="checkbox" defaultChecked={c.done} />{c.text}</label>)}<label>Completion evidence<textarea name="evidence" defaultValue={task.evidence} maxLength={10000} /></label><label>Blocker / required resolution<textarea name="blocker" defaultValue={task.blocker} maxLength={10000} /></label>{allowed("tasks.update") ? <button className={styles.primary} disabled={busy}>Save task update</button> : null}</form><h3>Discussion</h3>{comments.map(c => <article key={c.id}><strong>{c.author.user.name}</strong><p>{c.body}</p></article>)}{allowed("tasks.update") ? <form onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; if (await mutate("comments", { id: task.id, body: new FormData(form).get("body") })) { form.reset(); setComments((await api<{ items: Message[] }>(`comments?id=${task.id}`)).items); } }}><label>Comment<textarea name="body" required maxLength={4000} /></label><button disabled={busy}>Add comment</button></form> : null}{error ? <p role="alert" className={styles.error}>{error}</p> : null}</> : null}</dialog>
  </div>;
}
