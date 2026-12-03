import express from 'express';
import expressAsyncHandler from 'express-async-handler';
import mongoose from 'mongoose';
import Province from '../models/ProvinceModel.js';
import User from '../models/UserModel.js';
import Order from '../models/OrderModel.js';
import Provider from '../models/ProviderModel.js';
import RequestService from '../models/RequestServiceModel.js';
import Transaction from '../models/TransactionModel.js';
import ImportRequest from '../modules/import/models/ImportRequestModel.js';
import { isAuth } from '../utils.js';

const statsRouter = express.Router();

statsRouter.get(
  '/landing',
  expressAsyncHandler(async (req, res) => {
    const provincesCount = await Province.countDocuments({ isActive: true });
    const clientsCount = await User.countDocuments({ isSeller: false, isDeliveryMan: false, isAdmin: false });

    res.send({
      provinces: provincesCount || 11,
      cities: 38, // Placeholder para cidades
      clients: clientsCount || 0,
    });
  })
);


statsRouter.get(
  '/financial',
  expressAsyncHandler(async (req, res) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay());
    
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    // Fetch orders (products)
    const orders = await Order.find({ isPaid: true, deleted: false });
    // Fetch deliveries
    const deliveries = await RequestService.find({ isPaid: true, deleted: false });

    let receitaHoje = 0;
    let receitaSemana = 0;
    let receitaMes = 0;
    let lucroEstimado = 0;
    let numServicosConcluídos = 0;
    
    const motoristasRanking = {};
    const receitaPorServico = {};

    const processRecord = (record, dateField, priceField, taxField, isDelivery) => {
      const recordDate = new Date(record[dateField] || record.createdAt);
      const price = Number(record[priceField]) || 0;
      const tax = Number(taxField) || 0;
      
      const isFinalized = record.status === 'Entregue' || 
                          record.status === 'Finalizado' || 
                          record.isDelivered || 
                          record.status === 'delivered';

      if (isFinalized) {
        // Receita
        if (recordDate >= today) receitaHoje += price;
        if (recordDate >= startOfWeek) receitaSemana += price;
        if (recordDate >= startOfMonth) receitaMes += price;

        lucroEstimado += tax;
        numServicosConcluídos++;

        // Ranking
        if (record.deliveryman && record.deliveryman.id) {
          const dId = record.deliveryman.id.toString();
          if (!motoristasRanking[dId]) {
            motoristasRanking[dId] = {
              id: dId,
              name: record.deliveryman.name || 'Desconhecido',
              receita: 0,
              viagens: 0
            };
          }
          motoristasRanking[dId].receita += price;
          motoristasRanking[dId].viagens += 1;
        }

        // Receita por Servico
        const servicoType = isDelivery ? (record.transportType || 'Entrega/Transporte') : 'Ecommerce/Produtos';
        if (!receitaPorServico[servicoType]) receitaPorServico[servicoType] = 0;
        receitaPorServico[servicoType] += price;
      }
    };

    orders.forEach(o => processRecord(o, 'paidAt', 'totalPrice', o.siteTax || 0, false));
    deliveries.forEach(d => {
      let profit = 0;
      // 1. Usar a comissao real oficial gravada no aceite do servico (Nova Regra)
      if (d.platformCommission !== undefined && d.platformCommission !== null) {
        profit = d.platformCommission;
      } 
      // 2. Legacy fallback
      else if (d.deliveryPrice && d.deliveryman && d.deliveryman.pricetopay) {
        profit = d.deliveryPrice - d.deliveryman.pricetopay;
        if (profit < 0) profit = 0;
      } 
      // 3. Fallback genérico (15% por omissao)
      else {
        profit = (d.deliveryPrice || 0) * 0.15; 
      }
      
      processRecord(d, 'paidAt', 'deliveryPrice', profit, true);
    });

    const motoristasAtivos = await User.countDocuments({ isDeliveryMan: true, status: { $in: ['Dispon�vel', 'Em Entrega'] } });
    const clientesAtivos = await User.countDocuments({ isDeliveryMan: false, isSeller: false });

    // Formatting ranking
    const ranking = Object.values(motoristasRanking).sort((a, b) => b.receita - a.receita).slice(0, 10);
    
    // Format services
    const servicos = Object.keys(receitaPorServico).map(name => ({
      name,
      value: receitaPorServico[name]
    }));

    const isFinalized = r => r.status === 'Entregue' || r.status === 'Finalizado' || r.isDelivered || r.status === 'delivered';
    const receitaTotal = orders.filter(isFinalized).reduce((sum, o) => sum + (o.totalPrice || 0), 0) + 
                         deliveries.filter(isFinalized).reduce((sum, d) => sum + (d.deliveryPrice || 0), 0);
    const ticketMedioReal = numServicosConcluídos > 0 ? receitaTotal / numServicosConcluídos : 0;

    res.send({
      receitaHoje,
      receitaSemana,
      receitaMes,
      lucroEstimado,
      numServicosConcluídos,
      ticketMedio: ticketMedioReal,
      comissaoArrecadada: lucroEstimado, // Usando o mesmo valor de lucro estimado para simplificar
      motoristasAtivos,
      clientesAtivos,
      rankingMotoristas: ranking,
      receitaPorServico: servicos
    });
  })
);
statsRouter.get(
  '/admin-badges',
  expressAsyncHandler(async (req, res) => {
    let pendingRecharges = 0;
    let pendingDrivers = 0;
    let pendingOrders = 0;
    let pendingSellers = 0;
    let pendingProviders = 0;

    try {
      pendingRecharges = await Transaction.countDocuments({ status: 'pendente', type: 'credit' });
    } catch (e) { console.error('Error counting pendingRecharges:', e.message); }

    try {
      pendingDrivers = await User.countDocuments({ isDeliveryMan: true, status: 'Pendente', isDeleted: { $ne: true } });
    } catch (e) { console.error('Error counting pendingDrivers:', e.message); }

    try {
      pendingOrders = await Order.countDocuments({ status: 'Pendente', deleted: { $ne: true } });
    } catch (e) { console.error('Error counting pendingOrders:', e.message); }

    try {
      pendingSellers = await User.countDocuments({ 
        isSeller: true, 
        isApproved: false, 
        isBanned: false,
        registeredFrom: 'nhiquelaseller',
        isDeleted: { $ne: true }
      });
    } catch (e) { console.error('Error counting pendingSellers:', e.message); }

    try {
      pendingProviders = await User.countDocuments({ 
        isSeller: true, 
        isApproved: false, 
        isBanned: false,
        isDeleted: { $ne: true }
      });
    } catch (e) { console.error('Error counting pendingProviders:', e.message); }

    let pendingImportRequests = 0;
    try {
      pendingImportRequests = await ImportRequest.countDocuments({ 
        isViewed: { $ne: true },
        status: { $ne: 'CANCELLED' }
      });
      console.log('[admin-badges] pendingImportRequests successfully counted:', pendingImportRequests);
    } catch (e) { 
      console.error('[admin-badges] Error counting pendingImportRequests:', e); 
    }

    res.send({
      pendingRecharges,
      pendingDrivers,
      pendingOrders,
      pendingSellers,
      pendingProviders,
      pendingImportRequests
    });
  })
);

