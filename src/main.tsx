import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { App } from './App.tsx'
import { exams } from './exam.ts'

const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/informatics-computer/2027" replace /> },
  ...exams.map(exam => {
    const path = `/${exam.subjectId}/${exam.schoolYear}`
    return { path, element: <App key={path} exam={exam} /> }
  }),
], { basename: import.meta.env.BASE_URL })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
