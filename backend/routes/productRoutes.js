import express from 'express';
import Product from '../models/ProductModel.js';
import expressAsyncHandler from 'express-async-handler';
import { isAuth, isSellerOrAdmin, isAdmin } from '../utils.js';
import User from '../models/UserModel.js';
import { v2 as cloudinary } from 'cloudinary';
import crypto from 'crypto';
import mongoose from 'mongoose';
import Wallet from '../models/WalletModel.js';

const verifyProductOwnership = async (req, product) => {
  if (req.user?.isAdmin) return true;
  const userIdStr = String(req.user?._id || '');
  const prodSellerStr = String(product.seller || '');
  if (prodSellerStr === userIdStr) return true;
  const provider = await mongoose.model('Provider').findOne({
    _id: product.seller,
    $or: [{ ownerId: req.user._id }, { userId: req.user._id }],
  }).select('_id').lean();
  return Boolean(provider);
};

// Inicializa��o
const productRoutes = express.Router();

// Configura��o Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ----------------------------- Helpers -----------------------------

// Cache em memória para os IDs de fornecedores activos (TTL: 60 segundos)
// Evita 3 queries sequenciais ao MongoDB em cada pedido de pesquisa.
let _activeProviderCache = null;
let _activeProviderCacheAt = 0;
const ACTIVE_PROVIDER_CACHE_TTL = 60 * 1000; // 60 segundos

// Invalida o cache manualmente (chamar após alterações de estado de fornecedor)
export const invalidateActiveProviderCache = () => {
  _activeProviderCache = null;
  _activeProviderCacheAt = 0;
};

export const getActiveProviderIds = async () => {
  if (_activeProviderCache && (Date.now() - _activeProviderCacheAt) < ACTIVE_PROVIDER_CACHE_TTL) {
    return _activeProviderCache;
  }

  const sellers = await User.find({ 
    isSeller: true, 
    isApproved: true,
    isBanned: { $ne: true },
    isDeleted: { $ne: true }
  }, '_id seller.hasUsedFreeSale');
  const sellerUserIds = sellers.map(s => s._id);

  const providers = await mongoose.model('Provider').find({ 
    userId: { $in: sellerUserIds },
    status: { $nin: ['inactive', 'suspended', 'deleted'] }
  }, '_id userId');
  const providerIds = providers.map(p => p._id);

  const Wallet = mongoose.model('Wallet');
  const wallets = await Wallet.find({
    $or: [
      { ownerId: { $in: [...sellerUserIds, ...providerIds] } },
      { userId: { $in: sellerUserIds } }
    ]
  });

  const walletMap = new Map();
  wallets.forEach(w => {
    if (w.userId) walletMap.set(w.userId.toString(), w);
    if (w.ownerId) walletMap.set(w.ownerId.toString(), w);
  });

  const activeProviders = providers.filter(p => {
    const userObj = sellers.find(s => s._id.toString() === p.userId.toString());
    if (userObj && !userObj.seller?.hasUsedFreeSale) return true; // Primeira venda gratuita, sempre activo

    const wallet = walletMap.get(p.userId.toString()) || walletMap.get(p._id.toString());
    if (!wallet || wallet.balance < 50) {
      return false;
    }
    return true;
  });
  
  _activeProviderCache = activeProviders.map(p => p._id);
  _activeProviderCacheAt = Date.now();
  return _activeProviderCache;
};


