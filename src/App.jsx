// All page addresses. Role checks here only decide what to show; the API checks every request again.
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { Loading, Notice } from './components/bits.jsx';
import { useSession } from './session.jsx';
import { SignIn, Register, Logout, Profile } from './pages/Auth.jsx';
import Home from './pages/Home.jsx';
import { RequestList, NewRequest, RequestDetail } from './pages/Requests.jsx';
import { ComplaintList, NewComplaint, ComplaintDetail } from './pages/Complaints.jsx';
import Recycling from './pages/Recycling.jsx';
import Guide from './pages/Guide.jsx';
import Vehicles from './pages/Vehicles.jsx';
import { People, Activity } from './pages/People.jsx';
import Reports from './pages/Reports.jsx';

function Only({ roles, children }) {
  const { user, ready } = useSession();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to={`/?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Notice tone="bad">This page is not part of your account. <a href="/home">Go to your home page</a>.</Notice>;
  return children;
}

function NotFound() {
  return <Notice tone="info">That page does not exist. <a href="/home">Back to home</a>.</Notice>;
}

export default function App() {
  const { ready, user } = useSession();
  const { pathname } = useLocation();
  if (!ready) return null;

  if (pathname === '/') return user ? <Navigate to="/home" replace /> : <SignIn />;
  if (pathname === '/register') return user ? <Navigate to="/home" replace /> : <Register />;

  const ADMIN = ['ADMIN'];
  return (
    <Layout>
      <Routes>
        <Route path="/logout" element={<Logout />} />
        <Route path="/home" element={<Only><Home /></Only>} />
        <Route path="/profile" element={<Only><Profile /></Only>} />

        <Route path="/requests" element={<Only><RequestList /></Only>} />
        <Route path="/requests/new" element={<Only roles={['CITIZEN']}><NewRequest /></Only>} />
        <Route path="/requests/:id" element={<Only><RequestDetail /></Only>} />

        <Route path="/complaints" element={<Only roles={['CITIZEN', 'ADMIN']}><ComplaintList /></Only>} />
        <Route path="/complaints/new" element={<Only roles={['CITIZEN']}><NewComplaint /></Only>} />
        <Route path="/complaints/:id" element={<Only roles={['CITIZEN', 'ADMIN']}><ComplaintDetail /></Only>} />

        <Route path="/recycling" element={<Only roles={['ADMIN', 'COLLECTOR']}><Recycling /></Only>} />
        <Route path="/guide" element={<Only><Guide /></Only>} />
        <Route path="/vehicles" element={<Only roles={ADMIN}><Vehicles /></Only>} />
        <Route path="/people" element={<Only roles={ADMIN}><People /></Only>} />
        <Route path="/activity" element={<Only roles={ADMIN}><Activity /></Only>} />
        <Route path="/reports" element={<Only roles={ADMIN}><Reports /></Only>} />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
