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
// - listing: 'directory' = public card with a "request this provider" button;
//            'lead'      = public "being checked" list, no provider button (an
//                          unconfirmed accessibility claim or a prospect);
//            'hidden'    = research trail only.
// - accessType: 'stay_seated' (travel seated in own wheelchair via lift/ramp),
//               'transfer' (must move to a vehicle seat), or 'unknown'.

export const EVIDENCE_LEVELS = {
  public_documented:   { label: 'Publicly documented', short: 'Public sources' },
  operator_confirmed:  { label: 'Confirmed by operator', short: 'Operator confirmed' },
  physically_verified: { label: 'Physically verified by FijiBoundless', short: 'Inspected' },
}

export const ACCESS_TYPES = {
  stay_seated: 'Stay seated in your wheelchair (lift or ramp)',
  transfer: 'Transfer from wheelchair to a vehicle seat',
  unknown: 'Not yet confirmed',
}

export const PROVIDERS_LAST_REVIEWED = '2026-12-10'

export const PROVIDERS = [
  {
    id: 'tourist-transport-fiji',
    tagline: 'Lift-equipped transfers from Nadi Airport to Denarau and the Coral Coast.',
    name: 'Tourist Transport Fiji (TTF)',
    aliases: ['Airport Shuttle Fiji'],
    listing: 'directory',
    status: 'active_public',
    partnership: 'none',
    base: 'Nadi',
    region: 'west',
    regions: ['Nadi International Airport', 'Denarau', 'Nadi hotels', 'Coral Coast'],
    accessType: 'stay_seated',
    summary: 'Long-established Nadi transfer operator with a lift-equipped vehicle; the wheelchair user travels seated in their chair alongside other passengers.',
    features: [
      { text: 'BraunAbility electric platform lift with manual override', evidence: 'public_documented' },
      { text: 'Wheelchair user stays seated in their chair, locked down; passengers belted', evidence: 'public_documented' },
      { text: 'Up to 8 passengers including the wheelchair user', evidence: 'public_documented' },
      { text: 'Airport–Denarau and airport–Coral Coast transfers listed', evidence: 'public_documented' },
    ],
    vehicle: { count: null, models: null, liftType: 'platform lift', liftCapacityKg: null, maxChairWidthCm: null, seats: 8 },
    caveats: [
      'Lift weight limit: published figures differ between TTF’s own page and booking listings. We confirm the current limit with TTF for your chair before booking.',
      'Number of lift-equipped vehicles not publicly confirmed.',
      'Also appears to trade as “Airport Shuttle Fiji” (same Nadi Airport address, phone and reservations email) — same vehicle, not a separate fleet.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'TTF wheelchair-accessible transfers page', url: 'https://www.touristtransportfiji.com/wheelchair-accessible-transfers', accessed: '2026-12-10' },
      { label: 'Wheelchair Accessible Transfers listing (Pelago)', url: 'https://pelago.com/en/activity/p862m6c9r-wheelchair-accessible-transfers-viti-levu', accessed: '2026-12-10' },
      { label: 'Tourism Fiji operator listing', url: 'https://www.fiji.travel/deals-and-offers/experiences/tourist-transport-fiji-pte-limited', accessed: '2026-12-10' },
      { label: 'Airport Shuttle Fiji (Facebook)', url: 'https://www.facebook.com/p/Airport-Shuttle-Fiji-100068969295367/', accessed: '2026-12-10' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },
  {
    id: 'accessible-fiji-rosie',
    tagline: '300 kg wheelchair lift, airport and resort transfers, accessible tours.',
    name: 'Accessible Fiji (Rosie Travel Group)',
    listing: 'directory',
    status: 'active_public',
    partnership: 'none',
    base: 'Nadi (Martintar)',
    region: 'west',
    regions: ['Nadi International Airport', 'Hotel and resort transfers', 'Cruise / port transfers', 'Accessible tours'],
    accessType: 'stay_seated',
    summary: 'Accessible-travel subsidiary of Rosie Travel Group offering wheelchair-accessible airport, hotel and port transfers, accessible tours and equipment rental.',
    features: [
      { text: 'Wheelchair lift rated to 300 kg', evidence: 'public_documented' },
      { text: 'Lift platform 820 × 1240 mm; manual and powered wheelchairs', evidence: 'public_documented' },
      { text: 'Up to 7 passengers plus 1 wheelchair user', evidence: 'public_documented' },
      { text: 'Two accessible electric LDV MIFA 9 vans (reported)', evidence: 'public_documented' },
      { text: 'Equipment rental: wheelchairs, hoists and ramps', evidence: 'public_documented' },
    ],
    vehicle: { count: 2, models: 'LDV MIFA 9 EV (reported)', liftType: 'wheelchair lift', liftCapacityKg: 300, maxChairWidthCm: null, seats: 8 },
    caveats: [
      'Electric mobility scooters are not currently supported, per published information.',
      'Service areas beyond Nadi not listed on the main page — we confirm for your route.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'Accessible Fiji (official site)', url: 'https://accessiblefiji.com/', accessed: '2026-12-10' },
      { label: 'Accessible Fiji profile, WheelchairTraveling.com (updated Aug 2026)', url: 'https://wheelchairtraveling.com/fiji-accessible-tour-wheelchair-travel-in-paradise/', accessed: '2026-12-10' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },
  {
    id: 'care-mobility-fiji',
    tagline: 'Wheelchair-accessible rides and companion drivers around Suva and Nausori.',
    name: 'Care Mobility',
    listing: 'directory',
    status: 'active_public',
    partnership: 'none',
    base: 'Suva',
    region: 'central',
    regions: ['Suva', 'Nasinu', 'Nausori'],
    accessType: 'stay_seated',
    summary: 'Wheelchair-accessible transport and companion-driving service launched in Suva in December 2026, for residents and visitors on the Suva–Nausori corridor.',
    features: [
      { text: 'Two wheelchair-accessible vehicles at launch', evidence: 'public_documented' },
      { text: 'Passengers can stay seated in their wheelchair', evidence: 'public_documented' },
      { text: 'Trained companion drivers', evidence: 'public_documented' },
      { text: 'Wheelchair service 24/7 subject to availability; book late-night and early-morning trips ahead', evidence: 'public_documented' },
    ],
    vehicle: { count: 2, models: null, liftType: null, liftCapacityKg: null, maxChairWidthCm: null, seats: null },
    caveats: [
      'Suva–Nausori corridor only. Not serving Nadi or Lautoka yet.',
      'Ramp or lift type and weight limits not yet published.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'Islands Business, Dec 2026', url: 'https://islandsbusiness.com/news-break/care-mobility-launches-accessible-transport-service-in-fiji/', accessed: '2026-12-10' },
      { label: 'Fijivillage, 8 Dec 2026', url: 'https://www.fijivillage.com/s/care-mobility-transport-service-launched-to-make-life-easier-for-elderly-and-people-living-with-disabilities-37f755/', accessed: '2026-12-10' },
      { label: 'FBC News, 8 Dec 2026', url: 'https://www.fbcnews.com.fj/news/accessible-transport-for-persons-with-disabilities/', accessed: '2026-12-10' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },
  {
    id: 'ability-fiji',
    tagline: 'New accessible vehicle (Nov 2026); equipment and area still being confirmed.',
    name: 'Ability Fiji',
    listing: 'directory',
    status: 'identified_unconfirmed',
    partnership: 'none',
    base: 'Not published',
    region: 'unknown',
    regions: ['Not yet published'],
    accessType: 'unknown',
    summary: 'Accessible transport initiative linked to Racer Group Fiji; one special vehicle for persons with disabilities launched in late November 2026. Equipment, service area and booking method have not been published.',
    features: [
      { text: 'One special vehicle for persons with disabilities launched Nov 2026', evidence: 'public_documented' },
    ],
    vehicle: { count: 1, models: null, liftType: null, liftCapacityKg: null, maxChairWidthCm: null, seats: null },
    caveats: [
      'Lift or ramp, weight limits, service area and whether visitors can book are all unconfirmed. Our team checks before suggesting it.',
    ],
    evidence: 'public_documented',
    sources: [
      { label: 'FBC News, 30 Nov 2026', url: 'https://www.fbcnews.com.fj/news/accessible-transport-launched-for-persons-with-disabilities/', accessed: '2026-12-10' },
    ],
    photo: null,
    imageRights: 'Not requested yet — photo pending provider permission.',
    lastReviewed: '2026-12-10',
  },

  // ── Leads: public "being checked" list. Unconfirmed claims or prospects. ──
  {
    id: 'supreme-transfers-fiji',
    name: 'Supreme Transfer & Tours Fiji',
    listing: 'lead',
    status: 'third_party_claim_only',
    partnership: 'none',
    region: 'west',
    claim: 'A third-party booking listing marks a private Nadi transfer as “wheelchair accessible”; no vehicle, lift or ramp details.',
    evidence: null,
    sources: [{ label: 'Expedia listing', url: 'https://www.expedia.com/es/things-to-do/null.a52499147.detalles-actividades', accessed: '2026-12-10' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'pehicle-tours-fiji',
    name: 'Pehicle Tours (Fiji)',
    listing: 'lead',
    status: 'research_prospect',
    partnership: 'none',
    region: 'west',
    claim: 'Nadi ground-transport company with a fleet of 26+ vehicles; no wheelchair lift or ramp published.',
    evidence: null,
    sources: [{ label: 'Tourism Fiji operator listing', url: 'https://fiji.travel/deals-and-offers/experiences/pehicle-tours-fiji-pte-ltd-2', accessed: '2026-12-10' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'epic-transfers-fiji',
    name: 'Epic Transfers & Tours Fiji',
    listing: 'lead',
    status: 'third_party_claim_only',
    partnership: 'none',
    region: 'west',
    claim: 'A third-party booking listing marks a private transfer as “wheelchair accessible”; no vehicle detail.',
    evidence: null,
    sources: [{ label: 'Marriott Activities listing', url: 'https://activities.marriott.com/oceania/fiji/nadi/activities/cfc_approved_roundtrip_transfer_nadi_airport_to_sheraton_fiji_sheraton_villa-XUNIVY', accessed: '2026-12-10' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'fiji-golf-tours-transfers',
    name: 'Fiji Golf Tours & Transfers',
    listing: 'lead',
    status: 'third_party_claim_only',
    partnership: 'none',
    region: 'west',
    claim: 'A third-party booking listing marks a private transfer as “wheelchair accessible”; no vehicle detail.',
    evidence: null,
    sources: [{ label: 'Marriott Activities listing', url: 'https://activities.marriott.com/oceania/fiji/nadi/activities/private_roundtrip_transfer_nadi_airport_to_fiji_marriott_momi_bay-XTXBTE', accessed: '2026-12-10' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },

  // ── Research trail only ──
  {
    id: 'airport-shuttle-fiji',
    name: 'Airport Shuttle Fiji',
    listing: 'hidden',
    status: 'trading_name_of_ttf',
    partnership: 'none',
    summary: 'Shares TTF’s Nadi Airport address, phone and a ttf.com.fj reservations email; shown on the TTF card as an alias, not as a separate fleet.',
    evidence: 'public_documented',
    sources: [
      { label: 'Airport Shuttle Fiji Facebook page', url: 'https://www.facebook.com/p/Airport-Shuttle-Fiji-100068969295367/', accessed: '2026-12-10' },
      { label: 'Airport Shuttle Fiji FAQ', url: 'https://www.airportshuttlefiji.com/faq', accessed: null },
    ],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'spinal-injury-association',
    name: 'Spinal Injury Association of Fiji',
    listing: 'hidden',
    status: 'community_only',
    partnership: 'none',
    summary: 'Wheelchair-accessible van (Government of Japan grant, 2023) for members. Community service, not tourist transfers — do not route bookings without their agreement.',
    evidence: 'public_documented',
    sources: [{ label: 'Embassy of Japan press release 14/2023', url: 'https://www.fj.emb-japan.go.jp/files/100504596.pdf', accessed: '2026-12-10' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
  {
    id: 'st-john-fiji',
    name: "St John's Association of Fiji",
    listing: 'hidden',
    status: 'community_only',
    partnership: 'none',
    summary: 'Wheelchair-capable shuttle for patient transfers. Medical/community service, not tourist transfers.',
    evidence: 'public_documented',
    sources: [{ label: 'Fiji Times report', url: 'https://www.fijitimes.com.fj/?p=308454', accessed: '2026-12-10' }],
    photo: null, imageRights: null, lastReviewed: '2026-12-10',
  },
]

export const PUBLIC_PROVIDERS = PROVIDERS.filter(p => p.listing === 'directory')
export const PROVIDER_LEADS = PROVIDERS.filter(p => p.listing === 'lead')

export const REGIONS = {
  west: 'Nadi & Western Viti Levu',
  central: 'Suva & Central',
  unknown: 'Area not published',
}

// A preferred-operator request is offered only where accessible equipment is
// documented; others get a general enquiry (staff still confirm every booking).
export function isBookableProviderId(id) {
  return PUBLIC_PROVIDERS.some(p => p.id === id && p.accessType !== 'unknown')
}

export function providerName(id) {
  return PROVIDERS.find(p => p.id === id)?.name || id
}
