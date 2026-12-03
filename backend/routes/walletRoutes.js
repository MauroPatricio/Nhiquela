import express from 'express';
import mongoose from 'mongoose';
import Wallet from '../models/WalletModel.js';
import Transaction from '../models/TransactionModel.js';
import VehicleType from '../models/VehicleTypeModel.js';
import { isAuth, isAdmin, sendAdminNotificationEmail } from '../utils.js';
import User from '../models/UserModel.js';
import mpesa from 'mpesa-node-api';
import config from '../config.js';

function randomString(codeLength){
    const chars = "AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz1234567890";
    const randomArray = Array.from(
        { length: codeLength },
        (v, k) => chars[Math.floor(Math.random() * chars.length)]
      );
    return randomArray.join("");
}

const walletRouter = express.Router();

/**
 * Função genérica para atualizar saldo e registrar transação com segurança (MongoDB transaction)
 */
async function updateWallet(ownerId, amount, type, method, description, status = 'confirmado', ownerType = 'driver', referenceId = null, receiptImage = null, transactionType = null, referenceType = null, createdBy = null) {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    let wallet = await Wallet.findOne({ $or: [{ ownerId }, { userId: ownerId }] }).session(session);
    if (!wallet) {
      try {
        wallet = await Wallet.create([{ ownerId, ownerType, userId: ownerId, balance: 0 }], { session });
        wallet = wallet[0]; // create retorna array no modo transacional
      } catch (createErr) {
        if (createErr.code === 11000 || createErr.message?.includes('E11000')) {
          wallet = await Wallet.findOne({ $or: [{ ownerId }, { userId: ownerId }] }).session(session);
        } else {
          throw createErr;
        }
      }
    }

    // Idempotency Check: Previne duplo crédito ou ataque replay
    if (referenceId) {
      const existingTx = await Transaction.findOne({ referenceId }).session(session);
      if (existingTx) {
        await session.abortTransaction();
        session.endSession();
        return wallet.balance; // Transação já processada, retorna saldo atual silenciosamente
      }
    }

    const Settings = mongoose.model('Settings');
    const allowNegativeSetting = await Settings.findOne({ key: 'allow_negative_balance' }).session(session);
    const allowNegative = allowNegativeSetting ? (allowNegativeSetting.value === 'true' || allowNegativeSetting.value === true) : false;

    if (type === 'debit' && wallet.balance < amount) {
      if (!allowNegative || ownerType === 'seller') {
        throw new Error('TRANSACTION_REJECTED');
      }
    }

    // Atualiza saldo apenas se não for um crédito pendente
    // (créditos pendentes só entram no saldo quando o admin/sistema confirmar)
    const shouldUpdateBalance = !(type === 'credit' && status === 'pendente');
    const balanceBefore = wallet.balance;
    let balanceAfter = balanceBefore;

    if (shouldUpdateBalance) {
      wallet.balance = Math.round((wallet.balance + (type === 'credit' ? amount : -amount)) * 100) / 100;
      balanceAfter = wallet.balance;
      await wallet.save({ session });
    }

    // Registra transação separada com os campos de auditoria do Ledger
    await Transaction.create([{
      walletId: wallet._id,
      type,
      transaction_type: transactionType || (type === 'credit' ? 'TOPUP' : 'PAYMENT'),
      balance_before: balanceBefore,
      balance_after: balanceAfter,
      amount,
      method,
      description,
      status,
      referenceId, // Legacy referenceId
      reference_id: referenceId, // New reference_id
      reference_type: referenceType,
      receiptImage,
      created_by: createdBy
    }], { session });

    await session.commitTransaction();
    session.endSession();

    // Trigger operational status checks asynchronously in the background
    if (shouldUpdateBalance) {
      if (ownerType === 'seller') {
        const { checkAndDisableSellerIfLowBalance, checkAndReactivateSellerIfMinBalance } = await import('../services/walletService.js');
        if (type === 'debit') {
          checkAndDisableSellerIfLowBalance(ownerId);
        } else if (type === 'credit' && status === 'confirmado') {
          checkAndReactivateSellerIfMinBalance(ownerId);
        }
      } else if (ownerType === 'driver') {
        const { checkAndDisableDriverIfLowBalance } = await import('../services/walletService.js');
        checkAndDisableDriverIfLowBalance(ownerId);
      }
    }

    return wallet.balance;
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    throw error;
  }
}

/**
 * Recarregar saldo (top-up)
 */
