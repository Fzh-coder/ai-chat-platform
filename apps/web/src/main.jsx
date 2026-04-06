import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import Login from './components/pages/Login.jsx';
import Agents from './components/pages/Agents.jsx';
import Share from './components/pages/Share.jsx';
import ContextProvider from '../context/Context.jsx';
import { ConfigProvider } from 'antd';
import { useLocaleStore } from './store/useLocaleStore.jsx';
import { initializeTheme } from './store/useThemeStore.jsx';
import { useUserStore } from './store/useUserStore.jsx';
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useConversationStore } from './store/useConversationStore.jsx';

initializeTheme();

const PrivateRouter = ({ children }) => {
  const { token } = useUserStore();
  const location = useLocation();

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
};

const PublicLoginRoute = ({ children }) => {
  const { token } = useUserStore();
  const location = useLocation();

  if (token) {
    const targetPath = location.state?.from?.pathname || '/';
    return <Navigate to={targetPath} replace />;
  }

  return children;
};

const Root = () => {
  const { antdLocale } = useLocaleStore();
  const { selectedId } = useConversationStore();

  return (
    <ConfigProvider locale={antdLocale}>
      <ContextProvider selectedId={selectedId}>
        <Router>
          <Routes>
            <Route
              path="/login"
              element={
                <PublicLoginRoute>
                  <Login />
                </PublicLoginRoute>
              }
            />
            <Route
              path="/agents"
              element={
                <PrivateRouter>
                  <Agents />
                </PrivateRouter>
              }
            />
            <Route path="/share/:shareId" element={<Share />} />
            <Route
              path="/"
              element={
                <PrivateRouter>
                  <App />
                </PrivateRouter>
              }
            />
          </Routes>
        </Router>
      </ContextProvider>
    </ConfigProvider>
  );
};

export default Root;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
