import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Urbiverso brand fonts: Archivo (weight and width axes) and Geist Mono.
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/geist-mono'
import './styles/tokens.css'
import './styles/global.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