const getFilteredProducts = async (query, additionalFilters = {}, showAllIsActive = false) => {
  const pageSize = parseInt(query.pageSize) || 10;
  const page = parseInt(query.page) || 1;
  const category = query.category || '';
  const price = query.price || '';
  const rating = query.rating || '';
  const order = query.order || '';
  const province = query.province || '';
  const searchQuery = query.query || '';
  const isAgriculturalParam = query.isAgricultural;
  const unitParam = query.unit || '';
  const originProvinceParam = query.originProvince || '';

  const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const queryFilter =
    searchQuery && searchQuery !== 'all'
      ? {
          $or: [
            { nome: { $regex: escapeRegex(searchQuery), $options: 'i' } },
            { name: { $regex: escapeRegex(searchQuery), $options: 'i' } },
            { description: { $regex: escapeRegex(searchQuery), $options: 'i' } },
            { originProvince: { $regex: escapeRegex(searchQuery), $options: 'i' } },
          ],
        }
      : {};

  const categoryFilter = category && category !== 'all' ? { category } : {};
  const provinceFilter = province && province !== 'all' ? { province } : {};
  const agriFilter = isAgriculturalParam === 'true' || isAgriculturalParam === true
    ? { isAgricultural: true }
    : isAgriculturalParam === 'false'
    ? { isAgricultural: false }
    : {};
  const unitFilter = unitParam && unitParam !== 'all' ? { unit: unitParam } : {};
  const originProvinceFilter = originProvinceParam && originProvinceParam !== 'all'
    ? { originProvince: { $regex: escapeRegex(originProvinceParam), $options: 'i' } }
    : {};
  const ratingFilter = rating && rating !== 'all' ? { rating: { $gte: Number(rating) } } : {};
  const priceFilter =
    price && price !== 'all'
      ? {
          price: {
            $gte: Number(price.split('-')[0]),
            $lte: Number(price.split('-')[1]),
          },
        }
      : {};

  const sortOrder =
    order === 'featured'
      ? { featured: -1 }
      : order === 'lowest'
      ? { price: 1 }
      : order === 'highest'
      ? { price: -1 }
      : order === 'toprated'
      ? { rating: -1 }
      : order === 'newest'
      ? { createdAt: -1 }
      : order === 'oldest'
      ? { createdAt: 1 }
      : { _id: -1 };

    // --- SELLER WALLET & ACTIVE SUPPLIER PRE-FILTER ---
    let activeProviderIds = null;
    if (!showAllIsActive) {
      activeProviderIds = await getActiveProviderIds();
    }
  
    const filters = {
      ...queryFilter,
      ...categoryFilter,
      ...priceFilter,
      ...ratingFilter,
      ...provinceFilter,
      ...agriFilter,
      ...unitFilter,
      ...originProvinceFilter,
      ...additionalFilters,
      ...(showAllIsActive ? {} : { isActive: true }),
      ...(activeProviderIds ? { seller: { $in: activeProviderIds } } : {})
    };

  const [products, countProducts] = await Promise.all([
    Product.find(filters)
      .populate({ 
        path: 'seller', 
        populate: [
          { path: 'subcategoryId' }, 
          { path: 'userId', populate: { path: 'seller.province', model: 'Province' } }
        ] 
      })
      .populate('category province conditionStatus qualityType size color')
      .sort(sortOrder)
      .skip(pageSize * (page - 1))
      .limit(pageSize)
      .lean(),
    Product.countDocuments(filters),
  ]);

  // Excluir estritamente produtos sem fornecedor válido (populate retornou null)
  // Isto garante que contagens e listagens são consistentes.
  const validProducts = showAllIsActive
    ? products
    : products.filter(p => {
        if (!p.seller || typeof p.seller !== 'object') return false; // sem Provider válido
        if (p.seller.status === 'inactive' || p.seller.status === 'suspended') return false;
        return true;
      });

  const mappedProducts = validProducts.map(p => {
    if (p.seller && typeof p.seller === 'object' && p.seller.userId && typeof p.seller.userId === 'object') {
      p.isSellerOpen = p.seller.userId.seller?.openstore !== false;
    }
    // Normalizar productType se não estiver explícito
    if (!p.productType) {
      p.productType = (p.isDigital === true || p.digitalType) ? 'DIGITAL' : 'PHYSICAL';
    }
    p.isDigital = String(p.productType).toUpperCase() === 'DIGITAL';
    return p;
  });

  return { products: mappedProducts, countProducts, page, pages: Math.ceil(countProducts / pageSize) };
};

// ----------------------------- ROTAS -----------------------------

// GET /products/admin/all (Retorna TODOS os produtos para o painel Admin Web)
productRoutes.get('/admin/all', isAuth, isAdmin, expressAsyncHandler(async (req, res) => {
  const products = await Product.find({})
    .populate({ path: 'seller', populate: [{ path: 'subcategoryId' }, { path: 'userId' }] })
    .populate('category province conditionStatus qualityType size color')
    .sort({ createdAt: -1 })
    .lean();

  const mappedProducts = products.map(p => {
    if (p.seller && typeof p.seller === 'object' && p.seller.userId && typeof p.seller.userId === 'object') {
      p.isSellerOpen = p.seller.userId.seller?.openstore !== false;
    }
    return p;
  });

  res.send({ products: mappedProducts, pages: 1 });
}));

