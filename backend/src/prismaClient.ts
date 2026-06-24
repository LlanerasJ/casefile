import { PrismaClient } from "@prisma/client";

// Single shared Prisma client instance, reused across the app rather than
// instantiating a new one per request.
export const prisma = new PrismaClient();
