/**
 * Domain normalization & matching utilities.
 * Adapted from Canonry/canonry (MIT, pinned 0b21ab58661c) host matching semantics
 * so all citation, crawler, and competitor modules share one deterministic rule.
 */

export function normalizeHostname(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  let host = trimmed;
  try {
    if (trimmed.includes('://')) {
      host = new URL(trimmed).hostname.toLowerCase();
    } else if (trimmed.includes('/')) {
      host = new URL(`https://${trimmed}`).hostname.toLowerCase();
    }
  } catch {
    host = trimmed.split('/')[0] ?? '';
  }
  // Strip port if any
  host = host.replace(/:\d+$/, '');
  // Strip trailing dot (FQDN) and leading www.
  host = host.replace(/\.+$/, '').replace(/^www\./, '');
  return host;
}

export function hostMatchesDomain(candidateHost: string, domain: string): boolean {
  const host = normalizeHostname(candidateHost);
  const target = normalizeHostname(domain);
  if (!host || !target) return false;
  return host === target || host.endsWith(`.${target}`);
}

export function hostMatchesAnyDomain(candidateHost: string, domains: readonly string[]): boolean {
  return domains.some((d) => hostMatchesDomain(candidateHost, d));
}

export function extractDomainFromUrl(rawUrl: string): string {
  return normalizeHostname(rawUrl);
}
