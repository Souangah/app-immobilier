import React, { useContext, useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  StatusBar,
  Modal,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard
} from "react-native";
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Picker } from '@react-native-picker/picker';
import { GlobalContext } from "../../config/globaluser";

const BLEU = '#275edd';

// --- LES 5 TYPES : court + détail. Le titre envoyé = court + ": " + détail ---
const TITRES = [
  {
    court: "Défaillance structurelle du bien",
    detail: "fuite, électricité, porte, serrure, peinture",
  },
  {
    court: "Matériel du mandant défectueux",
    detail: "chauffe-eau, climatiseur, placards, termites",
  },
  {
    court: "Non-jouissance",
    detail: "pas d'eau SODECI, pas de courant CIE, pas de compteur",
  },
  {
    court: "Litige Financier",
    detail: "Créance branchement CIE/SODECI, Mode de paiement",
  },
  {
    court: "Autres imprévus",
    detail: "(à renseigner)",
  },
];

// Reconstruit le titre complet exact, comme ton API l'attend
const titreCompletDe = (item) => {
  if (!item) return "";
  if (item.court === "Autres imprévus") return "Autres imprévus : (à renseigner)";
  return `${item.court}: ${item.detail}`;
};

export default function NouvelleReclamation({ navigation }) {

  const { user } = useContext(GlobalContext);

  const [titre, setTitre] = useState("");
  const [objet, setObjet] = useState("");
  const [sending, setSending] = useState(false);
  const [modalTypeVisible, setModalTypeVisible] = useState(false);

  // --- Réf pour garder le focus sur la description ---
  const descriptionRef = useRef(null);
  const scrollRef = useRef(null);

  // --- MULTI-CONTRATS ---
  const [logements, setLogements] = useState([]);
  const [contratChoisi, setContratChoisi] = useState("");
  const [loadingLogements, setLoadingLogements] = useState(true);

  const logementActif = logements.find(l =>
    String(l.numero || l.numero_contrat || '') === String(contratChoisi)
  ) || null;

  // Titre sélectionné, pour l'affichage
  const titreSelectionne = TITRES.find(t => titreCompletDe(t) === titre) || null;

  const fetchLogements = async () => {
    try {
      const res = await fetch(`https://sidneyespace.net/paiement/mon-logement.php?matricule=${user?.matricule || ''}`);
      const json = await res.json();
      if (json.success) {
        const liste = json.logements && json.logements.length > 0
          ? json.logements
          : (json.logement ? [json.logement] : []);
        setLogements(liste);
        if (liste.length > 0) {
          const premier = liste[0];
          setContratChoisi(String(premier.numero || premier.numero_contrat || ''));
        }
      }
    } catch (e) {}
    finally { setLoadingLogements(false); }
  };

  useEffect(() => {
    fetchLogements();
  }, []);

  const choisirType = (item) => {
    setTitre(titreCompletDe(item));
    setModalTypeVisible(false);
  };

  const submit = async () => {
    if (logements.length > 1 && !contratChoisi) {
      return Alert.alert("Erreur", "Choisissez le logement concerné");
    }
    if (!titre) {
      return Alert.alert("Erreur", "Choisissez un type de réclamation");
    }
    if (!objet.trim() || objet.length < 10) {
      return Alert.alert("Erreur", "Objet minimum 10 caractères");
    }

    setSending(true);
    try {
      const res = await fetch("https://sidneyespace.net/paiement/nouvelle-reclamation.php", {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matricule: user?.matricule,
          titre: titre,
          objet: objet,
          contrat: contratChoisi || logementActif?.numero_contrat || logementActif?.numero || '',
          local: logementActif?.local_code || logementActif?.local || '',
          mandat: logementActif?.mandat || logementActif?.mandat_num || '',
        })
      });

      const json = await res.json();

      if (json.success) {
        Alert.alert(
          "Succès",
          `Réclamation enregistrée`,
          [{ text: "OK", onPress: () => navigation.goBack() }]
        );
        setTitre("");
        setObjet("");
      } else {
        Alert.alert("Erreur", json.message);
      }
    } catch (e) {
      Alert.alert("Erreur", e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.container}>
          <StatusBar
            barStyle="dark-content"
            backgroundColor="#F8FAFC"
          />

          <LinearGradient
            colors={['#EEF4FF', '#F8FAFC', '#F8FAFC']}
            style={styles.headerGradient}
          >
            <View style={styles.topBar}>
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={styles.backBtn}
              >
                <Ionicons
                  name="arrow-back"
                  size={20}
                  color="#0F172A"
                />
              </TouchableOpacity>
              <Text style={styles.topTitle}>Nouvelle réclamation</Text>
              <View style={{ width: 36 }} />
            </View>
          </LinearGradient>

          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="none"
            nestedScrollEnabled
          >
            <View style={styles.formCard}>
              <View style={styles.headerInfo}>
                <View style={styles.iconWrap}>
                  <Ionicons
                    name="document-text-outline"
                    size={22}
                    color={BLEU}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Décrivez votre problème</Text>
                  <Text style={styles.cardSubtitle}>Votre demande sera traitée par l’équipe.</Text>
                </View>
              </View>

              {/* SÉLECTEUR DE LOGEMENT - visible seulement si 2+ contrats actifs */}
              {logements.length > 1 && (
                <>
                  <Text style={styles.label}>Logement concerné *</Text>
                  <View style={styles.pickerBox}>
                    <Picker
                      selectedValue={contratChoisi}
                      onValueChange={(v) => setContratChoisi(v)}
                      style={styles.picker}
                    >
                      <Picker.Item
                        label="== Choisir le logement =="
                        value=""
                      />
                      {logements.map((l, i) => (
                        <Picker.Item
                          key={i}
                          label={`${l.intitule_local || l.local_code || l.numero} - ${l.quartier || ''} ${l.ville || ''}`}
                          value={String(l.numero || l.numero_contrat || '')}
                        />
                      ))}
                    </Picker>
                  </View>

                  {logementActif && (
                    <View style={styles.logementInfo}>
                      <Ionicons
                        name="home"
                        size={14}
                        color={BLEU}
                      />
                      <Text style={styles.logementInfoText}>
                        Contrat {logementActif.numero || logementActif.numero_contrat} - {logementActif.intitule_local || logementActif.local_code}
                      </Text>
                    </View>
                  )}
                </>
              )}

              {loadingLogements && (
                <View style={styles.loadingRow}>
                  <ActivityIndicator
                    size="small"
                    color={BLEU}
                  />
                  <Text style={styles.loadingText}>Chargement des logements...</Text>
                </View>
              )}

              {/* SÉLECTEUR TYPE - TEXTE COMPLET VISIBLE */}
              <Text style={styles.label}>Type de réclamation *</Text>
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  setModalTypeVisible(true);
                }}
                style={styles.selectBox}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  {titreSelectionne ? (
                    <>
                      <Text style={styles.selectTitreCourt}>
                        {titreSelectionne.court}
                      </Text>
                      <Text style={styles.selectTitreComplet}>
                        {titreCompletDe(titreSelectionne)}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.selectPlaceholder}>
                      == Choisir un type de réclamation ==
                    </Text>
                  )}
                </View>
                <Ionicons
                  name={modalTypeVisible ? "chevron-up" : "chevron-down"}
                  size={20}
                  color="#64748B"
                />
              </TouchableOpacity>

              <Text style={styles.label}>Description *</Text>
              <TouchableOpacity
                activeOpacity={1}
                onPress={() => descriptionRef.current?.focus()}
                style={styles.textareaBox}
              >
                <TextInput
                  ref={descriptionRef}
                  value={objet}
                  onChangeText={setObjet}
                  placeholder="Décrivez votre problème en détail..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  scrollEnabled={false}
                  blurOnSubmit={false}
                  returnKeyType="default"
                  autoCorrect={false}
                  onFocus={() => {
                    // Laisse le clavier s'ouvrir, puis scrolle vers le champ
                    setTimeout(() => {
                      scrollRef.current?.scrollToEnd({ animated: true });
                    }, 300);
                  }}
                  style={styles.textarea}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.btnSend, sending && { opacity: 0.6 }]}
                onPress={submit}
                disabled={sending}
              >
                {sending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <>
                    <Ionicons
                      name="send"
                      size={18}
                      color="white"
                    />
                    <Text style={styles.btnSendText}>Envoyer</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>

          {/* MODAL : LISTE DES 5 TYPES EN ENTIER */}
          <Modal
            visible={modalTypeVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setModalTypeVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Type de réclamation</Text>
                  <TouchableOpacity
                    onPress={() => setModalTypeVisible(false)}
                    style={styles.modalClose}
                  >
                    <Ionicons
                      name="close"
                      size={20}
                      color="#0F172A"
                    />
                  </TouchableOpacity>
                </View>

                <FlatList
                  data={TITRES}
                  keyExtractor={(item, index) => String(index)}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  renderItem={({ item }) => {
                    const actif = titre === titreCompletDe(item);
                    return (
                      <TouchableOpacity
                        onPress={() => choisirType(item)}
                        style={[
                          styles.typeItem,
                          actif && styles.typeItemActif
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.typeCourt,
                              actif && styles.typeCourtActif
                            ]}
                          >
                            {item.court}
                          </Text>
                          <Text
                            style={[
                              styles.typeComplet,
                              actif && styles.typeCompletActif
                            ]}
                          >
                            {titreCompletDe(item)}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.radio,
                            actif && styles.radioActif
                          ]}
                        >
                          {actif && (
                            <View style={styles.radioDot} />
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  }}
                />
              </View>
            </View>
          </Modal>
        </View>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({

  container: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },

  headerGradient: {
    paddingBottom: 16,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 14,
  },

  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },

  topTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.2,
  },

  scroll: {
    padding: 16,
    paddingBottom: 100,
  },

  formCard: {
    backgroundColor: 'white',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#EAF0F7',
    padding: 16,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },

  headerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },

  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#EEF4FF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },

  cardSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 3,
  },

  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    marginTop: 16,
    marginBottom: 8,
  },

  pickerBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    overflow: 'hidden',
    height: 52,
    justifyContent: 'center',
  },

  picker: {
    width: '100%',
    height: 52,
    color: '#0F172A',
  },

  logementInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
  },

  logementInfoText: {
    fontSize: 11,
    fontWeight: '700',
    color: BLEU,
    flex: 1,
  },

  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },

  loadingText: {
    fontSize: 11,
    color: '#64748B',
  },

  // --- SÉLECTEUR PERSONNALISÉ ---
  selectBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
  },

  selectTitreCourt: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },

  selectTitreComplet: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 3,
    lineHeight: 16,
  },

  selectPlaceholder: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
  },

  // --- MODAL TYPES ---
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)',
    justifyContent: 'flex-end',
  },

  modalContent: {
    backgroundColor: 'white',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    paddingBottom: 30,
    maxHeight: '75%',
  },

  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },

  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },

  modalClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },

  typeItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },

  typeItemActif: {
    backgroundColor: '#EEF4FF',
    borderColor: BLEU,
  },

  typeCourt: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },

  typeCourtActif: {
    color: BLEU,
  },

  typeComplet: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 4,
    lineHeight: 17,
  },

  typeCompletActif: {
    color: '#334155',
  },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },

  radioActif: {
    borderColor: BLEU,
  },

  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: BLEU,
  },

  textareaBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 12,
    minHeight: 150,
  },

  textarea: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '600',
    textAlignVertical: 'top',
    minHeight: 120,
  },

  btnSend: {
    backgroundColor: BLEU,
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
    shadowColor: '#275edd',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },

  btnSendText: {
    color: 'white',
    fontWeight: '800',
    fontSize: 13,
  },

});