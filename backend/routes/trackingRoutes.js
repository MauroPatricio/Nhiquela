import express from 'express';
import expressAsyncHandler from 'express-async-handler';
import { isAuth } from '../utils.js';
import Tracking from '../models/TrackingModel.js';
import Order from '../models/OrderModel.js';
import User from '../models/UserModel.js';
import RequestService from '../models/RequestServiceModel.js';
import { calculateETA } from './osrmRoutes.js';

const router = express.Router();

// Driver starts a new tracking session
router.post('/start', isAuth, expressAsyncHandler(async (req, res) => {
  const { orderId, latitude, longitude } = req.body;
  const driverId = req.user._id;
  await Tracking.create({ orderId, driverId, latitude, longitude });
  res.send({ message: 'Tracking started' });
}));

const updateTrackingHandler = expressAsyncHandler(async (req, res) => {
  const { orderId, latitude, longitude, speed, heading } = req.body;
  const driverId = req.user._id;

  // Só tentamos guardar o rastro (Tracking) se houver um orderId válido. 
  // Um motorista pode estar apenas "Online" à espera de pedidos (sem orderId).
  if (orderId && orderId !== 'null' && orderId !== 'undefined') {
    await Tracking.findOneAndUpdate(
      { orderId, driverId },
      { latitude, longitude, speed: Number(speed) || 0, heading: Number(heading) || 0, timestamp: Date.now() },
      { upsert: true }
    );
  }

  await User.updateOne(
    { _id: driverId },
    {
      $set: {
        locationGeo: {
          type: 'Point',
          coordinates: [Number(longitude), Number(latitude)]
        },
        latitude: String(latitude),
        longitude: String(longitude),
        speed: Number(speed) || 0,
        heading: Number(heading) || 0,
        lastPingAt: new Date()
      }
    }
  );

  const io = req.app.get('io');
  const hasOrderId = Boolean(orderId && orderId !== 'null' && orderId !== 'undefined');
  if (io && hasOrderId) {
    const locPayload = {
      orderId,
      driverId: String(driverId),
      lat: latitude,
      lng: longitude,
      latitude,
      longitude,
      speed: Number(speed) || 0,
      heading: Number(heading) || 0,
    };
    io.to(`order_${orderId}`).emit('driverLocation', locPayload);
    io.to(`order_${orderId}`).emit('driver_location_update', locPayload);
  }

  // Calculate and emit ETA
  if (hasOrderId) {
    try {
      const order = await Order.findById(orderId) || await RequestService.findById(orderId);

      let destLng = null;
      let destLat = null;

      if (order) {
        if (order.destinationDetails && order.destinationDetails.lat) {
          destLng = order.destinationDetails.lng;
          destLat = order.destinationDetails.lat;
        } else if (order.deliveryAddress && (order.deliveryAddress.lat || order.deliveryAddress.latitude)) {
          destLng = order.deliveryAddress.lng || order.deliveryAddress.longitude;
          destLat = order.deliveryAddress.lat || order.deliveryAddress.latitude;
        } else if (order.deliveryLocation && order.deliveryLocation.lat) {
          destLng = order.deliveryLocation.lng;
          destLat = order.deliveryLocation.lat;
        }
      }

      if (destLng && destLat) {
        const origin = `${longitude},${latitude}`;
        const destination = `${destLng},${destLat}`;
        const eta = await calculateETA(origin, destination);
        if (eta && io) {
          io.to(`order_${orderId}`).emit('etaUpdate', { eta });
        }
      }
    } catch (error) {
      console.error('ETA Calculation Error:', error.message);
    }
  }

  res.send({ message: 'Location updated' });
});

// Driver updates position (Supports both POST and PUT methods)
router.post('/update', isAuth, updateTrackingHandler);
router.put('/update', isAuth, updateTrackingHandler);

// Consumer asks for ETA
router.get('/eta', isAuth, expressAsyncHandler(async (req, res) => {
  const { orderId } = req.query;
  const tracking = await Tracking.findOne({ orderId }).sort({ timestamp: -1 });
  const order = await Order.findById(orderId) || await RequestService.findById(orderId);
  
  if (!tracking || !order) return res.status(404).send({ message: 'Tracking not found' });
  
  let destLng = null;
  let destLat = null;

  if (order.destinationDetails && order.destinationDetails.lat) {
    destLng = order.destinationDetails.lng;
    destLat = order.destinationDetails.lat;
  } else if (order.deliveryAddress && (order.deliveryAddress.lat || order.deliveryAddress.latitude)) {
    destLng = order.deliveryAddress.lng || order.deliveryAddress.longitude;
    destLat = order.deliveryAddress.lat || order.deliveryAddress.latitude;
  } else if (order.deliveryLocation && order.deliveryLocation.lat) {
    destLng = order.deliveryLocation.lng;
    destLat = order.deliveryLocation.lat;
  }

  if (destLng && destLat) {
    const origin = `${tracking.longitude},${tracking.latitude}`;
    const destination = `${destLng},${destLat}`;
    const eta = await calculateETA(origin, destination);
    res.send({ eta });
  } else {
    res.status(400).send({ message: 'Destino não configurado' });
  }
}));

// Consumer asks for driver's current position for a given order (with fallback)
router.get('/:orderId', isAuth, expressAsyncHandler(async (req, res) => {
  const { orderId } = req.params;
  
  // 1. Try to find the latest update in Tracking collection
  const tracking = await Tracking.findOne({ orderId }).sort({ timestamp: -1 });
  if (tracking) {
    return res.send({
      latitude: tracking.latitude,
      longitude: tracking.longitude,
      speed: tracking.speed || 0,
      heading: tracking.heading || 0,
      timestamp: tracking.timestamp
    });
  }

  // 2. Fallback: retrieve the order and check the driver's current profile position
  let order = await RequestService.findById(orderId);
  if (!order) {
    order = await Order.findById(orderId);
  }

  if (order) {
    // Both RequestService and Order might have driver info in different fields
    const driverId = order.targetDriverId || order.deliveryman?.id || order.driverId;
    if (driverId) {
      const driver = await User.findById(driverId);
      if (driver && driver.latitude && driver.longitude) {
        return res.send({
          latitude: Number(driver.latitude),
          longitude: Number(driver.longitude),
          speed: Number(driver.speed) || 0,
          heading: Number(driver.heading) || 0,
          timestamp: driver.lastPingAt || new Date()
        });
      }
    }
  }

  res.status(404).send({ message: 'Localização do motorista não encontrada' });
}));

export default router;
