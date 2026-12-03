import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { 
  faArrowLeft, faMinus, faPlus, faShoppingCart, faSpinner, faStar, 
  faStore, faTruck, faCheckCircle, faShoppingBag, faShieldAlt, faRedo,
  faBolt, faBoxOpen, faInfoCircle, faTag, faCertificate, faMapMarkerAlt, faFileCode, faKey
} from '@fortawesome/free-solid-svg-icons';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { addToBasket } from '../store/features/basketSlice';
import { io } from 'socket.io-client';
import api, { SOCKET_URL } from '../api';
import { isStoreOpen } from './ProductsScreen';

const DEFAULT_PRODUCT_IMAGE = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="%23F3F4F6"/><path d="M150 110 L190 170 L110 170 Z" fill="%239CA3AF"/><circle cx="125" cy="125" r="12" fill="%239CA3AF"/><text x="150" y="210" font-family="sans-serif" font-size="14" font-weight="bold" fill="%236B7280" text-anchor="middle">Nhiquela Marketplace</text></svg>`;

const getProductImageUrl = (product) => {
  if (!product) return DEFAULT_PRODUCT_IMAGE;
  if (typeof product.image === 'string' && product.image.trim()) return product.image;
  if (Array.isArray(product.images) && product.images.length > 0) {
    const firstImg = product.images[0];
    if (typeof firstImg === 'string' && firstImg.trim()) return firstImg;
    if (typeof firstImg === 'object' && firstImg !== null && firstImg.url) return firstImg.url;
  }
  return DEFAULT_PRODUCT_IMAGE;
};

export default function ProductDetailScreen() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const [product, setProduct] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [selectedPackaging, setSelectedPackaging] = useState(null);

  const [etaData, setEtaData] = useState({
    loading: false,
    durationMin: null,
    distanceKm: null,
    etaFormattedTime: '',
    etaMessage: '',
    trafficStatus: ''
  });

  useEffect(() => {
    const fetchProductDetails = async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/products/${id}`);
        setProduct(data);
        const minQtyInit = Math.max(0.1, Number(data.minOrderQuantity || 1));
        setQuantity(minQtyInit);
        if (data.packagingOptions && data.packagingOptions.length > 0) {
          const defaultOpt = data.packagingOptions.find(p => p.isDefault) || data.packagingOptions[0];
          setSelectedPackaging(defaultOpt);
        } else {
          setSelectedPackaging(null);
        }

        // Buscar produtos relacionados
        const relRes = await api.get(`/products?category=${data.category?._id || data.category}&limit=4`);
        const relList = relRes.data?.products || relRes.data || [];
        setRelatedProducts(relList.filter(p => p._id !== data._id));
      } catch (error) {
        console.error('Erro ao carregar produto:', error);
        toast.error('Não foi possível carregar os detalhes do produto.');
      } finally {
        setLoading(false);
      }
    };
    if (id) fetchProductDetails();

    const socket = io(SOCKET_URL, { transports: ['polling', 'websocket'] });
    socket.on('storeStatusChanged', ({ userId, isOpen, openstore }) => {
      const statusValue = isOpen !== undefined ? isOpen : openstore;
      setProduct(prev => {
        if (!prev) return prev;
        const sObj = prev.seller;
        if (sObj && typeof sObj === 'object') {
          const sId = sObj._id || sObj.id;
          if (String(sId) === String(userId)) {
            return { ...prev, seller: { ...sObj, openstore: statusValue } };
          }
        }
        return prev;
      });
    });

    return () => socket.disconnect();
  }, [id]);

  useEffect(() => {
    if (!product || product.productType === 'DIGITAL') return;

    let isMounted = true;
    setEtaData(prev => ({ ...prev, loading: true }));

    const fetchEtaFromCoordinates = async (userLat, userLng) => {
      try {
        const sellerObj = typeof product.seller === 'object' && product.seller !== null ? product.seller : {};
        const sellerSub = sellerObj.seller || {};

        // Coordenadas da Loja / Vendedor (com fallback para Maputo Centro se ausentes)
        const sLat = parseFloat(sellerSub.latitude || sellerObj.latitude || (sellerObj.locationGeo?.coordinates ? sellerObj.locationGeo.coordinates[1] : 0)) || -25.9535;
        const sLng = parseFloat(sellerSub.longitude || sellerObj.longitude || (sellerObj.locationGeo?.coordinates ? sellerObj.locationGeo.coordinates[0] : 0)) || 32.5892;

        const origin = `${userLng},${userLat}`;
        const destination = `${sLng},${sLat}`;

        let durationMin = null;
        let distanceKm = null;
        let trafficStatus = '';
        let etaMessage = '';

        try {
          const { data } = await api.get(`/osrm/route?origin=${origin}&destination=${destination}`);
          durationMin = data.durationMin;
          distanceKm = data.distanceKm;
          trafficStatus = data.trafficStatus;
          etaMessage = data.etaMessage;
        } catch (apiErr) {
          // Direct OSRM fallback
          const osrmRes = await fetch(`https://router.project-osrm.org/route/v1/driving/${origin};${destination}?overview=false`);
          const osrmData = await osrmRes.json();
          if (osrmData?.routes && osrmData.routes.length > 0) {
            const route = osrmData.routes[0];
            distanceKm = (route.distance / 1000).toFixed(2);
            durationMin = Math.max(1, Math.round(route.duration / 60));
            etaMessage = `Entrega prevista em ~${durationMin} min (${distanceKm} km)`;
          }
        }

        if (isMounted) {
          setEtaData({
            loading: false,
            durationMin: durationMin || '25-40',
            distanceKm: distanceKm,
            etaFormattedTime: '',
            etaMessage: etaMessage || `Entregue por motorista verificado da Nhiquela em Maputo`,
            trafficStatus: trafficStatus || ''
          });
        }
      } catch (err) {
        console.error('Erro ao calcular OSRM ETA:', err);
        if (isMounted) {
          setEtaData({
            loading: false,
            durationMin: '30-45',
            distanceKm: null,
            etaFormattedTime: '',
            etaMessage: 'Entregue por motorista verificado da Nhiquela em Maputo',
            trafficStatus: ''
          });
        }
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchEtaFromCoordinates(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          // Fallback para centro de Maputo
          fetchEtaFromCoordinates(-25.9692, 32.5732);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      fetchEtaFromCoordinates(-25.9692, 32.5732);
    }

    return () => {
      isMounted = false;
    };
  }, [product]);

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <FontAwesomeIcon icon={faSpinner} spin size="3x" className="text-primary-custom" />
        <p className="text-muted mt-3">{t('productDetail.loadingDetails')}</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container py-5 text-center">
        <h5>{t('productDetail.notFound')}</h5>
        <Link to="/shop" className="btn bg-primary-custom text-white rounded-pill px-4 mt-3">{t('productDetail.backToShop')}</Link>
      </div>
    );
  }

  const sellerObj = typeof product.seller === 'object' && product.seller !== null
    ? product.seller
    : { _id: product.seller || 'seller_default', name: product.vendor || 'Nhiquela Partner' };

  const isDigital = product.productType === 'DIGITAL';
  const isAgricultural = product.isAgricultural || Boolean(product.packagingOptions && product.packagingOptions.length > 0) || ['kg', 't', 'saco', 'tonelada', 'lata'].includes(product.unit);
  const sellerOpen = isStoreOpen(product) || isStoreOpen(product.seller);

  // Preço atual considera a embalagem selecionada ou o preço base do produto
  const activePrice = selectedPackaging ? Number(selectedPackaging.price) : Number(product.price || 0);
  const activeStock = selectedPackaging && typeof selectedPackaging.stock === 'number' ? selectedPackaging.stock : product.countInStock;
  const allowDecimals = Boolean(product.allowDecimalQuantity && !selectedPackaging);
  const qtyStep = allowDecimals ? 0.5 : 1;
  const minQty = Math.max(allowDecimals ? 0.5 : 1, Number(product.minOrderQuantity || 1));

  const currentSellerId = useSelector((state) => state.basket?.currentSellerId);

  const handleAddToCart = () => {
    if (!sellerOpen) {
      toast.error(t('productDetail.storeClosedToast'));
      return false;
    }

    if (activeStock !== undefined && activeStock <= 0) {
      toast.error('Este produto ou embalagem encontra-se sem stock de momento.');
      return false;
    }

    if (activeStock !== undefined && quantity > activeStock) {
      toast.warning(`Apenas ${activeStock} ${selectedPackaging ? selectedPackaging.name : product.unit || 'unidades'} disponíveis em stock.`);
      return false;
    }

    if (quantity < minQty) {
      toast.warning(`A quantidade mínima para este produto é de ${minQty} ${selectedPackaging ? selectedPackaging.name : product.unit || 'unidades'}.`);
      return false;
    }

    if (currentSellerId && String(currentSellerId) !== String(sellerObj._id)) {
      toast.warning('Só pode adicionar produtos do mesmo fornecedor no carrinho.');
      return false;
    }

    dispatch(addToBasket({
      _id: product._id,
      name: selectedPackaging ? `${product.nome || product.name} (${selectedPackaging.name})` : (product.nome || product.name),
      price: activePrice,
      quantity: Number(quantity),
      image: getProductImageUrl(product),
      seller: sellerObj,
      onSale: Boolean(product.onSale),
      discount: Number(product.discount || 0),
      priceFromSeller: Number(product.priceFromSeller || activePrice),
      sellerEarningsAfterDiscount: Number(product.sellerEarningsAfterDiscount || activePrice),
      productType: isDigital ? 'DIGITAL' : 'PHYSICAL',
      digitalType: product.digitalType || 'KEY',
      unit: selectedPackaging?.unit || product.unit || 'kg',
      isAgricultural: isAgricultural,
      minOrderQuantity: minQty,
      allowDecimalQuantity: allowDecimals,
      countInStock: activeStock,
      packagingOption: selectedPackaging ? {
        name: selectedPackaging.name,
        unit: selectedPackaging.unit || product.unit || 'kg',
        weightKg: selectedPackaging.weightKg,
        price: selectedPackaging.price
      } : null
    }));

    toast.success(`${quantity}x "${selectedPackaging ? `${product.nome || product.name} (${selectedPackaging.name})` : (product.nome || product.name)}" ${t('productDetail.addedToCartToast')}`);
    return true;
  };

  const handleBuyNow = () => {
    if (!sellerOpen) {
      toast.error(t('productDetail.storeClosedToast'));
      return;
    }
    if (handleAddToCart()) {
      navigate('/shop/cart');
    }
  };

  return (
    <div className="container py-4">
      {/* Botão Voltar */}
      <button className="btn btn-light rounded-circle shadow-sm mb-4" onClick={() => navigate(-1)}>
        <FontAwesomeIcon icon={faArrowLeft} />
      </button>

      <div className="card border-0 shadow-sm rounded-4 overflow-hidden mb-5 bg-white">
        <div className="row g-0">
          {/* Imagem Grande do Produto */}
          <div className="col-md-6 bg-light d-flex align-items-center justify-content-center p-4 p-md-5 position-relative">
            {/* Badge de Tipo de Produto (Digital vs Físico) */}
            <div className="position-absolute top-0 start-0 m-4 z-1">
              {isDigital ? (
                <span className="badge bg-purple-light text-primary-custom px-3 py-2 rounded-pill fw-bold border border-primary-subtle shadow-sm" style={{ backgroundColor: '#F3E8FF' }}>
                  <FontAwesomeIcon icon={faBolt} className="me-1 text-primary-custom" /> {t('productDetail.digitalProduct')}
                </span>
              ) : (
                <span className="badge bg-light text-dark px-3 py-2 rounded-pill fw-bold border shadow-sm">
                  <FontAwesomeIcon icon={faBoxOpen} className="me-1 text-muted" /> {t('productDetail.physicalProduct')}
                </span>
              )}
            </div>

            <img 
              src={getProductImageUrl(product)} 
              alt={product.nome || product.name} 
              className="img-fluid rounded-4 shadow-sm object-fit-cover w-100" 
              style={{ maxHeight: '420px' }}
              onError={(e) => {
                e.target.onerror = null;
                e.target.src = DEFAULT_PRODUCT_IMAGE;
              }}
            />
          </div>

          {/* Detalhes do Produto */}
          <div className="col-md-6 p-4 p-md-5 d-flex flex-column justify-content-between">
            <div>
              {/* Categoria & Vendedor */}
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="badge bg-light text-dark px-3 py-2 rounded-pill fw-bold border">
                  {product.category?.name || t('productDetail.generalCategory')}
                </span>
                <div className="d-flex align-items-center gap-2">
                  <Link to={`/shop/seller/${sellerObj._id}`} className="text-decoration-none text-muted small fw-bold">
                    <FontAwesomeIcon icon={faStore} className="text-primary-custom me-1" /> {sellerObj.name || t('productDetail.partnerStore')}
                  </Link>
                  <span className={`badge ${sellerOpen ? 'bg-success text-white' : 'bg-danger text-white'} rounded-pill px-2 py-1 fw-bold`} style={{ fontSize: '10px' }}>
                    {sellerOpen ? t('home.openBadge') : t('home.closedBadge')}
                  </span>
                </div>
              </div>

              {/* Título & Avaliação */}
              <h2 className="fw-black text-black mb-2">{product.nome || product.name}</h2>
              <div className="d-flex align-items-center gap-3 mb-3">
                <span className="text-warning fw-bold"><FontAwesomeIcon icon={faStar} /> {product.rating || '4.8'}</span>
                <span className="text-muted">•</span>
                <span className={`${activeStock === undefined || activeStock > 0 ? 'text-success' : 'text-danger'} fw-bold`}>
                  <FontAwesomeIcon icon={faCheckCircle} /> {activeStock === undefined ? t('productDetail.available') : activeStock > 0 ? t('productDetail.inStock') : 'Esgotado'}
                </span>
                {isDigital && (
                  <>
                    <span className="text-muted">•</span>
                    <span className="text-primary-custom fw-bold"><FontAwesomeIcon icon={faBolt} /> {t('productDetail.autoLicense')}</span>
                  </>
                )}
              </div>

              {/* Preço */}
              <div className="d-flex align-items-baseline gap-3 mb-3">
                <span className="display-6 fw-black text-primary-custom">
                  {activePrice.toLocaleString('pt-PT')} MT
                </span>
                {selectedPackaging ? (
                  <span className="badge bg-light text-muted border px-2 py-1 small">
                    por {selectedPackaging.name}
                  </span>
                ) : product.unit ? (
                  <span className="text-muted fw-bold">/ {product.unit}</span>
                ) : null}
                {product.discount > 0 && (
                  <span className="text-muted text-decoration-line-through fs-5 ms-2">
                    {(activePrice + product.discount).toLocaleString('pt-PT')} MT
                  </span>
                )}
              </div>

              {/* SELETOR DE EMBALAGEM AGRÍCOLA (Se existirem opções cadastradas) */}
              {product.packagingOptions && product.packagingOptions.length > 0 && (
                <div className="mb-4 p-3 bg-light rounded-4 border">
                  <div className="fw-bold text-dark mb-2 small text-uppercase d-flex align-items-center gap-2">
                    <span>🌾 Formato & Embalagem Agrícola</span>
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    {product.packagingOptions.map((opt, oIdx) => {
                      const isSelected = selectedPackaging && selectedPackaging.name === opt.name;
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          className={`btn btn-sm rounded-pill px-3 py-2 fw-bold transition-all ${
                            isSelected
                              ? 'bg-primary-custom text-white shadow-sm'
                              : 'btn-outline-secondary bg-white text-dark'
                          }`}
                          onClick={() => setSelectedPackaging(opt)}
                        >
                          {opt.name} — {Number(opt.price).toLocaleString('pt-PT')} MT
                          {opt.stock !== undefined && opt.stock <= 0 ? ' (Esgotado)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Caixa Informativa de Entrega/Disponibilização */}
              {isDigital ? (
                <div className="alert border-0 rounded-4 p-3 mb-4 d-flex align-items-center gap-3" style={{ backgroundColor: '#F3E8FF', borderLeft: '4px solid #7F00FF' }}>
                  <div className="rounded-circle bg-primary-custom text-white p-2 d-flex align-items-center justify-content-center" style={{ width: '42px', height: '42px' }}>
                    <FontAwesomeIcon icon={faBolt} size="lg" />
                  </div>
                  <div>
                    <div className="fw-bold text-dark">{t('productDetail.instantDigitalDelivery')}</div>
                    <small className="text-muted">{t('productDetail.digitalDeliveryMsg')}</small>
                  </div>
                </div>
              ) : (
                <div className="alert alert-light border rounded-4 p-3 mb-4 d-flex align-items-center gap-3 shadow-sm">
                  <FontAwesomeIcon icon={faTruck} className="text-primary-custom fs-3" />
                  <div>
                    <div className="fw-bold text-dark d-flex align-items-center gap-2">
                      {t('productDetail.estimatedDelivery')}: {etaData.loading ? t('productDetail.calculatingRoute') : `${etaData.durationMin || '30-45'} min`}
                      {etaData.trafficStatus && (
                        <span className="badge rounded-pill small" style={{ fontSize: '11px', backgroundColor: '#F3E8FF', color: '#7F00FF' }}>
                          {etaData.trafficStatus}
                        </span>
                      )}
                    </div>
                    <small className="text-muted">
                      {etaData.distanceKm ? `${t('productDetail.distance')}: ${etaData.distanceKm} km • ` : ''}
                      {etaData.etaMessage || t('productDetail.deliveredByVerifiedDriver')}
                    </small>
                  </div>
                </div>
              )}

              {/* Descrição do Produto */}
              <div className="mb-4">
                <h6 className="fw-bold text-dark mb-2">{t('productDetail.productDescription')}</h6>
                <p className="text-muted small mb-0" style={{ lineHeight: '1.6' }}>
                  {product.description || 'Excelente produto disponível no ecossistema Nhiquela. Qualidade garantida pelo fornecedor parceiro.'}
                </p>
              </div>

              {/* Especificações & Detalhes Técnicos */}
              <div className="card bg-light border-0 rounded-4 p-3 mb-4">
                <h6 className="fw-bold text-dark mb-3 small text-uppercase" style={{ letterSpacing: '0.5px' }}>
                  <FontAwesomeIcon icon={faInfoCircle} className="me-2 text-primary-custom" /> {t('productDetail.specifications')}
                </h6>
                <div className="row g-2 small">
                  <div className="col-6">
                    <span className="text-muted">{t('productDetail.productType')}:</span>
                    <div className="fw-bold text-dark">{isDigital ? 'Digital / Software / Chave' : t('productDetail.physicalProduct')}</div>
                  </div>
                  {product.brand && (
                    <div className="col-6">
                      <span className="text-muted">{t('productDetail.brand')}:</span>
                      <div className="fw-bold text-dark">{product.brand}</div>
                    </div>
                  )}
                  {product.isGuaranteed && (
                    <div className="col-6">
                      <span className="text-muted">{t('productDetail.warranty')}:</span>
                      <div className="fw-bold text-success">{product.guaranteedPeriod || 'Garantia incluída'}</div>
                    </div>
                  )}
                  {!isDigital && activeStock !== undefined && (
                    <div className="col-6">
                      <span className="text-muted">{t('productDetail.availability')}:</span>
                      <div className="fw-bold text-dark">{activeStock} {selectedPackaging ? selectedPackaging.unit || product.unit || 'unidades' : product.unit || 'unidades'} em stock</div>
                    </div>
                  )}
                  {product.originProvince && (
                    <div className="col-6">
                      <span className="text-muted">Origem:</span>
                      <div className="fw-bold text-dark">{product.originProvince}{product.harvestYear ? ` (${product.harvestYear})` : ''}</div>
                    </div>
                  )}
                  {isDigital && product.digitalType && (
                    <div className="col-6">
                      <span className="text-muted">{t('productDetail.digitalFormat')}:</span>
                      <div className="fw-bold text-primary-custom">{product.digitalType}</div>
                    </div>
                  )}
                </div>

                {/* Instruções Digitais se aplicável */}
                {isDigital && product.digitalInstructions && (
                  <div className="mt-3 pt-3 border-top">
                    <span className="text-muted small fw-bold d-block mb-1">
                      <FontAwesomeIcon icon={faKey} className="me-1 text-primary-custom" /> {t('productDetail.activationInstructions')}
                    </span>
                    <small className="text-dark bg-white p-2 rounded-3 border d-block">{product.digitalInstructions}</small>
                  </div>
                )}
              </div>

              {/* Seletor de Quantidade */}
              <div className="d-flex align-items-center gap-3 mb-4">
                <span className="fw-bold text-dark small">{t('productDetail.quantity')}</span>
                <div className="input-group" style={{ width: '150px' }}>
                  <button 
                    className="btn btn-outline-secondary rounded-start-pill"
                    onClick={() => setQuantity(Math.round(Math.max(minQty, quantity - qtyStep) * 100) / 100)}
                  >
                    <FontAwesomeIcon icon={faMinus} />
                  </button>
                  <input 
                    type="number"
                    step={qtyStep}
                    min={minQty}
                    max={activeStock || undefined}
                    className="form-control text-center border-secondary fw-bold" 
                    value={quantity}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isFinite(val)) return;
                      const capped = activeStock !== undefined ? Math.min(val, activeStock) : val;
                      setQuantity(Math.max(minQty, capped));
                    }}
                  />
                  <button 
                    className="btn btn-outline-secondary rounded-end-pill"
                    onClick={() => {
                      const next = Math.round((quantity + qtyStep) * 100) / 100;
                      setQuantity(activeStock !== undefined ? Math.min(next, activeStock) : next);
                    }}
                    disabled={activeStock !== undefined && quantity >= activeStock}
                  >
                    <FontAwesomeIcon icon={faPlus} />
                  </button>
                </div>
                {minQty > 1 && <small className="text-muted">Mín: {minQty} {selectedPackaging?.unit || product.unit || ''}</small>}
              </div>
            </div>

            {/* Botões de Ação */}
            <div className="d-flex gap-3 pt-3 border-top">
              <button 
                className={`btn flex-grow-1 py-3 rounded-pill fw-bold fs-6 ${sellerOpen ? 'btn-outline-dark' : 'btn-secondary text-white opacity-75'}`}
                onClick={handleAddToCart}
                disabled={!sellerOpen}
              >
                <FontAwesomeIcon icon={faShoppingCart} className="me-2" /> {sellerOpen ? t('productDetail.addToCart') : t('productDetail.storeClosed')}
              </button>
              <button 
                className={`btn flex-grow-1 py-3 rounded-pill fw-bold fs-6 shadow-sm ${sellerOpen ? 'bg-primary-custom text-white' : 'btn-secondary text-white opacity-75'}`}
                onClick={handleBuyNow}
                disabled={!sellerOpen}
              >
                <FontAwesomeIcon icon={faShoppingBag} className="me-2" /> {sellerOpen ? t('productDetail.buyNow') : t('productDetail.storeClosed')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECÇÃO DE PRODUTOS RELACIONADOS */}
      {relatedProducts.length > 0 && (
        <section className="mb-5">
          <h4 className="fw-bold text-dark mb-3">{t('productDetail.relatedProducts')}</h4>
          <div className="row g-4">
            {relatedProducts.map((p) => (
              <div key={p._id} className="col-12 col-sm-6 col-md-3">
                <div className="card h-100 border-0 shadow-sm rounded-4 p-3 bg-white hover-lift">
                  <Link to={`/shop/product/${p.slug || p._id}`} className="text-decoration-none text-dark">
                    <img 
                      src={getProductImageUrl(p)} 
                      alt={p.nome || p.name} 
                      className="img-fluid rounded-3 mb-2 w-100 object-fit-cover" 
                      style={{ height: '150px' }}
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = DEFAULT_PRODUCT_IMAGE;
                      }}
                    />
                    <div className="d-flex align-items-center gap-2 mb-1">
                      {p.productType === 'DIGITAL' ? (
                        <span className="badge bg-purple-light text-primary-custom rounded-pill small" style={{ backgroundColor: '#F3E8FF', fontSize: '9px' }}>⚡ Digital</span>
                      ) : (
                        <span className="badge bg-light text-dark rounded-pill border small" style={{ fontSize: '9px' }}>📦 Físico</span>
                      )}
                    </div>
                    <h6 className="fw-bold text-dark text-truncate mb-1">{p.nome || p.name}</h6>
                    <span className="fw-black text-primary-custom fs-6">{Number(p.price || 0).toLocaleString('pt-PT')} MT</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