// GET /products (lista com filtros + paginao)
productRoutes.get('/', async (req, res) => {
  try {
    const sellerQuery = req.query.seller || '';
    // Exclude literal "undefined" string sent by mistake from frontend
    const seller = (sellerQuery === 'undefined') ? '' : sellerQuery;
    
    let sellerFilter = {};
    if (seller && mongoose.Types.ObjectId.isValid(seller)) {
      const provider = await mongoose.model('Provider').findOne({ $or: [{ ownerId: seller }, { userId: seller }] });
      sellerFilter = { seller: provider ? provider._id : seller };
    } else if (seller) {
      sellerFilter = { seller };
    }
    const showAllIsActive = !!seller;

    const { products, pages } = await getFilteredProducts(req.query, sellerFilter, showAllIsActive);
    res.send({ products, pages });
  } catch (error) {
    res.status(500).send({ message: 'Erro ao carregar produtos', error });
  }
});

// GET /products/bycategory
productRoutes.get('/bycategory', async (req, res) => {
  try {
    const activeProviderIds = await getActiveProviderIds();

    const categoriesWithProducts = await Product.aggregate([
      { 
        $match: { 
          isActive: true,
          seller: { $in: activeProviderIds }
        } 
      },
      {
        $lookup: {
          from: 'categories',
          localField: 'category',
          foreignField: '_id',
          as: 'categoryDetails',
        },
      },
      { $unwind: '$categoryDetails' },
      {
        $lookup: {
          from: 'providers',
          localField: 'seller',
          foreignField: '_id',
          as: 'sellerDetails',
        },
      },
      { $unwind: { path: '$sellerDetails', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'users',
          localField: 'sellerDetails.userId',
          foreignField: '_id',
          as: 'sellerUserDetails',
        },
      },
      { $unwind: { path: '$sellerUserDetails', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: '$categoryDetails._id',
          category: { $first: '$categoryDetails' },
          products: {
            $push: {
              _id: '$_id',
              nome: '$nome',
              name: '$name',
              slug: '$slug',
              description: '$description',
              image: '$image',
              price: '$price',
              countInStock: '$countInStock',
              onSale: '$onSale',
              discount: '$discount',
              isAgricultural: '$isAgricultural',
              unit: '$unit',
              minOrderQuantity: '$minOrderQuantity',
              allowDecimalQuantity: '$allowDecimalQuantity',
              packagingOptions: '$packagingOptions',
              originProvince: '$originProvince',
              harvestYear: '$harvestYear',
              isActive: '$isActive',
              seller: '$sellerDetails',
              isSellerOpen: { $ifNull: ['$sellerUserDetails.seller.openstore', true] }
            },
          },
        },
      },
      { $sort: { 'category.name': 1 } },
    ]);

    res.status(200).json({ categoriesWithProducts });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar categorias com produtos.' });
  }
});


// Add review to product
productRoutes.post('/:id/reviews', isAuth, expressAsyncHandler(async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (product) {
      if (product.reviews.find((x) => x.name === req.user.name)) {
        return res.status(400).send({ message: 'J� possui um coment�rio adicionado' });
      }

      const review = {
        user: req.user._id,
        name: req.user.name,
        rating: Number(req.body.rating),
        comment: req.body.comment,
      };
      product.reviews.push(review);
      product.numReviews = product.reviews.length;
      product.rating = product.reviews.reduce((acc, curr) => acc + curr.rating, 0) / product.reviews.length;

      const updatedProduct = await product.save();
      res.status(201).send({
        message: 'Coment�rio adicionado com sucesso',
        review: updatedProduct.reviews[updatedProduct.reviews.length - 1],
        numReviews: product.numReviews,
        rating: product.rating,
        product: updatedProduct,
      });
    } else {
      res.status(404).send({ message: 'Produto n�o encontrado' });
    }
  } catch (error) {
    res.status(500).send({ message: 'Erro ao adicionar coment�rio', error });
  }
}));

