// Missing keys always mean independent orders, even for the same customer.
export function splitOrders(rows, key) {
  const groups = new Map();
  rows.forEach((row) => {
    const id = key(row) || Symbol();
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  });
  return [...groups.values()];
}

export const draftKey = row => row.orderId || row.offerLine?.groupId || row.id;

const noDelivery = {
  has_delivery: false, delivery_company: null, delivery_status: null,
  delivery_cost: 0, delivery_charge: 0, is_promotional: false,
};

// Keep notes, payment fields and product discounts on the original lines.
// Historical files may place the delivery on a later product.
export function saleBatch(groups, uuid = () => window.crypto.randomUUID()) {
  return groups.flatMap(lines => {
    if (lines.length === 1) return lines;
    const first = lines[0];
    const delivery = lines.filter(line => line.has_delivery);
    const header = delivery.find(line => line.delivery_charge || line.delivery_cost)
      || delivery[0] || noDelivery;
    if (lines.some(line => line.customer_id !== first.customer_id || line.date !== first.date))
      throw new Error('All products in an order need the same customer and date.');
    if (delivery.filter(line => line.delivery_charge || line.delivery_cost).length > 1)
      throw new Error('Enter delivery amounts once per order.');
    const shared = {};
    for (const field of ['delivery_company', 'delivery_status', 'payment_status', 'payment_method']) {
      const values = new Set(lines.map(line => line[field]).filter(Boolean));
      if (values.size > 1) throw new Error('Conflicting ' + field.replace('_', ' ') + ' in one order.');
      if (values.size) shared[field] = [...values][0];
    }
    const id = uuid();
    return lines.map((line, index) => ({
      ...line,
      ...(index ? noDelivery : {
        has_delivery: header.has_delivery, delivery_charge: header.delivery_charge,
        delivery_cost: header.delivery_cost, is_promotional: header.is_promotional,
        delivery_company: header.delivery_company, delivery_status: header.delivery_status, ...shared,
      }),
      order_group_id: id, order_line_number: index + 1,
    }));
  });
}

export function removeProduct(rows, index) {
  const removed = rows[index];
  const remaining = rows.filter((_, i) => i !== index);
  const next = remaining[index];
  if (next && draftKey(next) === draftKey(removed) && removed.has_delivery) {
    const { has_delivery, delivery_company, delivery_cost, delivery_charge, delivery_status, is_promotional } = removed;
    remaining[index] = { ...next, has_delivery, delivery_company, delivery_cost,
      delivery_charge, delivery_status, is_promotional };
  }
  return remaining;
}