walletRouter.post('/topup', isAuth, async (req, res) => {
  try {
    const { amount, method, description, phone } = req.body;
    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Valor inválido para recarga.' });
    }

    let mpesaVerified = false;
    if (method === 'M-Pesa/e-Mola' || method === 'M-Pesa') {
      if (!phone) {
        return res.status(400).json({ message: 'Número de telefone é obrigatório para pagamentos M-Pesa.' });
      }

      const referenceCode = randomString(5);
      mpesa.initializeApi({
        baseUrl: config.MPESA_API_HOST,
        apiKey: config.MPESA_API_KEY,
        publicKey: config.MPESA_PUBLIC_KEY,
        origin: config.MPESA_ORIGIN,
        serviceProviderCode: config.MPESA_SERVICE_PROVIDER_CODE,
        timeout: 60000 
      });

      const cleanPhone = phone.replace('+', '');

      // Iniciar STK Push (C2B)
      const mpesaRes = await mpesa.initiate_c2b(amount, cleanPhone, referenceCode, referenceCode);

      if (mpesaRes.output_ResponseCode !== 'INS-0') {
        return res.status(400).json({ 
          message: mpesaRes.output_ResponseDesc || 'Transação rejeitada pelo M-Pesa.' 
        });
      }
      mpesaVerified = true;
    }

    const isManualDeposit = !mpesaVerified || (method && method.includes('Manual'));
    const txStatus = mpesaVerified ? 'confirmado' : 'pendente';

    const balance = await updateWallet(
      req.user._id,
      amount,
      'credit',
      method || 'Pagamento recebido',
      description || 'Recepção de valor do cliente',
      txStatus,
      req.user.isDriver ? 'driver' : (req.user.isSeller ? 'seller' : 'User'),
      null, // referenceId
      req.body.receiptImage // receiptImage
    );

    const successMessage = isManualDeposit 
      ? 'O seu pedido de recarga foi recebido e está pendente de validação pela nossa equipa.'
      : 'Saldo recarregado com sucesso!';

    const title = isManualDeposit ? 'Novo Pedido de Recarga Pendente' : 'Nova Recarga Efetuada';
    const textHtml = isManualDeposit
      ? `O motorista/cliente <b>${req.user.name || 'Utilizador'}</b> solicitou uma recarga manual na carteira no valor de <b>${amount} MT</b>.<br><br>Por favor, aceda à aba Financeiro no painel de administração para analisar o comprovativo e aprovar/rejeitar o pedido.<br>Detalhes: ${description}`
      : `O motorista/cliente <b>${req.user.name || 'Utilizador'}</b> efetuou com sucesso uma recarga automática na carteira no valor de <b>${amount} MT</b>.<br>Detalhes: ${description}`;

    await sendAdminNotificationEmail(title, textHtml);

    if (!isManualDeposit) {
      try {
        const { checkAndReactivateSellerIfMinBalance } = await import('../services/walletService.js');
        await checkAndReactivateSellerIfMinBalance(req.user._id);
      } catch (reactivateErr) {
        console.log('[Wallet] Error reactivating seller store after instant topup:', reactivateErr.message);
      }

      try {
        const io = req.app.get('io');
        if (io) {
          const userId = req.user._id.toString();
          io.to(userId).emit('walletUpdated', { message: 'A sua recarga foi aprovada!' });
          io.to(`user_${userId}`).emit('walletUpdated', { message: 'A sua recarga foi aprovada!' });
          io.to(`seller_${userId}`).emit('walletUpdated', { message: 'A sua recarga foi aprovada!' });
        }
      } catch (sErr) {
        console.log('Socket emit error on instant topup:', sErr.message);
      }
    } else {
      const io = req.app.get('io');
      const users = req.app.get('users');
      if (io && users) {
        const admins = users.filter(u => u.isAdmin && u.socketId);
        admins.forEach(admin => {
          io.to(admin.socketId).emit('adminNotification', {
            type: 'recharge',
            message: `Novo pedido de recarga pendente: ${amount} MT de ${req.user.name || 'Utilizador'}`
          });
        });
      }
    }

    return res.json({ message: successMessage, balance });
  } catch (error) {
    console.error('Erro ao recarregar saldo:', error?.response?.data || error.message);
    const mpesaError = error?.response?.data?.output?.ResponseDesc;
    return res.status(500).json({ message: mpesaError || error.message || 'Erro interno ao recarregar saldo.' });
  }
});

/**
 * Notificar equipa financeira sobre atraso de recarga
 */
walletRouter.post('/notify-finance', isAuth, async (req, res) => {
  try {
    const title = 'Atraso na Aprovação de Recarga Manual';
    const textHtml = `O motorista/fornecedor/cliente <b>${req.user.name || 'Utilizador'}</b> está a aguardar a aprovação da sua recarga manual há mais de 15 minutos.<br><br>Por favor, aceda à aba Financeiro no painel de administração o mais breve possível para analisar o comprovativo e aprovar/rejeitar o pedido.`;

    await sendAdminNotificationEmail(title, textHtml);

    // Emissão global em tempo real via WebSocket para todos os administradores conectados
    const io = req.app.get('io');
    const users = req.app.get('users');
    if (io && users) {
      const admins = users.filter(u => u.isAdmin && u.socketId);
      admins.forEach(admin => {
        io.to(admin.socketId).emit('adminNotification', {
          type: 'alert',
          message: `Atraso na recarga manual de ${req.user.name || 'Utilizador'}`
        });
      });
    }

    return res.json({ success: true, message: 'Equipa financeira notificada com sucesso.' });
  } catch (error) {
    console.error('Erro ao notificar equipa financeira:', error.message);
    return res.status(500).json({ message: 'Erro interno ao notificar equipa financeira.' });
  }
});

/**
 * Helper robusto para encontrar ou criar a Carteira do utilizador (suporta String e ObjectId)
 */
async function findWalletForUser(userId, ownerType = 'driver') {
  if (!userId) return null;
  const userIdStr = userId.toString();
  let userObjId = null;
  try {
    if (mongoose.Types.ObjectId.isValid(userIdStr)) {
      userObjId = new mongoose.Types.ObjectId(userIdStr);
    }
  } catch (e) {}

  const conditions = [
    { ownerId: userIdStr },
    { userId: userIdStr }
  ];
  if (userObjId) {
    conditions.push({ ownerId: userObjId }, { userId: userObjId });
  }

  let wallet = await Wallet.findOne({ $or: conditions });
  if (!wallet) {
    try {
      wallet = await Wallet.create({
        ownerId: userObjId || userIdStr,
        userId: userObjId || userIdStr,
        ownerType: ownerType,
        balance: 0
      });
    } catch (err) {
      if (err.code === 11000) {
        wallet = await Wallet.findOne({ $or: conditions });
      }
    }
  }
  return wallet;
}

/**
 * Consultar saldo
 */