// GET /products/bycategory/:id
productRoutes.get('/bycategory/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).send({ message: 'ID de categoria inv�lido' });
    }

    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;

    const activeProviderIds = await getActiveProviderIds();

    const filter = { 
      category: id, 
      isActive: true,
      seller: { $in: activeProviderIds }
    };

    const [products, totalProducts] = await Promise.all([
      Product.find(filter)
        .populate({ path: 'seller', populate: [{ path: 'subcategoryId' }, { path: 'userId' }] })
        .populate('category province')
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Product.countDocuments(filter),
    ]);

    const mappedProducts = products.map(p => {
      if (p.seller && typeof p.seller === 'object' && p.seller.userId && typeof p.seller.userId === 'object') {
        p.isSellerOpen = p.seller.userId.seller?.openstore !== false;
      }
      return p;
    });

    res.status(200).json({
      totalPages: Math.ceil(totalProducts / pageSize),
      currentPage: page,
      totalProducts,
      products: mappedProducts,
    });
  } catch (error) {
    res.status(500).send({ message: 'Erro ao buscar produtos pela categoria', error });
  }
});


// Get products on sale
productRoutes.get('/onsale', expressAsyncHandler(async (req, res) => {
  try {
    const { products, countProducts, page, pages } = await getFilteredProducts(req.query, { onSale: true });
    res.send({ products, countProducts, page, pages });
  } catch (error) {
    res.status(500).send({ message: 'Erro ao buscar produtos em promo��o', error });
  }
}));

// PUT /products/:id  (atualiza produto)
productRoutes.put('/:id', isAuth, isSellerOrAdmin, expressAsyncHandler(async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).send({ message: 'Produto não encontrado' });

    const isOwner = await verifyProductOwnership(req, product);
    if (!isOwner) {
      return res.status(403).send({ message: 'Sem permissão para editar este produto.' });
    }

    const comissionPercentage = parseFloat(process.env.COMISSION_PRICE) || 0.3;
    const priceFromSeller = req.body.price !== undefined ? parseFloat(req.body.price) : Number(product.priceFromSeller ?? product.price);
    const countInStockVal = req.body.countInStock !== undefined ? Number(req.body.countInStock) : Number(product.countInStock);
    const minOrderQtyVal = req.body.minOrderQuantity !== undefined ? Number(req.body.minOrderQuantity) : Number(product.minOrderQuantity || 1);

    if (isNaN(priceFromSeller) || priceFromSeller < 0) {
      return res.status(400).send({ message: 'O preço deve ser um valor válido não negativo.' });
    }
    if (isNaN(countInStockVal) || countInStockVal < 0) {
      return res.status(400).send({ message: 'O estoque deve ser um valor válido não negativo.' });
    }
    if (isNaN(minOrderQtyVal) || minOrderQtyVal <= 0) {
      return res.status(400).send({ message: 'A quantidade mínima deve ser maior que zero.' });
    }

    const cleanProvince = (req.body.province && mongoose.Types.ObjectId.isValid(req.body.province))
      ? req.body.province
      : product.province;

    const { seller, rating, numReviews, reviews, ...safeBody } = req.body;
    const resolvedNome = (safeBody.nome || safeBody.name || product.nome || '').trim();
    const resolvedName = (safeBody.name || safeBody.nome || product.name || '').trim();
    const resolvedBrand = (safeBody.brand || product.brand || (safeBody.isAgricultural || product.isAgricultural ? 'Produção Local' : 'Genérico')).trim();

    if (safeBody.onSale) {
      const pct = Number(safeBody.onSalePercentage || 0);
      const discount = priceFromSeller * (pct / 100);
      const finalPrice = priceFromSeller - discount;

      Object.assign(product, {
        ...safeBody,
        nome: resolvedNome,
        name: resolvedName,
        brand: resolvedBrand,
        province: cleanProvince,
        countInStock: countInStockVal,
        minOrderQuantity: minOrderQtyVal,
        priceFromSeller,
        priceComission: 0,
        price: finalPrice,
        comissionPercentage,
        discount,
        onSale: true,
        onSalePercentage: pct,
        sellerEarningsAfterDiscount: finalPrice,
      });
    } else {
      Object.assign(product, {
        ...safeBody,
        nome: resolvedNome,
        name: resolvedName,
        brand: resolvedBrand,
        province: cleanProvince,
        countInStock: countInStockVal,
        minOrderQuantity: minOrderQtyVal,
        priceFromSeller,
        priceComission: 0,
        price: priceFromSeller,
        comissionPercentage,
        discount: 0,
        onSale: false,
        onSalePercentage: 0,
        sellerEarningsAfterDiscount: 0,
      });
    }

    await product.save();
    const appIo = req.app.get('io');
    if (appIo) appIo.emit('newProduct', product);
    res.send({ message: 'Produto atualizado com Sucesso', product });
  } catch (error) {
    const errorMessage = error.response?.data?.message || error.message || 'Erro ao salvar o produto.';
    console.log(errorMessage);
    res.status(500).send({ message: 'Erro ao atualizar o produto', errorMessage });
  }
}));

