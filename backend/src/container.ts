/**
 * Composition root: the only place that knows how classes are wired together.
 * Dependency injection by hand: every service gets its repositories and providers here, in one place.
 */
import { prisma } from './database/prisma';
import type { AiClient } from './interfaces/aiClient';
import { WarehouseRepository } from './repositories/warehouse.repository';
import { PartSourcingService } from './services/partSourcing.service';
import { OpenRouteService } from './services/routing';
import { WarehouseOrderRepository } from './repositories/warehouseOrder.repository';
import { WarehouseOrderService } from './services/warehouseOrder.service';
import { BookingService } from './services/booking.service';
import { ReviewRepository } from './repositories/review.repository';
import { Replanner } from './services/replan';
import { ReviewService } from './services/review.service';
import { ComplaintRepository } from './repositories/complaint.repository';
import { ComplaintService } from './services/complaint.service';
import { DemoRepository } from './repositories/demo.repository';
import { DemoService } from './services/demo.service';
import { DocumentService } from './services/document.service';
import { SmtpMailer } from './services/auth/smtpMailer';
import { ContentService } from './services/content.service';
import { AssistantService } from './services/assistant.service';
import { HttpAiClient } from './services/ai/httpAiClient';
import { GmailSmtpProvider } from './services/notification/gmailSmtpProvider';
import { InAppProvider } from './services/notification/inAppProvider';
import { NotificationDispatcher } from './services/notification/notificationDispatcher';
import { RepairService } from './services/repair.service';
import { TwinRepository } from './repositories/twin.repository';
import { UploadService } from './services/upload.service';
import { WalkInService } from './services/walkIn.service';
import { WorkflowRepository } from './repositories/workflow.repository';
import { TwinSnapshotBuilder } from './services/workflow/twinSnapshotBuilder';
import { AnalyticsService } from './services/analytics.service';
import { AppointmentRepository } from './repositories/appointment.repository';
import { AppointmentService } from './services/appointment.service';
import { ApprovalRepository } from './repositories/approval.repository';
import { ApprovalService } from './services/approval.service';
import { AuthService } from './services/auth.service';
import { DashboardService } from './services/dashboard.service';
import { InventoryRepository } from './repositories/inventory.repository';
import { InventoryService } from './services/inventory.service';
import { NotificationRepository } from './repositories/notification.repository';
import { NotificationService } from './services/notification.service';
import { ObservabilityRepository } from './repositories/observability.repository';
import { ObservabilityService } from './services/observability.service';
import { DeveloperRepository } from './repositories/developer.repository';
import { DeveloperService } from './services/developer.service';
import { ResourceRepository } from './repositories/resource.repository';
import { ResourceService } from './services/resource.service';
import { VehicleDocumentRepository } from './repositories/vehicleDocument.repository';
import { VehicleDocumentService } from './services/vehicleDocument.service';
import { createFileStorage } from './services/storage';
import { TechnicianRepository } from './repositories/technician.repository';
import { TechnicianDirectoryRepository } from './repositories/technicianDirectory.repository';
import { TechnicianService } from './services/technician.service';
import { TechnicianDirectoryService } from './services/technicianDirectory.service';
import { FollowUpRepository } from './repositories/followUp.repository';
import { FollowUpService } from './services/followUp.service';
import { ReminderRepository } from './repositories/reminder.repository';
import { ReminderService } from './services/reminder.service';
import { translateOrKeep } from './services/notification/translateOrKeep';
import { env } from './config/env';
import { PartApprovalRepository } from './repositories/partApproval.repository';
import { PartApprovalService } from './services/partApproval.service';
import { BadRequestError } from './errors/AppError';
import { ServiceLineRepository } from './repositories/serviceLine.repository';
import { ServiceLineService } from './services/serviceLine.service';
import { PartsAgentRepository } from './repositories/partsAgent.repository';
import { PartsAgentService, type Arrive } from './services/partsAgent.service';
import { ContentRepository } from './repositories/content.repository';
import { UserRepository } from './repositories/user.repository';
import { VehicleRepository } from './repositories/vehicle.repository';
import { VehicleService } from './services/vehicle.service';
import { VehicleReaderService } from './services/vehicleReader.service';

