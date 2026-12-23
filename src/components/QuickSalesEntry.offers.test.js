import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import QuickSalesEntry from './QuickSalesEntry';
import supabase from '../supabaseClient';

jest.mock('../supabaseClient', () => ({ __esModule: true, default: { from: jest.fn() } }));

const mockInsert = jest.fn();
beforeEach(() => {
  mockInsert.mockReset().mockReturnValue({ select: async () => ({ data: [{ id: 'saved' }] }) });
  supabase.from.mockImplementation(table => {
    if (table === 'sales') return { insert: mockInsert };
    if (table === 'customers') return {
      select: () => ({ order: () => ({ order: () => ({ range: async () => ({ data: [{ id: 'c1', name: 'Test Customer' }] }) }) }) }),
    };
    return {
      select: () => ({ eq: () => ({ order: async () => ({
        data: table === 'products'
          ? [{ id: 'p1', name: 'Danil Lotion', unit_price: 6 }, { id: 'p2', name: 'Skinno Cream', unit_price: 3 }]
          : [{ id: 'd1', name: 'Test Courier' }],
      }) }) }),
    };
  });
});

function selectOffer(code) {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Offer' }));
  fireEvent.click(screen.getByRole('option', { name: new RegExp('^' + code.replace('+', '\\+') + ' ') }));
}

test('Quick Entry saves the promo as six units with a six dollar discount', async () => {
  render(<QuickSalesEntry />);
  selectOffer('D5+1');
  expect(await screen.findByText(/D5\+1 \| Danil 5 paid \+ 1 free/)).toBeInTheDocument();
  const add = screen.getByRole('button', { name: 'Add offer' });
  await waitFor(() => expect(add).toBeEnabled());
  // The clipboard and sales table both use the same offer.
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  fireEvent.click(screen.getByRole('button', { name: 'Copy confirmation' }));
  expect(writeText).toHaveBeenCalledWith('D5+1 | Danil 5 paid + 1 free | Products $30.00 | Delivery $0.00 | Total $30.00');
  await screen.findByText('Order confirmation copied.');
  fireEvent.click(add);
  const table = screen.getByRole('table', { name: 'Sales entries' });
  expect(within(table).getByRole('spinbutton', { name: 'Qty' })).toHaveValue(6);
  expect(within(table).getByRole('spinbutton', { name: 'Discount value' })).toHaveValue(6);
  expect(within(table).getByText('$30.00')).toBeInTheDocument();
  const customer = within(table).getByRole('combobox', { name: 'Search customer' });
  fireEvent.change(customer, { target: { value: 'Test Customer' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Test Customer' }));
  const company = within(table).getByPlaceholderText('Company');
  fireEvent.change(company, { target: { value: 'Test Courier' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Test Courier' }));
  fireEvent.click(screen.getByRole('button', { name: /^Save All/ }));
  expect(mockInsert).toHaveBeenCalledWith([expect.objectContaining({
    quantity: 6, unit_price: 6, discount_type: 'fixed', discount_value: 6,
    delivery_charge: 0, customer_id: 'c1', delivery_company: 'd1',
    notes: expect.stringContaining('5 paid / 1 free / 6 shipped'),
  })]);
  await screen.findByText('Successfully saved 1 sale(s)!');
});

test('variable delivery must be set and a combo adds two lines without charging it twice', async () => {
  render(<QuickSalesEntry />);
  selectOffer('D1S1');
  expect(screen.getByRole('button', { name: 'Add offer' })).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Customer delivery charge' }), { target: { value: '2' } });
  await screen.findByText(/Products \$9.00 \| Delivery \$2.00 \| Total \$11.00/);
  const add = screen.getByRole('button', { name: 'Add offer' });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  const table = screen.getByRole('table', { name: 'Sales entries' });
  expect(within(table).getAllByRole('spinbutton', { name: 'Qty' })).toHaveLength(2);
  expect(within(table).getAllByRole('spinbutton', { name: 'Charge' })).toHaveLength(1);
  expect(within(table).getByRole('spinbutton', { name: 'Charge' })).toHaveValue(2);
  expect(screen.getByText('2 rows · $11.00')).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: 'Make custom' }));
  expect(within(table).getAllByRole('spinbutton', { name: 'Qty' }).every(input => !input.disabled)).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /^Add Row/ }));
  expect(within(table).getAllByRole('spinbutton', { name: 'Qty' })).toHaveLength(3);
  expect(mockInsert).not.toHaveBeenCalled();
});