// DELETE /products/:id
productRoutes.delete(
  '/:id',
  isAuth,
  isSellerOrAdmin,
  expressAsyncHandler(async (req, res) => {
    try {
      const product = await Product.findById(req.params.id);
      if (!product) return res.status(404).send({ message: 'Produto não encontrado' });

      const isOwner = await verifyProductOwnership(req, product);
      if (!isOwner) {
        return res.status(403).send({ message: 'Sem permissão para remover este produto.' });
      }

      await product.deleteOne();
      const appIo = req.app.get('io');
      if (appIo) appIo.emit('productDeleted', { _id: req.params.id });
      res.send({ message: 'Produto removido com sucesso' });
    } catch (error) {
      res.status(500).send({ message: 'Erro ao remover o produto', error });
    }
  })
);

// POST /products  (cria produto)
productRoutes.post('/', isAuth, isSellerOrAdmin, expressAsyncHandler(async (req, res) => {
  try {
    if (!req.body.image) {
      return res.status(400).send({ message: 'A imagem do produto é obrigatória' });
    }

    const comission_price = parseFloat(process.env.COMISSION_PRICE) || 0.3;
    const priceFromSeller = parseFloat(req.body.price);
    const countInStockVal = req.body.countInStock !== undefined ? Number(req.body.countInStock) : 0;
    const minOrderQtyVal = req.body.minOrderQuantity !== undefined ? Number(req.body.minOrderQuantity) : 1;

    if (isNaN(priceFromSeller) || priceFromSeller < 0) {
      return res.status(400).send({ message: 'O preço deve ser um valor válido não negativo.' });
    }
    if (isNaN(countInStockVal) || countInStockVal < 0) {
      return res.status(400).send({ message: 'O estoque deve ser um valor válido não negativo.' });
    }
    if (isNaN(minOrderQtyVal) || minOrderQtyVal <= 0) {
      return res.status(400).send({ message: 'A quantidade mínima deve ser maior que zero.' });
    }

    const user = await User.findById(req.user._id);
    const ProviderModel = mongoose.model('Provider');
    let provider = null;
    if (req.user.isAdmin && req.body.seller && mongoose.Types.ObjectId.isValid(req.body.seller)) {
      provider = await ProviderModel.findOne({
        $or: [{ _id: req.body.seller }, { userId: req.body.seller }, { ownerId: req.body.seller }],
      });
    }
    if (!provider) {
      provider = await ProviderModel.findOne({ $or: [{ ownerId: req.user._id }, { userId: req.user._id }] });
    }

    if (!provider) {
      return res.status(400).send({ message: 'Provider profile not found for this user.' });
    }

    const initialKeys = Array.isArray(req.body.initialKeys) 
      ? req.body.initialKeys.map(k => (typeof k === 'string' ? { key: k.trim() } : k)).filter(k => k && k.key)
      : [];

    const cleanProvince = (req.body.province && mongoose.Types.ObjectId.isValid(req.body.province))
      ? req.body.province
      : null;

    const { seller, rating, numReviews, reviews, ...safeBody } = req.body;
    const resolvedNome = (safeBody.nome || safeBody.name || '').trim();
    const resolvedName = (safeBody.name || safeBody.nome || '').trim();
    const resolvedBrand = (safeBody.brand || '').trim() || (safeBody.isAgricultural ? 'Produção Local' : 'Genérico');

    const newProduct = new Product({
      ...safeBody,
      nome: resolvedNome,
      name: resolvedName,
      brand: resolvedBrand,
      description: safeBody.description || resolvedNome,
      province: cleanProvince,
      seller: provider._id,
      priceFromSeller,
      priceComission: 0,
      price: priceFromSeller,
      countInStock: countInStockVal,
      minOrderQuantity: minOrderQtyVal,
      comissionPercentage: comission_price,
      isActive: req.user.isAdmin ? true : user.isApproved,
      isSellerOpen: user.seller?.openstore !== false,
      slug: crypto.randomBytes(3).toString('hex'),
      productType: safeBody.productType || 'PHYSICAL',
      digitalType: safeBody.digitalType || 'KEY',
      digitalDeliveryMode: safeBody.digitalDeliveryMode || 'AUTOMATIC',
      digitalInstructions: safeBody.digitalInstructions || '',
      digitalStockKeys: initialKeys,
    });

    if (safeBody.productType === 'DIGITAL' && safeBody.digitalDeliveryMode === 'AUTOMATIC' && initialKeys.length > 0) {
      newProduct.countInStock = initialKeys.length;
    }

    if (safeBody.onSale) {
      newProduct.discount = priceFromSeller * (Number(safeBody.onSalePercentage || 0) / 100);
      newProduct.price = priceFromSeller - newProduct.discount;
      newProduct.sellerEarningsAfterDiscount = newProduct.price;
    }

    const product = await newProduct.save();
    const appIo = req.app.get('io');
    if (appIo) appIo.emit('newProduct', product);
    res.send({ message: 'Produto criado', product });
  } catch (error) {
    res.status(500).send({ message: 'Erro no servidor', error: error.message });
  }
}));

