/** Phone digits for WhatsApp links: Indian 10-digit numbers get the 91 country code. */
export function whatsappNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "").replace(/^0+/, "");
  return digits.length === 10 ? `91${digits}` : digits;
}
export const whatsappLink = (phone, text) => `https://wa.me/${whatsappNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
