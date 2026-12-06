import { createClient } from "redis";
import { REDIS_URL } from "./config";

/** Dedicated connection for blocking queue pops. */
export const queueClient = createClient({ url: REDIS_URL });
queueClient.on("error", (err) => console.error("Worker Queue Redis Client Error:", err));

/** Connection for pushes, publishes, and other non-blocking commands. */
export const resultClient = createClient({ url: REDIS_URL });
resultClient.on("error", (err) => console.error("Worker Result Redis Client Error:", err));

export function connectRedis() {
  queueClient.connect().catch((err) => {
    console.error("Worker failed to connect queue client to Redis initially:", err);
  });
  resultClient.connect().catch((err) => {
    console.error("Worker failed to connect result client to Redis initially:", err);
  });
}
