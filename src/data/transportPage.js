// Shared copy for /accessible-transport: used by the page, the prerendered
// static HTML (scripts/prerender.mjs) and the FAQ structured data, so all
// three always say exactly the same thing.
import { PUBLIC_PROVIDERS, PROVIDERS_LAST_REVIEWED } from './providers.js'

export const TRANSPORT_PAGE = {
  path: '/accessible-transport',
  title: 'Wheelchair-Accessible Transport in Fiji — Operators & Booking | FijiBoundless',
  description: `Compare ${PUBLIC_PROVIDERS.length} wheelchair-accessible transport operators in Fiji (Nadi and Suva), with sourced lift and vehicle details, then send one request. Our Fiji team confirms the vehicle and price.`,
  h1: 'Wheelchair-accessible transport in Fiji',
  intro:
    'A small number of Fiji operators run lift- or ramp-equipped vehicles, mostly around Nadi and Suva, and they book out. Tell us your journey once and our team finds the vehicle that fits your chair, confirms the price with you, and books it. Nothing is booked or charged until you agree.',
  reviewed: PROVIDERS_LAST_REVIEWED,
}

export const TRANSPORT_FAQS = [
  {
    q: 'Which operators in Fiji have wheelchair-accessible vehicles?',
    a: 'Publicly documented today: Tourist Transport Fiji and Accessible Fiji (Rosie Travel Group) around Nadi, Care Mobility in the Suva–Nausori area, and Ability Fiji, whose equipment and area are not yet published. Each listing on this page shows its sources and what is still unconfirmed.',
  },
  {
    q: 'Can I stay seated in my wheelchair during the transfer?',
    a: 'With the lift-equipped vehicles from Tourist Transport Fiji and Accessible Fiji, and Care Mobility’s vehicles, the published information says yes. Lifts have weight and width limits, so give us your chair’s weight with you in it and its width when you request.',
  },
  {
    q: 'Is FijiBoundless a transport company?',
    a: 'No. We take one request, check which independent operator has a suitable vehicle, and confirm the price and booking with you over WhatsApp or email. We have no commercial agreement with the operators listed.',
  },
  {
    q: 'Do I pay online?',
    a: 'No. Sending a request books nothing and charges nothing. Our team confirms the vehicle and price first; you agree before anything is booked.',
  },
  {
    q: 'Who arranges help getting on and off the plane at Nadi?',
    a: 'Your airline, not the transfer operator. Request aircraft boarding assistance (ambulift or aisle chair) when you book your flight or at least 48 hours ahead.',
  },
]

export function faqJsonLd(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }
}

export function transportJsonLd() {
  const SITE = 'https://fijiboundless.com'
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: 'Accessible transport request service in Fiji',
      serviceType: 'Wheelchair-accessible transfer booking assistance',
      areaServed: { '@type': 'Country', name: 'Fiji' },
      provider: { '@type': 'Organization', name: 'FijiBoundless', url: SITE },
      url: `${SITE}/accessible-transport`,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Wheelchair-accessible transport operators in Fiji',
      itemListElement: PUBLIC_PROVIDERS.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: { '@type': 'Organization', name: p.name, areaServed: p.regions.join(', '), description: p.summary },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Accessible transport', item: `${SITE}/accessible-transport` },
      ],
    },
    faqJsonLd(TRANSPORT_FAQS),
  ]
}
