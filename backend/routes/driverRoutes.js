import express from 'express';
import mongoose from 'mongoose';
import expressAsyncHandler from 'express-async-handler';
import User from '../models/UserModel.js';
import RequestService from '../models/RequestServiceModel.js';
import Order from '../models/OrderModel.js';
import Service from '../models/ServiceModel.js';
import ProviderSubcategory from '../models/ProviderSubcategoryModel.js';
import { isAuth, isAdmin, isSellerOrAdmin } from '../utils.js';
import { body, validationResult } from 'express-validator';
import DeliverymanUpdateRequest from '../models/DeliverymanUpdateRequestModel.js';

const router = express.Router();

// Obter dados do motorista autenticado (/api/drivers/me)
router.get(
  '/me',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).send({ message: 'Motorista não encontrado' });
    }

    const driverIdStr = user._id.toString();
    let driverObjId = user._id;

    // 1. Obter Saldo da Carteira
    const Wallet = mongoose.model('Wallet');
    const wallet = await Wallet.findOne({
      $or: [
        { ownerId: driverObjId },
        { ownerId: driverIdStr },
        { userId: driverObjId },
        { userId: driverIdStr }
      ]
    });
    const balanceVal = wallet ? (wallet.balance || 0) : 0;

    // 2. Obter Estatísticas de Viagens (Hoje e Total)
    const Order = mongoose.model('Order');
    const RequestService = mongoose.model('RequestService');

    const driverMatchConditions = [
      { 'deliveryman.id': driverIdStr },
      { 'deliveryman.id': driverObjId },
      { 'deliveryman._id': driverIdStr },
      { 'deliveryman._id': driverObjId },
      { targetDriverId: driverIdStr },
      { targetDriverId: driverObjId },
      { driverId: driverIdStr },
      { driverId: driverObjId },
      { driver: driverIdStr },
      { driver: driverObjId }
    ];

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

    const [orders, requests] = await Promise.all([
      Order.find(completedTripsQuery).lean(),
      RequestService.find(completedTripsQuery).lean()
    ]);

    const allTrips = [...orders, ...requests];
    const totalTripsCount = allTrips.length;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let todayEarningsVal = 0;
    allTrips.forEach(trip => {
      const tripDate = new Date(trip.deliveredAt || trip.updatedAt || trip.createdAt || Date.now());
      const amount = Number(trip.finalAgreedPrice || trip.deliveryPrice || trip.pricing?.totalPrice || trip.addressPrice || trip.deliveryman?.pricetopay || 0);
      if (tripDate >= startOfToday) {
        todayEarningsVal += amount;
      }
    });

    const userObj = user.toObject();
    delete userObj.password;

    const deliverymanObj = {
      ...(userObj.deliveryman || {}),
      balance: balanceVal,
      totalTrips: totalTripsCount,
      todayEarnings: todayEarningsVal,
      rating: userObj.deliveryman?.averageRating || userObj.rating || 5.0
    };

    res.send({
      ...userObj,
      deliveryman: deliverymanObj,
      photo: user.profileImage || user.photo || user.deliveryman?.photo || null,
      profileImage: user.profileImage || user.photo || user.deliveryman?.photo || null,
      token: req.headers.authorization ? req.headers.authorization.split(' ')[1] : null
    });
  })
);

// Get all drivers (delivery men) with pagination and optional search
router.get(
  '/',
  expressAsyncHandler(async (req, res) => {
    const pageSize = parseInt(req.query.pageSize) || 10;
    const page = parseInt(req.query.page) || 1;
    const search = req.query.search || '';
    const filter = { isDeliveryMan: true, isDeleted: { $ne: true } };
    if (search && search !== 'all') {
      const regex = { $regex: search, $options: 'i' };
      filter.$or = [{ name: regex }, { email: regex }];
    }
    const [drivers, total] = await Promise.all([
      User.find(filter)
        .skip(pageSize * (page - 1))
        .limit(pageSize)
        .lean(),
      User.countDocuments(filter),
    ]);

    // Calcular contagem de encomendas para cada motorista
    const driversWithStats = await Promise.all(
      drivers.map(async (driver) => {
        try {
          const ordersCount = await Order.countDocuments({ 'deliveryman.id': driver._id, isDelivered: true });
          const requestsCount = await RequestService.countDocuments({ 'deliveryman.id': driver._id, isDelivered: true });
          driver.totalDeliveries = ordersCount + requestsCount;
          // Set rating from deliveryman profile if available
          driver.rating = driver.deliveryman?.averageRating || driver.rating || 0;
        } catch (err) {
          driver.totalDeliveries = 0;
        }
        return driver;
      })
    );

    res.send({ drivers: driversWithStats, page, pages: Math.ceil(total / pageSize), total });
  })
);

