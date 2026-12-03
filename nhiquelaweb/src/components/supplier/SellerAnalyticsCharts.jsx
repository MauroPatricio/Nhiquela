import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  ComposedChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
} from 'recharts';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDownload, faExpandAlt, faTimes } from '@fortawesome/free-solid-svg-icons';

const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function formatCurrencyMT(value) {
  const num = Number(value) || 0;
  return `${num.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;
}

function formatAxisCompact(value) {
  const num = Number(value) || 0;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(0)}k`;
  return String(Math.round(num));
}

function truncateLabel(text, max = 20) {
  const str = String(text || '');
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

function normalizeMethod(rawMethod) {
  const raw = String(rawMethod || '').trim();
  const low = raw.toLowerCase();
  if (!raw || low.includes('numer') || low.includes('dinheiro') || low.includes('cash') || low.includes('entrega')) {
    return { name: 'Numerário (Entrega)', isElectronic: false };
  }
  if (low.includes('mpesa') || low.includes('m-pesa')) return { name: 'M-Pesa', isElectronic: true };
  if (low.includes('emola') || low.includes('e-mola') || low.includes('mola')) return { name: 'e-Mola', isElectronic: true };
  if (low.includes('wallet') || low.includes('carteira')) return { name: 'Carteira Nhiquela', isElectronic: true };
  if (low.includes('banco') || low.includes('bank') || low.includes('transf') || low.includes('card')) {
    return { name: 'Transferência / Cartão', isElectronic: true };
  }
  return { name: raw, isElectronic: true };
}

function buildFallbackAnalytics(orders = []) {
  const paymentMap = new Map();
  const productMap = new Map();
  const monthlyMap = new Map();
  const now = new Date();

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyMap.set(key, {
      key,
      label: `${MONTHS_PT[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`,
      previsto: 0,
      pago: 0,
      naoPago: 0,
      ordersCount: 0,
    });
  }

  let deliveredCount = 0;
  let inProgressCount = 0;
  let canceledCount = 0;
  let manualAmount = 0;
  let electronicAmount = 0;
  let totalRevenue = 0;
  let paidRevenue = 0;
  let unpaidRevenue = 0;

  orders.forEach((o) => {
    const amount = Number(o.itemsPrice || o.totalPrice) || 0;
    const isCanceled = Boolean(o.isCanceled) || ['Cancelado', 'Rejeitado'].includes(o.status);
    const isDelivered = Boolean(o.isDelivered) || ['Entregue', 'Finalizado'].includes(o.status);
    const isPaid = Boolean(o.isPaid) || isDelivered;

    if (isCanceled) canceledCount += 1;
    else if (isDelivered) deliveredCount += 1;
    else inProgressCount += 1;

    if (!isCanceled) {
      totalRevenue += amount;
      if (isPaid) paidRevenue += amount;
      else unpaidRevenue += amount;
    }

    const { name: methodName, isElectronic } = normalizeMethod(o.paymentMethod);
    const pm = paymentMap.get(methodName) || { name: methodName, amount: 0, count: 0, isElectronic };
    if (!isCanceled) {
      pm.amount += amount;
      if (isElectronic) electronicAmount += amount;
      else manualAmount += amount;
    }
    pm.count += 1;
    paymentMap.set(methodName, pm);

    const items = Array.isArray(o.orderItems) && o.orderItems.length > 0 ? o.orderItems : [{ name: 'Pedido Geral', price: amount, quantity: 1 }];
    items.forEach((it) => {
      const pName = String(it.name || it.nome || 'Produto').trim();
      const qty = Number(it.quantity || it.qty) || 1;
      const lineVal = ((Number(it.price) || 0) * qty) || (amount / items.length);
      const entry = productMap.get(pName) || { name: pName, paid: 0, unpaid: 0, total: 0, quantity: 0 };
      if (!isCanceled) {
        if (isPaid) entry.paid += lineVal;
        else entry.unpaid += lineVal;
        entry.total += lineVal;
        entry.quantity += qty;
      }
      productMap.set(pName, entry);
    });

    const created = new Date(o.createdAt || Date.now());
    const mKey = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
    if (!monthlyMap.has(mKey)) {
      monthlyMap.set(mKey, {
        key: mKey,
        label: `${MONTHS_PT[created.getMonth()]}/${String(created.getFullYear()).slice(-2)}`,
        previsto: 0,
        pago: 0,
        naoPago: 0,
        ordersCount: 0,
      });
    }
    const mEntry = monthlyMap.get(mKey);
    if (!isCanceled) {
      mEntry.previsto += amount;
      if (isPaid) mEntry.pago += amount;
      else mEntry.naoPago += amount;
    }
    mEntry.ordersCount += 1;
  });

  const totalOrders = orders.length;
  const deliveredPercent = totalOrders > 0 ? Math.round((deliveredCount / totalOrders) * 1000) / 10 : 0;
  const totalModality = manualAmount + electronicAmount;
  const manualPercent = totalModality > 0 ? Math.round((manualAmount / totalModality) * 1000) / 10 : 0;
  const electronicPercent = totalModality > 0 ? Math.round((electronicAmount / totalModality) * 1000) / 10 : 0;
  const monthlyEvolution = Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key)).slice(-12);

  return {
    summary: {
      totalOrders,
      totalRevenue,
      paidRevenue,
      unpaidRevenue,
      deliveredCount,
      inProgressCount,
      canceledCount,
      deliveredPercent,
    },
    byPaymentProvider: Array.from(paymentMap.values()).sort((a, b) => b.amount - a.amount),
    byProduct: Array.from(productMap.values()).sort((a, b) => b.total - a.total).slice(0, 8),
    statusBreakdown: [
      { name: 'Entregues', value: deliveredCount, color: '#EC4899' },
      { name: 'Em Curso', value: inProgressCount, color: '#0EA5E9' },
      { name: 'Cancelados', value: canceledCount, color: '#94A3B8' },
    ],
    modalityBreakdown: [
      { name: 'Numerário (Manual)', value: manualAmount, color: '#10B981' },
      { name: 'Pagamento Electrónico', value: electronicAmount, color: '#0EA5E9' },
    ],
    manualPercent,
    electronicPercent,
    monthlyEvolution,
    periodRange: monthlyEvolution.length
      ? `${monthlyEvolution[0].label} – ${monthlyEvolution[monthlyEvolution.length - 1].label}`
      : '',
  };
}

