import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faEnvelope, faLock, faArrowRight, faEye, faEyeSlash, faMobileAlt,
  faShieldAlt, faTruck, faStore, faCheckCircle
} from '@fortawesome/free-solid-svg-icons';
import { toast } from 'react-toastify';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import LanguageSelector from '../components/LanguageSelector';
import { setUserLogin, selectUser } from '../store/features/userSlice';
import api from '../api';

export default function LoginScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { search } = useLocation();

  const searchParams = new URLSearchParams(search);
  const urlToRedirect = searchParams.get('redirect');
  const redirect = urlToRedirect || '/shop';

  const userInfo = useSelector(selectUser);

  const [emailOrPhone, setEmailOrPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Estados para redefinição obrigatória de palavra-passe no primeiro login
  const [showPasswordChangeModal, setShowPasswordChangeModal] = useState(false);
  const [tempUserData, setTempUserData] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordChangeLoading, setPasswordChangeLoading] = useState(false);

  const isPartnerUser = (user) => {
    if (!user) return false;
    if (user.role === 'PARTNER' || user.isPartner || user.partnerId) return true;
    if (user.roleId && typeof user.roleId === 'object' && user.roleId.name) {
      const n = user.roleId.name.toLowerCase();
      return n.includes('parceiro') || n.includes('gestor') || n.includes('frota');
    }
    return false;
  };

  useEffect(() => {
    if (userInfo) {
      if (userInfo.isAdmin || userInfo.role === 'ADMIN' || userInfo.isOperator || userInfo.role === 'OPERATOR') {
        navigate('/admin/dashboard');
      } else if (isPartnerUser(userInfo)) {
        navigate('/partner/dashboard');
      } else if (userInfo.isSeller || userInfo.role === 'SELLER') {
        navigate('/supplier/dashboard');
      } else {
        navigate(redirect);
      }
    }
  }, [navigate, redirect, userInfo]);

  const handlePasswordChangeSubmit = async (e) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      toast.warning('A nova palavra-passe deve conter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword === 'password123') {
      toast.warning('A nova palavra-passe não pode ser a senha padrão "password123". Escolha uma senha segura.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast.error('As palavras-passe não coincidem. Verifique a confirmação.');
      return;
    }

    setPasswordChangeLoading(true);
    try {
      const targetId = tempUserData._id || tempUserData.id;
      const { data } = await api.put(`/users/${targetId}/force-update-password`, {
        password: newPassword,
      });

      const finalUserData = { ...tempUserData, ...data, requirePasswordChange: false };
      dispatch(setUserLogin(finalUserData));
      setShowPasswordChangeModal(false);
      toast.success('Palavra-passe atualizada com sucesso! Bem-vindo(a) à plataforma.');

      if (finalUserData.isAdmin || finalUserData.role === 'ADMIN' || finalUserData.isOperator || finalUserData.role === 'OPERATOR') {
        navigate('/admin/dashboard');
      } else if (isPartnerUser(finalUserData)) {
        navigate('/partner/dashboard');
      } else if (finalUserData.isSeller || finalUserData.role === 'SELLER') {
        navigate('/supplier/dashboard');
      } else {
        navigate(redirect);
      }
    } catch (error) {
      console.error('Erro ao atualizar palavra-passe:', error);
      toast.error(error.response?.data?.message || 'Erro ao atualizar a palavra-passe. Tente novamente.');
    } finally {
      setPasswordChangeLoading(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const loginPayload = {
        email: emailOrPhone.includes('@') ? emailOrPhone.trim().toLowerCase() : undefined,
        phoneNumber: !emailOrPhone.includes('@') ? emailOrPhone.replace(/\s+/g, '') : undefined,
        password: password,
      };

      if (!loginPayload.email && !loginPayload.phoneNumber) {
        loginPayload.email = emailOrPhone.trim();
      }

      const { data } = await api.post('/users/signin', loginPayload);

      // Verificar se a palavra-passe foi redefinida para o padrão e exige atualização obrigatória
      if (data.requirePasswordChange) {
        setTempUserData(data);
        setShowPasswordChangeModal(true);
        setLoading(false);
        toast.info('Primeiro acesso após redefinição: defina a sua nova palavra-passe.');
        return;
      }

      dispatch(setUserLogin(data));
      toast.success(`Bem-vindo de volta, ${data.name}!`);

      if (data.isAdmin || data.role === 'ADMIN' || data.isOperator || data.role === 'OPERATOR') {
        navigate('/admin/dashboard');
      } else if (isPartnerUser(data)) {
        navigate('/partner/dashboard');
      } else if (data.isSeller || data.role === 'SELLER') {
        navigate('/supplier/dashboard');
      } else {
        navigate(redirect);
      }
    } catch (error) {
      console.error('Erro no login:', error);
      toast.error(error.response?.data?.message || 'Erro ao efetuar login. Verifique as suas credenciais.');
    } finally {
      setLoading(false);
    }
  };

  const signupClientUrl = redirect && redirect !== '/shop' && redirect !== '/' 
    ? `/signup?type=client&redirect=${encodeURIComponent(redirect)}` 
    : `/signup?type=client`;

  return (
    <div
      className="nhq-login-page"
      style={{
        backgroundColor: '#0F172A',
        backgroundImage: 'radial-gradient(at 0% 0%, rgba(138, 43, 226, 0.18) 0px, transparent 50%), radial-gradient(at 100% 100%, rgba(59, 130, 246, 0.14) 0px, transparent 50%)',
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif"
      }}
    >
      <style>{`
        .nhq-login-page {
          min-height: 100dvh;
          padding: 12px 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          box-sizing: border-box;
        }
        .nhq-login-card {
          width: 100%;
          max-width: 1040px;
          background-color: #FFFFFF;
          border-radius: 22px;
          box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.4), 0 0 40px rgba(138, 43, 226, 0.15);
          overflow: hidden;
          display: grid;
          grid-template-columns: 0.92fr 1.08fr;
          max-height: calc(100dvh - 24px);
        }
        .nhq-login-hero {
          background: linear-gradient(135deg, #1E1B4B 0%, #311042 50%, #0F172A 100%);
          padding: 28px 32px;
          color: #FFFFFF;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          position: relative;
          overflow: hidden;
        }
        .nhq-login-form-panel {
          padding: 24px 32px;
          display: flex;
          flex-direction: column;
          justify-content: center;
        }
        .nhq-login-pill-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 6px;
        }
        .nhq-login-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 6px 8px;
          border-radius: 9999px;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
          text-decoration: none;
          overflow: hidden;
          text-overflow: ellipsis;
          box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
          transition: transform 0.15s ease, opacity 0.15s ease;
        }
        .nhq-login-pill:hover {
          transform: translateY(-1px);
          opacity: 0.92;
        }
        .nhq-login-pill--dark {
          background-color: #0F172A;
          color: #FFFFFF;
          border: 1px solid #0F172A;
        }
        .nhq-login-pill--outline {
          background-color: #FFFFFF;
          color: #0F172A;
          border: 1px solid #CBD5E1;
        }
        @media (min-width: 768px) {
          .nhq-login-page {
            height: 100dvh;
            overflow: hidden;
          }
        }
        @media (max-height: 680px) and (min-width: 768px) {
          .nhq-login-hero {
            padding: 20px 28px;
          }
          .nhq-login-form-panel {
            padding: 16px 28px;
          }
        }
        @media (max-width: 767px) {
          .nhq-login-card {
            grid-template-columns: 1fr;
            max-height: none;
          }
          .nhq-login-hero {
            padding: 22px 20px;
          }
          .nhq-login-form-panel {
            padding: 22px 20px;
          }
        }
        @media (max-width: 480px) {
          .nhq-login-pill-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      {/* CARD PRINCIPAL COM SPLIT LAYOUT PROFISSIONAL */}
      <div className="nhq-login-card">
        {/* LADO ESQUERDO: PAINEL DE HERO / MARCA */}
        <div className="nhq-login-hero">
          {/* Círculo decorativo de fundo */}
          <div
            style={{
              position: 'absolute',
              top: '-60px',
              right: '-60px',
              width: '220px',
              height: '220px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(138, 43, 226, 0.35) 0%, rgba(0, 0, 0, 0) 70%)',
              pointerEvents: 'none'
            }}
          />

          <div>
            {/* Logo e Nome da Marca */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '22px' }}>
              <img
                src="/nhiquela-icon.png"
                alt="Nhiquela"
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '11px',
                  objectFit: 'contain',
                  backgroundColor: '#FFFFFF',
                  padding: '5px',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.2)'
                }}
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
              <div>
                <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '800', letterSpacing: '-0.5px', color: '#FFFFFF' }}>
                  nhiquela
                </h3>
                <span style={{ fontSize: '10.5px', color: '#A5B4FC', fontWeight: '700', letterSpacing: '0.8px' }}>
                  {t('login.taglineHero', 'LOGÍSTICA & PLATAFORMA ONLINE')}
                </span>
              </div>
            </div>

            <h2 style={{ fontSize: '23px', fontWeight: '800', lineHeight: '1.25', marginBottom: '10px', color: '#F8FAFC' }}>
              {t('login.heroTitle', 'A sua plataforma integrada em Moçambique.')}
            </h2>
            <p style={{ fontSize: '13px', color: '#94A3B8', lineHeight: '1.5', marginBottom: '20px' }}>
              {t('login.heroSubtitle', 'Gerencie os seus pedidos, acompanhe a frota em tempo real e expanda os seus negócios num único lugar.')}
            </p>

            {/* Destaques de Funcionalidades */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#E2E8F0' }}>
                <div style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: 'rgba(138, 43, 226, 0.25)', color: '#C084FC', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>
                  <FontAwesomeIcon icon={faTruck} />
                </div>
                <span style={{ fontWeight: '500' }}>{t('login.fleetManagement', 'Gestão de Frota e Entregas')}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#E2E8F0' }}>
                <div style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: 'rgba(59, 130, 246, 0.25)', color: '#60A5FA', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>
                  <FontAwesomeIcon icon={faStore} />
                </div>
                <span style={{ fontWeight: '500' }}>{t('login.supplierPortal', 'Portal de Fornecedores')}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', color: '#E2E8F0' }}>
                <div style={{ width: '28px', height: '28px', borderRadius: '8px', backgroundColor: 'rgba(16, 185, 129, 0.25)', color: '#34D399', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '13px', flexShrink: 0 }}>
                  <FontAwesomeIcon icon={faShieldAlt} />
                </div>
                <span style={{ fontWeight: '500' }}>{t('login.guaranteedSecurity', 'Segurança Garantida')}</span>
              </div>
            </div>
          </div>

          <div style={{ marginTop: '20px', paddingTop: '14px', borderTop: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#94A3B8' }}>
            <FontAwesomeIcon icon={faCheckCircle} style={{ color: '#34D399' }} />
            <span>{t('login.copyright', '© 2026 Nhiquela. Todos os direitos reservados.')}</span>
          </div>
        </div>

        {/* LADO DIREITO: FORMULÁRIO DE LOGIN */}
        <div className="nhq-login-form-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', gap: '12px' }}>
            <div>
              <h2 style={{ fontSize: '21px', fontWeight: '800', color: '#0F172A', marginBottom: '4px', letterSpacing: '-0.5px' }}>
                {t('login.welcome', 'Iniciar Sessão')}
              </h2>
              <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
                {t('login.subtitle', 'Aceda à sua conta de Cliente, Parceiro ou Fornecedor')}
              </p>
            </div>
            <LanguageSelector variant="light" />
          </div>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Campo E-mail / Telemóvel */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '5px' }}>
                {t('login.emailLabel', 'E-mail ou Número de Telemóvel')}
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#F8FAFC',
                  border: '1.5px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '0 12px',
                  transition: 'all 0.2s ease',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                }}
              >
                <FontAwesomeIcon
                  icon={emailOrPhone.includes('@') ? faEnvelope : faMobileAlt}
                  style={{ color: '#94A3B8', fontSize: '14px', marginRight: '10px' }}
                />
                <input
                  type="text"
                  placeholder="exemplo@email.com ou 841234567"
                  value={emailOrPhone}
                  onChange={(e) => setEmailOrPhone(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '10px 0',
                    border: 'none',
                    backgroundColor: 'transparent',
                    fontSize: '13.5px',
                    color: '#0F172A',
                    outline: 'none',
                    fontWeight: '500'
                  }}
                />
              </div>
            </div>

            {/* Campo Palavra-passe */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: '700', color: '#334155', margin: 0 }}>
                  {t('login.passwordLabel', 'Palavra-passe')}
                </label>
                <a href="#" style={{ fontSize: '12px', fontWeight: '700', color: '#8A2BE2', textDecoration: 'none' }}>
                  {t('login.forgotPassword', 'Esqueci a senha')}
                </a>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#F8FAFC',
                  border: '1.5px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '0 12px',
                  transition: 'all 0.2s ease',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.02)'
                }}
              >
                <FontAwesomeIcon icon={faLock} style={{ color: '#94A3B8', fontSize: '14px', marginRight: '10px' }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('login.passwordPlaceholder', 'A sua palavra-passe')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '10px 0',
                    border: 'none',
                    backgroundColor: 'transparent',
                    fontSize: '13.5px',
                    color: '#0F172A',
                    outline: 'none',
                    fontWeight: '500'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94A3B8',
                    cursor: 'pointer',
                    padding: '4px',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                >
                  <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} />
                </button>
              </div>
            </div>

            {/* Checkbox Lembrar-me */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                id="rememberMe"
                defaultChecked
                style={{
                  width: '15px',
                  height: '15px',
                  borderRadius: '4px',
                  accentColor: '#8A2BE2',
                  cursor: 'pointer'
                }}
              />
              <label htmlFor="rememberMe" style={{ fontSize: '12.5px', color: '#64748B', cursor: 'pointer', fontWeight: '500' }}>
                Lembrar-me neste dispositivo
              </label>
            </div>

            {/* Botão de Entrar na Conta */}
            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                padding: '11px',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #8A2BE2 0%, #6D28D9 100%)',
                color: '#FFFFFF',
                fontSize: '14px',
                fontWeight: '800',
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                boxShadow: '0 8px 20px -4px rgba(138, 43, 226, 0.4)',
                transition: 'all 0.2s ease',
                marginTop: '2px'
              }}
            >
              {loading ? (
                <>
                  <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                  {t('login.loggingIn', 'A autenticar...')}
                </>
              ) : (
                <>
                  {t('login.loginBtn', 'Entrar na Conta')} <FontAwesomeIcon icon={faArrowRight} />
                </>
              )}
            </button>
          </form>

          {/* Link para Registro */}
          <div style={{ textAlign: 'center', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #F1F5F9' }}>
            <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
              {t('login.noAccount', 'Ainda não possui uma conta?')}{' '}
              <Link to={signupClientUrl} style={{ color: '#8A2BE2', fontWeight: '800', textDecoration: 'none' }}>
                {t('login.registerHere', 'Registar-se aqui')}
              </Link>
            </p>
          </div>

          {/* SEÇÃO DOWNLOAD DOS APLICATIVOS GOOGLE PLAY & WEB (PWA) */}
          <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #E2E8F0', textAlign: 'center' }}>
            <div style={{ fontSize: '12px', fontWeight: '700', color: '#0F172A', marginBottom: '8px' }}>
              {t('login.downloadPlay', 'Baixe a nhiquela na Google Play')}
            </div>
            <div className="nhq-login-pill-grid">
              <a
                href="https://play.google.com/store/apps/details?id=com.mpatricio.nhiquelaa"
                target="_blank"
                rel="noopener noreferrer"
                className="nhq-login-pill nhq-login-pill--dark"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}>
                  <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L18.81,13.97C19.46,13.6 19.46,12.4 18.81,12.03L16.81,10.88L14.83,12.86L16.81,15.12M4.6,1.44L14.12,10.96L12,13.08L4.6,1.44M4.6,22.56L12,10.92L14.12,13.04L4.6,22.56Z"/>
                </svg>
                <span>{t('login.clientApp', 'App Cliente')}</span>
              </a>

              <a
                href="https://play.google.com/store/apps/details?id=com.mpatricio.nhiquelap"
                target="_blank"
                rel="noopener noreferrer"
                className="nhq-login-pill nhq-login-pill--outline"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}>
                  <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L18.81,13.97C19.46,13.6 19.46,12.4 18.81,12.03L16.81,10.88L14.83,12.86L16.81,15.12M4.6,1.44L14.12,10.96L12,13.08L4.6,1.44M4.6,22.56L12,10.92L14.12,13.04L4.6,22.56Z"/>
                </svg>
                <span>{t('login.supplierApp', 'App Fornecedor')}</span>
              </a>

              <a
                href="https://play.google.com/store/apps/details?id=com.nhiquela.driver"
                target="_blank"
                rel="noopener noreferrer"
                className="nhq-login-pill nhq-login-pill--outline"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ flexShrink: 0 }}>
                  <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L18.81,13.97C19.46,13.6 19.46,12.4 18.81,12.03L16.81,10.88L14.83,12.86L16.81,15.12M4.6,1.44L14.12,10.96L12,13.08L4.6,1.44M4.6,22.56L12,10.92L14.12,13.04L4.6,22.56Z"/>
                </svg>
                <span>{t('login.driverApp', 'App Motorista')}</span>
              </a>
            </div>

            <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '10px', marginBottom: '6px', fontWeight: 700 }}>
              {t('login.accessWebPwa', 'Ou aceda diretamente via Web (PWA)')}
            </div>
            <div className="nhq-login-pill-grid">
              <a
                href="https://cliente.nhiquelaservicos.com"
                target="_blank"
                rel="noopener noreferrer"
                className="nhq-login-pill"
                style={{
                  color: '#7F00FF',
                  backgroundColor: '#FAF5FF',
                  border: '1px solid rgba(127, 0, 255, 0.25)'
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                <span>{t('login.clientPwa', 'Web Cliente')}</span>
              </a>

              <a
                href="https://fornecedor.nhiquelaservicos.com"
                target="_blank"
                rel="noopener noreferrer"
                className="nhq-login-pill"
                style={{
                  color: '#059669',
                  backgroundColor: '#F0FDF4',
                  border: '1px solid rgba(16, 185, 129, 0.28)'
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                <span>{t('login.supplierPwa', 'Web Fornecedor')}</span>
              </a>

              <a
                href="https://motorista.nhiquelaservicos.com"
                target="_blank"
                rel="noopener noreferrer"
                className="nhq-login-pill"
                style={{
                  color: '#2563EB',
                  backgroundColor: '#EFF6FF',
                  border: '1px solid rgba(37, 99, 235, 0.25)'
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                <span>{t('login.driverPwa', 'Web Motorista')}</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DE REDEFINIÇÃO OBRIGATÓRIA DE PALAVRA-PASSE NO PRIMEIRO ACESSO */}
      {showPasswordChangeModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '24px',
              maxWidth: '480px',
              width: '100%',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
            }}
          >
            {/* Header com Gradiente */}
            <div
              style={{
                background: 'linear-gradient(135deg, #1E1B4B 0%, #7F00FF 100%)',
                padding: '28px 24px',
                color: '#FFFFFF',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '16px',
                  backgroundColor: 'rgba(255, 255, 255, 0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '24px',
                  margin: '0 auto 12px',
                  color: '#FFFFFF',
                }}
              >
                <FontAwesomeIcon icon={faLock} />
              </div>
              <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '800' }}>
                Definir Nova Palavra-passe
              </h3>
              <p style={{ margin: '6px 0 0', fontSize: '13px', color: '#E2E8F0', lineHeight: '1.4' }}>
                A sua palavra-passe foi redefinida para o padrão. Defina uma nova palavra-passe pessoal para continuar.
              </p>
            </div>

            {/* Formulário */}
            <form onSubmit={handlePasswordChangeSubmit} style={{ padding: '24px 28px' }}>
              {/* Nova Palavra-passe */}
              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Nova Palavra-passe *
                </label>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    backgroundColor: '#F8FAFC',
                    border: '1.5px solid #E2E8F0',
                    borderRadius: '12px',
                    padding: '0 14px',
                  }}
                >
                  <FontAwesomeIcon icon={faLock} style={{ color: '#94A3B8', fontSize: '14px', marginRight: '10px' }} />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    placeholder="Mínimo 6 caracteres"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    style={{
                      width: '100%',
                      padding: '12px 0',
                      border: 'none',
                      backgroundColor: 'transparent',
                      fontSize: '14px',
                      color: '#0F172A',
                      outline: 'none',
                      fontWeight: '500',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '4px' }}
                    title={showNewPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                  >
                    <FontAwesomeIcon icon={showNewPassword ? faEyeSlash : faEye} />
                  </button>
                </div>
              </div>

              {/* Confirmar Nova Palavra-passe */}
              <div style={{ marginBottom: '22px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: '#334155', marginBottom: '6px' }}>
                  Confirmar Nova Palavra-passe *
                </label>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    backgroundColor: '#F8FAFC',
                    border: `1.5px solid ${
                      confirmNewPassword && newPassword !== confirmNewPassword ? '#EF4444' : '#E2E8F0'
                    }`,
                    borderRadius: '12px',
                    padding: '0 14px',
                  }}
                >
                  <FontAwesomeIcon icon={faShieldAlt} style={{ color: '#94A3B8', fontSize: '14px', marginRight: '10px' }} />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="Repita a nova palavra-passe"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    style={{
                      width: '100%',
                      padding: '12px 0',
                      border: 'none',
                      backgroundColor: 'transparent',
                      fontSize: '14px',
                      color: '#0F172A',
                      outline: 'none',
                      fontWeight: '500',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '4px' }}
                    title={showConfirmPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                  >
                    <FontAwesomeIcon icon={showConfirmPassword ? faEyeSlash : faEye} />
                  </button>
                </div>
                {confirmNewPassword && newPassword !== confirmNewPassword && (
                  <span style={{ fontSize: '12px', color: '#EF4444', marginTop: '4px', display: 'block', fontWeight: '600' }}>
                    As palavras-passe não coincidem.
                  </span>
                )}
              </div>

              {/* Botão de Atualização */}
              <button
                type="submit"
                disabled={passwordChangeLoading}
                style={{
                  width: '100%',
                  padding: '13px',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #7F00FF 0%, #6D28D9 100%)',
                  color: '#FFFFFF',
                  fontSize: '15px',
                  fontWeight: '800',
                  cursor: passwordChangeLoading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 8px 20px -4px rgba(127, 0, 255, 0.4)',
                }}
              >
                {passwordChangeLoading ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                    A atualizar palavra-passe...
                  </>
                ) : (
                  <>
                    Atualizar e Entrar <FontAwesomeIcon icon={faArrowRight} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
