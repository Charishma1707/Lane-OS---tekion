import { PrismaClient } from '@prisma/client';

const TRANSIENT = new Set(['P1017', 'P1001', 'P1002', 'P2024']); // server closed the connection, unreachable, timed out, pool busy
const READS = /^(find|count|aggregate|groupBy)/;
/** Failures where the statement almost certainly never ran: the connection was closed or never opened. Safe to repeat even for writes. */
const NEVER_RAN = new Set(['P1017', 'P1001', 'P2024']);

const base = new PrismaClient({ log: ['warn', 'error'] });

/**
 * The pooled database drops idle connections now and then. Reads are tried once more on any transient failure.
 * Writes are repeated only when the connection was closed or never opened, which means the statement did not run.
 */
export const prisma = base.$extends({
  query: {
    async $allOperations({ operation, args, query }) {
      try {
        return await query(args);
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code && ((READS.test(operation) && TRANSIENT.has(code)) || NEVER_RAN.has(code))) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          return query(args);
        }
        throw error;
      }
    },
  },
}) as unknown as PrismaClient;