walletRouter.get('/balance', isAuth, async (req, res) => {
  try {
    if (req.user.isAdmin) {
      // Admin sees the total balance of the platform (or maybe sum of all confirmed credits minus debits)
      // Let's just sum all wallets for available, and pending for pending
      const wallets = await Wallet.find();
      const available_balance = wallets.reduce((acc, w) => acc + (w.balance || 0), 0);
      
      const pendingTrans = await Transaction.find({ status: 'pendente' });
      const pending_balance = pendingTrans.reduce((acc, t) => acc + (t.amount || 0), 0);

      return res.json({ available_balance, pending_balance, currency: 'MZN' });
    }

    const wallet = await findWalletForUser(req.user._id, 'driver');
    const pendingTrans = await Transaction.find({ walletId: wallet?._id, status: 'pendente' });
    const pending_balance = pendingTrans.reduce((acc, t) => acc + (t.amount || 0), 0);

    const Settings = mongoose.model('Settings');
    const minBalSetting = await Settings.findOne({ key: 'minimum_recommended_balance' });
    const minimum_recommended_balance = minBalSetting ? Number(minBalSetting.value) : 50;

    res.json({ 
      available_balance: wallet?.balance || 0,
      pending_balance: pending_balance,
      minimum_recommended_balance: minimum_recommended_balance,
      currency: 'MZN'
    });
  } catch (error) {
    console.error('Erro ao consultar saldo:', error);
    res.status(500).json({ message: 'Erro interno ao consultar saldo.' });
  }
});

/**
 * Consultar sumário financeiro do Motorista (Dashboard Financeiro)
 */
