import React, { useId } from 'react';
import { AreaChart, Area, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function SalesTrend({ rows, money }: { rows: { _id: string; sales: string }[]; money: (value: number) => string }) {
  const gradient = useId();
  if (!rows.length) return <p className="admin-empty-note">No verified sales in this period.</p>;
  const data = rows.map(row => ({ period: row._id, total: Number(row.sales) }));
  return <div aria-label="Captured sales trend" role="img" style={{ width: '100%', minWidth: 0 }}>
    <ResponsiveContainer width="100%" height={245}>
      <AreaChart data={data} margin={{ top: 14, right: 16, left: 0, bottom: 0 }}>
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7b1533" stopOpacity={.26} /><stop offset="100%" stopColor="#7b1533" stopOpacity={.015} />
        </linearGradient></defs>
        <CartesianGrid stroke="#efe6dc" strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#8b7a6e' }} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis tick={{ fontSize: 11, fill: '#8b7a6e' }} tickLine={false} axisLine={false} width={82} tickFormatter={money} />
        <Tooltip formatter={value => [money(Number(value)), 'Captured sales']} />
        <Area dataKey="total" type="monotone" fill={`url(#${gradient})`} stroke="#7b1533" strokeWidth={2} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}
