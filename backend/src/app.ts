import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { z } from "zod";
import mongoose from "mongoose";
import { User } from "./models/User";
import { Event } from "./models/Event";
import { Booking } from "./models/Booking";
import { authenticate, requireAdmin, AuthRequest } from "./middleware/auth";
import { getJwtSecret } from "./config";

export const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173", credentials: true }));
app.use(express.json());

const eventImageDirectory = path.resolve(__dirname, "../uploads/events");
const eventImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(Object.assign(new Error("Upload a JPG, PNG, or WebP image."), { status: 400 }));
      return;
    }
    callback(null, true);
  }
});

const eventImageExtension = (image: Buffer) => {
  if (image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff) return "jpg";
  if (image.length >= 8 && image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (image.length >= 12 && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
};

app.use("/api/uploads/events", express.static(eventImageDirectory, { index: false }));

const signToken = (id: string) => jwt.sign({ id }, getJwtSecret(), { expiresIn: "7d" });
const cleanUser = (user: any) => ({ id: user._id, name: user.name, email: user.email, role: user.role });
const eventDateRangeSchema = z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }).refine(
  ({ from, to }) => !from || !to || from <= to,
  { message: "The start date must be before the end date" }
);
const eventImageUrlSchema = z.union([
  z.string().url(),
  z.string().regex(/^\/api\/uploads\/events\/[0-9a-f-]+\.(jpg|png|webp)$/i)
]);
const upcomingDateRange = (from?: Date, to?: Date) => {
  const now = new Date();
  const start = from && from > now ? from : now;
  return { $gte: start, ...(to ? { $lte: to } : {}) };
};
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

app.post("/api/auth/register", async (req, res, next) => {
  try {
    const input = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(8) }).parse(req.body);
    if (await User.findOne({ email: input.email.toLowerCase() })) return res.status(409).json({ message: "Email already registered" });
    const user = await User.create(input);
    res.status(201).json({ token: signToken(user.id), user: cleanUser(user) });
  } catch (error) { next(error); }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const input = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await User.findOne({ email: input.email.toLowerCase() }).select("+password");
    if (!user || !(await user.comparePassword(input.password))) return res.status(401).json({ message: "Invalid email or password" });
    res.json({ token: signToken(user.id), user: cleanUser(user) });
  } catch (error) { next(error); }
});

app.put("/api/profile", authenticate, async (req, res, next) => {
  try {
    const { name } = z.object({ name: z.string().trim().min(2).max(80) }).parse(req.body);
    const user = (req as AuthRequest).user!;
    user.name = name;
    await user.save();
    res.json({ user: cleanUser(user) });
  } catch (error) { next(error); }
});

app.put("/api/admin/profile", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { name } = z.object({ name: z.string().trim().min(2).max(80) }).parse(req.body);
    const user = (req as AuthRequest).user!;
    user.name = name;
    await user.save();
    res.json({ user: cleanUser(user) });
  } catch (error) { next(error); }
});