walletRouter.get('/driver-summary', isAuth, async (req, res) => {
  try {
    const { getFinancialConfig } = await import('../services/walletService.js');
    const config = await getFinancialConfig();

    const userIdStr = req.user._id.toString();
    let userObjId = null;
    try {
      if (mongoose.Types.ObjectId.isValid(userIdStr)) {
        userObjId = new mongoose.Types.ObjectId(userIdStr);
      }
    } catch (e) {}

    const walletConditions = [{ ownerId: userIdStr }, { userId: userIdStr }];
    if (userObjId) walletConditions.push({ ownerId: userObjId }, { userId: userObjId });
    const allUserWallets = await Wallet.find({ $or: walletConditions });
    const userWalletIds = allUserWallets.map(w => w._id);
    const primaryWallet = allUserWallets[0] || await findWalletForUser(req.user._id, 'driver');
    if (primaryWallet && !userWalletIds.some(id => id.toString() === primaryWallet._id.toString())) {
      userWalletIds.push(primaryWallet._id);
    }
    const balance = primaryWallet?.balance || 0;
    
    // Calcular estatísticas usando transações de todas as carteiras do utilizador
    const recharges = await Transaction.aggregate([
      { $match: { walletId: { $in: userWalletIds }, type: 'credit', status: 'confirmado' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalRecharged = recharges[0]?.total || 0;

    // Comissões descontadas (Soma de todos os 'debit' de serviço)
    const commissions = await Transaction.aggregate([
      { $match: { walletId: { $in: userWalletIds }, type: 'debit', status: 'confirmado', method: 'commission' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalCommissions = commissions[0]?.total || 0;

    // Determinar o Estado
    const limit = config.allowNegativeBalance ? config.creditLimit : config.minOperationalBalance;
    let currentState = 'Ativo';
    
    if (balance < limit) {
      currentState = 'Suspenso';
    } else if (config.allowNegativeBalance && balance < 0) {
      currentState = 'Crédito Controlado';
    } else if (balance <= config.lowBalanceWarningThreshold) {
      currentState = 'Aviso';
    }

    // Obter Taxa Base do Veículo e Taxa Mínima de Visibilidade
    let baseFare = 0;
    let minVisibilityFee = 0;
    let vehicleName = '';
    let categoryName = '';
    const fullUser = await mongoose.model('User').findById(req.user._id);
    if (fullUser && fullUser.deliveryman && fullUser.deliveryman.transport_type) {
      let vType = null;
      const transportType = fullUser.deliveryman.transport_type;
      
      if (mongoose.Types.ObjectId.isValid(transportType)) {
        const ProviderSubcategory = mongoose.model('ProviderSubcategory');
        const subcategory = await ProviderSubcategory.findById(transportType);
        if (subcategory) {
          categoryName = subcategory.name;
          if (subcategory.vehicleTypes && subcategory.vehicleTypes.length > 0) {
            vType = await VehicleType.findById(subcategory.vehicleTypes[0]);
          }
        }
      } else {
        vType = await VehicleType.findOne({ name: transportType });
      }

      if (vType) {
        baseFare = vType.basePrice || vType.baseFare || 0;
        minVisibilityFee = vType.minVisibilityFee || 0;
        vehicleName = vType.name;
      }
    }

    res.json({
      saldo_atual: balance,
      limite_credito: config.allowNegativeBalance ? config.creditLimit : 0,
      saldo_operacional_minimo: config.minOperationalBalance,
      taxa_base_veículo: baseFare,
      taxa_minima_recarga: minVisibilityFee > 0 ? minVisibilityFee : config.minOperationalBalance,
      nome_veículo: vehicleName,
      nome_categoria: categoryName,
      saldo_disponivel: balance - limit,
      estado_atual: currentState,
      total_recarregado: totalRecharged,
      total_comissoes: totalCommissions,
      permite_negativo: config.allowNegativeBalance,
      bloqueio_automatico: config.autoDisableOnLowBalance,
      currency: 'MZN'
    });
  } catch (error) {
    console.error('Erro ao buscar sumário financeiro:', error);
    res.status(500).json({ message: 'Erro interno ao consultar sumário financeiro.' });
  }
});

/**
 * Listar transações
 */
walletRouter.get('/transactions', isAuth, async (req, res) => {
  try {
    if (req.user.isAdmin) {
      const transactions = await Transaction.find()
        .populate({
          path: 'walletId',
          model: 'Wallet',
          populate: { path: 'ownerId', select: 'name phoneNumber phone email', model: 'User' }
        })
        .sort({ createdAt: -1 });
      return res.json(transactions);
    }

    const userIdStr = req.user._id.toString();
    let userObjId = null;
    try {
      if (mongoose.Types.ObjectId.isValid(userIdStr)) {
        userObjId = new mongoose.Types.ObjectId(userIdStr);
      }
    } catch (e) {}

    const walletConditions = [{ ownerId: userIdStr }, { userId: userIdStr }];
    if (userObjId) walletConditions.push({ ownerId: userObjId }, { userId: userObjId });
    const userWallets = await Wallet.find({ $or: walletConditions });
    const userWalletIds = userWallets.map(w => w._id);
    if (userWalletIds.length === 0) {
      const w = await findWalletForUser(req.user._id, 'driver');
      if (w) userWalletIds.push(w._id);
    }

    let transactions = userWalletIds.length > 0
      ? await Transaction.find({ walletId: { $in: userWalletIds } }).sort({ createdAt: -1 }).lean()
      : [];
    
    // Se o utilizador for um Fornecedor/Seller, incluir as Vendas Entregues como Movimentos de Entrada
    const Provider = mongoose.model('Provider');
    const Order = mongoose.model('Order');

    const provider = await Provider.findOne({
      $or: [{ ownerId: req.user._id }, { userId: req.user._id }]
    });

    if (provider) {
      const sellerOrders = await Order.find({
        seller: provider._id,
        status: { $ne: 'Cancelado' },
        deleted: { $ne: true }
      }).lean();

      const existingRefIds = new Set(
        transactions.map(t => (t.referenceId || t.reference_id || '').toString()).filter(Boolean)
      );

      const salesMovements = sellerOrders.map(order => {
        const amount = order.itemsPrice ?? 
                       order.totalPrice ?? 
                       order.orderItems?.reduce((acc, item) => acc + ((item.price || item.priceFromSeller || 0) * (item.quantity || 1)), 0) ?? 
                       order.itemsPriceForSeller ?? 0;

        const isConfirmed = order.isDelivered || order.isPaid || order.status === 'Entregue';
        const txStatus = isConfirmed ? 'confirmado' : 'pendente';
        const txDescription = isConfirmed 
          ? `Receita da venda #${order.code}` 
          : `Novo pedido recebido #${order.code} (${order.status || 'Pendente'})`;

        return {
          _id: `sale_${order._id}`,
          type: 'credit',
          transaction_type: 'PAYMENT',
          amount: amount,
          method: order.paymentMethod || 'venda',
          description: txDescription,
          status: txStatus,
          createdAt: order.createdAt || order.paidAt || order.deliveredAt,
          date: order.createdAt || order.paidAt || order.deliveredAt,
          referenceId: order._id
        };
      }).filter(s => !existingRefIds.has(s.referenceId.toString()));

      transactions = [...transactions, ...salesMovements];
    }

    // Se o utilizador for um Motorista (ou tiver viagens), incluir as Viagens como Movimentos de Entrada
    const fullUser = await mongoose.model('User').findById(req.user._id).lean();
    const driverPhone = fullUser?.phoneNumber || req.user.phoneNumber;
    const driverEmail = fullUser?.email || req.user.email;

    const driverMatchConditions = [
      { 'deliveryman.id': userIdStr },
      { 'deliveryman._id': userIdStr },
      { targetDriverId: userIdStr },
      { driverId: userIdStr },
      { driver: userIdStr },
      { 'driver._id': userIdStr }
    ];
    if (userObjId) {
      driverMatchConditions.push(
        { 'deliveryman.id': userObjId },
        { 'deliveryman._id': userObjId },
        { targetDriverId: userObjId },
        { driverId: userObjId },
        { driver: userObjId },
        { 'driver._id': userObjId }
      );
    }
    if (driverPhone) {
      driverMatchConditions.push(
        { 'deliveryman.phoneNumber': driverPhone },
        { 'deliveryman.phone': driverPhone },
        { 'driver.phoneNumber': driverPhone },
        { 'driver.phone': driverPhone }
      );
    }
    if (driverEmail) {
      driverMatchConditions.push(
        { 'deliveryman.email': driverEmail },
        { 'driver.email': driverEmail }
      );
    }

    const driverTripsQuery = {
      $or: driverMatchConditions,
      deleted: { $ne: true }
    };

    const RequestServiceModel = mongoose.model('RequestService');
    const OrderModel = mongoose.model('Order');

    const [driverOrders, driverRequests] = await Promise.all([
      OrderModel.find(driverTripsQuery).lean(),
      RequestServiceModel.find(driverTripsQuery).lean()
    ]);

    const existingRefIds = new Set(
      transactions.map(t => (t.referenceId || t.reference_id || '').toString()).filter(Boolean)
    );

    const allDriverTrips = [...driverOrders, ...driverRequests];
    const tripMovements = allDriverTrips.map(trip => {
      const amount = trip.finalAgreedPrice || trip.deliveryPrice || trip.pricing?.totalPrice || trip.addressPrice || trip.deliveryman?.pricetopay || 0;
      const isConfirmed = trip.isDelivered || trip.status === 'Concluído' || trip.status === 'Entregue' || trip.stepStatus === 7;
      const txStatus = isConfirmed ? 'confirmado' : 'pendente';
      const codeStr = trip.code || trip._id.toString().slice(-6).toUpperCase();
      const txDescription = isConfirmed
        ? `Receita da viagem #${codeStr}`
        : `Serviço em andamento #${codeStr} (${trip.status || 'Pendente'})`;

      return {
        _id: `trip_${trip._id}`,
        type: 'credit',
        transaction_type: 'PAYMENT',
        amount: Number(amount),
        method: trip.paymentMethod || 'dinheiro',
        description: txDescription,
        status: txStatus,
        createdAt: trip.deliveredAt || trip.updatedAt || trip.createdAt,
        date: trip.deliveredAt || trip.updatedAt || trip.createdAt,
        referenceId: trip._id
      };
    }).filter(t => !existingRefIds.has(t.referenceId.toString()));

    transactions = [...transactions, ...tripMovements];
    transactions.sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));

    res.json(transactions);
  } catch (error) {
    console.error('Erro ao listar transações:', error);
    res.status(500).json({ message: 'Erro interno ao listar transações.' });
  }
});

/**
 * Efetuar pagamento
 */
walletRouter.post('/pay', isAuth, async (req, res) => {
  try {
    const { amount, description } = req.body;
    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Valor inválido para pagamento.' });
    }

    const balance = await updateWallet(
      req.user._id,
      amount,
      'debit',
      'wallet',
      description || 'Pagamento com carteira'
    );

    res.json({ message: 'Pagamento realizado com sucesso', balance });
  } catch (error) {
    console.error('Erro ao processar pagamento:', error);
    res.status(500).json({ message: error.message || 'Erro interno ao processar pagamento.' });
  }
});

/**
 * Solicitar levantamento (withdraw) - sem taxa de levantamento de 20% por isso esta comentado
 */
// walletRouter.post('/withdraw', isAuth, async (req, res) => {
//   try {
//     const { amount, phone } = req.body;
//     if (!amount || amount <= 0 || !phone) {
//       return res.status(400).json({ message: 'Dados inválidos para levantamento.' });
//     }

//     const balance = await updateWallet(
//       req.user._id,
//       amount,
//       'debit',
//       'withdrawal',
//       `Levantamento solicitado para ${phone}`,
//       'pendente' // levantamento fica pendente
//     );

//     // Aqui poderia chamar serviço externo (ex: M-PESA) após aprovação admin

//     res.json({ message: 'Solicitação de levantamento registrada. Aguarde confirmação.', balance });
//   } catch (error) {
//     console.error('Erro ao solicitar levantamento:', error);
//     res.status(500).json({ message: error.message || 'Erro interno ao solicitar levantamento.' });
//   }
// });




// Buscar levantamentos pendentes
walletRouter.get('/pending', isAuth, isAdmin, async (req, res) => {
  try {
    const withdrawals = await Transaction.find({ 
      type: 'debit', 
      method: 'withdrawal', 
      status: 'pendente' 
    }).sort({ createdAt: -1 });
    res.status(200).json(withdrawals);
  } catch (err) {
    res.status(500).json({ message: 'Erro ao buscar levantamentos pendentes' });
  }
});

// Autorizar levantamento
walletRouter.put('/:id/authorize', isAuth, isAdmin, async (req, res) => {
  try {
    const withdrawal = await Transaction.findById(req.params.id);
    if (!withdrawal || withdrawal.status !== 'pendente') {
      return res.status(404).json({ message: 'Solicitação não encontrada ou já processada' });
    }
    withdrawal.status = 'confirmado';
    await withdrawal.save();
    // Aqui você pode chamar o serviço externo (ex.: M-PESA)
    res.status(200).json({ message: 'Solicitação autorizada com sucesso' });
  } catch (err) {
    res.status(500).json({ message: 'Erro ao autorizar solicitação' });
  }
});

// Cancelar levantamento e devolver saldo
walletRouter.put('/:id/cancel', isAuth, isAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const withdrawal = await Transaction.findById(req.params.id).session(session);
    if (!withdrawal || withdrawal.status !== 'pendente') {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: 'Solicitação não encontrada ou já processada' });
    }

    // devolver saldo à carteira
    const wallet = await Wallet.findById(withdrawal.walletId).session(session);
    if (wallet) {
      wallet.balance += withdrawal.amount;
      await wallet.save({ session });
    }

    withdrawal.status = 'falhado';
    await withdrawal.save({ session });

    await session.commitTransaction();
    session.endSession();
    res.status(200).json({ message: 'Solicitação cancelada e valor devolvido!' });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: 'Erro ao cancelar solicitação' });
  }
});