// Obter motoristas próximos (público / para clientes)
router.get(
  '/nearby',
  expressAsyncHandler(async (req, res) => {
    const { lat, lng, radius = 5 } = req.query;

    if (!lat || !lng) {
      return res.status(400).send({ message: 'Coordenadas (lat, lng) são obrigatórias' });
    }

    const MAX_DISTANCE_METERS = Number(radius) * 1000;

    const nearbyDrivers = await User.find({
      isDeliveryMan: true,
      availability: 'active',
      status: 'Disponível',
      isBanned: { $ne: true },
      isDeleted: { $ne: true },
      $or: [
        { blockedUntil: { $exists: false } },
        { blockedUntil: null },
        { blockedUntil: { $lt: new Date() } }
      ],
      locationGeo: {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [parseFloat(lng), parseFloat(lat)]
          },
          $maxDistance: MAX_DISTANCE_METERS
        }
      }
    })
      .select('_id name deliveryman.transport_type locationGeo heading speed')
      .lean();

    // Map para enviar apenas dados essenciais e formatar
    const safeDriversData = nearbyDrivers.map(d => ({
      id: d._id,
      name: d.name,
      type: d.deliveryman?.transport_type,
      location: d.locationGeo?.coordinates ? {
        lat: d.locationGeo.coordinates[1],
        lng: d.locationGeo.coordinates[0],
      } : null,
      heading: d.heading || 0,
    })).filter(d => d.location !== null);

    res.send({ count: safeDriversData.length, drivers: safeDriversData });
  })
);

// Rota ultra-rápida (Ping) para os Motoristas atualizarem a sua localização (10 em 10 segs)
router.put(
  '/ping',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const { lat, lng } = req.body;

    if (!lat || !lng) {
      return res.status(400).send({ message: 'Coordenadas (lat, lng) são obrigatórias' });
    }

    await User.updateOne(
      { _id: req.user._id },
      {
        $set: {
          locationGeo: {
            type: 'Point',
            coordinates: [Number(lng), Number(lat)] // Padrão GeoJSON [longitude, latitude]
          },
          latitude: String(lat),
          longitude: String(lng),
          lastPingAt: new Date(),
        }
      }
    );

    res.send({ message: 'Ping recebido' });
  })
);

// Obter perfil atualizado do motorista autenticado
router.get(
  '/me',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const driver = await User.findById(req.user._id).lean();
    if (!driver) {
      return res.status(404).send({ message: 'Motorista não encontrado.' });
    }

    // Inject actual balance from Wallet
    const { getWallet } = await import('../services/walletService.js');
    const wallet = await getWallet(driver._id);
    if (wallet && driver.deliveryman) {
      driver.deliveryman.balance = `MT ${Number(wallet.balance || 0).toFixed(2)}`;
    }

    if (driver.deliveryman) {
      const Order = (await import('../models/OrderModel.js')).default;
      const RequestService = (await import('../models/RequestServiceModel.js')).default;

      const orders = await Order.find({ 'deliveryman.id': driver._id, isDelivered: true });
      const requests = await RequestService.find({ 'deliveryman.id': driver._id, isDelivered: true });

      const allTrips = [...orders, ...requests];
      driver.deliveryman.totalTrips = allTrips.length;

      let todayEarnings = 0;
      let totalEarnings = 0;
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

      allTrips.forEach(trip => {
        let price = Number(trip.pricing?.totalPrice || trip.deliveryPrice || trip.deliveryman?.pricetopay || 0);
        if (isNaN(price)) {
          price = 0;
        }
        totalEarnings += price;
        const tripDate = new Date(trip.deliveredAt || trip.updatedAt || trip.createdAt);
        if (tripDate >= startOfToday) {
          todayEarnings += price;
        }
      });

      driver.deliveryman.todayEarnings = todayEarnings;
      driver.deliveryman.totalEarnings = totalEarnings;
    }

    res.send(driver);
  })
);

