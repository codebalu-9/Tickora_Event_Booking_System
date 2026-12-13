import "dotenv/config";
import mongoose from "mongoose";
import { configureMongoDns } from "../src/config";
import { Event } from "../src/models/Event";

const events = [
  {
    eventCode: "CONCERT-001",
    name: "Neon Nights Live",
    description: "An immersive live music experience featuring spectacular performances, light shows and a thrilling festival atmosphere.",
    category: "Concert",
    venue: "Madhapur Arena, Hyderabad",
    dateTime: new Date("2027-01-24T19:30:00"),
    ticketPrice: 1299,
    totalSeats: 800,
    availableSeats: 800,
    imageUrl: "https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "TECH-002",
    name: "FutureTech Summit 2027",
    description: "Meet the builders shaping the future of AI, cloud, products and digital innovation.",
    category: "Conference",
    venue: "HICC, Hyderabad",
    dateTime: new Date("2027-02-06T09:00:00"),
    ticketPrice: 2499,
    totalSeats: 900,
    availableSeats: 900,
    imageUrl: "https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "SPORT-003",
    name: "Hyderabad Premier League",
    description: "Feel the intensity of a premier cricket evening with elite talent and a stadium-size celebration.",
    category: "Sports",
    venue: "Rajiv Gandhi International Cricket Stadium, Hyderabad",
    dateTime: new Date("2027-02-14T18:00:00"),
    ticketPrice: 899,
    totalSeats: 3000,
    availableSeats: 3000,
    imageUrl: "https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "THEA-004",
    name: "The Classical Theatre",
    description: "A beautifully staged theatrical performance blending timeless stories with contemporary design.",
    category: "Theatre",
    venue: "Ravindra Bharathi",
    dateTime: new Date("2027-03-02T20:00:00"),
    ticketPrice: 699,
    totalSeats: 500,
    availableSeats: 500,
    imageUrl: "https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "FEST-005",
    name: "Colours of Culture",
    description: "A vibrant cultural festival of music, art, craft, food and unforgettable community moments.",
    category: "Festival",
    venue: "Public Gardens, Hyderabad",
    dateTime: new Date("2027-03-19T16:00:00"),
    ticketPrice: 499,
    totalSeats: 1200,
    availableSeats: 1200,
    imageUrl: "https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "BUS-006",
    name: "Business Growth Forum",
    description: "Practical leadership and growth insights from founders, operators and global business minds.",
    category: "Conference",
    venue: "Novotel Convention Centre",
    dateTime: new Date("2027-04-09T10:00:00"),
    ticketPrice: 1899,
    totalSeats: 600,
    availableSeats: 600,
    imageUrl: "https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "SPORT-004",
    name: "Hyderabad Hoops Showdown",
    description: "Catch a fast-paced basketball showdown with local rivals, big plays and a packed arena atmosphere.",
    category: "Sports",
    venue: "Gachibowli Indoor Stadium, Hyderabad",
    dateTime: new Date("2027-03-14T18:30:00"),
    ticketPrice: 799,
    totalSeats: 1000,
    availableSeats: 1000,
    imageUrl: "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  },
  {
    eventCode: "SPORT-005",
    name: "Deccan Football Finals",
    description: "Experience a high-energy football final with fierce competition and an electric crowd.",
    category: "Sports",
    venue: "Gachibowli Stadium, Hyderabad",
    dateTime: new Date("2027-03-28T19:00:00"),
    ticketPrice: 999,
    totalSeats: 2400,
    availableSeats: 2400,
    imageUrl: "https://images.unsplash.com/photo-1566577739112-5180d4bf9390?auto=format&fit=crop&w=1000&q=85",
    status: "PUBLISHED"
  }
] as const;

async function seedEvents(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error("MONGODB_URI must be configured in the backend environment");
  configureMongoDns();
  await mongoose.connect(mongoUri);
  try {
    const results = await Promise.all(events.map(event =>
      Event.updateOne({ eventCode: event.eventCode }, { $setOnInsert: event }, { upsert: true })
    ));
    const inserted = results.reduce((count, result) => count + result.upsertedCount, 0);
    console.log(`Event bootstrap complete; inserted ${inserted} missing demo events.`);
  } finally {
    await mongoose.disconnect();
  }
}

seedEvents().catch((error: unknown) => {
  console.error("Event bootstrap failed:", error instanceof Error ? error.message : "Unknown error");
  process.exit(1);
});
