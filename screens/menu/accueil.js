import React, { useContext, useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Image,
  Linking,
  Modal,
  TextInput,
  Pressable,
  Alert,
  FlatList,
  Dimensions
} from "react-native";
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { GlobalContext } from "../../config/globaluser";
import { useNotifications } from "../../service/notifications";

const { width, height } = Dimensions.get('window');
const BLEU = '#275edd';

const fcfa = (n) => {
  const num = parseFloat(n) || 0;
  return num.toLocaleString('fr-FR');
};

const getIdLoyer = (l) => {
  if (!l) return null;
  return l.numero || l.id_loyer || l.loyer_numero || l.numero_loyer || l.id || null;
};

// Numéro de contrat / local d'un loyer, quel que soit le nom de la colonne dans ton API
const getContratDuLoyer = (l) => {
  if (!l) return '';
  return String(l.numero_contrat || l.contrat || l.numeroContrat || l.local || l.numero_local || l.local_code || '');
};

// Date fiable pour le tri : date_echeance, sinon annee + mois
const getDateLoyer = (l) => {
  const d = new Date(l.date_echeance);
  if (!isNaN(d.getTime())) return d.getTime();
  // Fallback si date_echeance est vide : on reconstruit avec mois / annee
  const moisNoms = ['janvier','fevrier','février','mars','avril','mai','juin','juillet','aout','août','septembre','octobre','novembre','decembre','décembre'];
  const moisIdx = moisNoms.indexOf(String(l.mois || '').toLowerCase());
  const annee = parseInt(l.annee) || 0;
  if (annee && moisIdx >= 0) return new Date(annee, moisIdx, 1).getTime();
  return 0;
};

// Tri croissant par échéance : le plus ancien d'abord
const triCroissant = (a, b) => getDateLoyer(a) - getDateLoyer(b);

// Tes statuts : En attente, En retard, partiel, Payer
const estPaye = (l) => {
  if (!l) return true;
  const e = (l.loyer_etat || l.etat || '').toLowerCase();
  if (e === 'payer' || e.includes('payé') || e.includes('paye')) return true;
  const reste = parseFloat(l.reste ?? 0);
  const montant = parseFloat(l.montant ?? 0);
  if (montant > 0 && reste <= 0) return true;
  return false;
};

const BIENS_SLIDER = [
  { id: '1', image: require("../../assets/images/bien1.jpeg") },
  { id: '2', image: require("../../assets/images/bien2.jpeg") },
  { id: '3', image: require("../../assets/images/bien3.jpeg") },
  { id: '4', image: require("../../assets/images/bien4.png") },
];

