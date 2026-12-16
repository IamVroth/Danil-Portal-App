import { DANIL_OFFERS, offerLineNotes, quoteOffer, resolveCsvProduct, resolveOfferProduct } from './danilOffers';

test.each([
  ['D1', '2.00', 1, 0, 800, 0],
  ['D2', '', 2, 0, 1200, 0],
  ['D4', '', 4, 0, 2200, 200],
  ['S1', '0', 0, 1, 300, 0],
  ['D1S1', '1.50', 1, 1, 1050, 0],
  ['D1S1', '2.00', 1, 1, 1100, 0],
  ['D2S1', '', 2, 1, 1500, 0],
  ['D2S3', '', 2, 3, 2000, 100],
  ['D5+1', '', 6, 0, 3000, 600],
])('%s reconciles line quantities, discount, and total', (code, delivery, danil, skinno, total, discount) => {
  const quote = quoteOffer(DANIL_OFFERS.find(offer => offer.code === code), delivery);
  expect(quote.totalCents).toBe(total);
  expect(quote.items.find(line => line.sku === 'danil')?.quantity || 0).toBe(danil);
  expect(quote.items.find(line => line.sku === 'skinno')?.quantity || 0).toBe(skinno);
  expect(quote.items[0].discountCents).toBe(discount);
  expect(quote.items.reduce((sum, line) => sum + line.quantity * line.unitCents - line.discountCents + line.deliveryCents, 0)).toBe(total);
  expect(quote.items.slice(1).every(line => line.deliveryCents === 0 && !line.hasDelivery)).toBe(true);
});

test('unknown or invalid variable delivery does not become a zero charge', () => {
  const offer = DANIL_OFFERS[0];
  ['', '-1', '1.555', '1e3', 'NaN'].forEach(input => expect(quoteOffer(offer, input)).toBeNull());
});

test('catalog lookup does not silently pick from ambiguous or unrelated product names', () => {
  const danil = { id: 1, name: 'DANIL Lotion 50ml' };
  const other = { id: 2, name: 'DANIL 100ml' };
  expect(resolveOfferProduct([danil], 'danil')).toBe(danil);
  expect(resolveOfferProduct([danil, other], 'danil')).toBeNull();
  expect(resolveOfferProduct([{ id: 3, name: 'DanilSkinno' }], 'danil')).toBeNull();
  expect(resolveOfferProduct([{ id: 4, name: 'Skinno' }], 'skinno')?.id).toBe(4);
});

test('promo notes keep the free unit separate from paid units', () => {
  const quote = quoteOffer(DANIL_OFFERS.find(offer => offer.code === 'D5+1'), '');
  const row = { offerLine: { ...quote.items[0], groupId: 'test-order', code: 'D5+1' } };
  expect(quote.confirmation).toContain('Danil 5 paid + 1 free');
  expect(offerLineNotes(row, [row])).toContain('5 paid / 1 free / 6 shipped');
});

test('the live catalog shape resolves the retail items rather than same-name case and wholesale entries', () => {
  const products = [
    { name: 'DANIL', unit_price: 200 }, { name: 'Danil', unit_price: 40 },
    { name: 'Danil', unit_price: 6, id: 'retail' }, { name: 'Danil 4 ដប', unit_price: 22 },
    { name: 'Skinno 5g', unit_price: 1.5 }, { name: 'Skinno 10g', unit_price: 3, id: '10g' },
    { name: 'Skinno 10 g ( 1 សុង )', unit_price: 9 },
  ];
  expect(resolveOfferProduct(products, 'danil')?.id).toBe('retail');
  expect(resolveOfferProduct(products, 'skinno')?.id).toBe('10g');
  expect(resolveCsvProduct(products, 'Danil', '6.00')?.id).toBe('retail');
  expect(resolveCsvProduct(products, 'Danil', '30.00')).toBeNull();
});
