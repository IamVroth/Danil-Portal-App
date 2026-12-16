import Papa from 'papaparse';
import { template, readSalesCsv, totals } from './salesCsv';
import { planCsvImport, orderRef } from './historicalImport';

const headers = Papa.parse(template.trim()).data[0];
const values = ['A-1','2026-12-15','Test, Customer','+855 10 123 456','Phnom Penh','Danil','2','6','percentage','10','TRUE','','2','1','delivered','ABA','Partially paid','FALSE','One, "two"\nthree'];
const parse = v => readSalesCsv(Papa.unparse([headers,v]));
const products = [{id:'p',name:'Danil',unit_price:6}];

test('19 fields, Unicode, quoted notes, reordered columns and amounts',()=>{
  expect(headers).toHaveLength(19);
  const {rows,errors} = readSalesCsv(Papa.unparse([[...headers].reverse(),[...values].reverse()]));
  expect(errors).toEqual([]);
  expect(rows[0].notes).toBe(values[18]);
  expect(totals(rows[0])).toEqual({discount:1.2,total:12.8});
  const plan = planCsvImport(rows,[],products,[]);
  expect(plan.newCustomers.get('010123456')).toMatchObject({name:values[2],location:'Phnom Penh'});
  expect(plan.items[0].sale.payment_status).toBe('partially_paid');
  expect(plan.items[0].sale.notes).toContain('Payment method: ABA');
  expect(orderRef(plan.items[0].sale.notes)).toBe('A-1');
  expect(planCsvImport(rows,[],products,[],['A-1']).errors).toHaveLength(1);
  expect(planCsvImport([...rows,...rows],[],products,[]).errors).toHaveLength(1);
});

test('matches by phone when two customers share a name',()=>{
  const {rows}=parse(values);
  const plan=planCsvImport(rows,[{name:values[2],id:1,phone:'010234567'},{name:values[2],id:2,phone:'010123456'}],products,[]);
  expect(plan.items[0].sale.customer_id).toBe(2);
  expect(plan.newCustomers.size).toBe(0);
});

test.each([[0,''],[1,'2026-02-30'],[3,'123'],[9,'120'],[10,'no'],[16,'maybe']])('rejects invalid field %i',(i,value)=>{
  const v=[...values];
  v[i]=value;
  expect(parse(v).errors.length).toBeGreaterThan(0);
});

test('legacy files and multi-product orders',()=>{
  const legacy = a=>a.filter((_,i)=>![0,3,4,15,16].includes(i));
  expect(readSalesCsv(Papa.unparse([legacy(headers),legacy(values)])).errors).toEqual([]);
  const extra=[...values];
  extra[5]='Other';
  const input=()=>readSalesCsv(Papa.unparse([headers,values,extra]));
  expect(input().errors).toHaveLength(1);
  extra[12]=extra[13]=extra[3]='';
  expect(input().errors).toEqual([]);
  expect(input().rows[1].phone).toBe('010123456');
});
