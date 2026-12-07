import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faStore, faShoppingBag, faMobileAlt, faStar, faCheckCircle,
  faMapMarkerAlt, faWallet, faListCheck, faMap, faTruck, faChevronLeft, faChevronRight,
  faArrowRight, faUtensils, faBox, faGasPump, faWrench, faBuilding, faHandshake,
  faQrcode, faChartLine, faShieldAlt, faTimes, faPaperPlane, faCapsules, faCar,
  faHardHat, faUsers, faPhone, faEnvelope, faSpinner, faUserTie, faGlobe
} from '@fortawesome/free-solid-svg-icons';
import { SteeringWheelIcon, DriverPersonIcon } from '../components/common/CustomIcons';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import LanguageSelector from '../components/LanguageSelector';
import api from '../api';
import './LandingPagePremium.css';

export default function LandingPage() {
  const { t } = useTranslation();

  const logisticsSlides = useMemo(() => [
    {
      id: 'freightliners',
      title: t('landing.trucksAndCargo', 'Camiões & Carga'),
      subtitle: t('landing.trucksAndCargoDesc', 'Frotas articuladas de grande capacidade para o transporte de pesados com monitoramento contínuo.'),
      image: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=1200&q=80',
      tag: '',
      tagBg: '#8A2BE2',
      highlight: t('landing.longDistanceFleets', 'Frotas de Longa Distância')
    },
    {
      id: 'port_cargo',
      title: t('landing.portLogisticsTitle', 'Logística Portuária & Cargas'),
      subtitle: t('landing.portLogisticsSub', 'Operações contínuas de desembaraço e escoamento rodoviário nos Portos para contentores.'),
      image: '/images/cargasportuarias.jpg',
      tag: '',
      tagBg: '#2563EB',
      highlight: t('landing.importExport', 'Importação & Exportação')
    },
    {
      id: 'machambas',
      title: t('landing.farmCropTitle', 'Produtores nas Machambas & Escoamento Agrícola'),
      subtitle: t('landing.farmCropSub', 'Recolha direta de colheitas agrícolas rurais conectando os pequenos e grandes produtores aos mercados urbanos.'),
      image: '/images/milho.jpg',
      tag: '',
      tagBg: '#059669',
      highlight: t('landing.fieldToMarket', 'Campo ao Mercado')
    },
    {
      id: 'machinery',
      title: t('landing.fastDeliveries', 'Entregas rápidas'),
      subtitle: t('landing.fastDeliveriesDesc', 'Entrega de forma rápida e segura de produtos e serviços no seu dia a dia.'),
      image: '/images/deliver.jfif',
      tag: '',
      tagBg: '#D97706',
      highlight: t('landing.fastDeliveries', 'Entregas rápidas')
    }
  ], [t]);

  const [stats, setStats] = useState({
    provinces: 11,
    cities: 38,
    activePartners: 142
  });

  const [activeTab, setActiveTab] = useState('client');
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const heroMockupKeys = ['client', 'order', 'seller', 'driver', 'map'];
  const [heroMockupIndex, setHeroMockupIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  const [showPartnershipModal, setShowPartnershipModal] = useState(false);
  const [partnershipSubmitting, setPartnershipSubmitting] = useState(false);
  const [partnershipSuccess, setPartnershipSuccess] = useState(false);
  const [partnershipForm, setPartnershipForm] = useState({
    companyName: '',
    contactName: '',
    email: '',
    phone: '',
    productsServices: '',
    reasons: ''
  });

  const handlePartnershipSubmit = async (e) => {
    e.preventDefault();
    if (!partnershipForm.companyName.trim() || !partnershipForm.email.trim() || !partnershipForm.productsServices.trim() || !partnershipForm.reasons.trim()) {
      toast.error('Por favor, preencha todos os campos obrigatórios (*).');
      return;
    }

    setPartnershipSubmitting(true);
    try {
      const { data } = await api.post('/partners/partnership-request', partnershipForm);
      setPartnershipSuccess(true);
      toast.success(data.message || 'Proposta de parceria enviada com sucesso!');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erro ao enviar proposta de parceria. Tente novamente.');
    } finally {
      setPartnershipSubmitting(false);
    }
  };

  const handleClosePartnershipModal = () => {
    setShowPartnershipModal(false);
    setTimeout(() => {
      setPartnershipSuccess(false);
      setPartnershipForm({
        companyName: '',
        contactName: '',
        email: '',
        phone: '',
        productsServices: '',
        reasons: ''
      });
    }, 300);
  };

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setCarouselIndex((prev) => (prev + 1) % logisticsSlides.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [isPaused]);

  useEffect(() => {
    if (heroPaused) return;
    const timer = setInterval(() => {
      setHeroMockupIndex((prev) => (prev + 1) % heroMockupKeys.length);
    }, 3800);
    return () => clearInterval(timer);
  }, [heroPaused, heroMockupKeys.length]);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const { data } = await api.get('/stats/landing');
        setStats({
          provinces: data.provinces || 11,
          cities: data.cities || 38,
          activePartners: data.activePartners || 142
        });
      } catch (error) {
        // Se a API falhar, mantém os valores de fallback silenciosamente
      }
    };
    fetchStats();
  }, []);

  const mockups = useMemo(() => ({
    client: {
      title: t('landing.clientAppTitle', 'App Cliente — Catálogo de Serviços & Produtos'),
      subtitle: t('landing.clientAppSubtitle', 'Encontre profissionais, logística, mudanças e produtos num só lugar.'),
      image: '/images/mockups/client_app_services_mockup.png',
      badge: t('landing.clientAppTab', 'App Cliente'),
      badgeBg: '#7F00FF',
      bullets: [
        t('landing.clientAppBullet1', 'Acesso direto ao Catálogo de Serviços e Mercado'),
        t('landing.clientAppBullet2', 'Serviço de Logística'),
        t('landing.clientAppBullet3', 'Navegação intuitiva com acompanhamento e pagamentos')
      ]
    },
    order: {
      title: t('landing.orderTitle', 'App Cliente — Acompanhamento de Pedido'),
      subtitle: t('landing.orderSubtitle', 'Acompanhe cada etapa do seu pedido em tempo real, da aprovação do fornecedor à chegada do estafeta.'),
      image: '/images/mockups/order_detail_mockup.jpg',
      badge: t('landing.orderBadge', 'Progresso do Pedido'),
      badgeBg: '#8B5CF6',
      bullets: [
        t('landing.orderBullet1', 'Acompanhamento transparente por passos (Pendente, Aceite, Em Trânsito, Entregue)'),
        t('landing.orderBullet2', 'Notificações instantâneas em cada alteração de estado'),
        t('landing.orderBullet3', 'Confirmação direta de recepção do pedido pelo cliente')
      ]
    },
    seller: {
      title: t('landing.sellerTitle', 'App Fornecedor — Gestão de Loja'),
      subtitle: t('landing.sellerSubtitle', 'Gerencie novos pedidos, controle o stock e acompanhe as suas vendas e saldo em tempo real.'),
      image: '/images/mockups/seller_app_mockup.jpg',
      badge: t('landing.sellerBadge', 'Vendedor / Fornecedor'),
      badgeBg: '#9333EA',
      bullets: [
        t('landing.sellerBullet1', 'Saldo da Carteira Digital com crédito/débito automático'),
        t('landing.sellerBullet2', 'Aprovação e rejeição de pedidos com 1 toque'),
        t('landing.sellerBullet3', 'Opção de solicitar motorista interno ou entrega externa')
      ]
    },
    driver: {
      title: t('landing.driverTitle', 'App Motorista — Viagens & Entregas'),
      subtitle: t('landing.driverSubtitle', 'Receba solicitações de entregas com 1 toque e gira os seus ganhos diários na sua carteira.'),
      image: '/images/mockups/driver_app_mockup.jpg',
      badge: t('landing.driverBadge', 'Motorista / Entregador'),
      badgeBg: '#10B981',
      bullets: [
        t('landing.driverBullet1', 'Alternador Online/Offline simples e intuitivo'),
        t('landing.driverBullet2', 'Histórico de viagens e ganhos diários detalhados'),
        t('landing.driverBullet3', 'Aceitação imediata de corridas com alerta sonoro')
      ]
    },
    map: {
      title: t('landing.mapTitle', 'Navegação GPS & Trajeto em Tempo Real'),
      subtitle: t('landing.mapSubtitle', 'Navegação integrada com mapas interativos e geolocalização exata de partida e chegada.'),
      image: '/images/mockups/driver_map_mockup.jpg',
      badge: t('landing.mapBadge', 'GPS & Trajeto'),
      badgeBg: '#3B82F6',
      bullets: [
        t('landing.mapBullet1', 'Mapa vetorial com visualização 3D da rota'),
        t('landing.mapBullet2', 'Cálculo de distância e tempo estimado de chegada (ETA)'),
        t('landing.mapBullet3', 'Sincronização ao vivo entre Cliente, Vendedor e Motorista')
      ]
    }
  }), [t]);

  const currentMockup = mockups[activeTab];

  const renderHighlightedBrand = (text, highlightClass = 'nhq-brand-gradient', fallbackSuffix = '') => {
    const safeText = String(text || '');
    if (!/nhiquela/i.test(safeText)) {
      return (
        <>
          {safeText}
          {fallbackSuffix ? (
            <>
              {' '}
              <span className={highlightClass}>{fallbackSuffix}</span>
            </>
          ) : null}
        </>
      );
    }
    const parts = safeText.split(/(nhiquela[?.]?)/i);
    return parts.map((part, idx) =>
      /^nhiquela[?.]?$/i.test(part) ? (
        <span key={idx} className={highlightClass}>
          {part}
        </span>
      ) : (
        <span key={idx}>{part}</span>
      )
    );
  };

  return (
    <div className="nhiquela-landing-root min-vh-100 position-relative">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&display=swap');
        
        .nhiquela-landing-root {
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          color: #0F172A;
          background-color: #F8FAFC;
          overflow-x: hidden;
          letter-spacing: -0.2px;
        }
        
        .navbar-glass-sticky {
          background: rgba(255, 255, 255, 0.92) !important;
          backdrop-filter: blur(20px) saturate(180%);
          -webkit-backdrop-filter: blur(20px) saturate(180%);
          border-bottom: 1px solid rgba(226, 232, 240, 0.85);
          box-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.03);
        }

        .corporate-badge-pill {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 6px 16px;
          border-radius: 9999px;
          font-size: 0.82rem;
          font-weight: 700;
          letter-spacing: 0.3px;
          text-transform: uppercase;
        }

        .gradient-text-purple {
          background: linear-gradient(135deg, #6D28D9 0%, #2563EB 100%);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .card-corporate-pro {
          background: #FFFFFF !important;
          border: 1px solid #E2E8F0 !important;
          box-shadow: 0 4px 20px -2px rgba(15, 23, 42, 0.04) !important;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
        }
        .card-corporate-pro:hover {
          transform: translateY(-6px) !important;
          box-shadow: 0 20px 40px -12px rgba(15, 23, 42, 0.12) !important;
          border-color: rgba(109, 40, 217, 0.3) !important;
        }

        .btn-corporate-primary {
          background: linear-gradient(135deg, #6D28D9 0%, #4F46E5 100%) !important;
          color: #FFFFFF !important;
          box-shadow: 0 10px 25px -5px rgba(109, 40, 217, 0.4);
          border: 1px solid rgba(255, 255, 255, 0.2) !important;
          transition: all 0.25s ease !important;
        }
        .btn-corporate-primary:hover {
          transform: translateY(-2px) !important;
          box-shadow: 0 14px 32px -5px rgba(109, 40, 217, 0.55) !important;
          color: #FFFFFF !important;
        }

        .btn-corporate-outline {
          background: #FFFFFF !important;
          color: #0F172A !important;
          border: 1.5px solid #CBD5E1 !important;
          box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04) !important;
          transition: all 0.25s ease !important;
        }
        .btn-corporate-outline:hover {
          background: #F8FAFC !important;
          border-color: #0F172A !important;
          transform: translateY(-2px) !important;
        }

        .badge-soft-purple {
          background-color: #F3E8FF !important;
          color: #6D28D9 !important;
          border: 1px solid rgba(109, 40, 217, 0.2) !important;
        }
      `}</style>

      {/* Top Banner Corporativo de Anúncios B2B */}
      <div style={{ background: '#0F172A', color: '#94A3B8', fontSize: '0.82rem', padding: '8px 0', borderBottom: '1px solid #1E293B' }}>
        <div className="container d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <span style={{ color: '#E2E8F0', fontWeight: '500' }}>
              {t('banner.tagline', 'Plataforma integrada de entregas, mobilidade e transporte corporativo em Moçambique.')}
            </span>
          </div>
          <div className="d-flex align-items-center gap-3">
            <button
              type="button"
              onClick={() => setShowPartnershipModal(true)}
              className="btn btn-link text-decoration-none d-flex align-items-center gap-1 p-0 border-0"
              style={{ color: '#CBD5E1', cursor: 'pointer', fontSize: '0.78rem', fontWeight: '500' }}
            >
              <FontAwesomeIcon icon={faEnvelope} style={{ fontSize: '10px' }} />
              <span>{t('banner.contactPartnerships', 'Contactar para parcerias')}</span>
            </button>
            <LanguageSelector variant="dark" />
          </div>
        </div>
      </div>

      {/* Navbar Institucional Glassmorphism */}
      <nav className="navbar navbar-expand-lg navbar-light py-3 sticky-top navbar-glass-sticky">
        <div className="container">
          <Link className="text-decoration-none" to="/">
            <h3 className="m-0 text-dark fw-extrabold" style={{ letterSpacing: '-1.2px', fontSize: '1.75rem' }}>nhiquela<span style={{ color: '#6D28D9' }}>.</span></h3>
          </Link>
          <div className="d-flex align-items-center gap-2">
            <Link to="/shop" className="btn btn-corporate-outline rounded-pill px-4 py-2 fw-bold small transition-all d-flex align-items-center gap-2">
              <FontAwesomeIcon icon={faShoppingBag} />
              <span>{t('nav.marketplace', 'Marketplace')}</span>
            </Link>
            <Link to="/login" className="btn btn-corporate-primary rounded-pill px-4 py-2 fw-bold small d-flex align-items-center gap-2">
              <span>{t('nav.enter', 'Entrar')}</span>
              <FontAwesomeIcon icon={faArrowRight} style={{ fontSize: '12px' }} />
            </Link>
          </div>
        </div>
      </nav>

      {/* SEÇÃO CORPORATIVA: LOGÍSTICA PESADA & CARROSSEL (PRIMEIRA NA PÁGINA) */}
      <div style={{ backgroundColor: '#F1F5F9', color: '#0F172A', padding: '50px 0 0 0', position: 'relative', overflow: 'hidden' }}>
        {/* Luzes decorativas */}
        <div style={{ position: 'absolute', top: 0, right: 0, width: '450px', height: '450px', background: 'radial-gradient(circle, rgba(138, 43, 226, 0.08) 0%, rgba(0,0,0,0) 70%)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, width: '450px', height: '450px', background: 'radial-gradient(circle, rgba(59, 130, 246, 0.08) 0%, rgba(0,0,0,0) 70%)', pointerEvents: 'none' }} />

        {/* Título & Cabeçalho da Seção em Container */}
        <div className="container position-relative mb-4" style={{ zIndex: 2 }}>
          <div className="text-center">

            <h2 className="display-5 fw-extrabold mb-3" style={{ letterSpacing: '-1.5px', color: '#0F172A' }}>
              {t('landing.heroTitle', 'Conectamos a Cadeia de Suprimentos de Moçambique')}
            </h2>
            <p className="lead mx-auto mb-0" style={{ maxWidth: '820px', color: '#475569', fontSize: '1.15rem', lineHeight: '1.6' }}>
              {t('landing.heroSubtitle', 'Da machamba à cidade. Do físico ao digital. A nhiquela conecta produtos, negócios e pessoas.')}
            </p>
          </div>
        </div>

        {/* CARROSSEL PONTA A PONTA (EDGE-TO-EDGE FULL WIDTH) */}
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          style={{
            position: 'relative',
            width: '100%',
            overflow: 'hidden',
            backgroundColor: '#1E293B'
          }}
        >
          {/* CONTAINER DOS SLIDES - FULL WIDTH */}
          <div style={{ position: 'relative', minHeight: '480px', display: 'flex', alignItems: 'center', width: '100%' }}>
            {/* IMAGEM DE FUNDO DO SLIDE ATUAL (PONTA A PONTA) */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url(${logisticsSlides[carouselIndex].image})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                transition: 'all 0.6s ease-in-out',
                filter: 'brightness(0.42)',
                width: '100%'
              }}
            />

            {/* CONTEÚDO DO SLIDE CENTRALIZADO */}
            <div className="container p-4 p-md-5 position-relative" style={{ zIndex: 3 }}>
              <div style={{ maxWidth: '850px' }}>
                <span
                  className="badge px-3 py-2 rounded-pill fw-bold mb-3 shadow"
                  style={{ backgroundColor: logisticsSlides[carouselIndex].tagBg, color: '#FFFFFF', fontSize: '13px' }}
                >
                  {logisticsSlides[carouselIndex].tag}
                </span>

                <h2 className="display-6 fw-extrabold text-white mb-3" style={{ letterSpacing: '-0.5px' }}>
                  {logisticsSlides[carouselIndex].title}
                </h2>

                <p className="fs-5 text-slate-200 mb-4" style={{ color: '#E2E8F0', lineHeight: '1.6', maxWidth: '750px' }}>
                  {logisticsSlides[carouselIndex].subtitle}
                </p>

                <div className="d-flex flex-wrap gap-3 align-items-center pt-2">

                  <span className="badge px-3 py-2 rounded-pill fw-semibold" style={{ backgroundColor: 'rgba(255, 255, 255, 0.15)', backdropFilter: 'blur(6px)', color: '#FFFFFF' }}>
                    <FontAwesomeIcon icon={faTruck} className="me-2" /> {logisticsSlides[carouselIndex].highlight}
                  </span>
                </div>
              </div>
            </div>

            {/* BOTÃO ANTERIOR */}
            <button
              type="button"
              onClick={() => setCarouselIndex((prev) => (prev - 1 + logisticsSlides.length) % logisticsSlides.length)}
              style={{
                position: 'absolute',
                left: '24px',
                zIndex: 4,
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '18px'
              }}
            >
              <FontAwesomeIcon icon={faChevronLeft} />
            </button>

            {/* BOTÃO SEGUINTE */}
            <button
              type="button"
              onClick={() => setCarouselIndex((prev) => (prev + 1) % logisticsSlides.length)}
              style={{
                position: 'absolute',
                right: '24px',
                zIndex: 4,
                width: '52px',
                height: '52px',
                borderRadius: '50%',
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '18px'
              }}
            >
              <FontAwesomeIcon icon={faChevronRight} />
            </button>
          </div>

          {/* BARRA DE BOTÕES/ABAS DOS SERVIÇOS (PONTA A PONTA) */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              padding: '16px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              flexWrap: 'wrap',
              borderTop: '1px solid #E2E8F0',
              width: '100%'
            }}
          >
            {logisticsSlides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setCarouselIndex(idx)}
                style={{
                  backgroundColor: idx === carouselIndex ? slide.tagBg : '#F1F5F9',
                  color: idx === carouselIndex ? '#FFFFFF' : '#475569',
                  border: 'none',
                  borderRadius: '20px',
                  padding: '8px 20px',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  transition: 'all 0.3s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: idx === carouselIndex ? '#FFFFFF' : '#94A3B8' }} />
                {slide.tag}
              </button>
            ))}
          </div>
        </div>
      </div>



      {/* ========================================================================= */}
      {/* 2. "O QUE POSSO FAZER COM A NHIQUELA?" — O ECOSSISTEMA COMPLETO           */}
      {/* ========================================================================= */}
      <section className="nhq-eco-section">
        <div className="container position-relative" style={{ zIndex: 2 }}>
          <div className="nhq-section-header">
            <span className="nhq-eyebrow">
              <span className="nhq-eyebrow-dot" />
              <span>{t('landing.ecoEyebrow', 'Ecossistema Completo')}</span>
            </span>
            <h2 className="nhq-section-title">
              {renderHighlightedBrand(
                t('landing.whatCanIDo', 'O que posso fazer com a'),
                'nhq-brand-gradient',
                'nhiquela?'
              )}
            </h2>
            <p className="nhq-section-subtitle">
              {t('landing.whatCanIDoDesc', 'Conectamos todas as suas necessidades do dia a dia num único ecossistema digital inteligente, rápido e confiável em Moçambique.')}
            </p>
          </div>

          <div className="row g-4 justify-content-center">
            {/* 🛍️ COMPRAR */}
            <div className="col-12 col-md-6 col-lg-4">
              <div className="nhq-eco-card nhq-eco-card--purple">
                <div className="nhq-eco-head">
                  <div className="nhq-eco-identity">
                    <div className="nhq-eco-icon">
                      <FontAwesomeIcon icon={faShoppingBag} size="lg" />
                    </div>
                    <div>
                      <h4 className="nhq-eco-title">{t('landing.buy', 'Comprar')}</h4>
                      <span className="nhq-eco-subtag">{t('landing.marketAndStores', 'Mercado & Lojas')}</span>
                    </div>
                  </div>
                  <Link to="/shop" className="nhq-eco-arrow" aria-label={t('nav.marketplace', 'Marketplace')}>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
                <p className="nhq-eco-desc">
                  {t('landing.marketAndStoresDesc', 'Produtos de lojas e estabelecimentos de parceiros confiáveis.')}
                </p>
                <div className="nhq-eco-chips">
                  <span className="nhq-eco-chip">{t('landing.requestOrder', 'Solicitar pedido')}</span>
                  <span className="nhq-eco-chip">{t('landing.buyProducts', 'Compra de produtos')}</span>
                </div>
              </div>
            </div>

            {/* 📦 ENVIAR */}
            <div className="col-12 col-md-6 col-lg-4">
              <div className="nhq-eco-card nhq-eco-card--blue">
                <div className="nhq-eco-head">
                  <div className="nhq-eco-identity">
                    <div className="nhq-eco-icon">
                      <FontAwesomeIcon icon={faBox} size="lg" />
                    </div>
                    <div>
                      <h4 className="nhq-eco-title">{t('landing.send', 'Enviar')}</h4>
                      <span className="nhq-eco-subtag">{t('landing.expressParcels', 'Encomendas Expressas')}</span>
                    </div>
                  </div>
                  <Link to="/shop" className="nhq-eco-arrow" aria-label={t('nav.marketplace', 'Marketplace')}>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
                <p className="nhq-eco-desc">
                  {t('landing.expressParcelsDesc', 'Documentos, encomendas e mercadorias com envio seguro.')}
                </p>
                <div className="nhq-eco-chips">
                  <span className="nhq-eco-chip">{t('landing.documents', '📄 Documentos')}</span>
                  <span className="nhq-eco-chip">{t('landing.fastParcels', '✉️ Encomendas rápidas')}</span>
                </div>
              </div>
            </div>

            {/* 🚚 TRANSPORTAR */}
            <div className="col-12 col-md-6 col-lg-4">
              <div className="nhq-eco-card nhq-eco-card--slate">
                <div className="nhq-eco-head">
                  <div className="nhq-eco-identity">
                    <div className="nhq-eco-icon">
                      <FontAwesomeIcon icon={faTruck} size="lg" />
                    </div>
                    <div>
                      <h4 className="nhq-eco-title">{t('landing.transport', 'Transportar')}</h4>
                      <span className="nhq-eco-subtag">{t('landing.freightLogistics', 'Fretes & Logística')}</span>
                    </div>
                  </div>
                  <Link to="/shop" className="nhq-eco-arrow" aria-label={t('nav.marketplace', 'Marketplace')}>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
                <p className="nhq-eco-desc">
                  {t('landing.freightLogisticsDesc', 'Carga, mudanças e materiais corporativos ou residenciais.')}
                </p>
                <div className="nhq-eco-chips">
                  <span className="nhq-eco-chip">{t('landing.relocations', '📦 Mudanças')}</span>
                  <span className="nhq-eco-chip">{t('landing.heavyFreight', '🚛 Cargas pesadas')}</span>
                </div>
              </div>
            </div>

            {/* 🏍️ MOBILIDADE */}
            <div className="col-12 col-md-6 col-lg-6">
              <div className="nhq-eco-card nhq-eco-card--emerald">
                <div className="nhq-eco-head">
                  <div className="nhq-eco-identity">
                    <div className="nhq-eco-icon">
                      <SteeringWheelIcon size={26} color="#FFFFFF" />
                    </div>
                    <div>
                      <h4 className="nhq-eco-title">{t('landing.mobility', 'Mobilidade')}</h4>
                      <span className="nhq-eco-subtag">{t('landing.urbanTransport', 'Transporte Urbano')}</span>
                    </div>
                  </div>
                  <Link to="/shop" className="nhq-eco-arrow" aria-label={t('nav.marketplace', 'Marketplace')}>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
                <p className="nhq-eco-desc">
                  {t('landing.urbanTransportDesc', 'Moto-táxi, transporte rápido de passageiros e outros serviços de mobilidade.')}
                </p>
                <div className="nhq-eco-chips">
                  <span className="nhq-eco-chip">{t('landing.motoTaxi', '🛵 Moto-Táxi')}</span>
                  <span className="nhq-eco-chip">{t('landing.fastCommute', 'Deslocação Rápida')}</span>
                </div>
              </div>
            </div>

            {/* ⛽ SERVIÇOS */}
            <div className="col-12 col-md-6 col-lg-6">
              <div className="nhq-eco-card nhq-eco-card--amber">
                <div className="nhq-eco-head">
                  <div className="nhq-eco-identity">
                    <div className="nhq-eco-icon">
                      <FontAwesomeIcon icon={faGasPump} size="lg" />
                    </div>
                    <div>
                      <h4 className="nhq-eco-title">{t('landing.services', 'Serviços')}</h4>
                      <span className="nhq-eco-subtag">{t('landing.assistance247', 'Assistência 24/7')}</span>
                    </div>
                  </div>
                  <Link to="/shop" className="nhq-eco-arrow" aria-label={t('nav.marketplace', 'Marketplace')}>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
                <p className="nhq-eco-desc">
                  {t('landing.assistance247Desc', 'Reboque, aluguer de viaturas e outros serviços de suporte na estrada.')}
                </p>
                <div className="nhq-eco-chips">
                  <span className="nhq-eco-chip">{t('landing.towing', 'Reboque')}</span>
                  <span className="nhq-eco-chip">{t('landing.carRental', 'Aluguer de Viaturas')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ECOSSISTEMA MOCKUP SHOWCASE SECTION (OBSIDIAN DARK GLASS) */}
      <section className="nhq-showcase-section">
        <div className="nhq-showcase-grid-bg" />
        <div className="nhq-showcase-orb nhq-showcase-orb--purple" />
        <div className="nhq-showcase-orb nhq-showcase-orb--blue" />

        <div className="container position-relative" style={{ zIndex: 2 }}>
          <div className="nhq-section-header mb-4">
            <span className="nhq-eyebrow nhq-eyebrow--dark">
              <span className="nhq-eyebrow-dot" />
              <span>{t('landing.showcaseEyebrow', 'Plataforma Sincronizada')}</span>
            </span>
            <h2 className="nhq-section-title nhq-section-title--light">
              {t('landing.showcaseTitle', 'Uma plataforma que conecta soluções em perfeita sintonia.')}
            </h2>
            <p className="nhq-section-subtitle nhq-section-subtitle--light">
              {t('landing.showcaseSubtitle', 'Explore como o Cliente navega e solicita serviços, o Fornecedor faz a gestão completa do negócio e o Motorista realiza as entregas com rastreamento GPS ativo em tempo real.')}
            </p>

            {/* BARRA DE SELEÇÃO DE ABAS INTERATIVAS */}
            <div className="nhq-tab-dock-wrap">
              <div className="nhq-tab-dock">
                {[
                  { id: 'client', label: t('landing.clientAppServicesTab', 'App Cliente (Serviços)'), icon: faShoppingBag, activeBg: '#7F00FF' },
                  { id: 'order', label: t('landing.trackOrderTab', 'Acompanhar Pedido'), icon: faListCheck, activeBg: '#8B5CF6' },
                  { id: 'seller', label: t('landing.supplierAppTab', 'App Fornecedor'), icon: faStore, activeBg: '#10B981' },
                  { id: 'driver', label: t('landing.driverAppTab', 'App Motorista'), customIcon: <SteeringWheelIcon size={17} color="currentColor" />, activeBg: '#059669' },
                  { id: 'map', label: t('landing.gpsRouteTab', 'Trajeto GPS'), icon: faMap, activeBg: '#2563EB' }
                ].map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`nhq-tab-btn ${isActive ? 'is-active' : ''}`}
                      style={{ '--tab-color': tab.activeBg }}
                    >
                      {tab.customIcon ? tab.customIcon : <FontAwesomeIcon icon={tab.icon} />}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* DISPLAY CARD PRINCIPAL DA APLICAÇÃO */}
          <div className="nhq-stage-card mt-4">
            <div className="row align-items-center g-5">
              {/* COLUNA ESQUERDA: MOCKUP EM MOLDURA METÁLICA */}
              <div className="col-lg-5">
                <div className="nhq-phone-stage">
                  <div
                    className="nhq-phone-aura"
                    style={{ backgroundColor: currentMockup.badgeBg || '#7F00FF' }}
                  />
                  <div className="nhq-phone-frame">
                    <div className="nhq-phone-notch" />
                    <div className="nhq-phone-screen">
                      <img
                        src={currentMockup.image}
                        alt={currentMockup.title}
                        className="img-fluid"
                        style={{ maxHeight: '460px', width: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=600&q=80';
                        }}
                      />
                      <span
                        className="nhq-phone-badge"
                        style={{ backgroundColor: currentMockup.badgeBg || '#7F00FF' }}
                      >
                        {currentMockup.badge}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* COLUNA DIREITA: DETALHES & DESTAQUES TÉCNICOS */}
              <div className="col-lg-7">
                <h3 className="nhq-stage-title">{currentMockup.title}</h3>
                <p className="nhq-stage-subtitle">{currentMockup.subtitle}</p>

                <div className="d-flex flex-column gap-3 mb-4">
                  {currentMockup.bullets.map((bullet, idx) => (
                    <div key={idx} className="nhq-feature-row">
                      <div className="nhq-feature-check">
                        <FontAwesomeIcon icon={faCheckCircle} />
                      </div>
                      <span className="nhq-feature-text">{bullet}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-2">
                  <Link to="/shop" className="nhq-cta-glow-btn">
                    <span>{t('landing.exploreMarketplace', 'Explorar no Marketplace')}</span>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>



      {/* SEÇÃO CTA MULTI-FUNIL PREMIUM: JUNTE-SE À NHIQUELA */}
      <section className="nhq-join-section">
        <div className="container position-relative" style={{ zIndex: 2 }}>
          <div className="nhq-section-header">
            <span className="nhq-eyebrow">
              <span className="nhq-eyebrow-dot" />
              <span>{t('landing.joinEyebrow', 'Perfis do Ecossistema')}</span>
            </span>
            <h2 className="nhq-section-title">
              {renderHighlightedBrand(
                t('landing.joinTitle', 'Junte-se à nhiquela.'),
                'nhq-brand-gradient'
              )}
            </h2>
            <p className="nhq-section-subtitle">
              {t('landing.joinSubtitle', 'Escolha o seu perfil de utilização e descubra como a nossa plataforma integrada transforma o seu negócio, os seus ganhos e a sua conveniência diária.')}
            </p>
          </div>

          <div className="row g-4 justify-content-center">
            {/* CARD 1: PARA FORNECEDORES */}
            <div className="col-12 col-md-4">
              <div className="nhq-role-card nhq-role-card--purple">
                <div className="nhq-role-icon-wrap">
                  <FontAwesomeIcon icon={faStore} size="2x" />
                </div>
                <span className="nhq-role-tag">{t('landing.roleSuppliersTag', 'Lojas & Empresas')}</span>
                <h3 className="nhq-role-title">{t('landing.forSuppliers', 'Para Fornecedores')}</h3>
                <p className="nhq-role-desc">
                  {t('landing.forSuppliersDesc', 'Multiplique as suas vendas. Exponha os seus produtos a milhares de clientes sem pagar custos fixos de plataforma.')}
                </p>
                <div className="nhq-role-footer">
                  <Link to="/signup?type=seller" className="nhq-role-btn">
                    <span>{t('landing.createFreeStore', 'Criar Loja Grátis')}</span>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
              </div>
            </div>

            {/* CARD 2: PARA MOTORISTAS */}
            <div className="col-12 col-md-4">
              <div className="nhq-role-card nhq-role-card--emerald">
                <div className="nhq-role-icon-wrap">
                  <SteeringWheelIcon size={34} color="#FFFFFF" />
                </div>
                <span className="nhq-role-tag">{t('landing.roleDriversTag', 'Estafetas & Cargas')}</span>
                <h3 className="nhq-role-title">{t('landing.forDrivers', 'Para Motoristas')}</h3>
                <p className="nhq-role-desc">
                  {t('landing.forDriversDesc', 'Seja seu próprio chefe. Faça entregas com a Nhiquela e receba os seus ganhos diretamente na sua carteira.')}
                </p>
                <div className="nhq-role-footer">
                  <Link to="/signup?type=driver" className="nhq-role-btn">
                    <span>{t('landing.beADriver', 'Seja um Motorista')}</span>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
              </div>
            </div>

            {/* CARD 3: PARA CLIENTES */}
            <div className="col-12 col-md-4">
              <div className="nhq-role-card nhq-role-card--blue">
                <div className="nhq-role-icon-wrap">
                  <FontAwesomeIcon icon={faShoppingBag} size="2x" />
                </div>
                <span className="nhq-role-tag">{t('landing.roleCustomersTag', 'Compras & Entregas')}</span>
                <h3 className="nhq-role-title">{t('landing.forCustomers', 'Para Clientes')}</h3>
                <p className="nhq-role-desc">
                  {t('landing.forCustomersDesc', 'Tudo o que você precisa, onde quer que você esteja. Pague fácil via M-Pesa e e-Mola.')}
                </p>
                <div className="nhq-role-footer">
                  <Link to="/shop" className="nhq-role-btn">
                    <span>{t('landing.exploreCatalog', 'Explorar Catálogo')}</span>
                    <FontAwesomeIcon icon={faArrowRight} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 10. SEÇÃO MOBILE APP + GOOGLE PLAY & QR CODES (CORPORATE HIGH-TECH)       */}
      {/* ========================================================================= */}
      <section className="nhq-mobile-section">
        <div className="container position-relative" style={{ zIndex: 2 }}>
          <div className="nhq-section-header">
            <span className="nhq-eyebrow">
              <span className="nhq-eyebrow-dot" />
              <span>{t('landing.mobileEyebrow', 'Aplicações Móveis & Web (PWA)')}</span>
            </span>
            <h2 className="nhq-section-title">
              {renderHighlightedBrand(
                t('landing.onYourPhoneTitle', 'A nhiquela está no seu telemóvel.'),
                'nhq-brand-gradient'
              )}
            </h2>
            <p className="nhq-section-subtitle">
              {t('landing.onYourPhoneSubtitle', 'Faça download na Google Play Store, escaneie o QR Code ou aceda diretamente via Web (PWA) a partir de qualquer dispositivo.')}
            </p>
          </div>

          <div className="row g-4 justify-content-center">
            {/* APP CLIENTE & MARKETPLACE */}
            <div className="col-12 col-md-4">
              <div className="nhq-app-card nhq-app-card--purple">
                <div className="nhq-app-icon">
                  <FontAwesomeIcon icon={faShoppingBag} size="xl" />
                </div>
                <h4 className="nhq-app-title">{t('landing.clientMarketplace', 'Cliente & Mercado')}</h4>
                <p className="nhq-app-desc">
                  {t('landing.clientMarketplaceDesc', 'Compre produtos, solicite entregas, transporte e acompanhe o seu pedido ao vivo.')}
                </p>

                <div className="nhq-qr-box">
                  <div className="nhq-qr-scanner">
                    <span className="nhq-qr-corner nhq-qr-corner--tl" />
                    <span className="nhq-qr-corner nhq-qr-corner--tr" />
                    <span className="nhq-qr-corner nhq-qr-corner--bl" />
                    <span className="nhq-qr-corner nhq-qr-corner--br" />
                    <img
                      src="https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https://play.google.com/store/apps/details?id=com.mpatricio.nhiquelaa"
                      alt="QR Code App Cliente"
                      className="img-fluid rounded-2"
                      style={{ width: '140px', height: '140px', display: 'block' }}
                    />
                  </div>
                  <div className="nhq-scan-pill">
                    <FontAwesomeIcon icon={faQrcode} />
                    <span>{t('landing.pointCamera', 'Apontar Câmara')}</span>
                  </div>
                </div>

                <div className="nhq-app-actions">
                  <a
                    href="https://play.google.com/store/apps/details?id=com.mpatricio.nhiquelaa"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nhq-play-btn"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L18.81,13.97C19.46,13.6 19.46,12.4 18.81,12.03L16.81,10.88L14.83,12.86L16.81,15.12M4.6,1.44L14.12,10.96L12,13.08L4.6,1.44M4.6,22.56L12,10.92L14.12,13.04L4.6,22.56Z" />
                    </svg>
                    <div className="nhq-play-label">
                      <span className="nhq-play-caption">{t('landing.availableOn', 'Disponível na')}</span>
                      <span className="nhq-play-store">Google Play</span>
                    </div>
                  </a>

                  <a
                    href="https://cliente.nhiquelaservicos.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nhq-pwa-btn"
                  >
                    <span className="nhq-pwa-icon">
                      <FontAwesomeIcon icon={faGlobe} />
                    </span>
                    <div className="nhq-pwa-label">
                      <span className="nhq-pwa-caption">{t('landing.accessWebPwa', 'Aceder via Web (PWA)')}</span>
                      <span className="nhq-pwa-domain">cliente.nhiquelaservicos.com</span>
                    </div>
                    <FontAwesomeIcon icon={faArrowRight} className="nhq-pwa-arrow" />
                  </a>
                </div>
              </div>
            </div>

            {/* APP FORNECEDOR / LOJA */}
            <div className="col-12 col-md-4">
              <div className="nhq-app-card nhq-app-card--emerald">
                <div className="nhq-app-icon">
                  <FontAwesomeIcon icon={faStore} size="xl" />
                </div>
                <h4 className="nhq-app-title">{t('landing.supplier', 'Fornecedor')}</h4>
                <p className="nhq-app-desc">
                  {t('landing.supplierDesc', 'Gerencie a sua loja, aceite novos pedidos, controle stock e acompanhe relatórios.')}
                </p>

                <div className="nhq-qr-box">
                  <div className="nhq-qr-scanner">
                    <span className="nhq-qr-corner nhq-qr-corner--tl" />
                    <span className="nhq-qr-corner nhq-qr-corner--tr" />
                    <span className="nhq-qr-corner nhq-qr-corner--bl" />
                    <span className="nhq-qr-corner nhq-qr-corner--br" />
                    <img
                      src="https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https://play.google.com/store/apps/details?id=com.mpatricio.nhiquelap"
                      alt="QR Code App Fornecedor"
                      className="img-fluid rounded-2"
                      style={{ width: '140px', height: '140px', display: 'block' }}
                    />
                  </div>
                  <div className="nhq-scan-pill">
                    <FontAwesomeIcon icon={faQrcode} />
                    <span>{t('landing.pointCamera', 'Apontar Câmara')}</span>
                  </div>
                </div>

                <div className="nhq-app-actions">
                  <a
                    href="https://play.google.com/store/apps/details?id=com.mpatricio.nhiquelap"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nhq-play-btn"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L18.81,13.97C19.46,13.6 19.46,12.4 18.81,12.03L16.81,10.88L14.83,12.86L16.81,15.12M4.6,1.44L14.12,10.96L12,13.08L4.6,1.44M4.6,22.56L12,10.92L14.12,13.04L4.6,22.56Z" />
                    </svg>
                    <div className="nhq-play-label">
                      <span className="nhq-play-caption">{t('landing.availableOn', 'Disponível na')}</span>
                      <span className="nhq-play-store">Google Play</span>
                    </div>
                  </a>

                  <a
                    href="https://fornecedor.nhiquelaservicos.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nhq-pwa-btn"
                  >
                    <span className="nhq-pwa-icon">
                      <FontAwesomeIcon icon={faGlobe} />
                    </span>
                    <div className="nhq-pwa-label">
                      <span className="nhq-pwa-caption">{t('landing.accessWebPwa', 'Aceder via Web (PWA)')}</span>
                      <span className="nhq-pwa-domain">fornecedor.nhiquelaservicos.com</span>
                    </div>
                    <FontAwesomeIcon icon={faArrowRight} className="nhq-pwa-arrow" />
                  </a>
                </div>
              </div>
            </div>

            {/* APP MOTORISTA / ESTAFETA */}
            <div className="col-12 col-md-4">
              <div className="nhq-app-card nhq-app-card--blue">
                <div className="nhq-app-icon">
                  <SteeringWheelIcon size={30} color="#FFFFFF" />
                </div>
                <h4 className="nhq-app-title">{t('landing.driver', 'Motorista')}</h4>
                <p className="nhq-app-desc">
                  {t('landing.driverDesc', 'Receba solicitações de transporte, navegue via GPS e ganhe diretamente na sua carteira.')}
                </p>

                <div className="nhq-qr-box">
                  <div className="nhq-qr-scanner">
                    <span className="nhq-qr-corner nhq-qr-corner--tl" />
                    <span className="nhq-qr-corner nhq-qr-corner--tr" />
                    <span className="nhq-qr-corner nhq-qr-corner--bl" />
                    <span className="nhq-qr-corner nhq-qr-corner--br" />
                    <img
                      src="https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https://play.google.com/store/apps/details?id=com.nhiquela.driver"
                      alt="QR Code App Motorista"
                      className="img-fluid rounded-2"
                      style={{ width: '140px', height: '140px', display: 'block' }}
                    />
                  </div>
                  <div className="nhq-scan-pill">
                    <FontAwesomeIcon icon={faQrcode} />
                    <span>{t('landing.pointCamera', 'Apontar Câmara')}</span>
                  </div>
                </div>

                <div className="nhq-app-actions">
                  <a
                    href="https://play.google.com/store/apps/details?id=com.nhiquela.driver"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nhq-play-btn"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M3,20.5V3.5C3,2.91 3.34,2.39 3.84,2.15L13.69,12L3.84,21.85C3.34,21.6 3,21.09 3,20.5M16.81,15.12L18.81,13.97C19.46,13.6 19.46,12.4 18.81,12.03L16.81,10.88L14.83,12.86L16.81,15.12M4.6,1.44L14.12,10.96L12,13.08L4.6,1.44M4.6,22.56L12,10.92L14.12,13.04L4.6,22.56Z" />
                    </svg>
                    <div className="nhq-play-label">
                      <span className="nhq-play-caption">{t('landing.availableOn', 'Disponível na')}</span>
                      <span className="nhq-play-store">Google Play</span>
                    </div>
                  </a>

                  <a
                    href="https://motorista.nhiquelaservicos.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nhq-pwa-btn"
                  >
                    <span className="nhq-pwa-icon">
                      <FontAwesomeIcon icon={faGlobe} />
                    </span>
                    <div className="nhq-pwa-label">
                      <span className="nhq-pwa-caption">{t('landing.accessWebPwa', 'Aceder via Web (PWA)')}</span>
                      <span className="nhq-pwa-domain">motorista.nhiquelaservicos.com</span>
                    </div>
                    <FontAwesomeIcon icon={faArrowRight} className="nhq-pwa-arrow" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Secção CTA (Call to Action) Ultra Premium com Cor Principal Nhiquela */}
      <section className="nhq-cta-wrapper">
        <div className="container">
          <div className="nhq-cta-banner">
            <div className="nhq-cta-grid-overlay" />

            <div className="position-relative text-center mx-auto" style={{ zIndex: 3, maxWidth: '820px' }}>
              <span className="nhq-eyebrow nhq-eyebrow--dark mb-3">
                <span className="nhq-eyebrow-dot" />
                <span>{t('landing.readyEyebrow', 'Comece Hoje Mesmo')}</span>
              </span>

              <h2 className="nhq-cta-title">
                {renderHighlightedBrand(
                  t('landing.readyTitle', 'Pronto para experimentar a nhiquela?'),
                  'nhq-brand-glow'
                )}
              </h2>

              <p className="nhq-cta-subtitle">
                {t('landing.readySubtitle', 'A sua próxima entrega, o seu próximo serviço, o seu próximo cliente — tudo a começar agora.')}
              </p>

              <div className="nhq-cta-actions">
                <Link to="/shop" className="nhq-cta-primary-white">
                  <span>{t('landing.marketplaceBtn', 'Marketplace')}</span>
                  <FontAwesomeIcon icon={faArrowRight} />
                </Link>

                <Link to="/signup?type=seller" className="nhq-cta-glass">
                  <FontAwesomeIcon icon={faStore} />
                  <span>{t('landing.supplierBtn', 'Tornar-se Fornecedor')}</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER CORPORATIVO PREMIUM */}
      <footer className="nhq-footer">
        <div className="container">
          <div className="row g-5">
            {/* Coluna 1: Branding & Missão */}
            <div className="col-lg-3 col-md-6">
              <Link className="text-decoration-none d-inline-block" to="/">
                <h3 className="nhq-footer-brand">
                  nhiquela<span className="text-primary-custom">.</span>
                </h3>
              </Link>
              <p className="nhq-footer-tagline">
                {t('landing.taglineFooter', 'Ecossistema tecnológico que conecta clientes, fornecedores e logística de cargas em todo o país.')}
              </p>
              <div className="nhq-status-pill">
                <span className="nhq-status-dot" />
                <span>{t('landing.nationwideOps', 'Operação Nacional • Moçambique')}</span>
              </div>
            </div>

            {/* Coluna 2: Plataforma & Serviços */}
            <div className="col-lg-3 col-md-6">
              <h6 className="nhq-footer-heading">
                {t('landing.platformWeb', 'Plataforma Web')}
              </h6>
              <ul className="nhq-footer-links">
                <li><Link to="/shop" className="nhq-footer-link">{t('nav.marketplace', 'Marketplace')}</Link></li>
                <li><Link to="/shop" className="nhq-footer-link">{t('nav.cargas', 'Cargas Pesadas')}</Link></li>
                <li><Link to="/shop" className="nhq-footer-link">{t('landing.portLogistics', 'Logística Portuária & Contentores')}</Link></li>
                <li><Link to="/shop" className="nhq-footer-link">{t('landing.farmCropTransport', 'Escoamento Agrícola nas Machambas')}</Link></li>
              </ul>
            </div>

            {/* Coluna 3: Parceiros & Apps */}
            <div className="col-lg-3 col-md-6">
              <h6 className="nhq-footer-heading">
                {t('landing.opportunitiesApps', 'Oportunidades & Apps')}
              </h6>
              <ul className="nhq-footer-links">
                <li><Link to="/signup?type=seller" className="nhq-footer-link">{t('landing.registerStore', 'Cadastrar Loja / Fornecedor')}</Link></li>
                <li><Link to="/signup?type=driver" className="nhq-footer-link">{t('landing.becomePartnerDriver', 'Seja um Motorista Parceiro')}</Link></li>
                <li><Link to="/login" className="nhq-footer-link">{t('nav.supplierPortal', 'Portal Fornecedor')}</Link></li>
                <li><Link to="/login" className="nhq-footer-link">{t('login.driverApp', 'App Motorista')}</Link></li>
              </ul>
            </div>

            {/* Coluna 4: Contactos & Sede */}
            <div className="col-lg-3 col-md-6">
              <h6 className="nhq-footer-heading">
                {t('footer.contactHeader', 'Contactos & Sede')}
              </h6>
              <ul className="nhq-contact-list">
                <li className="nhq-contact-item">
                  <span className="nhq-contact-icon">
                    <FontAwesomeIcon icon={faPhone} />
                  </span>
                  <div>
                    <span className="nhq-contact-label">{t('footer.callsWhatsapp', 'Chamadas & WhatsApp')}:</span>
                    <a href="tel:+258853600036" className="nhq-contact-value">
                      853600036
                    </a>
                  </div>
                </li>
                <li className="nhq-contact-item">
                  <span className="nhq-contact-icon">
                    <FontAwesomeIcon icon={faEnvelope} />
                  </span>
                  <div>
                    <span className="nhq-contact-label">{t('footer.email', 'E-mail')}:</span>
                    <a href="mailto:nhiquelaservicos@gmail.com" className="nhq-contact-value">
                      nhiquelaservicos@gmail.com
                    </a>
                  </div>
                </li>
                <li className="nhq-contact-item">
                  <span className="nhq-contact-icon">
                    <FontAwesomeIcon icon={faMapMarkerAlt} />
                  </span>
                  <div>
                    <span className="nhq-contact-label">{t('footer.location', 'Localização')}:</span>
                    <span className="nhq-contact-value">
                      Paulo Samuel Kankhomba, Bairro da Sommershield, KaMpfumo, Maputo
                    </span>
                  </div>
                </li>
              </ul>
            </div>
          </div>

          {/* Copyright Bottom Bar */}
          <div className="nhq-footer-bottom">
            <span>{t('footer.rights', 'Todos os direitos reservados @2026 nhiquela.')}</span>
            <span>{t('footer.developedBy', 'Desenvolvido por Nhiquela Serviços e Consultoria')}</span>
          </div>
        </div>
      </footer>

      {/* Modal de Contacto para Parcerias */}
      {showPartnershipModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(4px)', zIndex: 1060 }}
          onClick={handleClosePartnershipModal}
        >
          <div
            className="modal-dialog modal-dialog-centered modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content border-0 rounded-4 shadow-lg overflow-hidden">
              {/* Header do Modal */}
              <div
                className="modal-header border-0 text-white p-4"
                style={{ background: 'linear-gradient(135deg, #0F172A 0%, #6D28D9 100%)' }}
              >
                <div>
                  <div className="d-flex align-items-center gap-2 mb-1">
                    <span className="badge rounded-pill px-3 py-1" style={{ backgroundColor: 'rgba(255, 255, 255, 0.2)', fontSize: '0.75rem' }}>
                      <FontAwesomeIcon icon={faHandshake} className="me-1" /> Oportunidade B2B
                    </span>
                  </div>
                  <h4 className="modal-title fw-bold m-0" style={{ letterSpacing: '-0.5px' }}>
                    {t('partnership.modalTitle', 'Seja nosso Parceiro / Fornecedor')}
                  </h4>
                  <p className="m-0 text-light small opacity-75 mt-1">
                    {t('partnership.modalSubtitle', 'Preencha o formulário abaixo com os dados da sua empresa e proposta de parceria.')}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white align-self-start"
                  onClick={handleClosePartnershipModal}
                ></button>
              </div>

              {/* Corpo do Modal */}
              <div className="modal-body p-4 bg-light">
                {partnershipSuccess ? (
                  <div className="text-center py-5">
                    <div
                      className="rounded-circle d-inline-flex align-items-center justify-content-center mb-3"
                      style={{ width: '80px', height: '80px', backgroundColor: '#DCFCE7', color: '#16A34A' }}
                    >
                      <FontAwesomeIcon icon={faCheckCircle} style={{ fontSize: '2.5rem' }} />
                    </div>
                    <h4 className="fw-bold text-dark mb-2">{t('partnership.successTitle', 'Proposta Enviada com Sucesso!')}</h4>
                    <p className="text-muted mx-auto mb-4" style={{ maxWidth: '500px' }}>
                      {t('partnership.successMsg', 'Agradecemos o seu interesse em colaborar com o Nhiquela. A nossa equipa de expansão e parcerias irá analisar os seus dados e entrará em contacto muito brevemente.')}
                    </p>
                    <button
                      type="button"
                      className="btn btn-corporate-primary rounded-pill px-5 py-2.5 fw-bold"
                      onClick={handleClosePartnershipModal}
                    >
                      {t('partnership.done', 'Concluir')}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handlePartnershipSubmit}>
                    <div className="row g-3">
                      {/* Empresa / Razão Social */}
                      <div className="col-md-6">
                        <label className="form-label fw-bold small text-dark mb-1">
                          {t('partnership.companyName', 'Empresa / Estabelecimento Comercial')} <span className="text-danger">*</span>
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3">
                            <FontAwesomeIcon icon={faBuilding} />
                          </span>
                          <input
                            type="text"
                            className="form-control bg-white border-start-0 py-2 rounded-end-3"
                            placeholder={t('partnership.companyPlaceholder', 'Ex: Comercial Maputo Lda')}
                            value={partnershipForm.companyName}
                            onChange={(e) => setPartnershipForm({ ...partnershipForm, companyName: e.target.value })}
                            required
                          />
                        </div>
                      </div>

                      {/* Nome do Responsável */}
                      <div className="col-md-6">
                        <label className="form-label fw-bold small text-dark mb-1">
                          {t('partnership.contactName', 'Nome do Responsável / Contacto')}
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3">
                            <FontAwesomeIcon icon={faUsers} />
                          </span>
                          <input
                            type="text"
                            className="form-control bg-white border-start-0 py-2 rounded-end-3"
                            placeholder={t('partnership.contactPlaceholder', 'Ex: João Silva')}
                            value={partnershipForm.contactName}
                            onChange={(e) => setPartnershipForm({ ...partnershipForm, contactName: e.target.value })}
                          />
                        </div>
                      </div>

                      {/* E-mail de Contacto */}
                      <div className="col-md-6">
                        <label className="form-label fw-bold small text-dark mb-1">
                          {t('partnership.email', 'E-mail Corporativo')} <span className="text-danger">*</span>
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3">
                            <FontAwesomeIcon icon={faEnvelope} />
                          </span>
                          <input
                            type="email"
                            className="form-control bg-white border-start-0 py-2 rounded-end-3"
                            placeholder={t('partnership.emailPlaceholder', 'parcerias@suaempresa.co.mz')}
                            value={partnershipForm.email}
                            onChange={(e) => setPartnershipForm({ ...partnershipForm, email: e.target.value })}
                            required
                          />
                        </div>
                      </div>

                      {/* Telefone / WhatsApp */}
                      <div className="col-md-6">
                        <label className="form-label fw-bold small text-dark mb-1">
                          {t('partnership.phone', 'Telefone / WhatsApp')}
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3">
                            <FontAwesomeIcon icon={faPhone} />
                          </span>
                          <input
                            type="text"
                            className="form-control bg-white border-start-0 py-2 rounded-end-3"
                            placeholder={t('partnership.phonePlaceholder', '+258 84 000 0000')}
                            value={partnershipForm.phone}
                            onChange={(e) => setPartnershipForm({ ...partnershipForm, phone: e.target.value })}
                          />
                        </div>
                      </div>

                      {/* Produtos / Serviços Comercializados */}
                      <div className="col-12">
                        <label className="form-label fw-bold small text-dark mb-1">
                          {t('partnership.productsServices', 'Produtos ou Serviços Comercializados')} <span className="text-danger">*</span>
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3 align-items-start pt-2">
                            <FontAwesomeIcon icon={faBox} />
                          </span>
                          <textarea
                            className="form-control bg-white border-start-0 py-2 rounded-end-3"
                            rows="2"
                            placeholder={t('partnership.productsPlaceholder', 'Descreva resumidamente os produtos (ex: produtos alimentares, material de construção) ou serviços que a sua empresa oferece...')}
                            value={partnershipForm.productsServices}
                            onChange={(e) => setPartnershipForm({ ...partnershipForm, productsServices: e.target.value })}
                            required
                          ></textarea>
                        </div>
                      </div>

                      {/* Motivos da Parceria */}
                      <div className="col-12">
                        <label className="form-label fw-bold small text-dark mb-1">
                          {t('partnership.reasons', 'Motivos da Parceria / Apresentação de Proposta')} <span className="text-danger">*</span>
                        </label>
                        <div className="input-group">
                          <span className="input-group-text bg-white border-end-0 text-muted rounded-start-3 align-items-start pt-2">
                            <FontAwesomeIcon icon={faPaperPlane} />
                          </span>
                          <textarea
                            className="form-control bg-white border-start-0 py-2 rounded-end-3"
                            rows="3"
                            placeholder={t('partnership.reasonsPlaceholder', 'Explique os objetivos da parceria, abrangência geográfica, capacidade de distribuição ou outros detalhes relevantes...')}
                            value={partnershipForm.reasons}
                            onChange={(e) => setPartnershipForm({ ...partnershipForm, reasons: e.target.value })}
                            required
                          ></textarea>
                        </div>
                      </div>
                    </div>

                    {/* Botões do Rodapé */}
                    <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                      <button
                        type="button"
                        className="btn btn-light rounded-pill px-4 fw-bold"
                        onClick={handleClosePartnershipModal}
                        disabled={partnershipSubmitting}
                      >
                        {t('partnership.cancel', 'Cancelar')}
                      </button>
                      <button
                        type="submit"
                        className="btn btn-corporate-primary rounded-pill px-4 fw-bold d-flex align-items-center gap-2"
                        disabled={partnershipSubmitting}
                      >
                        {partnershipSubmitting ? (
                          <>
                            <FontAwesomeIcon icon={faSpinner} spin />
                            <span>{t('partnership.sending', 'A enviar proposta...')}</span>
                          </>
                        ) : (
                          <>
                            <FontAwesomeIcon icon={faPaperPlane} />
                            <span>{t('partnership.send', 'Enviar Proposta de Parceria')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
