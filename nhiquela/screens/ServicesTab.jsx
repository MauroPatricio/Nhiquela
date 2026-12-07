import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator, Dimensions, Image, ScrollView } from 'react-native';
import { io } from 'socket.io-client';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import api from '../hooks/createConnectionApi';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useToast } from 'react-native-toast-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width } = Dimensions.get('window');


const carouselData = [
  /* Oculto para a próxima versão
  {
    id: '1',
    title: 'Tem uma lista de compras ou receita?',
    subtitle: 'Faça upload e nós tratamos de tudo!',
    icon: 'file-document-outline',
    bgColor: '#9333EA',
  },
  */
  {
    id: '1',
    title: 'Reboque',
    subtitle: 'Assistência rápida na estrada',
    image: require('../assets/images/reboque.png'),
  },
  {
    id: '2',
    title: 'Mudanças',
    subtitle: 'Transporte seguro e profissional',
    image: require('../assets/images/mudancas.png'),
  },
  {
    id: '3',
    title: 'Gás',
    subtitle: 'O seu gás em casa em minutos',
    image: require('../assets/images/gas.png'),
  },
  {
    id: '4',
    title: 'Entregas Rápidas',
    subtitle: 'A sua encomenda, sempre a horas',
    image: require('../assets/images/entregas.png'),
  }
];

