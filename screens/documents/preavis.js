import React, { useContext, useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StatusBar,
  TextInput,
  Pressable,
  Alert,
  Platform,
  KeyboardAvoidingView,
  BackHandler,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { GlobalContext } from "../../config/globaluser";

/* ------------------------------------------------------------------ */
/*  Constantes                                                         */
/* ------------------------------------------------------------------ */

const BLEU = "#275edd";
const BLEU_FONCE = "#1b43a8";
const BLEU_CLAIR = "#EEF4FF";
const ROUGE = "#DC2626";
const ROUGE_CLAIR = "#FEF2F2";
const AMBRE = "#D97706";
const AMBRE_CLAIR = "#FFFBEB";
const VERT = "#16A34A";
const VERT_CLAIR = "#F0FDF4";
const ENCRE = "#0F172A";
const GRIS = "#64748B";
const GRIS_CLAIR = "#94A3B8";
const FOND = "#F4F7FB";

const API = "https://sidneyespace.net/paiement/preavis-sortie.php";
const PREFIXE_PREAVIS = "PREAVIS"; // les échéances ont un autre préfixe
const MOTIF_MIN = 10;

/* ------------------------------------------------------------------ */
/*  Outils                                                             */
/* ------------------------------------------------------------------ */

// Date locale -> YYYY-MM-DD (évite le décalage de toISOString)
const dateVersSql = (d) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// YYYY-MM-DD -> Date locale (midi, pour éviter tout décalage de fuseau)
const sqlVersDate = (s) => {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 12) : null;
};

// 2026-11-30 -> 30/11/2026
const formatDate = (s) => {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s || "");
};

const etatNormalise = (p) => String(p.etat || "").trim().toLowerCase();
const estEnCours = (p) => etatNormalise(p) === "en cours";
const estActif = (p) => etatNormalise(p) === "actif";
const estPreavis = (p) => String(p.id_preavis || "").startsWith(PREFIXE_PREAVIS);

const libelleLogement = (p) => {
  const local = p?.intitule_local || p?.local_code || "";
  return local ? `${local} • Contrat ${p.id_contrat}` : `Contrat ${p?.id_contrat || ""}`;
};

/* ------------------------------------------------------------------ */
/*  Écran                                                              */
/* ------------------------------------------------------------------ */

