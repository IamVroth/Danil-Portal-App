import { saleBatch, splitOrders, removeProduct } from './batchOrders';
import { readSalesCsv } from './salesCsv';
import { planCsvImport } from './historicalImport';
import { groupSales, orderTotal } from './orderSales';

const csv = [
  'Order ID,Date,Customer Name,Product Name,Quantity,Unit Price,Has Delivery,Delivery Company,Delivery Charge,Delivery Cost',
  'A,2026-12-01,Test,Danil,2,6,true,VET,0,1.25',
  'B,2026-12-01,Test,Danil,1,6,true,VET,2,1.25',
  'A,,,Skinno 10g,1,3,,,,',
].join('\n');

test('nonadjacent lines group by order ID, never by customer', () => {
  const {rows,errors} = readSalesCsv(csv);
  expect(errors).toEqual([]);
  const plan = planCsvImport(rows,[{name:'Test',id:4}],
    [{name:'Danil',unit_price:6,id:1},{name:'Skinno 10g',unit_price:3,id:2}],
    [{name:'VET',id:7}]);
  expect(plan.errors).toEqual([]);
  const groups = splitOrders(plan.items, item => item.ref);
  const batch = saleBatch(groups.map(group => group.map(item => item.sale)), () => 'one');
  expect(batch.map(item => item.order_line_number)).toEqual([1,2,undefined]);
  expect(batch.map(item => item.delivery_cost)).toEqual([1.25,0,1.25]);
  expect(groupSales(batch).map(orderTotal)).toEqual([15,8]);
  expect(readSalesCsv(csv.replace('A,,,','A,,Other,')).errors).toHaveLength(1);
});

test('removing the first item preserves the shared delivery and discounts stay per item', () => {
  const first = {id:'A',has_delivery:true,delivery_cost:1.25,delivery_charge:2};
  const second = {orderId:'A',discount_value:1};
  expect(removeProduct([first,second],0)[0]).toMatchObject({...second,delivery_charge:2,delivery_cost:1.25});
  expect(() => saleBatch([[first,first]])).toThrow(/once/);
  expect(splitOrders([{},{}], item => item.ref)).toHaveLength(2);
});
