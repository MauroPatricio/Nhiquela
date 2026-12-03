// paymentRouterEmola.js

import express from 'express';
import axios from 'axios';
import Payment from '../models/PaymentModel.js';
import Order from '../models/OrderModel.js';
import expressAsyncHandler from 'express-async-handler';
import { isAuth, isAdmin } from '../utils.js';

const paymentRouterEmola = express.Router();

const EMOLA_BASE_URL = process.env.EMOLA_BASE_URL || 'https://testewallet.vitae-erp.co.mz/api/nhiquela+';
const AUTH_URL = `${EMOLA_BASE_URL}/token/auth`;
const PUSH_USSD_URL = `${EMOLA_BASE_URL}/push-ussd`;
const DISBURSE_URL = `${EMOLA_BASE_URL}/disbursement-b2c`;
const BALANCE_URL = `${EMOLA_BASE_URL}/balance`;

let bearerToken = null;

// Autenticar e obter token
async function getAuthToken() {
  try {
    const response = await axios.post(AUTH_URL, {
      nhiquela_email: process.env.EMOLA_EMAIL || '',
      userkey: process.env.EMOLA_USER_KEY || '',
      uId: process.env.EMOLA_UID || '',
    });
    bearerToken = response.data.token || response.data.access_token;
    return bearerToken;
  } catch (error) {
    console.error('Erro ao autenticar:', error.response?.data || error.message);
    throw new Error('Falha na autentica��o com API Vitae');
  }
}

// Middleware para garantir token v�lido
async function ensureToken(req, res, next) {
  if (!bearerToken) {
    try {
      await getAuthToken();
    } catch (err) {
      return res.status(500).json({ error: 'Autentica��o falhou' });
    }
  }
  next();
}

// Enviar solicita��o de pagamento via Push USSD
paymentRouterEmola.post('/pay', isAuth, ensureToken, expressAsyncHandler(async (req, res) => {
  const { phone, amount, orderId } = req.body;

  if (!phone || !amount || !orderId) {
    return res.status(400).json({ error: 'Campos obrigat�rios: phone, amount, orderId' });
  }

  const transId = `NHIQUELA-${Date.now()}`;
  const refNo = `NHIQUELA+${orderId}`;

  try {
    const response = await axios.post(PUSH_USSD_URL, {
      msisdn: phone,
      transId,
      smsContent: `Pagamento de pedido ${orderId}`,
      transAmount: amount,
      language: 'pt',
      refNo,
    }, {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });

    // Registra o pagamento no banco
    const paymentData = new Payment({
      senderNumber: phone,
      receiverNumber: 'NHIQUELA',
      amount: amount.toString(),
      code: response.data.code || transId,
      description: 'Pagamento via Emola',
      transation: transId,
      transaction: transId,
      status: 'pending',
      orderId,
      conversationId: response.data.conversationId || 'N/A',
      reference: refNo,
      paid: false,
      descriptionOfPayment: `Pagamento iniciado por ${phone}`,
    });

    await paymentData.save();

    res.status(200).json({
      message: 'Solicita��o de pagamento enviada com sucesso',
      data: response.data,
    });
  } catch (err) {
    console.error('Erro no pagamento Emola:', err.response?.data || err.message);
    res.status(500).json({ error: 'Erro ao enviar solicita��o Emola' });
  }
}));

// Verificar saldo
paymentRouterEmola.get('/balance', isAuth, isAdmin, ensureToken, expressAsyncHandler(async (req, res) => {
  try {
    const response = await axios.get(BALANCE_URL, {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });
    res.status(200).json(response.data);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao obter saldo' });
  }
}));

// Fazer disbursement (pagamento ao fornecedor)
paymentRouterEmola.post('/disburse', isAuth, isAdmin, ensureToken, expressAsyncHandler(async (req, res) => {
  const { phone, amount, orderId } = req.body;

  if (!phone || !amount || !orderId) {
    return res.status(400).json({ error: 'Campos obrigat�rios: phone, amount, orderId' });
  }

  const transaction_id = `NHIQUELA-${orderId}`;

  try {
    const response = await axios.post(DISBURSE_URL, {
      phone_number: phone,
      transaction_id,
      amount,
      message: 'NHIQUELA Payment for services',
    }, {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    });

    res.status(200).json({
      message: 'Pagamento ao fornecedor enviado com sucesso',
      data: response.data,
    });
  } catch (err) {
    console.error('Erro ao fazer disbursement:', err.response?.data || err.message);
    res.status(500).json({ error: 'Erro ao enviar disbursement' });
  }
}));

// Webhook para confirma��o ass�ncrona do E-Mola
paymentRouterEmola.post('/webhook', expressAsyncHandler(async (req, res) => {
  console.log('?? Webhook E-Mola Recebido:', req.body);
  
  // Exemplo de estrutura que a Vitae/E-mola envia no body do webhook
  // Deve ajustar as propriedades abaixo caso a documenta��o da Vitae use nomes diferentes.
  const { reference, transId, status } = req.body;

  if (!reference) {
    return res.status(400).send({ error: 'Refer�ncia n�o fornecida no webhook' });
  }

  try {
    const payment = await Payment.findOne({ reference });
    
    if (!payment) {
      console.error('? Pagamento n�o encontrado para a refer�ncia:', reference);
      return res.status(404).send({ error: 'Pagamento n�o encontrado' });
    }

    // "SUCCESS" ou "0" � o c�digo comum para sucesso, depende da API E-Mola.
    if (status === 'SUCCESS' || status === '0' || status === 'COMPLETED') {
      payment.paid = true;
      payment.status = 'Sucesso';
      payment.transaction = transId || payment.transaction;
      await payment.save();
      if (payment.orderId) {
        await Order.findByIdAndUpdate(payment.orderId, {
          $set: { isPaid: true, paidAt: new Date() },
        });
      }
      console.log(`? Pagamento E-Mola ${reference} confirmado com sucesso!`);
    } else {
      payment.paid = false;
      payment.status = 'Falha';
      await payment.save();
      console.log(`? Pagamento E-Mola ${reference} falhou ou foi cancelado. Status: ${status}`);
    }

    res.status(200).send({ message: 'Webhook processado' });
  } catch (error) {
    console.error('Erro ao processar webhook E-Mola:', error);
    res.status(500).send({ error: 'Erro interno' });
  }
}));

export default paymentRouterEmola;
