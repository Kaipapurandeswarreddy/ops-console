import React from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { LinkProvider } from '@astryxdesign/core/Link';
import { ambigoTheme } from './theme.js';
import { StoreProvider, useStore } from './store.jsx';
import App from './App.jsx';
import './styles.css';

function AnchorLink({ href, children, ...rest }) {
  return <a href={href} {...rest}>{children}</a>;
}

function Root() {
  const { mode } = useStore();
  return (
    <Theme theme={ambigoTheme} mode={mode}>
      <LinkProvider component={AnchorLink}>
        <App />
      </LinkProvider>
    </Theme>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <StoreProvider>
      <Root />
    </StoreProvider>
  </React.StrictMode>
);