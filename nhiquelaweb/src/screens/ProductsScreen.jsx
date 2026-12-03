import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSpinner, faStar, faMapMarkerAlt, faShoppingBag, faPlus } from '@fortawesome/free-solid-svg-icons';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { addToBasket } from '../store/features/basketSlice';
import { toast } from 'react-toastify';
import api from '../api';

const DEFAULT_PRODUCT_IMAGE = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="%23F3F4F6"/><path d="M150 110 L190 170 L110 170 Z" fill="%239CA3AF"/><circle cx="125" cy="125" r="12" fill="%239CA3AF"/><text x="150" y="210" font-family="sans-serif" font-size="14" font-weight="bold" fill="%236B7280" text-anchor="middle">Nhiquela Marketplace</text></svg>`;

export const getProductImageUrl = (product) => {
  if (!product) return DEFAULT_PRODUCT_IMAGE;
  if (typeof product.image === 'string' && product.image.trim()) return product.image;
  if (Array.isArray(product.images) && product.images.length > 0) {
    const firstImg = product.images[0];
    if (typeof firstImg === 'string' && firstImg.trim()) return firstImg;
    if (typeof firstImg === 'object' && firstImg !== null && firstImg.url) return firstImg.url;
  }
  return DEFAULT_PRODUCT_IMAGE;
};

export const isStoreOpen = (seller) => {
  if (!seller) return false;

  if (typeof seller === 'object' && seller.isSellerOpen !== undefined) {
    return Boolean(seller.isSellerOpen);
  }

  const sellerData = typeof seller === 'object'
    ? (seller.userId?.seller || seller.seller || seller.businessData || seller)
    : {};

  const statusStr = sellerData.storeStatus || seller.storeStatus;
  if (statusStr && statusStr !== 'OPEN') return false;

  if (sellerData.status === 'Fechado' || seller.status === 'Fechado') return false;

  if (sellerData.isOpen !== undefined) return Boolean(sellerData.isOpen);
  if (sellerData.openstore !== undefined) return Boolean(sellerData.openstore);
  if (seller.openstore !== undefined) return Boolean(seller.openstore);

  return false;
};

export default function ProductsScreen() {
  const { t } = useTranslation();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const currentSellerId = useSelector((state) => state.basket?.currentSellerId);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const res = await api.get('/products', { params: { pageSize: 100 } });
        const data = res.data;
        const productsArray = Array.isArray(data) ? data : (data?.products || []);
        setProducts(productsArray);
      } catch (err) {
        console.warn('Failed to load products', err);
        setProducts([]);
      } finally {
        setLoading(false);
      }
    };
    fetchProducts();
  }, []);

  const handleAddToCart = (product, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (!(isStoreOpen(product) || isStoreOpen(product.seller))) {
      toast.warning('Esta loja encontra-se de momento fechada para novos pedidos.');
      return false;
    }

    const defaultPkg = Array.isArray(product.packagingOptions) && product.packagingOptions.length > 0
      ? (product.packagingOptions.find(p => p.isDefault) || product.packagingOptions[0])
      : null;
    const stockAvailable = defaultPkg && typeof defaultPkg.stock === 'number'
      ? defaultPkg.stock
      : product.countInStock;
    if (stockAvailable !== undefined && stockAvailable <= 0) {
      toast.error('Produto esgotado de momento.');
      return false;
    }

    const sellerObj = typeof product.seller === 'object' && product.seller !== null
      ? product.seller
      : { _id: product.seller || 'seller_default', name: product.vendor || 'Nhiquela Partner' };

    if (currentSellerId && String(currentSellerId) !== String(sellerObj._id)) {
      toast.warning('Só pode adicionar produtos do mesmo fornecedor no carrinho.');
      return false;
    }

    const unitPrice = defaultPkg ? Number(defaultPkg.price) : Number(product.price || 0);
    const qty = Math.max(0.1, Number(product.minOrderQuantity || 1));

    const formattedItem = {
      _id: product._id,
      name: defaultPkg ? `${product.nome || product.name} (${defaultPkg.name})` : (product.nome || product.name),
      price: unitPrice,
      quantity: qty,
      image: getProductImageUrl(product),
      seller: sellerObj,
      onSale: Boolean(product.onSale),
      discount: Number(product.discount || 0),
      priceFromSeller: Number(product.priceFromSeller || unitPrice),
      sellerEarningsAfterDiscount: Number(product.sellerEarningsAfterDiscount || unitPrice),
      unit: defaultPkg?.unit || product.unit || 'kg',
      isAgricultural: Boolean(product.isAgricultural || defaultPkg),
      minOrderQuantity: product.minOrderQuantity || 1,
      allowDecimalQuantity: Boolean(product.allowDecimalQuantity),
      countInStock: stockAvailable,
      packagingOption: defaultPkg ? {
        name: defaultPkg.name,
        unit: defaultPkg.unit || product.unit || 'kg',
        weightKg: defaultPkg.weightKg,
        price: defaultPkg.price
      } : null
    };

    dispatch(addToBasket(formattedItem));
    toast.success(`${formattedItem.name} adicionado ao carrinho!`);
    return true;
  };

  const handleBuyNow = (product, e) => {
    if (handleAddToCart(product, e)) {
      navigate('/shop/cart');
    }
  };

  return (
    <div className="container py-5">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h2 className="fw-bold text-dark m-0" style={{ fontSize: '2.2rem' }}>{t('home.productCatalogTitle', 'Catálogo de Produtos')}</h2>
          <p className="text-muted m-0">{t('home.productCatalogSub', 'Explore e compre produtos disponíveis em Moçambique')}</p>
        </div>
        <Link to="/shop/cart" className="btn bg-primary-custom text-white rounded-pill px-4 fw-bold">
          {t('cart.title', 'Ver Carrinho')} <FontAwesomeIcon icon={faShoppingBag} className="ms-2" />
        </Link>
      </div>

      {loading ? (
        <div className="text-center py-5">
          <FontAwesomeIcon icon={faSpinner} spin size="3x" className="text-primary-custom" />
        </div>
      ) : products.length === 0 ? (
        <div className="text-center py-5 bg-white rounded-4 border">
          <h5 className="text-muted">{t('common.noProductsFound', 'Nenhum produto encontrado.')}</h5>
        </div>
      ) : (
        <div className="row g-4">
          {products.map((product) => {
            const sellerOpen = isStoreOpen(product) || isStoreOpen(product.seller);

            return (
              <div className="col-12 col-md-6 col-lg-4 col-xl-3" key={product._id}>
                <div className="bg-white border rounded-4 p-3 h-100 hover-shadow transition-all d-flex flex-column">
                  <Link to={`/shop/product/${product.slug || product._id}`} className="text-decoration-none text-dark flex-grow-1 d-flex flex-column">
                    <div className="position-relative mb-3 rounded-3 overflow-hidden bg-light" style={{ height: '190px' }}>
                      <img
                        src={getProductImageUrl(product)}
                        alt={product.nome || product.name}
                        className="img-fluid rounded-3 w-100 h-100 object-fit-cover"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = DEFAULT_PRODUCT_IMAGE;
                        }}
                      />
                      {!sellerOpen && (
                        <span className="badge bg-danger text-white position-absolute shadow-sm" style={{ top: '10px', right: '10px', zIndex: 5, fontSize: '11px' }}>
                          {t('home.closedBadge', '🔴 Loja Fechada')}
                        </span>
                      )}
                    </div>

                    <div className="d-flex align-items-center justify-content-between mb-1">
                      <small className="text-muted text-uppercase fw-bold text-truncate" style={{ fontSize: '0.7rem', maxWidth: '170px' }}>
                        {product.seller?.name || product.vendor || 'Nhiquela Partner'}
                      </small>
                      <span className={`badge rounded-pill px-2 py-0.5 small ${sellerOpen ? 'bg-success-subtle text-success border border-success' : 'bg-danger-subtle text-danger border border-danger'}`} style={{ fontSize: '9.5px' }}>
                        {sellerOpen ? t('home.openBadge', '🟢 Aberto') : t('home.closedBadge', '🔴 Fechado')}
                      </span>
                    </div>

                    <h5 className="fw-bold text-black mb-auto mt-1">{product.nome || product.name}</h5>

                    <div className="d-flex align-items-center gap-3 text-muted small fw-bold my-2">
                      <span className="text-primary-custom"><FontAwesomeIcon icon={faStar} /> {product.rating || '4.8'}</span>
                      <span><FontAwesomeIcon icon={faMapMarkerAlt} className="text-muted" /> {product.originProvince || 'Maputo'}</span>
                    </div>

                    <div className="d-flex justify-content-between align-items-center my-2">
                      <span className="fw-black text-black fs-4">
                        {Number(product.price || 0).toLocaleString('pt-PT')} MT
                      </span>
                      {product.packagingOptions && product.packagingOptions.length > 0 ? (
                        <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill small px-2 py-1">
                          🌾 {product.packagingOptions.length} Opções
                        </span>
                      ) : product.unit ? (
                        <span className="text-muted fw-bold small">/{product.unit}</span>
                      ) : null}
                    </div>
                  </Link>

                  <div className="d-flex gap-2 mt-2">
                    <button 
                      className={`btn ${sellerOpen ? 'btn-outline-dark' : 'btn-light text-muted'} flex-grow-1 fw-bold rounded-3 py-2 small`}
                      onClick={(e) => handleAddToCart(product, e)}
                      disabled={!sellerOpen}
                    >
                      {sellerOpen ? `+ ${t('common.quantity', 'Carrinho')}` : t('home.closedBadge', 'Fechado')}
                    </button>
                    <button 
                      className={`btn ${sellerOpen ? 'bg-primary-custom text-white' : 'btn-secondary'} flex-grow-1 fw-bold rounded-3 py-2 small`}
                      onClick={(e) => handleBuyNow(product, e)}
                      disabled={!sellerOpen}
                    >
                      {t('landing.buy', 'Comprar')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
