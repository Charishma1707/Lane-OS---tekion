import type { Prisma, PrismaClient } from '@prisma/client';

/** File records of each vehicle's document library (the files themselves are in object storage). */
export class VehicleDocumentRepository {
  constructor(private readonly db: PrismaClient) {}

  list(where: Prisma.VehicleDocumentWhereInput, skip: number, take: number) {
    return this.db.$transaction([
      this.db.vehicleDocument.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.db.vehicleDocument.count({ where }),
    ]);
  }
  create(data: Prisma.VehicleDocumentUncheckedCreateInput) {
    return this.db.vehicleDocument.create({ data });
  }
  /** A document on this car with exactly the same text, i.e. the same paper added before. */
  findSameText(vehicleId: string, ocrText: string) {
    return this.db.vehicleDocument.findFirst({ where: { vehicleId, ocrText }, select: { id: true, title: true } });
  }
  find(id: string) {
    return this.db.vehicleDocument.findUnique({ where: { id } });
  }
  delete(id: string) {
    return this.db.vehicleDocument.delete({ where: { id } });
  }
  countByType(vehicleId: string) {
    return this.db.vehicleDocument.groupBy({ by: ['type'], where: { vehicleId }, _count: { _all: true } });
  }
}
