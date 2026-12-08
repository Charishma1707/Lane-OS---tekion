-- A read-only account for the developer view. Only adds a value; no existing row changes.
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'DEVELOPER';