// POST /products/:id/digital-keys (Adiciona chaves de licença a um produto digital)
productRoutes.post('/:id/digital-keys', isAuth, isSellerOrAdmin, expressAsyncHandler(async (req, res) => {
  try {
    const { keys } = req.body; // Array de strings ou string única separada por vírgulas/linhas
    if (!keys) {
      return res.status(400).send({ message: 'Nenhuma chave fornecida.' });
    }

    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).send({ message: 'Produto não encontrado.' });
    }

    if (product.productType !== 'DIGITAL') {
      return res.status(400).send({ message: 'Este produto não é um produto digital.' });
    }

    let keysList = [];
    if (Array.isArray(keys)) {
      keysList = keys.map(k => (typeof k === 'string' ? k.trim() : k)).filter(Boolean);
    } else if (typeof keys === 'string') {
      keysList = keys.split(/[\n,]+/).map(k => k.trim()).filter(Boolean);
    }

    if (keysList.length === 0) {
      return res.status(400).send({ message: 'Nenhuma chave válida encontrada.' });
    }

    const newKeyObjs = keysList.map(k => ({ key: k, isUsed: false }));
    product.digitalStockKeys.push(...newKeyObjs);

    // Recalcula o stock total com base em chaves não utilizadas
    const availableCount = product.digitalStockKeys.filter(k => !k.isUsed).length;
    product.countInStock = availableCount;

    await product.save();
    res.send({ 
      message: `${keysList.length} chaves adicionadas com sucesso.`, 
      countInStock: product.countInStock,
      totalKeys: product.digitalStockKeys.length
    });
  } catch (error) {
    res.status(500).send({ message: 'Erro ao adicionar chaves digitais', error: error.message });
  }
}));

// GET /products/slug/:slug
productRoutes.get('/slug/:slug', async (req, res) => {
  try {
    const product = await Product.findOne({ slug: req.params.slug })
      .populate({ 
        path: 'seller', 
        populate: [
          { path: 'subcategoryId' }, 
          { path: 'userId', populate: { path: 'seller.province', model: 'Province' } }
        ] 
      })
      .populate('category conditionStatus qualityType size color')
      .lean();

    if (!product) return res.status(404).send({ message: 'Produto não encontrado' });
    
    if (product.seller && typeof product.seller === 'object' && product.seller.userId && typeof product.seller.userId === 'object') {
      product.isSellerOpen = product.seller.userId.seller?.openstore !== false;
    }
    res.send(product);
  } catch (error) {
    res.status(500).send({ message: 'Erro ao buscar produto', error });
  }
});

// Get distinct categories
productRoutes.get('/categories', async (req, res) => {
  try {
    const categories = await Product.find({ isActive: true }).distinct('category');
    res.send(categories);
  } catch (error) {
    res.status(500).send({ message: 'Erro ao buscar categorias', error });
  }
});