app.get("/api/events", authenticate, async (req, res, next) => {
  try {
    const { search, venue, category, from, to, minPrice, maxPrice, sort = "date", page = "1", limit = "12" } = req.query;
    const includeEnded = z.enum(["true", "false"]).default("false").parse(req.query.includeEnded) === "true";
    const dateRange = eventDateRangeSchema.parse({ from, to });
    const filter: any = { status: "PUBLISHED" };
    if (includeEnded) {
      if (dateRange.from || dateRange.to) {
        filter.dateTime = {
          ...(dateRange.from ? { $gte: dateRange.from } : {}),
          ...(dateRange.to ? { $lte: dateRange.to } : {})
        };
      }
    } else {
      filter.dateTime = upcomingDateRange(dateRange.from, dateRange.to);
    }
    if (search) filter.$or = [{ name: new RegExp(escapeRegex(String(search)), "i") }, { venue: new RegExp(escapeRegex(String(search)), "i") }];
    if (venue) filter.venue = new RegExp(escapeRegex(String(venue)), "i");
    if (category) filter.category = category;
    if (minPrice || maxPrice) filter.ticketPrice = { ...(minPrice ? { $gte: Number(minPrice) } : {}), ...(maxPrice ? { $lte: Number(maxPrice) } : {}) };
    const pageNumber = Math.max(1, Number(page));
    const pageSize = Math.min(50, Math.max(1, Number(limit)));
    const sortOption: any = sort === "price" ? { ticketPrice: 1 } : { dateTime: 1 };
    const eventsQuery = includeEnded && sort !== "price"
      ? Event.aggregate([
          { $match: filter },
          {
            $addFields: {
              endedGroup: { $cond: [{ $lte: ["$dateTime", new Date()] }, 1, 0] },
              dateOrder: {
                $cond: [
                  { $lte: ["$dateTime", new Date()] },
                  { $multiply: [{ $toLong: "$dateTime" }, -1] },
                  { $toLong: "$dateTime" }
                ]
              }
            }
          },
          { $sort: { endedGroup: 1, dateOrder: 1 } },
          { $skip: (pageNumber - 1) * pageSize },
          { $limit: pageSize },
          { $project: { endedGroup: 0, dateOrder: 0 } }
        ])
      : Event.find(filter).sort(sortOption).skip((pageNumber - 1) * pageSize).limit(pageSize);
    const [events, total] = await Promise.all([
      eventsQuery,
      Event.countDocuments(filter)
    ]);
    res.json({ events, pagination: { page: pageNumber, limit: pageSize, total, pages: Math.ceil(total / pageSize) } });
  } catch (error) { next(error); }
});
app.get("/api/events/search", authenticate, async (req, res, next) => {
  try {
    const query = z.object({
      q: z.string().trim().optional(),
      search: z.string().trim().optional(),
      name: z.string().trim().optional(),
      venue: z.string().trim().optional(),
      includeEnded: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
      category: z.enum(["Concert", "Conference", "Sports", "Theatre", "Festival", "Other"]).optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      minPrice: z.coerce.number().nonnegative().optional(),
      maxPrice: z.coerce.number().nonnegative().optional(),
      sort: z.enum(["date", "price"]).default("date"),
      limit: z.coerce.number().int().min(1).max(50).default(50)
    }).superRefine((filters, context) => {
      if (filters.from && filters.to && filters.from > filters.to) {
        context.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date" });
      }
      if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
        context.addIssue({ code: "custom", path: ["maxPrice"], message: "The maximum price must be greater than or equal to the minimum price" });
      }
    }).parse(req.query);
    const filter: any = { status: "PUBLISHED" };
    if (query.includeEnded) {
      if (query.from || query.to) {
        filter.dateTime = {
          ...(query.from ? { $gte: query.from } : {}),
          ...(query.to ? { $lte: query.to } : {})
        };
      }
    } else {
      filter.dateTime = upcomingDateRange(query.from, query.to);
    }
    const text = query.q || query.search;
    if (text) filter.$or = [{ name: new RegExp(escapeRegex(text), "i") }, { venue: new RegExp(escapeRegex(text), "i") }];
    if (query.name) filter.name = new RegExp(escapeRegex(query.name), "i");
    if (query.venue) filter.venue = new RegExp(escapeRegex(query.venue), "i");
    if (query.category) filter.category = query.category;
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      filter.ticketPrice = {
        ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}),
        ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {})
      };
    }
    const sort: Record<string, 1> = query.sort === "price" ? { ticketPrice: 1 } : { dateTime: 1 };
    const events = query.includeEnded && query.sort === "date"
      ? await Event.aggregate([
          { $match: filter },
          {
            $addFields: {
              endedGroup: { $cond: [{ $lte: ["$dateTime", new Date()] }, 1, 0] },
              dateOrder: {
                $cond: [
                  { $lte: ["$dateTime", new Date()] },
                  { $multiply: [{ $toLong: "$dateTime" }, -1] },
                  { $toLong: "$dateTime" }
                ]
              }
            }
          },
          { $sort: { endedGroup: 1, dateOrder: 1 } },
          { $limit: query.limit },
          { $project: { endedGroup: 0, dateOrder: 0 } }
        ])
      : await Event.find(filter).sort(sort).limit(query.limit);
    res.json({ events });
  } catch (error) { next(error); }
});
app.get("/api/events/:id", authenticate, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: "Event not found" });
    res.json(event);
  } catch (error) { next(error); }
});

