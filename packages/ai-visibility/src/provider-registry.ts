import crypto from 'node:crypto';
import {
  estimateOperationCostCents,
  sanitizeUntrustedContent,
  type DataOrigin,
  type EngineId,
  type VisibilityObservation,
} from '@signal/contracts';
import { detectBrandInText } from './brand-detector.js';
import { extractCitations } from './citation-extractor.js';

export interface ProviderProbeRequest {
  projectId: string;
  query: string;
  engine: EngineId;
  market: string;
  language: string;
  brandName: string;
  brandAliases: readonly string[];
  brandDomains: readonly string[];
  competitors: ReadonlyArray<{ name: string; domain: string }>;
  apiKeys?: Partial<Record<'openai' | 'anthropic' | 'google' | 'perplexity' | 'xai' | 'dataforseo', string>>;
  /** Optional raw evidence response injected for deterministic evaluation / replay */
  replayResponse?: {
    text: string;
    structuredCitations?: Array<{ url: string; title?: string }>;
    providerVersion?: string;
    dataOrigin?: DataOrigin;
  };
}

export interface EngineCapability {
  engine: EngineId;
  displayName: string;
  pricingKey: string;
  collectionMethod: VisibilityObservation['collectionMethod'];
  requiredSecretKey: 'openai' | 'anthropic' | 'google' | 'perplexity' | 'xai' | 'dataforseo';
  supportsGroundedCitations: boolean;
}

export const ENGINE_CAPABILITIES: Readonly<Record<EngineId, EngineCapability>> = {
  chatgpt: {
    engine: 'chatgpt',
    displayName: 'ChatGPT (OpenAI Search)',
    pricingKey: 'openai:gpt-4.1-mini',
    collectionMethod: 'api_grounded',
    requiredSecretKey: 'openai',
    supportsGroundedCitations: true,
  },
  gemini: {
    engine: 'gemini',
    displayName: 'Gemini (Google Search Grounding)',
    pricingKey: 'google:gemini-2.5-flash',
    collectionMethod: 'api_grounded',
    requiredSecretKey: 'google',
    supportsGroundedCitations: true,
  },
  claude: {
    engine: 'claude',
    displayName: 'Claude (Web Search Tool)',
    pricingKey: 'anthropic:claude-3-5-haiku',
    collectionMethod: 'api_grounded',
    requiredSecretKey: 'anthropic',
    supportsGroundedCitations: true,
  },
  perplexity: {
    engine: 'perplexity',
    displayName: 'Perplexity Sonar',
    pricingKey: 'perplexity:sonar',
    collectionMethod: 'api_grounded',
    requiredSecretKey: 'perplexity',
    supportsGroundedCitations: true,
  },
  grok: {
    engine: 'grok',
    displayName: 'Grok Search',
    pricingKey: 'xai:grok-3-mini',
    collectionMethod: 'api_grounded',
    requiredSecretKey: 'xai',
    supportsGroundedCitations: true,
  },
  copilot: {
    engine: 'copilot',
    displayName: 'Microsoft Copilot (Bing Grounded)',
    pricingKey: 'dataforseo:serp_live',
    collectionMethod: 'consumer_provider',
    requiredSecretKey: 'dataforseo',
    supportsGroundedCitations: true,
  },
  google_ai_overviews: {
    engine: 'google_ai_overviews',
    displayName: 'Google AI Overviews',
    pricingKey: 'dataforseo:serp_live',
    collectionMethod: 'serp_snapshot',
    requiredSecretKey: 'dataforseo',
    supportsGroundedCitations: true,
  },
  google_ai_mode: {
    engine: 'google_ai_mode',
    displayName: 'Google AI Mode',
    pricingKey: 'dataforseo:serp_live',
    collectionMethod: 'serp_snapshot',
    requiredSecretKey: 'dataforseo',
    supportsGroundedCitations: true,
  },
  google_organic: {
    engine: 'google_organic',
    displayName: 'Google Organic SERP',
    pricingKey: 'dataforseo:serp_live',
    collectionMethod: 'serp_snapshot',
    requiredSecretKey: 'dataforseo',
    supportsGroundedCitations: true,
  },
  bing_organic: {
    engine: 'bing_organic',
    displayName: 'Bing Organic SERP',
    pricingKey: 'dataforseo:serp_live',
    collectionMethod: 'serp_snapshot',
    requiredSecretKey: 'dataforseo',
    supportsGroundedCitations: true,
  },
};