// PATCH /products/:id/toggle-status
productRoutes.patch(
  '/:id/toggle-status',
  isAuth,
  isSellerOrAdmin, // garante que s� vendedor/admin pode alterar
  expressAsyncHandler(async (req, res) => {
    try {
      const product = await Product.findById(req.params.id);
      if (!product) return res.status(404).send({ message: 'Produto n�o encontrado' });

      const isOwner = await verifyProductOwnership(req, product);
      if (!isOwner) {
        return res.status(403).send({ message: 'Sem permissão para alterar este produto.' });
      }

      // Alterna o status
      product.isActive = !product.isActive;

      await product.save();

      // Notifica clientes via socket.io
      const appIo = req.app.get('io');
      if (appIo) appIo.emit('productStatusChanged', { _id: product._id, isActive: product.isActive });

      res.status(200).send({
        message: `Produto ${product.isActive ? 'ativado' : 'desativado'} com sucesso`,
        product,
      });
    } catch (error) {
      console.error('Erro ao alternar status do produto:', error);
      res.status(500).send({ message: 'Erro ao atualizar status do produto', error });
    }
  })
);




// GET /products/categoriesWithCount - apenas categorias com produtos de fornecedores activos
productRoutes.get('/categoriesWithCount', async (req, res) => {
  try {
    // Reutiliza a mesma lógica de filtragem de fornecedores activos
    const activeProviderIds = await getActiveProviderIds();

    const categories = await Product.aggregate([
      // 1. Apenas produtos activos de fornecedores activos
      { 
        $match: { 
          isActive: true,
          seller: { $in: activeProviderIds }
        } 
      },
      // 2. Agrupar por categoria e contar
      { $group: { _id: '$category', count: { $sum: 1 } } },
      // 3. Remover produtos sem categoria
      { $match: { _id: { $ne: null } } },
      // 4. Obter detalhes da categoria
      {
        $lookup: {
          from: 'categories',
          localField: '_id',
          foreignField: '_id',
          as: 'categoryDetails',
        },
      },
      // 5. Ignorar categorias sem detalhes registados
      { $unwind: { path: '$categoryDetails', preserveNullAndEmptyArrays: false } },
      // 6. Projectar campos necessários
      {
        $project: {
          _id: '$categoryDetails._id',
          name: '$categoryDetails.nome',
          image: '$categoryDetails.image',
          count: 1,
        },
      },
      { $sort: { name: 1 } },
    ]);

    res.status(200).json({ categories });
  } catch (error) {
    console.error('Erro em categoriesWithCount:', error);
    res.status(500).json({ error: 'Erro ao buscar categorias' });
  }
});

// Search products
productRoutes.get('/search', expressAsyncHandler(async (req, res) => {
  try {
    const { products, countProducts, page, pages } = await getFilteredProducts(req.query);
    res.send({ products, countProducts, page, pages });
  } catch (error) {
    res.status(500).send({ message: 'Erro ao buscar produtos', error });
  }
}));

// GET /products/:id
productRoutes.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    let product;

    // If it's a valid ObjectId, search by _id; otherwise search by slug
    if (mongoose.Types.ObjectId.isValid(id)) {
      product = await Product.findById(id)
        .populate({ 
          path: 'seller', 
          populate: [
            { path: 'subcategoryId' }, 
            { path: 'userId', populate: { path: 'seller.province', model: 'Province' } }
          ] 
        })
        .populate('color size category province qualityType conditionStatus')
        .lean();
    }

    // Fallback: search by slug
    if (!product) {
      product = await Product.findOne({ slug: id })
        .populate({ 
          path: 'seller', 
          populate: [
            { path: 'subcategoryId' }, 
            { path: 'userId', populate: { path: 'seller.province', model: 'Province' } }
          ] 
        })
        .populate('color size category province qualityType conditionStatus')
        .lean();
    }

    if (!product) return res.status(404).send({ message: 'Produto não encontrado' });
    
    if (product.seller && typeof product.seller === 'object' && product.seller.userId && typeof product.seller.userId === 'object') {
      product.isSellerOpen = product.seller.userId.seller?.openstore !== false;
    }
    res.send(product);
  } catch (error) {
    res.status(500).send({ message: 'Erro ao buscar o produto', error });
  }
});

export default productRoutes;

