/** The workflows that are recorded, and the order of their steps so the one that ran can be seen against the whole. */
export const WORKFLOWS: { trigger: string; label: string; steps: string[]; note: string }[] = [
  { trigger: 'COMPLAINT', label: 'Chat and diagnosis', steps: ['received', 'speech_to_text', 'gathered', 'look', 'understand', 'assess', 'decide', 'guard', 'result', 'saved'], note: 'look to guard are the AI graph (ai-agents/workflows/intake_graph.py).' },
  { trigger: 'BOOKING', label: 'Booking', steps: ['received', 'route', 'twin_read', 'planning', 'inventory', 'scheduling', 'twin_update', 'gate', 'customer', 'analytics', 'saved'], note: 'route to analytics are the supervisor graph (ai-agents/workflows/supervisor_graph.py).' },
  { trigger: 'REPLAN', label: 'Re-plan', steps: ['received', 'route', 'twin_read', 'planning', 'inventory', 'scheduling', 'twin_update', 'gate', 'placed', 'applied'], note: 'A real visit placed again (backend/src/services/replan.ts): a late or delayed part, a bay in maintenance, a technician on leave, an added service, a technician correction or the customer moving the day. Each day tried runs the supervisor graph; applied is what was saved and what the customer was told.' },
  { trigger: 'PARTS_AGENT', label: 'Parts finding', steps: ['noticed', 'checked_stock', 'decided', 'approved', 'switched_source', 'kept_order', 'rescheduled', 'verified', 'told'], note: 'Rules in backend/src/services/partsAgent.service.ts. No language model.' },
  { trigger: 'ASSISTANT', label: 'Assistant routing', steps: ['route_message'], note: 'Where the chat assistant sent a message.' },
  { trigger: 'DOCUMENT', label: 'Document reading', steps: ['read_document'], note: 'The document and its text are not recorded, only what was found.' },
  { trigger: 'REMINDERS', label: 'Service reminders', steps: ['checked', 'wrote', 'sent'], note: 'What is due is plain arithmetic (backend/src/services/reminders/dueCheck.ts); wrote is the maintenance writer (ai-agents/agents/maintenance_writer.py).' },
];

const REPLAN_WHY: Record<string, string> = {
  PART_LATE: 'part arrives late', PART_DELAYED: 'part delayed', PART_ARRIVED: 'part arrived', PART_ARRIVED_LATE: 'part arrived late',
  BAY_MAINTENANCE: 'bay maintenance', TECHNICIAN_LEAVE: 'technician on leave', SERVICE_ADDED: 'service added',
  CUSTOMER_REBOOK: 'customer changed the day', TECHNICIAN_REVIEW: 'technician correction',
};

/** The workflow a run belongs to. A re-plan is recorded as REPLAN:<why>. */
export const workflowOf = (trigger: string) => WORKFLOWS.find((w) => w.trigger === trigger || trigger.startsWith(`${w.trigger}:`));

export const workflowLabel = (trigger: string) => {
  if (trigger.startsWith('REPLAN:')) {
    const why = trigger.slice('REPLAN:'.length);
    return `Re-plan: ${REPLAN_WHY[why] ?? why.toLowerCase().replace(/_/g, ' ')}`;
  }
  return workflowOf(trigger)?.label ?? trigger;
};
