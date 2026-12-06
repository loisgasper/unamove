import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import CustomerHome from './pages/CustomerHome.jsx';
import RiderHome from './pages/RiderHome.jsx';
import Book from './pages/Book.jsx';
import OrderDetail from './pages/OrderDetail.jsx';

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <div className="splash"><img src="/icons/icon-192.png" alt="" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return user.role === 'rider' ? <RiderHome /> : <CustomerHome />;
}

function RequireUser({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="splash"><img src="/icons/icon-192.png" alt="" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/" replace /> : <Register />} />
      <Route path="/book" element={<RequireUser role="customer"><Book /></RequireUser>} />
      <Route path="/orders/:id" element={<RequireUser><OrderDetail /></RequireUser>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
