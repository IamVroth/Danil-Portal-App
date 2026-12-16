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
