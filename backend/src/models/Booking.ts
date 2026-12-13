import mongoose, { Document, Model, Schema, Types } from "mongoose";

export interface IBooking extends Document {
  bookingReference: string;
  user: Types.ObjectId;
  event: Types.ObjectId;
  tickets: number;
  ticketPriceAtBooking: number;
  totalPrice: number;
  bookingDate: Date;
  status: "CONFIRMED" | "CANCELLED";
  createdAt: Date;
}

const bookingSchema = new Schema<IBooking>({
  bookingReference: { type: String, required: true, unique: true },
  user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  event: { type: Schema.Types.ObjectId, ref: "Event", required: true, index: true },
  tickets: { type: Number, required: true, min: 1, validate: Number.isInteger },
  ticketPriceAtBooking: { type: Number, required: true, min: 0.01 },
  totalPrice: { type: Number, required: true },
  bookingDate: { type: Date, default: Date.now },
  status: { type: String, enum: ["CONFIRMED", "CANCELLED"], default: "CONFIRMED" }
}, { timestamps: { createdAt: true, updatedAt: false } });

export const Booking: Model<IBooking> = mongoose.model<IBooking>("Booking", bookingSchema);
