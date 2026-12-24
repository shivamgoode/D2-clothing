import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  name: { type: String, required: true },
  image: { type: String, default: "" },
  sku: { type: String, default: "" },
  size: { type: String, required: true },
  color: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
}, { _id: false });

const cancellationRequestSchema = new mongoose.Schema({
  status: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
  reason: { type: String, trim: true, maxlength: 500, default: "" },
  requestedAt: { type: Date, default: null },
  reviewedAt: { type: Date, default: null },
  adminNote: { type: String, trim: true, maxlength: 500, default: "" },
}, { _id: false });

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, index: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", index: true },
  checkoutKey: { type: String, immutable: true },
  checkoutHash: { type: String, immutable: true },
  customer: {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    phone: { type: String, required: true, trim: true },
  },
  shippingAddress: {
    address: { type: String, required: true, trim: true },
    apartment: { type: String, trim: true, default: "" },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true },
    country: { type: String, default: "India" },
  },
  items: { type: [orderItemSchema], required: true },
  subtotal: { type: Number, required: true, min: 0 },
  shipping: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ["pending", "confirmed", "packed", "shipped", "delivered", "cancelled"], default: "pending", index: true },
  paymentStatus: { type: String, enum: ["pending", "paid", "refunded", "failed"], default: "pending" },
  paymentMethod: { type: String, enum: ["manual", "cod", "stripe", "stripe_upi"], default: "manual" },
  stripeCheckoutSessionId: { type: String, trim: true, default: "", index: true },
  stripeRefundPending: { type: Boolean, default: false },
  stripeRefundId: { type: String, default: "" },
  stripePaymentIntentId: { type: String, trim: true, default: "" },
  trackingNumber: { type: String, trim: true, default: "" },
  cancellationRequest: { type: cancellationRequestSchema, default: () => ({}) },
  stockReturnedAt: { type: Date, default: null },
  adminDeletedAt: { type: Date, default: null },
  customerNote: { type: String, trim: true, maxlength: 1000, default: "" },
}, { timestamps: true });

orderSchema.index({ createdAt: -1, status: 1 });
orderSchema.index({ customerId: 1, checkoutKey: 1 }, {
  unique: true,
  partialFilterExpression: { checkoutKey: { $type: "string" } },
});

export default mongoose.model("Order", orderSchema);
