import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { mesinBaru } from './toko.js'
import { mulai } from './online.js'
import './gaya.css'

mulai()

createRoot(document.getElementById('root')).render(<App />)
mesinBaru().catch(() => {})