/**
 * Solicitar levantamento (withdraw) com taxa de 20%
 */
walletRouter.post('/withdraw', isAuth, async (req, res) => {
  try {
    const { amount, phone } = req.body;
    const TAX_RATE = 0.20; // 20% de taxa
    const MIN_WITHDRAW = 10; // valor mínimo de levantamento

    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Valor inválido para levantamento.' });
    }

    if (amount < MIN_WITHDRAW) {
      return res.status(400).json({ message: `O valor mínimo de levantamento é ${MIN_WITHDRAW} MT.` });
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      if (req.user.isAdmin) {
        // Lógica para Admin (apenas registo histórico, afeta o "Saldo Disponível" geral)
        let adminWallet = await Wallet.findOne({ ownerId: req.user._id }).session(session);
        if (!adminWallet) {
          adminWallet = await Wallet.findOne({ userId: req.user._id }).session(session);
        }
        if (!adminWallet) {
          adminWallet = await Wallet.create([{ ownerId: req.user._id, ownerType: 'admin', userId: req.user._id, balance: 0 }], { session }).then(w => w[0]);
        }

        // Subtrai do saldo do admin (que reduzirá o saldo total do sistema)
        adminWallet.balance -= amount;
        await adminWallet.save({ session });

        await Transaction.create([{
          walletId: adminWallet._id,
          type: 'debit',
          amount: amount,
          method: 'withdrawal',
          description: `Levantamento manual do sistema (Registo Histórico)`,
          status: 'confirmado'
        }], { session });

        await session.commitTransaction();
        session.endSession();

        return res.json({ 
          message: 'Levantamento registado com sucesso no sistema.',
          amountRequested: amount
        });
      }

      // --- Lógica original para Motorista/Utilizador ---
      if (!phone) {
        throw new Error('Número de telemóvel é obrigatório para motoristas.');
      }

      // Valor total a debitar da carteira (valor + taxa)
      const totalDebit = amount / (1 - TAX_RATE); // Ex: 100 / 0.8 = 125 MT

      // Debitar sempre a carteira do próprio utilizador autenticado (evita IDOR)
      const targetUser = await User.findById(req.user._id).session(session);
      if (!targetUser) {
        throw new Error('Utilizador autenticado não encontrado.');
      }

      const wallet = await Wallet.findOne({ $or: [{ ownerId: targetUser._id }, { userId: targetUser._id }] }).session(session);
      if (!wallet || wallet.balance < totalDebit) {
        throw new Error(`Saldo insuficiente. É necessário ter pelo menos ${totalDebit.toFixed(2)} MT.`);
      }

      // Debitar total (valor + taxa)
      wallet.balance -= totalDebit;
      await wallet.save({ session });

      // Registrar transação para o usuário (valor líquido que ele recebe)
      await Transaction.create([{
        walletId: wallet._id,
        type: 'debit',
        amount: amount, // valor líquido que ele recebe
        method: 'withdrawal',
        description: `Levantamento solicitado para ${phone} (valor líquido: ${amount} MT)`,
        status: 'pendente'
      }], { session });

      // Registrar transação para a plataforma (taxa)
      await Transaction.create([{
        walletId: wallet._id,
        type: 'debit',
        amount: totalDebit - amount, // taxa da plataforma
        method: 'fee',
        description: `Taxa de levantamento de 20%`,
        status: 'confirmado'
      }], { session });

      await session.commitTransaction();
      session.endSession();

      res.json({ 
        message: 'Solicitação de levantamento registrada. Aguarde confirmação.',
        balance: wallet.balance.toFixed(2),
        amountRequested: amount,
        fee: (totalDebit - amount).toFixed(2)
      });
    } catch (error) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ message: error.message });
    }
  } catch (error) {
    console.error('Erro ao solicitar levantamento:', error);
    return res.status(500).json({ message: error.message || 'Erro interno ao solicitar levantamento.' });
  }
});


