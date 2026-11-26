import React, { useState, useEffect, useContext } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Linking,
  Platform,
  FlatList,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker } from 'react-native-maps';
import { GlobalContext } from "../../config/globaluser";

const BLEU = '#275edd';
const VERT_WHATSAPP = '#25D366';

// Service client
const SERVICE_CLIENT = '0101513030';
const SERVICE_CLIENT_AFFICHE = '01 01 51 30 30';
const INDICATIF_PAYS = '225'; // Côte d'Ivoire

/* [STRIPPED 66 bytes] */
/*  Outils                                                             */
/* [STRIPPED 66 bytes] */

const valeur = (v) => (v === null || v === undefined || v === '' ? '-' : String(v));

const formatMontant = (v) => {
  if (v === null || v === undefined || v === '') return '-';
  const n = parseInt(v, 10);
  if (isNaN(n)) return String(v);
  return `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;
};

/* [STRIPPED 66 bytes] */
/*  Composants réutilisables                                           */
/* [STRIPPED 66 bytes] */

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function InfoList({ items }) {
  return (
    <View style={styles.card}>
      {items.map((item, index) => (
        <View
          key={item.label}
          style={[styles.row, index === items.length - 1 && { borderBottomWidth: 0 }]}
        >
          <Text style={styles.rowLabel}>{item.label}</Text>
          <Text style={styles.rowValue}>{item.value}</Text>
        </View>
      ))}
    </View>
  );
}

function StatTile({ icon, label, value, highlight }) {
  return (
    <View style={[styles.statTile, highlight && styles.statTileHighlight]}>
      <Ionicons name={icon} size={15} color={highlight ? 'white' : BLEU} />
      <Text style={[styles.statValue, highlight && { color: 'white' }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.statLabel, highlight && { color: 'rgba(255,255,255,0.85)' }]}>
        {label}
      </Text>
    </View>
  );
}

function RefTile({ icon, color, label, value }) {
  return (
    <View style={styles.refTile}>
      <View style={[styles.refIcon, { backgroundColor: color + '1A' }]}>
        <Ionicons name={icon} size={15} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.refLabel}>{label}</Text>
        <Text style={styles.refValue} numberOfLines={1}>{value}</Text>
      </View>
    </View>
  );
}

/* [STRIPPED 66 bytes] */

export default function MonLogement({ route, navigation }) {
  const { numero, matricule: matriculeParam } = route.params || {};
  const { user } = useContext(GlobalContext);
  const matricule = matriculeParam || user?.matricule || user?.locataire || "";

  const [logements, setLogements] = useState([]);
  const [indexActif, setIndexActif] = useState(0);
  const [loading, setLoading] = useState(true);
  const [photoActive, setPhotoActive] = useState(0);
  const [showMore, setShowMore] = useState(false);

  // Le logement affiché = celui sélectionné
  const logement = logements[indexActif] || null;

  useEffect(() => {
    const fetchLogement = async () => {
      try {
        setLoading(true);
        const res = await fetch(`https://sidneyespace.net/paiement/mon-logement.php?numero=${numero || ''}&matricule=${matricule}`);
        const json = await res.json();
        if (json.success) {
          // Nouveau format : logements[] ; ancien format : logement seul
          const liste = json.logements && json.logements.length > 0
            ? json.logements
            : (json.logement ? [json.logement] : []);
          setLogements(liste);
          // Si on arrive avec un numero précis, on le sélectionne
          if (numero) {
            const idx = liste.findIndex((l) => l.numero === numero || l.numero_contrat === numero);
            setIndexActif(idx >= 0 ? idx : 0);
          } else {
            setIndexActif(0);
          }
          setPhotoActive(0);
          setShowMore(false);
        } else {
          setLogements([]);
        }
      } catch (e) {
        console.log(e);
        setLogements([]);
      } finally {
        setLoading(false);
      }
    };

    fetchLogement();
  }, [numero, matricule]);

  const choisirLogement = (index) => {
    setIndexActif(index);
    setPhotoActive(0);
    setShowMore(false);
  };

  /* ---------------- Actions ---------------- */

  const openGoogleMaps = () => {
    if (!logement?.latitude || !logement?.longitude) return;
    const lat = logement.latitude;
    const lng = logement.longitude;
    const label = encodeURIComponent(logement.intitule_local || 'Mon logement');
    const url = Platform.OS === 'ios'
      ? `http://maps.apple.com/?daddr=${lat},${lng}&q=${label}`
      : `google.navigation:q=${lat},${lng}`;
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
    });
  };

  const appelerServiceClient = () => {
    Linking.openURL(`tel:${SERVICE_CLIENT}`).catch(() =>
      Alert.alert("Erreur", "Impossible d'ouvrir le composeur.")
    );
  };

  const ecrireWhatsApp = () => {
    const message = encodeURIComponent(
      `Bonjour, je suis locataire${logement?.numero ? ` du logement ${logement.numero}` : ''}.`
    );
    Linking.openURL(`https://wa.me/${INDICATIF_PAYS}${SERVICE_CLIENT}?text=${message}`).catch(() =>
      Alert.alert("Erreur", "Impossible d'ouvrir WhatsApp.")
    );
  };

  /* ---------------- États de chargement ---------------- */

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={BLEU} />
        <Text style={styles.loadingText}>Chargement du logement...</Text>
      </View>
    );
  }

  if (!logement) {
    return (
      <View style={styles.center}>
        <Ionicons name="home-outline" size={50} color="#CBD5E1" />
        <Text style={styles.emptyTitle}>Aucun logement trouvé</Text>
        <Text style={styles.emptySub}>Numéro : {numero || '-'}</Text>
        <TouchableOpacity style={styles.btnRetour} onPress={() => navigation.goBack()}>
          <Text style={styles.btnRetourText}>Retour</Text>
        </TouchableOpacity>
      </View>
    );
  }

  /* ---------------- Données ---------------- */

  const hasGps =
    logement.latitude &&
    logement.longitude &&
    parseFloat(logement.latitude) !== 0 &&
    parseFloat(logement.longitude) !== 0;

  const photos = logement.photos && logement.photos.length > 0
    ? logement.photos
    : (logement.image ? [logement.image] : []);
  const photoPrincipale = photos[photoActive] || logement.image;

  const infosAdresse = [
    { label: 'Adresse', value: valeur(logement.adresse) },
    { label: 'Quartier', value: valeur(logement.quartier) },
    { label: 'Ville', value: valeur(logement.ville) },
  ];

  const infosContrat = [
    { label: 'N° Contrat', value: valeur(logement.numero_contrat || logement.numero) },
    { label: 'N° Local', value: valeur(logement.local_code) },
    { label: 'Périodicité', value: valeur(logement.periodicite_loyer) },
    { label: 'Dépôt de garantie', value: formatMontant(logement.depot_garantie) },
    { label: 'Date d’entrée', value: valeur(logement.date_entree) },
    { label: 'Durée', value: valeur(logement.duree) },
    { label: 'Échéance du bail', value: valeur(logement.echeance_bail) },
  ];

  const infosResidence = [
    { label: 'Résidence / Mandat', value: valeur(logement.intitule_mandat || logement.residence) },
    { label: 'Appartement', value: valeur(logement.appartement) },
    { label: 'Pays', value: valeur(logement.pays) },
    { label: 'Internet', value: valeur(logement.internet) },
  ];

  /* ---------------- Rendu ---------------- */

  return (
    <View style={styles.container}>

      {/* En-tête */}
      <View style={styles.top}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={20} color="white" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Mon logement</Text>
        <View style={{ width: 32 }} />
      </View>

      {/* SÉLECTEUR DE CONTRAT - visible seulement si 2+ contrats */}
      {logements.length > 1 && (
        <View style={styles.selecteurWrap}>
          <Text style={styles.selecteurLabel}>
            {logements.length} logements actifs
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.selecteurList}
          >
            {logements.map((item, index) => (
              <TouchableOpacity
                key={item.numero}
                onPress={() => choisirLogement(index)}
                style={[
                  styles.chipContrat,
                  index === indexActif && styles.chipContratActif
                ]}
              >
                <Ionicons
                  name="home"
                  size={14}
                  color={index === indexActif ? 'white' : BLEU}
                />
                <Text
                  style={[
                    styles.chipContratText,
                    index === indexActif && styles.chipContratTextActif
                  ]}
                  numberOfLines={1}
                >
                  {item.intitule_local || item.local_code || item.numero}
                </Text>
                <Text
                  style={[
                    styles.chipContratSub,
                    index === indexActif && styles.chipContratSubActif
                  ]}
                  numberOfLines={1}
                >
                  {item.quartier || item.ville || item.numero}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>

        {/* Photo */}
        {photoPrincipale ? (
          <Image source={{ uri: photoPrincipale }} style={styles.photo} resizeMode="cover" />
        ) : (
          <View style={styles.photoPlaceholder}>
            <Ionicons name="home" size={40} color={BLEU} />
          </View>
        )}

        {photos.length > 1 && (
          <FlatList
            data={photos}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.galerie}
            keyExtractor={(item, index) => index.toString()}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                onPress={() => setPhotoActive(index)}
                style={[styles.miniatureWrap, photoActive === index && styles.miniatureActive]}
              >
                <Image source={{ uri: item }} style={styles.miniature} resizeMode="cover" />
              </TouchableOpacity>
            )}
          />
        )}

        {/* Titre */}
        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={2}>
            {logement.intitule_local || 'Mon logement'}
          </Text>
          <View style={styles.locationRow}>
            <Ionicons name="location-sharp" size={12} color="#64748B" />
            <Text style={styles.locationText} numberOfLines={1}>
              {[logement.quartier, logement.ville].filter(Boolean).join(' - ') || 'Localisation non renseignée'}
            </Text>
          </View>
        </View>

        {/* Chiffres clés */}
        <View style={styles.statsRow}>
          <StatTile icon="business-outline" label="Type de local" value={valeur(logement.type_bien)} />
          <StatTile icon="bed-outline" label="Pièces" value={valeur(logement.nombre_piece || logement.nb_pieces)} />
          <StatTile icon="cash-outline" label="Loyer nu" value={formatMontant(logement.loyer_nu)} highlight />
        </View>

        {/* Adresse de location */}
        <Section title="Adresse de location">
          <InfoList items={infosAdresse} />
        </Section>

        {/* Abonnements */}
        <Section title="Référence abonnement">
          <View style={styles.refRow}>
            <RefTile
              icon="water"
              color="#0284C7"
              label="SODECI"
              value={valeur(logement.ref_sodeci || logement.reference_sodeci)}
            />
            <RefTile
              icon="flash"
              color="#D97706"
              label="CIE"
              value={valeur(logement.ref_cie || logement.reference_cie)}
            />
          </View>
        </Section>

        {/* Service client */}
        <Section title="Service client">
          <View style={styles.serviceCard}>
            <View style={styles.serviceTop}>
              <View style={styles.serviceIcon}>
                <Ionicons name="headset" size={16} color={BLEU} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.serviceLabel}>Contactez-nous</Text>
                <Text style={styles.serviceNumber}>{SERVICE_CLIENT_AFFICHE}</Text>
              </View>
            </View>
            <View style={styles.serviceBtns}>
              <TouchableOpacity style={[styles.btnContact, { backgroundColor: BLEU }]} onPress={appelerServiceClient}>
                <Ionicons name="call" size={15} color="white" />
                <Text style={styles.btnContactText}>Appeler</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btnContact, { backgroundColor: VERT_WHATSAPP }]} onPress={ecrireWhatsApp}>
                <Ionicons name="logo-whatsapp" size={16} color="white" />
                <Text style={styles.btnContactText}>WhatsApp</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Section>

        {/* Observations */}
        <Section title="Observations">
          <View style={styles.obsCard}>
            <Text style={logement.observations ? styles.obsText : styles.obsVide}>
              {logement.observations || 'Aucune observation.'}
            </Text>
          </View>
        </Section>

        {/* Détails repliables */}
        <TouchableOpacity style={styles.moreBtn} onPress={() => setShowMore(!showMore)}>
          <Text style={styles.moreBtnText}>
            {showMore ? 'Masquer les détails' : 'Détails du contrat et de la résidence'}
          </Text>
          <Ionicons name={showMore ? 'chevron-up' : 'chevron-down'} size={16} color={BLEU} />
        </TouchableOpacity>

        {showMore && (
          <>
            <Section title="Loyer & contrat">
              <InfoList items={infosContrat} />
            </Section>
            <Section title="Résidence">
              <InfoList items={infosResidence} />
            </Section>
          </>
        )}

        {/* Carte */}
        <Section title="Localisation GPS">
          {hasGps ? (
            <View style={styles.mapCard}>
              <MapView
                style={styles.map}
                initialRegion={{
                  latitude: parseFloat(logement.latitude),
                  longitude: parseFloat(logement.longitude),
                  latitudeDelta: 0.01,
                  longitudeDelta: 0.01,
                }}
                scrollEnabled={false}
                zoomEnabled={false}
              >
                <Marker
                  coordinate={{
                    latitude: parseFloat(logement.latitude),
                    longitude: parseFloat(logement.longitude),
                  }}
                  title={logement.intitule_local || 'Mon logement'}
                  description={`${logement.adresse || ''} - ${logement.quartier || ''}`}
                />
              </MapView>
              <View style={styles.mapFooter}>
                <Text style={styles.mapCoordText} numberOfLines={1}>
                  {logement.latitude}, {logement.longitude}
                </Text>
                <TouchableOpacity style={styles.btnItineraire} onPress={openGoogleMaps}>
                  <Ionicons name="navigate" size={13} color="white" />
                  <Text style={styles.btnItineraireText}>Itinéraire</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.noGpsBox}>
              <Ionicons name="location-outline" size={20} color="#94A3B8" />
              <Text style={styles.noGpsText}>Coordonnées GPS non disponibles pour ce mandat.</Text>
            </View>
          )}
        </Section>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F6F8FC' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#F6F8FC' },
  loadingText: { marginTop: 10, color: '#64748B', fontWeight: '600', fontSize: 12 },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  emptySub: { fontSize: 12, color: '#64748B', marginTop: 4 },
  btnRetour: { backgroundColor: BLEU, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, marginTop: 16 },
  btnRetourText: { color: 'white', fontWeight: '800', fontSize: 12 },

  /* En-tête */
  top: {
    backgroundColor: BLEU,
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center', alignItems: 'center'
  },
  topTitle:
  {
    color: 'white',
    fontSize: 14,
    fontWeight: '800'
  },

  /* Sélecteur multi-contrats */
  selecteurWrap: {
    backgroundColor: 'white',
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E8EDF5'
  },
  selecteurLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 14,
    marginBottom: 8
  },
  selecteurList: {
    paddingHorizontal: 14,
    gap: 8
  },
  chipContrat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 220
  },
  chipContratActif: {
    backgroundColor: BLEU,
    borderColor: BLEU
  },
  chipContratText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A'
  },
  chipContratTextActif: {
    color: 'white'
  },
  chipContratSub: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600'
  },
  chipContratSubActif: {
    color: 'rgba(255,255,255,0.85)'
  },

  scrollContent:
  {
    padding: 14,
    paddingBottom: 30
  },

  /* Photo */
  photo:
  {
    width: '100%',
    height: 150,
    borderRadius: 12
  },
  photoPlaceholder: {
    width: '100%',
    height: 120,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center'
  },
  galerie: { gap: 8, marginTop: 8 },
  miniatureWrap: { borderWidth: 2, borderColor: 'transparent', borderRadius: 8, overflow: 'hidden' },
  miniatureActive: { borderColor: BLEU },
  miniature: { width: 54, height: 38 },

  /* Titre */
  titleBlock: { marginTop: 12 },
  title: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  locationText: { fontSize: 11, color: '#64748B', flex: 1 },

  /* Chiffres clés */
  statsRow:
  {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12
  },
  statTile: {
    flex: 1,
    backgroundColor: 'white',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: '#E8EDF5'
  },
  statTileHighlight:
  {
    backgroundColor: BLEU,
    borderColor: BLEU
  },
  statValue: { fontSize: 12, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  statLabel: { fontSize: 9.5, color: '#94A3B8', fontWeight: '600' },

  /* Sections */
  section: { marginTop: 16 },
  sectionTitle: {
    fontSize: 10, fontWeight: '800', color: '#94A3B8',
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6
  },

  /* Listes label / valeur */
  card: {
    backgroundColor: 'white', borderRadius: 12, paddingHorizontal: 12,
    borderWidth: 1, borderColor: '#E8EDF5'
  },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 12
  },
  rowLabel: { fontSize: 11, color: '#94A3B8', fontWeight: '600' },
  rowValue: { fontSize: 12, fontWeight: '700', color: '#0F172A', flex: 1, textAlign: 'right' },

  /* Abonnements */
  refRow: { flexDirection: 'row', gap: 8 },
  refTile: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'white', borderRadius: 12, padding: 10,
    borderWidth: 1, borderColor: '#E8EDF5'
  },
  refIcon: { width: 30, height: 30, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  refLabel: { fontSize: 10, color: '#94A3B8', fontWeight: '700' },
  refValue: { fontSize: 12, fontWeight: '800', color: '#0F172A', marginTop: 1 },

  /* Service client */
  serviceCard: {
    backgroundColor: 'white', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: '#E8EDF5'
  },
  serviceTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  serviceIcon: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: '#EFF6FF', justifyContent: 'center', alignItems: 'center'
  },
  serviceLabel: { fontSize: 10, color: '#94A3B8', fontWeight: '600' },
  serviceNumber: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 1 },
  serviceBtns: { flexDirection: 'row', gap: 8, marginTop: 10 },
  btnContact: {
    flex: 1, height: 38, borderRadius: 10,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6
  },
  btnContactText: { color: 'white', fontWeight: '800', fontSize: 12 },

  /* Observations */
  obsCard: {
    backgroundColor: 'white', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: '#E8EDF5'
  },
  obsText: { fontSize: 12, color: '#334155', lineHeight: 18 },
  obsVide: { fontSize: 12, color: '#94A3B8', fontStyle: 'italic' },

  /* Détails repliables */
  moreBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    marginTop: 16, paddingVertical: 10, borderRadius: 10,
    backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE'
  },
  moreBtnText: { color: BLEU, fontWeight: '800', fontSize: 11 },

  /* Carte */
  mapCard: {
    backgroundColor: 'white', borderRadius: 12, overflow: 'hidden',
    borderWidth: 1, borderColor: '#E8EDF5'
  },
  map: { width: '100%', height: 140 },
  mapFooter: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 8, gap: 10
  },
  mapCoordText: { fontSize: 10, color: '#64748B', fontWeight: '600', flex: 1 },
  btnItineraire: {
    backgroundColor: BLEU, flexDirection: 'row', alignItems: 'center',
    gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8
  },
  btnItineraireText: { color: 'white', fontWeight: '800', fontSize: 11 },
  noGpsBox: {
    backgroundColor: '#F1F5F9', borderRadius: 12, padding: 12,
    flexDirection: 'row', alignItems: 'center', gap: 8
  },
  noGpsText: { flex: 1, fontSize: 11, color: '#64748B', fontWeight: '600' },
});