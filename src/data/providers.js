// Accessible transport provider registry — single source of truth for the
// public provider listings (homepage + /accessible-transport), the booking
// form's "preferred provider" choice, and server-side validation of that
// choice in functions/api/bookings.js.
//
// Plain data (no React / Workers imports) so both runtimes can import it.
//
// RULES FOR EDITING THIS FILE
// - Every fact carries an evidence level:
//     public_documented    found in a public source we can link to
//     operator_confirmed   the operator told us directly (record who/when)
//     physically_verified  our field team inspected it (record inspector/date)
//   Field evidence arrives through the admin "Provider evidence" form
//   (provider_evidence table) and is promoted here after review.
// - Never state a fact we cannot source. Unknown = null, shown as "Not yet confirmed".
// - partnership stays 'none' until the provider has agreed in writing.
// - photo stays null until we hold the provider's permission. No stock or
//   AI-generated vehicles may represent a real fleet. Record rights in imageRights.
// - publicListing:false keeps an entry out of public pages (research trail only).

export const EVIDENCE_LEVELS = {
  public_documented:   { label: 'Publicly documented', short: 'Public sources' },
  operator_confirmed:  { label: 'Confirmed by operator', short: 'Operator confirmed' },
  physically_verified: { label: 'Physically verified by FijiBoundless', short: 'Inspected' },
}

export const PROVIDERS_LAST_REVIEWED = '2026-12-10'