// Buscar levantamentos pendentes
walletRouter.get('/pending', isAuth, isAdmin, async (req, res) => {
  try {
    const withdrawals = await Transaction.find({ 
      type: 'debit', 
      method: 'withdrawal', 
      status: 'pendente' 
    }).sort({ createdAt: -1 });
    res.status(200).json(withdrawals);
  } catch (err) {
    res.status(500).json({ message: 'Erro ao buscar levantamentos pendentes' });
  }
});

// Autorizar levantamento
walletRouter.put('/:id/authorize', isAuth, isAdmin, async (req, res) => {
  try {
    const withdrawal = await Transaction.findById(req.params.id);
    if (!withdrawal || withdrawal.status !== 'pendente') {
      return res.status(404).json({ message: 'Solicitação não encontrada ou já processada' });
    }
    withdrawal.status = 'confirmado';
    await withdrawal.save();
    // Aqui você pode chamar o serviço externo (ex.: M-PESA)
    res.status(200).json({ message: 'Solicitação autorizada com sucesso' });
  } catch (err) {
    res.status(500).json({ message: 'Erro ao autorizar solicitação' });
  }
});

// Autorizar Recarga
walletRouter.put('/:id/authorize-topup', isAuth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ message: 'Acesso negado' });
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const tx = await Transaction.findById(req.params.id).session(session);
    if (!tx || tx.status !== 'pendente' || tx.type !== 'credit') {
      throw new Error('Transação inválida ou já processada');
    }
    tx.status = 'confirmado';
    await tx.save({ session });

    const wallet = await Wallet.findById(tx.walletId).session(session);
    wallet.balance += tx.amount;
    await wallet.save({ session });

    await session.commitTransaction();
    session.endSession();

    const targetUserId = wallet.ownerId || wallet.userId;
    try {
      const { checkAndReactivateSellerIfMinBalance } = await import('../services/walletService.js');
      await checkAndReactivateSellerIfMinBalance(targetUserId);
    } catch (reactivateErr) {
      console.log('[Wallet] Error reactivating seller store after topup:', reactivateErr.message);
    }

    // Emit socket event to notify the user to refresh wallet/status
    try {
      const io = req.app.get('io');
      
      if (io && targetUserId) {
        const userId = targetUserId.toString();
        
        io.to(userId).emit('walletUpdated', {
          message: 'A sua recarga foi aprovada!'
        });
        io.to(`user_${userId}`).emit('walletUpdated', {
          message: 'A sua recarga foi aprovada!'
        });
        io.to(`driver_${userId}`).emit('walletUpdated', {
          message: 'A sua recarga foi aprovada!'
        });
        io.to(`seller_${userId}`).emit('walletUpdated', {
          message: 'A sua recarga foi aprovada!'
        });
      }
      
      const User = mongoose.model('User');
      const providerUser = await User.findById(targetUserId);
      if (providerUser && providerUser.deviceToken) {
         const { createNotification } = await import('../utils/createNotification.js');
         await createNotification({
           message: 'A sua recarga foi validada e ja pode fazer viagens',
           receiver_id: providerUser._id,
           sender_id: req.user._id,
           pushToken: providerUser.deviceToken
         });
      }
    } catch (socketErr) {
      console.log('Socket/Notification error emitting:', socketErr.message);
    }

    res.status(200).json({ message: 'Recarga autorizada com sucesso!' });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: err.message || 'Erro ao autorizar recarga' });
  }
});

