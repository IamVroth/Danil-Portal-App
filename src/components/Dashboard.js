import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, IconButton, LinearProgress, MenuItem, Paper, Stack,
  TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useTheme } from '@mui/material';
import { Refresh, Add, TrendingUp, PaymentsOutlined, ReceiptLongOutlined, AccountBalanceWalletOutlined } from '@mui/icons-material';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { supabase } from '../config/supabase';
import { lineNet as amount, orderKey, primarySaleLine } from '../constants/orderSales';

const iso = date => date.format('YYYY-MM-DD');
const currency = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
const money = value => currency.format(value);
const compact = new Intl.NumberFormat('en-US', {notation:'compact', maximumFractionDigits:1});
const periods = ['Today','Yesterday','Last week','This month','Last month','Last 30 days','Last 3 months','Last 5 years','Custom'];

function dates(period) {
  const now = dayjs();
  const last = now.subtract(1,'month');
  const week = now.subtract(1,'week');
  const [start,end = now] = {
    Today:[now],
    Yesterday:[now.subtract(1,'day'),now.subtract(1,'day')],
    'Last week':[week.startOf('week'),week.endOf('week')],
    'This month':[now.startOf('month')],
    'Last month':[last.startOf('month'),last.endOf('month')],
    'Last 30 days':[now.subtract(29,'day')],
    'Last 3 months':[now.subtract(3,'month')],
    'Last 5 years':[now.subtract(5,'year')],
  }[period];
  return {start:iso(start),end:iso(end)};
}

async function rows(table, fields, range, signal) {
  const result = [];
  const size = 1000;
  while (true) {
    let query = supabase.from(table).select(fields);
    if (range) query = query.gte('date',range.start).lte('date',range.end).order('date');
    const {data,error} = await query.order('id').range(result.length,result.length+size-1).abortSignal(signal);
    if (error) throw error;
    result.push(...data);
    if (data.length < size) return result;
  }
}

async function report(range, signal) {
  const start = dayjs(range.start);
  const days = dayjs(range.end).diff(start,'day') + 1;
  const previous = {start:iso(start.subtract(days,'day')), end:iso(start.subtract(1,'day'))};
  const fields = 'quantity,unit_price,discount_type,discount_value';
  const [sales, prior, expenses, purchases, customers] = await Promise.all([
    rows('sales',fields + ',id,order_group_id,order_line_number,date,customer_id,customers(name),product_id,products(name),has_delivery,delivery_cost,delivery_companies(name)',range,signal),
    rows('sales',fields,previous,signal),
    rows('expenses','amount',range,signal),
    rows('purchases','total_amount',range,signal),
    rows('customers','created_at',null,signal),
  ]);
  const buyers = new Map();
  const carriers = new Map();
  const products = new Map();
  const daily = new Map();
  let income = 0;
  let delivery = 0;
  for (const sale of sales) {
    const value = amount(sale);
    income += value;
    daily.set(sale.date,(daily.get(sale.date) || 0) + value);
    const product = products.get(sale.product_id) || {name:sale.products?.name || 'Unknown product', total:0, count:0};
    product.total += value;
    product.count += Number(sale.quantity);
    products.set(sale.product_id, product);
    if (sale.customer_id) {
      const buyer = buyers.get(sale.customer_id) || {name:sale.customers?.name || 'Unknown customer', total:0, count:0};
      buyer.total += value;
      if (primarySaleLine(sale)) buyer.count++;
      buyers.set(sale.customer_id,buyer);
    }
    if (primarySaleLine(sale) && sale.has_delivery) {
      const name = sale.delivery_companies?.name || 'Unassigned';
      const carrier = carriers.get(name) || {name,total:0,count:0};
      carrier.total += Number(sale.delivery_cost || 0);
      delivery += Number(sale.delivery_cost || 0);
      carrier.count++;
      carriers.set(name,carrier);
    }
  }
  const series = [];
  const months = new Map();
  for (let i=0; i<days; i++) {
    const date = start.add(i,'day');
    const value = daily.get(iso(date)) || 0;
    series.push({date:iso(date),value});
    const month = iso(date.startOf('month'));
    months.set(month,(months.get(month) || 0)+value);
  }
  const costs = [
    ['Purchases',purchases.reduce((n,p)=>n+Number(p.total_amount),0)],
    ['Expenses',expenses.reduce((n,e)=>n+Number(e.amount),0)],
    ['Delivery',delivery],
  ];
  const before = prior.reduce((n,s)=>n+amount(s),0);
  const ranked = map => [...map.values()].sort((a,b)=>b.total-a.total);
  return {
    income, costs, spent:costs.reduce((n,[,value])=>n+value,0), orders:new Set(sales.map(orderKey)).size,
    change:before ? (income-before)/before*100 : null,
    daily:series, monthly:Array.from(months,([date,value])=>({date,value})),
    buyers:ranked(buyers), carriers:ranked(carriers), products:ranked(products), customers:customers.length,
    added:customers.filter(c=>c.created_at && iso(dayjs(c.created_at))>=range.start && iso(dayjs(c.created_at))<=range.end).length,
  };
}

