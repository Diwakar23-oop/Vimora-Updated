import React from 'react';
import { AreaChart, Area, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface Insights {
  visitors: number;
  daily: { period: string; visitors: number; views: number; productViews: number; enquiries: number; orders: number; paid: number; delivered: number }[];
  popularProducts: { id: string; name: string; views: number }[];
}

export default function TrafficPanel({ insights }: { insights: Insights }) {
  const totals = insights.daily.reduce((output, day) => ({
    views: output.views + day.views, enquiries: output.enquiries + day.enquiries, orders: output.orders + day.orders,
    paid: output.paid + day.paid, delivered: output.delivered + day.delivered,
  }), { views: 0, enquiries: 0, orders: 0, paid: 0, delivered: 0 });
  return <div className="adm-grid-2 adm-insights">
    <section className="adm-card">
      <div className="adm-card-head"><div><h2>Store activity</h2><p>Page views, product visits and enquiries</p></div></div>
      {totals.views || totals.enquiries ? <ResponsiveContainer width="100%" height={245}>
        <AreaChart data={insights.daily}>
          <CartesianGrid strokeDasharray="3 4" stroke="#eadfd4" vertical={false} />
          <XAxis dataKey="period" minTickGap={24} tick={{ fontSize: 11 }} />
          <YAxis width={42} allowDecimals={false} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Area name="Page views" type="monotone" dataKey="views" stroke="#6e1229" fill="#f7e9ec" isAnimationActive={false} />
          <Area name="Product views" type="monotone" dataKey="productViews" stroke="#b88a47" fill="#f6eedf" isAnimationActive={false} />
          <Area name="Enquiries" type="monotone" dataKey="enquiries" stroke="#2f6b4f" fill="#e8f3ed" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer> : <p>No store activity in this period.</p>}
    </section>
    <section className="adm-card"><div className="adm-card-head"><h2>Store and sales activity</h2></div>
      <dl className="adm-metric-list">
        {[['Browser visits', insights.visitors], ['Page views', totals.views], ['Enquiries', totals.enquiries], ['Orders', totals.orders], ['Paid orders', totals.paid], ['Delivered orders', totals.delivered]]
          .map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
      </dl>
    </section>
    <section className="adm-card"><div className="adm-card-head"><h2>Most viewed products</h2></div>
      <dl className="adm-metric-list">{insights.popularProducts.map(row => <div key={row.id}><dt>{row.name}</dt><dd>{row.views}</dd></div>)}</dl>
      {!insights.popularProducts.length && <p>No product visits in this period.</p>}
    </section>
  </div>;
}
