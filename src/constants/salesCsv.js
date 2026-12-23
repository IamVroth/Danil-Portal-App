import Papa from 'papaparse';
import dayjs from 'dayjs';

const columns = {
  orderId: 'Order ID', date: 'Date (YYYY-MM-DD)', customerName: 'Customer Name',
  phone: 'Phone Number', location: 'Location', productName: 'Product Name',
  quantity: 'Quantity', unitPrice: 'Unit Price', discountType: 'Discount Type (percentage/fixed)',
  discountValue: 'Discount Value', hasDelivery: 'Has Delivery (true/false)',
  deliveryCompany: 'Delivery Company', deliveryCharge: 'Delivery Charge',
  deliveryCost: 'Delivery Cost', deliveryStatus: 'Delivery Status',
  paymentMethod: 'Payment Method', paymentStatus: 'Payment Status',
  isPromotional: 'Is Promotional (true/false)', notes: 'Notes',
};

export const template = '\uFEFF' + Papa.unparse([Object.values(columns)]) + '\r\n';
const normalize = name => name.trim().toLowerCase().replace(/\s*\(.*\)$/, '');
const fields = new Map(Object.entries(columns).map(([key,name]) => [normalize(name),key]));
const number = value => /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value));
const cents = n => Math.round((n + Number.EPSILON)*100)/100;

export function totals(row) {
  const gross = row.quantity * row.unitPrice;
  const discount = cents(row.discountType === 'percentage' ? gross * row.discountValue / 100 : Number(row.discountValue));
  return {discount, total:cents(gross - discount + Number(row.deliveryCharge))};
}

export function readSalesCsv(text) {
  const { data, errors: syntax } = Papa.parse(text, {delimiter:',', skipEmptyLines:'greedy'});
  const errors = syntax.map(e=>({lineNumber:e.row+1, errors:[e.message]}));
  const rows = [];
  const header = data.shift() || [];
  const keys = header.map(name=>fields.get(normalize(name)));
  const problem = message => errors.push({lineNumber:1,errors:[message]});
  if (!data.length) problem('Add at least one sales row.');
  header.forEach((name,i)=>{
    if (!keys[i]) problem('Unrecognized column: '+(name || i+1));
    else if (keys.indexOf(keys[i]) !== i) problem('Repeated column: '+name);
  });
  const modern = ['orderId','phone','location','paymentMethod','paymentStatus'].some(k=>keys.includes(k));
  for (const k of ['date','customerName','productName','quantity','unitPrice',...(modern?['orderId']:[])]) {
    if (!keys.includes(k)) problem('Missing column: '+columns[k]);
  }
  if (errors.length) return {rows,errors};

  const groups = new Map();
  data.forEach((values,i)=>{
    const lineNumber = i+2;
    const issues = [];
    if (values.length !== keys.length) issues.push('Wrong column count. Quote text containing commas.');
    const row = {lineNumber};
    for (const k of Object.keys(columns)) row[k] = (values[keys.indexOf(k)] || '').trim();
    row.orderId = row.orderId.toUpperCase();
    const previous = modern && groups.get(row.orderId);
    if (previous) {
      row.date = row.date || previous.date || "";
      row.customerName = row.customerName || previous.customerName || "";
    }
    if (modern && !/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(row.orderId)) issues.push('Order ID required (letters, digits, dots, hyphens or underscores).');
    if (!/^\d{4}-\d\d-\d\d$/.test(row.date) || dayjs(row.date).format('YYYY-MM-DD') !== row.date) issues.push('Use a valid YYYY-MM-DD date.');
    if (!row.customerName || !row.productName) issues.push('Customer and product names required.');
    if (!number(row.quantity) || !Number.isSafeInteger(Number(row.quantity)) || Number(row.quantity)<=0) issues.push('Invalid quantity.');
    if (!number(row.unitPrice)) issues.push('Invalid unit price.');
    for (const k of ['discountValue','deliveryCharge','deliveryCost']) {
      if (row[k] && !number(row[k])) issues.push('Invalid '+columns[k]);
    }
    for (const k of ['hasDelivery','isPromotional']) {
      row[k] = row[k].toLowerCase() || 'false';
      if (!['true','false'].includes(row[k])) issues.push(columns[k]+' must be true or false.');
    }
    row.discountType = row.discountType.toLowerCase();
    if (!['','percentage','fixed'].includes(row.discountType) || (row.discountType && !row.discountValue) ||
      (!row.discountType && Number(row.discountValue))) issues.push('Supply both discount type and value.');
    if (Number(row.discountValue) > (row.discountType==='percentage'?100:row.quantity*row.unitPrice)) issues.push('Discount exceeds subtotal.');
    for (const k of ['deliveryStatus','paymentStatus']) row[k] = row[k].toLowerCase().replace(/[ -]+/g,'_');
    if (!['','paid','unpaid','partially_paid'].includes(row.paymentStatus)) issues.push('Payment status must be paid, unpaid or partially paid.');
    if (!['','pending','in_transit','delivered','failed','returned'].includes(row.deliveryStatus)) issues.push('Invalid delivery status.');
    if (row.hasDelivery==='false' && (Number(row.deliveryCharge)||Number(row.deliveryCost)||row.deliveryCompany || (row.deliveryStatus && row.deliveryStatus!=='pending'))) issues.push('Set Has Delivery to true or remove delivery details.');
    if (row.phone) {
      if (!/^[+()\d .-]+$/.test(row.phone)) issues.push('Invalid phone number.');
      row.phone = row.phone.replace(/\D/g,'').replace(/^855(?=\d{8,9}$)/,'0');
      if (!/^0\d{8,9}$/.test(row.phone)) issues.push('Use a Cambodian phone number beginning with 0 or +855.');
    }
    if (modern) {
      const group = groups.get(row.orderId) || {};
      for (const k of ['date','customerName','phone','location','paymentMethod','paymentStatus']) {
        if (row[k] && group[k] && row[k].toLowerCase()!==group[k].toLowerCase()) issues.push('Conflicting '+columns[k]+' for this order.');
        if (row[k]) group[k]=row[k];
      }
      if (Number(row.deliveryCharge)||Number(row.deliveryCost)) {
        if (group.fees) issues.push('Enter delivery amounts on only one line per order.');
        group.fees=true;
      }
      groups.set(row.orderId,group);
    }
    if (issues.length) errors.push({lineNumber,errors:issues});
    rows.push(row);
  });
  for (const row of rows) {
    const group = groups.get(row.orderId);
    if (group) for (const k of ['phone','location','paymentMethod','paymentStatus']) row[k]=group[k] || '';
  }
  return {rows,errors};
}

