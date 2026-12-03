import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(

  {
    senderNumber: { type: String, require: true },
    amount: { type: String, require: true },
    code: { type: String, require: true },
    description: { type: String, required: true },
    transation: { type: String },
    transaction: { type: String },
    status: { type: String, default: 'pending' },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    conversationId: { type: String },
    reference: { type: String, required: true },
    paid: { type: Boolean, default: false },
    receiverNumber: { type: String, required: true },
    descriptionOfPayment: { type: String},

  },
  {
    timestamps: true,
  }
);

const Payment = mongoose.model('Payment', paymentSchema);

export default Payment;
