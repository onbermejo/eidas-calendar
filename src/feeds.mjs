// The published feeds. Their paths are permanent: a subscriber keeps the address for years.
export const topics = ['wallet', 'trust-services', 'eid'];

export const feeds = {
  es: [
    { path: 'calendar.ics' },
    { path: 'cartera.ics', topic: 'wallet' },
    { path: 'servicios-de-confianza.ics', topic: 'trust-services' },
  ],
  en: [
    { path: 'en/calendar.ics' },
    { path: 'en/wallet.ics', topic: 'wallet' },
    { path: 'en/trust-services.ics', topic: 'trust-services' },
  ],
};