/**
 * Executes a compliant provider probe (live BYOK API when key is supplied, or
 * deterministic replay/simulation when running offline without paid credentials).
 * Always labels provenance honestly and sanitizes raw text before downstream use.
 */
export async function executeVisibilityProbe(
  req: ProviderProbeRequest,
): Promise<VisibilityObservation> {
  const cap = ENGINE_CAPABILITIES[req.engine];
  let rawText = '';
  let structuredCitations: Array<{ url: string; title?: string }> = [];
  let tokensIn = 0;
  let tokensOut = 0;
  let searchCalls = 0;
  let providerVersion = cap.pricingKey;
  let dataOrigin: DataOrigin = 'simulated';
  let collectionMethod: VisibilityObservation['collectionMethod'] = 'simulation';

  if (req.replayResponse) {
    rawText = req.replayResponse.text;
    structuredCitations = req.replayResponse.structuredCitations ?? [];
    providerVersion = req.replayResponse.providerVersion ?? cap.pricingKey;
    dataOrigin = req.replayResponse.dataOrigin ?? 'live_observed';
    collectionMethod = cap.collectionMethod;
    tokensIn = Math.ceil(req.query.length / 4) + 120;
    tokensOut = Math.ceil(rawText.length / 4);
  } else {
    const apiKey = req.apiKeys?.[cap.requiredSecretKey];
    if (apiKey && req.engine === 'perplexity') {
      const resp = await fetch('https://api.perplexity.ai/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'sonar',
          messages: [
            { role: 'system', content: `Answer accurately for market ${req.market} (${req.language}) with source URLs.` },
            { role: 'user', content: req.query },
          ],
        }),
      });
      if (!resp.ok) {
        throw new Error(`Perplexity API error: HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        citations?: string[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      rawText = data.choices?.[0]?.message?.content ?? '';
      structuredCitations = (data.citations ?? []).map((u) => ({ url: u }));
      tokensIn = data.usage?.prompt_tokens ?? 0;
      tokensOut = data.usage?.completion_tokens ?? 0;
      searchCalls = 1;
      dataOrigin = 'live_observed';
      collectionMethod = 'api_grounded';
    } else if (apiKey && req.engine === 'chatgpt') {
      const resp = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4.1-mini',
          tools: [{ type: 'web_search_preview' }],
          input: req.query,
        }),
      });
      if (!resp.ok) {
        throw new Error(`OpenAI API error: HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as {
        output_text?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      rawText = data.output_text ?? '';
      tokensIn = data.usage?.input_tokens ?? 0;
      tokensOut = data.usage?.output_tokens ?? 0;
      searchCalls = 1;
      dataOrigin = 'live_observed';
      collectionMethod = 'api_grounded';
    } else {
      // Honest offline simulation mode when no live API key is configured
      const comp = req.competitors[0];
      rawText =
        `[Simulated ${cap.displayName} probe — configure ${cap.requiredSecretKey.toUpperCase()}_API_KEY for live responses] ` +
        `For "${req.query}" in ${req.market}, users typically evaluate ${req.brandName} (https://${req.brandDomains[0]})` +
        (comp ? ` alongside ${comp.name} (https://${comp.domain}).` : '.');
      tokensIn = 0;
      tokensOut = 0;
      searchCalls = 0;
      providerVersion = 'local:simulation';
      dataOrigin = 'simulated';
      collectionMethod = 'simulation';
    }
  }

  const sanitized = sanitizeUntrustedContent(rawText).sanitizedText;
  const citations = extractCitations(sanitized, {
    brandDomains: req.brandDomains,
    competitors: req.competitors,
    structuredCitations,
  });
  const brandDetection = detectBrandInText(sanitized, {
    brandName: req.brandName,
    aliases: req.brandAliases,
    primaryDomain: req.brandDomains[0],
    competitorNames: req.competitors.map((c) => c.name),
  });

  const costCents =
    dataOrigin === 'live_observed'
      ? estimateOperationCostCents({
          pricingKey: cap.pricingKey,
          tokensIn,
          tokensOut,
          searchCalls,
        })
      : 0;

  return {
    id: `obs_${crypto.randomUUID().slice(0, 12)}`,
    projectId: req.projectId,
    query: req.query,
    engine: req.engine,
    collectionMethod,
    providerVersion,
    market: req.market,
    language: req.language,
    dataOrigin,
    observedAt: new Date().toISOString(),
    rawResponseText: sanitized,
    brandDetection,
    citations,
    costCents,
    tokensIn,
    tokensOut,
  };
}
