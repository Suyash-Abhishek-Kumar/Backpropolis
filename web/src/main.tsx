import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/overpass'
import './styles.css'
import './site/site.css'

createRoot(document.getElementById('root')!).render(<App />)
