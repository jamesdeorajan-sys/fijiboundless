// Which service is which: specialised accessible transport is requested here on
// FijiBoundless; standard private transfers (no mobility needs) are booked with
// Fiji Dash, the same destination as the site-wide Fiji Dash bar and block.
export const FIJIDASH_STANDARD_URL =
  'https://book.fijidash.com/?pickup=NAN&utm_source=fijiboundless.com&utm_medium=transport_page&utm_campaign=boundless_standard_transfer'

export default function TransferChoice({ tone = 'dark' }) {
  const color = tone === 'dark' ? '#D8E8DE' : '#4A5A52'
  const link = tone === 'dark' ? '#FFFFFF' : '#0B4F4B'
  return (
    <p style={{ color, fontSize: '0.92rem', lineHeight: 1.55, marginTop: 10, maxWidth: 680 }} data-testid="transfer-choice">
      <strong style={{ color: link }}>Need a wheelchair-accessible vehicle or boarding help?</strong> Request it here and our
      Fiji team matches a suitable vehicle. <span>Travelling without mobility needs?</span>{' '}
      <a href={FIJIDASH_STANDARD_URL} style={{ color: link, textDecoration: 'underline', textUnderlineOffset: 3 }}>
        Book a standard private transfer with Fiji Dash
      </a>.
    </p>
  )
}
