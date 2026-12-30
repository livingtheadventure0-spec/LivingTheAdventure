import { WHATSAPP_NUMBER } from "./bookingTicket.js";

/** Opens WhatsApp with a message to the office already written. */
export const whatsappLink = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
