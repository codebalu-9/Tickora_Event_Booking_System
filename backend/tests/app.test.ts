import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { app } from "../src/app";
import { Booking } from "../src/models/Booking";
import { Event } from "../src/models/Event";
import { User } from "../src/models/User";

describe("TICKORA API validation", () => {
  it("rejects registration with an invalid password", async () => {
    const response = await request(app).post("/api/auth/register").send({
      name: "Test User",
      email: "test@example.com",
      password: "short"
    });
    expect(response.status).toBe(400);
  });

  it("rejects login without valid credentials", async () => {
    const response = await request(app).post("/api/auth/login").send({ email: "invalid", password: "" });
    expect(response.status).toBe(400);
  });
});

describe("JWT booking flow", () => {
  let replicaSet: MongoMemoryReplSet;

  beforeAll(async () => {
    process.env.JWT_SECRET = "test-only-jwt-secret";
    replicaSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replicaSet.getUri());
  }, 300_000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (replicaSet) await replicaSet.stop();
    delete process.env.JWT_SECRET;
  });

  it("registers and logs in users, scopes bookings to their owner, and restores seats on cancellation", async () => {
    const ownerCredentials = {
      name: "Booking Owner",
      email: "booking-owner@example.test",
      password: "test-password-123"
    };
    const registration = await request(app).post("/api/auth/register").send(ownerCredentials);
    expect(registration.status).toBe(201);
    expect(registration.body.user.email).toBe(ownerCredentials.email);

    const login = await request(app).post("/api/auth/login").send({
      email: ownerCredentials.email,
      password: ownerCredentials.password
    });
    expect(login.status).toBe(200);
    const ownerToken = login.body.token as string;

    const event = await Event.create({
      eventCode: "TEST-BOOKING-001",
      name: "Test Booking Event",
      description: "An event used by the isolated booking integration test.",
      category: "Concert",
      venue: "Test Venue",
      dateTime: new Date("2099-01-01T18:00:00Z"),
      ticketPrice: 125,
      totalSeats: 5,
      availableSeats: 5,
      imageUrl: "https://example.test/event.jpg"
    });

    const bookingResponse = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ tickets: 2 });
    expect(bookingResponse.status).toBe(201);
    expect(bookingResponse.body.totalPrice).toBe(250);
    expect(bookingResponse.body.ticketPriceAtBooking).toBe(125);
    expect(bookingResponse.body.bookingDate).toBeTruthy();
    expect((await Event.findById(event.id))?.availableSeats).toBe(3);

    const secondUser = await request(app).post("/api/auth/register").send({
      name: "Another User",
      email: "another-user@example.test",
      password: "test-password-456"
    });
    const otherToken = secondUser.body.token as string;
    const otherBookings = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${otherToken}`);
    expect(otherBookings.status).toBe(200);
    expect(otherBookings.body).toHaveLength(0);

    const ownerBookings = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(ownerBookings.status).toBe(200);
    expect(ownerBookings.body).toHaveLength(1);
    expect(ownerBookings.body[0].tickets).toBe(2);

    const cancelledByOtherUser = await request(app)
      .post(`/api/bookings/${ownerBookings.body[0]._id}/cancel`)
      .set("Authorization", `Bearer ${otherToken}`);
    expect(cancelledByOtherUser.status).toBe(403);

    const cancellation = await request(app)
      .post(`/api/bookings/${ownerBookings.body[0]._id}/cancel`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(cancellation.status).toBe(200);
    expect(cancellation.body.status).toBe("CANCELLED");
    const duplicateCancellation = await request(app)
      .post(`/api/bookings/${ownerBookings.body[0]._id}/cancel`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(duplicateCancellation.status).toBe(409);
    expect((await Event.findById(event.id))?.availableSeats).toBe(5);
  });

  it("lets a signed-in customer update their profile name", async () => {
    const registration = await request(app).post("/api/auth/register").send({
      name: "Profile Customer",
      email: "customer-profile@example.test",
      password: "customer-profile-password"
    });
    const token = registration.body.token as string;
    const updated = await request(app)
      .put("/api/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Updated Customer" });
    expect(updated.status).toBe(200);
    expect(updated.body.user.name).toBe("Updated Customer");
    expect((await User.findOne({ email: "customer-profile@example.test" }))?.name).toBe("Updated Customer");

    const invalid = await request(app)
      .put("/api/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: " " });
    expect(invalid.status).toBe(400);
  });

  it("protects event reads and lists only upcoming published events", async () => {
    const registration = await request(app).post("/api/auth/register").send({
      name: "Event Reader",
      email: "event-reader@example.test",
      password: "reader-password-123"
    });
    const token = registration.body.token as string;
    const publishedFuture = await Event.create({
      eventCode: "READ-FUTURE-001",
      name: "Upcoming Read Event",
      description: "An upcoming published event for the read endpoint test.",
      category: "Concert",
      venue: "Read Test Venue",
      dateTime: new Date("2099-06-01T18:00:00Z"),
      ticketPrice: 75,
      totalSeats: 10,
      availableSeats: 10,
      imageUrl: "https://example.test/read.jpg"
    });
    const publishedPast = await Event.create({
      eventCode: "READ-PAST-001",
      name: "Past Read Event",
      description: "A past published event for the upcoming filter test.",
      category: "Concert",
      venue: "Read Test Venue",
      dateTime: new Date("2000-06-01T18:00:00Z"),
      ticketPrice: 75,
      totalSeats: 10,
      availableSeats: 10,
      imageUrl: "https://example.test/past.jpg"
    });
    const draftFuture = await Event.create({
      eventCode: "READ-DRAFT-001",
      name: "Draft Read Event",
      description: "An upcoming draft event for the published filter test.",
      category: "Concert",
      venue: "Read Test Venue",
      dateTime: new Date("2099-07-01T18:00:00Z"),
      ticketPrice: 75,
      totalSeats: 10,
      availableSeats: 10,
      imageUrl: "https://example.test/draft.jpg",
      status: "DRAFT"
    });

    expect((await request(app).get("/api/events")).status).toBe(401);
    expect((await request(app).get("/api/events/search")).status).toBe(401);
    expect((await request(app).get(`/api/events/${publishedFuture.id}`)).status).toBe(401);

    const response = await request(app).get("/api/events?limit=50").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(200);
    const eventCodes = response.body.events.map((event: { eventCode: string }) => event.eventCode);
    expect(eventCodes).toContain(publishedFuture.eventCode);
    expect(eventCodes).not.toContain(publishedPast.eventCode);
    expect(eventCodes).not.toContain(draftFuture.eventCode);

    const storefrontResponse = await request(app)
      .get("/api/events?includeEnded=true&limit=50")
      .set("Authorization", `Bearer ${token}`);
    expect(storefrontResponse.status).toBe(200);
    const storefrontCodes = storefrontResponse.body.events.map((event: { eventCode: string }) => event.eventCode);
    expect(storefrontCodes.indexOf(publishedFuture.eventCode)).toBeLessThan(storefrontCodes.indexOf(publishedPast.eventCode));
    expect(storefrontCodes).not.toContain(draftFuture.eventCode);
  });

  it("searches upcoming events by name, venue, category, date range, and price range", async () => {
    const registration = await request(app).post("/api/auth/register").send({
      name: "Search User",
      email: "search-user@example.test",
      password: "search-password-123"
    });
    const token = registration.body.token as string;
    const match = await Event.create({
      eventCode: "SEARCH-MATCH-001",
      name: "Searchable Live Concert",
      description: "A future concert matching all requested search filters.",
      category: "Concert",
      venue: "Search Hall North",
      dateTime: new Date("2099-08-15T18:00:00Z"),
      ticketPrice: 100,
      totalSeats: 20,
      availableSeats: 20,
      imageUrl: "https://example.test/search.jpg"
    });
    await Event.create({
      eventCode: "SEARCH-OTHER-001",
      name: "Searchable Sports Event",
      description: "A future sports event that should not match all filters.",
      category: "Sports",
      venue: "Search Field South",
      dateTime: new Date("2099-08-15T18:00:00Z"),
      ticketPrice: 100,
      totalSeats: 20,
      availableSeats: 20,
      imageUrl: "https://example.test/other.jpg"
    });

    const response = await request(app)
      .get("/api/events/search")
      .query({
        name: "Live Concert",
        venue: "North",
        category: "Concert",
        from: "2099-08-01T00:00:00.000Z",
        to: "2099-08-31T23:59:59.999Z",
        minPrice: 90,
        maxPrice: 110
      })
      .set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.events.map((event: { eventCode: string }) => event.eventCode)).toEqual([match.eventCode]);

    const invalidRange = await request(app)
      .get("/api/events/search")
      .query({ from: "2099-09-01T00:00:00.000Z", to: "2099-08-01T00:00:00.000Z" })
      .set("Authorization", `Bearer ${token}`);
    expect(invalidRange.status).toBe(400);
  });

  it("rejects invalid, over-capacity, and past-event bookings without changing inventory", async () => {
    const registration = await request(app).post("/api/auth/register").send({
      name: "Inventory User",
      email: "inventory-user@example.test",
      password: "inventory-password-123"
    });
    const token = registration.body.token as string;
    const futureEvent = await Event.create({
      eventCode: "INVENTORY-FUTURE-001",
      name: "Inventory Test Event",
      description: "A future event for testing ticket inventory rules.",
      category: "Sports",
      venue: "Inventory Test Arena",
      dateTime: new Date("2099-09-01T18:00:00Z"),
      ticketPrice: 50,
      totalSeats: 3,
      availableSeats: 3,
      imageUrl: "https://example.test/inventory.jpg"
    });
    const pastEvent = await Event.create({
      eventCode: "INVENTORY-PAST-001",
      name: "Past Inventory Event",
      description: "A past event for testing booking date restrictions.",
      category: "Sports",
      venue: "Inventory Test Arena",
      dateTime: new Date("2000-09-01T18:00:00Z"),
      ticketPrice: 50,
      totalSeats: 3,
      availableSeats: 3,
      imageUrl: "https://example.test/past-inventory.jpg"
    });

    for (const tickets of [0, 1.5]) {
      const response = await request(app)
        .post(`/api/events/${futureEvent.id}/book`)
        .set("Authorization", `Bearer ${token}`)
        .send({ tickets });
      expect(response.status).toBe(400);
    }
    const overCapacity = await request(app)
      .post(`/api/events/${futureEvent.id}/book`)
      .set("Authorization", `Bearer ${token}`)
      .send({ tickets: 4 });
    expect(overCapacity.status).toBe(409);

    const pastBooking = await request(app)
      .post(`/api/events/${pastEvent.id}/book`)
      .set("Authorization", `Bearer ${token}`)
      .send({ tickets: 1 });
    expect(pastBooking.status).toBe(404);
    expect((await Event.findById(futureEvent.id))?.availableSeats).toBe(3);
    expect((await Event.findById(pastEvent.id))?.availableSeats).toBe(3);
  });

  it("filters admin bookings by status and searches references, customers, and event details", async () => {
    await User.create({
      name: "Booking Filter Administrator",
      email: "booking-filter-admin@example.test",
      password: "booking-filter-admin-password",
      role: "ADMIN"
    });
    const adminLogin = await request(app).post("/api/auth/login").send({
      email: "booking-filter-admin@example.test",
      password: "booking-filter-admin-password"
    });
    const adminToken = adminLogin.body.token as string;
    const customer = await User.create({
      name: "Filterable Customer",
      email: "filterable-customer@example.test",
      password: "filterable-customer-password"
    });
    const event = await Event.create({
      eventCode: "BOOKING-FILTER-001",
      name: "Filterable Event",
      description: "An event used to verify admin booking filters.",
      category: "Concert",
      venue: "Filterable Venue",
      dateTime: new Date("2099-11-01T18:00:00Z"),
      ticketPrice: 125,
      totalSeats: 10,
      availableSeats: 10,
      imageUrl: "https://example.test/booking-filter.jpg"
    });
    await Booking.create([
      {
        bookingReference: "TCK-FILTER-CANCELLED",
        user: customer.id,
        event: event.id,
        tickets: 1,
        ticketPriceAtBooking: 125,
        totalPrice: 125,
        status: "CANCELLED"
      },
      {
        bookingReference: "TCK-FILTER-CONFIRMED",
        user: customer.id,
        event: event.id,
        tickets: 2,
        ticketPriceAtBooking: 125,
        totalPrice: 250,
        status: "CONFIRMED"
      }
    ]);

    const cancelled = await request(app)
      .get("/api/admin/bookings")
      .query({ status: "cancelled", search: "filterable" })
      .set("Authorization", `Bearer ${adminToken}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.pagination.total).toBe(1);
    expect(cancelled.body.bookings[0].bookingReference).toBe("TCK-FILTER-CANCELLED");

    const confirmed = await request(app)
      .get("/api/admin/bookings")
      .query({ status: "CONFIRMED", search: "filterable" })
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmed.body.bookings.map((booking: { bookingReference: string }) => booking.bookingReference))
      .toEqual(["TCK-FILTER-CONFIRMED"]);

    for (const [search, expectedTotal] of [
      ["TCK-FILTER-CANCELLED", 1],
      ["filterable-customer@example.test", 2],
      ["Filterable Event", 2],
      ["Filterable Venue", 2]
    ] as const) {
      const result = await request(app)
        .get("/api/admin/bookings")
        .query({ search })
        .set("Authorization", `Bearer ${adminToken}`);
      expect(result.status).toBe(200);
      expect(result.body.pagination.total).toBe(expectedTotal);
    }

    const invalidStatus = await request(app)
      .get("/api/admin/bookings")
      .query({ status: "PENDING" })
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalidStatus.status).toBe(400);
  });

  it("allows admins to create events, reject duplicate codes on create and update, add seats, and delete events", async () => {
    await User.create({
      name: "Test Administrator",
      email: "test-admin@example.test",
      password: "admin-password-123",
      role: "ADMIN"
    });
    const adminLogin = await request(app).post("/api/auth/login").send({
      email: "test-admin@example.test",
      password: "admin-password-123"
    });
    const adminToken = adminLogin.body.token as string;
    const regularRegistration = await request(app).post("/api/auth/register").send({
      name: "Regular User",
      email: "regular-admin-test@example.test",
      password: "regular-password-123"
    });
    const regularToken = regularRegistration.body.token as string;
    const eventInput = {
      eventCode: "ADMIN-CRUD-001",
      name: "Admin Created Event",
      description: "test",
      category: "Theatre",
      venue: "Admin Test Theatre",
      dateTime: "2099-10-01T18:00:00.000Z",
      ticketPrice: 150,
      totalSeats: 5,
      imageUrl: "https://example.test/admin.jpg"
    };

    const forbiddenCreate = await request(app).post("/api/events").set("Authorization", `Bearer ${regularToken}`).send(eventInput);
    expect(forbiddenCreate.status).toBe(403);
    const invalidDescription = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ ...eventInput, eventCode: "ADMIN-INVALID-DESCRIPTION", description: "x" });
    expect(invalidDescription.status).toBe(400);
    expect(invalidDescription.body.message).toContain("description");
    const created = await request(app).post("/api/events").set("Authorization", `Bearer ${adminToken}`).send(eventInput);
    expect(created.status).toBe(201);
    const duplicate = await request(app).post("/api/events").set("Authorization", `Bearer ${adminToken}`).send({ ...eventInput, name: "Duplicate Code Event" });
    expect(duplicate.status).toBe(409);
    const secondEvent = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ ...eventInput, eventCode: "ADMIN-CRUD-002", name: "Second Admin Event" });
    expect(secondEvent.status).toBe(201);
    const duplicateUpdate = await request(app)
      .put(`/api/events/${created.body._id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ eventCode: secondEvent.body.eventCode });
    expect(duplicateUpdate.status).toBe(409);
    expect(duplicateUpdate.body.message).toBe("Event code already exists");
    expect((await Event.findById(created.body._id))?.eventCode).toBe(eventInput.eventCode);
    await Event.create({
      eventCode: "ADMIN-PAST-DRAFT-001",
      name: "Past Draft Event",
      description: "A past draft event available only in the admin event list.",
      category: "Theatre",
      venue: "Admin Test Theatre",
      dateTime: new Date("2000-10-01T18:00:00Z"),
      ticketPrice: 150,
      totalSeats: 5,
      availableSeats: 5,
      imageUrl: "https://example.test/admin-draft.jpg",
      status: "DRAFT"
    });
    const forbiddenAdminList = await request(app).get("/api/admin/events").set("Authorization", `Bearer ${regularToken}`);
    expect(forbiddenAdminList.status).toBe(403);
    const adminList = await request(app).get("/api/admin/events").set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.events.map((event: { eventCode: string }) => event.eventCode)).toContain("ADMIN-PAST-DRAFT-001");

    const forbiddenSeatAddition = await request(app)
      .post(`/api/events/${created.body._id}/add-seats`)
      .set("Authorization", `Bearer ${regularToken}`)
      .send({ seats: 50 });
    expect(forbiddenSeatAddition.status).toBe(403);
    expect((await Event.findById(created.body._id))?.availableSeats).toBe(5);

    const seatAddition = await request(app)
      .post(`/api/events/${created.body._id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats: 50 });
    expect(seatAddition.status).toBe(200);
    expect(seatAddition.body.totalSeats).toBe(55);
    expect(seatAddition.body.availableSeats).toBe(55);

    const deletion = await request(app).delete(`/api/events/${created.body._id}`).set("Authorization", `Bearer ${adminToken}`);
    expect(deletion.status).toBe(204);
  });

  it("allows admins to update only their own username", async () => {
    await User.create({
      name: "Profile Administrator",
      email: "profile-admin@example.test",
      password: "profile-admin-password",
      role: "ADMIN"
    });
    const adminLogin = await request(app).post("/api/auth/login").send({
      email: "profile-admin@example.test",
      password: "profile-admin-password"
    });
    const adminToken = adminLogin.body.token as string;
    const regularRegistration = await request(app).post("/api/auth/register").send({
      name: "Profile User",
      email: "profile-user@example.test",
      password: "profile-user-password"
    });
    const regularToken = regularRegistration.body.token as string;

    const updated = await request(app)
      .put("/api/admin/profile")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Updated Administrator" });
    expect(updated.status).toBe(200);
    expect(updated.body.user.name).toBe("Updated Administrator");
    expect((await User.findOne({ email: "profile-admin@example.test" }))?.name).toBe("Updated Administrator");

    const invalidName = await request(app)
      .put("/api/admin/profile")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: " " });
    expect(invalidName.status).toBe(400);

    const forbiddenUpdate = await request(app)
      .put("/api/admin/profile")
      .set("Authorization", `Bearer ${regularToken}`)
      .send({ name: "Unauthorized Update" });
    expect(forbiddenUpdate.status).toBe(403);
  });

  it("reports live booking totals, category distribution, and a complete 90-day sales series", async () => {
    await User.create({
      name: "Dashboard Administrator",
      email: "dashboard-admin@example.test",
      password: "dashboard-admin-password",
      role: "ADMIN"
    });
    const login = await request(app).post("/api/auth/login").send({
      email: "dashboard-admin@example.test",
      password: "dashboard-admin-password"
    });
    const adminToken = login.body.token as string;
    const before = await request(app).get("/api/admin/dashboard").set("Authorization", `Bearer ${adminToken}`);
    expect(before.status).toBe(200);

    const user = await User.create({
      name: "Dashboard Booking User",
      email: "dashboard-booker@example.test",
      password: "dashboard-booker-password"
    });
    const event = await Event.create({
      eventCode: "DASHBOARD-METRICS-001",
      name: "Dashboard Metrics Event",
      description: "An upcoming event used to verify live dashboard aggregates.",
      category: "Festival",
      venue: "Dashboard Test Venue",
      dateTime: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ticketPrice: 225,
      totalSeats: 10,
      availableSeats: 8,
      imageUrl: "https://example.test/dashboard.jpg"
    });
    await Booking.create({
      bookingReference: "TKR-DASHBOARD-METRICS-001",
      user: user._id,
      event: event._id,
      tickets: 2,
      ticketPriceAtBooking: 225,
      totalPrice: 450,
      bookingDate: new Date(),
      status: "CONFIRMED"
    });

    const after = await request(app).get("/api/admin/dashboard").set("Authorization", `Bearer ${adminToken}`);
    expect(after.status).toBe(200);
    expect(after.body.kpis.ticketsSold).toBe(before.body.kpis.ticketsSold + 2);
    expect(after.body.kpis.totalRevenue).toBe(before.body.kpis.totalRevenue + 450);
    expect(after.body.kpis.confirmedBookings).toBe(before.body.kpis.confirmedBookings + 1);
    expect(after.body.kpis.upcomingEventCount).toBe(before.body.kpis.upcomingEventCount + 1);
    expect(after.body.categoryDistribution.find((item: { _id: string }) => item._id === "Festival")?.count)
      .toBe((before.body.categoryDistribution.find((item: { _id: string }) => item._id === "Festival")?.count || 0) + 1);
    expect(after.body.salesTrend).toHaveLength(90);
    expect(after.body.salesTrend.at(-1).ticketsSold).toBe(before.body.salesTrend.at(-1).ticketsSold + 2);
  });

  it("accepts only valid admin event image uploads and serves the saved image", async () => {
    await User.create({
      name: "Image Upload Administrator",
      email: "image-upload-admin@example.test",
      password: "image-upload-admin-password",
      role: "ADMIN"
    });
    const login = await request(app).post("/api/auth/login").send({
      email: "image-upload-admin@example.test",
      password: "image-upload-admin-password"
    });
    const adminToken = login.body.token as string;
    const invalidUpload = await request(app)
      .post("/api/admin/uploads/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("images", Buffer.from("not an image"), { filename: "invalid.png", contentType: "image/png" });
    expect(invalidUpload.status).toBe(400);

    const pngImage = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const upload = await request(app)
      .post("/api/admin/uploads/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("images", pngImage, { filename: "cover.png", contentType: "image/png" })
      .attach("images", pngImage, { filename: "gallery.png", contentType: "image/png" });
    expect(upload.status).toBe(201);
    expect(upload.body.imageUrls).toHaveLength(2);
    expect(upload.body.imageUrls[0]).toMatch(/^\/api\/uploads\/events\/.+\.png$/);

    const filenames = upload.body.imageUrls.map((imageUrl: string) => path.basename(imageUrl));
    let createdEventId: string | undefined;
    try {
      const createdEvent = await request(app)
        .post("/api/events")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          eventCode: "IMAGE-UPLOAD-EVENT-001",
          name: "Uploaded Image Event",
          description: "An event using an image saved through the admin upload flow.",
          category: "Concert",
          venue: "Image Upload Test Venue",
          dateTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          ticketPrice: 125,
          totalSeats: 20,
          imageUrl: upload.body.imageUrls[0],
          galleryImages: [upload.body.imageUrls[1]]
        });
      expect(createdEvent.status).toBe(201);
      createdEventId = createdEvent.body._id;
      expect(createdEvent.body.imageUrl).toBe(upload.body.imageUrls[0]);
      expect(createdEvent.body.galleryImages).toEqual([upload.body.imageUrls[1]]);

      const servedImage = await request(app).get(upload.body.imageUrls[1]);
      expect(servedImage.status).toBe(200);
      expect(servedImage.headers["content-type"]).toContain("image/png");
    } finally {
      if (createdEventId) await Event.findByIdAndDelete(createdEventId);
      await Promise.all(filenames.map(filename => unlink(path.resolve(process.cwd(), "uploads", "events", filename))));
    }
  });

  it("prevents cancellation after an event starts", async () => {
    const registration = await request(app).post("/api/auth/register").send({
      name: "Late Cancellation User",
      email: "late-cancel@example.test",
      password: "late-cancel-password-123"
    });
    const token = registration.body.token as string;
    const event = await Event.create({
      eventCode: "LATE-CANCEL-001",
      name: "Late Cancellation Event",
      description: "A future event that will start before cancellation is attempted.",
      category: "Festival",
      venue: "Late Cancellation Venue",
      dateTime: new Date("2099-11-01T18:00:00Z"),
      ticketPrice: 200,
      totalSeats: 4,
      availableSeats: 4,
      imageUrl: "https://example.test/late-cancel.jpg"
    });
    const booking = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set("Authorization", `Bearer ${token}`)
      .send({ tickets: 1 });
    expect(booking.status).toBe(201);
    await Event.findByIdAndUpdate(event.id, { dateTime: new Date(Date.now() - 1000) });

    const cancellation = await request(app)
      .post(`/api/bookings/${booking.body._id}/cancel`)
      .set("Authorization", `Bearer ${token}`);
    expect(cancellation.status).toBe(400);
    expect((await Event.findById(event.id))?.availableSeats).toBe(3);
    const bookings = await request(app).get("/api/bookings/me").set("Authorization", `Bearer ${token}`);
    expect(bookings.body[0].status).toBe("CONFIRMED");
  });
});
