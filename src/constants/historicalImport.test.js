import { orderRef, planCsvImport } from './historicalImport';

const products = [{ id: 'wrong', name: 'Danil', unit_price: 40 }, { id: 'danil', name: 'Danil', unit_price: 6 },
  { id: 'skinno', name: 'Skinno 10g', unit_price: 3 }];
const base = { lineNumber: 2, date: '2025-11-20', customerName: 'Unknown Customer - 2025-11-20 - 001',
  productName: 'Danil', quantity: '6', unitPrice: '6', discountType: 'fixed', discountValue: '6',
  deliveryCharge: '0', hasDelivery: 'true', notes: 'DAN-20251120-001 | Phone: UNKNOWN | Location: UNKNOWN | 5 paid + 1 free' };

test('historical plan uses a unique non-dialable contact marker without selecting a wholesale SKU', () => {
  const plan = planCsvImport([base], [], products, []);
  expect(plan.errors).toEqual([]);
  expect(plan.newCustomers.size).toBe(1);
  expect([...plan.newCustomers.values()][0]).toEqual({ name: base.customerName, phone: 'N/A-251120-001', location: '' });
  expect(plan.items[0].sale).toMatchObject({ product_id: 'danil', quantity: 6, unit_price: 6, discount_value: 6 });
});

test('a two-line order uses one customer record and resolves a verified existing phone', () => {
  const row = { ...base, notes: 'DAN-20251120-001 | Phone: 010123456 | Location: Phnom Penh' };
  const second = { ...base, lineNumber: 3, productName: 'Skinno 10g', quantity: '1', unitPrice: '3',
    notes: 'DAN-20251120-001 | Same order as Danil' };
  const plan = planCsvImport([row, second], [{ id: 'same', name: 'Customer in Portal', phone: '+855 10 123 456' }], products, []);
  expect(plan.errors).toEqual([]);
  expect(plan.newCustomers.size).toBe(0);
  expect(plan.items.map(item => item.sale.customer_id)).toEqual(['same', 'same']);
});

test('an already created placeholder is reused if no sale with the order reference exists', () => {
  const plan = planCsvImport([base], [{ id: 'alias', name: base.customerName, phone: 'N/A-251120-001' }], products, []);
  expect(plan.errors).toEqual([]);
  expect(plan.newCustomers.size).toBe(0);
  expect(plan.items[0].sale.customer_id).toBe('alias');
});

test('existing references and duplicate product lines block the import', () => {
  expect(orderRef(base.notes)).toBe('DAN-20251120-001');
  expect(planCsvImport([base], [], products, [], ['DAN-20251120-001']).errors[0].errors[0]).toMatch(/already in the Portal/);
  expect(planCsvImport([base, { ...base, lineNumber: 3 }], [], products, []).errors[0].errors[0]).toMatch(/appears twice/);
});

test('ordinary CSV files still require existing customers and cannot create them', () => {
  const plan = planCsvImport([{ ...base, notes: 'Sample note' }], [], products, []);
  expect(plan.mode).toBe('standard');
  expect(plan.newCustomers.size).toBe(0);
  expect(plan.errors).toHaveLength(1);
});
