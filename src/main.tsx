import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'

// 주소에 #answer-A-1처럼 문항이 적혀 있으면 브라우저가 페이지를 연 직후 그 칸을 찾으므로, 그 전에 화면을 다 그린다.
flushSync(() => createRoot(document.getElementById('root')!).render(<App />))
