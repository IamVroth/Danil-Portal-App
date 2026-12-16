// Prices in cents. Presets model the order, not an individual sales line.
const danil = (quantity, free = 0) => ({ sku: 'danil', quantity, free, unitCents: 600 });
const skinno = (quantity) => ({ sku: 'skinno', quantity, free: 0, unitCents: 300 });

export const DANIL_OFFERS = [
  { code: 'D1', label: '1 Danil', productsCents: 600, freeDelivery: false, items: [danil(1)] },
  { code: 'D2', label: '2 Danil', productsCents: 1200, freeDelivery: true, items: [danil(2)] },
  { code: 'D4', label: '4 Danil', productsCents: 2200, freeDelivery: true, items: [danil(4)] },
  { code: 'S1', label: '1 Skinno', productsCents: 300, freeDelivery: false, items: [skinno(1)] },
  { code: 'D1S1', label: '1 Danil + 1 Skinno', productsCents: 900, freeDelivery: false, items: [danil(1), skinno(1)] },
  { code: 'D2S1', label: '2 Danil + 1 Skinno', productsCents: 1500, freeDelivery: true, items: [danil(2), skinno(1)] },
  { code: 'D2S3', label: '2 Danil + 3 Skinno', productsCents: 2000, freeDelivery: true, items: [danil(2), skinno(3)] },
  { code: 'D5+1', label: '5 Danil + 1 free', productsCents: 3000, freeDelivery: true, items: [danil(6, 1)] },
];

export const money = (cents) => '$' + (cents / 100).toFixed(2);

export function resolveCsvProduct(products, name, unitPrice) {
  const key = name.trim().toLowerCase();
  const named = products.filter(product => product.name?.trim().toLowerCase() === key);
  if (named.length === 1) return named[0];
  const priceMatched = named.filter(product => product.unit_price != null && Number(product.unit_price) === Number(unitPrice));
  return priceMatched.length === 1 ? priceMatched[0] : null;
}

export function resolveOfferProduct(products, sku) {
  const matchers = { danil: /(?:^|[^a-z0-9])danil(?:$|[^a-z0-9])|ដាណៀល|ដានីល/i, skinno: /(?:^|[^a-z0-9])skinno(?:$|[^a-z0-9])/i };
  if (!matchers[sku]) return null;
  const retailMatch = sku === 'danil'
    ? resolveCsvProduct(products, 'Danil', 6)
    : resolveCsvProduct(products, 'Skinno 10g', 3);
  if (retailMatch) return retailMatch;
  // If the canonical Danil name exists more than once, never fall back to a
  // wholesale variant or another SKU when retail cannot be identified.
  if (sku === 'danil' && products.some(product => product.name?.trim().toLowerCase() === 'danil')) return null;
  if (sku === 'skinno') {
    const exactWeight = products.filter(product => /^skinno\s*10\s*g$/i.test(product.name?.trim() || ''));
    if (exactWeight.length) return exactWeight.length === 1 ? exactWeight[0] : null;
  }
  const matches = products.filter(({ name }) => matchers[sku].test(name || ''));
  return matches.length === 1 ? matches[0] : null;
}

export function quoteOffer(offer, deliveryInput) {
  const input = String(deliveryInput ?? '').trim();
  if (!offer.freeDelivery && !/^\d+(?:\.\d{1,2})?$/.test(input)) return null;
  const deliveryCents = offer.freeDelivery ? 0 : Math.round(Number(input) * 100);
  if (!Number.isSafeInteger(deliveryCents) || !Number.isSafeInteger(deliveryCents + offer.productsCents)) return null;
  const listCents = offer.items.reduce((sum, item) => sum + item.quantity * item.unitCents, 0);
  const discountCents = listCents - offer.productsCents;
  // Existing sales records store one SKU per row. Assign the order discount
  // and the customer delivery charge to the first line exactly once.
  const items = offer.items.map((item, index) => ({
    ...item, discountCents: index === 0 ? discountCents : 0,
    deliveryCents: index === 0 ? deliveryCents : 0,
    hasDelivery: index === 0 && (offer.freeDelivery || deliveryCents > 0),
  }));
  const productText = items.map(({ sku, quantity, free }) => {
    const name = sku === 'danil' ? 'Danil' : 'Skinno';
    return name + ' ' + (quantity - free) + (free ? ' paid + ' + free + ' free' : '');
  }).join(' + ');
  const totalCents = offer.productsCents + deliveryCents;
  const confirmation = [offer.code, productText, 'Products ' + money(offer.productsCents),
    'Delivery ' + money(deliveryCents), 'Total ' + money(totalCents)].join(' | ');
  return { offer, items, deliveryCents, totalCents, confirmation };
}

export function offerLineNotes(row, groups) {
  if (!row.offerLine) return row.notes || null;
  const { groupId, code, quantity, free, sku } = row.offerLine;
  const lines = groups.filter(candidate => candidate.offerLine?.groupId === groupId);
  const shipped = lines.reduce((sum, candidate) => sum + candidate.offerLine.quantity, 0);
  const freeUnits = lines.reduce((sum, candidate) => sum + candidate.offerLine.free, 0);
  const product = sku === 'danil' ? 'Danil' : 'Skinno';
  return [
    'Offer ' + code + ' | Order ' + groupId,
    product + ': ' + (quantity - free) + ' paid / ' + free + ' free / ' + quantity + ' shipped',
    'Order: ' + (shipped - freeUnits) + ' paid / ' + freeUnits + ' free / ' + shipped + ' shipped',
    row.notes,
  ].filter(Boolean).join(' | ');
}
