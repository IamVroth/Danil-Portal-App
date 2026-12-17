import React from 'react';
import { Stack, Typography } from '@mui/material';
import { lineDiscount, lineNet, orderLines } from '../constants/orderSales';

export default function OrderLineSummary({ sale }) {
  return <Stack spacing={1} sx={{ width: '100%' }}>
    {orderLines(sale).map(line => <Stack key={line.id} direction="row" justifyContent="space-between" gap={2}>
      <div>
        <Typography>{line.products?.name || 'Unknown product'}</Typography>
        <Typography variant="body2" color="text.secondary">
          {line.quantity} × ${Number(line.unit_price).toFixed(2)}
          {lineDiscount(line) > 0 && ` · $${lineDiscount(line).toFixed(2)} discount`}
        </Typography>
      </div>
      <Typography>${lineNet(line).toFixed(2)}</Typography>
    </Stack>)}
  </Stack>;
}
