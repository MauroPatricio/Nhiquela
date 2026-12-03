import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTrash, faMinus, faPlus, faArrowLeft, faStore,
  faShoppingCart, faTruck, faLock, faCheckCircle
} from '@fortawesome/free-solid-svg-icons';
import { toast } from 'react-toastify';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import {
  selectBasketItems, selectBasketTotal,
  removeFromBasket, clearBasket, updateItemQuantity
} from '../store/features/basketSlice';
import { selectUser } from '../store/features/userSlice';

export default function CartScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const userInfo = useSelector(selectUser);
  const cartItems = useSelector(selectBasketItems);

  // Agrupar produtos por Loja / Fornecedor
  const groupedByStore = useMemo(() => {
    const groups = {};
    cartItems.forEach((item) => {
      const sellerName = item.seller?.name || item.vendor || 'Fornecedor Parceiro';
      const sellerId = item.seller?._id || 'default_store';

      if (!groups[sellerId]) {
        groups[sellerId] = {
          id: sellerId,
          name: sellerName,
          items: []
        };
      }
      groups[sellerId].items.push(item);
    });
    return Object.values(groups);
  }, [cartItems]);

  // Cálculos Financeiros
  const subtotal = useMemo(() => {
    return cartItems.reduce((acc, item) => acc + Number(item.price || 0) * (item.quantity || 1), 0);
  }, [cartItems]);

  // Taxa de entrega é calculada dinamicamente no checkout conforme distância e peso
  const deliveryFee = 0;
  const grandTotal = subtotal + deliveryFee;

  const handleIncrement = (item) => {
    const step = item.allowDecimalQuantity && !item.packagingOption ? 0.5 : 1;
    const nextQty = Math.round((Number(item.quantity || 1) + step) * 100) / 100;
    if (typeof item.countInStock === 'number' && nextQty > item.countInStock) {
      toast.warning(`Stock máximo disponível: ${item.countInStock}`);
      return;
    }
    dispatch(updateItemQuantity({ cartKey: item.cartKey, _id: item._id, packagingOption: item.packagingOption, quantity: nextQty }));
  };

  const handleDecrement = (item) => {
    const step = item.allowDecimalQuantity && !item.packagingOption ? 0.5 : 1;
    const minQty = Math.max(step, Number(item.minOrderQuantity || 1));
    const nextQty = Math.round((Number(item.quantity || 1) - step) * 100) / 100;
    if (nextQty < minQty) {
      dispatch(removeFromBasket(item));
    } else {
      dispatch(updateItemQuantity({ cartKey: item.cartKey, _id: item._id, packagingOption: item.packagingOption, quantity: nextQty }));
    }
  };

  const handleRemove = (item) => {
    dispatch(removeFromBasket(item));
    toast.success('Produto removido do carrinho.');
  };

  const handleClear = () => {
    dispatch(clearBasket());
    toast.info('Carrinho esvaziado.');
  };

  const handleCheckout = () => {
    if (!userInfo) {
      toast.info('Faça login para continuar para o pagamento.');
      navigate('/login?redirect=/shop/checkout');
      return;
    }
    navigate('/shop/checkout');
  };

  if (cartItems.length === 0) {
    return (
      <div className="container py-5 text-center">
        <div className="card border-0 shadow-sm rounded-4 p-5 max-w-lg mx-auto bg-white">
          <FontAwesomeIcon icon={faShoppingCart} size="4x" className="text-muted mb-3" />
          <h4 className="fw-bold text-dark mb-2">{t('cart.emptyTitle')}</h4>
          <p className="text-muted mb-4">{t('cart.emptySubtitle')}</p>
          <div>
            <Link to="/shop" className="btn bg-primary-custom text-white rounded-pill px-5 py-3 fw-bold">
              {t('cart.startShopping')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-4">
      {/* Botão Voltar */}
      <Link to="/shop" className="text-decoration-none text-muted mb-4 d-inline-block fw-bold">
        <FontAwesomeIcon icon={faArrowLeft} className="me-2" /> {t('common.back')}
      </Link>

      <div className="d-flex align-items-center justify-content-between mb-4">
        <h2 className="fw-black text-dark m-0">
          <FontAwesomeIcon icon={faShoppingCart} className="me-2 text-primary-custom" />
          {t('cart.title')}
        </h2>
        <button onClick={handleClear} className="btn btn-outline-danger btn-sm rounded-pill px-3 fw-bold">
          <FontAwesomeIcon icon={faTrash} className="me-1" /> {t('cart.clearCart')}
        </button>
      </div>

      <div className="row g-4">
        {/* PRODUTOS AGRUPADOS POR LOJA */}
        <div className="col-lg-8">
          {groupedByStore.map((group) => (
            <div key={group.id} className="card border-0 shadow-sm rounded-4 mb-4 overflow-hidden bg-white">
              {/* Header da Loja */}
              <div className="bg-light p-3 border-bottom d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-2 fw-bold text-dark">
                  <FontAwesomeIcon icon={faStore} className="text-primary-custom" />
                  <span>{group.name}</span>
                </div>
                <span className="badge bg-white text-muted border rounded-pill px-3 py-1 small">
                  {group.items.length} {group.items.length === 1 ? 'item' : 'itens'}
                </span>
              </div>

              {/* Lista de Itens da Loja */}
              <div className="p-3">
                {group.items.map((item, idx) => (
                  <div key={item.cartKey || `${item._id}-${idx}`} className="d-flex flex-column flex-sm-row align-items-center gap-3 py-3 border-bottom last-border-0">
                    <img 
                      src={item.image || 'https://via.placeholder.com/80'} 
                      alt={item.name} 
                      className="rounded-3 object-fit-cover flex-shrink-0" 
                      style={{ width: '80px', height: '80px' }}
                    />
                    
                    <div className="flex-grow-1 text-center text-sm-start">
                      <h6 className="fw-bold text-dark mb-1">{item.name}</h6>
                      {item.packagingOption && item.packagingOption.name && (
                        <div className="mb-1">
                          <span className="badge bg-success-subtle text-success border border-success-subtle rounded-pill small px-2 py-1">
                            🌾 {item.packagingOption.name}
                          </span>
                        </div>
                      )}
                      <div className="text-primary-custom fw-black fs-5">
                        {Number(item.price || 0).toLocaleString('pt-PT')} MT
                        {item.unit && !item.packagingOption ? <span className="fs-6 text-muted fw-normal"> /{item.unit}</span> : null}
                      </div>
                    </div>

                    {/* Quantidade */}
                    <div className="d-flex align-items-center gap-2">
                      <button className="btn btn-sm btn-outline-secondary rounded-circle" onClick={() => handleDecrement(item)}>
                        <FontAwesomeIcon icon={faMinus} />
                      </button>
                      <span className="fw-bold px-2">{item.quantity || 1}</span>
                      <button className="btn btn-sm btn-outline-secondary rounded-circle" onClick={() => handleIncrement(item)}>
                        <FontAwesomeIcon icon={faPlus} />
                      </button>
                    </div>

                    {/* Subtotal Item */}
                    <div className="fw-bold text-dark text-nowrap px-2" style={{ minWidth: '90px' }}>
                      {(Number(item.price || 0) * (item.quantity || 1)).toLocaleString('pt-PT')} MT
                    </div>

                    {/* Botão Remover */}
                    <button className="btn btn-link text-danger p-0" onClick={() => handleRemove(item)} title="Remover produto">
                      <FontAwesomeIcon icon={faTrash} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* RESUMO DO PEDIDO */}
        <div className="col-lg-4">
          <div className="card border-0 shadow-sm rounded-4 p-4 sticky-top bg-white" style={{ top: '100px' }}>
            <h5 className="fw-black text-dark mb-3">{t('cart.orderSummary')}</h5>
            
            <div className="d-flex justify-content-between mb-2 text-muted">
              <span>{t('common.subtotal')}</span>
              <span className="fw-bold text-dark">{subtotal.toLocaleString('pt-PT')} MT</span>
            </div>

            <div className="d-flex justify-content-between mb-3 text-muted">
              <span>{t('common.shipping')}</span>
              <span className="fw-bold text-primary-custom small">A calcular no checkout</span>
            </div>

            <hr className="my-3" />

            <div className="d-flex justify-content-between mb-4">
              <span className="fw-bold fs-5 text-dark">{t('common.total')}</span>
              <span className="fw-black fs-4 text-primary-custom">{grandTotal.toLocaleString('pt-PT')} MT</span>
            </div>

            <button 
              className="btn bg-primary-custom text-white w-100 py-3 rounded-pill fw-bold shadow-sm fs-6 mb-3"
              onClick={handleCheckout}
            >
              {t('cart.proceedCheckout')}
            </button>

            <div className="text-center text-muted small">
              <FontAwesomeIcon icon={faLock} className="me-1 text-success" /> Pagamento 100% Seguro via M-Pesa / e-Mola
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