export const PROVIDERS = [
  {
    id: 'tourist-transport-fiji',
    name: 'Tourist Transport Fiji (TTF)',
    aliases: ['Airport Shuttle Fiji'],
    publicListing: true,
    status: 'active_public',
    partnership: 'none',
    base: 'Nadi',
    regions: ['Nadi International Airport', 'Denarau', 'Nadi hotels', 'Coral Coast', 'Viti Levu transfers'],
    summary:
      'Long-established Nadi ground operator. Public listings describe a wheelchair-accessible vehicle with a BraunAbility platform lift, where the wheelchair user travels seated in their chair alongside other passengers.',
    features: [
      { text: 'BraunAbility electric platform lift with manual override', evidence: 'public_documented' },
      { text: 'Listed maximum lift load 330 kg (chair + person)', evidence: 'public_documented' },
      { text: 'Listed maximum wheelchair width 66 cm', evidence: 'public_documented' },
      { text: 'Up to 8 passengers including the wheelchair user', evidence: 'public_documented' },
      { text: 'Wheelchair locked down; passengers secured with seat belts', evidence: 'public_documented' },
    ],
    vehicle: { count: null, models: null, liftType: 'platform lift', liftCapacityKg: 330, maxChairWidthCm: 66, seats: 8 },
    caveats: [
      'Older sources quoted a 250 kg lift; current listings state 330 kg. Confirm your chair and body weight when we contact you.',
      'Number of lift-equipped vehicles not publicly confirmed.',
      'TTF also appears to trade as “Airport Shuttle Fiji” (same Nadi Airport address, phone and reservations email). Its accessible vehicle is the TTF vehicle listed here.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'Tourism Fiji operator listing', url: 'https://www.fiji.travel/deals-and-offers/experiences/tourist-transport-fiji-pte-limited' },
      { label: 'Wheelchair Accessible Transfers listing (Pelago)', url: 'https://pelago.com/en/activity/p862m6c9r-wheelchair-accessible-transfers-viti-levu' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },
  {
    id: 'accessible-fiji-rosie',
    name: 'Accessible Fiji (Rosie Travel Group)',
    publicListing: true,
    status: 'active_public',
    partnership: 'none',
    base: 'Nadi (Martintar)',
    regions: ['Nadi International Airport', 'Resort transfers', 'Cruise / port transfers', 'Sightseeing on Viti Levu'],
    summary:
      'Specialist accessible-travel brand within Rosie Travel Group (Rosie Holidays). Offers accessible airport, resort, port and sightseeing transfers plus accessible land tours and a beach experience.',
    features: [
      { text: 'Two accessible electric LDV MIFA 9 vans', evidence: 'public_documented' },
      { text: 'Wheelchair lift with securement area', evidence: 'public_documented' },
      { text: 'Up to 7 passengers plus one wheelchair user', evidence: 'public_documented' },
      { text: 'Rosie Holidays fleet includes mobility assistance vehicles with ramps', evidence: 'public_documented' },
    ],
    vehicle: { count: 2, models: 'LDV MIFA 9 EV', liftType: 'wheelchair lift', liftCapacityKg: null, maxChairWidthCm: null, seats: 8 },
    caveats: [
      'Electric mobility scooters are not currently supported, per published information.',
      'Lift capacity not confirmed from a primary source — we will check your chair weight and size.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'Accessible Fiji profile, WheelchairTraveling.com (updated Aug 2026)', url: 'https://wheelchairtraveling.com/fiji-accessible-tour-wheelchair-travel-in-paradise/' },
      { label: 'Rosie Holidays transport (InterContinental Fiji)', url: 'https://www.fiji.intercontinental.com/about/book-a-resort-transfer' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },

  // ── Research trail: named in the CEO brief or found in research, not listed publicly ──
  {
    id: 'care-mobility-fiji',
    name: 'Care Mobility',
    publicListing: true,
    status: 'active_public',
    partnership: 'none',
    base: 'Suva',
    regions: ['Suva', 'Nasinu', 'Nausori'],
    summary:
      'Locally founded wheelchair-accessible transport and companion-driving service, launched in Suva in December 2026. Serves residents and visitors along the Suva–Nausori corridor only — not Nadi or the Western Division yet.',
    features: [
      { text: 'Two wheelchair-accessible vehicles at launch', evidence: 'public_documented' },
      { text: 'Passengers can stay seated in their wheelchair when boarding', evidence: 'public_documented' },
      { text: 'Trained companion drivers', evidence: 'public_documented' },
      { text: 'Wheelchair service 24/7 subject to availability; book late-night and early-morning trips ahead', evidence: 'public_documented' },
    ],
    vehicle: { count: 2, models: null, liftType: 'ramp (reported)', liftCapacityKg: null, maxChairWidthCm: null, seats: null },
    caveats: [
      'Suva–Nausori corridor only. The operator has said it cannot yet serve Nadi or Lautoka.',
      'Airport transfers not mentioned in launch coverage — we will confirm for Nausori Airport trips.',
      'Ramp or lift type and weight limits not yet published.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'Islands Business, Dec 2026', url: 'https://islandsbusiness.com/news-break/care-mobility-launches-accessible-transport-service-in-fiji/' },
      { label: 'Fijivillage, 8 Dec 2026', url: 'https://www.fijivillage.com/s/care-mobility-transport-service-launched-to-make-life-easier-for-elderly-and-people-living-with-disabilities-37f755/' },
      { label: 'FBC News, 8 Dec 2026', url: 'https://www.fbcnews.com.fj/news/accessible-transport-for-persons-with-disabilities/' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },
  {
    id: 'ability-fiji',
    name: 'Ability Fiji',
    publicListing: false,
    status: 'identified_unconfirmed',
    partnership: 'none',
    summary: 'Accessible transport initiative linked to Racer Group Fiji; one special vehicle for persons with disabilities launched late Nov 2026. Vehicle type, lift/ramp, service area and booking method not published. Hidden until the operator confirms details to our team.',
    evidence: 'public_documented',
    sources: [{ label: 'FBC News, 30 Nov 2026', url: 'https://www.fbcnews.com.fj/news/accessible-transport-launched-for-persons-with-disabilities/' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'airport-shuttle-fiji',
    name: 'Airport Shuttle Fiji',
    publicListing: false,
    status: 'trading_name_of_ttf',
    partnership: 'none',
    summary: '24-hour Nadi Airport transfer brand. Lists the same Nadi Airport address, phone and a ttf.com.fj reservations email as Tourist Transport Fiji, so it appears to be a TTF trading name. Its accessible vehicle is covered by the TTF listing; operator confirmation pending.',
    evidence: 'public_documented',
    sources: [
      { label: 'Airport Shuttle Fiji Facebook page', url: 'https://www.facebook.com/p/Airport-Shuttle-Fiji-100068969295367/' },
      { label: 'FastFind business listing', url: 'https://fastfind.com.fj/business/airport-shuttle-fiji/' },
    ],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'spinal-injury-association',
    name: 'Spinal Injury Association of Fiji',
    publicListing: false,
    status: 'community_only',
    partnership: 'none',
    summary: 'Received a wheelchair-accessible van in 2023 (Government of Japan grant) for transporting its members. A community service, not a tourist transfer operator — do not route bookings without their agreement.',
    evidence: 'public_documented',
    sources: [{ label: 'Embassy of Japan press release 14/2023', url: 'https://www.fj.emb-japan.go.jp/files/100504596.pdf' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'st-john-fiji',
    name: "St John's Association of Fiji",
    publicListing: false,
    status: 'community_only',
    partnership: 'none',
    summary: 'Received a wheelchair-capable shuttle for patient transfers. Medical/community service, not tourist transfers.',
    evidence: 'public_documented',
    sources: [{ label: 'Fiji Times report', url: 'https://www.fijitimes.com.fj/?p=308454' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'epic-transfers-fiji',
    name: 'Epic Transfers & Tours Fiji',
    publicListing: false,
    status: 'listing_flag_only',
    partnership: 'none',
    summary: 'A third-party booking listing marks a private transfer as "wheelchair accessible", with no vehicle detail. Too weak to list; field team to ask what vehicle is meant.',
    evidence: null,
    sources: [{ label: 'Marriott Activities listing', url: 'https://activities.marriott.com/oceania/fiji/nadi/activities/cfc_approved_roundtrip_transfer_nadi_airport_to_sheraton_fiji_sheraton_villa-XUNIVY' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
]

export const PUBLIC_PROVIDERS = PROVIDERS.filter(p => p.publicListing)

export function isBookableProviderId(id) {
  return PUBLIC_PROVIDERS.some(p => p.id === id)
}

export function providerName(id) {
  return PROVIDERS.find(p => p.id === id)?.name || id
}
