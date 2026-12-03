import { useState, useEffect } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faEdit, faTrash, faSpinner, faToggleOn, faToggleOff } from '@fortawesome/free-solid-svg-icons';
import { toast } from 'react-toastify';
import { useSelector } from 'react-redux';
import { selectUser } from '../../store/features/userSlice';
import api from '../../api';

export default function SupplierProductsScreen() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  
  // Estado do formulário
  const [currentProduct, setCurrentProduct] = useState({
    _id: '', name: '', price: '', countInStock: '', category: '', description: '', image: '',
    isAgricultural: false, unit: 'kg', minOrderQuantity: 1, allowDecimalQuantity: false,
    originProvince: 'Maputo Cidade', harvestYear: new Date().getFullYear(), packagingOptions: []
  });

  const userInfo = useSelector(selectUser);

  const [categoriesList, setCategoriesList] = useState([]);
  const [provincesList, setProvincesList] = useState([]);
  const [uploadingImage, setUploadingImage] = useState(false);

  useEffect(() => {
    if (userInfo) {
      fetchProducts();
    }
  }, [userInfo]);

  useEffect(() => {
    const loadMeta = async () => {
      try {
        const [catRes, provRes] = await Promise.all([
          api.get('/categories').catch(() => ({ data: [] })),
          api.get('/provinces').catch(() => ({ data: [] }))
        ]);
        setCategoriesList(Array.isArray(catRes.data) ? catRes.data : (catRes.data?.categories || []));
        setProvincesList(Array.isArray(provRes.data) ? provRes.data : (provRes.data?.provinces || []));
      } catch (err) {
        console.log('Erro ao carregar metadados:', err.message);
      }
    };
    loadMeta();
  }, []);

  const fetchProducts = async () => {
    if (!userInfo) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/products?seller=${userInfo._id}&pageSize=100`);
      setProducts(data.products || []);
    } catch (error) {
      toast.error('Erro ao buscar produtos.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    const config = { headers: { Authorization: `Bearer ${userInfo.token}` } };

    const cleanPackaging = Array.isArray(currentProduct.packagingOptions)
      ? currentProduct.packagingOptions
          .filter(opt => opt.name && Number(opt.price) > 0)
          .map((opt, idx) => ({
            name: opt.name.trim(),
            unit: opt.unit || currentProduct.unit || 'kg',
            weightKg: Number(opt.weightKg || 1),
            price: Number(opt.price || 0),
            stock: Number(opt.stock || 0),
            isDefault: idx === 0
          }))
      : [];

    const totalPkgStock = cleanPackaging.reduce((s, o) => s + Number(o.stock || 0), 0);
    const matchedProv = provincesList.find(p => p._id === currentProduct.province || p.name === currentProduct.province);

    const payload = {
      ...currentProduct,
      nome: currentProduct.name,
      name: currentProduct.name,
      brand: (currentProduct.brand || '').trim() || (currentProduct.isAgricultural ? 'Produção Local' : 'Genérico'),
      province: matchedProv?._id || undefined,
      price: Number(currentProduct.price || (cleanPackaging[0]?.price || 0)),
      countInStock: cleanPackaging.length > 0 && !currentProduct.countInStock ? totalPkgStock : Number(currentProduct.countInStock || 0),
      isAgricultural: Boolean(currentProduct.isAgricultural),
      unit: currentProduct.unit || 'kg',
      minOrderQuantity: Number(currentProduct.minOrderQuantity || 1),
      allowDecimalQuantity: Boolean(currentProduct.allowDecimalQuantity),
      originProvince: currentProduct.originProvince || matchedProv?.name || '',
      harvestYear: currentProduct.harvestYear ? Number(currentProduct.harvestYear) : undefined,
      packagingOptions: cleanPackaging,
      colors: typeof currentProduct.colors === 'string' ? currentProduct.colors.split(',').map(c => c.trim()).filter(Boolean) : currentProduct.colors,
      sizes: typeof currentProduct.sizes === 'string' ? currentProduct.sizes.split(',').map(s => s.trim()).filter(Boolean) : currentProduct.sizes,
    };

    try {
      if (currentProduct._id) {
        // Edit
        await api.put(`/products/${currentProduct._id}`, payload, config);
        toast.success('Produto atualizado!');
      } else {
        // Create
        await api.post('/products', payload, config);
        toast.success('Produto criado com sucesso!');
      }
      setShowModal(false);
      fetchProducts(); // Recarrega a lista
    } catch (error) {
      toast.error(error.response?.data?.message || 'Erro ao salvar produto.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Tem certeza que deseja apagar este produto? Esta ação não pode ser desfeita.')) {
      try {
        const config = { headers: { Authorization: `Bearer ${userInfo.token}` } };
        await api.delete(`/products/${id}`, config);
        toast.success('Produto removido!');
        fetchProducts();
      } catch (error) {
        toast.error('Erro ao remover produto.');
      }
    }
  };

  const toggleStatus = async (id) => {
    try {
      const config = { headers: { Authorization: `Bearer ${userInfo.token}` } };
      await api.patch(`/products/${id}/toggle-status`, {}, config);
      toast.success('Status do produto alterado!');
      fetchProducts();
    } catch (error) {
      toast.error('Erro ao alterar status.');
    }
  };

  const openNewProductModal = () => {
    setCurrentProduct({
      _id: '',
      name: '',
      productType: 'PHYSICAL',
      digitalInstructions: '',
      price: '',
      discountPrice: '',
      countInStock: '',
      isOrdered: false,
      category: categoriesList[0]?._id || '',
      province: provincesList[0]?._id || '',
      brand: '',
      colors: '',
      sizes: '',
      description: '',
      image: '',
      isAgricultural: false,
      unit: 'kg',
      minOrderQuantity: 1,
      allowDecimalQuantity: false,
      originProvince: 'Maputo Cidade',
      harvestYear: new Date().getFullYear(),
      packagingOptions: []
    });
    setShowModal(true);
  };

  const openEditProductModal = (prod) => {
    setCurrentProduct({
      _id: prod._id,
      name: prod.nome || prod.name,
      productType: prod.productType || 'PHYSICAL',
      digitalInstructions: prod.digitalInstructions || '',
      price: prod.priceFromSeller || prod.price,
      discountPrice: prod.discountPrice || prod.promoPrice || '',
      countInStock: prod.countInStock,
      isOrdered: prod.isOrdered || false,
      category: prod.category?._id || prod.category || '',
      province: prod.province?._id || prod.province || '',
      brand: prod.brand || '',
      colors: Array.isArray(prod.colors) ? prod.colors.join(', ') : (prod.colors || ''),
      sizes: Array.isArray(prod.sizes) ? prod.sizes.join(', ') : (prod.sizes || ''),
      description: prod.description || '',
      image: prod.image || (prod.images && prod.images.length > 0 ? prod.images[0].url : ''),
      isAgricultural: Boolean(prod.isAgricultural),
      unit: prod.unit || 'kg',
      minOrderQuantity: prod.minOrderQuantity || 1,
      allowDecimalQuantity: Boolean(prod.allowDecimalQuantity),
      originProvince: prod.originProvince || 'Maputo Cidade',
      harvestYear: prod.harvestYear || new Date().getFullYear(),
      packagingOptions: Array.isArray(prod.packagingOptions) ? prod.packagingOptions : []
    });
    setShowModal(true);
  };

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h2 className="fw-bold m-0">Meus Produtos</h2>
          <span className="text-muted small">Gerencie o seu estoque e catálogo</span>
        </div>
        <button onClick={openNewProductModal} className="btn bg-success text-white shadow-sm">
          <FontAwesomeIcon icon={faPlus} className="me-2" /> Novo Produto
        </button>
      </div>

      <div className="card shadow-sm-custom border-0 rounded-3">
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle m-0">
              <thead className="bg-light">
                <tr>
                  <th className="border-0 text-muted py-3 px-4">Produto</th>
                  <th className="border-0 text-muted py-3">Preço</th>
                  <th className="border-0 text-muted py-3">Estoque</th>
                  <th className="border-0 text-muted py-3">Status da Loja</th>
                  <th className="border-0 text-muted py-3 text-end px-4">Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="5" className="text-center py-5">
                      <FontAwesomeIcon icon={faSpinner} spin size="2x" className="text-success mb-2" />
                      <p className="text-muted m-0">Buscando o seu catálogo...</p>
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="text-center py-5 text-muted">
                      Você ainda não possui produtos cadastrados.<br/>Clique em "Novo Produto" para começar a vender.
                    </td>
                  </tr>
                ) : products.map(prod => (
                  <tr key={prod._id}>
                    <td className="px-4">
                      <div className="d-flex align-items-center">
                        <img src={prod.image || (prod.images && prod.images.length > 0 ? prod.images[0].url : 'https://via.placeholder.com/40')} alt={prod.name} style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '8px' }} className="me-3 border" />
                        <div>
                          <div className="fw-bold">{prod.name}</div>
                          <small className="text-muted text-truncate d-inline-block" style={{ maxWidth: '150px' }}>{prod.description}</small>
                        </div>
                      </div>
                    </td>
                    <td className="fw-bold">{prod.priceFromSeller || prod.price} MT</td>
                    <td>
                      <span className={`badge rounded-pill ${prod.countInStock > 0 ? 'bg-light text-dark' : 'bg-danger'}`}>
                        {prod.countInStock} un
                      </span>
                    </td>
                    <td>
                      <button onClick={() => toggleStatus(prod._id)} className="btn btn-sm btn-link text-decoration-none p-0 d-flex align-items-center">
                        <FontAwesomeIcon icon={prod.isActive ? faToggleOn : faToggleOff} size="lg" className={prod.isActive ? 'text-success me-2' : 'text-muted me-2'} />
                        <span className={prod.isActive ? 'text-success fw-bold' : 'text-muted'}>{prod.isActive ? 'Ativo' : 'Oculto'}</span>
                      </button>
                    </td>
                    <td className="text-end px-4">
                      <button onClick={() => openEditProductModal(prod)} className="btn btn-sm btn-outline-primary me-2" title="Editar">
                        <FontAwesomeIcon icon={faEdit} />
                      </button>
                      <button onClick={() => handleDelete(prod._id)} className="btn btn-sm btn-outline-danger" title="Eliminar">
                        <FontAwesomeIcon icon={faTrash} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal Simples Customizado */}
      {showModal && (
        <>
          <div className="modal-backdrop fade show" style={{ zIndex: 1040 }}></div>
          <div className="modal d-block" style={{ zIndex: 1050 }} tabIndex="-1">
            <div className="modal-dialog modal-lg modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg rounded-4">
                <div className="modal-header border-bottom-0 pb-0">
                  <h5 className="modal-title fw-bold text-success">{currentProduct._id ? 'Editar Produto' : 'Novo Produto'}</h5>
                  <button type="button" className="btn-close" onClick={() => setShowModal(false)}></button>
                </div>
                <div className="modal-body p-4">
                  <form onSubmit={handleSave}>
                    <div className="row g-3 mb-3">
                      <div className="col-md-8">
                        <label className="form-label small text-muted fw-bold">Nome do Produto *</label>
                        <input type="text" className="form-control bg-light border-0" required placeholder="Ex: Camiseta de Algodão" value={currentProduct.name} onChange={(e) => setCurrentProduct({...currentProduct, name: e.target.value})} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Tipo de Produto</label>
                        <select className="form-select bg-light border-0" value={currentProduct.productType} onChange={(e) => setCurrentProduct({...currentProduct, productType: e.target.value})}>
                          <option value="PHYSICAL">📦 Produto Físico</option>
                          <option value="DIGITAL">⚡ Digital / Serviço / Voucher</option>
                        </select>
                      </div>
                    </div>

                    {currentProduct.productType === 'DIGITAL' && (
                      <div className="mb-3">
                        <label className="form-label small text-muted fw-bold">Instruções para Entrega Digital</label>
                        <textarea className="form-control bg-light border-0" rows="2" placeholder="Ex: Código de resgate, link de acesso ou instruções enviadas por email/SMS..." value={currentProduct.digitalInstructions} onChange={(e) => setCurrentProduct({...currentProduct, digitalInstructions: e.target.value})}></textarea>
                      </div>
                    )}
                    
                    <div className="row g-3 mb-3">
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Preço (MT) *</label>
                        <input type="number" step="0.01" className="form-control bg-light border-0" required placeholder="0.00" value={currentProduct.price} onChange={(e) => setCurrentProduct({...currentProduct, price: e.target.value})} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Preço com Desconto (MT)</label>
                        <input type="number" step="0.01" className="form-control bg-light border-0" placeholder="Opcional" value={currentProduct.discountPrice} onChange={(e) => setCurrentProduct({...currentProduct, discountPrice: e.target.value})} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Estoque (Unidades) *</label>
                        <input type="number" className="form-control bg-light border-0" required placeholder="Ex: 10" value={currentProduct.countInStock} onChange={(e) => setCurrentProduct({...currentProduct, countInStock: e.target.value})} />
                      </div>
                    </div>

                    <div className="form-check mb-3">
                      <input className="form-check-input" type="checkbox" id="isOrderedCheck" checked={currentProduct.isOrdered} onChange={(e) => setCurrentProduct({...currentProduct, isOrdered: e.target.checked})} />
                      <label className="form-check-label small text-dark fw-bold" htmlFor="isOrderedCheck">
                        Vender sob encomenda / Por pedido (Stock indisponível imediato)
                      </label>
                    </div>

                    <div className="p-3 rounded-3 mb-3 border" style={{ backgroundColor: '#f0fdf4' }}>
                      <div className="form-check mb-2">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id="isAgriCheck"
                          checked={Boolean(currentProduct.isAgricultural)}
                          onChange={(e) => setCurrentProduct({ ...currentProduct, isAgricultural: e.target.checked })}
                        />
                        <label className="form-check-label small text-success fw-bold" htmlFor="isAgriCheck">
                          🌾 Produto Agrícola / Cereal (kg, Saco, Tonelada)
                        </label>
                      </div>

                      {currentProduct.isAgricultural && (
                        <>
                          <div className="row g-2 mb-2">
                            <div className="col-md-3">
                              <label className="form-label small text-muted fw-bold">Unidade Base</label>
                              <select className="form-select bg-white border-0" value={currentProduct.unit || 'kg'} onChange={(e) => setCurrentProduct({ ...currentProduct, unit: e.target.value })}>
                                <option value="kg">Quilograma (kg)</option>
                                <option value="saco">Saco</option>
                                <option value="tonelada">Tonelada</option>
                                <option value="lata">Lata</option>
                                <option value="g">Grama (g)</option>
                                <option value="unidade">Unidade</option>
                              </select>
                            </div>
                            <div className="col-md-3">
                              <label className="form-label small text-muted fw-bold">Qtd. Mínima</label>
                              <input type="number" step="0.1" min="0.1" className="form-control bg-white border-0" value={currentProduct.minOrderQuantity || 1} onChange={(e) => setCurrentProduct({ ...currentProduct, minOrderQuantity: e.target.value })} />
                            </div>
                            <div className="col-md-3">
                              <label className="form-label small text-muted fw-bold">Província Origem</label>
                              <input type="text" className="form-control bg-white border-0" placeholder="Ex: Zambézia" value={currentProduct.originProvince || ''} onChange={(e) => setCurrentProduct({ ...currentProduct, originProvince: e.target.value })} />
                            </div>
                            <div className="col-md-3">
                              <label className="form-label small text-muted fw-bold">Ano Colheita</label>
                              <input type="number" className="form-control bg-white border-0" value={currentProduct.harvestYear || ''} onChange={(e) => setCurrentProduct({ ...currentProduct, harvestYear: e.target.value })} />
                            </div>
                          </div>

                          <div className="form-check mb-2">
                            <input
                              className="form-check-input"
                              type="checkbox"
                              id="allowDecCheck"
                              checked={Boolean(currentProduct.allowDecimalQuantity)}
                              onChange={(e) => setCurrentProduct({ ...currentProduct, allowDecimalQuantity: e.target.checked })}
                            />
                            <label className="form-check-label small text-dark" htmlFor="allowDecCheck">
                              Permitir quantidades fracionadas (ex: 0.5 kg, 2.5 kg)
                            </label>
                          </div>

                          <div className="mt-2">
                            <div className="d-flex justify-content-between align-items-center mb-2">
                              <span className="small fw-bold text-dark">Opções de Embalagem / Sacos</span>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-success rounded-pill py-0 px-2"
                                onClick={() => setCurrentProduct({
                                  ...currentProduct,
                                  packagingOptions: [
                                    ...(currentProduct.packagingOptions || []),
                                    { name: 'Saco 50 kg', unit: 'saco', weightKg: 50, price: '', stock: 10 }
                                  ]
                                })}
                              >
                                + Adicionar Embalagem
                              </button>
                            </div>
                            {(currentProduct.packagingOptions || []).map((opt, idx) => (
                              <div key={idx} className="row g-2 mb-2 align-items-center">
                                <div className="col-4">
                                  <input type="text" className="form-control form-control-sm" placeholder="Ex: Saco 50 kg" value={opt.name || ''} onChange={(e) => {
                                    const next = [...currentProduct.packagingOptions];
                                    next[idx] = { ...next[idx], name: e.target.value };
                                    setCurrentProduct({ ...currentProduct, packagingOptions: next });
                                  }} />
                                </div>
                                <div className="col-2">
                                  <input type="number" step="0.1" className="form-control form-control-sm" placeholder="Peso kg" value={opt.weightKg || ''} onChange={(e) => {
                                    const next = [...currentProduct.packagingOptions];
                                    next[idx] = { ...next[idx], weightKg: e.target.value };
                                    setCurrentProduct({ ...currentProduct, packagingOptions: next });
                                  }} />
                                </div>
                                <div className="col-3">
                                  <input type="number" step="0.01" className="form-control form-control-sm" placeholder="Preço MT" value={opt.price || ''} onChange={(e) => {
                                    const next = [...currentProduct.packagingOptions];
                                    next[idx] = { ...next[idx], price: e.target.value };
                                    setCurrentProduct({ ...currentProduct, packagingOptions: next });
                                  }} />
                                </div>
                                <div className="col-2">
                                  <input type="number" className="form-control form-control-sm" placeholder="Stock" value={opt.stock ?? ''} onChange={(e) => {
                                    const next = [...currentProduct.packagingOptions];
                                    next[idx] = { ...next[idx], stock: e.target.value };
                                    setCurrentProduct({ ...currentProduct, packagingOptions: next });
                                  }} />
                                </div>
                                <div className="col-1 text-end">
                                  <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => {
                                    setCurrentProduct({
                                      ...currentProduct,
                                      packagingOptions: currentProduct.packagingOptions.filter((_, i) => i !== idx)
                                    });
                                  }}>✕</button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="row g-3 mb-3">
                      <div className="col-md-6">
                        <label className="form-label small text-muted fw-bold">Categoria *</label>
                        <select className="form-select bg-light border-0" required value={currentProduct.category} onChange={(e) => setCurrentProduct({...currentProduct, category: e.target.value})}>
                          <option value="">Selecione uma Categoria...</option>
                          {categoriesList.map(cat => (
                            <option key={cat._id} value={cat._id}>{cat.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label small text-muted fw-bold">Província / Localização *</label>
                        <select className="form-select bg-light border-0" required value={currentProduct.province} onChange={(e) => setCurrentProduct({...currentProduct, province: e.target.value})}>
                          <option value="Maputo Cidade">Maputo Cidade</option>
                          <option value="Maputo Província">Maputo Província</option>
                          <option value="Gaza">Gaza</option>
                          <option value="Inhambane">Inhambane</option>
                          <option value="Sofala">Sofala</option>
                          <option value="Manica">Manica</option>
                          <option value="Tete">Tete</option>
                          <option value="Zambézia">Zambézia</option>
                          <option value="Nampula">Nampula</option>
                          <option value="Cabo Delgado">Cabo Delgado</option>
                          <option value="Niassa">Niassa</option>
                        </select>
                      </div>
                    </div>

                    <div className="row g-3 mb-3">
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Marca / Modelo / Sabor</label>
                        <input type="text" className="form-control bg-light border-0" placeholder="Ex: Samsung, Nike, Chocolate" value={currentProduct.brand} onChange={(e) => setCurrentProduct({...currentProduct, brand: e.target.value})} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Cores Disponíveis</label>
                        <input type="text" className="form-control bg-light border-0" placeholder="Preto, Branco, Azul (separadas por vírgula)" value={currentProduct.colors} onChange={(e) => setCurrentProduct({...currentProduct, colors: e.target.value})} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label small text-muted fw-bold">Tamanhos / Dimensões</label>
                        <input type="text" className="form-control bg-light border-0" placeholder="S, M, L, XL, 38, 40 (separados por vírgula)" value={currentProduct.sizes} onChange={(e) => setCurrentProduct({...currentProduct, sizes: e.target.value})} />
                      </div>
                    </div>

                    <div className="mb-3">
                      <label className="form-label small text-muted fw-bold">Imagem do Produto (Carregar Ficheiro)</label>
                      
                      {/* Image Preview */}
                      {currentProduct.image ? (
                        <div className="position-relative mb-2 text-center p-2 border rounded bg-white" style={{ maxWidth: '200px', margin: '0 auto' }}>
                          <img src={currentProduct.image} alt="Preview do Produto" style={{ maxHeight: '120px', objectFit: 'contain' }} className="rounded img-fluid" />
                          <button
                            type="button"
                            className="btn btn-sm btn-danger position-absolute top-0 end-0 m-1 rounded-circle shadow-sm"
                            style={{ width: '24px', height: '24px', padding: 0, fontSize: '12px', lineHeight: 1 }}
                            onClick={() => setCurrentProduct({ ...currentProduct, image: '' })}
                            title="Remover Imagem"
                          >
                            ✕
                          </button>
                        </div>
                      ) : null}

                      {/* Local File Upload */}
                      <div>
                        <input
                          type="file"
                          accept="image/*"
                          className="form-control bg-light border-0"
                          disabled={uploadingImage}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const fd = new FormData();
                            fd.append('file', file);
                            setUploadingImage(true);
                            try {
                              const { data } = await api.post('/upload', fd, {
                                headers: { 'Content-Type': 'multipart/form-data' }
                              });
                              setCurrentProduct(prev => ({ ...prev, image: data.secure_url || data.url }));
                              toast.success('Imagem carregada!');
                            } catch (err) {
                              toast.error('Erro ao enviar imagem para o servidor.');
                            } finally {
                              setUploadingImage(false);
                            }
                          }}
                        />
                        {uploadingImage && <small className="text-muted">A enviar imagem...</small>}
                      </div>
                    </div>

                    <div className="mb-4">
                      <label className="form-label small text-muted fw-bold">Descrição Detalhada</label>
                      <textarea className="form-control bg-light border-0" rows="3" required placeholder="Forneça detalhes do produto..." value={currentProduct.description} onChange={(e) => setCurrentProduct({...currentProduct, description: e.target.value})}></textarea>
                    </div>

                    <div className="d-flex justify-content-end gap-2">
                      <button type="button" className="btn btn-light rounded-pill px-4" onClick={() => setShowModal(false)}>Cancelar</button>
                      <button type="submit" disabled={saving} className="btn bg-success text-white rounded-pill px-4 fw-bold">
                        {saving ? <FontAwesomeIcon icon={faSpinner} spin className="me-2" /> : null}
                        Salvar Produto
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
