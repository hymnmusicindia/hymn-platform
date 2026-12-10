const PRODUCTION_API = "https://api.direnotemedia.com";
const SANDBOX_API = "https://api-sandbox.direnotemedia.com";

function sanitizeConfiguredUrl(value?: string) {
  let configured = value?.trim();
  if (!configured) return undefined;

  const assignmentMatch = configured.match(/^[A-Z0-9_]+\s*=\s*(.+)$/i);
  if (assignmentMatch?.[1]) configured = assignmentMatch[1].trim();

  const markdownMatch = configured.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/i);
  if (markdownMatch?.[2]) configured = markdownMatch[2].trim();

  configured = configured
    .replace(/^["'`<]+|["'`>]+$/g, "")
    .replace(/\\_/g, "_")
    .trim();

  const embeddedUrl = configured.match(/https?:\/\/[^\s)\]}>"'`]+/i);
  if (embeddedUrl?.[0]) configured = embeddedUrl[0];

  return configured;
}

function normalizeEndpoint(value: string | undefined, fallback: string, apiEnvironment: 'production'|'sandbox') {
  const configured = sanitizeConfiguredUrl(value);
  if (!configured) return fallback;
  try {
    const url = new URL(configured);
    if (url.hostname.toLowerCase() === "dashboard.direnotemedia.com") {
      return fallback;
    }
    if(apiEnvironment==='sandbox'&&url.hostname.toLowerCase()==='api.direnotemedia.com')url.hostname='api-sandbox.direnotemedia.com';
    return url.toString();
  } catch {
    return fallback;
  }
}

export function getDireNoteConfig() {
  const apiEnvironment = process.env.DIRENOTE_API_ENV?.trim().toLowerCase() === "sandbox" ? "sandbox" : "production";
  const apiBase = apiEnvironment === "sandbox" ? SANDBOX_API : PRODUCTION_API;
  const endpoint = normalizeEndpoint(
    process.env.DIRENOTE_INGEST_ENDPOINT || process.env.DISTRIBUTOR_RELEASE_ENDPOINT,
    `${apiBase}/ingest_content`,
    apiEnvironment,
  );
  const ingestStatusEndpoint = normalizeEndpoint(process.env.DIRENOTE_INGEST_STATUS_ENDPOINT, `${apiBase}/ingest_status`,apiEnvironment);
  const pin =
    process.env.DIRENOTE_API_PIN?.trim() ||
    process.env.DIRENOTE_PIN?.trim() ||
    process.env.DISTRIBUTOR_API_PIN?.trim();
  const clientId =
    process.env.DIRENOTE_CLIENT_ID?.trim() ||
    process.env.DISTRIBUTOR_CLIENT_ID?.trim() ||
    process.env.DIRENOTE_CLIENT_EMAIL?.trim();
  const releaseInformationEndpoint = normalizeEndpoint(process.env.DIRENOTE_RELEASE_INFORMATION_ENDPOINT, `${apiBase}/check_release_status`,apiEnvironment);
  const revenueReportEndpoint = normalizeEndpoint(process.env.DIRENOTE_REVENUE_REPORT_ENDPOINT, `${apiBase}/check_revenue_report`,apiEnvironment);
  const artistInformationEndpoint = normalizeEndpoint(process.env.DIRENOTE_ARTIST_INFORMATION_ENDPOINT, `${apiBase}/check_artist`,apiEnvironment);
  const songwriterInformationEndpoint = normalizeEndpoint(process.env.DIRENOTE_SONGWRITER_INFORMATION_ENDPOINT, `${apiBase}/check_songwriter`,apiEnvironment);

  return {
    endpoint,
    apiEnvironment,
    apiBase,
    ingestStatusEndpoint,
    releaseInformationEndpoint,
    revenueReportEndpoint,
    artistInformationEndpoint,
    songwriterInformationEndpoint,
    pin,
    clientId,
    webhookConfigured: Boolean(process.env.DNM_WEBHOOK_SECRET?.trim() || process.env.DIRENOTE_WEBHOOK_SECRET?.trim()),
    isConfigured: Boolean(endpoint && pin && clientId),
    missing: { endpoint: !endpoint, pin: !pin, clientId: !clientId }
  };
}

// vercel trigger 8
