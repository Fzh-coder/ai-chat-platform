import { useState } from 'react';
import { useUserStore } from '../../store/useUserStore';
import { useLocaleStore } from '../../store/useLocaleStore';
import { message, Card, Button, Input } from 'antd';
import { login, register, sendCaptcha } from '../../api/login';
import { useLocation, useNavigate } from 'react-router-dom';
import { zh } from '../../locales/zh';
import { en } from '../../locales/en';
import { assets } from '../../assets/assets';
import { decodeMojibake, decodeUnicodeEscapes } from '../../utils/text';
import './Login.css';

const Login = () => {
  const { setLoading, setError, loginSuccess, loading } = useUserStore();
  const { locale } = useLocaleStore();
  const t = locale === 'zh-CN' ? zh : en;
  const [form, setForm] = useState({
    username: '',
    password: '',
    email: '',
    captcha: '',
  });
  const [mode, setMode] = useState('login');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const inputChangeHandle = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const getToastText = (value, fallback) => decodeMojibake(value) || fallback;
  const tDecode = (value) => decodeUnicodeEscapes(value);

  const authSuccessRedirect = () => {
    const targetPath = location.state?.from?.pathname || '/';
    navigate(targetPath, { replace: true });
  };

  const loginHandle = async () => {
    const username = form.username.trim();
    const password = form.password;
    if (!username || !password) {
      message.warning(t.fill_username_password);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await login(username, password);
      if (res.success) {
        loginSuccess(res.data);
        message.success(t.login_success);
        authSuccessRedirect();
      } else {
        message.error(getToastText(res.msg, t.login_failed));
      }
    } catch (error) {
      message.error(t.login_failed);
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const registerHandle = async () => {
    const username = form.username.trim();
    const password = form.password;
    const email = form.email.trim();
    const captcha = form.captcha.trim();
    if (!username || !password || !email || !captcha) {
      message.warning(
        '\u8bf7\u586b\u5199\u7528\u6237\u540d\u3001\u5bc6\u7801\u3001\u90ae\u7bb1\u548c\u9a8c\u8bc1\u7801'
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await register(username, password, email, captcha);
      if (!res.success) {
        message.error(
          getToastText(res.msg, '\u7528\u6237\u540d\u6216\u90ae\u7bb1\u5df2\u5b58\u5728')
        );
        return;
      }

      message.success(t.register_success);
      const loginRes = await login(username, password);
      if (loginRes.success) {
        loginSuccess(loginRes.data);
        authSuccessRedirect();
      } else {
        message.error(getToastText(loginRes.msg, t.login_failed));
      }
    } catch (error) {
      message.error(getToastText(error.message, t.register_title));
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const sendCaptchaHandle = async () => {
    const email = form.email.trim();
    if (!email) {
      message.warning('\u8bf7\u8f93\u5165\u90ae\u7bb1\u5730\u5740');
      return;
    }

    setCaptchaLoading(true);
    try {
      const res = await sendCaptcha(email);
      if (res.success) {
        message.success('\u9a8c\u8bc1\u7801\u5df2\u53d1\u9001\uff0c\u8bf7\u67e5\u6536\u90ae\u7bb1');
      } else {
        message.error(
          getToastText(
            res.msg,
            '\u9a8c\u8bc1\u7801\u53d1\u9001\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5'
          )
        );
      }
    } catch (error) {
      message.error(
        '\u9a8c\u8bc1\u7801\u53d1\u9001\u5931\u8d25\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5'
      );
      setError(error.message);
    } finally {
      setCaptchaLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-page-blur" aria-hidden="true"></div>
      <div className="login-modal">
        <div className="login-visual-panel">
          <div className="login-visual-overlay"></div>
          <div className="login-visual-content">
            <h2>{t.login_visual_title}</h2>
            <p>{t.login_visual_desc}</p>
          </div>
        </div>
        <Card className="login-card" bordered={false}>
          <div className="login-brand">
            <img src={assets.gemini_icon} alt="brand" />
            <span>{t.qianwen_title}</span>
          </div>
          <h1 className="login-title">{mode === 'login' ? t.login_headline : t.register_title}</h1>
          <div className="form-item">
            <Input
              name="username"
              placeholder={t.username_placeholder}
              value={form.username}
              onChange={inputChangeHandle}
              autoComplete="username"
              spellCheck={false}
              style={{ marginBottom: 14 }}
            />
          </div>
          {mode === 'register' ? (
            <div className="form-item">
              <Input
                name="email"
                placeholder={tDecode('\u8bf7\u8f93\u5165\u90ae\u7bb1\u5730\u5740')}
                value={form.email}
                onChange={inputChangeHandle}
                autoComplete="email"
                spellCheck={false}
                style={{ marginBottom: 14 }}
              />
            </div>
          ) : null}
          <div className="form-item">
            <Input.Password
              name="password"
              placeholder={t.password_placeholder}
              value={form.password}
              onChange={inputChangeHandle}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              spellCheck={false}
              style={{ marginBottom: 20 }}
            />
          </div>
          {mode === 'register' ? (
            <div className="form-item" style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
              <Input
                name="captcha"
                placeholder={tDecode('\u8bf7\u8f93\u5165\u9a8c\u8bc1\u7801')}
                value={form.captcha}
                onChange={inputChangeHandle}
                autoComplete="one-time-code"
                spellCheck={false}
                style={{ flex: 1 }}
              />
              <Button onClick={sendCaptchaHandle} loading={captchaLoading}>
                {tDecode('\u53d1\u9001\u9a8c\u8bc1\u7801')}
              </Button>
            </div>
          ) : null}
          <Button
            type="primary"
            onClick={mode === 'login' ? loginHandle : registerHandle}
            loading={loading}
            block
            size="large"
          >
            {mode === 'login' ? t.login : t.register}
          </Button>
          <button
            type="button"
            className="login-switch-btn"
            onClick={() => setMode((prev) => (prev === 'login' ? 'register' : 'login'))}
          >
            {mode === 'login' ? t.switch_to_register : t.switch_to_login}
          </button>
          <div className="test-tip">
            {mode === 'login'
              ? t.username_password_tip
              : '\u6ce8\u518c\u540e\u4f1a\u901a\u8fc7\u90ae\u7bb1\u53d1\u9001\u9a8c\u8bc1\u7801\uff0c\u8bf7\u5148\u5b8c\u6210\u90ae\u7bb1\u9a8c\u8bc1\u3002'}
          </div>
        </Card>
      </div>
      <div className="login-page-footer" aria-hidden="true">
        <div className="footer-pill"></div>
      </div>
    </div>
  );
};

export default Login;