// Atualizar Disponibilidade do Motorista (Online / Offline)
router.put(
  '/availability',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const { availability } = req.body;

    if (!['active', 'paused', 'inactive'].includes(availability)) {
      return res.status(400).send({ message: 'Status de disponibilidade inválido.' });
    }

    const driver = await User.findById(req.user._id);
    if (!driver) {
      return res.status(404).send({ message: 'Motorista não encontrado' });
    }

    // Integrar Motor Financeiro (verificação de saldo antes de ficar online)
    if (availability === 'active') {
      const { hasSufficientBalance, checkAndDisableDriverIfLowBalance } = await import('../services/walletService.js');
      const canGoOnline = await hasSufficientBalance(req.user._id, driver);
      if (!canGoOnline) {
        return res.status(402).send({ message: 'Saldo insuficiente. Faça um recarregamento para voltar a receber pedidos.' });
      } else {
        // Self-Healing: Se o saldo é suficiente, reativar o motorista na BD caso estivesse Inativo por saldo
        await checkAndDisableDriverIfLowBalance(driver._id);
        const updatedDriver = await User.findById(driver._id);
        if (updatedDriver) {
          driver.status = updatedDriver.status;
        }
      }

      // Bloquear se o motorista tem um serviço ativo aguardando confirmação do cliente
      if (driver.deliveryman && driver.deliveryman.hasActiveService) {
        // SELF-HEALING: Verificar se realmente existe um serviço ativo na BD
        const activeTrip = await RequestService.findOne({
          'deliveryman.id': driver._id,
          deleted: false,
          status: { $in: ['Pedido aceite', 'A Caminho', 'Em andamento', 'Chegou ao destino'] }
        });

        const activeOrder = await Order.findOne({
          'deliveryman.id': driver._id,
          deleted: false,
          status: { $in: ['Pedido aceite', 'A Caminho', 'Em andamento', 'Chegou ao destino'] }
        });

        if (!activeTrip && !activeOrder) {
          // O motorista ficou preso com a flag true (provavelmente devido a um delete antigo). Auto-corrigir!
          await User.updateOne({ _id: driver._id }, { $set: { 'deliveryman.hasActiveService': false } });
          driver.deliveryman.hasActiveService = false;
        } else {
          return res.status(403).send({ message: 'Tem um serviço em curso. Aguarde que o cliente confirme a conclusão do serviço antes de aceitar novos pedidos.' });
        }
      }
    }

    // Se estava suspenso (Inativo por administração ou saldo), não deixa ficar ativo
    if (availability === 'active' && driver.status === 'Inativo') {
      return res.status(403).send({ message: 'A sua conta encontra-se suspensa. Contacte o suporte ou recarregue o seu saldo.' });
    }

    // Otimização: usar updateOne em vez de driver.save() para evitar carregar e validar documentos grandes
    const isOnline = availability === 'active';
    const nextStatus = isOnline
      ? (driver.status === 'Em Entrega' ? 'Em Entrega' : 'Disponível')
      : driver.status;
    await User.updateOne(
      { _id: driver._id },
      {
        $set: {
          availability: availability,
          isOnline: isOnline,
          status: nextStatus,
        },
      }
    );

    const io = req.app.get('io');
    if (io) {
      const payload = {
        driverId: driver._id.toString(),
        partnerId: driver.partnerId ? driver.partnerId.toString() : null,
        availability: availability,
        isOnline: isOnline,
        status: nextStatus,
        updatedAt: new Date(),
      };
      io.emit('driver_availability_updated', payload);
      io.emit('driver_status_updated', payload);
      io.emit('fleet_location_update', payload);
    }

    res.send({ message: 'Disponibilidade atualizada com sucesso', availability: availability, isOnline });
  })
);

// Estatísticas do Motorista
router.get(
  '/stats/mine',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    // Conta as viagens concluídas pelo motorista autenticado
    const totalTrips = await Order.countDocuments({
      'deliveryman.id': req.user._id,
      isDelivered: true
    });

    // Rating fixo removido, usando média real
    res.send({
      totalTrips: totalTrips || 0,
      rating: req.user.deliveryman?.averageRating || req.user.rating || 4.8
    });
  })
);

// Create a new driver (admin only)
router.post(
  '/',
  isAuth,
  isSellerOrAdmin,
  [
    body('name').notEmpty().withMessage('Nome é obrigatório'),
    body('email').isEmail().withMessage('Email inválido'),
    body('password').isLength({ min: 6 }).withMessage('Senha deve ter ao menos 6 caracteres'),
    body('phoneNumber').notEmpty().withMessage('Telefone é obrigatório'),
  ],
  expressAsyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    const { 
      name, email, password, phoneNumber, 
      transport_type, transport_color, plate, 
      licenseNumber, idNumber, document_type, status, vehicle_type_id, providedServices,
      photo, vihicle_picture, vihicle_picture_front, vihicle_picture_back,
      vihicle_inspection, vihicle_Insurance, vihicle_logbook,
      license_front, license_back, document_front, document_back,
      Proof_of_Address, mPesaNumber, eMolaNumber
    } = req.body;
    const exists = await User.findOne({ $or: [{ email }, { phoneNumber }] });
    if (exists) {
      return res.status(400).send({ message: 'Email ou telefone já registado' });
    }

    // Process VehicleType to get baseFee
    let assigned_base_fee = 0;
    let final_transport_type = transport_type;

    if (vehicle_type_id) {
      const VehicleType = (await import('../models/VehicleTypeModel.js')).default;
      const vType = await VehicleType.findById(vehicle_type_id);
      if (vType) {
        assigned_base_fee = vType.basePrice || 0;
        final_transport_type = vType.name;
      }
    }

    const driverServices = Array.isArray(providedServices)
      ? providedServices.map(id => ({ serviceId: id, isAvailable: true }))
      : [];

    if (!driverServices || driverServices.length === 0) {
      return res.status(400).send({ message: 'É obrigatório selecionar pelo menos um serviço/subcategoria para se registar como motorista.' });
    }

    const driver = new User({
      name,
      email,
      password,
      phoneNumber,
      isDeliveryMan: true,
      deliveryman: {
        name,
        phoneNumber,
        transport_type: final_transport_type,
        transport_color,
        transport_registration: plate,
        vehicle_type_id,
        assigned_base_fee,
        license_front: license_front || licenseNumber || '',
        license_back: license_back || '',
        document_type: document_type || 'bi',
        document_front: document_front || idNumber || '',
        document_back: document_back || '',
        photo: photo || '',
        vihicle_picture: vihicle_picture || '',
        vihicle_picture_front: vihicle_picture_front || '',
        vihicle_picture_back: vihicle_picture_back || '',
        vihicle_inspection: vihicle_inspection || '',
        vihicle_Insurance: vihicle_Insurance || '',
        vihicle_logbook: vihicle_logbook || '',
        Proof_of_Address: Proof_of_Address || '',
        transferPreferences: {
          mPesaNumber: mPesaNumber || '',
          eMolaNumber: eMolaNumber || ''
        },
        providedServices: driverServices
      },
      status: status || 'Pendente',
    });
    await driver.save();
    res.status(201).send({ message: 'Motorista criado', driver });
  })
);

