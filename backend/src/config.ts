import { setServers } from "node:dns";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET must be configured");
  return secret;
}

export function configureMongoDns(): void {
  const servers = process.env.MONGODB_DNS_SERVERS?.split(",").map(server => server.trim()).filter(Boolean);
  if (servers?.length) setServers(servers);
}
