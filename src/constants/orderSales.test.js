import dayjs from 'dayjs';
import { buildSaleRows, groupSales, lineNet, orderKey, orderTotal, primarySaleLine } from './orderSales';

const header = {
  date: dayjs('2026-12-10'), customer_id: 'customer', has_delivery: true,
  delivery_company: 'VET', delivery_charge: '1.50', delivery_cost: '1.25',
};
const danil = { product_id: 'Danil', quantity: '1', unit_price: '6' };
const skinno = { product_id: 'Skinno', quantity: '1', unit_price: '3' };

it('stores one logical order, charges delivery once, and keeps per-product values', () => {
  const rows = buildSaleRows(header, [danil, skinno], 'test-order').map((row, id) => ({ ...row, id }));
  expect(rows[0]).toMatchObject({ order_group_id: 'test-order', order_line_number: 1, delivery_charge: 1.5, delivery_cost: 1.25 });
  expect(rows[1]).toMatchObject({ order_group_id: 'test-order', order_line_number: 2, delivery_charge: 0, delivery_cost: 0, delivery_company: null });
  expect(rows.filter(primarySaleLine)).toHaveLength(1);
  expect(rows.map(lineNet)).toEqual([6, 3]);
  const [order, legacy] = groupSales([rows[1], rows[0], { ...danil, id: 3 }]);
  expect(order.lines.map(line => line.product_id)).toEqual(['Danil', 'Skinno']);
  expect(orderTotal(order)).toBe(10.5);
  expect(legacy.lines).toHaveLength(1);
  expect(orderKey(legacy)).not.toEqual(orderKey(order));
});

it('preserves standalone sales and handles 5+1 and company-paid delivery', () => {
  const [row] = buildSaleRows({ ...header, is_promotional: true }, [
    { ...danil, quantity: 6, discount_type: 'fixed', discount_value: 6 },
  ]);
  expect(row).not.toHaveProperty('order_group_id');
  expect(row.delivery_cost).toBe(1.25);
  expect(orderTotal(row)).toBe(30);
});

it('rejects the entire order for an invalid second product or excessive discount', () => {
  expect(() => buildSaleRows(header, [danil, { ...skinno, quantity: 0 }], 'id')).toThrow('Product 2');
  expect(() => buildSaleRows(header, [danil, { ...skinno, discount_type: 'fixed', discount_value: 4 }], 'id')).toThrow('Product 2');
});

it('does not charge for pickup, and allows a zero-price product', () => {
  const [row] = buildSaleRows({ ...header, has_delivery: false }, [{ ...danil, unit_price: 0 }]);
  expect(row.delivery_charge).toBe(0);
  expect(orderTotal(row)).toBe(0);
});