// Get available drivers near a location (public endpoint)
router.get(
  '/available',
  expressAsyncHandler(async (req, res) => {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    const radius = parseFloat(req.query.radius) || 5; // km
    const serviceId = req.query.serviceId;

    const filter = {
      isDeliveryMan: true,
      availability: 'active',
      status: 'Disponível',
      isDeleted: { $ne: true },
    };

    if (serviceId) {
      try {
        let serviceObj = await Service.findById(serviceId);
        if (!serviceObj) {
          serviceObj = await ProviderSubcategory.findById(serviceId);
        }
        if (serviceObj) {
          filter.$or = [
            {
              'deliveryman.providedServices': {
                $elemMatch: {
                  serviceId: new mongoose.Types.ObjectId(serviceId),
                  isAvailable: true
                }
              }
            },
            {
              'deliveryman.transport_type': { $regex: new RegExp('^' + serviceObj.name + '$', 'i') }
            }
          ];
        } else {
          filter['deliveryman.providedServices.serviceId'] = new mongoose.Types.ObjectId(serviceId);
          filter['deliveryman.providedServices.isAvailable'] = true;
        }
      } catch (error) {
        filter['deliveryman.providedServices.serviceId'] = serviceId;
        filter['deliveryman.providedServices.isAvailable'] = true;
      }
    }

    let drivers = await User.find(filter).lean();

    // EXCLUIR MOTORISTAS OCUPADOS (Método 1: flag hasActiveService)
    drivers = drivers.filter(d => !(d.deliveryman && d.deliveryman.hasActiveService));

    // EXCLUIR MOTORISTAS OCUPADOS (Método 2: pedidos ativos na BD)
    const activeOrders = await RequestService.find({
      status: { $nin: ['Finalizado', 'Cancelado', 'Concluído', 'Motorista indisponível', 'Rejeitado'] }
    }).select('deliveryman targetDriverId').lean();

    const busyDriverIds = new Set();
    activeOrders.forEach(order => {
      if (order.deliveryman && order.deliveryman.id) busyDriverIds.add(order.deliveryman.id.toString());
      if (order.targetDriverId) busyDriverIds.add(order.targetDriverId.toString());
    });
    drivers = drivers.filter(d => !busyDriverIds.has(d._id.toString()));

    // EXCLUIR MOTORISTAS SEM SALDO SUFICIENTE
    const { hasSufficientBalance } = await import('../services/walletService.js');
    const driversWithBalance = [];
    for (const d of drivers) {
      if (await hasSufficientBalance(d._id, d)) driversWithBalance.push(d);
    }
    drivers = driversWithBalance;

    // Se não foram fornecidas coordenadas, retornar todos os motoristas disponíveis
    if (!lat || !lng || isNaN(lat) || isNaN(lng)) {
      return res.send({ drivers });
    }

    // Calcular distância de Haversine e filtrar APENAS motoristas dentro do raio
    const toRad = (value) => (value * Math.PI) / 180;
    const calcDistance = (lat1, lon1, lat2, lon2) => {
      const R = 6371;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const nearbyDrivers = [];
    drivers.forEach(driver => {
      let dLat, dLng;
      if (driver.locationGeo && driver.locationGeo.coordinates &&
        driver.locationGeo.coordinates[0] !== 0 && driver.locationGeo.coordinates[1] !== 0) {
        dLng = driver.locationGeo.coordinates[0];
        dLat = driver.locationGeo.coordinates[1];
      } else if (driver.latitude && driver.longitude &&
        parseFloat(driver.latitude) !== 0 && parseFloat(driver.longitude) !== 0) {
        dLat = parseFloat(driver.latitude);
        dLng = parseFloat(driver.longitude);
      }

      if (dLat && dLng) {
        const dist = calcDistance(lat, lng, dLat, dLng);
        // APENAS incluir motoristas dentro do raio solicitado
        if (dist <= radius) {
          driver.distance = dist;
          nearbyDrivers.push(driver);
        } else {
          console.log(`[/available] ⚠️ Motorista ${driver.name} (${driver._id}) excluído: ${dist.toFixed(2)}km > raio ${radius}km`);
        }
      } else {
        console.log(`[/available] ⚠️ Motorista ${driver.name} (${driver._id}) sem GPS válido — locationGeo: ${JSON.stringify(driver.locationGeo?.coordinates)}`);
      }
    });

    // Ordenar pelo mais próximo primeiro
    nearbyDrivers.sort((a, b) => a.distance - b.distance);

    console.log(`[/available] lat=${lat} lng=${lng} radius=${radius}km → ${nearbyDrivers.length}/${drivers.length} motoristas dentro do raio`);

    res.send({ drivers: nearbyDrivers });
  })
);

// GET /api/drivers/doc-update-requests â€” Admin lista pedidos de documentos
router.get(
  '/doc-update-requests',
  isAuth,
  isSellerOrAdmin,
  expressAsyncHandler(async (req, res) => {
    const { status } = req.query;
    const filter = { type: 'profile_update' };
    if (status) filter.status = status.toUpperCase();
    const requests = await DeliverymanUpdateRequest.find(filter)
      .populate('deliverymanId', 'name email deliveryman')
      .populate('reviewedBy', 'name')
      .sort({ requestedAt: -1 });
    res.send({ requests, total: requests.length });
  })
);

// PUT /api/drivers/doc-update-requests/:id/review â€” Admin aprova ou rejeita pedido de docs
router.put(
  '/doc-update-requests/:id/review',
  isAuth,
  isSellerOrAdmin,
  expressAsyncHandler(async (req, res) => {
    const { decision, rejectionReason } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).send({ message: 'Decisão inválida. Use APPROVED ou REJECTED.' });
    }

    const request = await DeliverymanUpdateRequest.findById(req.params.id);
    if (!request || request.type !== 'profile_update') {
      return res.status(404).send({ message: 'Pedido não encontrado.' });
    }
    if (request.status !== 'PENDING') {
      return res.status(400).send({ message: 'Este pedido já foi processado.' });
    }

    request.status = decision;
    request.reviewedAt = new Date();
    request.reviewedBy = req.user._id;
    request.reason = rejectionReason || '';
    await request.save();

    // Atualizar perfil do motorista
    const driver = await User.findById(request.deliverymanId);
    if (driver) {
      if (decision === 'APPROVED') {
        const fields = request.updatedFields instanceof Map ? Object.fromEntries(request.updatedFields) : (request.updatedFields || {});
        // Se houver transport_type pendente de alteracao, atualiza o perfil do motorista
        if (fields.transport_type) {
          driver.deliveryman.transport_type = fields.transport_type;

          if (fields.assigned_base_fee !== undefined) {
            driver.deliveryman.assigned_base_fee = fields.assigned_base_fee;
            driver.providedServices = [{
              serviceId: fields.transport_type,
              customBasePrice: fields.assigned_base_fee
            }];
          } else {
            // Caso não haja base fee atualizada, pelo menos altera o servico mantendo a fee anterior ou null
            driver.providedServices = [{
              serviceId: fields.transport_type,
              customBasePrice: driver.deliveryman.assigned_base_fee
            }];
          }
        } else {
          driver.deliveryman.docUpdateStatus = 'Aprovado';
        }
      } else {
        driver.deliveryman.docUpdateStatus = 'Nenhum';
      }
      driver.markModified('deliveryman');
      await driver.save();
    }

    // Notificação push opcional
    if (driver?.deviceToken) {
      try {
        const { Expo } = await import('expo-server-sdk');
        const expo = new Expo();
        const msg = decision === 'APPROVED'
          ? 'O seu pedido para atualizar documentos foi aprovado! Pode agora editar o seu perfil.'
          : 'O seu pedido para atualizar documentos foi rejeitado.';
        await expo.sendPushNotificationsAsync([{
          to: driver.deviceToken,
          sound: 'default',
          title: 'Atualização de Documentos',
          body: msg,
        }]);
      } catch (err) {
        console.error('Erro ao enviar push notification:', err);
      }
    }

    res.send({ message: `Pedido ${decision === 'APPROVED' ? 'Aprovado' : 'Rejeitado'}`, request });
  })
);

