export const emptySaleLine = {
  product_id: '', quantity: '', unit_price: '', discount_type: '', discount_value: 0,
};

const cents = value => Math.round((value + Number.EPSILON) * 100) / 100;
export const lineSubtotal = line => cents(Number(line.quantity) * Number(line.unit_price));
export function lineDiscount(line) {
  const discount = Number(line.discount_value || 0);
  return line.discount_type === 'percentage' ? cents(lineSubtotal(line) * discount / 100)
    : line.discount_type === 'fixed' ? cents(discount) : 0;
}
export const lineNet = line => cents(lineSubtotal(line) - lineDiscount(line));
export const customerDelivery = sale =>
  sale.has_delivery && !sale.is_promotional ? Number(sale.delivery_charge || 0) : 0;
export const orderLines = sale => sale.lines || [sale];
export const orderSubtotal = sale => cents(orderLines(sale).reduce((sum, line) => sum + lineSubtotal(line), 0));
export const orderDiscount = sale => cents(orderLines(sale).reduce((sum, line) => sum + lineDiscount(line), 0));
export const orderTotal = sale => cents(orderLines(sale).reduce((sum, line) => sum + lineNet(line), customerDelivery(sale)));
export const orderKey = sale => sale.order_group_id ? `group:${sale.order_group_id}` : `sale:${sale.id}`;
export const primarySaleLine = row => !row.order_group_id || row.order_line_number === 1;
export const orderProductNames = sale => orderLines(sale).map(line => line.products?.name || 'Unknown product').join(' + ');
export const orderQuantity = sale => orderLines(sale).reduce((sum, line) => sum + Number(line.quantity), 0);

export function groupSales(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = orderKey(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return Array.from(groups.values(), lines => {
    lines.sort((a, b) => (a.order_line_number ?? 1) - (b.order_line_number ?? 1));
    return { ...lines[0], lines };
  });
}

export function buildSaleRows(header, lines, groupId, now = new Date().toISOString()) {
  if (!header.date?.isValid() || !header.customer_id) throw new Error('Choose a valid date and a customer.');
  if (header.has_delivery && !header.delivery_company) throw new Error('Choose a delivery company.');
  if (!lines.length || (lines.length > 1 && !groupId)) throw new Error('An order needs at least one product.');
  if (header.has_delivery && [header.delivery_cost, customerDelivery(header)].some(
    value => !Number.isFinite(Number(value)) || Number(value) < 0
  )) throw new Error('Delivery amounts must be valid and non-negative.');
  return lines.map((line, index) => {
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unit_price);
    const discount = Number(line.discount_value || 0);
    const discountType = line.discount_type || null;
    if (!line.product_id || !Number.isSafeInteger(quantity) || quantity < 1 ||
        line.unit_price === '' || line.unit_price == null || !Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error(`Product ${index + 1}: select a product and enter a valid quantity and price.`);
    }
    if (![null, 'fixed', 'percentage'].includes(discountType) ||
        !Number.isFinite(discount) || discount < 0 ||
        (discountType === 'percentage' && discount > 100) ||
        (discountType === 'fixed' && discount > quantity * unitPrice + 1e-9)) {
      throw new Error(`Product ${index + 1}: the discount cannot exceed the product subtotal.`);
    }
    const delivery = index === 0 && header.has_delivery;
    return {
      date: header.date.format('YYYY-MM-DD'),
      customer_id: header.customer_id,
      product_id: line.product_id,
      quantity,
      unit_price: cents(unitPrice),
      discount_type: discountType,
      discount_value: discountType ? cents(discount) : 0,
      has_delivery: Boolean(delivery),
      delivery_charge: delivery ? cents(customerDelivery(header)) : 0,
      delivery_cost: delivery ? cents(Number(header.delivery_cost || 0)) : 0,
      is_promotional: Boolean(delivery && header.is_promotional),
      delivery_status: delivery ? (header.delivery_status || 'pending') : null,
      delivery_notes: delivery ? (header.delivery_notes || null) : null,
      delivery_company: delivery ? header.delivery_company : null,
      delivery_updated_at: delivery ? (header.delivery_updated_at || now) : null,
      payment_status: header.payment_status || 'paid',
      ...(lines.length > 1 ? { order_group_id: groupId, order_line_number: index + 1 } : {}),
    };
  });
}
