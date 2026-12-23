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
import { splitOrders, draftKey, saleBatch, removeProduct } from '../constants/batchOrders';
import supabase from '../supabaseClient';
import { DANIL_OFFERS, money, offerLineNotes, quoteOffer, resolveOfferProduct } from '../constants/danilOffers';
import { readSalesCsv, template, totals } from '../constants/salesCsv';
import { orderRef, planCsvImport } from '../constants/historicalImport';

const QuickSalesEntry = () => {
  const [attempted, setAttempted] = useState(false);
  const [rows, setRows] = useState([createEmptyRow()]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [deliveryCompanies, setDeliveryCompanies] = useState([]);
  const [offerCode, setOfferCode] = useState('');
  const [offerDelivery, setOfferDelivery] = useState('');
  const [loading, setLoading] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);

  const [csvPreview, setCsvPreview] = useState([]);
  const [csvErrors, setCsvErrors] = useState([]);
  const [csvPlan, setCsvPlan] = useState(null);
  const [csvChecking, setCsvChecking] = useState(false);
  const [allowNewCustomers, setAllowNewCustomers] = useState(false);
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

  const loadCustomerRecords = async () => {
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
          .order('id')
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
      
      return allCustomers;
  };

  const fetchCustomers = async () => {
    try {
      setCustomers(await loadCustomerRecords());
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
    const groupId = rows[index].offerLine?.groupId;
    if (groupId) {
      if (!window.confirm('Remove every line of this unsaved offer?')) return;
      const remaining = rows.filter(row => row.offerLine?.groupId !== groupId);
      setRows(remaining.length ? remaining : [{ ...createEmptyRow(), date: rows[index].date }]);
      return;
    }
    if (rows.length === 1) {
      setRows([createEmptyRow()]);
    } else {
      setRows(removeProduct(rows, index));
    }
  };

  const addProduct = index => {
    const header = rows[index];
    const orderId = draftKey(header);
    const next = [...rows];
    const end = index + rows.filter(row => draftKey(row) === orderId).length;
    next.splice(end, 0, { ...createEmptyRow(rows.length), orderId,
      date: header.date, customer: header.customer });
    setRows(next);
  };

  const duplicateRow = index => {
    const order = rows.filter(row => draftKey(row) === draftKey(rows[index]));
    const orderId = 'copy-' + Date.now();
    const copy = order.map((row, i) => ({ ...row, id: orderId + '-' + i, orderId }));
    const next = [...rows];
    next.splice(index + order.length, 0, ...copy);
    setRows(next);
  };

  const updateRow = (index, field, value) => {
    const newRows = [...rows];
    const key = draftKey(rows[index]);
    if (['date', 'customer'].includes(field)) {
      setRows(rows.map(row => draftKey(row) === key ? { ...row, [field]: value } : row));
      return;
    }
    newRows[index] = { ...newRows[index], [field]: value };

    // Auto-fill unit price when product is selected
    if (field === 'product' && value) {
      newRows[index].unit_price = value.unit_price || '';
    }

    setRows(newRows);
  };

  const selectedOffer = DANIL_OFFERS.find(offer => offer.code === offerCode);
  const offerQuote = selectedOffer ? quoteOffer(selectedOffer, offerDelivery) : null;
  const offerProducts = selectedOffer?.items.map(item => resolveOfferProduct(products, item.sku)) || [];
  const offerProductsReady = offerProducts.length > 0 && offerProducts.every(Boolean);

  const addOffer = () => {
    if (!offerQuote || !offerProductsReady) return;
    const groupId = typeof window.crypto?.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    setRows(current => {
      const last = current[current.length - 1];
      // Reuse a blank draft (including a customer chosen before the offer).
      const canReuse = last && !last.orderId && !last.offerLine && !last.product && !last.quantity && !last.unit_price
        && !last.discount_type && !last.has_delivery && !last.notes;
      const date = last?.date || dayjs();
      const lines = offerQuote.items.map((line, index) => ({
        ...createEmptyRow(index),
        id: groupId + '-' + index,
        date,
        customer: canReuse ? last.customer : null,
        product: offerProducts[index],
        quantity: line.quantity,
        unit_price: line.unitCents / 100,
        discount_type: line.discountCents ? 'fixed' : null,
        discount_value: line.discountCents ? line.discountCents / 100 : '',
        has_delivery: line.hasDelivery,
        delivery_charge: line.hasDelivery ? line.deliveryCents / 100 : '',
        offerLine: { ...line, groupId, code: selectedOffer.code, confirmation: offerQuote.confirmation, primary: index === 0 },
      }));
      return [...(canReuse ? current.slice(0, -1) : current), ...lines];
    });
  };

  const convertOfferToCustom = (groupId) => {
    setRows(current => current.map(row => {
      if (row.offerLine?.groupId !== groupId) return row;
      const { offerLine, ...custom } = row;
      return {
        ...custom, orderId: groupId,
        notes: [row.notes, 'Converted from ' + offerLine.code + '. Original order ref: ' + groupId].filter(Boolean).join(' | '),
      };
    }));
  };

  const copyConfirmation = async (confirmation) => {
    try {
      await navigator.clipboard.writeText(confirmation);
      showSnackbar('Order confirmation copied.');
    } catch {
      showSnackbar('Clipboard unavailable. Select and copy the confirmation text instead.', 'info');
    }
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
    if (!row.date?.isValid()) errors.push('Valid date required');
    if (!row.customer) errors.push('Customer required');
    if (!row.product) errors.push('Product required');
    if (!Number.isSafeInteger(Number(row.quantity)) || Number(row.quantity) <= 0) errors.push('Valid quantity required');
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
      const orders = splitOrders(validRows, item => draftKey(item.row));
      const salesData = saleBatch(orders.map(order => order.map(({ row }) => {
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
          notes: offerLineNotes(row, rows),
        };
      })));

      const { error } = await supabase
        .from('sales')
        .insert(salesData)
        .select();

      if (error) throw error;

      showSnackbar(`Successfully saved ${orders.length} sale(s)!`, 'success');
      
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
    const blob = new Blob([template], { type: 'text/csv;charset=utf-8' });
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
    event.target.value = '';


    const reader = new FileReader();
    
    reader.onload = (e) => {
      const text = e.target.result;
      parseCsv(text);
    };
    
    reader.onerror = () => showSnackbar('Could not read this CSV file.', 'error');
    reader.readAsText(file);
  };

  // Parse CSV content
  const parseCsv = async (text) => {
    const {rows:preview, errors} = readSalesCsv(text);
    setCsvPreview(preview);
    setCsvErrors(errors);
    setCsvPlan(null);
    setAllowNewCustomers(false);
    setCsvDialogOpen(true);
    if (errors.length) return;
    setCsvChecking(true);
    try {
      setCsvPlan(await prepareCsvImport(preview));
    } catch {
      setCsvErrors([{ lineNumber: 0, errors: ['Could not check the catalog and existing orders. Reopen the CSV to retry.'] }]);
    } finally {
      setCsvChecking(false);
    }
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

  // Read current records at preview and again at confirmation. Never write
  // customer records simply because a CSV was opened.
  const prepareCsvImport = async (inputRows) => {
    const [currentCustomers, currentProducts, currentCouriers] = await Promise.all([
      loadCustomerRecords(),
      supabase.from('products').select('id,name,unit_price').eq('status', 'active').order('name'),
      supabase.from('delivery_companies').select('id,name').eq('status', 'active').order('name'),
    ]);
    if (currentProducts.error || currentCouriers.error) throw currentProducts.error || currentCouriers.error;
    const rowsOnDates = [];
    if (inputRows[0]?.orderId) {
      // IDs are unique across dates, including references in historical notes.
      for (let offset = 0; ; offset += 500) {
        const {data,error} = await supabase.from('sales').select('notes')
          .or('notes.like.Order ID: *,notes.like.DAN-*').order('id').range(offset,offset+499);
        if (error) throw error;
        rowsOnDates.push(...data);
        if (data.length < 500) break;
      }
    } else {
      const dates = [...new Set(inputRows.map(row => row.date))];
      for (let index=0; index<dates.length; index+=31) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from('sales')
          .select('id,date,customer_id,product_id,quantity,unit_price,notes')
          .in('date', dates.slice(index,index+31)).order('id').range(offset, offset + 499);
        if (error) throw error;
        rowsOnDates.push(...(data || []));
        if (!data || data.length < 500) break;
      }
      }
    }
    const previousRefs = rowsOnDates.map(sale => orderRef(sale.notes)).filter(Boolean);
    const plan = planCsvImport(inputRows, currentCustomers, currentProducts.data || [], currentCouriers.data || [], previousRefs);
    if (plan.mode === 'standard') {
      const signature = sale => JSON.stringify([sale.date,sale.customer_id,sale.product_id,Number(sale.quantity),Number(sale.unit_price)]);
      const known = new Set(rowsOnDates.map(signature));
      plan.possibleDuplicates = [];
      for (const item of plan.items) {
        const id = signature(item.sale);
        if (known.has(id)) plan.possibleDuplicates.push(item.row.lineNumber);
        known.add(id);
      }
    }
    if (plan.mode === 'historical') {
      for (const item of plan.items) {
        if (!item.sale.customer_id) continue;
        const maybeDuplicate = rowsOnDates.some(sale => !orderRef(sale.notes)
          && sale.date === item.sale.date && sale.customer_id === item.sale.customer_id
          && sale.product_id === item.sale.product_id && Number(sale.quantity) === item.sale.quantity
          && Number(sale.unit_price) === item.sale.unit_price);
        if (maybeDuplicate) plan.errors.push({
          lineNumber: item.row.lineNumber,
          errors: ['A similar sale already exists on this date. Verify it before importing.'],
        });
      }
    }
    if (!plan.errors.length && plan.mode !== "standard") {
      for (const group of splitOrders(plan.items, item => item.ref)) {
        try {
          saleBatch([group.map(item => item.sale)], () => "preview");
        } catch (error) {
          plan.errors.push({ lineNumber: group[0].row.lineNumber, errors: [error.message] });
        }
      }
    }
    return plan;
  };

  const importCsvData = async () => {
    if (loading || csvChecking || !csvPlan || csvErrors.length || csvPlan.errors.length) return;
    if (csvPlan.newCustomers.size && !allowNewCustomers) return;
    if (csvPlan.possibleDuplicates?.length && !window.confirm('Similar sales found. Import these rows anyway?')) return;
    setLoading(true);
    let created = [];
    try {
      const plan = await prepareCsvImport(csvPreview);
      setCsvPlan(plan);
      if (plan.errors.length) return;
      if (JSON.stringify(plan.possibleDuplicates) !== JSON.stringify(csvPlan.possibleDuplicates) ||
          JSON.stringify(plan.items.map(i=>i.sale)) !== JSON.stringify(csvPlan.items.map(i=>i.sale))) {
        setAllowNewCustomers(false);
        showSnackbar('Matches changed. Review the updated preview.', 'warning');
        return;
      }
      if (plan.newCustomers.size && !allowNewCustomers) return;
      // Requiring a new confirmation if the set expands prevents silently
      // making more customer records than the person saw in the preview.
      const previewNames = new Set(csvPlan.newCustomers.keys());
      if ([...plan.newCustomers.keys()].some(name => !previewNames.has(name))) {
        setAllowNewCustomers(false);
        showSnackbar('Customer matches changed. Review the refreshed preview before importing.', 'warning');
        return;
      }
      if (plan.newCustomers.size) {
        const { data, error } = await supabase.from('customers')
          .insert([...plan.newCustomers.values()]).select('id,name,phone,location');
        if (error) throw error;
        created = data || [];
        setCustomers(prev => [...prev, ...created.filter(c => !prev.some(p => p.id === c.id))]
          .sort((a, b) => a.name.localeCompare(b.name)));
      }
      const createdIds = new Map(created.map(customer => [
        plan.mode === 'orders' ? customer.phone : customer.name.trim().toLowerCase(), customer.id
      ]));
      const groups = splitOrders(plan.items, item => plan.mode === 'standard' ? null : item.ref);
      const salesData = saleBatch(groups.map(group => group.map(item => {
        const customerId = item.sale.customer_id || createdIds.get(item.newCustomerKey);
        if (!customerId) throw new Error('A customer record could not be verified. No sale was submitted.');
        return { ...item.sale, customer_id: customerId };
      })));
      const { data, error } = await supabase.from('sales').insert(salesData).select('id');
      if (error) throw error;
      showSnackbar('Successfully imported ' + data.length + ' sales line(s).', 'success');
      setCsvDialogOpen(false);
      setCsvPreview([]);
      setCsvErrors([]);
      setCsvPlan(null);
    } catch (error) {
      setAllowNewCustomers(false);
      const retryText = created.length
        ? ' Customer records were created. Reopen the CSV to check current records before retrying.'
        : ' Reopen the CSV to check what already exists before retrying.';
      showSnackbar('Import did not complete: ' + error.message + retryText, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (csvDialogOpen || loading) return;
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
  }, [rows, csvDialogOpen, loading]);

  const orders = splitOrders(rows, draftKey);
  const first = index => !index || draftKey(rows[index]) !== draftKey(rows[index - 1]);
  const previewOrders = splitOrders(csvPreview, row => row.orderId ||
    (csvPlan?.mode === 'historical' ? orderRef(row.notes) : null));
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
                disabled={csvChecking || loading}
                onChange={handleCsvUpload}
              />
            </Button>
          </Stack>
        </Box>

        <Typography variant="body2" sx={{ mb: 2 }}>
          CSV · Repeat the Order ID for each product. Enter date, customer and delivery once on the first line.
          Use a new ID for each separate order.
        </Typography>
        <Paper variant="outlined" aria-label="Offer presets" sx={{ p: { xs: 1.5, sm: 2 }, mb: 2 }}>
          <Typography variant="h6" component="h2">Offer presets</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Use Add Row for a separate order or Add product for the same customer and delivery.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'flex-start' }}>
            <TextField id="order-offer" select size="small" label="Offer" value={offerCode} sx={{ minWidth: { sm: 300 } }}
              onChange={event => { setOfferCode(event.target.value); setOfferDelivery(''); }}>
              <MenuItem value=""><em>Choose an offer</em></MenuItem>
              {DANIL_OFFERS.map(offer => (
                <MenuItem key={offer.code} value={offer.code}>
                  {offer.code} · {offer.label} · {money(offer.productsCents)}{offer.freeDelivery ? ' delivered' : ' + delivery'}
                </MenuItem>
              ))}
            </TextField>
            {selectedOffer && !selectedOffer.freeDelivery && (
              <TextField size="small" label="Customer delivery charge" value={offerDelivery}
                onChange={event => setOfferDelivery(event.target.value)}
                inputProps={{ inputMode: 'decimal' }}
                InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
                helperText="Enter the actual charge, or 0 for no charge."
                error={offerDelivery !== '' && !offerQuote} />
            )}
            <Button variant="contained" onClick={addOffer} disabled={!offerQuote || !offerProductsReady || loading}>
              Add offer
            </Button>
            <Button variant="outlined" onClick={() => copyConfirmation(offerQuote.confirmation)} disabled={!offerQuote}
              startIcon={<CopyIcon />}>Copy confirmation</Button>
          </Stack>
          {selectedOffer && !offerProductsReady && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              The catalog needs one active, unambiguous product match for each item in this offer. Use custom entry if more than one matches.
            </Alert>
          )}
          {offerQuote && (
            <Typography component="p" variant="body2" sx={{ mt: 1.5, overflowWrap: 'anywhere' }}>
              {offerQuote.confirmation}
            </Typography>
          )}
        </Paper>

        <Paper variant="outlined" sx={{ p: {xs:1.5,sm:2}, mb:2 }}>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
            <Tooltip title="Add Row (Ctrl+N)">
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={addRow}
              >
                Add Row · New order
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
            <Chip label={orders.length + (orders.length === 1 ? " order" : " orders")} />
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
                    <TableCell data-label="Row">
                      {first(index) ? "Order " + (orders.findIndex(group => group[0] === row) + 1) : "↳"}
                      {row.offerLine && <Chip size="small" label={row.offerLine.code} sx={{ ml: 0.5 }} />}
                    </TableCell>
                    
                    {/* Date */}
                    <TableCell data-label="Date">
                      {first(index) && <DatePicker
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
                      />}
                    </TableCell>

                    {/* Customer */}
                    <TableCell data-label="Customer *">
                      {first(index) && <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}>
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
                      </Box>}
                    </TableCell>

                    {/* Product */}
                    <TableCell data-label="Product *">
                      <Autocomplete
                        value={row.product}
                        disabled={!!row.offerLine}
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
                        disabled={!!row.offerLine}
                        onChange={(e) => updateRow(index, 'quantity', e.target.value)}
                        placeholder="Qty" inputProps={{'aria-label':'Qty'}}
                        error={attempted && (!row.quantity || parseFloat(row.quantity) <= 0)}
                        fullWidth
                      />
                      {!!row.offerLine?.free && (
                        <Typography variant="caption" component="div" sx={{ whiteSpace: 'nowrap' }}>
                          {row.offerLine.quantity - row.offerLine.free} paid + {row.offerLine.free} free
                        </Typography>
                      )}
                    </TableCell>

                    {/* Unit Price */}
                    <TableCell data-label="Unit price *">
                      <TextField
                        type="number"
                        size="small"
                        value={row.unit_price}
                        disabled={!!row.offerLine}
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
                          disabled={!!row.offerLine}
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
                            disabled={!!row.offerLine}
                            onChange={(e) => updateRow(index, 'discount_value', e.target.value)}
                            sx={{ width: 60 }}
                          />
                        )}
                      </Stack>
                    </TableCell>

                    {/* Has Delivery */}
                    <TableCell data-label="Delivery">
                      {first(index) && <FormControlLabel sx={{m:0}}
                        control={
                          <Switch
                            size="small"
                            inputProps={{'aria-label':'Delivery'}}
                            checked={row.has_delivery}
                            disabled={!!row.offerLine}
                            onChange={(e) => updateRow(index, 'has_delivery', e.target.checked)}
                          />
                        }
                        label=""
                      />}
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
                              disabled={!!row.offerLine}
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
                        {first(index) && (() => {
                          const lines = orders.find(group => group[0] === row);
                          return lines.length > 1 && <Box>Order ${lines.reduce((sum, line) =>
                            sum + calculateRowTotal(line), 0).toFixed(2)}</Box>;
                        })()}
                      </Typography>
                    </TableCell>

                    {/* Actions */}
                    <TableCell data-label="Actions">
                      <Stack direction="row" spacing={0.5}>
                        {!row.offerLine && first(index) && (
                          <Button size="small" onClick={() => addProduct(index)}>Add product</Button>
                        )}
                        {!row.offerLine && first(index) && (
                          <Tooltip title="Duplicate order">
                            <IconButton size="small" onClick={() => duplicateRow(index)} color="primary" aria-label="Duplicate order">
                              <CopyIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
                        {row.offerLine?.primary && (
                          <>
                            <Tooltip title="Copy this order confirmation">
                              <IconButton size="small" aria-label="Copy this order confirmation"
                                onClick={() => copyConfirmation(row.offerLine.confirmation)}>
                                <CopyIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Button size="small" onClick={() => convertOfferToCustom(row.offerLine.groupId)}>Make custom</Button>
                          </>
                        )}
                        {(!row.offerLine || row.offerLine.primary) && (
                          <Tooltip title={row.offerLine ? 'Remove offer' : 'Delete row'}>
                            <IconButton size="small" onClick={() => deleteRow(index)} color="error"
                              aria-label={row.offerLine ? 'Remove offer' : 'Delete row'}>
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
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
        <Dialog open={csvDialogOpen} onClose={() => { if (!csvChecking && !loading) setCsvDialogOpen(false); }} maxWidth="lg" fullWidth>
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
            {csvChecking && <Alert severity="info" sx={{ mb: 2 }}>Checking customers, products, and previously imported orders…</Alert>}
            {(csvErrors.length > 0 || csvPlan?.errors.length > 0) && (
              <Alert severity="error" sx={{ mb: 2 }}>
                <Typography variant="subtitle2">Errors found:</Typography>
                {[...csvErrors, ...(csvPlan?.errors || [])].map((err, i) => (
                  <Typography key={i} variant="body2">
                    {err.lineNumber ? 'Line ' + err.lineNumber + ': ' : ''}{err.errors.join(', ')}
                  </Typography>
                ))}
              </Alert>
            )}
            {csvPlan && csvPlan.mode !== 'standard' && !csvPlan.errors.length && (
              <Alert severity="info" sx={{ mb: 2 }}>
                {new Set(csvPlan.items.map(item => item.ref)).size} {previewOrders.length === 1 ? "order" : "orders"} · {csvPlan.items.length} product lines.
                {csvPlan.newCustomers.size > 0 && (
                  <FormControlLabel sx={{ display: 'flex', mt: 0.5 }} control={
                    <Switch checked={allowNewCustomers} disabled={loading}
                      inputProps={{ 'aria-label': 'Allow creating missing customers' }}
                      onChange={event => setAllowNewCustomers(event.target.checked)} />
                  } label={'Create ' + csvPlan.newCustomers.size + ' new customer records on import.' + (csvPlan.mode === 'historical' ? ' Unknown phones are marked N/A.' : '')} />
                )}
              </Alert>
            )}
            
            {!!csvPlan?.possibleDuplicates?.length && <Alert severity="warning" sx={{mb:2}}>
              Possible duplicate sales on rows {csvPlan.possibleDuplicates.join(', ')}. This file has no order IDs.
            </Alert>}
            {csvPlan && !csvPlan.errors.length && (
              <Typography sx={{mb:2,fontWeight:600}}>
                Customer total ${csvPreview.reduce((sum,r)=>sum+totals(r).total,0).toFixed(2)}
                {' · '}Delivery cost ${csvPreview.reduce((sum,r)=>sum+Number(r.deliveryCost),0).toFixed(2)}
              </Typography>
            )}
            <TableContainer sx={{ maxHeight: 400 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Line</TableCell>
                    <TableCell>Order ID</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell>Customer</TableCell>
                    {csvPlan && csvPlan.mode !== 'standard' && <TableCell>Customer handling</TableCell>}
                    <TableCell>Product</TableCell>
                    <TableCell>Qty</TableCell>
                    <TableCell>Price</TableCell>
                    <TableCell>Discount</TableCell>
                    <TableCell>Delivery charge</TableCell>
                    <TableCell>Delivery cost</TableCell>
                    <TableCell>Total</TableCell>
                    <TableCell>Payment</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {previewOrders.flatMap(group => group.map((row, i) => (
                    <TableRow key={row.lineNumber}>
                      <TableCell>{row.lineNumber}</TableCell>
                      <TableCell>{row.orderId || orderRef(row.notes) || '-'}
                        {!i && group.length > 1 && !csvErrors.length &&
                          <Box>Order ${group.reduce((sum, item) => sum + totals(item).total, 0).toFixed(2)}</Box>}
                      </TableCell>
                      <TableCell>{row.date}</TableCell>
                      <TableCell>{row.customerName}<br/>{row.phone} {row.location}</TableCell>
                      {csvPlan && csvPlan.mode !== 'standard' && (
                        <TableCell>{(() => {
                          const item = csvPlan.items.find(item => item.row.lineNumber === row.lineNumber);
                          if (!item) return 'Blocked';
                          return item.newCustomerKey ? 'Create customer' : 'Use existing record';
                        })()}</TableCell>
                      )}
                      <TableCell>{row.productName}</TableCell>
                      <TableCell>{row.quantity}</TableCell>
                      <TableCell>${row.unitPrice}</TableCell>
                      <TableCell>{!csvErrors.length && "$"+totals(row).discount.toFixed(2)}</TableCell>
                      <TableCell>${row.deliveryCharge || '0'}</TableCell>
                      <TableCell>${row.deliveryCost || '0'}</TableCell>
                      <TableCell>{!csvErrors.length && "$"+totals(row).total.toFixed(2)}</TableCell>
                      <TableCell>{row.paymentMethod} {row.paymentStatus}</TableCell>
                    </TableRow>
                  )))}
                </TableBody>
              </Table>
            </TableContainer>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCsvDialogOpen(false)} disabled={csvChecking || loading}>Cancel</Button>
            <Button
              variant="contained"
              onClick={importCsvData}
              disabled={loading || csvChecking || !csvPlan || csvErrors.length > 0 || csvPlan.errors.length > 0
                || (csvPlan.newCustomers.size > 0 && !allowNewCustomers)}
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

