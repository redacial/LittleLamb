import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { App } from './App'

// A tab left open across a deploy still holds the old index, whose lazy page chunks were removed
// by the new release — navigating then fails with "Failed to fetch dynamically imported module".
// Reload once to pick up the new build. The sessionStorage guard stops a reload loop if the chunk
// is genuinely broken.
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (sessionStorage.getItem('ll-chunk-reload')) return
    sessionStorage.setItem('ll-chunk-reload', '1')
  } catch {
    return
  }
  event.preventDefault()
  window.location.reload()
})
window.addEventListener('load', () => {
  setTimeout(() => {
    try {
      sessionStorage.removeItem('ll-chunk-reload')
    } catch {
      /* storage unavailable — nothing to clear */
    }
  }, 10_000)
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
