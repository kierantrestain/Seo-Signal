/**
 * Transparent provider cost metering & budget enforcement.
 * Adapted from elmohq/elmo (MIT, pinned d8dda67d28bd) usage cost tracking principles.
 * All monetary amounts are represented in integer minor units (pence/cents) or micro-cents
 * to eliminate floating-point drift.
 */

export interface ModelPricing {
  provider: string;
  model: string;
  inputPer1MTokensCents: number;
  outputPer1MTokensCents: number;
  webSearchCallCents: number;
}

export const MODEL_PRICING_REGISTRY: Readonly<Record<string, ModelPricing>> = {
  'openai:gpt-4.1-mini': {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    inputPer1MTokensCents: 40,
    outputPer1MTokensCents: 160,
    webSearchCallCents: 2.5,
  },
  'openai:gpt-4.1-nano': {
    provider: 'openai',
    model: 'gpt-4.1-nano',
    inputPer1MTokensCents: 10,
    outputPer1MTokensCents: 40,
    webSearchCallCents: 2.5,
  },
  'google:gemini-2.5-flash': {
    provider: 'google',
    model: 'gemini-2.5-flash',
    inputPer1MTokensCents: 15,
    outputPer1MTokensCents: 60,
    webSearchCallCents: 3.5,
  },
  'anthropic:claude-3-5-haiku': {
    provider: 'anthropic',
    model: 'claude-3-5-haiku',
    inputPer1MTokensCents: 80,
    outputPer1MTokensCents: 400,
    webSearchCallCents: 1.0,
  },
  'perplexity:sonar': {
    provider: 'perplexity',
    model: 'sonar',
    inputPer1MTokensCents: 100,
    outputPer1MTokensCents: 100,
    webSearchCallCents: 0.5,
  },
  'xai:grok-3-mini': {
    provider: 'xai',
    model: 'grok-3-mini',
    inputPer1MTokensCents: 30,
    outputPer1MTokensCents: 50,
    webSearchCallCents: 1.0,
  },
  'dataforseo:serp_live': {
    provider: 'dataforseo',
    model: 'serp_live',
    inputPer1MTokensCents: 0,
    outputPer1MTokensCents: 0,
    webSearchCallCents: 0.2,
  },
  'local:deterministic': {
    provider: 'local',
    model: 'deterministic',
    inputPer1MTokensCents: 0,
    outputPer1MTokensCents: 0,
    webSearchCallCents: 0,
  },
};

export function estimateOperationCostCents(params: {
  pricingKey: string;
  tokensIn: number;
  tokensOut: number;
  searchCalls?: number;
}): number {
  const pricing = MODEL_PRICING_REGISTRY[params.pricingKey];
  if (!pricing) return 0;
  const inputCost = (params.tokensIn / 1_000_000) * pricing.inputPer1MTokensCents;
  const outputCost = (params.tokensOut / 1_000_000) * pricing.outputPer1MTokensCents;
  const searchCost = (params.searchCalls ?? 0) * pricing.webSearchCallCents;
  return Math.round((inputCost + outputCost + searchCost) * 1000) / 1000;
}

export interface BudgetCheckResult {
  allowed: boolean;
  remainingCents: number;
  projectedSpendCents: number;
  reason?: string;
}

export function checkProjectBudget(params: {
  monthlyBudgetCents: number;
  currentSpendCents: number;
  estimatedOperationCents: number;
}): BudgetCheckResult {
  const projected = params.currentSpendCents + params.estimatedOperationCents;
  const remaining = Math.max(0, params.monthlyBudgetCents - params.currentSpendCents);
  if (projected > params.monthlyBudgetCents) {
    return {
      allowed: false,
      remainingCents: remaining,
      projectedSpendCents: projected,
      reason: `Projected spend (${projected.toFixed(2)}c) exceeds project monthly budget (${params.monthlyBudgetCents}c)`,
    };
  }
  return {
    allowed: true,
    remainingCents: Math.max(0, params.monthlyBudgetCents - projected),
    projectedSpendCents: projected,
  };
}