test('historical CSV previews first, creates a missing customer only after confirmation, and blocks replay', async () => {
  const customerRows = [];
  const savedRows = [];
  const createCustomers = jest.fn(input => ({
    select: async () => ({ data: input.map(profile => {
      const record = { ...profile, id: 'historic-customer' };
      customerRows.push(record);
      return record;
    }) }),
  }));
  const currentMock = supabase.from.getMockImplementation();
  supabase.from.mockImplementation(table => {
    if (table === 'customers') return {
      select: () => ({ order: () => ({ order: () => ({ range: async () => ({ data: customerRows }) }) }) }),
      insert: createCustomers,
    };
    if (table === 'sales') return {
      select: () => ({ in: () => ({ order: () => ({ range: async () => ({ data: savedRows }) }) }) }),
      insert: mockInsert.mockImplementation(input => ({
        select: async () => {
          savedRows.push(...input);
          return { data: [{ id: 'historical-sale' }] };
        },
      })),
    };
    return currentMock(table);
  });
  const { container } = render(<QuickSalesEntry />);
  const input = container.querySelector('input[type=file]');
  const upload = () => {
    const lines = ['Date (YYYY-MM-DD),Customer Name,Product Name,Quantity,Unit Price,Discount Type (percentage/fixed),Discount Value,Has Delivery (true/false),Delivery Company,Delivery Charge,Delivery Cost,Delivery Status,Is Promotional (true/false),Notes', [
      '2025-11-20', 'Unknown Customer - 2025-11-20 - 001', 'Danil Lotion', 6, 6, 'fixed', 6,
      'true', '', 0, '', '', 'false', 'DAN-20251120-001 | Phone: UNKNOWN | Location: UNKNOWN',
    ].join(',')];
    fireEvent.change(input, { target: { files: [new File([lines.join('\n')], 'historical.csv', { type: 'text/csv' })] } });
  };
  upload();
  const preview = await screen.findByRole('dialog');
  await waitFor(() => expect(preview).toHaveTextContent('Create 1 new customer'));
  const permission = within(preview).getByRole('checkbox', { name: 'Allow creating missing customers' });
  const commit = screen.getByRole('button', { name: 'Import 1 Row(s)' });
  expect(commit).toBeDisabled();
  expect(createCustomers).not.toHaveBeenCalled();
  expect(mockInsert).not.toHaveBeenCalled();
  fireEvent.click(permission);
  fireEvent.click(commit);
  await screen.findByText('Successfully imported 1 sales line(s).');
  expect(createCustomers).toHaveBeenCalledWith([expect.objectContaining({ phone: 'N/A-251120-001' })]);
  expect(mockInsert).toHaveBeenCalledWith([expect.objectContaining({
    customer_id: 'historic-customer', product_id: 'p1', quantity: 6, unit_price: 6, discount_value: 6,
  })]);
  await waitFor(() => expect(input).toBeEnabled());
  upload();
  await screen.findByText(/Order DAN-20251120-001 is already in the Portal/);
  expect(screen.getByRole('button', { name: 'Import 1 Row(s)' })).toBeDisabled();
  expect(mockInsert).toHaveBeenCalledTimes(1);
});

test('new CSV verifies the order again before writing and stops a concurrent replay', async () => {
  const current = supabase.from.getMockImplementation();
  const saved = [];
  supabase.from.mockImplementation(table => table !== 'sales' ? current(table) : {
    select: () => ({ or: () => ({ order: () => ({ range: async () => ({data:saved}) }) }) }),
    insert: mockInsert,
  });
  const { container } = render(<QuickSalesEntry />);
  const file = new File([
    'Order ID,Date,Product Name,Customer Name,Quantity,Unit Price,Payment Status,Notes\n',
    'A-1,2026-12-15,Danil Lotion,Test Customer,2,6,unpaid,"text, with comma"',
  ],'sales.csv',{type:'text/csv'});
  fireEvent.change(container.querySelector('input[type=file]'),{target:{files:[file]}});
  await screen.findByText(/Customer total \$12.00/);
  expect(mockInsert).not.toHaveBeenCalled();
  saved.push({notes:'Order ID: A-1 | previous'});
  fireEvent.click(screen.getByRole('button',{name:'Import 1 Row(s)'}));
  await screen.findByText(/Order A-1 already exists/);
  expect(mockInsert).not.toHaveBeenCalled();
});


