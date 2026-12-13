import mongoose, { Document, Model, Schema } from "mongoose";

export interface IEvent extends Document {
  eventCode: string;
  name: string;
  description: string;
  category: string;
  venue: string;
  dateTime: Date;
  ticketPrice: number;
  totalSeats: number;
  availableSeats: number;
  imageUrl: string;
  galleryImages: string[];
  status: "PUBLISHED" | "DRAFT";
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema = new Schema<IEvent>({
  eventCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  category: { type: String, enum: ["Concert", "Conference", "Sports", "Theatre", "Festival", "Other"], required: true },
  venue: { type: String, required: true, trim: true },
  dateTime: { type: Date, required: true },
  ticketPrice: { type: Number, required: true, min: 0.01 },
  totalSeats: { type: Number, required: true, min: 1, validate: Number.isInteger },
  availableSeats: { type: Number, required: true, min: 0, validate: Number.isInteger },
  imageUrl: { type: String, required: true },
  galleryImages: { type: [String], default: [], validate: (images: string[]) => images.length <= 8 },
  status: { type: String, enum: ["PUBLISHED", "DRAFT"], default: "PUBLISHED" }
}, { timestamps: true });

eventSchema.index({ name: "text", venue: "text", category: 1, dateTime: 1 });

export const Event: Model<IEvent> = mongoose.model<IEvent>("Event", eventSchema);
