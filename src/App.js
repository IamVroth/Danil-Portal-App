import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { Box } from '@mui/material';
import Navigation from './components/Navigation';
import Dashboard from './components/Dashboard';
import DailySales from './components/DailySales';
import QuickSalesEntry from './components/QuickSalesEntry';
import CustomerList from './components/CustomerList';
import Products from './components/Products';
import DeliveryCompanies from './components/DeliveryCompanies';
import Expenses from './components/Expenses';
import Purchases from './components/Purchases';
import { CustomThemeProvider, useThemeContext } from './contexts/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './components/auth/Login';
import SignUp from './components/auth/SignUp';

const PrivateRoute = ({ children }) => {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" />;
};

function AppContent() {
  const { theme } = useThemeContext();

  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <Box
          sx={{
            display: 'flex',
            minHeight: '100vh',
          }}
        >
          {/* Only show Navigation for authenticated routes */}
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route
              path="/*"
              element={
                <PrivateRoute>
                  <>
                    <a className="skip" href="#main">Skip to content</a>
                    <Navigation />
                    <Box
                      component="main" id="main" tabIndex={-1}
                      sx={{
                        flexGrow: 1,
                        p: { xs: 2, sm: 3 },
                        width: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        minWidth: 0,
                        mt: { xs: '56px', md: 0 },
                      }}
                    >
                      <Routes>
                        <Route path="/" element={<Dashboard />} />
                        <Route path="/sales" element={<DailySales />} />
                        <Route path="/quick-entry" element={<QuickSalesEntry />} />
                        <Route path="/customers" element={<CustomerList />} />
                        <Route path="/products" element={<Products />} />
                        <Route path="/delivery-companies" element={<DeliveryCompanies />} />
                        <Route path="/expenses" element={<Expenses />} />
                        <Route path="/purchases" element={<Purchases />} />
                      </Routes>
                    </Box>
                  </>
                </PrivateRoute>
              }
            />
          </Routes>
        </Box>
      </Router>
    </MuiThemeProvider>
  );
}

function App() {
  return (
    <AuthProvider>
      <CustomThemeProvider>
        <AppContent />
      </CustomThemeProvider>
    </AuthProvider>
  );
}

export default App;