test('add product saves two items with one shared customer and one delivery', async () => {
  const original = window.crypto.randomUUID;
  window.crypto.randomUUID = () => '11111111-1111-4111-8111-111111111111';
  try {
    render(<QuickSalesEntry />);
    const table = within(screen.getByRole('table', {name:'Sales entries'}));
    fireEvent.click(table.getByRole('button', {name:'Add product'}));
    const pick = async (input, value) => {
      fireEvent.change(input, {target:{value}});
      fireEvent.click(await screen.findByRole('option', {name:new RegExp(value)}));
    };
    await pick(table.getByPlaceholderText('Search customer'), 'Test Customer');
    const products = table.getAllByPlaceholderText('Search product');
    await pick(products[0], 'Danil Lotion');
    await pick(products[1], 'Skinno Cream');
    table.getAllByRole('spinbutton',{name:'Qty'}).forEach((input,i) =>
      fireEvent.change(input, {target:{value:i ? '1' : '2'}}));
    fireEvent.click(table.getByRole('checkbox',{name:'Delivery'}));
    await pick(table.getByPlaceholderText('Company'), 'Test Courier');
    fireEvent.change(table.getByPlaceholderText('Cost'), {target:{value:'1.25'}});
    fireEvent.click(screen.getByRole('button',{name:/^Save All/}));
    expect(mockInsert).toHaveBeenCalledTimes(1);
    const lines = mockInsert.mock.calls[0][0];
    expect(lines).toMatchObject([
      {order_line_number:1, customer_id:'c1', delivery_cost:1.25, product_id:'p1', quantity:2},
      {order_line_number:2, customer_id:'c1', delivery_cost:0, product_id:'p2', quantity:1},
    ]);
    expect(lines[0].order_group_id).toBe(lines[1].order_group_id);
    await screen.findByText('Successfully saved 1 sale(s)!');
  } finally {
    window.crypto.randomUUID = original;
  }
}, 30000);

test('CSV preview and insert keep repeated IDs together with delivery once', async () => {
  const original = window.crypto.randomUUID;
  window.crypto.randomUUID = () => '22222222-2222-4222-8222-222222222222';
  try {
    const current = supabase.from.getMockImplementation();
    supabase.from.mockImplementation(table => table !== 'sales' ? current(table) : {
      select: () => ({ or: () => ({ order: () => ({ range: async () => ({data:[]}) }) }) }),
      insert: mockInsert,
    });
    const {container} = render(<QuickSalesEntry />);
    const file = new File([
      'Order ID,Date,Customer Name,Product Name,Quantity,Unit Price,Has Delivery,Delivery Company,Delivery Charge,Delivery Cost\n',
      'M1,2026-12-01,Test Customer,Danil Lotion,2,6,true,Test Courier,0,1.25\n',
      'M1,,,Skinno Cream,1,3,,,,',
    ],'orders.csv',{type:'text/csv'});
    fireEvent.change(container.querySelector('input[type=file]'),{target:{files:[file]}});
    await screen.findByText('Order $15.00');
    const button = screen.getByRole('button',{name:'Import 2 Row(s)'});
    await waitFor(() => expect(button).toBeEnabled());
    expect(mockInsert).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(mockInsert).toHaveBeenCalledTimes(1));
    const lines = mockInsert.mock.calls[0][0];
    expect(lines.map(line => line.order_line_number)).toEqual([1,2]);
    expect(lines[0].order_group_id).toBe(lines[1].order_group_id);
    expect(lines.map(line => line.delivery_cost)).toEqual([1.25,0]);
  } finally {
    window.crypto.randomUUID = original;
  }
}, 30000);
