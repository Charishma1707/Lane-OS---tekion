CREATE TABLE "ServiceType" (
  "id" TEXT NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL, "description" TEXT NOT NULL, "category" TEXT NOT NULL,
  "fault" TEXT NOT NULL, "skill" TEXT NOT NULL, "bayKind" TEXT NOT NULL, "partCode" TEXT, "severity" TEXT NOT NULL DEFAULT 'LOW',
  "durationMin" INTEGER NOT NULL, "laborInr" INTEGER NOT NULL, "priceFromInr" INTEGER NOT NULL, "safetyCritical" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true, "sortOrder" INTEGER NOT NULL DEFAULT 0, "translations" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ServiceType_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceType_code_key" ON "ServiceType"("code");

CREATE TABLE "Faq" (
  "id" TEXT NOT NULL, "question" TEXT NOT NULL, "answer" TEXT NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0, "translations" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Faq_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Testimonial" (
  "id" TEXT NOT NULL, "quote" TEXT NOT NULL, "authorName" TEXT NOT NULL, "authorRole" TEXT NOT NULL, "rating" INTEGER NOT NULL DEFAULT 5,
  "active" BOOLEAN NOT NULL DEFAULT true, "sortOrder" INTEGER NOT NULL DEFAULT 0, "translations" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Testimonial_pkey" PRIMARY KEY ("id")
);
