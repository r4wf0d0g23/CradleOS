import React from 'react';
import ReactDOM from 'react-dom/client';
import { Theme } from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import './main.css';
import './styles/ccp-tokens.css';
import SigilsApp from './SigilsApp';

document.documentElement.style.setProperty('--app-bg-url', `url(${import.meta.env.BASE_URL}bg/eve-frontier-bg.gif)`);
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><Theme appearance="dark" accentColor="orange" grayColor="sand"><SigilsApp/></Theme></React.StrictMode>,
);
