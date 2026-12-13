import React from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import Footer from './components/Footer'
import Navbar from './components/Navbar'
import Home from './Pages/Home'
import Not_found from './Pages/Not_found'
import About_Us from './Pages/About_Us'
import Login from './Pages/Login'
import Register from './Pages/Register'
import Year from './components/Year'
import Department from './Pages/Department'
import Authors from './Pages/Authors'
import Supervisors from './Pages/Supervisors'
import ThesisType from './Pages/ThesisType'
import ThesisListing from './Pages/ThesisListing'
import ThesisDetail from './Pages/ThesisDetail'
import Upload from './Pages/Upload'
import { Toaster } from 'react-hot-toast'
import ProtectedRoute from './components/ProtectedRoute'
import AdminTheses from './Pages/AdminTheses'
import AdminInvite from './Pages/AdminInvite'
import ExtractMetaData from './Pages/ExtractMetaData'
import PDFViewer from './components/PDFViewer'

const App = () => {
  return (
    <div className=''>
      <Toaster position="top-center" reverseOrder={false} />
      <Navbar />
      <Routes>
        <Route path='/' element={<Home/>}/>
        <Route path='/info' element={<About_Us/>}/>
        <Route path='/login' element={<Login/>}/>
        <Route path='/register' element={<Register/>}/>
        <Route path='/view/dept/:deptId/years' element={<Year/>}/>
        <Route path='/view/year/:year' element={<ThesisListing/>}/>
        <Route path='/view/dept' element={<Department/>}/>
        <Route path='/view/dept/all' element={<ThesisListing/>}/>
        <Route path='/view/dept/:id' element={<ThesisListing/>}/>
        <Route path='/view/dept/:deptId/year/:year' element={<ThesisListing/>}/>
        <Route path='/view/author' element={<Authors/>}/>
        <Route path='/view/author/:id' element={<ThesisListing/>}/>
        <Route path='/view/supervisor' element={<Supervisors/>}/>
        <Route path='/view/supervisor/:supervisorId/years' element={<Year/>}/>
        <Route path='/view/supervisor/:supervisorId/year/:year' element={<ThesisListing/>}/>
        <Route path='/view/thesis_type' element={<ThesisType/>}/>
        <Route path='/view/thesis_type/:id' element={<ThesisListing/>}/>
        <Route path='/view/upload/submit/:id' element={<ProtectedRoute> <Upload/></ProtectedRoute>}/>
        <Route path='/view/upload/submit' element={<ProtectedRoute> <Upload/></ProtectedRoute>}/>
        {/* Public: the API decides whether the full text may be read (published + consent). */}
        <Route path='/view/pdf/:id' element={<PDFViewer/>}/>
        <Route path='/admin/theses' element={<ProtectedRoute><AdminTheses/></ProtectedRoute>}/>
        <Route path='/view/upload' element={<ProtectedRoute> <ExtractMetaData/></ProtectedRoute>}/>
        <Route path='/admin/invite' element={<ProtectedRoute><AdminInvite/></ProtectedRoute>}/>
        <Route path='/thesis/:id' element={<ThesisDetail/>}/>
        <Route path='/view/year' element={<Year/>}/>
        <Route path='/*' element={<Not_found/>}/>
      </Routes>
      <Footer />
    </div>
  )
}

export default App