const MONTH_LABELS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function normalizePaymentMethod(rawMethod) {
  const raw = String(rawMethod || '').trim();
  const low = raw.toLowerCase();
  if (!raw || low.includes('numer') || low.includes('dinheiro') || low.includes('cash') || low.includes('entrega')) {
    return { name: 'Numerário (Entrega)', isElectronic: false };
  }
  if (low.includes('mpesa') || low.includes('m-pesa')) {
    return { name: 'M-Pesa', isElectronic: true };
  }
  if (low.includes('emola') || low.includes('e-mola') || low.includes('mola')) {
    return { name: 'e-Mola', isElectronic: true };
  }
  if (low.includes('wallet') || low.includes('carteira')) {
    return { name: 'Carteira Nhiquela', isElectronic: true };
  }
  if (low.includes('banco') || low.includes('bank') || low.includes('transf') || low.includes('nib') || low.includes('card') || low.includes('cart')) {
    return { name: 'Transferência / Cartão', isElectronic: true };
  }
  return { name: raw, isElectronic: true };
}

statsRouter.get(
  '/seller-analytics',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const targetUserId = (req.user?.isAdmin && req.query.seller) ? req.query.seller : req.user._id;
    const sellerIds = [];

    if (mongoose.Types.ObjectId.isValid(targetUserId)) {
      const objId = new mongoose.Types.ObjectId(targetUserId);
      sellerIds.push(objId);
      const providers = await Provider.find({
        $or: [{ ownerId: objId }, { userId: objId }, { _id: objId }],
      }).select('_id').lean();
      providers.forEach((p) => {
        if (p._id && !sellerIds.some((id) => String(id) === String(p._id))) {
          sellerIds.push(p._id);
        }
      });
    }

    const orders = await Order.find({
      $or: [
        { seller: { $in: sellerIds } },
        { sellers: { $in: sellerIds } },
      ],
      deleted: { $ne: true },
    }).lean();

    let totalRevenue = 0;
    let paidRevenue = 0;
    let unpaidRevenue = 0;
    let deliveredCount = 0;
    let inProgressCount = 0;
    let canceledCount = 0;
    let manualAmount = 0;
    let electronicAmount = 0;

    const paymentMap = new Map();
    const productMap = new Map();
    const monthlyMap = new Map();

    // Inicializar janela móvel de 12 meses para garantir continuidade no gráfico de evolução
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(key, {
        key,
        label: `${MONTH_LABELS_PT[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`,
        period: key,
        previsto: 0,
        pago: 0,
        naoPago: 0,
        ordersCount: 0,
      });
    }

    orders.forEach((o) => {
      const amount = Number(o.itemsPrice || o.totalPrice) || 0;
      const isCanceled = Boolean(o.isCanceled) || ['Cancelado', 'Rejeitado'].includes(o.status);
      const isDelivered = Boolean(o.isDelivered) || ['Entregue', 'Finalizado'].includes(o.status);
      const isPaid = Boolean(o.isPaid) || isDelivered;

      if (isCanceled) {
        canceledCount += 1;
      } else if (isDelivered) {
        deliveredCount += 1;
      } else {
        inProgressCount += 1;
      }

      if (!isCanceled) {
        totalRevenue += amount;
        if (isPaid) {
          paidRevenue += amount;
        } else {
          unpaidRevenue += amount;
        }
      }

      const { name: methodName, isElectronic } = normalizePaymentMethod(o.paymentMethod);
      const pmEntry = paymentMap.get(methodName) || { name: methodName, amount: 0, count: 0, isElectronic };
      if (!isCanceled) {
        pmEntry.amount += amount;
        if (isElectronic) electronicAmount += amount;
        else manualAmount += amount;
      }
      pmEntry.count += 1;
      paymentMap.set(methodName, pmEntry);

      // Produtos
      const items = Array.isArray(o.orderItems) && o.orderItems.length > 0 ? o.orderItems : [{ name: 'Pedido Geral', price: amount, quantity: 1 }];
      const itemsGrossSum = items.reduce((sum, it) => sum + ((Number(it.price) || 0) * (Number(it.quantity || it.qty) || 1)), 0);

      items.forEach((it) => {
        const prodName = String(it.name || it.nome || 'Produto').trim();
        const qty = Number(it.quantity || it.qty) || 1;
        let lineVal = (Number(it.price) || 0) * qty;
        if (lineVal <= 0 && itemsGrossSum <= 0) {
          lineVal = amount / items.length;
        }
        const entry = productMap.get(prodName) || { name: prodName, paid: 0, unpaid: 0, total: 0, quantity: 0 };
        if (!isCanceled) {
          if (isPaid) entry.paid += lineVal;
          else entry.unpaid += lineVal;
          entry.total += lineVal;
          entry.quantity += qty;
        }
        productMap.set(prodName, entry);
      });

      // Evolução mensal
      const created = new Date(o.createdAt || Date.now());
      const mKey = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
      if (!monthlyMap.has(mKey)) {
        monthlyMap.set(mKey, {
          key: mKey,
          label: `${MONTH_LABELS_PT[created.getMonth()]}/${String(created.getFullYear()).slice(-2)}`,
          period: mKey,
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

    const byPaymentProvider = Array.from(paymentMap.values())
      .map((item) => ({ ...item, amount: Math.round(item.amount * 100) / 100 }))
      .sort((a, b) => b.amount - a.amount);

    const byProduct = Array.from(productMap.values())
      .map((item) => ({
        ...item,
        paid: Math.round(item.paid * 100) / 100,
        unpaid: Math.round(item.unpaid * 100) / 100,
        total: Math.round(item.total * 100) / 100,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    const monthlyEvolution = Array.from(monthlyMap.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12)
      .map((m) => ({
        ...m,
        previsto: Math.round(m.previsto * 100) / 100,
        pago: Math.round(m.pago * 100) / 100,
        naoPago: Math.round(m.naoPago * 100) / 100,
      }));

    const firstLabel = monthlyEvolution[0]?.label || '';
    const lastLabel = monthlyEvolution[monthlyEvolution.length - 1]?.label || '';

    res.send({
      summary: {
        totalOrders,
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        paidRevenue: Math.round(paidRevenue * 100) / 100,
        unpaidRevenue: Math.round(unpaidRevenue * 100) / 100,
        deliveredCount,
        inProgressCount,
        canceledCount,
        deliveredPercent,
        avgTicket: totalOrders - canceledCount > 0 ? Math.round((totalRevenue / (totalOrders - canceledCount)) * 100) / 100 : 0,
      },
      byPaymentProvider,
      byProduct,
      statusBreakdown: [
        { name: 'Entregues', value: deliveredCount, color: '#EC4899' },
        { name: 'Em Curso', value: inProgressCount, color: '#0EA5E9' },
        { name: 'Cancelados', value: canceledCount, color: '#94A3B8' },
      ],
      modalityBreakdown: [
        { name: 'Numerário (Manual)', value: Math.round(manualAmount * 100) / 100, color: '#10B981' },
        { name: 'Pagamento Electrónico', value: Math.round(electronicAmount * 100) / 100, color: '#0EA5E9' },
      ],
      manualPercent,
      electronicPercent,
      monthlyEvolution,
      periodRange: firstLabel && lastLabel ? `${firstLabel} – ${lastLabel}` : '',
    });
  })
);

export default statsRouter;
