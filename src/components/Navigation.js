import React, { useState } from 'react';
import { Box, Button, Drawer, IconButton, ListItemButton, Stack, Typography, useMediaQuery } from '@mui/material';
import { Menu, Close, SpaceDashboardOutlined, ReceiptLongOutlined, PlaylistAdd, PeopleOutline,
  Inventory2Outlined, LocalShippingOutlined, PaymentsOutlined, ShoppingCartOutlined,
  Logout, LightModeOutlined, DarkModeOutlined, WaterDrop } from '@mui/icons-material';
import { Link, useLocation } from 'react-router-dom';
import { useThemeContext } from '../contexts/ThemeContext';
import { useAuth } from '../context/AuthContext';

const sections = [
  ['Sales', [
    ['Dashboard', '/', SpaceDashboardOutlined],
    ['Daily Sales', '/sales', ReceiptLongOutlined],
    ['Quick Entry', '/quick-entry', PlaylistAdd],
  ]],
  ['Directory', [
    ['Customers', '/customers', PeopleOutline],
    ['Products', '/products', Inventory2Outlined],
    ['Delivery Companies', '/delivery-companies', LocalShippingOutlined],
  ]],
  ['Finance', [
    ['Expenses', '/expenses', PaymentsOutlined],
    ['Purchases', '/purchases', ShoppingCartOutlined],
  ]],
];

export default function Navigation() {
  const [open, setOpen] = useState(false);
  const mobile = useMediaQuery('(max-width:899px)');
  const { pathname } = useLocation();
  const { signOut } = useAuth();
  const { mode, toggleColorMode } = useThemeContext();
  const brand = <Stack direction="row" alignItems="center" spacing={1}>
    <WaterDrop color="primary" />
    <Typography fontSize={19} fontWeight={750}>Danil Portal</Typography>
  </Stack>;
  return <>
    {mobile && <Stack direction="row" alignItems="center" spacing={1}
      sx={{position:'fixed', inset:'0 0 auto', zIndex:1100, bgcolor:'background.paper', height:56, px:1, borderBottom:1, borderColor:'divider'}}>
      <IconButton aria-label="Open navigation" onClick={() => setOpen(true)}><Menu /></IconButton>
      {brand}
    </Stack>}
    <Drawer variant={mobile ? 'temporary' : 'permanent'} open={!mobile || open} onClose={() => setOpen(false)}
      sx={{width:mobile ? 0 : 224, flexShrink:0, '& .MuiDrawer-paper':{width:224, p:2}}}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{px:1, minHeight:48}}>
        {brand}
        {mobile && <IconButton aria-label="Close navigation" onClick={() => setOpen(false)}><Close /></IconButton>}
      </Stack>
      <Box component="nav" aria-label="Main" sx={{flex:1, mb:3}}>
        {sections.map(([group, links]) => <Box key={group} sx={{mt:3}}>
          <Typography color="text.secondary" fontSize={12} fontWeight={600} sx={{ml:1.5, mb:1}}>{group}</Typography>
          {links.map(([label, path, Icon]) =>
            <ListItemButton key={path} component={Link} to={path} selected={pathname === path}
              aria-current={pathname === path ? 'page' : undefined} onClick={() => setOpen(false)}
              sx={{gap:1.25, px:1.5, minHeight:42, fontSize:14, borderRadius:'6px',
                '&.Mui-selected':{color:'primary.main', fontWeight:650, bgcolor:'action.selected'}}}>
              <Icon fontSize="small" />{label}
            </ListItemButton>)}
        </Box>)}
      </Box>
      <Stack sx={{borderTop:1, borderColor:'divider', pt:1, '& button':{justifyContent:'start', minHeight:42}}}>
        <Button color="inherit" onClick={toggleColorMode} startIcon={mode === 'dark' ? <LightModeOutlined/> : <DarkModeOutlined/>}>
          {mode === 'dark' ? 'Light mode' : 'Dark mode'}
        </Button>
        <Button color="inherit" onClick={() => signOut()} startIcon={<Logout/>}>Sign out</Button>
      </Stack>
    </Drawer>
  </>;
}