app.post("/api/events", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const input = z.object({
      eventCode: z.string().min(3), name: z.string().min(2), description: z.string().trim().min(3).max(2000),
      category: z.enum(["Concert","Conference","Sports","Theatre","Festival","Other"]), venue: z.string().min(2),
      dateTime: z.coerce.date(), ticketPrice: z.number().positive(), totalSeats: z.number().int().positive(),
      imageUrl: eventImageUrlSchema, galleryImages: z.array(eventImageUrlSchema).max(8).optional(), status: z.enum(["PUBLISHED","DRAFT"]).optional()
    }).parse(req.body);
    const event = await Event.create({ ...input, availableSeats: input.totalSeats });
    res.status(201).json(event);
  } catch (error: any) {
    if (error?.code === 11000) return res.status(409).json({ message: "Event code already exists" });
    next(error);
  }
});

app.put("/api/events/:id", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: "Event not found" });
    const input = z.object({
      eventCode: z.string().min(3).optional(), name: z.string().min(2).optional(), description: z.string().trim().min(3).max(2000).optional(),
      category: z.enum(["Concert","Conference","Sports","Theatre","Festival","Other"]).optional(), venue: z.string().min(2).optional(),
      dateTime: z.coerce.date().optional(), ticketPrice: z.number().positive().optional(), totalSeats: z.number().int().positive().optional(),
      imageUrl: eventImageUrlSchema.optional(), galleryImages: z.array(eventImageUrlSchema).max(8).optional(), status: z.enum(["PUBLISHED","DRAFT"]).optional()
    }).parse(req.body);
    if (input.totalSeats !== undefined) {
      const booked = event.totalSeats - event.availableSeats;
      if (input.totalSeats < booked) return res.status(400).json({ message: "Capacity cannot be lower than booked tickets" });
      input.totalSeats && (event.availableSeats += input.totalSeats - event.totalSeats);
    }
    Object.assign(event, input);
    await event.save();
    res.json(event);
  } catch (error: any) { if (error?.code === 11000) return res.status(409).json({ message: "Event code already exists" }); next(error); }
});

app.delete("/api/events/:id", authenticate, requireAdmin, async (req, res, next) => {
  try { const event = await Event.findByIdAndDelete(req.params.id); if (!event) return res.status(404).json({ message: "Event not found" }); res.status(204).send(); } catch (error) { next(error); }
});

app.post("/api/events/:id/add-seats", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { seats } = z.object({ seats: z.number().int().positive() }).parse(req.body);
    const event = await Event.findByIdAndUpdate(req.params.id, { $inc: { totalSeats: seats, availableSeats: seats } }, { returnDocument: "after" });
    if (!event) return res.status(404).json({ message: "Event not found" });
    res.json(event);
  } catch (error) { next(error); }
});

