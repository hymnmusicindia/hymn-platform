async function main() {
  process.loadEnvFile(".env.hostinger");
  const { prisma } = await import("../lib/prisma");
  const { getEmailConfig } = await import("../lib/email/email-client");
  try {
    const results = [];
    for (const id of [105, 106]) {
      const release = await prisma.release.findUnique({ where: { id }, select: { id: true, title: true, status: true, distributionSubmissions: { where: { provider: "direnote" }, orderBy: { id: "desc" }, take: 1, select: { id: true, state: true, responseRedacted: true } } } });
      const logs = await prisma.direNoteLog.findMany({ where: { releaseId: id, action: { in: ["release_submission", "retry_submission"] } }, orderBy: { id: "desc" }, take: 3, select: { id: true, action: true, success: true, httpStatus: true, responseJson: true, responseRaw: true } });
      const emailLogs = await prisma.emailLog.findMany({ where: { entityType: "release", entityId: String(id), template: "release_sent_to_distributor" }, orderBy: { id: "desc" }, take: 5, select: { id: true, status: true, eventKey: true, providerMessageId: true, sentAt: true } });
      const providerResponses = logs.map(log => {
        const json = log.responseJson && typeof log.responseJson === "object" ? log.responseJson as Record<string, unknown> : {};
        let raw: Record<string, unknown> = {};
        try { raw = JSON.parse(log.responseRaw || "{}"); } catch { /* No body to parse. */ }
        return { logId: log.id, action: log.action, success: log.success, httpStatus: log.httpStatus, jobId: json.job_id ?? json.jobId ?? raw.job_id ?? raw.jobId ?? null, idempotencyKey: json.idempotency_key ?? json.idempotencyKey ?? raw.idempotency_key ?? raw.idempotencyKey ?? null, providerStatus: json.status ?? raw.status ?? null };
      });
      results.push({ release: release ? { id: release.id, title: release.title, status: release.status, attempt: release.distributionSubmissions[0] ? { id: release.distributionSubmissions[0].id, state: release.distributionSubmissions[0].state, storedJobId: (release.distributionSubmissions[0].responseRedacted as any)?.jobId ?? null } : null } : null, providerResponses, emailLogs });
    }
    console.log(JSON.stringify({ emailConfigured: getEmailConfig().enabled, results }, null, 2));
  } finally { await prisma.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Inspection failed."); process.exitCode = 1; });
