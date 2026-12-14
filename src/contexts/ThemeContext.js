import React, { createContext, useContext, useState, useMemo } from 'react';
import { createTheme } from '@mui/material/styles';

const ThemeContext = createContext();

export const useThemeContext = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useThemeContext must be used within a CustomThemeProvider');
  }
  return context;
};

export const CustomThemeProvider = ({ children }) => {
  const [mode, setMode] = useState('dark');

  const toggleColorMode = () => {
    setMode((prevMode) => (prevMode === 'light' ? 'dark' : 'light'));
  };

  const theme = useMemo(
    () =>
      createTheme({
        shape: { borderRadius: 6 },
        typography: {
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          h4: {fontSize: 26, fontWeight: 700},
          h6: {fontSize: 17, fontWeight: 600},
          button: {textTransform: 'none', fontWeight: 600, letterSpacing: 0},
        },
        palette: {
          mode,
          primary: {main: mode === 'dark' ? '#5de2cf' : '#006e64'},
          secondary: {main: mode === 'dark' ? '#bca6ff' : '#684bb0'},
          background: mode === 'dark' ? {default:'#101015', paper:'#1b1b24'} : {default:'#f5f6f8', paper:'#fff'},
          divider: mode === 'dark' ? '#343440' : '#dfe3e7',
        },
        components: {
          MuiButton: {defaultProps:{disableElevation:true}},
          MuiTableCell: {styleOverrides:{
            head: {fontWeight:600, backgroundColor:mode === 'dark' ? '#252530' : '#eff2f5'},
            root: {borderColor:mode === 'dark' ? '#343440' : '#dfe3e7'},
          }},
          MuiPaper: {
            styleOverrides: {
              root: {
                backgroundImage: 'none',
              },
            },
          },
        },
      }),
    [mode]
  );

  const value = {
    mode,
    toggleColorMode,
    theme
  };

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};
