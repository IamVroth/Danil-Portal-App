import { resolveCsvProduct } from './danilOffers';

const key = value => String(value || '').trim().toLowerCase();
const refPattern = /^(DAN-(\d{8})-\d{3,})\s*(?:\||$)/;
export const orderRef = notes => notes?.match(refPattern)?.[1] || notes?.match(/^Order ID: ([A-Z0-9._-]+)(?: \||$)/)?.[1] || null;
const normalizePhone = value => {
  const digits = String(value || '').replace(/[^\d]/g, '').replace(/^855(?=\d{8,9}$)/, '0');
  return /^0\d{8,9}$/.test(digits) ? digits : '';
};
const noteValue = (notes, field) => notes.match(new RegExp('(?:^|\\|)\\s*' + field + ':\\s*([^|]*)', 'i'))?.[1]?.trim();

export function planCsvImport(rows, customers, products, couriers, previousRefs = []) {
  const mode = rows[0]?.orderId ? 'orders' : rows.some(row => /^DAN-/i.test(row.notes || '')) ? 'historical' : 'standard';
  const saved = new Set(previousRefs);
  const errors = [];
  const items = [];
  const newCustomers = new Map();
  const orderCustomers = new Map();
  const orderProducts = new Set();
  const incomingPhones = new Map();
  const customerKeyCounts = new Map();
  for (const customer of customers) {
    const k = key(customer.name);
    customerKeyCounts.set(k, (customerKeyCounts.get(k) || 0) + 1);
  }

  for (const row of rows) {
    const fail = (message) => errors.push({ lineNumber: row.lineNumber, errors: [message] });
    const ref = row.orderId || orderRef(row.notes);
    const product = resolveCsvProduct(products, row.productName, row.unitPrice);
    if (!product) { fail('Product is missing or ambiguous. Check the catalog name and unit price.'); continue; }
    const matchedCouriers = couriers.filter(c => key(c.name) === key(row.deliveryCompany));
    if (row.hasDelivery === 'true' && row.deliveryCompany && matchedCouriers.length !== 1) {
      fail('Delivery company is missing or ambiguous.'); continue;
    }
    let customerId = null;
    let newCustomerKey = null;
    let customerName = row.customerName;
    if (mode === 'orders') {
      if (saved.has(ref)) { fail('Order '+ref+' already exists.'); continue; }
      const itemKey = ref+':'+product.id;
      if (orderProducts.has(itemKey)) { fail('Duplicate product in order '+ref+'. Combine quantities.'); continue; }
      orderProducts.add(itemKey);
      const names = customers.filter(c => key(c.name) === key(row.customerName));
      const matches = row.phone ? customers.filter(c => normalizePhone(c.phone) === row.phone) : names;
      const exact = matches.filter(c => key(c.name) === key(row.customerName));
      if (exact.length === 1) {
        customerId = exact[0].id;
      } else if (matches.length) {
        fail('Customer name and phone do not identify one matching customer.'); continue;
      } else if (!row.phone) {
        fail('Phone number required for a new customer.'); continue;
      } else {
        newCustomerKey = row.phone;
        const pending = newCustomers.get(row.phone);
        if (pending && (key(pending.name) !== key(row.customerName) ||
          (pending.location && row.location && key(pending.location)!==key(row.location)))) {
          fail('Conflicting customer details for this phone.'); continue;
        }
        newCustomers.set(row.phone,{name:row.customerName,phone:row.phone,location:row.location || pending?.location || ''});
      }
    } else if (mode === 'standard') {
      const names = customers.filter(c => key(c.name) === key(row.customerName));
      if (names.length !== 1) { fail('Customer is missing or ambiguous.'); continue; }
      customerId = names[0].id;
    } else {
      if (!ref || ref.match(refPattern)?.[2] !== row.date.replace(/-/g, '')) {
        fail('Historical line needs a valid order ID matching the CSV date.'); continue;
      }
      if (saved.has(ref)) { fail('Order ' + ref + ' is already in the Portal.'); continue; }
      const itemKey = ref + ':' + product.id;
      if (orderProducts.has(itemKey)) { fail('The same product appears twice for order ' + ref + '.'); continue; }
      orderProducts.add(itemKey);
      const existingOrder = orderCustomers.get(ref);
      if (existingOrder && key(existingOrder.sourceName) !== key(row.customerName)) {
        fail('Lines for the same order have different customer names.'); continue;
      }
      if (existingOrder) {
        ({ customerId, newCustomerKey, customerName } = existingOrder);
      } else {
        const phone = normalizePhone(noteValue(row.notes, 'Phone'));
        const rawLocation = noteValue(row.notes, 'Location');
        const location = rawLocation && key(rawLocation) !== 'unknown' ? rawLocation : '';
        const placeholder = 'Historical customer ' + ref;
        const exact = customers.filter(c => key(c.name) === key(row.customerName));
        const aliases = customers.filter(c => key(c.name) === key(placeholder));
        const phoneMatches = phone ? customers.filter(c => normalizePhone(c.phone) === phone) : [];
        const namedPhoneMatches = phoneMatches.filter(c => key(c.name) === key(row.customerName));
        const confirmed = namedPhoneMatches.length === 1 ? namedPhoneMatches[0]
          : phoneMatches.length === 1 ? phoneMatches[0]
          : !phone && exact.length === 1 && /^Unknown Customer - /.test(row.customerName) ? exact[0]
          : aliases.length === 1 ? aliases[0] : null;
        if (confirmed) {
          customerId = confirmed.id;
          customerName = confirmed.name;
        } else if (phoneMatches.length > 1 || aliases.length > 1) {
          fail('More than one customer matches. No customer was chosen.'); continue;
        } else if (phone && incomingPhones.has(phone)) {
          newCustomerKey = incomingPhones.get(phone);
          customerName = newCustomers.get(newCustomerKey).name;
        } else {
          // Stable independent aliases are safe to reuse if customer creation succeeds
          // but a later sales insert fails. Missing phone is explicitly non-dialable.
          const suppliedAlias = 'Unknown Customer - ' + row.date + ' - ' + ref.split('-').pop();
          customerName = key(row.customerName) === key(suppliedAlias) ? suppliedAlias : placeholder;
          if (customerKeyCounts.has(key(customerName))) {
            fail('A customer with this historical placeholder already exists but could not be matched safely.'); continue;
          }
          newCustomerKey = key(customerName);
          const shortRef = ref.slice(6);
          newCustomers.set(newCustomerKey, { name: customerName, phone: phone || 'N/A-' + shortRef, location });
          if (phone) incomingPhones.set(phone, newCustomerKey);
        }
        orderCustomers.set(ref, { sourceName: row.customerName, customerId, newCustomerKey, customerName });
      }
    }
    const notes = mode === 'orders'
      ? ['Order ID: '+ref, row.paymentMethod && 'Payment method: '+row.paymentMethod,
          row.location && 'Location: '+row.location, row.notes].filter(Boolean).join(' | ')
      : mode === 'historical' && customerName !== row.customerName
      ? row.notes + ' | Source customer: ' + row.customerName : row.notes;
    items.push({
      row, customerName, newCustomerKey, ref,
      sale: {
        date: row.date,
        customer_id: customerId,
        product_id: product.id,
        quantity: Number(row.quantity),
        unit_price: Number(row.unitPrice),
        discount_type: row.discountType || null,
        discount_value: Number(row.discountValue || 0),
        has_delivery: row.hasDelivery === 'true',
        delivery_company: row.hasDelivery === 'true' ? matchedCouriers[0]?.id || null : null,
        delivery_charge: Number(row.deliveryCharge || 0),
        delivery_cost: Number(row.deliveryCost || 0),
        delivery_status: row.hasDelivery === 'true' ? row.deliveryStatus || 'pending' : null,
        ...(row.paymentStatus ? {payment_status:row.paymentStatus} : {}),
        is_promotional: row.isPromotional === 'true',
        notes: notes || null,
      },
    });
  }
  return { mode, items, newCustomers, errors };
}
