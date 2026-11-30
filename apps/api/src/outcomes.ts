import { compareProportions } from '@signal/ai-visibility';

/**
 * Independent outcome measurement for an experiment, from SIGNAL's own live observations only.
 *
 * Difference-in-differences on brand citation rate: (treatment after − before) − (control after − before).
 * Imported, simulated and demo observations are excluded by the caller's query, and the caller
 * never supplies a lift. Learning is refused unless the sample is sufficient.
 */
export interface ObservationPoint {
  query: string;
  cited: boolean;
  observedAt: Date;
  costCents: number;
}

export interface ExperimentMeasurement {
  treatmentBefore: { trials: number; rate: number };
  treatmentAfter: { trials: number; rate: number };
  controlBefore: { trials: number; rate: number };
  controlAfter: { trials: number; rate: number };
  controlled: boolean;
  netLift: number;
  pValue: number | null;
  status: 'insufficient_sample' | 'inconclusive' | 'significant_gain' | 'significant_regression';
  succeeded: boolean;
  observationCostCents: number;
}

function rate(points: ObservationPoint[]) {
  const trials = points.length;
  const hits = points.filter((p) => p.cited).length;
  return { trials, hits, rate: trials ? Math.round((hits / trials) * 1000) / 1000 : 0 };
}

export function measureExperimentOutcome(input: {
  interventionAt: Date;
  treatmentQueries: string[];
  controlQueries: string[];
  observations: ObservationPoint[];
}): ExperimentMeasurement {
  const norm = (q: string) => q.trim().toLowerCase();
  const t = new Set(input.treatmentQueries.map(norm));
  const c = new Set(input.controlQueries.map(norm));
  const at = input.interventionAt.getTime();
  const split = (set: Set<string>) => {
    const pts = input.observations.filter((o) => set.has(norm(o.query)));
    return { before: rate(pts.filter((o) => o.observedAt.getTime() < at)), after: rate(pts.filter((o) => o.observedAt.getTime() >= at)) };
  };
  const tr = split(t);
  const co = split(c);
  const controlled = co.before.trials > 0 && co.after.trials > 0;
  const test = compareProportions({
    baselineSuccesses: tr.before.hits,
    baselineTrials: tr.before.trials,
    treatmentSuccesses: tr.after.hits,
    treatmentTrials: tr.after.trials,
  });
  const treatmentLift = tr.after.rate - tr.before.rate;
  const controlLift = controlled ? co.after.rate - co.before.rate : 0;
  const netLift = Math.round((treatmentLift - controlLift) * 1000) / 1000;
  let status = test.status as ExperimentMeasurement['status'];
  if (controlled && status === 'significant_gain' && netLift <= 0) {
    status = 'inconclusive';
  }
  return {
    treatmentBefore: { trials: tr.before.trials, rate: tr.before.rate },
    treatmentAfter: { trials: tr.after.trials, rate: tr.after.rate },
    controlBefore: { trials: co.before.trials, rate: co.before.rate },
    controlAfter: { trials: co.after.trials, rate: co.after.rate },
    controlled,
    netLift,
    pValue: test.pValue,
    status,
    succeeded: status === 'significant_gain' && netLift > 0,
    observationCostCents: input.observations
      .filter((o) => t.has(norm(o.query)) && o.observedAt.getTime() >= at)
      .reduce((sum, o) => sum + o.costCents, 0),
  };
}