function Ranking({title,items,unit,detail}) {
  return <Paper variant="outlined" sx={{p:2.5,minWidth:0}}>
    <Typography variant="h6" component="h2">{title}</Typography>
    <Typography variant="body2" color="text.secondary" sx={{my:1}}>{detail}</Typography>
    <Box sx={{maxHeight:260,overflow:'auto'}}>
      {!items.length && <Typography color="text.secondary">No records in this period</Typography>}
      {items.map(({name,count,total},i)=>
        <Stack key={i} direction="row" spacing={2} alignItems="center" justifyContent="space-between"
          sx={{py:1.25,borderTop:1,borderColor:'divider'}}>
          <Box sx={{minWidth:0,overflowWrap:'anywhere'}}>{name}
            <Typography variant="body2" color="text.secondary">{count} {count===1 ? (unit==='orders' ? 'order' : unit==='units' ? 'unit' : 'delivery') : unit} · {money(count ? total/count : 0)} avg.</Typography>
          </Box>
          <strong>{money(total)}</strong>
        </Stack>)}
    </Box>
  </Paper>;
}

function Overview({data}) {
  const {palette} = useTheme();
  const [interval,setIntervalMode] = useState(data.daily.length>90 ? 'monthly':'daily');
  const series = data[interval];
  const monthly = interval==='monthly';
  const colors = [palette.primary.main,palette.secondary.main,palette.warning.main];
  const metrics = [
    ['Sales',money(data.income),data.change===null ? 'No prior sales baseline' :
      (data.change>0?'+':'')+data.change.toFixed(1)+'% vs. previous period',TrendingUp],
    ['Orders',data.orders.toLocaleString(),money(data.orders ? data.income/data.orders : 0)+' average order',ReceiptLongOutlined],
    ['Total costs',money(data.spent),'Including delivery',PaymentsOutlined],
    ['Net income',money(data.income-data.spent),'Sales less costs',AccountBalanceWalletOutlined],
  ];
  return <>
    <Paper variant="outlined" sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,1fr)',lg:'repeat(4,1fr)'}}}>
      {metrics.map(([label,value,detail,Icon],i)=>
        <Box key={label} sx={{p:{xs:1.5,sm:2.5},minWidth:0,overflowWrap:'anywhere',
          borderLeft:{xs:i%2,lg:i?1:0},borderTop:{xs:i>1?1:0,lg:0},borderColor:{xs:'divider',lg:'divider'}}}>
          <Stack direction="row" spacing={1} alignItems="center" color="text.secondary">
            <Icon fontSize="small"/><Typography variant="body2">{label}</Typography>
          </Stack>
          <Typography color={i===3?(data.income<data.spent?'error.main':'primary.main'):'text.primary'}
            sx={{fontSize:{xs:19,sm:26},my:0.75,fontWeight:700}}>{value}</Typography>
          <Typography variant="body2" color="text.secondary">{detail}</Typography>
        </Box>)}
    </Paper>
    <Box sx={{display:'grid',gap:2,gridTemplateColumns:{xs:'1fr',lg:'2fr 1fr'}}}>
      <Paper variant="outlined" sx={{p:2.5,minWidth:0}}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
          <Typography component="h2" variant="h6">Sales trend</Typography>
          <ToggleButtonGroup size="small" exclusive value={interval} onChange={(_,v)=>v && setIntervalMode(v)}>
            <ToggleButton value="daily">Daily</ToggleButton><ToggleButton value="monthly">Monthly</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Box sx={{height:235,mt:2,display:'grid',placeItems:'center',gridTemplateColumns:'minmax(0,1fr)'}}>
          {!data.orders ? <Typography color="text.secondary">No sales in this period</Typography> :
          <ResponsiveContainer width="100%" height={235}>
            <AreaChart data={series} margin={{right:14,top:10}} accessibilityLayer>
              <CartesianGrid vertical={false} stroke={palette.divider}/>
              <XAxis dataKey="date" tickFormatter={d=>dayjs(d).format(monthly?'MMM YY':'MMM D')}
                stroke={palette.text.secondary} minTickGap={26} fontSize={12} tickLine={false} axisLine={false}/>
              <YAxis tickFormatter={v=>'$'+compact.format(v)} stroke={palette.text.secondary} fontSize={12} tickLine={false} axisLine={false}/>
              <ChartTooltip contentStyle={{background:palette.background.paper,borderColor:palette.divider}}
                formatter={v=>[money(v),'Sales']} labelFormatter={d=>dayjs(d).format(monthly?'MMMM YYYY':'MMM D, YYYY')}/>
              <Area dataKey="value" stroke={colors[0]} strokeWidth={2.5} fill={colors[0]} fillOpacity={0.12}
                dot={series.length<8} isAnimationActive={false}/>
            </AreaChart>
          </ResponsiveContainer>}
        </Box>
      </Paper>
      <Paper variant="outlined" sx={{p:2.5}}>
        <Typography component="h2" variant="h6">Cost breakdown</Typography>
        {data.costs.map(([label,value],i)=><Box key={label} sx={{mt:3.5}}>
          <Stack direction="row" justifyContent="space-between" sx={{mb:1}}>
            <Typography variant="body2">{label}</Typography><strong>{money(value)}</strong>
          </Stack>
          <LinearProgress aria-label={label+' share of costs'} variant="determinate"
            value={data.spent>0 ? Math.max(0,Math.min(100,100*value/data.spent)):0}
            sx={{height:7,borderRadius:1,bgcolor:'action.hover','& span':{bgcolor:colors[i]}}}/>
        </Box>)}
      </Paper>
    </Box>
    <Box sx={{display:'grid',gap:2,gridTemplateColumns:{xs:'1fr',md:'1fr 1fr'}}}>
      <Ranking title="Top customers" items={data.buyers.slice(0,5)} unit="orders"
        detail={data.buyers.length+' buyers · '+data.added+' new registrations · '+data.customers+' customers overall'}/>
      <Ranking title="Delivery companies" items={data.carriers} unit="deliveries" detail="Delivery costs by company"/>
      <Ranking title="Sales by product" items={data.products} unit="units" detail="Units sold and product revenue after discounts, excluding delivery"/>
    </Box>
  </>;
}