export default function Accueil({ navigation }) {
  const { user } = useContext(GlobalContext);
  const [data, setData] = useState(null);

  // --- MULTI-CONTRATS ---
  const [logements, setLogements] = useState([]);
  const [indexLogement, setIndexLogement] = useState(0);
  const logementActif = logements[indexLogement] || null;

  const [loyerActuel, setLoyerActuel] = useState(null);
  const [bien, setBien] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [solde, setSolde] = useState(0);
  const [showPayModal, setShowPayModal] = useState(false);
  const [montant, setMontant] = useState("");
  const [paying, setPaying] = useState(false);

  // Viewer image biens
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerImage, setViewerImage] = useState(null);

  useNotifications();

  const openImageViewer = (img) => {
    setViewerImage(img);
    setViewerVisible(true);
  };

  // --- Choisir le loyer actuel D'UN logement précis, EN ORDRE CHRONOLOGIQUE ---
  const choisirLoyerPourLogement = useCallback((tousLoyers, logement) => {
    if (!tousLoyers || tousLoyers.length === 0) return null;

    let loyersLogement = [...tousLoyers];

    // Si le logement est connu, on ne garde que ses loyers
    if (logement) {
      const filtres = [
        String(logement.numero || ''),
        String(logement.numero_contrat || ''),
        String(logement.local_code || ''),
        String(logement.local || ''),
      ].filter(Boolean);

      const filtresLoyers = tousLoyers.filter((l) => {
        const c = getContratDuLoyer(l);
        return filtres.some((f) => c === f);
      });

      // Si l'API ne renvoie pas le contrat dans les loyers, on garde tout
      // pour ne pas afficher un écran vide
      if (filtresLoyers.length > 0) loyersLogement = filtresLoyers;
    }

    // 1. ORDRE CHRONOLOGIQUE : du plus ancien au plus récent
    loyersLogement.sort(triCroissant);

    // 2. On ne garde que les impayés : En attente, En retard, partiel
    // Payer est exclu, quel que soit l'ordre
    const impayes = loyersLogement.filter(l => !estPaye(l));

    // 3. Le loyer à payer = le 1er impayé dans l'ordre des dates
    // Pas de priorité par état, sinon l'ordre chronologique est cassé
    let actuel = impayes[0] || loyersLogement[0] || null;

    if (actuel) actuel.numero = getIdLoyer(actuel);
    return actuel;
  }, []);

  const fetchLogements = async () => {
    try {
      const res = await fetch(`https://sidneyespace.net/paiement/mon-logement.php?matricule=${user?.matricule || ''}`);
      const json = await res.json();
      if (json.success) {
        const liste = json.logements && json.logements.length > 0
          ? json.logements
          : (json.logement ? [json.logement] : []);
        setLogements(liste);
        // Le bien affiché = le logement sélectionné
        if (liste.length > 0) setBien(liste[indexLogement] || liste[0]);
        return liste;
      }
    } catch (e) {}
    return [];
  };

  const fetchBien = async () => {
    // Gardé pour compatibilité, mais le bien vient maintenant de mon-logement.php
    try {
      const res = await fetch(`https://sidneyespace.net/paiement/info-bien.php?matricule=${user?.matricule}`);
      const json = await res.json();
      if (json.success && logements.length === 0) {
        setBien(json.bien);
      }
    } catch (e) {}
  };

  const fetchData = async (listeLogements = null) => {
    try {
      const res = await fetch(`https://sidneyespace.net/paiement/info-loyer.php?matricule=${user?.matricule || ''}`);
      const json = await res.json();
      if (json.success) {
        // ORDRE CHRONOLOGIQUE dès la normalisation
        const loyersNorm = (json.loyers || [])
          .map(l => ({ ...l, numero: getIdLoyer(l), reste: l.reste ?? l.montant_du ?? l.montant ?? 0, montant: l.montant ?? 0 }))
          .sort(triCroissant);

        setData({ ...json, loyers: loyersNorm });

        // Loyer du logement sélectionné, pas le 1er de la liste globale
        // On utilise la liste fraîche passée en paramètre, pas le state logements
        const liste = listeLogements || logements;
        const logementChoisi = liste[indexLogement] || liste[0] || null;
        const actuel = choisirLoyerPourLogement(loyersNorm, logementChoisi);
        setLoyerActuel(actuel);

        if (json.solde !== undefined) setSolde(parseFloat(json.solde));
      }
    } catch (e) {} finally { setLoading(false); setRefreshing(false); }
  };

  const fetchSolde = async () => {
    try {
      const res = await fetch(`https://sidneyespace.net/paiement/get-solde.php?matricule=${user?.matricule}`);
      const json = await res.json();
      if (json.success && json.solde !== undefined) setSolde(parseFloat(json.solde));
    } catch (e) {}
  };

  const chargerTout = async () => {
    const liste = await fetchLogements();
    await fetchBien();
    await fetchData(liste);
    await fetchSolde();
    return liste;
  };

  useEffect(() => {
    chargerTout();
  }, []);

  // Quand on change de logement, on change aussi le loyer + le bien affichés
  // sans refaire d'appel API
  useEffect(() => {
    if (!data?.loyers) return;
    const logementChoisi = logements[indexLogement] || null;
    if (logementChoisi) {
      setBien(logementChoisi);
      setLoyerActuel(choisirLoyerPourLogement(data.loyers, logementChoisi));
    }
  }, [indexLogement]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    chargerTout();
  }, []);

  const choisirLogement = (index) => {
    setIndexLogement(index);
  };

  const handlePayer = () => {
    if (!loyerActuel) return;
    setMontant((loyerActuel.reste || loyerActuel.montant || 0).toString());
    setShowPayModal(true);
  };

  const handleValiderPaiement = async () => {
    const montantClean = montant.replace(/\D/g, "");
    if (!montantClean || parseInt(montantClean) < 5) return Alert.alert("Erreur", "Montant minimum 5 FCFA");
    if (parseFloat(montantClean) > solde) return Alert.alert("Solde insuffisant", `Solde: ${fcfa(solde)} FCFA`);
    setPaying(true);
    try {
      const res = await fetch(`https://sidneyespace.net/paiement/paiement.php`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matricule: user?.matricule, id_loyer: getIdLoyer(loyerActuel), montant: montantClean })
      });
      const json = await res.json();
      if (json.success) {
        Alert.alert("Succès", `Paiement ${fcfa(montantClean)} FCFA effectué.`);
        setShowPayModal(false); fetchData(logements); fetchSolde();
      } else Alert.alert("Erreur", json.message);
    } catch (e) { Alert.alert("Erreur", e.message); } finally { setPaying(false); }
  };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator
          size="large"
          color={BLEU}
        />
      </View>
    );
  }

  const prochainMontant = loyerActuel?.reste || loyerActuel?.montant || 0;
  const echeance = loyerActuel?.date_echeance ? new Date(loyerActuel.date_echeance).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '05 Oct. 2026';
  const periode = loyerActuel ? `${loyerActuel.mois || 'Octobre'} ${loyerActuel.annee || '2026'}` : 'Octobre 2026';

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 20 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[BLEU]}
          />
        }
      >
        {/* SÉLECTEUR DE LOGEMENT - visible seulement si 2+ contrats actifs */}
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
                    styles.chipLogement,
                    index === indexLogement && styles.chipLogementActif
                  ]}
                >
                  <Ionicons
                    name="home"
                    size={14}
                    color={index === indexLogement ? 'white' : BLEU}
                  />
                  <View>
                    <Text
                      style={[
                        styles.chipLogementText,
                        index === indexLogement && styles.chipLogementTextActif
                      ]}
                      numberOfLines={1}
                    >
                      {item.intitule_local || item.local_code || item.numero}
                    </Text>
                    <Text
                      style={[
                        styles.chipLogementSub,
                        index === indexLogement && styles.chipLogementSubActif
                      ]}
                      numberOfLines={1}
                    >
                      {item.quartier || item.ville || item.numero}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.twoCardsRow}>
          <LinearGradient
            colors={['#3B73F0', '#1F4FD8']}
            style={styles.soldeCard}
          >
            <View style={styles.rowCenter}>
              <View style={styles.walletIcon}>
                <Ionicons
                  name="wallet"
                  size={16}
                  color={BLEU}
                />
              </View>
              <Text style={styles.soldeLabel}>Mon solde</Text>
            </View>
            <View style={[styles.rowCenter, { marginTop: 14 }]}>
              <Text style={styles.soldeAmount}>
                {fcfa(solde)}
                <Text style={styles.soldeCurrency}>FCFA</Text>
              </Text>
            </View>
            <Text style={styles.soldeSub}>Loyer {periode}</Text>
            <TouchableOpacity
              style={styles.rechargeBtn}
              onPress={() => navigation.navigate('Recharge')}
            >
              <View style={styles.plusIcon}>
                <Ionicons
                  name="add"
                  size={14}
                  color="white"
                />
              </View>
              <Text style={styles.rechargeText}>Recharger mon compte</Text>
            </TouchableOpacity>
          </LinearGradient>
          <View style={styles.loyerCard}>
            <View style={styles.rowCenter}>
              <MaterialCommunityIcons
                name="calendar-plus"
                size={24}
                color={BLEU}
              />
              <Text style={styles.loyerLabel}>Prochain loyer</Text>
            </View>
            <View style={styles.periodeBadge}>
              <Ionicons
                name="time-outline"
                size={12}
                color={BLEU}
              />
              <Text style={styles.periodeText}>{periode}</Text>
            </View>
            <Text style={styles.loyerAmount}>
              {fcfa(prochainMontant)}
              <Text style={styles.loyerCurrency}>FCFA</Text>
            </Text>
            <Text style={styles.loyerEcheance}>Échéance : {echeance}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity
                style={styles.voirLoyerBtnSmall}
                onPress={() => navigation.navigate('Loyers')}
              >
                <Text style={styles.voirLoyerText}>Détails</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.payerBtn}
                onPress={handlePayer}
              >
                <Ionicons
                  name="card"
                  size={14}
                  color="white"
                />
                <Text style={styles.payerText}>Payer</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Actions rapides</Text>
          </View>
          <View style={styles.quickRow}>
            <TouchableOpacity
              style={styles.quickCard}
              onPress={() => Linking.openURL('https://groupesidney.com/immobilier/accueil')}
            >
              <View style={[styles.quickIcon, { backgroundColor: '#E6F0FF' }]}>
                <Ionicons
                  name="search"
                  size={22}
                  color={BLEU}
                />
              </View>
              <Text style={styles.quickLabel}>Rechercher{'\n'}un bien</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickCard}
              onPress={() => Linking.openURL('https://groupesidney.com/fr/emplois')}
            >
              <View style={[styles.quickIcon, { backgroundColor: '#FFEDD5' }]}>
                <Ionicons
                  name="search"
                  size={22}
                  color="#F97316"
                />
              </View>
              <Text style={styles.quickLabel}>Postuler à un emploi</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickCard}
              onPress={() => navigation.navigate('ReportLoyer')}
            >
              <View style={[styles.quickIcon, { backgroundColor: '#DCFCE7' }]}>
                <Ionicons
                  name="cash-outline"
                  size={22}
                  color="#16A34A"
                />
              </View>
              <Text style={styles.quickLabel}>Reporter un loyer</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickCard}
              onPress={() => navigation.navigate('HistoriquePaiement')}
            >
              <View style={[styles.quickIcon, { backgroundColor: '#F3E8FF' }]}>
                <Ionicons
                  name="receipt-outline"
                  size={22}
                  color="#9333EA"
                />
              </View>
              <Text style={styles.quickLabel}>Mes reçus de paiement</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.confiSection}>
          <View style={styles.confiHeader}>
            <View>
              <Text style={styles.confiTitle}>Confiez-nous votre bien </Text>
              <Text style={styles.confiSub}>Gestion locative sécurisée et rentable</Text>
            </View>
            <View style={styles.confiBadge}>
              <Ionicons
                name="shield-checkmark"
                size={12}
                color="#16A34A"
              />
              <Text style={styles.confiBadgeText}>Certifié</Text>
            </View>
          </View>

          <FlatList
            data={BIENS_SLIDER}
            keyExtractor={(item) => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
            renderItem={({ item }) => (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => openImageViewer(item.image)}
                style={styles.bienImageCard}
              >
                <Image
                  source={item.image}
                  style={styles.bienImage}
                  resizeMode="cover"
                />
                <LinearGradient
                  colors={['transparent', 'rgba(0,0,0,0.6)']}
                  style={styles.bienGradient}
                />
                <View style={styles.zoomIcon}>
                  <Ionicons
                    name="expand"
                    size={16}
                    color="white"
                  />
                </View>
              </TouchableOpacity>
            )}
          />

          <View style={styles.confiCard}>
            <View style={styles.confiCardLeft}>
              <View style={styles.confiIcon}>
                <Ionicons
                  name="home"
                  size={20}
                  color={BLEU}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.confiCardTitle}>Vous avez un bien à louer?</Text>
                <Text style={styles.confiCardDesc}>Nous trouvons vos locataires et gérons tout pour vous.</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.confiBtn}
              onPress={() => Linking.openURL('https://groupesidney.com/immobilier/nosbien')}
            >
              <Text style={styles.confiBtnText}>Confier un bien</Text>
              <Ionicons
                name="arrow-forward"
                size={16}
                color="white"
              />
            </TouchableOpacity>
          </View>
        </View>

      </ScrollView>

      {/* MODAL AGRANDIR IMAGE BIEN */}
      <Modal
        visible={viewerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerVisible(false)}
      >
        <View style={styles.viewerOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setViewerVisible(false)}
          />
          <View style={styles.viewerHeader}>
            <TouchableOpacity
              onPress={() => setViewerVisible(false)}
              style={styles.viewerClose}
            >
              <Ionicons
                name="close"
                size={22}
                color="white"
              />
            </TouchableOpacity>
          </View>
          {viewerImage && (
            <Image
              source={viewerImage}
              style={styles.viewerImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      <Modal
        visible={showPayModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPayModal(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setShowPayModal(false)}
          />
          <View style={styles.modalContent}>
            <View style={styles.handle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Payer loyer {periode}</Text>
              <TouchableOpacity
                onPress={() => setShowPayModal(false)}
                style={styles.closeBtn}
              >
                <Ionicons
                  name="close"
                  size={18}
                  color="#64748B"
                />
              </TouchableOpacity>
            </View>
            {loyerActuel && (
              <>
                <View style={styles.modalInfo}>
                  <Text style={styles.modalMois}>{bien?.intitule_local} - {periode}</Text>
                  <Text style={styles.modalReste}>Reste: {fcfa(loyerActuel.reste || 0)} FCFA</Text>
                  <Text style={styles.modalSolde}>Solde: {fcfa(solde)} FCFA</Text>
                </View>
                <Text style={styles.labelInput}>Montant à payer</Text>
                <View style={styles.inputBox}>
                  <TextInput
                    value={montant}
                    onChangeText={setMontant}
                    keyboardType="numeric"
                    style={styles.input}
                    placeholder="Ex: 50000"
                  />
                  <Text style={styles.devise}>FCFA</Text>
                </View>
                <TouchableOpacity
                  style={[styles.btnValider, paying && { opacity: 0.6 }]}
                  onPress={handleValiderPaiement}
                  disabled={paying}
                >
                  {paying ? <ActivityIndicator color="white" /> : <Text style={styles.btnValiderText}>Valider le paiement</Text>}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F6F8FC',
  },
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F6F8FC',
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  // Sélecteur multi-logements
  selecteurWrap: {
    backgroundColor: 'white',
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E8EDF5',
  },
  selecteurLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  selecteurList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chipLogement: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 220,
  },
  chipLogementActif: {
    backgroundColor: BLEU,
    borderColor: BLEU,
  },
  chipLogementText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  chipLogementTextActif: {
    color: 'white',
  },
  chipLogementSub: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  chipLogementSubActif: {
    color: 'rgba(255,255,255,0.85)',
  },
  twoCardsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
    marginTop: 10,
  },
  soldeCard: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    elevation: 4,
  },
  walletIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  soldeLabel: {
    color: 'white',
    fontSize: 12.5,
    fontWeight: '600',
  },
  soldeAmount: {
    color: 'white',
    fontSize: 18,
    fontWeight: '900',
  },
  soldeCurrency: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  aPayerBadge: {
    backgroundColor: '#FFD7D7',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    marginLeft: 5,
  },
  aPayerText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#E11D48',
  },
  soldeSub: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 11.5,
    marginTop: 6,
  },
  rechargeBtn: {
    backgroundColor: 'white',
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    height: 38,
  },
  plusIcon: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: BLEU,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rechargeText: {
    color: BLEU,
    fontSize: 10.5,
    fontWeight: '700',
  },
  loyerCard: {
    flex: 1,
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 12,
    elevation: 3,
  },
  loyerLabel: {
    color: '#1E293B',
    fontSize: 12.5,
    fontWeight: '600',
    marginLeft: 6,
  },
  periodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  periodeText: {
    fontSize: 10,
    fontWeight: '700',
    color: BLEU,
  },
  loyerAmount: {
    fontSize: 19,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 10,
  },
  loyerCurrency: {
    fontSize: 11,
    fontWeight: '800',
  },
  loyerEcheance: {
    fontSize: 11.5,
    color: '#334155',
    marginTop: 6,
  },
  voirLoyerBtnSmall: {
    flex: 1,
    backgroundColor: '#EAF1FF',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    height: 36,
  },
  payerBtn: {
    flex: 1.2,
    backgroundColor: BLEU,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    height: 36,
  },
  payerText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '800',
  },
  voirLoyerText: {
    color: BLEU,
    fontSize: 11,
    fontWeight: '700',
  },
  section: {
    paddingHorizontal: 16,
    marginTop: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  toutVoir: {
    fontSize: 12.5,
    color: BLEU,
    fontWeight: '600',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickCard: {
    flex: 1,
    backgroundColor: 'white',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    elevation: 3,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 5,
  },
  quickLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
    lineHeight: 13,
  },
  confiSection: {
    marginTop: 22,
  },
  confiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  confiTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  confiSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 3,
  },
  confiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
  },
  confiBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#16A34A',
  },
  bienImageCard: {
    width: width * 0.6,
    height: 190,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  bienImage: {
    width: '100%',
    height: '100%',
  },
  bienGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 60,
  },
  zoomIcon: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confiCard: {
    backgroundColor: 'white',
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 16,
    padding: 14,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#EEF2F7',
  },
  confiCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  confiIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confiCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  confiCardDesc: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 14,
  },
  confiBtn: {
    backgroundColor: BLEU,
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  confiBtnText: {
    color: 'white',
    fontSize: 13,
    fontWeight: '800',
  },
  viewerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerHeader: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    zIndex: 10,
  },
  viewerClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerImage: {
    width: width,
    height: height * 0.8,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  modalContent: {
    backgroundColor: 'white',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 30,
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalInfo: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
  },
  modalMois: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalReste: {
    fontSize: 12,
    color: '#EF4444',
    fontWeight: '700',
    marginTop: 4,
  },
  modalSolde: {
    fontSize: 12,
    color: '#22C55E',
    fontWeight: '700',
    marginTop: 2,
  },
  labelInput: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 16,
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    height: 54,
  },
  input: {
    flex: 1,
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
  },
  devise: {
    fontSize: 12,
    fontWeight: '800',
    color: '#94A3B8',
  },
  btnValider: {
    backgroundColor: BLEU,
    height: 50,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  btnValiderText: {
    color: 'white',
    fontWeight: '800',
    fontSize: 14,
  },
});