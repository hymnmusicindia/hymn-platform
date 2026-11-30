import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { workspaceNamespace, workspacePreferences } from './workspace-preferences-policy';

export class WorkspacePreferenceError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/** Existing JSON storage, isolated from marketing signals and business records. */
export async function personalWorkspacePreferences(userId: number, namespace: string, input?: unknown) {
  workspaceNamespace.parse(namespace);
  const next = input === undefined ? undefined : workspacePreferences.parse(input);
  const key = `workspace-ui:${userId}:${namespace}`;
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    if (!await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE' }, select: { id: true } }))
      throw new WorkspacePreferenceError('Your account cannot save workspace preferences.', 403);
    const row = await tx.growthEvent.findUnique({ where: { key }, select: { properties: true, userId: true } });
    if (row && row.userId !== userId) throw new WorkspacePreferenceError('Workspace unavailable.', 404);
    const parsed = workspacePreferences.safeParse(row?.properties);
    const current = parsed.success ? parsed.data : { version: 0, views: [] };
    if (!next) return current;
    if (current.version !== next.version) throw new WorkspacePreferenceError('Your saved views changed in another tab. Reload them before saving.', 409);
    const properties = { ...next, version: current.version + 1 };
    await tx.growthEvent.upsert({ where: { key }, create: { key, userId, event: 'workspace_preferences', source: 'workspace_ui', properties: properties as Prisma.InputJsonValue }, update: { properties: properties as Prisma.InputJsonValue } });
    return properties;
  });
}
