import { Disc3, Folder, Headphones, LayoutGrid, Megaphone, Music2, Plus, ShieldCheck, Store, TrendingUp, Users, ListMusic, Youtube } from "lucide-react";

// Shared by the home rail and every artist/producer workspace frame.
export const workspaceNavigation = [
  { key:"hymn-studio", label:"HYMN Studio", group:"Home", href:"/studio", icon:Music2 },
  { key:"creator-tools", label:"Explore creator tools", group:"Creator tools", href:"/creator-tools", icon:LayoutGrid },
  { key:"agreements", label:"Agreement Studio", group:"Creator tools", href:"/agreements", icon:ShieldCheck },
  { key:"playlist-curation", label:"Playlist curation", group:"Creator tools", href:"/dashboard/playlists", icon:ListMusic },
  { key:"youtube-oac", label:"Official Artist Channel", group:"Creator tools", href:"/promotion/youtube-oac", icon:Youtube },
  { key:"overview", label:"Dashboard", group:"Home", href:"/dashboard", icon:LayoutGrid },
  { key:"library", label:"My library", group:"Library", href:"/library", icon:Folder },
  { key:"upload", label:"Add release", group:"Distribution", href:"/distribution/start", icon:Plus },
  { key:"releases", label:"My releases", group:"Distribution", href:"/dashboard/releases", icon:Disc3 },
  { key:"analytics", label:"Trends", group:"Distribution", href:"/analytics", icon:TrendingUp },
  { key:"promotions", label:"Promotion", group:"Distribution", href:"/dashboard?tab=promotions", icon:Megaphone },
  { key:"content-id", label:"Content ID", group:"Distribution", href:"/dashboard?tab=content-id", icon:ShieldCheck },
  { key:"collaborators", label:"Royalty splits", group:"Distribution", href:"/dashboard?tab=collaborators", icon:Users },
  { key:"beat-store", label:"Browse beats", group:"Beatstore", href:"/beat-store", icon:Store },
  { key:"sell-beats", label:"Sell beats", group:"Beatstore", href:"/producer/dashboard", icon:Users },
  { key:"studio", label:"Find an engineer", group:"Mixing / Mastering", href:"/studio?view=engineers", icon:Headphones },
  { key:"studio-engineer", label:"Engineer workspace", group:"Mixing / Mastering", href:"/studio/engineer", icon:Headphones },
  { key:"studio-readiness", label:"Mix-readiness check", group:"Mixing / Mastering", href:"/studio/readiness", icon:Music2 },
  { key:"studio-orders", label:"My projects", group:"Mixing / Mastering", href:"/dashboard/studio", icon:LayoutGrid },
  { key:"studio-apply", label:"Become an engineer", group:"Mixing / Mastering", href:"/studio/apply", icon:Users },
  { key:"managed-services", label:"Artist services", group:"Mixing / Mastering", href:"/managed-services", icon:Music2 },
];

export const workspaceGroups = Array.from(new Set(workspaceNavigation.map(item=>item.group)))
  .filter(title=>title!=="Home" && title!=="Library")
  .map(title=>({title,links:workspaceNavigation.filter(item=>item.group===title)}));

/** Only the current service owns an expanded menu; overview and unrelated pages own none. */
export function workspaceGroupForPath(pathname: string): string | null {
  if (['/', '/home', '/dashboard', '/dashboard/customer', '/dashboard/admin', '/producer/dashboard', '/producer-dashboard'].includes(pathname)) return null;
  const within = (path: string) => pathname === path || pathname.startsWith(path + '/');
  if (within('/studio')) return 'Mixing / Mastering';
  if (within('/distribution')) return 'Distribution';
  if (within('/licenses')) return 'Beatstore';
  return workspaceGroups.flatMap(group => group.links
    .filter(item => !item.href.includes('?') && within(item.href))
    .map(item => ({ group: group.title, length: item.href.length })))
    .sort((a, b) => b.length - a.length)[0]?.group ?? null;
}

// Service headings open their main page; the remaining links stay in the menu.
export function workspaceGroupDestination(group: string) {
  const key = ({ Beatstore: 'beat-store', Distribution: 'releases', 'Mixing / Mastering': 'studio', 'Creator tools': 'creator-tools' } as Record<string, string>)[group];
  return key ? workspaceNavigation.find(item => item.key === key) : undefined;
}

type NavItem = {key:string;label:string;group?:string;href?:string;description?:string};
export function consistentWorkspaceNavigation(items: NavItem[]): NavItem[] {
  // Administrative operations have a separate, permission-specific information architecture.
  if(items.some(item=>item.group==="Command Center")) return items;
  const producer = items.some(item=>item.key==="catalog" && item.group==="Beatstore");
  // Old destinations remain compatible, but never create duplicate menu entries.
  const matched = new Set<NavItem>(items.filter(item => ['files', 'purchases', 'audio-library'].includes(item.key) || ['My files', 'My purchases'].includes(item.label)));
  const shared = workspaceNavigation.map(canonical=>{
    const existing = items.find(item=>!matched.has(item) && item.group!=="Business" && (item.label===canonical.label
      || (canonical.key==="earnings" && item.key==="earnings")
      || (canonical.key==="studio" && item.label==="Browse services")
      || (canonical.key==="overview" && item.key==="overview")));
    if(existing) matched.add(existing);
    return {...canonical,...existing,key:existing?.key ?? (items.some(item=>item.key===canonical.key) ? `workspace-${canonical.key}` : canonical.key),label:canonical.label,group:canonical.group,href:producer && existing ? existing.href : canonical.href};
  });
  const extras = items.filter(item=>!matched.has(item)).map(item=>({...item,
    group:item.group==="Business" || item.group === "Distribution" && ["earnings", "payouts", "plans", "subscriptions"].includes(item.key) ? "Money" : ["Profile", "Account", "Support"].includes(item.group || "") ? "Account & support" : item.group}));
  return [...new Set([...shared.map(item=>item.group),...extras.map(item=>item.group)])]
    .flatMap(group=>[...shared.filter(item=>item.group===group),...extras.filter(item=>item.group===group)]);
}
