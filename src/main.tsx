// first: its visibilitychange listener must run before any other (see the file)
import '@/shared/lib/visibility'
// keyboard vs pointer, so focus rings show for keyboard use only (see the file)
import '@/shared/lib/input-modality'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from '@/app/App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