// ============================================================
// POST /api/drivers/price-request â€” Motorista submete pedido de alteração de preço
router.post(
  '/price-request',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const { requestedPrice } = req.body;
    if (!requestedPrice || isNaN(requestedPrice) || Number(requestedPrice) <= 0) {
      return res.status(400).send({ message: 'Valor inválido. O preço deve ser maior que 0.' });
    }

    const driver = await User.findById(req.user._id);
    if (!driver || !driver.isDeliveryMan) {
      return res.status(404).send({ message: 'Motorista não encontrado.' });
    }

    // Cancelar qualquer pedido pendente anterior
    await DeliverymanUpdateRequest.updateMany(
      { deliverymanId: req.user._id, type: 'price_change', status: 'PENDING' },
      { status: 'REJECTED', reason: 'Substituído por novo pedido' }
    );

    // Criar novo pedido
    const priceRequest = await DeliverymanUpdateRequest.create({
      deliverymanId: req.user._id,
      type: 'price_change',
      previousPrice: driver.deliveryman?.customPrice || driver.deliveryman?.assigned_base_fee || 0,
      requestedPrice: Number(requestedPrice),
      status: 'PENDING',
    });

    // Marcar no perfil do motorista como pendente
    driver.deliveryman.pendingCustomPrice = Number(requestedPrice);
    driver.deliveryman.priceRequestStatus = 'Pendente';
    await driver.save();

    res.status(201).send({ message: 'Pedido de alteração de preço submetido com sucesso.', request: priceRequest });
  })
);

