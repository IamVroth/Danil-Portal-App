import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DailySales from './DailySales';
import supabase from '../supabaseClient';

jest.mock('../supabaseClient', () => ({ __esModule: true, default: { from: jest.fn() } }));

const uuid = '6201468c-3d4d-49a1-84c6-82d3e4f40a42';
const customer = { id: 'cust', name: 'Test buyer', location: 'Phnom Penh' };
const items = [
  { id: 'danil', name: 'Danil', unit_price: 6 },
  { id: 'skinno', name: 'Skinno', unit_price: 3 },
];
const carrier = { id: 'vet', name: 'VET' };

let rows;
let insert;
beforeEach(() => {
  Object.defineProperty(window, 'crypto', { value: { randomUUID: jest.fn(() => uuid) }, configurable: true });
  rows = [];
  insert = jest.fn(async (payload) => {
    rows = payload.map((line, index) => ({
      ...line, id: index + 1, customers: customer,
      products: items.find(item => item.id === line.product_id),
    }));
    return { error: null };
  });
  supabase.from.mockImplementation(table => {
    const query = {
      then: resolve => Promise.resolve({ data: {
        sales: rows, customers: [customer], products: items, delivery_companies: [carrier],
      }[table] || [], error: null }).then(resolve),
      insert,
    };
    ['select', 'gte', 'lte', 'eq', 'order', 'not', 'is', 'limit', 'or', 'range'].forEach(
      method => { query[method] = jest.fn(() => query); }
    );
    return query;
  });
});

function choose(dialog, label, option) {
  fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

async function openSale() {
  render(<DailySales />);
  await screen.findByText('No sales match these filters');
  fireEvent.click(screen.getByRole('button', { name: 'New sale' }));
  const dialog = screen.getByRole('dialog', { name: 'New Sale' });
  const input = within(dialog).getByRole('combobox', { name: /customer/i });
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: /Test buyer/ }));
  choose(dialog, 'Product 1', 'Danil');
  fireEvent.change(within(dialog).getByLabelText('Quantity 1'), { target: { value: 1 } });
  return dialog;
}

it('saves both products in one request and shows one sale for $10.50', async () => {
  const dialog = await openSale();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add product' }));
  choose(dialog, 'Product 2', 'Skinno');
  fireEvent.change(within(dialog).getByLabelText('Quantity 2'), { target: { value: 1 } });
  // Legacy MUI selects have visual labels without a labelId. Use the displayed value for them.
  fireEvent.mouseDown(within(dialog).getByText('No Delivery'));
  fireEvent.click(screen.getByRole('option', { name: 'With Delivery' }));
  const carrierControl = within(dialog).getByText('Delivery Company', { selector: 'label' }).parentElement;
  fireEvent.mouseDown(within(carrierControl).getByRole('combobox'));
  fireEvent.click(screen.getByRole('option', { name: 'VET' }));
  fireEvent.change(within(dialog).getByLabelText('Delivery Cost (Business)'), { target: { value: 1.25 } });
  fireEvent.change(within(dialog).getByLabelText('Delivery Charge (Customer)'), { target: { value: 1.50 } });
  expect(within(dialog).getByText('$10.50')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await screen.findByRole('button', { name: 'Danil + Skinno' });
  expect(insert).toHaveBeenCalledTimes(1);
  expect(insert.mock.calls[0][0]).toMatchObject([
    { product_id: 'danil', order_group_id: uuid, order_line_number: 1, delivery_charge: 1.5, delivery_cost: 1.25 },
    { product_id: 'skinno', order_group_id: uuid, order_line_number: 2, delivery_charge: 0, delivery_cost: 0 },
  ]);
  expect(screen.getAllByText('Test buyer')).toHaveLength(1);
  expect(screen.getByText('$10.50')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Danil + Skinno' }));
  expect(screen.getByText('Sale Summary')).toBeInTheDocument();
  expect(screen.getByText('Skinno')).toBeInTheDocument();
});

it('does not save any product when a second line is incomplete, then still saves a single product', async () => {
  const dialog = await openSale();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add product' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await screen.findByText(/Product 2: select a product/);
  expect(insert).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove product 2' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
  expect(insert.mock.calls[0][0][0]).not.toHaveProperty('order_group_id');
  expect(await screen.findByRole('button', { name: 'Danil' })).toBeInTheDocument();
});