export default function ServicesTab() {
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigation = useNavigation();
  const toast = useToast();

  useEffect(() => {
    fetchCatalog();
  }, []);


  const scrollViewRef = useRef(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      let nextIndex = (currentIndex + 1) % carouselData.length;
      if (scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ x: nextIndex * (width - 40), animated: true });
      }
      setCurrentIndex(nextIndex);
    }, 4000);
    return () => clearInterval(interval);
  }, [currentIndex]);

  const scrollNext = () => {
    let nextIndex = (currentIndex + 1) % carouselData.length;
    if (scrollViewRef.current) scrollViewRef.current.scrollTo({ x: nextIndex * (width - 40), animated: true });
    setCurrentIndex(nextIndex);
  };

  const scrollPrev = () => {
    let prevIndex = currentIndex === 0 ? carouselData.length - 1 : currentIndex - 1;
    if (scrollViewRef.current) scrollViewRef.current.scrollTo({ x: prevIndex * (width - 40), animated: true });
    setCurrentIndex(prevIndex);
  };

  const renderCarouselItem = ({ item }) => {
    return (
      <View style={[styles.carouselCard, { backgroundColor: item.bgColor || '#FFF' }]}>
        {item.image && (
          <Image 
            source={typeof item.image === 'string' ? { uri: item.image } : item.image} 
            style={styles.carouselImage} 
            contentFit="cover" 
            transition={300}
            cachePolicy="memory-disk"
          />
        )}
        {/* Overlay escuro para imagens */}
        {item.image && <View style={styles.carouselOverlay} />}
        
        <View style={styles.carouselContent}>
          <View style={{ flex: 1 }}>
            <Text style={styles.carouselTitle}>{item.title}</Text>
            <Text style={styles.carouselSubtitle}>{item.subtitle}</Text>
          </View>
          {item.icon && <MaterialCommunityIcons name={item.icon} size={40} color="#FFF" style={styles.carouselIcon} />}
        </View>
      </View>
    );
  };

  const renderCarousel = () => (
    <View style={styles.carouselContainer}>
      <ScrollView
        ref={scrollViewRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          const index = Math.round(event.nativeEvent.contentOffset.x / (width - 40));
          setCurrentIndex(index);
        }}
      >
        {carouselData.map((item, index) => (
          <React.Fragment key={item.id}>
            {renderCarouselItem({ item })}
          </React.Fragment>
        ))}
      </ScrollView>
      {/* Setas de navegação */}
      <View style={styles.carouselArrowsContainer} pointerEvents="box-none">
        <TouchableOpacity style={styles.carouselArrowButton} onPress={scrollPrev}>
          <MaterialCommunityIcons name="chevron-left" size={24} color="#FFF" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.carouselArrowButton} onPress={scrollNext}>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>
      {/* Indicadores do Slide */}
      <View style={styles.carouselDotsContainer} pointerEvents="none">
        {carouselData.map((_, idx) => (
          <View key={idx} style={[styles.carouselDot, currentIndex === idx && styles.carouselDotActive]} />
        ))}
      </View>
    </View>
  );

  const fetchCatalog = async () => {
    try {
      // Buscar todas as subcategorias de provedores em vez do antigo catálogo
      const { data } = await api.get('/provider-subcategories');
      
      const grouped = {};
      const itemsList = Array.isArray(data) ? data : [];
      
      itemsList.forEach((sub) => {
        // Ignorar categorias inativas
        if (sub.isActive === false) return;

        let typeName = "Serviços disponíveis";
        const typeId = 'services_group';
        
        if (!grouped[typeId]) {
          grouped[typeId] = { _id: typeId, name: typeName, services: [] };
        }
        
        grouped[typeId].services.push({
          ...sub,
          description: (sub.description && sub.description.trim()) || (sub.providerTypeId && sub.providerTypeId.description && sub.providerTypeId.description.trim()) || 'Serviço disponível',
          icon: sub.iconUrl || sub.icon || 'toolbox-outline'
        });
      });

      let finalCatalog = Object.values(grouped);

      // Prepend Nhiquela Import manually
      if (finalCatalog.length > 0) {
        finalCatalog[0].services.unshift({
          _id: 's_import',
          name: 'Nhiquela Import',
          description: 'Compre direto da China. Nós tratamos da cotação, compra e envio até si.',
          icon: 'airplane-takeoff',
          isSpecialAction: 'IMPORT'
        });
      }

      // Fallback caso a base de dados não tenha subcategorias cadastradas ainda
      if (finalCatalog.length === 0) {
        finalCatalog = [
          {
            _id: 'default_cat',
            name: 'Serviços Disponíveis',
            services: [
              { _id: 's_reboque', name: 'Reboque Auto', description: 'Assistência rápida de reboque na estrada 24/7', icon: 'tow-truck' },
              { _id: 's_mudancas', name: 'Mudanças & Cargas', description: 'Transporte de móveis e mercadorias com segurança', icon: 'truck-outline' },
              { _id: 's_gas', name: 'Gás Doméstico', description: 'Entrega rápida de botijões de gás em casa', icon: 'gas-cylinder' },
              { _id: 's_entregas', name: 'Entregas Rápidas', description: 'Envio de encomendas e documentos em minutos', icon: 'package-variant-closed' }
            ]
          }
        ];
      }
      
      setCatalog(finalCatalog);
    } catch (error) {
      console.error('Erro ao buscar o catálogo de serviços, a usar catálogo de reserva:', error);
      setCatalog([
        {
          _id: 'default_cat',
          name: 'Serviços Disponíveis',
          services: [
            { _id: 's_reboque', name: 'Reboque Auto', description: 'Assistência rápida de reboque na estrada 24/7', icon: 'tow-truck' },
            { _id: 's_mudancas', name: 'Mudanças & Cargas', description: 'Transporte de móveis e mercadorias com segurança', icon: 'truck-outline' },
            { _id: 's_gas', name: 'Gás Doméstico', description: 'Entrega rápida de botijões de gás em casa', icon: 'gas-cylinder' },
            { _id: 's_entregas', name: 'Entregas Rápidas', description: 'Envio de encomendas e documentos em minutos', icon: 'package-variant-closed' }
          ]
        }
      ]);
      // Add it to fallback too
      setCatalog(prev => {
        const newCat = [...prev];
        newCat[0].services.unshift({
          _id: 's_import',
          name: 'Nhiquela Import',
          description: 'Compre direto da China. Nós tratamos da cotação, compra e envio até si.',
          icon: 'airplane-takeoff',
          isSpecialAction: 'IMPORT'
        });
        return newCat;
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const isProd = process.env.NODE_ENV === 'production';
    let socketUrl = process.env.EXPO_PUBLIC_SOCKET_URL || process.env.REACT_APP_SOCKET_URL;
    if (!socketUrl || (isProd && /localhost|127\.0\.0\.1/.test(socketUrl))) {
      socketUrl = (typeof api === 'string' ? api : api.defaults?.baseURL || 'https://api.nhiquelaservicos.com/api').replace(/\/api\/?$/, '');
    }
    
    const socket = io(socketUrl, { transports: ['websocket'] });
    
    socket.on('catalogUpdated', () => {
      fetchCatalog();
    });

    return () => {
      socket.off('catalogUpdated');
      socket.disconnect();
    };
  }, []);

  const handleServiceSelect = async (service) => {
    if (service.isSpecialAction === 'IMPORT') {
      const storedUserData = await AsyncStorage.getItem('userData');
      if (storedUserData) {
        navigation.navigate('ImportScreen');
      } else {
        navigation.navigate('Login');
      }
    } else {
      navigation.navigate('RequestService', { selectedService: service });
    }
  };

  const renderServiceCard = ({ item: service }) => {
    // Definir cores de fundo baseadas no ícone ou aleatório/fixo
    const iconColors = {
      'motorbike': { color: '#A855F7', bg: '#F3E8FF' },
      'car': { color: '#3B82F6', bg: '#E0F2FE' },
      'cart-outline': { color: '#22C55E', bg: '#DCFCE7' },
      'package-variant-closed': { color: '#A855F7', bg: '#F3E8FF' },
      'truck-outline': { color: '#D97706', bg: '#FEF3C7' },
      'tow-truck': { color: '#EF4444', bg: '#FEE2E2' },
      'dots-horizontal': { color: '#6B7280', bg: '#F3F4F6' },
      'toolbox-outline': { color: '#7F00FF', bg: '#F3E8FF' }
    };
    
    // Obter cor mapeada pelo ícone, senão usar um default subtil
    let iconName = service.icon || 'toolbox-outline';
    
    if (service.name && service.name.toLowerCase().includes('reboque')) {
      iconName = 'tow-truck';
    } else if (service.name && service.name.toLowerCase().includes('mudan')) {
      iconName = 'truck-outline';
    } else if (service.name && (service.name.toLowerCase().includes('box') || service.name.toLowerCase().includes('carga') || service.name.toLowerCase().includes('encomenda'))) {
      iconName = 'package-variant-closed';
    } else if (service.name && (service.name.toLowerCase().includes('gás') || service.name.toLowerCase().includes('gas'))) {
      iconName = 'gas-cylinder';
    } else if (service.name && (service.name.toLowerCase().includes('deliver') || service.name.toLowerCase().includes('mototaxi') || service.name.toLowerCase().includes('mota'))) {
      iconName = 'moped';
    } else if (!iconName.startsWith('http')) {
      if (iconName === 'motorcycle') iconName = 'motorbike';
      if (iconName === 'truck-pickup') iconName = 'truck-outline';
      if (iconName === 'car-crash') iconName = 'tow-truck';
      if (iconName === 'gas-pump' || iconName === 'fire' || iconName === 'burn') iconName = 'gas-cylinder';
      if (iconName === 'truck-loading') iconName = 'truck-delivery';
      if (iconName === 'dolly') iconName = 'cart-outline';
      if (iconName === 'shipping-fast') iconName = 'truck-fast';
      if (iconName === 'ellipsis-h') iconName = 'dots-horizontal';
      if (iconName === 'taxi') iconName = 'taxi';
      if (iconName === 'biking') iconName = 'moped';
    }

    const mapped = iconColors[iconName] || { color: '#7F00FF', bg: '#F3E8FF' };

    return (
      <TouchableOpacity
        style={styles.gridCard}
        activeOpacity={0.8}
        onPress={() => handleServiceSelect(service)}
      >
        <View style={[styles.cardIconCircle, { backgroundColor: iconName.startsWith('http') ? 'transparent' : mapped.bg, overflow: 'hidden' }]}>
          {iconName.startsWith('http') ? (
            <Image source={{ uri: iconName }} style={{ width: '100%', height: '100%', contentFit: 'cover', borderRadius: 25 }} />
          ) : (
            <MaterialCommunityIcons name={iconName} size={32} color={mapped.color} />
          )}
        </View>
        <Text style={styles.gridCardTitle} numberOfLines={1}>{service.name}</Text>
        {service.description && service.description.trim() !== '' && (
          <Text style={styles.gridCardSubtitle} numberOfLines={2}>{service.description}</Text>
        )}
      </TouchableOpacity>
    );
  };

  const renderCategoryBlock = ({ item: category }) => {
    if (!category.services || category.services.length === 0) return null;
    
    return (
      <View style={styles.categoryBlock}>
        <View style={styles.categoryHeader}>
          <Text style={styles.categoryTitle}>{category.name}</Text>
          <View style={styles.badgeCount}>
            <Text style={styles.badgeText}>{category.services.length}</Text>
          </View>
        </View>
        <FlatList
          data={category.services}
          keyExtractor={(s) => s._id.toString()}
          renderItem={renderServiceCard}
          numColumns={2}
          columnWrapperStyle={styles.columnWrapper}
          scrollEnabled={false}
        />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Catálogo de Serviços</Text>
        <Text style={styles.headerSubtitle}>Encontre o profissional que precisa.</Text>
      </View>

      {loading ? (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color="#7F00FF" />
          <Text style={styles.loaderText}>A carregar catálogo...</Text>
        </View>
      ) : (
        <FlatList
          data={catalog}
          keyExtractor={(c) => c._id.toString()}
          renderItem={renderCategoryBlock}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={renderCarousel()}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <MaterialCommunityIcons name="toolbox-outline" size={60} color="#ccc" />
              <Text style={styles.emptyText}>Sem serviços disponíveis de momento.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  header: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 15,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  headerTitle: { fontSize: 28, fontWeight: '900', color: '#1A1A1A' },
  headerSubtitle: { fontSize: 16, color: '#666', marginTop: 4 },
  

  listContainer: { padding: 20, paddingBottom: 100 },
  
  carouselContainer: {
    height: 120,
    marginBottom: 25,
    borderRadius: 16,
    overflow: 'hidden',
  },
  carouselCard: {
    width: width - 40,
    height: 120,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: 20,
  },
  carouselImage: {
    ...StyleSheet.absoluteFillObject,
    width: undefined,
    height: undefined,
  },
  carouselOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  carouselContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  carouselTitle: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  carouselSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
  },
  carouselIcon: {
    marginLeft: 15,
  },

  carouselArrowsContainer: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    zIndex: 3,
  },
  carouselArrowButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  carouselDotsContainer: {
    position: 'absolute',
    bottom: 10,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  carouselDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.5)',
    marginHorizontal: 3,
  },
  carouselDotActive: {
    backgroundColor: '#FFF',
    width: 12,
  },

  
  categoryBlock: {
    marginBottom: 25,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 15,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 15,
  },
  categoryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#333',
    marginRight: 10,
  },
  badgeCount: {
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: {
    color: '#7F00FF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  
  gridCard: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 15,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#F3F4F6',
    height: 'auto',
    minHeight: 130,
  },
  cardIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  gridCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    color: '#1A1A1A'
  },
  gridCardSubtitle: {
    fontSize: 10,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 12,
  },
  columnWrapper: {
    justifyContent: 'space-between',
  },
  
  separator: { height: 1, backgroundColor: '#F0F0F0', marginVertical: 4 },
  
  loaderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loaderText: { marginTop: 10, color: '#666', fontSize: 15 },
  
  emptyContainer: { alignItems: 'center', marginTop: 50 },
  emptyText: { marginTop: 15, color: '#999', fontSize: 16 },
});