// PUT /api/drivers/price-request/toggle â€” Motorista activa/desactiva preço personalizado
router.put(
  '/price-request/toggle',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const { allowCustomPrice } = req.body;
    const driver = await User.findById(req.user._id);
    if (!driver || !driver.isDeliveryMan) {
      return res.status(404).send({ message: 'Motorista não encontrado.' });
    }
    driver.deliveryman.allowCustomPrice = !!allowCustomPrice;
    await driver.save();
    res.send({ message: 'Preferência de preço atualizada.', allowCustomPrice: driver.deliveryman.allowCustomPrice });
  })
);

// GET /api/drivers/price-requests â€” Admin lista pedidos de alteração de preço
router.get(
  '/price-requests',
  isAuth,
  isSellerOrAdmin,
  expressAsyncHandler(async (req, res) => {
    const { status } = req.query;
    const filter = { type: 'price_change' };
    if (status) filter.status = status.toUpperCase();
    const requests = await DeliverymanUpdateRequest.find(filter)
      .populate('deliverymanId', 'name email deliveryman')
      .populate('reviewedBy', 'name')
      .sort({ requestedAt: -1 });
    res.send({ requests, total: requests.length });
  })
);

// PUT /api/drivers/price-requests/:id/review â€” Admin aprova ou rejeita
router.put(
  '/price-requests/:id/review',
  isAuth,
  isSellerOrAdmin,
  expressAsyncHandler(async (req, res) => {
    const { decision, rejectionReason } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).send({ message: 'Decisão inválida. Use APPROVED ou REJECTED.' });
    }

    const request = await DeliverymanUpdateRequest.findById(req.params.id);
    if (!request || request.type !== 'price_change') {
      return res.status(404).send({ message: 'Pedido não encontrado.' });
    }
    if (request.status !== 'PENDING') {
      return res.status(400).send({ message: 'Este pedido já foi processado.' });
    }

    request.status = decision;
    request.reviewedAt = new Date();
    request.reviewedBy = req.user._id;
    request.reason = rejectionReason || '';
    await request.save();

    // Atualizar perfil do motorista
    const driver = await User.findById(request.deliverymanId);
    if (driver) {
      if (decision === 'APPROVED') {
        driver.deliveryman.customPrice = request.requestedPrice;
        driver.deliveryman.priceRequestStatus = 'Aprovado';
        driver.deliveryman.pendingCustomPrice = null;
      } else {
        driver.deliveryman.priceRequestStatus = 'Rejeitado';
        driver.deliveryman.priceRequestRejectionReason = rejectionReason || '';
        driver.deliveryman.pendingCustomPrice = null;
      }
      driver.markModified('deliveryman');
      await driver.save();
    }

    // Notificação push (se tiver deviceToken)
    if (driver?.deviceToken) {
      try {
        const { Expo } = await import('expo-server-sdk');
        const expo = new Expo();
        const msg = decision === 'APPROVED'
          ? `âœ… O seu preço de ${request.requestedPrice} MT foi aprovado!`
          : `âŒ O seu pedido de preço foi rejeitado. Motivo: ${rejectionReason || 'Não especificado'}`;
        await expo.sendPushNotificationsAsync([{ to: driver.deviceToken, title: 'Nhiquela â€” Preço', body: msg }]);
      } catch (e) { /* ignore push errors */ }
    }

    res.send({ message: `Pedido ${decision === 'APPROVED' ? 'aprovado' : 'rejeitado'} com sucesso.` });
  })
);