app.post("/api/admin/uploads/events", authenticate, requireAdmin, (req, res, next) => {
  eventImageUpload.array("images", 8)(req, res, async (uploadError) => {
    if (uploadError) {
      res.status(400).json({ message: uploadError.message });
      return;
    }
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files?.length) {
      res.status(400).json({ message: "Choose at least one image to upload." });
      return;
    }
    const extensions = files.map((file) => eventImageExtension(file.buffer));
    if (extensions.some((extension, index) => !extension || files[index].mimetype !== `image/${extension === "jpg" ? "jpeg" : extension}`)) {
      res.status(400).json({ message: "One or more uploaded files are not valid JPG, PNG, or WebP images." });
      return;
    }
    const savedPaths: string[] = [];
    try {
      await mkdir(eventImageDirectory, { recursive: true });
      const imageUrls: string[] = [];
      for (let index = 0; index < files.length; index += 1) {
        const filename = `${randomUUID()}.${extensions[index]}`;
        const imagePath = path.join(eventImageDirectory, filename);
        await writeFile(imagePath, files[index].buffer, { flag: "wx" });
        savedPaths.push(imagePath);
        imageUrls.push(`/api/uploads/events/${filename}`);
      }
      res.status(201).json({ imageUrls });
    } catch (error) {
      const cleanupResults = await Promise.allSettled(savedPaths.map((imagePath) => unlink(imagePath)));
      cleanupResults.forEach((result) => {
        if (result.status === "rejected") console.error("Failed to remove a partially uploaded event image:", result.reason);
      });
      next(error);
    }
  });
});

