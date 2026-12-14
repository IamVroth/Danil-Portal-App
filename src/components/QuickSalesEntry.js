import React, { useState, useEffect, useRef } from 'react';
import {
  Paper,
  Typography,
  Button,
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Snackbar,
  Alert,
  Autocomplete,
  TextField,
  Chip,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  Tooltip,
  FormControlLabel,
  Switch,
  InputAdornment,
  MenuItem,
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Save as SaveIcon,
  ContentCopy as CopyIcon,
  Upload as UploadIcon,
  Download as DownloadIcon,
  Clear as ClearIcon,
  PersonAdd as PersonAddIcon,
} from '@mui/icons-material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import supabase from '../supabaseClient';

const QuickSalesEntry = () => {
  const [attempted, setAttempted] = useState(false);
  const [rows, setRows] = useState([createEmptyRow()]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [deliveryCompanies, setDeliveryCompanies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);

  const [csvPreview, setCsvPreview] = useState([]);
  const [csvErrors, setCsvErrors] = useState([]);
  const [quickAddCustomerDialog, setQuickAddCustomerDialog] = useState({
    open: false,
    name: '',
    phone: '',
    location: '',
    email: '',
    rowIndex: null,
  });
  
  const firstInputRef = useRef(null);

  // Create empty row with default values
  function createEmptyRow(index = 0) {
    return {
      id: `temp-${Date.now()}-${index}`,
      date: dayjs(),
      customer: null,
      product: null,
      quantity: '',
      unit_price: '',
      discount_type: null,
      discount_value: '',
      has_delivery: false,
      delivery_company: null,
      delivery_charge: '',
      delivery_cost: '',
      delivery_status: 'pending',
      is_promotional: false,
      notes: '',
    };
  }

  // Fetch data on mount
  useEffect(() => {
    fetchCustomers();
    fetchProducts();
    fetchDeliveryCompanies();
  }, []);

  const fetchCustomers = async () => {
    try {
      // Fetch all customers with pagination to avoid 1000 row limit
      let allCustomers = [];
      let page = 0;
      const pageSize = 1000;
      let hasMore = true;
      
      while (hasMore) {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .order('name')
          .range(page * pageSize, (page + 1) * pageSize - 1);
        
        if (error) throw error;
        
        if (data && data.length > 0) {
          allCustomers = [...allCustomers, ...data];
          page++;
          hasMore = data.length === pageSize;
        } else {
          hasMore = false;
        }
      }
      
      setCustomers(allCustomers);
    } catch (error) {
      console.error('Error fetching customers:', error);
      showSnackbar('Error loading customers', 'error');
    }
  };

  const fetchProducts = async () => {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('status', 'active')
        .order('name');
      if (error) throw error;
      setProducts(data || []);
    } catch (error) {
      console.error('Error fetching products:', error);
      showSnackbar('Error loading products', 'error');
    }
  };

  const fetchDeliveryCompanies = async () => {
    try {
      const { data, error } = await supabase
        .from('delivery_companies')
        .select('*')
        .eq('status', 'active')
        .order('name');
      if (error) throw error;
      setDeliveryCompanies(data || []);
    } catch (error) {
      console.error('Error fetching delivery companies:', error);
    }
  };

  const showSnackbar = (message, severity = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  const handleCloseSnackbar = () => {
    setSnackbar({ ...snackbar, open: false });
  };

  // Add new row
  const addRow = () => {
    const lastRow = rows[rows.length - 1];
    const newRow = createEmptyRow(rows.length);
    // Copy date from the last row
    if (lastRow) {
      newRow.date = lastRow.date;
    }
    setRows([...rows, newRow]);
  };

  // Delete row
  const deleteRow = (index) => {
    if (rows.length === 1) {
      setRows([createEmptyRow()]);
    } else {
      setRows(rows.filter((_, i) => i !== index));
    }
  };

  // Duplicate row
  const duplicateRow = (index) => {
    const rowToDuplicate = { ...rows[index], id: `temp-${Date.now()}-${rows.length}` };
    const newRows = [...rows];
    newRows.splice(index + 1, 0, rowToDuplicate);
    setRows(newRows);
  };

  // Update row field
  const updateRow = (index, field, value) => {
    const newRows = [...rows];
    newRows[index][field] = value;

    // Auto-fill unit price when product is selected
    if (field === 'product' && value) {
      newRows[index].unit_price = value.unit_price || '';
    }

    setRows(newRows);
  };

  // Calculate total for a row
  const calculateRowTotal = (row) => {
    const quantity = parseFloat(row.quantity) || 0;
    const unitPrice = parseFloat(row.unit_price) || 0;
    const subtotal = quantity * unitPrice;
    
    let discount = 0;
    if (row.discount_type === 'percentage') {
      discount = (subtotal * (parseFloat(row.discount_value) || 0)) / 100;
    } else if (row.discount_type === 'fixed') {
      discount = parseFloat(row.discount_value) || 0;
    }
    
    const deliveryCharge = row.has_delivery ? (parseFloat(row.delivery_charge) || 0) : 0;
    
    return subtotal - discount + deliveryCharge;
  };

  // Validate row
  const validateRow = (row) => {
    const errors = [];
    if (!row.customer) errors.push('Customer required');
    if (!row.product) errors.push('Product required');
    if (!row.quantity || parseFloat(row.quantity) <= 0) errors.push('Valid quantity required');
    if (!row.unit_price || parseFloat(row.unit_price) <= 0) errors.push('Valid price required');
    if (row.has_delivery && !row.delivery_company) errors.push('Delivery company required');
    return errors;
  };

  // Save all rows
  const saveAllRows = async () => {
    setLoading(true);
    try {
      const validRows = [];
      const invalidRows = [];

      rows.forEach((row, index) => {
        const errors = validateRow(row);
        if (errors.length === 0) {
          validRows.push({ row, index });
        } else {
          invalidRows.push({ row, index, errors });
        }
      });

      if (invalidRows.length > 0) {
        setAttempted(true);
        const errorMsg = `${invalidRows.length} row(s) have errors. Please fix them before saving.`;
        showSnackbar(errorMsg, 'error');
        setLoading(false);
        return;
      }

      // Prepare data for insertion
      const salesData = validRows.map(({ row }) => {
        const quantity = parseFloat(row.quantity);
        const unitPrice = parseFloat(row.unit_price);
        return {
          date: row.date.format('YYYY-MM-DD'),
          customer_id: row.customer.id,
          product_id: row.product.id,
          quantity,
          unit_price: unitPrice,
          discount_type: row.discount_type,
          discount_value: row.discount_type ? (parseFloat(row.discount_value) || 0) : 0,
          has_delivery: row.has_delivery,
          delivery_company: row.has_delivery && row.delivery_company ? row.delivery_company.id : null,
          delivery_charge: row.has_delivery ? (parseFloat(row.delivery_charge) || 0) : 0,
          delivery_cost: row.has_delivery ? (parseFloat(row.delivery_cost) || 0) : 0,
          delivery_status: row.has_delivery ? row.delivery_status : null,
          is_promotional: row.is_promotional,
          notes: row.notes || null,
        };
      });

      const { data, error } = await supabase
        .from('sales')
        .insert(salesData)
        .select();

      if (error) throw error;

      showSnackbar(`Successfully saved ${data.length} sale(s)!`, 'success');
      
      // Reset to single empty row but keep the date from last entry
      const lastDate = rows[rows.length - 1]?.date || dayjs();
      const newRow = createEmptyRow();
      newRow.date = lastDate;
      setAttempted(false);
      setRows([newRow]);
      
      // Focus first input
      setTimeout(() => {
        if (firstInputRef.current) {
          firstInputRef.current.focus();
        }
      }, 100);

    } catch (error) {
      console.error('Error saving sales:', error);
      showSnackbar('Error saving sales: ' + error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Clear all rows
  const clearAllRows = () => {
    if (!window.confirm('Discard all unsaved rows?')) return;
    setAttempted(false);
    setRows([createEmptyRow()]);
  };

  // Download CSV template
  const downloadTemplate = () => {
    const headers = [
      'Date (YYYY-MM-DD)',
      'Customer Name',
      'Product Name',
      'Quantity',
      'Unit Price',
      'Discount Type (percentage/fixed)',
      'Discount Value',
      'Has Delivery (true/false)',
      'Delivery Company',
      'Delivery Charge',
      'Delivery Cost',
      'Delivery Status',
      'Is Promotional (true/false)',
      'Notes'
    ];
    
    const csvContent = headers.join(',') + '\n' +
      '2025-01-01,John Doe,Product A,10,50.00,percentage,10,false,,,,,false,Sample note';
    
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sales_import_template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  // Handle CSV file upload
  const handleCsvUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;


    const reader = new FileReader();
    
    reader.onload = (e) => {
      const text = e.target.result;
      parseCsv(text);
    };
    
    reader.readAsText(file);
  };

  // Parse CSV content
  const parseCsv = (text) => {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) {
      showSnackbar('CSV file is empty or invalid', 'error');
      return;
    }


    const preview = [];
    const errors = [];

    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim());
      
      const row = {
        lineNumber: i + 1,
        date: values[0] || '',
        customerName: values[1] || '',
        productName: values[2] || '',
        quantity: values[3] || '',
        unitPrice: values[4] || '',
        discountType: values[5] || '',
        discountValue: values[6] || '',
        hasDelivery: values[7] || 'false',
        deliveryCompany: values[8] || '',
        deliveryCharge: values[9] || '',
        deliveryCost: values[10] || '',
        deliveryStatus: values[11] || 'pending',
        isPromotional: values[12] || 'false',
        notes: values[13] || '',
      };

      // Validate row
      const rowErrors = [];
      if (!row.date || !dayjs(row.date).isValid()) rowErrors.push('Invalid date');
      if (!row.customerName) rowErrors.push('Customer name required');
      if (!row.productName) rowErrors.push('Product name required');
      if (!row.quantity || isNaN(row.quantity)) rowErrors.push('Invalid quantity');
      if (!row.unitPrice || isNaN(row.unitPrice)) rowErrors.push('Invalid unit price');

      if (rowErrors.length > 0) {
        errors.push({ lineNumber: row.lineNumber, errors: rowErrors });
      }

      preview.push(row);
    }

    setCsvPreview(preview);
    setCsvErrors(errors);
    setCsvDialogOpen(true);
  };

  // Quick add customer
  const handleOpenQuickAddCustomer = (rowIndex) => {
    setQuickAddCustomerDialog({
      open: true,
      name: '',
      phone: '',
      location: '',
      email: '',
      rowIndex,
    });
  };

  const handleQuickAddCustomer = async () => {
    try {
      const { name, phone, location, email, rowIndex } = quickAddCustomerDialog;
      
      if (!name || !phone) {
        showSnackbar('Name and phone are required', 'error');
        return;
      }

      setLoading(true);

      const { data, error } = await supabase
        .from('customers')
        .insert([{ name, phone, location, email }])
        .select()
        .single();

      if (error) throw error;

      // Add to customers list
      setCustomers(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      
      // Auto-select the new customer in the row
      if (rowIndex !== null) {
        updateRow(rowIndex, 'customer', data);
      }

      showSnackbar('Customer added successfully!', 'success');
      setQuickAddCustomerDialog({
        open: false,
        name: '',
        phone: '',
        location: '',
        email: '',
        rowIndex: null,
      });
    } catch (error) {
      console.error('Error adding customer:', error);
      showSnackbar('Error adding customer: ' + error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Import CSV data
  const importCsvData = async () => {
    if (csvErrors.length > 0) {
      showSnackbar('Please fix all errors before importing', 'error');
      return;
    }

    setLoading(true);
    try {
      const salesData = [];

      for (const row of csvPreview) {
        // Find customer
        const customer = customers.find(c => 
          c.name.toLowerCase() === row.customerName.toLowerCase()
        );
        if (!customer) {
          throw new Error(`Customer "${row.customerName}" not found at line ${row.lineNumber}`);
        }

        // Find product
        const product = products.find(p => 
          p.name.toLowerCase() === row.productName.toLowerCase()
        );
        if (!product) {
          throw new Error(`Product "${row.productName}" not found at line ${row.lineNumber}`);
        }

        // Find delivery company if needed
        let deliveryCompanyId = null;
        if (row.hasDelivery === 'true' && row.deliveryCompany) {
          const deliveryCompany = deliveryCompanies.find(dc => 
            dc.name.toLowerCase() === row.deliveryCompany.toLowerCase()
          );
          if (!deliveryCompany) {
            throw new Error(`Delivery company "${row.deliveryCompany}" not found at line ${row.lineNumber}`);
          }
          deliveryCompanyId = deliveryCompany.id;
        }

        salesData.push({
          date: row.date,
          customer_id: customer.id,
          product_id: product.id,
          quantity: parseFloat(row.quantity),
          unit_price: parseFloat(row.unitPrice),
          discount_type: row.discountType || null,
          discount_value: row.discountValue ? parseFloat(row.discountValue) : 0,
          has_delivery: row.hasDelivery === 'true',
          delivery_company: deliveryCompanyId,
          delivery_charge: row.deliveryCharge ? parseFloat(row.deliveryCharge) : 0,
          delivery_cost: row.deliveryCost ? parseFloat(row.deliveryCost) : 0,
          delivery_status: row.deliveryStatus || 'pending',
          is_promotional: row.isPromotional === 'true',
          notes: row.notes || null,
        });
      }

      const { data, error } = await supabase
        .from('sales')
        .insert(salesData)
        .select();

      if (error) throw error;

      showSnackbar(`Successfully imported ${data.length} sale(s)!`, 'success');
      setCsvDialogOpen(false);

      setCsvPreview([]);
      setCsvErrors([]);

    } catch (error) {
      console.error('Error importing CSV:', error);
      showSnackbar('Error importing: ' + error.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ctrl/Cmd + S to save
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveAllRows();
      }
      // Ctrl/Cmd + N to add new row
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        addRow();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [rows]);

  const showDelivery = rows.some(row => row.has_delivery);
  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Box sx={{ width:'100%', maxWidth:1800 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems:'center', flexWrap:'wrap', gap:2, mb:3 }}>
          <Typography variant="h4" component="h1">Quick Entry</Typography>
          <Stack direction="row" spacing={2}>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={downloadTemplate}
            >
              CSV template
            </Button>
            <Button
              variant="outlined"
              component="label"
              startIcon={<UploadIcon />}
            >
              Import CSV
              <input
                type="file"
                hidden
                accept=".csv"
                onChange={handleCsvUpload}
              />
            </Button>
          </Stack>
        </Box>

        <Paper variant="outlined" sx={{ p: {xs:1.5,sm:2}, mb:2 }}>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
            <Tooltip title="Add Row (Ctrl+N)">
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={addRow}
              >
                Add Row
              </Button>
            </Tooltip>
            <Tooltip title="Save All (Ctrl+S)">
              <Button
                variant="contained"
                color="primary"
                startIcon={<SaveIcon />}
                onClick={saveAllRows}
                disabled={loading || rows.length === 0}
              >
                {loading ? <CircularProgress size={24} /> : 'Save All'}
              </Button>
            </Tooltip>
            <Button
              variant="text"
              color="inherit"
              startIcon={<ClearIcon />}
              onClick={clearAllRows}
            >
              Clear All
            </Button>
            <Box sx={{ flexGrow: 1 }} />
            <Typography variant="h6" component="div" sx={{ alignSelf: 'center' }}>
              {rows.length} {rows.length===1?'row':'rows'} · ${rows.reduce((sum,row)=>sum+calculateRowTotal(row),0).toFixed(2)}
            </Typography>
          </Stack>

          <TableContainer className="entry-sheet">
            <Table stickyHeader size="small" aria-label="Sales entries">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ minWidth: 50 }}>#</TableCell>
                  <TableCell sx={{ minWidth: 172 }}>Date</TableCell>
                  <TableCell sx={{ minWidth: 200 }}>Customer *</TableCell>
                  <TableCell sx={{ minWidth: 200 }}>Product *</TableCell>
                  <TableCell sx={{ minWidth: 100 }}>Qty *</TableCell>
                  <TableCell sx={{ minWidth: 120 }}>Price *</TableCell>
                  <TableCell sx={{ minWidth: 120 }}>Discount</TableCell>
                  <TableCell sx={{ minWidth: 100 }}>Delivery</TableCell>
                  {showDelivery && <TableCell sx={{ minWidth: 200 }}>Delivery details</TableCell>}
                  <TableCell sx={{ minWidth: 120 }}>Total</TableCell>
                  <TableCell sx={{ minWidth: 90 }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row, index) => (
                  <TableRow key={row.id} hover>
                    <TableCell data-label="Row">{index + 1}</TableCell>
                    
                    {/* Date */}
                    <TableCell data-label="Date">
                      <DatePicker
                        value={row.date}
                        onChange={(newValue) => updateRow(index, 'date', newValue)}
                        slotProps={{
                          textField: {
                            size: 'small',
                            fullWidth: true,
                            inputProps: { 'aria-label':'Sale date' },
                            inputRef: index === 0 ? firstInputRef : null,
                          }
                        }}
                      />
                    </TableCell>

                    {/* Customer */}
                    <TableCell data-label="Customer *">
                      <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
                        <Autocomplete
                          value={row.customer}
                          onChange={(e, newValue) => updateRow(index, 'customer', newValue)}
                          options={customers}
                          getOptionLabel={(option) => option.name || ''}
                          filterOptions={(options, { inputValue }) => {
                            if (!inputValue) return options;
                            const searchTerm = inputValue.toLowerCase();
                            return options.filter(option => 
                              option.name?.toLowerCase().includes(searchTerm) ||
                              option.phone?.includes(inputValue) ||
                              option.location?.toLowerCase().includes(searchTerm)
                            );
                          }}
                          renderOption={(props, option) => (
                            <li {...props} key={option.id}>
                              <Box>
                                <Typography variant="body2">{option.name}</Typography>
                                {option.phone && (
                                  <Typography variant="caption" color="text.secondary">
                                    {option.phone}
                                  </Typography>
                                )}
                              </Box>
                            </li>
                          )}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              size="small"
                              placeholder="Search customer" inputProps={{...params.inputProps,'aria-label':'Search customer'}}
                              error={attempted && (!row.customer)}
                            />
                          )}
                          isOptionEqualToValue={(option, value) => option.id === value?.id}
                          sx={{ flexGrow: 1 }}
                        />
                        <Tooltip title="Add New Customer">
                          <IconButton
                            size="small"
                            color="primary"
                            onClick={() => handleOpenQuickAddCustomer(index)}
                          >
                            <PersonAddIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>

                    {/* Product */}
                    <TableCell data-label="Product *">
                      <Autocomplete
                        value={row.product}
                        onChange={(e, newValue) => updateRow(index, 'product', newValue)}
                        options={products}
                        getOptionLabel={(option) => option.name || ''}
                        filterOptions={(options, { inputValue }) => {
                          if (!inputValue) return options;
                          const searchTerm = inputValue.toLowerCase();
                          return options.filter(option => 
                            option.name?.toLowerCase().includes(searchTerm) ||
                            option.description?.toLowerCase().includes(searchTerm)
                          );
                        }}
                        renderOption={(props, option) => (
                          <li {...props} key={option.id}>
                            <Box>
                              <Typography variant="body2">{option.name}</Typography>
                              {option.unit_price && (
                                <Typography variant="caption" color="text.secondary">
                                  ${option.unit_price}
                                </Typography>
                              )}
                            </Box>
                          </li>
                        )}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            size="small"
                            placeholder="Search product" inputProps={{...params.inputProps,'aria-label':'Search product'}}
                            error={attempted && (!row.product)}
                          />
                        )}
                        isOptionEqualToValue={(option, value) => option.id === value?.id}
                      />
                    </TableCell>

                    {/* Quantity */}
                    <TableCell data-label="Quantity *">
                      <TextField
                        type="number"
                        size="small"
                        value={row.quantity}
                        onChange={(e) => updateRow(index, 'quantity', e.target.value)}
                        placeholder="Qty" inputProps={{'aria-label':'Qty'}}
                        error={attempted && (!row.quantity || parseFloat(row.quantity) <= 0)}
                        fullWidth
                      />
                    </TableCell>

                    {/* Unit Price */}
                    <TableCell data-label="Unit price *">
                      <TextField
                        type="number"
                        size="small"
                        value={row.unit_price}
                        onChange={(e) => updateRow(index, 'unit_price', e.target.value)}
                        placeholder="Price" inputProps={{'aria-label':'Price'}}
                        error={attempted && (!row.unit_price || parseFloat(row.unit_price) <= 0)}
                        InputProps={{
                          startAdornment: <InputAdornment position="start">$</InputAdornment>,
                        }}
                        fullWidth
                      />
                    </TableCell>

                    {/* Discount */}
                    <TableCell data-label="Discount">
                      <Stack direction="row" spacing={0.5}>
                        <TextField
                          select
                          size="small"
                          SelectProps={{displayEmpty:true, inputProps:{'aria-label':'Discount type'}}}
                          value={row.discount_type || ''}
                          onChange={(e) => updateRow(index, 'discount_type', e.target.value || null)}
                          sx={{ width: 60 }}
                        >
                          <MenuItem value="">-</MenuItem>
                          <MenuItem value="percentage">%</MenuItem>
                          <MenuItem value="fixed">$</MenuItem>
                        </TextField>
                        {row.discount_type && (
                          <TextField
                            type="number"
                            size="small"
                            inputProps={{'aria-label':'Discount value'}}
                            value={row.discount_value}
                            onChange={(e) => updateRow(index, 'discount_value', e.target.value)}
                            sx={{ width: 60 }}
                          />
                        )}
                      </Stack>
                    </TableCell>

                    {/* Has Delivery */}
                    <TableCell data-label="Delivery">
                      <FormControlLabel sx={{m:0}}
                        control={
                          <Switch
                            size="small"
                            inputProps={{'aria-label':'Delivery'}}
                            checked={row.has_delivery}
                            onChange={(e) => updateRow(index, 'has_delivery', e.target.checked)}
                          />
                        }
                        label=""
                      />
                    </TableCell>

                    {showDelivery && <TableCell data-label="Delivery details" className={row.has_delivery ? "" : "empty-delivery"}>
                      {row.has_delivery && (
                        <Stack direction="column" spacing={1}>
                          <Autocomplete
                            value={row.delivery_company}
                            onChange={(e, newValue) => updateRow(index, 'delivery_company', newValue)}
                            options={deliveryCompanies}
                            getOptionLabel={(option) => option.name || ''}
                            size="small"
                            renderInput={(params) => (
                              <TextField
                                {...params}
                                size="small"
                                placeholder="Company"
                                sx={{ minWidth: 150 }}
                              />
                            )}
                            isOptionEqualToValue={(option, value) => option.id === value?.id}
                          />
                          <Stack direction="row" spacing={0.5}>
                            <TextField
                              type="number"
                              size="small"
                              value={row.delivery_charge}
                              onChange={(e) => updateRow(index, 'delivery_charge', e.target.value)}
                              placeholder="Charge" inputProps={{'aria-label':'Charge'}}
                              InputProps={{
                                startAdornment: <InputAdornment position="start">$</InputAdornment>,
                              }}
                              sx={{ width: 85 }}
                            />
                            <TextField
                              type="number"
                              size="small"
                              value={row.delivery_cost}
                              onChange={(e) => updateRow(index, 'delivery_cost', e.target.value)}
                              placeholder="Cost" inputProps={{'aria-label':'Cost'}}
                              InputProps={{
                                startAdornment: <InputAdornment position="start">$</InputAdornment>,
                              }}
                              sx={{ width: 85 }}
                            />
                          </Stack>
                        </Stack>
                      )}
                    </TableCell>}

                    {/* Total */}
                    <TableCell data-label="Total">
                      <Typography variant="body2" fontWeight="bold">
                        ${calculateRowTotal(row).toFixed(2)}
                      </Typography>
                    </TableCell>

                    {/* Actions */}
                    <TableCell data-label="Actions">
                      <Stack direction="row" spacing={0.5}>
                        <Tooltip title="Duplicate">
                          <IconButton
                            size="small"
                            onClick={() => duplicateRow(index)}
                            color="primary"
                          >
                            <CopyIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton
                            size="small"
                            onClick={() => deleteRow(index)}
                            color="error"
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>


        </Paper>

        {/* Quick Add Customer Dialog */}
        <Dialog
          open={quickAddCustomerDialog.open}
          onClose={() => setQuickAddCustomerDialog({ ...quickAddCustomerDialog, open: false })}
          maxWidth="sm"
          fullWidth
        >
          <DialogTitle>Add New Customer</DialogTitle>
          <DialogContent>
            <Box sx={{ pt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="Customer Name *"
                value={quickAddCustomerDialog.name}
                onChange={(e) => setQuickAddCustomerDialog({ ...quickAddCustomerDialog, name: e.target.value })}
                fullWidth
                autoFocus
              />
              <TextField
                label="Phone Number *"
                value={quickAddCustomerDialog.phone}
                onChange={(e) => setQuickAddCustomerDialog({ ...quickAddCustomerDialog, phone: e.target.value })}
                fullWidth
              />
              <TextField
                label="Location"
                value={quickAddCustomerDialog.location}
                onChange={(e) => setQuickAddCustomerDialog({ ...quickAddCustomerDialog, location: e.target.value })}
                fullWidth
              />
              <TextField
                label="Email"
                type="email"
                value={quickAddCustomerDialog.email}
                onChange={(e) => setQuickAddCustomerDialog({ ...quickAddCustomerDialog, email: e.target.value })}
                fullWidth
              />
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setQuickAddCustomerDialog({ ...quickAddCustomerDialog, open: false })}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={handleQuickAddCustomer}
              disabled={loading || !quickAddCustomerDialog.name || !quickAddCustomerDialog.phone}
            >
              {loading ? <CircularProgress size={24} /> : 'Add Customer'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* CSV Import Dialog */}
        <Dialog open={csvDialogOpen} onClose={() => setCsvDialogOpen(false)} maxWidth="lg" fullWidth>
          <DialogTitle>
            CSV Import Preview
            {csvErrors.length > 0 && (
              <Chip
                label={`${csvErrors.length} Error(s)`}
                color="error"
                size="small"
                sx={{ ml: 2 }}
              />
            )}
          </DialogTitle>
          <DialogContent>
            {csvErrors.length > 0 && (
              <Alert severity="error" sx={{ mb: 2 }}>
                <Typography variant="subtitle2">Errors found:</Typography>
                {csvErrors.map((err, i) => (
                  <Typography key={i} variant="body2">
                    Line {err.lineNumber}: {err.errors.join(', ')}
                  </Typography>
                ))}
              </Alert>
            )}
            
            <TableContainer sx={{ maxHeight: 400 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Line</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Customer</TableCell>
                    <TableCell>Product</TableCell>
                    <TableCell>Qty</TableCell>
                    <TableCell>Price</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {csvPreview.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell>{row.lineNumber}</TableCell>
                      <TableCell>{row.date}</TableCell>
                      <TableCell>{row.customerName}</TableCell>
                      <TableCell>{row.productName}</TableCell>
                      <TableCell>{row.quantity}</TableCell>
                      <TableCell>${row.unitPrice}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCsvDialogOpen(false)}>Cancel</Button>
            <Button
              variant="contained"
              onClick={importCsvData}
              disabled={loading || csvErrors.length > 0}
            >
              {loading ? <CircularProgress size={24} /> : `Import ${csvPreview.length} Row(s)`}
            </Button>
          </DialogActions>
        </Dialog>

        {/* Snackbar */}
        <Snackbar
          open={snackbar.open}
          autoHideDuration={6000}
          onClose={handleCloseSnackbar}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        >
          <Alert onClose={handleCloseSnackbar} severity={snackbar.severity} sx={{ width: '100%' }}>
            {snackbar.message}
          </Alert>
        </Snackbar>
      </Box>
    </LocalizationProvider>
  );
};

export default QuickSalesEntry;
