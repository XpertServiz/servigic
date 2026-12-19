// Place for a future WhatsApp Business API bot (not built: no paid API now).
//
// Today: the "WhatsApp par book karein" button (src/components/landing/WhatsAppBook.tsx and the Customer app help screen) opens
// a normal chat with WHATSAPP_BUSINESS_NUMBER. An admin reads it and posts the job in Admin > Jobs > Post a job for a customer
// with source "WhatsApp chat"; from there it goes to pros exactly like an app job (src/lib/jobCreate.ts createAndDispatchJob).
//
// Later, with the WhatsApp Cloud API: add a webhook route (e.g. src/app/api/whatsapp/webhook/route.ts) that verifies Meta's
// signature, reads the customer's messages, asks for service / area / photos, finds or creates the customer exactly like
// src/app/api/admin/jobs/route.ts does, and calls createAndDispatchJob(customerId, data, { source: "whatsapp" }).
// Offers and status updates could then be sent back as WhatsApp template messages through src/lib/notify (the "whatsapp"
// channel there is still a stub).
export const WHATSAPP_BOT_ENABLED = false;