function downloadCsv(filename, headers, rows) {
  const escape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csv = ['\uFEFF' + headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function SellerAnalyticsCharts({ analyticsData, orders = [], loading = false }) {
  const [paymentFilter, setPaymentFilter] = useState('all'); // 'all' | 'electronic'
  const [productView, setProductView] = useState('bars'); // 'bars' | 'area'
  const [expandedChart, setExpandedChart] = useState(null); // 'payment' | 'products' | 'status' | 'modality' | 'evolution' | null

  const data = useMemo(() => {
    if (analyticsData && Array.isArray(analyticsData.byPaymentProvider)) {
      return analyticsData;
    }
    return buildFallbackAnalytics(orders);
  }, [analyticsData, orders]);

  const paymentRows = useMemo(() => {
    const list = data.byPaymentProvider || [];
    const filtered = paymentFilter === 'electronic' ? list.filter((x) => x.isElectronic) : list;
    return filtered.slice(0, 8).map((item) => ({
      ...item,
      shortName: truncateLabel(item.name, 22),
    }));
  }, [data.byPaymentProvider, paymentFilter]);

  const productRows = useMemo(() => {
    return (data.byProduct || []).map((item) => ({
      ...item,
      shortName: truncateLabel(item.name, 18),
    }));
  }, [data.byProduct]);

  const statusData = useMemo(() => {
    const list = (data.statusBreakdown || []).filter((s) => s.value > 0);
    return list.length > 0 ? list : [{ name: 'Sem pedidos', value: 1, color: '#E2E8F0', empty: true }];
  }, [data.statusBreakdown]);

  const modalityData = useMemo(() => {
    const list = (data.modalityBreakdown || []).filter((m) => m.value > 0);
    return list.length > 0 ? list : [{ name: 'Sem movimentos', value: 1, color: '#E2E8F0', empty: true }];
  }, [data.modalityBreakdown]);

  const cardStyle = {
    background: '#FFFFFF',
    border: '1px solid #E2E8F0',
    borderRadius: '18px',
    boxShadow: '0 4px 18px rgba(15, 23, 42, 0.04)',
    padding: '20px',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
  };

  const pillBtnStyle = (active) => ({
    border: '1px solid',
    borderColor: active ? '#10B981' : '#E2E8F0',
    backgroundColor: active ? '#10B981' : '#FFFFFF',
    color: active ? '#FFFFFF' : '#475569',
    fontWeight: 700,
    fontSize: '12px',
    padding: '4px 12px',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  });

  const iconBtnStyle = {
    border: 'none',
    background: 'transparent',
    color: '#94A3B8',
    padding: '4px 6px',
    cursor: 'pointer',
    fontSize: '13px',
  };

  const renderPaymentChart = (height = 290) => (
    paymentRows.length === 0 ? (
      <div className="d-flex align-items-center justify-content-center text-muted small" style={{ height }}>
        Sem transações registadas neste filtro.
      </div>
    ) : (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={paymentRows} layout="vertical" margin={{ top: 8, right: 115, left: 10, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F1F5F9" />
          <XAxis
            type="number"
            tickFormatter={formatAxisCompact}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="shortName"
            width={135}
            tick={{ fontSize: 11, fill: '#1E293B', fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(val) => [formatCurrencyMT(val), 'Volume']}
            contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }}
          />
          <Bar dataKey="amount" radius={[0, 8, 8, 0]} barSize={22}>
            {paymentRows.map((entry, idx) => (
              <Cell key={entry.name} fill={idx === 0 && !entry.isElectronic ? '#10B981' : '#0EA5E9'} />
            ))}
            <LabelList
              dataKey="amount"
              position="right"
              formatter={(v) => formatCurrencyMT(v)}
              style={{ fill: '#0F172A', fontSize: 11, fontWeight: 700 }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    )
  );

  const renderProductsChart = (height = 290) => (
    productRows.length === 0 ? (
      <div className="d-flex align-items-center justify-content-center text-muted small" style={{ height }}>
        Ainda não existem vendas por produto.
      </div>
    ) : productView === 'bars' ? (
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={productRows} layout="vertical" margin={{ top: 8, right: 24, left: 10, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#F1F5F9" />
          <XAxis
            type="number"
            tickFormatter={formatAxisCompact}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="shortName"
            width={130}
            tick={{ fontSize: 11, fill: '#1E293B', fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(val, name) => [formatCurrencyMT(val), name === 'paid' ? 'Pago (MT)' : 'Não Pago / Pendente (MT)']}
            contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }}
          />
          <Bar dataKey="paid" name="Pago (MT)" fill="#10B981" radius={[0, 6, 6, 0]} barSize={10} />
          <Bar dataKey="unpaid" name="Não Pago (MT)" fill="#F43F5E" radius={[0, 6, 6, 0]} barSize={10} />
        </BarChart>
      </ResponsiveContainer>
    ) : (
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={productRows} margin={{ top: 12, right: 20, left: 8, bottom: 8 }}>
          <defs>
            <linearGradient id="prodPaidGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="prodUnpaidGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#F43F5E" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#F43F5E" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
          <XAxis dataKey="shortName" tick={{ fontSize: 10, fill: '#64748B' }} />
          <YAxis tickFormatter={formatAxisCompact} tick={{ fontSize: 11, fill: '#64748B' }} />
          <Tooltip formatter={(val) => formatCurrencyMT(val)} />
          <Area type="monotone" dataKey="paid" name="Pago (MT)" stroke="#10B981" strokeWidth={2.5} fill="url(#prodPaidGrad)" />
          <Area type="monotone" dataKey="unpaid" name="Não Pago (MT)" stroke="#F43F5E" strokeWidth={2} fill="url(#prodUnpaidGrad)" />
        </AreaChart>
      </ResponsiveContainer>
    )
  );

  const renderStatusDonut = (height = 210) => (
    <div style={{ position: 'relative', height }}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={statusData}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="62%"
            outerRadius="86%"
            paddingAngle={statusData.length > 1 ? 3 : 0}
            stroke="none"
          >
            {statusData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          {!statusData[0]?.empty && (
            <Tooltip formatter={(val, name) => [`${val} pedidos`, name]} />
          )}
        </PieChart>
      </ResponsiveContainer>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <span style={{ fontSize: '20px', fontWeight: 800, color: '#EC4899' }}>
          {(data.summary?.deliveredPercent ?? 0).toFixed(1).replace('.', ',')}%
        </span>
        <span style={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>Entregues</span>
      </div>
    </div>
  );

  const renderModalityDonut = (height = 210) => (
    <div style={{ position: 'relative', height }}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={modalityData}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="62%"
            outerRadius="86%"
            paddingAngle={modalityData.length > 1 ? 3 : 0}
            stroke="none"
          >
            {modalityData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          {!modalityData[0]?.empty && (
            <Tooltip formatter={(val, name) => [formatCurrencyMT(val), name]} />
          )}
        </PieChart>
      </ResponsiveContainer>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <span style={{ fontSize: '19px', fontWeight: 800, color: '#0EA5E9' }}>
          {(data.electronicPercent ?? 0).toFixed(1).replace('.', ',')}%
        </span>
        <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Electrónico</span>
      </div>
    </div>
  );

  const renderEvolutionChart = (height = 235) => (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data.monthlyEvolution || []} margin={{ top: 12, right: 16, left: 0, bottom: 4 }}>
        <defs>
          <linearGradient id="evoPaidFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
            <stop offset="95%" stopColor="#10B981" stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
        <YAxis tickFormatter={formatAxisCompact} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
        <Tooltip
          formatter={(val, name) => [formatCurrencyMT(val), name]}
          contentStyle={{ borderRadius: 12, border: '1px solid #E2E8F0', fontSize: 12 }}
        />
        <Area
          type="monotone"
          dataKey="pago"
          name="Pago (MT)"
          stroke="#10B981"
          strokeWidth={2.5}
          fill="url(#evoPaidFill)"
          dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#10B981', strokeWidth: 2 }}
        />
        <Line
          type="monotone"
          dataKey="previsto"
          name="Previsto (MT)"
          stroke="#0EA5E9"
          strokeWidth={2}
          strokeDasharray="6 4"
          dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#0EA5E9', strokeWidth: 2 }}
        />
        <Line
          type="monotone"
          dataKey="naoPago"
          name="Não Pago (MT)"
          stroke="#F43F5E"
          strokeWidth={2}
          dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#F43F5E', strokeWidth: 2 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );

  const exportChart = (key) => {
    if (key === 'payment') {
      downloadCsv(
        'seller-metodos-pagamento.csv',
        ['Método', 'Volume (MT)', 'Pedidos', 'Electrónico'],
        paymentRows.map((r) => [r.name, r.amount, r.count, r.isElectronic ? 'Sim' : 'Não'])
      );
    } else if (key === 'products') {
      downloadCsv(
        'seller-vendas-por-produto.csv',
        ['Produto', 'Pago (MT)', 'Não Pago (MT)', 'Total (MT)', 'Quantidade'],
        productRows.map((r) => [r.name, r.paid, r.unpaid, r.total, r.quantity])
      );
    } else if (key === 'status') {
      downloadCsv(
        'seller-estado-pedidos.csv',
        ['Estado', 'Pedidos'],
        (data.statusBreakdown || []).map((r) => [r.name, r.value])
      );
    } else if (key === 'modality') {
      downloadCsv(
        'seller-modalidade-pagamento.csv',
        ['Modalidade', 'Volume (MT)'],
        (data.modalityBreakdown || []).map((r) => [r.name, r.value])
      );
    } else if (key === 'evolution') {
      downloadCsv(
        'seller-evolucao-mensal.csv',
        ['Mês', 'Previsto (MT)', 'Pago (MT)', 'Não Pago (MT)', 'Pedidos'],
        (data.monthlyEvolution || []).map((r) => [r.label, r.previsto, r.pago, r.naoPago, r.ordersCount])
      );
    }
  };

  if (loading && !orders.length && !analyticsData) {
    return (
      <div className="card border-0 shadow-sm rounded-4 bg-white p-5 text-center text-muted">
        A carregar painel analítico da loja...
      </div>
    );
  }

  return (
    <div style={{ backgroundColor: '#F1F5F9', padding: '16px', borderRadius: '20px' }}>
      {/* Linha 1: 2 gráficos largos */}
      <div className="row g-3 mb-3">
        <div className="col-12 col-xl-6">
          <div style={cardStyle}>
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <h6 className="fw-bold text-dark m-0" style={{ fontSize: '15px' }}>Por Método de Pagamento</h6>
              <div className="d-flex align-items-center gap-2">
                <button type="button" style={pillBtnStyle(paymentFilter === 'all')} onClick={() => setPaymentFilter('all')}>
                  Todos
                </button>
                <button type="button" style={pillBtnStyle(paymentFilter === 'electronic')} onClick={() => setPaymentFilter('electronic')}>
                  Electrónicos
                </button>
                <button type="button" style={iconBtnStyle} title="Exportar CSV" onClick={() => exportChart('payment')}>
                  <FontAwesomeIcon icon={faDownload} />
                </button>
                <button type="button" style={iconBtnStyle} title="Ampliar gráfico" onClick={() => setExpandedChart('payment')}>
                  <FontAwesomeIcon icon={faExpandAlt} />
                </button>
              </div>
            </div>
            {renderPaymentChart(290)}
          </div>
        </div>

        <div className="col-12 col-xl-6">
          <div style={cardStyle}>
            <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
              <h6 className="fw-bold text-dark m-0" style={{ fontSize: '15px' }}>Por Produto (Top Vendas)</h6>
              <div className="d-flex align-items-center gap-2">
                <button type="button" style={pillBtnStyle(productView === 'bars')} onClick={() => setProductView('bars')}>
                  Barras
                </button>
                <button type="button" style={pillBtnStyle(productView === 'area')} onClick={() => setProductView('area')}>
                  Áreas
                </button>
                <button type="button" style={iconBtnStyle} title="Exportar CSV" onClick={() => exportChart('products')}>
                  <FontAwesomeIcon icon={faDownload} />
                </button>
                <button type="button" style={iconBtnStyle} title="Ampliar gráfico" onClick={() => setExpandedChart('products')}>
                  <FontAwesomeIcon icon={faExpandAlt} />
                </button>
              </div>
            </div>
            <div className="d-flex justify-content-center align-items-center gap-3 mb-2" style={{ fontSize: '12px', color: '#475569' }}>
              <span className="d-inline-flex align-items-center gap-1">
                <span style={{ width: 18, height: 9, borderRadius: 4, backgroundColor: '#10B981', display: 'inline-block' }} /> Pago (MT)
              </span>
              <span className="d-inline-flex align-items-center gap-1">
                <span style={{ width: 18, height: 9, borderRadius: 4, backgroundColor: '#F43F5E', display: 'inline-block' }} /> Não Pago (MT)
              </span>
            </div>
            {renderProductsChart(268)}
          </div>
        </div>
      </div>

      {/* Linha 2: 2 donuts + evolução */}
      <div className="row g-3">
        <div className="col-12 col-md-6 col-xl-3">
          <div style={cardStyle}>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold text-dark m-0" style={{ fontSize: '15px' }}>Estado dos Pedidos</h6>
              <div className="d-flex align-items-center gap-1">
                <button type="button" style={iconBtnStyle} title="Exportar CSV" onClick={() => exportChart('status')}>
                  <FontAwesomeIcon icon={faDownload} />
                </button>
                <button type="button" style={iconBtnStyle} title="Ampliar gráfico" onClick={() => setExpandedChart('status')}>
                  <FontAwesomeIcon icon={faExpandAlt} />
                </button>
              </div>
            </div>
            {renderStatusDonut(205)}
            <div className="d-flex flex-wrap justify-content-center gap-3 mt-2" style={{ fontSize: '12px', color: '#334155' }}>
              {(data.statusBreakdown || []).map((item) => (
                <span key={item.name} className="d-inline-flex align-items-center gap-1">
                  <span style={{ width: 14, height: 8, borderRadius: 4, backgroundColor: item.color, display: 'inline-block' }} />
                  {item.name} ({item.value})
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="col-12 col-md-6 col-xl-3">
          <div style={cardStyle}>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold text-dark m-0" style={{ fontSize: '15px' }}>Modalidade</h6>
              <div className="d-flex align-items-center gap-1">
                <button type="button" style={iconBtnStyle} title="Exportar CSV" onClick={() => exportChart('modality')}>
                  <FontAwesomeIcon icon={faDownload} />
                </button>
                <button type="button" style={iconBtnStyle} title="Ampliar gráfico" onClick={() => setExpandedChart('modality')}>
                  <FontAwesomeIcon icon={faExpandAlt} />
                </button>
              </div>
            </div>
            {renderModalityDonut(205)}
            <div className="d-flex flex-column align-items-start gap-1 mt-2 mx-auto" style={{ fontSize: '12px', color: '#334155' }}>
              {(data.modalityBreakdown || []).map((item) => (
                <span key={item.name} className="d-inline-flex align-items-center gap-2">
                  <span style={{ width: 16, height: 8, borderRadius: 4, backgroundColor: item.color, display: 'inline-block' }} />
                  {item.name}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="col-12 col-xl-6">
          <div style={cardStyle}>
            <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2">
                <h6 className="fw-bold text-dark m-0" style={{ fontSize: '15px' }}>Evolução Mensal</h6>
                {Boolean(data.periodRange) && (
                  <span
                    style={{
                      backgroundColor: '#ECFDF5',
                      color: '#059669',
                      border: '1px solid #A7F3D0',
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '6px',
                    }}
                  >
                    {data.periodRange}
                  </span>
                )}
              </div>
              <div className="d-flex align-items-center gap-1">
                <button type="button" style={iconBtnStyle} title="Exportar CSV" onClick={() => exportChart('evolution')}>
                  <FontAwesomeIcon icon={faDownload} />
                </button>
                <button type="button" style={iconBtnStyle} title="Ampliar gráfico" onClick={() => setExpandedChart('evolution')}>
                  <FontAwesomeIcon icon={faExpandAlt} />
                </button>
              </div>
            </div>

            <div className="d-flex justify-content-center align-items-center gap-3 mb-2 flex-wrap" style={{ fontSize: '12px', color: '#475569' }}>
              <span className="d-inline-flex align-items-center gap-1">
                <span style={{ width: 16, borderTop: '2px dashed #0EA5E9', display: 'inline-block' }} /> Previsto (MT)
              </span>
              <span className="d-inline-flex align-items-center gap-1">
                <span style={{ width: 14, height: 3, backgroundColor: '#10B981', display: 'inline-block' }} /> Pago (MT)
              </span>
              <span className="d-inline-flex align-items-center gap-1">
                <span style={{ width: 14, height: 3, backgroundColor: '#F43F5E', display: 'inline-block' }} /> Não Pago (MT)
              </span>
            </div>
            {renderEvolutionChart(225)}
          </div>
        </div>
      </div>

      {/* Modal de ecrã completo */}
      {expandedChart && (
        <div className="modal d-block" style={{ backgroundColor: 'rgba(15, 23, 42, 0.72)', zIndex: 1070 }}>
          <div className="modal-dialog modal-xl modal-dialog-centered">
            <div className="modal-content border-0 rounded-4 p-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="fw-bold text-dark m-0">
                  {expandedChart === 'payment' && 'Por Método de Pagamento'}
                  {expandedChart === 'products' && 'Por Produto (Top Vendas)'}
                  {expandedChart === 'status' && 'Estado dos Pedidos'}
                  {expandedChart === 'modality' && 'Modalidade de Pagamento'}
                  {expandedChart === 'evolution' && `Evolução Mensal (${data.periodRange || ''})`}
                </h5>
                <button type="button" className="btn btn-light rounded-circle" onClick={() => setExpandedChart(null)}>
                  <FontAwesomeIcon icon={faTimes} />
                </button>
              </div>
              {expandedChart === 'payment' && renderPaymentChart(440)}
              {expandedChart === 'products' && renderProductsChart(440)}
              {expandedChart === 'status' && renderStatusDonut(380)}
              {expandedChart === 'modality' && renderModalityDonut(380)}
              {expandedChart === 'evolution' && renderEvolutionChart(440)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