// Rejeitar Recarga
walletRouter.put('/:id/reject-topup', isAuth, async (req, res) => {
  if (!req.user.isAdmin) return res.status(403).json({ message: 'Acesso negado' });
  try {
    const tx = await Transaction.findById(req.params.id);
    if (!tx || tx.status !== 'pendente' || tx.type !== 'credit') {
      return res.status(400).json({ message: 'Transação inválida ou já processada' });
    }
    tx.status = 'falhado';
    await tx.save();

    try {
       const wallet = await Wallet.findById(tx.walletId);
       const targetUserId = wallet?.ownerId || wallet?.userId;
       
       if (targetUserId) {
         const io = req.app.get('io');
         if (io) {
           const userId = targetUserId.toString();
           io.to(userId).emit('walletUpdated', {
             message: 'A sua solicitação de recarga foi rejeitada.'
           });
           io.to(`user_${userId}`).emit('walletUpdated', {
             message: 'A sua solicitação de recarga foi rejeitada.'
           });
           io.to(`driver_${userId}`).emit('walletUpdated', {
             message: 'A sua solicitação de recarga foi rejeitada.'
           });
           io.to(`seller_${userId}`).emit('walletUpdated', {
             message: 'A sua solicitação de recarga foi rejeitada.'
           });
         }
         
         const User = mongoose.model('User');
         const providerUser = await User.findById(targetUserId);
         if (providerUser && providerUser.deviceToken) {
            const { createNotification } = await import('../utils/createNotification.js');
            await createNotification({
              message: 'A sua solicitação de recarga foi rejeitada.',
              receiver_id: providerUser._id,
              sender_id: req.user._id,
              pushToken: providerUser.deviceToken
            });
         }
       }
    } catch (notifyErr) {
       console.log('Notification error:', notifyErr.message);
    }

    res.status(200).json({ message: 'Recarga rejeitada com sucesso!' });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Erro ao rejeitar recarga' });
  }
});

// Cancelar levantamento e devolver saldo
walletRouter.put('/:id/cancel', isAuth, isAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const withdrawal = await Transaction.findById(req.params.id).session(session);
    if (!withdrawal || withdrawal.status !== 'pendente') {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: 'Solicitação não encontrada ou já processada' });
    }

    // devolver saldo à carteira
    const wallet = await Wallet.findById(withdrawal.walletId).session(session);
    if (wallet) {
      wallet.balance += withdrawal.amount;
      await wallet.save({ session });
    }

    withdrawal.status = 'falhado';
    await withdrawal.save({ session });

    await session.commitTransaction();
    session.endSession();
    res.status(200).json({ message: 'Solicitação cancelada e valor devolvido!' });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: 'Erro ao cancelar solicitação' });
  }
});

// Buscar ganhos e viagens do motorista
walletRouter.get('/driver-earnings', isAuth, async (req, res) => {
  try {
    const driverId = req.user._id;
    const now = new Date();
    
    // Hoje (início do dia atual local)
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    // Esta semana (últimos 7 dias)
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6);

    // Import models
    const Order = mongoose.model('Order');
    const RequestService = mongoose.model('RequestService');

    const driverIdStr = driverId ? driverId.toString() : '';
    let driverObjId = null;
    try {
      if (mongoose.Types.ObjectId.isValid(driverIdStr)) {
        driverObjId = new mongoose.Types.ObjectId(driverIdStr);
      }
    } catch (e) {}

    const fullUser = await mongoose.model('User').findById(req.user._id).lean();
    const driverPhone = fullUser?.phoneNumber || req.user.phoneNumber;
    const driverEmail = fullUser?.email || req.user.email;

    const driverMatchConditions = [
      { 'deliveryman.id': userIdStr },
      { 'deliveryman._id': userIdStr },
      { targetDriverId: userIdStr },
      { driverId: userIdStr },
      { driver: userIdStr },
      { 'driver._id': userIdStr }
    ];
    if (userObjId) {
      driverMatchConditions.push(
        { 'deliveryman.id': userObjId },
        { 'deliveryman._id': userObjId },
        { targetDriverId: userObjId },
        { driverId: userObjId },
        { driver: userObjId },
        { 'driver._id': userObjId }
      );
    }
    if (driverPhone) {
      driverMatchConditions.push(
        { 'deliveryman.phoneNumber': driverPhone },
        { 'deliveryman.phone': driverPhone },
        { 'driver.phoneNumber': driverPhone },
        { 'driver.phone': driverPhone }
      );
    }
    if (driverEmail) {
      driverMatchConditions.push(
        { 'deliveryman.email': driverEmail },
        { 'driver.email': driverEmail }
      );
    }

    const completedTripsQuery = {
      $and: [
        { $or: driverMatchConditions },
        {
          $or: [
            { isDelivered: true },
            { status: 'Concluído' },
            { status: 'Entregue' },
            { stepStatus: 7 }
          ]
        }
      ],
      deleted: { $ne: true }
    };

    // Total de Viagens Concluídas (Histórico Global)
    const [allOrdersTotal, allRequestsTotal] = await Promise.all([
      Order.countDocuments(completedTripsQuery),
      RequestService.countDocuments(completedTripsQuery)
    ]);
    const grandTotalTrips = allOrdersTotal + allRequestsTotal;

    // Busca encomendas normais (Orders) e serviços (RequestService)
    const ordersPromise = Order.find(completedTripsQuery).populate('user', 'name profileImage').lean();
    const requestsPromise = RequestService.find(completedTripsQuery).populate('user', 'name profileImage').lean();

    const [orders, requestServices] = await Promise.all([ordersPromise, requestsPromise]);
    const allTrips = [...orders, ...requestServices];

    let todayEarnings = 0;
    let weekEarnings = 0;
    let tripsToday = 0;

    const dailyStatsMap = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(d.getDate() + i);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      dailyStatsMap[dateStr] = { date: dateStr, amount: 0, trips: 0, tripsList: [] };
    }

    allTrips.forEach(trip => {
      const deliveryPrice = Number(trip.finalAgreedPrice || trip.deliveryPrice || trip.pricing?.totalPrice || trip.addressPrice || trip.deliveryman?.pricetopay || 0);
      const tripDate = new Date(trip.deliveredAt || trip.updatedAt || trip.createdAt || Date.now());
      
      if (tripDate >= startOfToday) {
        todayEarnings += deliveryPrice;
        tripsToday++;
      }
      if (tripDate >= startOfWeek) {
        weekEarnings += deliveryPrice;
      }

      const dStr = `${tripDate.getFullYear()}-${String(tripDate.getMonth() + 1).padStart(2, '0')}-${String(tripDate.getDate()).padStart(2, '0')}`;
      if (dailyStatsMap[dStr]) {
        dailyStatsMap[dStr].amount += deliveryPrice;
        dailyStatsMap[dStr].trips += 1;
        
        // Determinar origem e destino
        const origin = trip.origin || trip.pickupAddress?.address || 'Origem não especificada';
        const destination = trip.destination || trip.deliveryAddress?.address || 'Destino não especificado';
        
        dailyStatsMap[dStr].tripsList.push({
          id: trip._id,
          code: trip.code || trip._id.toString().slice(-6).toUpperCase(),
          time: tripDate.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }),
          amount: deliveryPrice,
          type: trip.pricing ? 'Serviço' : 'Encomenda',
          clientName: trip.user?.name || trip.name || 'Cliente Desconhecido',
          clientImage: trip.user?.profileImage || null,
          origin,
          destination,
          reason: trip.reason || trip.description || 'Sem motivo especificado'
        });
      }
    });

    res.json({
      today: todayEarnings,
      week: weekEarnings,
      tripsToday: tripsToday,
      totalTrips: grandTotalTrips > 0 ? grandTotalTrips : allTrips.length,
      dailyEarnings: Object.values(dailyStatsMap).sort((a, b) => new Date(a.date) - new Date(b.date))
    });
  } catch (error) {
    console.error('Erro ao buscar ganhos:', error);
    res.status(500).json({ message: 'Erro interno ao buscar ganhos.' });
  }
});

