import mongoose from "mongoose";
import { randomBytes } from "node:crypto";

const customerSchema = new mongoose.Schema({
  customerId: { type: String, unique: true, index: true },
  firstName: { type: String, required: true, trim: true, maxlength: 80 },
  lastName: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
  phone: { type: String, required: true, trim: true, maxlength: 30 },
  passwordHash: { type: String, required: true, select: false },
}, { timestamps: true });

customerSchema.pre("validate", function assignCustomerId() {
  if (!this.customerId) this.customerId = `D2C-${randomBytes(8).toString("hex").toUpperCase()}`;
});

export default mongoose.model("Customer", customerSchema);