/** Wires repositories, services and providers together. */
export function buildContainer() {
  const repositories = {
    users: new UserRepository(prisma),
    content: new ContentRepository(prisma),
    technicians: new TechnicianRepository(prisma),
    vehicleDocuments: new VehicleDocumentRepository(prisma),
    vehicles: new VehicleRepository(prisma),
    appointments: new AppointmentRepository(prisma),
    resources: new ResourceRepository(prisma),
    inventory: new InventoryRepository(prisma),
    warehouses: new WarehouseRepository(prisma),
    notifications: new NotificationRepository(prisma),
    approvals: new ApprovalRepository(prisma),
    observability: new ObservabilityRepository(prisma),
    complaints: new ComplaintRepository(prisma),
    twin: new TwinRepository(prisma),
    workflow: new WorkflowRepository(prisma),
    demo: new DemoRepository(prisma),
  };

  const vehicles = new VehicleService(repositories.vehicles);
  const files = createFileStorage();
  const aiClient: AiClient = new HttpAiClient();
  const vehicleDocuments = new VehicleDocumentService(repositories.vehicleDocuments, vehicles, files, aiClient, repositories.workflow);
  const uploads = new UploadService(files);

  // Notification channels: add Twilio/WhatsApp providers to this list when they exist.
  const dispatcher = new NotificationDispatcher(
    [new InAppProvider(repositories.notifications), new GmailSmtpProvider(repositories.notifications)],
    async (userId) => (await repositories.users.findById(userId))?.email ?? '',
  );
  const snapshotBuilder = new TwinSnapshotBuilder(repositories.twin);

  const approvals = new ApprovalService(repositories.approvals, repositories.observability);
  const routing = new OpenRouteService();
  const partSourcing = new PartSourcingService(repositories.warehouses, routing);
  const complaints = new ComplaintService(repositories.complaints, repositories.workflow, aiClient, uploads);
  const booking = new BookingService(repositories.complaints, repositories.twin, repositories.workflow, snapshotBuilder, aiClient, dispatcher);

  const auth = new AuthService(repositories.users, new SmtpMailer(), undefined, (text, language) => aiClient.translate(text, language));
  const repairs = new RepairService(repositories.workflow, dispatcher, uploads, aiClient);
  const review = new ReviewService(
    new ReviewRepository(prisma), new Replanner(snapshotBuilder, aiClient), partSourcing,
    (user, title, body) => repairs.notifyCustomer(user, title, body), undefined, repositories.workflow,
  );
  const partApproval = new PartApprovalService(
    new PartApprovalRepository(prisma), (user, title, body) => repairs.notifyCustomer(user, title, body), partSourcing, uploads, files,
    (text, language) => aiClient.translate(text, language),
    undefined,
    (appointmentId) => review.partArrived(appointmentId),
  );
  const orders = new WarehouseOrderRepository(prisma);
  const arrive: Arrive = async (dealershipId, warehouseId) => {
    const after = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    if (!warehouseId) return { expectedAt: after(30), distanceKm: null, driveMinutes: null, estimated: false };
    const [warehouse, centre] = await Promise.all([orders.warehouse(warehouseId), orders.dealership(dealershipId)]);
    if (!warehouse || centre?.latitude == null || centre.longitude == null) throw new BadRequestError('An arrival time needs map positions');
    const travel = await routing.travel(warehouse, { latitude: centre.latitude, longitude: centre.longitude });
    return { expectedAt: after(warehouse.dispatchHours * 60 + travel.driveMinutes), distanceKm: travel.distanceKm, driveMinutes: travel.driveMinutes, estimated: travel.estimated };
  };
  const partsAgent = new PartsAgentService(
    new PartsAgentRepository(prisma, orders, repositories.workflow), arrive, new Replanner(snapshotBuilder, aiClient),
    (user, title, body) => repairs.notifyCustomer(user, title, body), 15_000, undefined,
    (appointmentId, input) => review.propose(appointmentId, input),
  );
  // A faster, costlier part source waits in the approval queue; the admin's answer there carries on the same run.
  approvals.onDecision(async ({ status, payload }) => {
    const proposal = payload as { workflow?: string; runId?: string } | null;
    if (proposal?.workflow !== 'PARTS_AGENT' || !proposal.runId) return;
    try {
      await (status === 'APPROVED' ? partsAgent.approve(proposal.runId) : partsAgent.decline(proposal.runId));
    } catch (error) {
      console.error('The parts agent could not act on the decision:', (error as Error).message);
    }
  });
  const serviceLines = new ServiceLineService(
    new ServiceLineRepository(prisma), booking, (user, title, body) => repairs.notifyCustomer(user, title, body),
    (appointmentId, input) => review.propose(appointmentId, input), (text, language) => aiClient.translate(text, language),
  );
  const services = {
    partsAgent,
    review,
    partApproval,
    serviceLines,
    auth,
    vehicles,
    vehicleDocuments,
    vehicleReader: new VehicleReaderService(aiClient, repositories.workflow),
    appointments: new AppointmentService(repositories.appointments, files, review),
    resources: new ResourceService(repositories.resources, repositories.observability, (appointmentId, input) => review.propose(appointmentId, input)),
    inventory: new InventoryService(repositories.inventory, repositories.observability),
    notifications: new NotificationService(repositories.notifications),
    approvals,
    dashboard: new DashboardService(repositories.appointments, repositories.resources, repositories.inventory, repositories.approvals),
    analytics: new AnalyticsService(repositories.observability),
    observability: new ObservabilityService(repositories.observability),
    developer: new DeveloperService(new DeveloperRepository(prisma)),
    complaints,
    documents: new DocumentService(repositories.complaints, aiClient, uploads, repositories.workflow),
    booking,
    directory: new TechnicianDirectoryService(new TechnicianDirectoryRepository(prisma), files, uploads, booking),
    walkIns: new WalkInService(complaints, booking, auth),
    followUps: new FollowUpService(
      new FollowUpRepository(prisma), aiClient, (user, title, body) => repairs.notifyCustomer(user, title, body),
      booking, new TechnicianDirectoryRepository(prisma), undefined, repositories.workflow,
    ),
    reminders: new ReminderService(
      new ReminderRepository(prisma), aiClient, booking,
      async (user, title, body, emailToo) => {
        const [t, b] = await translateOrKeep([title, body], user.language, (text, language) => aiClient.translate(text, language));
        await dispatcher.notifyUser({ userId: user.id, userEmail: user.email, title: t, body: b, channels: emailToo ? undefined : ['IN_APP'] });
      },
      repositories.workflow,
      { maxSends: env.REMINDERS_MAX_SENDS, skipEmailDomains: env.REMINDERS_NO_EMAIL_DOMAINS.split(',') },
    ),
    repairs,
    demo: new DemoService(repositories.demo),
    assistant: new AssistantService(aiClient, repositories.appointments, repositories.workflow),
    content: new ContentService(repositories.content),
    technicians: new TechnicianService(repositories.technicians, repairs, aiClient, vehicleDocuments, files, partSourcing, review, partApproval),
    partSourcing,
    warehouseOrders: new WarehouseOrderService(new WarehouseOrderRepository(prisma), repositories.warehouses, routing, review),
    aiClient,
  };

  return { repositories, services };
}

export type Container = ReturnType<typeof buildContainer>;
