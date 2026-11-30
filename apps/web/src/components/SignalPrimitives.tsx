import React from 'react';
import { Card } from '@astryxdesign/core/Card';
import { Stack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { Divider } from '@astryxdesign/core/Divider';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/**
 * Calibrated provenance tag distinguishing live observations, imported data,
 * controlled simulations, and pilot seed datasets.
 */
export function OriginToken({ origin }: { origin: string }) {
  if (origin === 'live_observed') {
    return <Token label="Live" size="sm" />;
  }
  if (origin === 'provider_estimate') {
    return <Token label="Provider estimate" size="sm" />;
  }
  if (origin === 'imported') {
    return <Token label="Imported" size="sm" />;
  }
  if (origin === 'derived') {
    return <Token label="Derived" size="sm" />;
  }
  if (origin === 'simulated') {
    return <Token label="Simulated" size="sm" />;
  }
  if (origin === 'demo_seed') {
    return <Token label="Demo data" size="sm" />;
  }
  return <Token label="Unknown origin" size="sm" />;
}

/**
 * Unslop stat card: label, big tabular figure, comparison context.
 * Zero decorative icons, zero sparklines, zero gradients.
 */
export function StatMetric({
  label,
  value,
  comparison,
}: {
  label: string;
  value: string;
  comparison: string;
}) {
  return (
    <Card padding={4}>
      <Stack direction="vertical" gap={1.5}>
        <Text type="supporting" size="sm" color="secondary">
          {label}
        </Text>
        <Text type="display-3" size="2xl" weight="medium" hasTabularNumbers>
          {value}
        </Text>
        <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
          {comparison}
        </Text>
      </Stack>
    </Card>
  );
}

/**
 * Primary chart moment: Multi-engine citation & mention comparison.
 * Uses Astryx design tokens (no raw hex values), muted gridlines, tabular labels.
 */
export function EngineVisibilityChart({
  data,
}: {
  data: Array<{ engine: string; mentionRate: number; citationRate: number; observations: number }>;
}) {
  const formatted = data.map((d) => ({
    ...d,
    label: d.engine.replace(/_/g, ' '),
  }));

  return (
    <Card padding={5}>
      <Stack direction="vertical" gap={3}>
        <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
          <Stack direction="vertical" gap={0.5}>
            <Text type="large" size="lg" weight="medium">
              Engine mention and citation rates
            </Text>
            <Text type="supporting" size="sm" color="secondary">
              Grounded share across observed prompts by search surface
            </Text>
          </Stack>
          <Stack direction="horizontal" gap={2} align="center">
            <Token label="Mention rate %" size="sm" />
            <Token label="Citation rate %" size="sm" />
          </Stack>
        </Stack>
        <Divider />
        <Stack height={240} width="100%">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={formatted} margin={{ top: 8, right: 12, left: 0, bottom: 4 }} barGap={6}>
              <CartesianGrid strokeDasharray="2 4" vertical={false} stroke="var(--color-border)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: 'var(--color-text-secondary)' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fontSize: 11, fill: 'var(--color-text-secondary)' }}
                axisLine={false}
                tickLine={false}
                width={40}
              />
              <Tooltip
                cursor={{ fill: 'var(--color-background-muted)' }}
                contentStyle={{
                  background: 'var(--color-background-card)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 12,
                }}
              />
              <Bar dataKey="mentionRate" name="Mention rate %" fill="var(--color-data-gray-3)" isAnimationActive={false} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="citationRate" name="Citation rate %" fill="var(--color-data-orange-3)" isAnimationActive={false} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </Stack>
      </Stack>
    </Card>
  );
}

/**
 * Search Knowledge Graph entity & relation summary panel (Astryx-native).
 */
export function KnowledgeGraphPanel({
  graph,
}: {
  graph: {
    nodes: Array<{ id: string; type: string; label: string }>;
    edges: Array<{ from: string; to: string; relation: string; weight: number; provenance?: string }>;
    stats: { nodeCount: number; edgeCount: number; byType: Record<string, number> };
  };
}) {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  return (
    <Card padding={4}>
      <Stack direction="vertical" gap={3}>
        <Stack direction="vertical" gap={1.5}>
          <Stack direction="vertical" gap={0.5}>
            <Text type="large" size="base" weight="medium">
              Search knowledge graph
            </Text>
            <Text type="supporting" size="sm" color="secondary" hasTabularNumbers>
              {graph.stats.nodeCount} connected entities and {graph.stats.edgeCount} provenance edges
            </Text>
          </Stack>
          <Stack direction="horizontal" gap={1} wrap="wrap">
            {Object.entries(graph.stats.byType).map(([type, count]) => (
              <Token key={type} label={`${type.replace(/_/g, ' ')}: ${count}`} size="sm" />
            ))}
          </Stack>
        </Stack>
        <Divider />
        <Stack direction="vertical" gap={1.5}>
          {graph.edges.slice(0, 8).map((e, idx) => {
            const from = nodeById.get(e.from);
            const to = nodeById.get(e.to);
            return (
              <Stack key={`${e.from}-${e.to}-${idx}`} direction="horizontal" justify="between" align="center" gap={2}>
                <Text type="body" size="sm">
                  {from?.label ?? e.from} → {to?.label ?? e.to}
                </Text>
                <Text type="code" size="xsm" color="secondary">
                  {e.relation}{e.provenance ? ` · ${e.provenance}` : ''}
                </Text>
              </Stack>
            );
          })}
        </Stack>
      </Stack>
    </Card>
  );
}

/**
 * Clean line-by-line diff viewer for Content Studio approvals and rollbacks.
 */
export function DiffViewer({
  diff,
}: {
  diff: Array<{ type: 'unchanged' | 'added' | 'removed'; text: string }>;
}) {
  if (diff.length === 0) {
    return (
      <Text type="supporting" size="sm" color="secondary">
        Initial version with no prior baseline diff
      </Text>
    );
  }
  return (
    <Card padding={3}>
      <Stack direction="vertical" gap={0.5}>
        {diff.slice(0, 32).map((line, i) => (
          <Text
            key={i}
            type="code"
            size="xsm"
            color={line.type === 'added' ? 'accent' : line.type === 'removed' ? 'secondary' : 'primary'}
          >
            {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
            {line.text || ' '}
          </Text>
        ))}
      </Stack>
    </Card>
  );
}

/**
 * Astryx-native Markdown live preview renderer for the Visual Content Editor.
 * Zero raw HTML / div elements; renders headings, bullets, blockquotes, tables, and body cleanly.
 */
export function MarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split('\n');
  if (!markdown.trim()) {
    return (
      <Text type="supporting" size="sm" color="secondary">
        Start writing or insert a structured section using the toolbar above.
      </Text>
    );
  }
  return (
    <Stack direction="vertical" gap={2}>
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <Stack key={idx} height={4} />;
        if (line.startsWith('### ')) {
          return (
            <Text key={idx} type="large" size="base" weight="semibold">
              {line.slice(4)}
            </Text>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <Text key={idx} type="large" size="lg" weight="medium">
              {line.slice(3)}
            </Text>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <Text key={idx} type="display-3" size="xl" weight="medium">
              {line.slice(2)}
            </Text>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <Text key={idx} type="body" size="sm">
              • {line.slice(2)}
            </Text>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <Card key={idx} padding={2}>
              <Text type="supporting" size="sm" color="secondary">
                {line.slice(2)}
              </Text>
            </Card>
          );
        }
        if (line.startsWith('|')) {
          return (
            <Text key={idx} type="code" size="xsm" hasTabularNumbers>
              {line}
            </Text>
          );
        }
        return (
          <Text key={idx} type="body" size="sm">
            {line.replace(/\*\*(.+?)\*\*/g, '$1')}
          </Text>
        );
      })}
    </Stack>
  );
}
