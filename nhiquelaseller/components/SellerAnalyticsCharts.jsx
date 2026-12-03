import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import api from '../hooks/createConnectionApi';

const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function formatMT(value) {
  const num = Number(value) || 0;
  return `${num.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;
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

function buildLocalAnalytics(orders = []) {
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

  orders.forEach((o) => {
    const amount = Number(o.itemsPrice || o.totalPrice) || 0;
    const isCanceled = Boolean(o.isCanceled) || ['Cancelado', 'Rejeitado'].includes(o.status);
    const isDelivered = Boolean(o.isDelivered) || ['Entregue', 'Finalizado'].includes(o.status);
    const isPaid = Boolean(o.isPaid) || isDelivered;

    if (isCanceled) canceledCount += 1;
    else if (isDelivered) deliveredCount += 1;
    else inProgressCount += 1;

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
  const electronicPercent = totalModality > 0 ? Math.round((electronicAmount / totalModality) * 1000) / 10 : 0;
  const monthlyEvolution = Array.from(monthlyMap.values()).sort((a, b) => a.key.localeCompare(b.key)).slice(-12);

  return {
    summary: { totalOrders, deliveredPercent },
    byPaymentProvider: Array.from(paymentMap.values()).sort((a, b) => b.amount - a.amount),
    byProduct: Array.from(productMap.values()).sort((a, b) => b.total - a.total).slice(0, 6),
    statusBreakdown: [
      { name: 'Entregues', value: deliveredCount, color: '#EC4899' },
      { name: 'Em Curso', value: inProgressCount, color: '#0EA5E9' },
      { name: 'Cancelados', value: canceledCount, color: '#94A3B8' },
    ],
    modalityBreakdown: [
      { name: 'Numerário (Manual)', value: manualAmount, color: '#10B981' },
      { name: 'Pagamento Electrónico', value: electronicAmount, color: '#0EA5E9' },
    ],
    electronicPercent,
    monthlyEvolution,
    periodRange: monthlyEvolution.length
      ? `${monthlyEvolution[0].label} – ${monthlyEvolution[monthlyEvolution.length - 1].label}`
      : '',
  };
}

function SvgDonut({ segments, centerValue, centerLabel, centerColor }) {
  const size = 122;
  const strokeWidth = 17;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const activeSegments = segments.filter((s) => Number(s.value) > 0);
  const total = activeSegments.reduce((acc, s) => acc + Number(s.value), 0);

  let cumulative = 0;

  return (
    <View style={styles.donutWrap}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
          fill="none"
        />
        {total > 0 &&
          activeSegments.map((seg) => {
            const fraction = Number(seg.value) / total;
            const dashLength = Math.max(2, fraction * circumference - (activeSegments.length > 1 ? 3 : 0));
            const rotation = -90 + (cumulative / total) * 360;
            cumulative += Number(seg.value);
            return (
              <Circle
                key={seg.name}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeLinecap="round"
                fill="none"
                originX={size / 2}
                originY={size / 2}
                rotation={rotation}
              />
            );
          })}
      </Svg>
      <View style={styles.donutCenter}>
        <Text style={[styles.donutPercent, { color: centerColor }]}>{centerValue}</Text>
        <Text style={styles.donutSub}>{centerLabel}</Text>
      </View>
    </View>
  );
}

function buildLinePath(points) {
  if (!points.length) return '';
  return points.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
}

function EvolutionSvg({ series }) {
  const width = 300;
  const height = 148;
  const padX = 14;
  const padTop = 14;
  const padBottom = 18;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const data = series && series.length ? series : [{ label: '-', previsto: 0, pago: 0, naoPago: 0 }];
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(Number(d.previsto) || 0, Number(d.pago) || 0, Number(d.naoPago) || 0))
  );

  const mapPoints = (field) =>
    data.map((d, idx) => {
      const ratioX = data.length > 1 ? idx / (data.length - 1) : 0.5;
      const ratioY = (Number(d[field]) || 0) / maxVal;
      return {
        x: padX + ratioX * plotW,
        y: padTop + (1 - ratioY) * plotH,
      };
    });

  const pagoPts = mapPoints('pago');
  const previstoPts = mapPoints('previsto');
  const naoPagoPts = mapPoints('naoPago');

  const pagoLine = buildLinePath(pagoPts);
  const pagoArea = pagoPts.length
    ? `${pagoLine} L ${pagoPts[pagoPts.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${pagoPts[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
    : '';

  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <SvgGradient id="mobilePaidFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
            <Stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
          </SvgGradient>
        </Defs>
        {[0.25, 0.5, 0.75, 1].map((frac) => {
          const y = padTop + frac * plotH;
          return <Line key={frac} x1={padX} y1={y} x2={width - padX} y2={y} stroke="#F1F5F9" strokeWidth="1" />;
        })}
        {pagoArea ? <Path d={pagoArea} fill="url(#mobilePaidFill)" /> : null}
        <Path d={buildLinePath(previstoPts)} stroke="#0EA5E9" strokeWidth="2" strokeDasharray="5 4" fill="none" />
        <Path d={pagoLine} stroke="#10B981" strokeWidth="2.5" fill="none" />
        <Path d={buildLinePath(naoPagoPts)} stroke="#F43F5E" strokeWidth="2" fill="none" />
        {pagoPts.map((p, idx) => (
          <Circle key={`p-${idx}`} cx={p.x} cy={p.y} r="3" fill="#FFFFFF" stroke="#10B981" strokeWidth="1.8" />
        ))}
      </Svg>
      <View style={styles.axisLabelsRow}>
        <Text style={styles.axisLabel}>{data[0]?.label}</Text>
        <Text style={styles.axisLabel}>{data[Math.floor(data.length / 2)]?.label}</Text>
        <Text style={styles.axisLabel}>{data[data.length - 1]?.label}</Text>
      </View>
    </View>
  );
}

export default function SellerAnalyticsCharts({ token, orders = [] }) {
  const [remoteData, setRemoteData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [paymentFilter, setPaymentFilter] = useState('all'); // 'all' | 'electronic'
  const [productView, setProductView] = useState('bars'); // 'bars' | 'area'

  useEffect(() => {
    if (!token) return;
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await api.get('/stats/seller-analytics', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (active && res.data) {
          setRemoteData(res.data);
        }
      } catch {
        // Fallback local via orders
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, orders.length]);

  const data = useMemo(() => {
    if (remoteData && Array.isArray(remoteData.byPaymentProvider)) {
      return remoteData;
    }
    return buildLocalAnalytics(orders);
  }, [remoteData, orders]);

  const paymentRows = useMemo(() => {
    const list = data.byPaymentProvider || [];
    const filtered = paymentFilter === 'electronic' ? list.filter((x) => x.isElectronic) : list;
    return filtered.slice(0, 6);
  }, [data.byPaymentProvider, paymentFilter]);

  const maxPayment = Math.max(1, ...paymentRows.map((p) => Number(p.amount) || 0));
  const productRows = (data.byProduct || []).slice(0, 6);
  const maxProduct = Math.max(1, ...productRows.map((p) => Math.max(Number(p.paid) || 0, Number(p.unpaid) || 0)));

  return (
    <View style={styles.wrapper}>
      {loading && !remoteData && (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color="#7F00FF" />
          <Text style={styles.loadingText}>A atualizar indicadores da loja...</Text>
        </View>
      )}

      {/* Card 1: Por Método de Pagamento */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Por Método de Pagamento</Text>
          <View style={styles.pillGroup}>
            <TouchableOpacity
              onPress={() => setPaymentFilter('all')}
              style={[styles.pillBtn, paymentFilter === 'all' && styles.pillBtnActive]}
            >
              <Text style={[styles.pillText, paymentFilter === 'all' && styles.pillTextActive]}>Todos</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPaymentFilter('electronic')}
              style={[styles.pillBtn, paymentFilter === 'electronic' && styles.pillBtnActive]}
            >
              <Text style={[styles.pillText, paymentFilter === 'electronic' && styles.pillTextActive]}>Electrónicos</Text>
            </TouchableOpacity>
          </View>
        </View>

        {paymentRows.length === 0 ? (
          <Text style={styles.emptyCardText}>Sem transações registadas neste filtro.</Text>
        ) : (
          paymentRows.map((item, idx) => {
            const widthPct = Math.max(4, Math.round(((Number(item.amount) || 0) / maxPayment) * 100));
            const barColor = idx === 0 && !item.isElectronic ? '#10B981' : '#0EA5E9';
            return (
              <View key={item.name} style={styles.barItem}>
                <View style={styles.barLabelRow}>
                  <Text style={styles.barName} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.barValue}>{formatMT(item.amount)}</Text>
                </View>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${widthPct}%`, backgroundColor: barColor }]} />
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Card 2: Por Produto */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Por Produto (Top Vendas)</Text>
          <View style={styles.pillGroup}>
            <TouchableOpacity
              onPress={() => setProductView('bars')}
              style={[styles.pillBtn, productView === 'bars' && styles.pillBtnActive]}
            >
              <Text style={[styles.pillText, productView === 'bars' && styles.pillTextActive]}>Barras</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setProductView('area')}
              style={[styles.pillBtn, productView === 'area' && styles.pillBtnActive]}
            >
              <Text style={[styles.pillText, productView === 'area' && styles.pillTextActive]}>Áreas</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: '#10B981' }]} />
            <Text style={styles.legendText}>Pago (MT)</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: '#F43F5E' }]} />
            <Text style={styles.legendText}>Não Pago (MT)</Text>
          </View>
        </View>

        {productRows.length === 0 ? (
          <Text style={styles.emptyCardText}>Ainda não existem vendas por produto.</Text>
        ) : productView === 'bars' ? (
          productRows.map((prod) => {
            const paidPct = Math.max(prod.paid > 0 ? 4 : 0, Math.round(((Number(prod.paid) || 0) / maxProduct) * 100));
            const unpaidPct = Math.max(prod.unpaid > 0 ? 4 : 0, Math.round(((Number(prod.unpaid) || 0) / maxProduct) * 100));
            return (
              <View key={prod.name} style={styles.barItem}>
                <View style={styles.barLabelRow}>
                  <Text style={styles.barName} numberOfLines={1}>{prod.name}</Text>
                  <Text style={styles.barValue}>{formatMT(prod.total)}</Text>
                </View>
                <View style={styles.dualTrackWrap}>
                  {paidPct > 0 && <View style={[styles.thinBar, { width: `${paidPct}%`, backgroundColor: '#10B981' }]} />}
                  {unpaidPct > 0 && <View style={[styles.thinBar, { width: `${unpaidPct}%`, backgroundColor: '#F43F5E' }]} />}
                </View>
              </View>
            );
          })
        ) : (
          <EvolutionSvg
            series={productRows.map((p) => ({
              label: p.name.slice(0, 8),
              previsto: p.total,
              pago: p.paid,
              naoPago: p.unpaid,
            }))}
          />
        )}
      </View>

      {/* Cards 3 & 4: Donuts lado a lado */}
      <View style={styles.twoColRow}>
        <View style={[styles.card, styles.halfCard]}>
          <Text style={styles.cardTitle}>Estado Pedidos</Text>
          <SvgDonut
            segments={data.statusBreakdown || []}
            centerValue={`${(data.summary?.deliveredPercent ?? 0).toFixed(1).replace('.', ',')}%`}
            centerLabel="Entregues"
            centerColor="#EC4899"
          />
          <View style={styles.donutLegendList}>
            {(data.statusBreakdown || []).map((item) => (
              <View key={item.name} style={styles.legendItem}>
                <View style={[styles.legendSwatch, { backgroundColor: item.color }]} />
                <Text style={styles.legendSmallText}>{item.name} ({item.value})</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={[styles.card, styles.halfCard]}>
          <Text style={styles.cardTitle}>Modalidade</Text>
          <SvgDonut
            segments={data.modalityBreakdown || []}
            centerValue={`${(data.electronicPercent ?? 0).toFixed(1).replace('.', ',')}%`}
            centerLabel="Electrónico"
            centerColor="#0EA5E9"
          />
          <View style={styles.donutLegendList}>
            {(data.modalityBreakdown || []).map((item) => (
              <View key={item.name} style={styles.legendItem}>
                <View style={[styles.legendSwatch, { backgroundColor: item.color }]} />
                <Text style={styles.legendSmallText} numberOfLines={1}>{item.name}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Card 5: Evolução Mensal */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Evolução Mensal</Text>
          {Boolean(data.periodRange) && (
            <View style={styles.periodBadge}>
              <Text style={styles.periodBadgeText}>{data.periodRange}</Text>
            </View>
          )}
        </View>

        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: '#0EA5E9' }]} />
            <Text style={styles.legendText}>Previsto</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: '#10B981' }]} />
            <Text style={styles.legendText}>Pago</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: '#F43F5E' }]} />
            <Text style={styles.legendText}>Não Pago</Text>
          </View>
        </View>

        <EvolutionSvg series={data.monthlyEvolution || []} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 12,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  pillGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  pillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  pillBtnActive: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  barItem: {
    marginBottom: 10,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  barName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
  barValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  barTrack: {
    height: 10,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 6,
  },
  dualTrackWrap: {
    gap: 3,
  },
  thinBar: {
    height: 7,
    borderRadius: 4,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
    marginBottom: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendSwatch: {
    width: 12,
    height: 7,
    borderRadius: 3,
  },
  legendText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '600',
  },
  legendSmallText: {
    fontSize: 10,
    color: '#334155',
    fontWeight: '600',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCard: {
    flex: 1,
    alignItems: 'center',
    padding: 12,
  },
  donutWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutPercent: {
    fontSize: 16,
    fontWeight: '800',
  },
  donutSub: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  donutLegendList: {
    width: '100%',
    gap: 4,
    marginTop: 4,
  },
  periodBadge: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  periodBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  axisLabelsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 2,
  },
  axisLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  emptyCardText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 14,
  },
});
