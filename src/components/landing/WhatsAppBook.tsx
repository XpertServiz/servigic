import { whatsappBookingNumber } from "@/lib/features";

// "WhatsApp par book karein" (FEATURE_WHATSAPP_BOOKING + WHATSAPP_BUSINESS_NUMBER): opens a chat with a prefilled Roman Urdu
// message; on a service page the service name is filled in. An admin then posts the job from Admin > Jobs > Post a job for a
// customer (source = WhatsApp). No WhatsApp Business API: a bot can replace the admin step later (see src/lib/whatsappBot.ts).
export function whatsAppBookingText(service?: string | null, area?: string | null) {
  return `Assalam o Alaikum, mujhe ${service ? service : "ek kaam"} ki zaroorat hai. Mera area: ${area ?? ""}`;
}

export function WhatsAppBook({ service, area, variant = "float" }: { service?: string | null; area?: string | null; variant?: "float" | "inline" }) {
  const number = whatsappBookingNumber();
  if (!number) return null;
  const href = `https://wa.me/${number}?text=${encodeURIComponent(whatsAppBookingText(service, area))}`;
  const cls =
    variant === "float"
      ? "fixed bottom-5 start-5 z-40 shadow-[0_10px_30px_rgba(34,197,94,.45)] hover:-translate-y-1"
      : "";
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-2 rounded-full bg-secondary px-5 py-3 text-sm font-bold text-secondary-foreground transition-transform ${cls}`}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.2.5.1.6-.1l.9-1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.1.1.7-.1 1.3z" />
      </svg>
      WhatsApp par book karein
    </a>
  );
}