// Buscar ganhos e vendas do fornecedor/estabelecimento
walletRouter.get('/seller-earnings', isAuth, async (req, res) => {
  try {
    const sellerId = req.user._id;
    const now = new Date();
    
    // Hoje (início do dia atual local)
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    // Esta semana (últimos 7 dias)
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6);

    // Import models
    const Provider = mongoose.model('Provider');
    const Order = mongoose.model('Order');

    // Tenta encontrar o Provider vinculado a este userId/ownerId
    const provider = await Provider.findOne({
      $or: [{ ownerId: sellerId }, { userId: sellerId }]
    });

    if (!provider) {
      return res.status(404).json({ message: 'Fornecedor não encontrado.' });
    }

    // Busca encomendas activas nos últimos 7 dias vinculadas a este fornecedor
    const orders = await Order.find({
      seller: provider._id,
      status: { $ne: 'Cancelado' },
      deleted: { $ne: true },
      createdAt: { $gte: startOfWeek }
    }).populate('user', 'name profileImage');

    let todayEarnings = 0;
    let weekEarnings = 0;
    let tripsToday = 0;

    const dailyStatsMap = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(d.getDate() + i);
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      dailyStatsMap[dateStr] = { date: dateStr, amount: 0, trips: 0, tripsList: [] };
    }

    orders.forEach(order => {
      const orderAmount = order.totalPrice ?? 
                          order.itemsPrice ?? 
                          order.orderItems?.reduce((acc, item) => acc + ((item.price || item.priceFromSeller || 0) * (item.quantity || 1)), 0) ?? 
                          order.itemsPriceForSeller ?? 0;
      const orderDate = new Date(order.createdAt || order.deliveredAt || order.paidAt || Date.now());
      
      if (orderDate >= startOfToday) {
        todayEarnings += orderAmount;
        tripsToday++;
      }
      weekEarnings += orderAmount;

      const dStr = `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, '0')}-${String(orderDate.getDate()).padStart(2, '0')}`;
      if (dailyStatsMap[dStr]) {
        dailyStatsMap[dStr].amount += orderAmount;
        dailyStatsMap[dStr].trips += 1;
        
        const origin = order.origin || order.pickupAddress?.address || 'Origem não especificada';
        const destination = order.destination || order.deliveryAddress?.address || 'Destino não especificado';
        
        dailyStatsMap[dStr].tripsList.push({
          id: order._id,
          code: order.code || order._id.toString().slice(-6).toUpperCase(),
          time: orderDate.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }),
          amount: orderAmount,
          type: order.status === 'Entregue' ? 'Venda Entregue' : `Venda (${order.status || 'Pendente'})`,
          clientName: order.user?.name || order.name || 'Cliente Desconhecido',
          clientImage: order.user?.profileImage || null,
          origin,
          destination,
          reason: order.canceledReason || (order.status === 'Entregue' ? 'Venda concluída com sucesso' : `Pedido ${order.status || 'em andamento'}`)
        });
      }
    });

    res.json({
      today: todayEarnings,
      week: weekEarnings,
      tripsToday: tripsToday,
      totalTrips: orders.length,
      dailyEarnings: Object.values(dailyStatsMap).sort((a, b) => new Date(a.date) - new Date(b.date))
    });
  } catch (error) {
    console.error('Erro ao buscar ganhos do fornecedor:', error);
    res.status(500).json({ message: 'Erro interno ao buscar ganhos do fornecedor.' });
  }
});

export default walletRouter;
