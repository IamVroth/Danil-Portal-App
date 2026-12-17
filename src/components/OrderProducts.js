import React from 'react';
import { Box, Button, Grid, MenuItem, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';

export default function OrderProducts({ lines, products, onChange, onAdd, onRemove, onCreateProduct, editing }) {
  return <Box sx={{ width: '100%' }}>
    <Typography variant="subtitle1" sx={{ mb: 1 }}>Products in this sale</Typography>
    {lines.map((line, index) => {
      const number = index + 1;
      return <Box key={line.key || 'first'} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, mb: 1.5 }}>
        <Grid container spacing={1.5}>
          <Grid item xs={12}>
            <TextField select fullWidth label={`Product ${number}`} value={line.product_id || ''}
              onChange={event => {
                const product = products.find(item => item.id === event.target.value);
                onChange(index, { product_id: product.id, unit_price: product.unit_price ?? '' });
              }}>
              {products.map(product => <MenuItem key={product.id} value={product.id}>{product.name}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={6}><TextField fullWidth label={`Quantity ${number}`} type="number"
            inputProps={{ min: 1, step: 1 }} value={line.quantity}
            onChange={event => onChange(index, { quantity: event.target.value })}/></Grid>
          <Grid item xs={6}><TextField fullWidth label={`Unit price ${number}`} type="number"
            inputProps={{ min: 0, step: 0.01 }} value={line.unit_price}
            onChange={event => onChange(index, { unit_price: event.target.value })}/></Grid>
          <Grid item xs={line.discount_type ? 6 : 12}><TextField select fullWidth label={`Discount type ${number}`}
            value={line.discount_type || ''}
            onChange={event => onChange(index, { discount_type: event.target.value, discount_value: 0 })}>
            <MenuItem value="">No discount</MenuItem>
            <MenuItem value="fixed">Fixed amount ($)</MenuItem>
            <MenuItem value="percentage">Percentage (%)</MenuItem>
          </TextField></Grid>
          {line.discount_type && <Grid item xs={6}><TextField fullWidth
            label={`Discount ${number} (${line.discount_type === 'percentage' ? '%' : '$'})`}
            type="number" value={line.discount_value}
            inputProps={{ min: 0, step: 0.01, max: line.discount_type === 'percentage' ? 100 : undefined }}
            onChange={event => onChange(index, { discount_value: event.target.value })}/></Grid>}
          {index > 0 && <Grid item xs={12}><Button type="button" color="error" size="small" onClick={() => onRemove(index)}>
            Remove product {number}
          </Button></Grid>}
        </Grid>
      </Box>;
    })}
    {!editing && <Button type="button" startIcon={<AddIcon/>} variant="outlined" onClick={onAdd}>Add product</Button>}
    <Button type="button" size="small" sx={{ ml: editing ? 0 : 1 }} onClick={onCreateProduct}>Create catalog product</Button>
  </Box>;
}
