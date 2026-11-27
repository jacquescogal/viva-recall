import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
// KaTeX's stylesheet and fonts, bundled from node_modules and served from the app (no CDN).
import 'katex/dist/katex.min.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