// Get driver by ID (auth driver or admin)
router.get(
  '/:id',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const driver = await User.findById(req.params.id).populate('deliveryman.providedServices.serviceId');
    if (!driver || !driver.isDeliveryMan) {
      return res.status(404).send({ message: 'Motorista não encontrado' });
    }
    // Allow self or admin
    if (req.user._id !== driver._id.toString() && !req.user.isAdmin) {
      return res.status(403).send({ message: 'Acesso negado' });
    }
    res.send(driver);
  })
);

// Update driver (admin or self)
router.put(
  '/:id',
  isAuth,
  isSellerOrAdmin,
  [
    body('name').optional().notEmpty().withMessage('Nome não pode ser vazio'),
    body('email').optional().isEmail().withMessage('Email inválido'),
    body('phoneNumber').optional().notEmpty().withMessage('Telefone não pode ser vazio'),
    body('password').optional().isLength({ min: 6 }).withMessage('Senha deve ter ao menos 6 caracteres'),
  ],
  expressAsyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    const driver = await User.findById(req.params.id);
    if (!driver || !driver.isDeliveryMan) {
      return res.status(404).send({ message: 'Motorista não encontrado' });
    }    const { 
      name, email, phoneNumber, password, 
      transport_type, transport_color, plate, 
      licenseNumber, idNumber, document_type, status, vehicle_type_id, providedServices,
      photo, vihicle_picture, vihicle_picture_front, vihicle_picture_back,
      vihicle_inspection, vihicle_Insurance, vihicle_logbook,
      license_front, license_back, document_front, document_back,
      Proof_of_Address, mPesaNumber, eMolaNumber
    } = req.body;
    if (name) driver.name = name;
    if (email) driver.email = email;
    if (phoneNumber) driver.phoneNumber = phoneNumber;
    if (password) driver.password = password;
    if (status) {
      driver.status = status;
      // Sincroniza register_conformance com o status para que o app mobile
      // reflita imediatamente a decisão tomada no painel de administração.
      if (!driver.deliveryman) driver.deliveryman = {};
      if (status === 'Disponível') {
        driver.deliveryman.register_conformance = 'CONFORMANCE';
      } else if (status === 'Inativo') {
        driver.deliveryman.register_conformance = 'INCONFORMANCE';
      } else if (status === 'Pendente') {
        driver.deliveryman.register_conformance = 'PENDING_CONFORMANCE';
      }
    }

    // Process VehicleType
    if (vehicle_type_id || transport_type || transport_color || plate || licenseNumber || idNumber || document_type || providedServices || 
        photo !== undefined || vihicle_picture !== undefined || vihicle_picture_front !== undefined || vihicle_picture_back !== undefined ||
        vihicle_inspection !== undefined || vihicle_Insurance !== undefined || vihicle_logbook !== undefined ||
        license_front !== undefined || license_back !== undefined || document_front !== undefined || document_back !== undefined ||
        Proof_of_Address !== undefined || mPesaNumber !== undefined || eMolaNumber !== undefined) {
      driver.deliveryman = driver.deliveryman || {};

      if (name) driver.deliveryman.name = name;
      if (phoneNumber) driver.deliveryman.phoneNumber = phoneNumber;
      if (transport_type) driver.deliveryman.transport_type = transport_type;
      if (transport_color) driver.deliveryman.transport_color = transport_color;
      if (plate) driver.deliveryman.transport_registration = plate;
      if (licenseNumber && !license_front) driver.deliveryman.license_front = licenseNumber;
      if (document_type) driver.deliveryman.document_type = document_type;
      if (idNumber && !document_front) driver.deliveryman.document_front = idNumber;

      if (photo !== undefined) driver.deliveryman.photo = photo;
      if (vihicle_picture !== undefined) driver.deliveryman.vihicle_picture = vihicle_picture;
      if (vihicle_picture_front !== undefined) driver.deliveryman.vihicle_picture_front = vihicle_picture_front;
      if (vihicle_picture_back !== undefined) driver.deliveryman.vihicle_picture_back = vihicle_picture_back;
      if (vihicle_inspection !== undefined) driver.deliveryman.vihicle_inspection = vihicle_inspection;
      if (vihicle_Insurance !== undefined) driver.deliveryman.vihicle_Insurance = vihicle_Insurance;
      if (vihicle_logbook !== undefined) driver.deliveryman.vihicle_logbook = vihicle_logbook;
      if (license_front !== undefined) driver.deliveryman.license_front = license_front;
      if (license_back !== undefined) driver.deliveryman.license_back = license_back;
      if (document_front !== undefined) driver.deliveryman.document_front = document_front;
      if (document_back !== undefined) driver.deliveryman.document_back = document_back;
      if (Proof_of_Address !== undefined) driver.deliveryman.Proof_of_Address = Proof_of_Address;

      if (mPesaNumber !== undefined || eMolaNumber !== undefined) {
        driver.deliveryman.transferPreferences = driver.deliveryman.transferPreferences || {};
        if (mPesaNumber !== undefined) driver.deliveryman.transferPreferences.mPesaNumber = mPesaNumber;
        if (eMolaNumber !== undefined) driver.deliveryman.transferPreferences.eMolaNumber = eMolaNumber;
      }

      if (Array.isArray(providedServices)) {
        driver.deliveryman.providedServices = providedServices.map(id => ({ serviceId: id, isAvailable: true }));
      }

      if (vehicle_type_id && (!driver.deliveryman.vehicle_type_id || driver.deliveryman.vehicle_type_id.toString() !== vehicle_type_id.toString())) {
        const VehicleType = (await import('../models/VehicleTypeModel.js')).default;
        const vType = await VehicleType.findById(vehicle_type_id);
        if (vType) {
          driver.deliveryman.vehicle_type_id = vehicle_type_id;
          driver.deliveryman.assigned_base_fee = vType.basePrice || 0;
          driver.deliveryman.transport_type = vType.name;
        }
      }
    }

    await driver.save();

    // ðŸ”” Notifica o motorista em tempo real via Socket.io (dupla estratégia)
    try {
      const io = req.app.get('io');
      const users = req.app.get('users') || [];

      const payload = {
        status: driver.status,
        register_conformance: driver.deliveryman?.register_conformance,
        isApproved: driver.status === 'Disponível',
        message: driver.status === 'Disponível'
          ? 'âœ… A sua conta foi aprovada! Já pode receber pedidos.'
          : driver.status === 'Inativo'
            ? 'âŒ A sua conta foi suspensa. Contacte o suporte.'
            : 'â³ A sua conta está em análise.',
      };

      if (io && status) {
        // Estratégia 1: Emitir para a sala (room) do motorista
        const room = `driver_${driver._id}`;
        io.to(room).emit('driver_status_updated', payload);
        console.log(`ðŸ“¡ [ROOM] driver_status_updated â†’ ${room}: ${driver.status}`);

        // Estratégia 2: Emitir directamente para o socketId do motorista (mais fiável)
        const driverUser = users.find(u => u._id && u._id.toString() === driver._id.toString());
        if (driverUser?.socketId) {
          io.to(driverUser.socketId).emit('driver_status_updated', payload);
          console.log(`ðŸ“¡ [DIRECT] driver_status_updated â†’ socketId ${driverUser.socketId}: ${driver.status}`);
        } else {
          console.warn(`âš ï¸  Motorista ${driver._id} não encontrado nos sockets ligados. Sockets activos: ${users.map(u => u._id).join(', ')}`);
        }
      }
    } catch (socketError) {
      console.error('Erro ao emitir evento socket:', socketError);
    }

    res.send({ message: 'Motorista atualizado', driver });
  })
);