export default function Preavis({ navigation }) {
  const { user } = useContext(GlobalContext);

  const [preavis, setPreavis] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [activeTab, setActiveTab] = useState("encours"); // encours | actifs

  const [showModal, setShowModal] = useState(false);
  const [selected, setSelected] = useState(null);
  const [motif, setMotif] = useState("");
  const [datePreavis, setDatePreavis] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [sending, setSending] = useState(false);

  /* ----------------------------- Chargement ----------------------------- */

  const fetchData = useCallback(async () => {
    if (!user?.matricule) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const res = await fetch(`${API}?matricule=${encodeURIComponent(user.matricule)}`);
      const text = await res.text();
      if (text.trim().startsWith("<")) throw new Error("Réponse invalide du serveur");
      const json = JSON.parse(text);

      if (json.success) {
        setErreur(null);
        setPreavis(json.preavis || []);
      } else {
        setErreur(json.message || "Impossible de charger les préavis");
      }
    } catch (e) {
      console.log(e);
      setErreur("Connexion impossible. Vérifiez votre réseau et réessayez.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.matricule]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  // Le bouton retour Android ferme d'abord la fenêtre du motif
  useEffect(() => {
    if (!showModal) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setShowModal(false);
      return true;
    });
    return () => sub.remove();
  }, [showModal]);

  /* ------------------------------- Données ------------------------------- */

  // Sécurité côté app : on ne garde que les préavis (préfixe) même si l'API en renvoie d'autres
  const enCours = useMemo(
    () => preavis.filter((p) => estPreavis(p) && estEnCours(p)),
    [preavis]
  );
  const actifs = useMemo(
    () => preavis.filter((p) => estPreavis(p) && estActif(p)),
    [preavis]
  );

  const liste = activeTab === "encours" ? enCours : actifs;
  const motifValide = motif.trim().length >= MOTIF_MIN;

  /* -------------------------------- Actions -------------------------------- */

  const ouvrirModal = (p) => {
    setSelected(p);
    setMotif("");
    // Date proposée : celle du préavis si elle n'est pas passée, sinon aujourd'hui
    const proposee = sqlVersDate(p.date_preavis);
    setDatePreavis(proposee && proposee >= new Date(new Date().setHours(0, 0, 0, 0)) ? proposee : new Date());
    setShowDatePicker(false);
    setShowModal(true);
  };

  const fermerModal = () => {
    if (sending) return;
    setShowDatePicker(false);
    setShowModal(false);
  };

  const activer = async () => {
    if (!selected) return;
    if (!motifValide) {
      return Alert.alert("Motif trop court", `Le motif doit contenir au moins ${MOTIF_MIN} caractères.`);
    }
    setSending(true);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matricule: user?.matricule,
          id_preavis: selected.id_preavis,
          date_preavis: dateVersSql(datePreavis),
          motif: motif.trim(),
        }),
      });
      const text = await res.text();
      const json = JSON.parse(text);
      if (json.success) {
        setShowModal(false);
        setActiveTab("actifs");
        Alert.alert("Préavis activé", "Votre préavis est maintenant actif.");
        fetchData();
      } else {
        Alert.alert("Erreur", json.message || "Activation impossible");
      }
    } catch (e) {
      Alert.alert("Erreur", "Activation impossible. Vérifiez votre connexion.");
    } finally {
      setSending(false);
    }
  };

  /* --------------------------------- Rendu --------------------------------- */

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={BLEU} />
        <Text style={styles.loadingText}>Chargement...</Text>
      </View>
    );
  }

  const renderPreavis = (p) => {
    const actif = estActif(p);
    const couleur = actif ? VERT : AMBRE;
    const fond = actif ? VERT_CLAIR : AMBRE_CLAIR;

    return (
      <View key={String(p.id_preavis)} style={styles.card}>
        <View style={[styles.rail, { backgroundColor: couleur }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitre}>Préavis du {formatDate(p.date_preavis)}</Text>
              <Text style={styles.cardSub}>Date du préavis</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: fond }]}>
              <Ionicons name={actif ? "checkmark-circle" : "time-outline"} size={11} color={couleur} />
              <Text style={[styles.pillText, { color: couleur }]}>{p.etat}</Text>
            </View>
          </View>

          <View style={styles.chip}>
            <Ionicons name="home" size={12} color={BLEU} />
            <Text style={styles.chipText} numberOfLines={1}>{libelleLogement(p)}</Text>
          </View>

          {actif && p.motif ? (
            <View style={styles.motifBox}>
              <Text style={styles.label}>Motif</Text>
              <Text style={styles.motifText}>{p.motif}</Text>
            </View>
          ) : null}

          <Text style={styles.numero}>Réf. {p.id_preavis}</Text>

          {!actif && (
            <TouchableOpacity style={styles.btn} onPress={() => ouvrirModal(p)} activeOpacity={0.85}>
              <Ionicons name="flash-outline" size={16} color="white" />
              <Text style={styles.btnText}>Activer le préavis</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={BLEU} />

      {/* ---------- En-tête ---------- */}
      <View style={styles.header}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={20} color="white" />
          </TouchableOpacity>
          <Text style={styles.topTitle}>Préavis de sortie</Text>
          <View style={{ width: 38 }} />
        </View>
        <Text style={styles.headerSub}>
          Activez un préavis en cours en choisissant la date et en indiquant le motif.
        </Text>
      </View>

      {/* ---------- Onglets ---------- */}
      <View style={styles.tabs}>
        {[
          { id: "encours", label: "En cours", n: enCours.length },
          { id: "actifs", label: "Actifs", n: actifs.length },
        ].map((t) => {
          const actif = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              style={[styles.tab, actif && styles.tabActive]}
              onPress={() => setActiveTab(t.id)}
              activeOpacity={0.85}
            >
              <Text style={[styles.tabText, actif && styles.tabTextActive]}>{t.label}</Text>
              <View style={[styles.tabBadge, actif && styles.tabBadgeActive]}>
                <Text style={[styles.tabBadgeText, actif && styles.tabBadgeTextActive]}>{t.n}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ---------- Liste ---------- */}
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[BLEU]} />}
        showsVerticalScrollIndicator={false}
      >
        {erreur ? (
          <View style={styles.erreurBox}>
            <Ionicons name="alert-circle" size={20} color={ROUGE} />
            <Text style={styles.erreurText}>{erreur}</Text>
            <TouchableOpacity onPress={fetchData} style={styles.erreurBtn} activeOpacity={0.85}>
              <Text style={styles.erreurBtnText}>Réessayer</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {!erreur && liste.length === 0 ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcone, { backgroundColor: GRIS_CLAIR + "22" }]}>
              <Ionicons
                name={activeTab === "encours" ? "document-text-outline" : "checkmark-circle-outline"}
                size={40}
                color={GRIS_CLAIR}
              />
            </View>
            <Text style={styles.emptyText}>
              {activeTab === "encours" ? "Aucun préavis en cours" : "Aucun préavis actif"}
            </Text>
            <Text style={styles.emptySub}>
              {activeTab === "encours"
                ? "Vos préavis à activer apparaîtront ici."
                : "Les préavis que vous avez activés apparaîtront ici."}
            </Text>
          </View>
        ) : (
          liste.map(renderPreavis)
        )}
      </ScrollView>

      {/* ---------- Fenêtre du motif (couche dans l'écran, pas de <Modal>) ---------- */}
      {showModal && (
        <KeyboardAvoidingView style={styles.overlay} behavior="padding">
          <Pressable style={styles.backdrop} onPress={fermerModal} />

          <View style={styles.modal}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <View style={styles.handle} />
              <Text style={styles.modalTitle}>Activer le préavis</Text>

              <View style={styles.modalRecap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recapMois}>Préavis du {formatDate(selected?.date_preavis)}</Text>
                  <Text style={styles.recapSub} numberOfLines={1}>{selected ? libelleLogement(selected) : ""}</Text>
                </View>
              </View>

              <Text style={styles.inputLabel}>Date du préavis</Text>
              <TouchableOpacity
                style={styles.dateInput}
                onPress={() => setShowDatePicker(true)}
                activeOpacity={0.85}
              >
                <Ionicons name="calendar" size={18} color={BLEU} />
                <Text style={styles.dateText}>{datePreavis.toLocaleDateString("fr-FR")}</Text>
                <Ionicons name="chevron-down" size={16} color={GRIS_CLAIR} />
              </TouchableOpacity>

              {showDatePicker && (
                <DateTimePicker
                  value={datePreavis}
                  mode="date"
                  minimumDate={new Date()}
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  onChange={(e, d) => {
                    setShowDatePicker(Platform.OS === "ios");
                    if (d) setDatePreavis(d);
                  }}
                />
              )}

              <Text style={styles.inputLabel}>Motif du préavis</Text>
              <TextInput
                value={motif}
                onChangeText={setMotif}
                multiline
                placeholder="Ex : mutation professionnelle, déménagement..."
                placeholderTextColor={GRIS_CLAIR}
                style={[styles.textarea, motif.length > 0 && !motifValide && styles.textareaErreur]}
              />
              <Text style={[styles.compteur, motifValide && { color: VERT }]}>
                {motifValide ? "Motif valide" : `${motif.trim().length}/${MOTIF_MIN} caractères minimum`}
              </Text>

              <TouchableOpacity
                style={[styles.btnValider, (sending || !motifValide) && { opacity: 0.55 }]}
                onPress={activer}
                disabled={sending || !motifValide}
                activeOpacity={0.85}
              >
                {sending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={18} color="white" />
                    <Text style={styles.btnValiderText}>Valider</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.btnAnnuler} onPress={fermerModal} disabled={sending}>
                <Text style={styles.btnAnnulerText}>Annuler</Text>
              </TouchableOpacity>

              <Text style={styles.info}>Après validation, l'état du préavis passe à « Actif ».</Text>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/*  Styles                                                             */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: FOND },

  loading: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: FOND },
  loadingText: { marginTop: 10, color: GRIS, fontWeight: "600" },

  /* En-tête */
  header: {
    backgroundColor: BLEU,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingBottom: 20,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: Platform.OS === "android" ? (StatusBar.currentHeight || 24) + 10 : 54,
    paddingBottom: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.18)",
    justifyContent: "center",
    alignItems: "center",
  },
  topTitle: { fontSize: 16, fontWeight: "800", color: "white" },
  headerSub: {
    fontSize: 12,
    color: "rgba(255,255,255,0.85)",
    paddingHorizontal: 22,
    paddingTop: 4,
    lineHeight: 18,
  },

  /* Onglets */
  tabs: {
    flexDirection: "row",
    backgroundColor: "white",
    padding: 5,
    marginHorizontal: 14,
    marginVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E8EEF6",
    gap: 4,
  },
  tab: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  tabActive: { backgroundColor: BLEU },
  tabText: { fontSize: 12, fontWeight: "700", color: GRIS },
  tabTextActive: { color: "white" },
  tabBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#E8EEF6",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  tabBadgeActive: { backgroundColor: "rgba(255,255,255,0.25)" },
  tabBadgeText: { fontSize: 10, fontWeight: "800", color: GRIS },
  tabBadgeTextActive: { color: "white" },

  /* Cartes */
  card: {
    flexDirection: "row",
    backgroundColor: "white",
    borderRadius: 16,
    marginBottom: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EAF0F7",
    elevation: 1,
  },
  rail: { width: 5 },
  cardBody: { flex: 1, padding: 14 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  cardTitre: { fontSize: 15, fontWeight: "800", color: ENCRE },
  cardSub: { fontSize: 11, color: GRIS, marginTop: 3 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  pillText: { fontSize: 10, fontWeight: "800" },

  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: BLEU_CLAIR,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 10,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  chipText: { fontSize: 10, fontWeight: "700", color: BLEU, flexShrink: 1 },

  label: { fontSize: 11, color: GRIS_CLAIR, fontWeight: "600" },
  motifBox: { marginTop: 12, backgroundColor: "#F8FAFC", borderRadius: 10, padding: 10, gap: 3 },
  motifText: { fontSize: 12, color: "#334155", lineHeight: 17 },
  numero: { fontSize: 10, color: GRIS_CLAIR, marginTop: 12 },

  btn: {
    backgroundColor: BLEU,
    height: 42,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
  },
  btnText: { color: "white", fontWeight: "800", fontSize: 12 },

  /* États vides / erreur */
  empty: { alignItems: "center", marginTop: 50, gap: 10 },
  emptyIcone: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center" },
  emptyText: { color: ENCRE, fontWeight: "800", fontSize: 15, marginTop: 4 },
  emptySub: { fontSize: 12, color: GRIS, textAlign: "center", paddingHorizontal: 30, lineHeight: 18 },

  erreurBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: ROUGE_CLAIR,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  erreurText: { flex: 1, fontSize: 12, color: "#991B1B" },
  erreurBtn: { backgroundColor: ROUGE, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  erreurBtnText: { color: "white", fontSize: 11, fontWeight: "800" },

  /* Fenêtre du motif */
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,0.45)",
  },
  backdrop: { ...StyleSheet.absoluteFillObject },
  modal: {
    backgroundColor: "white",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    paddingBottom: 30,
    maxHeight: "90%",
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: "#E2E8F0",
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 17, fontWeight: "900", color: ENCRE },
  modalRecap: {
    flexDirection: "row",
    backgroundColor: BLEU_CLAIR,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
  },
  recapMois: { fontSize: 14, fontWeight: "800", color: ENCRE },
  recapSub: { fontSize: 11, color: GRIS, marginTop: 3 },

  inputLabel: { fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 16, marginBottom: 6 },
  dateInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 50,
  },
  dateText: { flex: 1, marginLeft: 10, fontSize: 14, fontWeight: "700", color: ENCRE },
  textarea: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    padding: 12,
    minHeight: 100,
    textAlignVertical: "top",
    fontSize: 14,
    color: ENCRE,
  },
  textareaErreur: { borderColor: "#FCA5A5" },
  compteur: { fontSize: 11, color: GRIS_CLAIR, marginTop: 6, textAlign: "right" },

  btnValider: {
    backgroundColor: BLEU,
    height: 48,
    borderRadius: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  btnValiderText: { color: "white", fontWeight: "800", fontSize: 13 },
  btnAnnuler: { alignItems: "center", paddingVertical: 12, marginTop: 4 },
  btnAnnulerText: { color: GRIS, fontWeight: "700", fontSize: 12 },
  info: { fontSize: 10, color: GRIS_CLAIR, textAlign: "center", marginTop: 4 },
});