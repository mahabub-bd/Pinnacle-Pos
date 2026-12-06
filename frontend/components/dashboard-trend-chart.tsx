'use client';

import { formatTaka } from '@/lib/format';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface TrendPoint {
  /** Short axis label, e.g. "06". */
  day: string;
  /** Full label shown in the tooltip, e.g. "06 Dec". */
  label: string;
  sales: number;
  profit: number;
  expenses: number;
  orders: number;
}

export type TrendMode = 'revenue' | 'orders';

/**
 * Split out of the dashboard for bundle reasons: recharts is ~439 KB, roughly
 * four times the size of the dashboard's own code, and the chart sits below the
 * fold. The dashboard pulls this in with `next/dynamic` + `ssr: false` so the
 * recharts chunk never lands in the initial page payload.
 *
 * `ssr: false` is only valid because the dashboard is itself a Client Component.
 */
export default function DashboardTrendChart({
  points,
  trendMode,
}: {
  points: TrendPoint[];
  trendMode: TrendMode;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={points}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barCategoryGap="22%"
        barGap={2}
      >
        <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={{ stroke: 'var(--line)' }}
          tick={{ fill: 'var(--fg-3)', fontSize: 10, fontFamily: 'var(--font-mono, monospace)' }}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={56}
          tick={{ fill: 'var(--fg-3)', fontSize: 10 }}
          tickFormatter={(v: number) => (trendMode === 'orders' ? String(v) : formatTaka(v * 100))}
        />
        <Tooltip
          cursor={{ fill: 'var(--surface-3)' }}
          contentStyle={{
            background: 'var(--surface-2)',
            border: '1px solid var(--line)',
            borderRadius: 6,
            fontSize: 12,
            color: 'var(--fg)',
          }}
          formatter={(value, name) => {
            const n = Number(value ?? 0);
            if (trendMode === 'orders') return [`${n} orders`, 'Orders'];
            return [formatTaka(n * 100), String(name)];
          }}
          labelFormatter={(_, payload) => {
            const row = payload?.[0]?.payload as { label?: string } | undefined;
            return row?.label ?? '';
          }}
        />
        {trendMode === 'revenue' ? (
          <>
            <Legend
              verticalAlign="top"
              align="left"
              iconType="square"
              iconSize={9}
              wrapperStyle={{ fontSize: 11, color: 'var(--fg-3)', paddingBottom: 8 }}
            />
            <Bar dataKey="sales" name="Net Sales" fill="var(--accent)" radius={[4, 4, 0, 0]} />
            <Bar dataKey="profit" name="Gross Profit" fill="var(--accent-bright)" radius={[4, 4, 0, 0]} />
            <Bar dataKey="expenses" name="Expenses" fill="var(--danger)" radius={[4, 4, 0, 0]} />
          </>
        ) : (
          <Bar dataKey="orders" name="Orders" fill="var(--accent)" radius={[4, 4, 0, 0]} />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