app.post("/api/events/:id/book", authenticate, async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const { tickets } = z.object({ tickets: z.number().int().min(1) }).parse(req.body);
    let booking: any;
    await session.withTransaction(async () => {
      const event = await Event.findOne({ _id: req.params.id, dateTime: { $gt: new Date() } }).session(session);
      if (!event) throw Object.assign(new Error("Event not found or already started"), { status: 404 });
      const updated = await Event.findOneAndUpdate(
        { _id: event._id, availableSeats: { $gte: tickets } },
        { $inc: { availableSeats: -tickets } }, { returnDocument: "after", session }
      );
      if (!updated) throw Object.assign(new Error("Not enough tickets available"), { status: 409 });
      const reference = `TCK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      [booking] = await Booking.create([{ bookingReference: reference, user: (req as AuthRequest).user!._id, event: event._id, tickets, ticketPriceAtBooking: event.ticketPrice, totalPrice: event.ticketPrice * tickets, status: "CONFIRMED" }], { session });
    });
    res.status(201).json(await booking.populate("event"));
  } catch (error: any) { next(error); } finally { await session.endSession(); }
});

app.get("/api/bookings/me", authenticate, async (req, res, next) => {
  try {
    const bookings = await Booking.find({ user: (req as AuthRequest).user!._id }).populate("event").sort({ bookingDate: -1 });
    res.json(bookings);
  } catch (error) { next(error); }
});

app.post("/api/bookings/:id/cancel", authenticate, async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    let cancelled: any;
    await session.withTransaction(async () => {
      const booking = await Booking.findById(req.params.id).populate("event").session(session);
      if (!booking) throw Object.assign(new Error("Booking not found"), { status: 404 });
      if (String(booking.user) !== String((req as AuthRequest).user!._id)) throw Object.assign(new Error("You can only cancel your own booking"), { status: 403 });
      if (booking.status === "CANCELLED") throw Object.assign(new Error("Booking is already cancelled"), { status: 409 });
      const event = await Event.findById(booking.event).session(session);
      if (!event || event.dateTime <= new Date()) throw Object.assign(new Error("This booking can no longer be cancelled"), { status: 400 });
      booking.status = "CANCELLED";
      await booking.save({ session });
      await Event.findByIdAndUpdate(event._id, { $inc: { availableSeats: booking.tickets } }, { session });
      cancelled = booking;
    });
    res.json(cancelled);
  } catch (error) { next(error); } finally { await session.endSession(); }
});

app.get("/api/admin/events", authenticate, requireAdmin, async (_req, res, next) => {
  try {
    const events = await Event.find().sort({ dateTime: 1 });
    res.json({ events });
  } catch (error) { next(error); }
});

app.get("/api/admin/dashboard", authenticate, requireAdmin, async (_req, res, next) => {
  try {
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const ninetyDaysAgo = new Date(todayUtc - 89 * 24 * 60 * 60 * 1000);
    const [events, recentBookings, totalBookings, bookingStatus, bookingTotals, salesTrend, categories] = await Promise.all([
      Event.find(),
      Booking.find().populate("event").populate("user").sort({ bookingDate: -1 }).limit(8),
      Booking.countDocuments(),
      Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Booking.aggregate([
        { $match: { status: "CONFIRMED" } },
        { $group: { _id: null, ticketsSold: { $sum: "$tickets" }, totalRevenue: { $sum: "$totalPrice" } } }
      ]),
      Booking.aggregate([
        { $match: { status: "CONFIRMED", bookingDate: { $gte: ninetyDaysAgo } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$bookingDate", timezone: "UTC" } }, ticketsSold: { $sum: "$tickets" } } },
        { $sort: { _id: 1 } }
      ]),
      Booking.aggregate([
        { $match: { status: "CONFIRMED" } },
        { $lookup: { from: Event.collection.name, localField: "event", foreignField: "_id", as: "event" } },
        { $unwind: "$event" },
        { $group: { _id: "$event.category", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } }
      ])
    ]);
    const salesByDate = new Map<string, number>(salesTrend.map((point) => [point._id, point.ticketsSold]));
    const completeSalesTrend = Array.from({ length: 90 }, (_, index) => {
      const date = new Date(ninetyDaysAgo.getTime() + index * 24 * 60 * 60 * 1000);
      const key = date.toISOString().slice(0, 10);
      return { _id: key, ticketsSold: salesByDate.get(key) || 0 };
    });
    const seatsAvailable = events.reduce((sum, event) => sum + event.availableSeats, 0);
    const confirmed = bookingStatus.find((item) => item._id === "CONFIRMED")?.count || 0;
    const upcomingEvents = events
      .filter((event) => event.dateTime > now && (event.status || "PUBLISHED") === "PUBLISHED")
      .sort((a, b) => a.dateTime.getTime() - b.dateTime.getTime())
      .slice(0, 5);
    res.json({
      kpis: {
        totalEvents: events.length,
        totalBookings,
        availableSeats: seatsAvailable,
        confirmedBookings: confirmed,
        ticketsSold: bookingTotals[0]?.ticketsSold || 0,
        totalRevenue: bookingTotals[0]?.totalRevenue || 0,
        upcomingEventCount: events.filter((event) => event.dateTime > now && (event.status || "PUBLISHED") === "PUBLISHED").length
      },
      recentBookings,
      categoryDistribution: categories,
      salesTrend: completeSalesTrend,
      upcomingEvents,
      activity: [
        { id: "1", title: "System operational", detail: "Inventory and bookings are synced", time: "Just now" }
      ]
    });
  } catch (error) { next(error); }
});

app.get("/api/admin/bookings", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { search, status, page, limit } = z.object({
      search: z.string().trim().optional(),
      status: z.preprocess(
        (value) => typeof value === "string" ? value.toUpperCase() : value,
        z.enum(["CONFIRMED", "CANCELLED"]).optional()
      ),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20)
    }).parse(req.query);
    const filter: any = {};
    if (status) filter.status = status;
    let bookings = await Booking.find(filter).populate("event").populate("user").sort({ bookingDate: -1 });
    if (search) {
      const query = String(search).toLowerCase();
      bookings = bookings.filter((booking: any) => [
        booking.bookingReference,
        booking.user?.name,
        booking.user?.email,
        booking.event?.name,
        booking.event?.venue
      ].some((value) => String(value || "").toLowerCase().includes(query)));
    }
    res.json({ bookings: bookings.slice((page-1)*limit, page*limit), pagination: { page, pages: Math.ceil(bookings.length/limit), total: bookings.length } });
  } catch (error) { next(error); }
});

app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error?.name === "ZodError") {
    const issues = error.issues as { path: (string | number)[]; message: string }[] | undefined;
    const errors = issues?.map((issue) => `${issue.path.join(".")||"form"}: ${issue.message}`) || [];
    return res.status(400).json({ message: errors.length?errors.join("; "):"Validation failed", errors });
  }
  if (error?.name === "CastError") return res.status(400).json({ message: "Invalid identifier" });
  res.status(error.status || 500).json({ message: error.message || "Internal server error" });
});