// Delete driver (admin only)
router.delete(
  '/:id',
  isAuth,
  isSellerOrAdmin,
  expressAsyncHandler(async (req, res) => {
    const driver = await User.findById(req.params.id);
    if (!driver || !driver.isDeliveryMan) {
      return res.status(404).send({ message: 'Motorista não encontrado' });
    }
    await driver.deleteOne();
    res.send({ message: 'Motorista removido' });
  })
);

export default router;

// ============================================================
// ROTAS DE PREÇO PERSONALIZADO
// ============================================================



// ============================================================
// PEDIDOS DE ATUALIZAÇÃO DE DOCUMENTOS (DOC UPDATE)
// ============================================================

// POST /api/drivers/doc-update-request â€” Motorista submete pedido de alteração de documentos
router.post(
  '/doc-update-request',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const driver = await User.findById(req.user._id);
    if (!driver || !driver.isDeliveryMan) {
      return res.status(404).send({ message: 'Motorista não encontrado.' });
    }

    // Cancelar qualquer pedido pendente anterior do mesmo tipo
    await DeliverymanUpdateRequest.updateMany(
      { deliverymanId: req.user._id, type: 'profile_update', status: 'PENDING' },
      { status: 'REJECTED', reason: 'Substituído por novo pedido' }
    );

    // Criar novo pedido
    const docRequest = await DeliverymanUpdateRequest.create({
      deliverymanId: req.user._id,
      type: 'profile_update',
      status: 'PENDING',
    });

    // Atualizar estado no motorista
    if (!driver.deliveryman) driver.deliveryman = {};
    driver.deliveryman.docUpdateStatus = 'Pendente';
    await driver.save();

    res.send({ message: 'Pedido de atualização enviado com sucesso.', docRequest });
  })
);

router.post(
  '/appeal-ban',
  isAuth,
  expressAsyncHandler(async (req, res) => {
    const { justification } = req.body;
    if (!justification) return res.status(400).send({ message: 'Justificação obrigatória.' });

    const driver = await User.findById(req.user._id);
    if (!driver || !driver.isBanned) return res.status(400).send({ message: 'Apenas motoristas bloqueados podem recorrer.' });

    driver.banAppealJustification = justification;
    await driver.save();

    res.send({ message: 'Justificação submetida com sucesso.', driver });
  })
);
