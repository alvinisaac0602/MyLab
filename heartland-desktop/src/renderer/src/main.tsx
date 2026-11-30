import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// Prevent mouse wheel scrolling from changing focused number inputs anywhere in the app
document.addEventListener(
  'wheel',
  (e) => {
    const active = document.activeElement
    if (active instanceof HTMLInputElement && active.type === 'number') {
      e.preventDefault()
    }
  },
  { passive: false }
)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
