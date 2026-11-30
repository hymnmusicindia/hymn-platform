import { z } from 'zod';

export const workspaceNamespace = z.string().regex(/^[a-z][a-z0-9-]{0,79}$/);
const column = z.string().min(1).max(80);
export const workspaceView = z.object({
  name: z.string().trim().min(1).max(60),
  query: z.string().max(200), sort: column.or(z.literal('')), descending: z.boolean(),
  size: z.union([z.literal(10), z.literal(25), z.literal(50)]),
  hidden: z.array(column).max(40), widths: z.record(column, z.number().int().min(100).max(480)).refine(value=>Object.keys(value).length<=40,'Choose up to 40 columns.'),
}).strict();
export const workspacePreferences = z.object({
  version: z.number().int().nonnegative(),
  views: z.array(workspaceView).max(12),
  layout: z.object({order:z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(20),hidden:z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(19),primaryWidth:z.number().int().min(40).max(70)}).strict().optional(),
  snippets:z.array(z.object({name:z.string().trim().min(1).max(60),text:z.string().trim().min(1).max(1200)}).strict()).max(12).optional(),
  bookmarks:z.array(z.string().regex(/^(release|project|review|beat|playlist)-[a-zA-Z0-9-]{1,80}$/)).max(24).optional(),
  commands:z.array(z.string().regex(/^[a-z0-9-]{1,80}$/)).max(8).optional(),
  recent:z.array(z.string().regex(/^(release|project|review|beat|playlist)-[a-zA-Z0-9-]{1,80}$/)).max(20).optional(),
}).strict().refine(value => new Set(value.views.map(view => view.name.toLocaleLowerCase())).size === value.views.length, 'Use a different name for each view.');
export type WorkspaceView = z.infer<typeof workspaceView>;
export type WorkspacePreferences = z.infer<typeof workspacePreferences>;