export default function Dashboard() {
  const [period,setPeriod] = useState('Last 30 days');
  const [range,setRange] = useState(()=>dates('Last 30 days'));
  const [draft,setDraft] = useState(range);
  const [data,setData] = useState(null);
  const [error,setError] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    setData(null);
    setError(false);
    report(range,controller.signal).then(result=>{
      if (!controller.signal.aborted) setData(result);
    }).catch(err=>{
      if (!controller.signal.aborted) {
        console.error('Dashboard request failed',err);
        setError(true);
      }
    });
    return ()=>controller.abort();
  },[range]);
  const refresh = ()=>setRange(period==='Custom'?{...range}:dates(period));
  return <Stack spacing={2} sx={{width:'100%',maxWidth:1500}}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
      <Typography component="h1" variant="h4">Dashboard</Typography>
      <Button component={Link} to="/sales" variant="contained" startIcon={<Add/>}>Daily Sales</Button>
    </Stack>
    <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
      <TextField select size="small" value={period} SelectProps={{inputProps:{'aria-label':'Report period'}}}
        onChange={e=>{
          const next = e.target.value;
          setPeriod(next);
          if (next==='Custom') setDraft(range);
          else setRange(dates(next));
        }}>
        {periods.map(label=><MenuItem key={label} value={label}>{label}</MenuItem>)}
      </TextField>
      {period==='Custom' && <>
        {['start','end'].map(key=><TextField key={key} label={key==='start'?'Start':'End'} type="date"
          size="small" value={draft[key]} InputLabelProps={{shrink:true}}
          onChange={e=>setDraft({...draft,[key]:e.target.value})}/>)}
        <Button disabled={!draft.start || !draft.end || draft.start>draft.end} onClick={()=>setRange({...draft})}>Apply</Button>
      </>}
      <Tooltip title="Refresh dashboard"><IconButton aria-label="Refresh dashboard" onClick={refresh}><Refresh/></IconButton></Tooltip>
      <Typography variant="body2" color="text.secondary">{dayjs(range.start).format('MMM D, YYYY')} to {dayjs(range.end).format('MMM D, YYYY')}</Typography>
    </Stack>
    {error ? <Alert severity="error" action={<Button onClick={refresh}>Retry</Button>}>Could not load dashboard data.</Alert> :
      data ? <Overview data={data}/> : <LinearProgress aria-label="Loading dashboard"/>}
  </Stack>;
}
